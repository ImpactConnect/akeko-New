/**
 * Subscription Lifecycle, Admin Grants & Effective Status Resolution
 * - grantAdminSubscription        : Admin-only manual activation (Bank Transfer / Enterprise Invoice / Pilot Extension)
 * - getEffectiveSubscriptionStatus: Live resolved entitlements, active sources, and daily/monthly Voice & Image usage
 * - reconcileExpiredSubscriptions : Daily scheduled job expiring overdue subscriptions & clearing stale unlimited flags
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const {
  toDayKey,
  toMonthKey,
  resolveEffectiveEntitlements,
} = require('../utils/entitlementEngine');
const { fulfillPlanAtomically, resolvePlanDoc } = require('./payment');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

async function assertCallerIsAdmin(auth) {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Admin sign-in required.');
  }
  const snap = await db.collection('users').doc(auth.uid).get();
  const data = snap.data() || {};
  const role = String(data.role || '').toLowerCase();
  const isAdmin =
    role === 'admin' || role === 'super_admin' || data.isAdmin === true || auth.token?.admin === true;
  if (!isAdmin) {
    throw new HttpsError('permission-denied', 'Admin privileges required.');
  }
}

/**
 * Admin-only callable to grant or extend any plan for a user (e.g., bank transfer or enterprise contract).
 */
exports.grantAdminSubscription = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    await assertCallerIsAdmin(request.auth);

    const {
      targetUid,
      targetEmail,
      planId,
      customSeats,
      customValidityDays,
      note = 'Admin manual grant',
    } = request.data || {};

    if (!planId || typeof planId !== 'string') {
      throw new HttpsError('invalid-argument', 'planId is required.');
    }

    let resolvedUid = typeof targetUid === 'string' ? targetUid.trim() : '';
    if (!resolvedUid && typeof targetEmail === 'string' && targetEmail.trim()) {
      const q = await db
        .collection('users')
        .where('email', '==', targetEmail.trim().toLowerCase())
        .limit(1)
        .get();
      if (q.empty) {
        throw new HttpsError('not-found', `No user found with email ${targetEmail}.`);
      }
      resolvedUid = q.docs[0].id;
    }

    if (!resolvedUid) {
      throw new HttpsError('invalid-argument', 'Provide targetUid or targetEmail.');
    }

    const resolvedPlan = await resolvePlanDoc(planId);
    if (!resolvedPlan) {
      throw new HttpsError('not-found', 'Selected subscription plan does not exist.');
    }

    const ref = `ADMIN-${Date.now()}-${resolvedUid.slice(0, 6)}`;
    const result = await fulfillPlanAtomically({
      userId: resolvedUid,
      planId,
      planData: resolvedPlan.data,
      reference: ref,
      amountKobo: 0,
      currency: String(resolvedPlan.data.currency || 'NGN').toUpperCase(),
      paymentSource: 'admin_grant',
      customSeatOverride: customSeats ? Number(customSeats) : null,
      customValidityDays: customValidityDays ? Number(customValidityDays) : null,
      grantedByAdminUid: request.auth.uid,
    });

    await db.collection('admin_audit_logs').add({
      action: 'grantAdminSubscription',
      adminUid: request.auth.uid,
      targetUid: resolvedUid,
      planId,
      note: String(note || '').slice(0, 300),
      reference: ref,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return result;
  }
);

/**
 * Returns the caller's live effective entitlements, active plan sources (Personal / School / Family / Sponsor),
 * daily & monthly Voice/Image usage counters, and seat utilization.
 */
exports.getEffectiveSubscriptionStatus = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }

    const uid = request.auth.uid;
    const now = new Date();
    const dayKey = toDayKey(now);
    const monthKey = toMonthKey(now);

    const userRef = db.collection('users').doc(uid);
    const [userSnap, daySnap, monthSnap] = await Promise.all([
      userRef.get(),
      userRef.collection('usage_counters').doc(`day_${dayKey}`).get(),
      userRef.collection('usage_counters').doc(`month_${monthKey}`).get(),
    ]);

    const userData = userSnap.data() || {};
    const effective = await resolveEffectiveEntitlements(db, uid, userData);
    const role = effective.role;

    const dayData = daySnap.exists ? daySnap.data() || {} : {};
    const monthData = monthSnap.exists ? monthSnap.data() || {} : {};

    // Compute seat usage for Parent / School / Sponsor accounts
    let seatSummary = null;
    if (role === 'parent') {
      const linksSnap = await db
        .collection('parent_child_links')
        .where('parentUid', '==', uid)
        .where('status', '==', 'active')
        .get();
      const maxChildren = Math.max(
        1,
        Number(userData.maxChildren || userData.activeSubscription?.seatLimit || 1)
      );
      seatSummary = {
        label: 'Children Seats',
        used: linksSnap.size,
        limit: maxChildren,
      };
    } else if ((role === 'institution_admin' || role === 'teacher') && userData.institutionId) {
      const instRef = db.collection('institutions').doc(String(userData.institutionId));
      const [instSnap, membersSnap] = await Promise.all([
        instRef.get(),
        instRef.collection('members').where('role', '==', 'student').where('status', '==', 'active').get(),
      ]);
      const idata = instSnap.data() || {};
      seatSummary = {
        label: 'Student Seats',
        used: membersSnap.size,
        limit: Number(idata.seatLimit || 25),
        creditPool: Number(idata.creditPool || 0),
        planName: idata.activePlanName || 'School Pilot',
      };
    } else if (role === 'sponsor' || userData.isSponsor) {
      const codesSnap = await db
        .collection('sponsor_codes')
        .where('sponsorId', '==', uid)
        .limit(50)
        .get();
      let used = 0;
      codesSnap.docs.forEach((d) => {
        used += Number(d.data()?.used_count || 0);
      });
      const limit = Number(
        userData.maxBeneficiaries || userData.activeSubscription?.seatLimit || 0
      );
      seatSummary = {
        label: 'Beneficiary Seats',
        used,
        limit,
      };
    }

    return {
      ok: true,
      role,
      tierLevel: effective.tierLevel,
      hasActivePaidPlan: effective.hasActivePaidPlan,
      fairUseUnlimitedText: effective.fairUseUnlimitedText,
      sources: effective.sources,
      connections: effective.connections || [],
      entitlements: effective.entitlements,
      quotas: effective.quotas,
      wallets: {
        personalCredits: Number(userData.ai_credits || 0),
        orgCredits: Number(userData.org_credits || 0),
        voiceTurnsAddon: Number(userData.voice_turns_addon || 0),
        hdImagesAddon: Number(userData.hd_images_addon || 0),
      },
      usage: {
        dayKey,
        monthKey,
        voiceTurnsToday: Number(dayData.voiceTurns || 0),
        voiceTurnsMonth: Number(monthData.voiceTurns || 0),
        hdImagesToday: Number(dayData.hdImages || 0),
        hdImagesMonth: Number(monthData.hdImages || 0),
        textTurnsToday: Number(dayData.textTurns || 0),
      },
      seatSummary,
    };
  }
);

/**
 * Safely reconciles a batch of expired subscription documents without clobbering
 * owners who have already renewed onto a newer `activeSubscription.subscriptionId`.
 */
async function reconcileExpiredSubscriptionsRun(firestoreDb = db) {
  const nowTs = admin.firestore.Timestamp.now();
  const nowMs = nowTs.toMillis ? nowTs.toMillis() : Date.now();
  let totalExpired = 0;
  let pagesProcessed = 0;
  const MAX_PAGES = 25;

  while (pagesProcessed < MAX_PAGES) {
    pagesProcessed += 1;
    const expiredSnap = await firestoreDb
      .collection('subscriptions')
      .where('status', '==', 'active')
      .where('expiresAt', '<=', nowTs)
      .limit(200)
      .get();

    if (expiredSnap.empty) {
      break;
    }

    // Pre-fetch owner documents in parallel so we NEVER expire an owner whose
    // `activeSubscription.subscriptionId` points to a newer renewal!
    const ownerChecks = await Promise.all(
      expiredSnap.docs.map(async (docSnap) => {
        const sub = docSnap.data() || {};
        if (sub.ownerType === 'institution' && sub.institutionId) {
          const instRef = firestoreDb.collection('institutions').doc(String(sub.institutionId));
          const instSnap = await instRef.get();
          return { docSnap, sub, targetType: 'institution', targetRef: instRef, targetSnap: instSnap };
        }
        if (sub.ownerUid) {
          const userRef = firestoreDb.collection('users').doc(String(sub.ownerUid));
          const userSnap = await userRef.get();
          return { docSnap, sub, targetType: 'user', targetRef: userRef, targetSnap: userSnap };
        }
        return { docSnap, sub, targetType: 'none', targetRef: null, targetSnap: null };
      })
    );

    const batch = firestoreDb.batch();
    for (const { docSnap, sub, targetType, targetRef, targetSnap } of ownerChecks) {
      batch.update(docSnap.ref, {
        status: 'expired',
        expiredAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      if (!targetRef || !targetSnap || !targetSnap.exists) continue;
      const ownerData = targetSnap.data() || {};
      const currentActiveSub = ownerData.activeSubscription || null;
      const currentSubId = currentActiveSub?.subscriptionId
        ? String(currentActiveSub.subscriptionId)
        : '';

      // If owner already renewed onto a different subscription ID, do NOT wipe their active plan!
      if (currentSubId && currentSubId !== docSnap.id) {
        continue;
      }
      // If activeSubscription has no subscriptionId, verify its own expiresAt has actually passed
      const ownerExpMs =
        currentActiveSub?.expiresAt?.toMillis?.() ||
        ownerData.subscriptionExpiresAt?.toMillis?.() ||
        0;
      if (!currentSubId && ownerExpMs > nowMs) {
        continue;
      }

      if (targetType === 'institution') {
        batch.set(
          targetRef,
          {
            'activeSubscription.status': 'expired',
            verificationStatus: 'expired',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      } else if (targetType === 'user') {
        const updates = {
          'activeSubscription.status': 'expired',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        if (sub.audience === 'student') {
          updates.is_unlimited = false;
          updates.ai_unlimited = false;
        }
        batch.set(targetRef, updates, { merge: true });
      }
    }

    await batch.commit();
    totalExpired += expiredSnap.size;
    if (expiredSnap.size < 200) {
      break;
    }
  }

  console.log(`[reconcileExpiredSubscriptions] Expired ${totalExpired} subscription(s) across ${pagesProcessed} page(s).`);
  return { totalExpired, pagesProcessed };
}

/**
 * Daily scheduled job (01:00 Africa/Lagos) to expire overdue subscriptions cleanly
 * and clear stale `is_unlimited` flags so expired plans never remain active forever.
 */
exports.reconcileExpiredSubscriptions = onSchedule(
  {
    schedule: '0 1 * * *',
    timeZone: 'Africa/Lagos',
    region: 'us-central1',
    memory: '256MiB',
  },
  async () => {
    await reconcileExpiredSubscriptionsRun(db);
  }
);
exports._reconcileExpiredSubscriptionsRun = reconcileExpiredSubscriptionsRun;

/**
 * Admin-only wallet adjustment tool (adjust personal AI credits, org credits,
 * voice boost turns, or HD image boost units with full audit trail).
 */
exports.adjustUserWalletAdmin = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    await assertCallerIsAdmin(request.auth);

    const {
      targetEmail,
      targetUid,
      creditsDelta = 0,
      voiceTurnsDelta = 0,
      hdImagesDelta = 0,
      reason = 'Admin wallet adjustment',
    } = request.data || {};

    let uid = typeof targetUid === 'string' ? targetUid.trim() : '';
    if (!uid && typeof targetEmail === 'string' && targetEmail.trim()) {
      const q = await db
        .collection('users')
        .where('email', '==', targetEmail.trim().toLowerCase())
        .limit(1)
        .get();
      if (q.empty) {
        throw new HttpsError('not-found', `No user found with email ${targetEmail}.`);
      }
      uid = q.docs[0].id;
    }
    if (!uid) {
      throw new HttpsError('invalid-argument', 'Provide targetEmail or targetUid.');
    }

    const cDelta = Math.trunc(Number(creditsDelta || 0));
    const vDelta = Math.trunc(Number(voiceTurnsDelta || 0));
    const iDelta = Math.trunc(Number(hdImagesDelta || 0));
    if (cDelta === 0 && vDelta === 0 && iDelta === 0) {
      throw new HttpsError('invalid-argument', 'Specify at least one non-zero adjustment.');
    }

    const userRef = db.collection('users').doc(uid);
    const updated = await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists) {
        throw new HttpsError('not-found', 'Target user not found.');
      }
      const d = snap.data() || {};
      const nextCredits = Math.max(0, Number(d.ai_credits || 0) + cDelta);
      const nextVoice = Math.max(0, Number(d.voice_turns_addon || 0) + vDelta);
      const nextImages = Math.max(0, Number(d.hd_images_addon || 0) + iDelta);

      tx.update(userRef, {
        ai_credits: nextCredits,
        voice_turns_addon: nextVoice,
        hd_images_addon: nextImages,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      const txnRef = userRef.collection('transaction_history').doc();
      tx.set(txnRef, {
        type: 'admin_adjustment',
        amount: cDelta,
        voiceTurnsAdded: vDelta,
        hdImagesAdded: iDelta,
        description: String(reason || 'Admin wallet adjustment').slice(0, 200),
        adminUid: request.auth.uid,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        uid,
        fullName: d.fullName || d.displayName || d.email || uid,
        email: d.email || '',
        ai_credits: nextCredits,
        voice_turns_addon: nextVoice,
        hd_images_addon: nextImages,
      };
    });

    await db.collection('admin_audit_logs').add({
      action: 'adjustUserWalletAdmin',
      adminUid: request.auth.uid,
      targetUid: uid,
      creditsDelta: cDelta,
      voiceTurnsDelta: vDelta,
      hdImagesDelta: iDelta,
      reason: String(reason || '').slice(0, 200),
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { ok: true, ...updated };
  }
);
