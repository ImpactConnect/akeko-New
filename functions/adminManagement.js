/**
 * Unified Audited Admin Operations Cloud Function (`manageAdminOperations`)
 *
 * Centralizes privileged admin mutations behind strict Admin SDK verification
 * and automatic `admin_audit_logs` journaling:
 *  - Users: `get_user_360`, `update_user_role`, `delete_user_clean`
 *  - Mentorship: `approve_mentor`, `reject_mentor`, `update_mentor_status`
 *  - Families & Institutions: `update_child_guardrails`, `revoke_family_invite_code`, `update_institution_admin`
 *  - Subscriptions: `cancel_or_extend_subscription`
 *  - Exam Prep & Challenges: `sample_challenge_questions`, `scan_orphan_subjects`, `delete_orphan_subject`
 *  - Community: `delete_study_group_cascade`
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const ALLOWED_ROLES = new Set([
  'student',
  'parent',
  'institution_admin',
  'teacher',
  'counselor',
  'mentor',
  'tutor',
  'sponsor',
  'admin',
]);

async function assertAdmin(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Administrator authentication required.');
  }
  const uid = request.auth.uid;
  if (request.auth.token && request.auth.token.admin === true) {
    return uid;
  }
  const [adminDoc, userDoc] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);
  if (adminDoc.exists) return uid;
  if (userDoc.exists) {
    const data = userDoc.data() || {};
    const role = String(data.role || '').toLowerCase();
    if (
      role === 'admin' ||
      role === 'super_admin' ||
      role === 'superadmin' ||
      role === 'owner' ||
      data.isAdmin === true
    ) {
      return uid;
    }
  }
  throw new HttpsError('permission-denied', 'Administrator privileges required.');
}

async function writeAuditLog(adminUid, action, targetUid, summary, extra = {}) {
  try {
    await db.collection('admin_audit_logs').add({
      action,
      adminUid,
      targetUid: targetUid || null,
      summary: summary || action,
      ...extra,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('[adminManagement] Failed to write audit log:', err.message);
  }
}

function serializeDoc(doc) {
  const data = doc.data() || {};
  const out = { id: doc.id };
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v.toDate === 'function') {
      out[k] = v.toDate().toISOString();
    } else {
      out[k] = v;
    }
  }
  return out;
}

exports.manageAdminOperations = onCall(
  {
    region: 'us-central1',
    cors: true,
    timeoutSeconds: 300,
    memory: '512MiB',
  },
  async (request) => {
    const adminUid = await assertAdmin(request);
    const data = request.data || {};
    const action = String(data.action || '').trim();

    if (!action) {
      throw new HttpsError('invalid-argument', 'Missing action parameter.');
    }

    switch (action) {
      /* ------------------------------------------------------------------ */
      /*  USER 360° AGGREGATOR                                              */
      /* ------------------------------------------------------------------ */
      case 'get_user_360': {
        const uid = String(data.uid || '').trim();
        if (!uid) throw new HttpsError('invalid-argument', 'Missing uid.');

        const [
          userDoc,
          txnsSnap,
          subsSnap,
          countersSnap,
          redeemedSnap,
          parentLinksSnap,
          childLinksSnap,
          examsSnap,
        ] = await Promise.all([
          db.collection('users').doc(uid).get(),
          db.collection('users').doc(uid).collection('transaction_history').orderBy('timestamp', 'desc').limit(25).get().catch(() => ({ docs: [] })),
          db.collection('subscriptions').where('ownerUid', '==', uid).limit(20).get().catch(() => ({ docs: [] })),
          db.collection('users').doc(uid).collection('usage_counters').limit(12).get().catch(() => ({ docs: [] })),
          db.collection('users').doc(uid).collection('redeemed_codes').limit(20).get().catch(() => ({ docs: [] })),
          db.collection('parent_child_links').where('parentUid', '==', uid).limit(20).get().catch(() => ({ docs: [] })),
          db.collection('parent_child_links').where('childUid', '==', uid).limit(10).get().catch(() => ({ docs: [] })),
          db.doc('exam_prep/sessions').collection('items').where('user_id', '==', uid).limit(20).get().catch(() => ({ docs: [] })),
        ]);

        return {
          ok: true,
          user: userDoc.exists ? serializeDoc(userDoc) : null,
          transactions: txnsSnap.docs.map(serializeDoc),
          subscriptions: subsSnap.docs.map(serializeDoc),
          usageCounters: countersSnap.docs.map(serializeDoc),
          redeemedCodes: redeemedSnap.docs.map(serializeDoc),
          parentLinks: parentLinksSnap.docs.map(serializeDoc),
          childLinks: childLinksSnap.docs.map(serializeDoc),
          recentExams: examsSnap.docs.map(serializeDoc),
        };
      }

      /* ------------------------------------------------------------------ */
      /*  UPDATE USER ROLE (ALL ROLES + SELF-DEMOTION GUARD)                */
      /* ------------------------------------------------------------------ */
      case 'update_user_role': {
        const uid = String(data.uid || '').trim();
        const role = String(data.role || '').trim().toLowerCase();
        const reason = String(data.reason || '').trim();
        if (!uid || !ALLOWED_ROLES.has(role)) {
          throw new HttpsError('invalid-argument', `Invalid uid or role "${role}".`);
        }
        if (uid === adminUid && role !== 'admin') {
          throw new HttpsError('failed-precondition', 'You cannot demote your own admin account.');
        }

        const updatePayload = {
          role,
          isAdmin: role === 'admin',
          isSponsor: role === 'sponsor',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        await db.collection('users').doc(uid).set(updatePayload, { merge: true });

        // Synchronize admins/{uid} collection & Firebase Auth custom claims on promotion/demotion
        if (role === 'admin') {
          await db.collection('admins').doc(uid).set(
            {
              uid,
              grantedBy: adminUid,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          await admin.auth().setCustomUserClaims(uid, { admin: true }).catch(() => {});
        } else {
          await db.collection('admins').doc(uid).delete().catch(() => {});
          await admin.auth().setCustomUserClaims(uid, { admin: false }).catch(() => {});
          await admin.auth().revokeRefreshTokens(uid).catch(() => {});
        }

        await writeAuditLog(adminUid, 'update_user_role', uid, `Changed role to ${role}`, { role, reason });
        return { ok: true, uid, role };
      }

      /* ------------------------------------------------------------------ */
      /*  NDPR-CLEAN USER DELETION (AUTH + FIRESTORE + LINKS)               */
      /* ------------------------------------------------------------------ */
      case 'delete_user_clean': {
        const uid = String(data.uid || '').trim();
        const reason = String(data.reason || 'Admin account removal').trim();
        if (!uid) throw new HttpsError('invalid-argument', 'Missing uid.');
        if (uid === adminUid) {
          throw new HttpsError('failed-precondition', 'You cannot delete your own admin account.');
        }

        const userRef = db.collection('users').doc(uid);
        const userSnap = await userRef.get();
        const instId = userSnap.exists ? String(userSnap.data()?.institutionId || '') : '';

        // Clean parent_child_links referencing this user
        const [asParent, asChild] = await Promise.all([
          db.collection('parent_child_links').where('parentUid', '==', uid).get(),
          db.collection('parent_child_links').where('childUid', '==', uid).get(),
        ]);
        const batch = db.batch();
        for (const doc of [...asParent.docs, ...asChild.docs]) {
          batch.update(doc.ref, {
            status: 'revoked',
            revokedAt: admin.firestore.FieldValue.serverTimestamp(),
            revokedBy: adminUid,
          });
        }
        if (instId) {
          batch.delete(db.collection('institutions').doc(instId).collection('members').doc(uid));
        }
        await batch.commit();

        // Recursive delete user doc + subcollections
        await db.recursiveDelete(userRef);

        // Delete Firebase Auth account if it exists
        try {
          await admin.auth().deleteUser(uid);
        } catch (authErr) {
          if (authErr.code !== 'auth/user-not-found') {
            console.warn('[delete_user_clean] Auth delete warning:', authErr.message);
          }
        }

        await writeAuditLog(adminUid, 'delete_user_clean', uid, reason);
        return { ok: true, uid };
      }

      /* ------------------------------------------------------------------ */
      /*  ATOMIC MENTOR APPROVAL / REJECTION / STATUS                       */
      /* ------------------------------------------------------------------ */
      case 'approve_mentor': {
        const applicationId = String(data.applicationId || '').trim();
        if (!applicationId) throw new HttpsError('invalid-argument', 'Missing applicationId.');

        const appRef = db.collection('mentor_applications').doc(applicationId);
        const appSnap = await appRef.get();
        if (!appSnap.exists) {
          throw new HttpsError('not-found', 'Mentor application not found.');
        }
        const appData = appSnap.data() || {};
        const userId = String(appData.userId || applicationId).trim();
        if (!userId) {
          throw new HttpsError('failed-precondition', 'Application is missing userId.');
        }

        const batch = db.batch();
        const mentorRef = db.collection('mentors').doc(userId);
        batch.set(
          mentorRef,
          {
            ...appData,
            userId,
            applicationId,
            status: 'approved',
            isActive: true,
            verified: true,
            approvedBy: adminUid,
            approvedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        batch.update(appRef, {
          status: 'approved',
          reviewedBy: adminUid,
          reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        batch.set(
          db.collection('users').doc(userId),
          {
            role: 'mentor',
            verified: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        const approvedNotif = {
          type: 'mentor_approved',
          title: 'Mentor Application Approved',
          body: 'Welcome to the Akeko+ Verified Mentor Network. Your mentor profile is now live.',
          route: '/mentorship',
          read: false,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        batch.set(db.collection('notifications').doc(), { userId, ...approvedNotif });
        batch.set(db.collection('users').doc(userId).collection('notifications').doc(), approvedNotif);
        await batch.commit();

        await writeAuditLog(adminUid, 'approve_mentor', userId, `Approved mentor application ${applicationId}`);
        return { ok: true, userId, applicationId };
      }

      case 'reject_mentor': {
        const applicationId = String(data.applicationId || '').trim();
        const reason = String(data.reason || 'Application did not meet current criteria.').trim();
        if (!applicationId) throw new HttpsError('invalid-argument', 'Missing applicationId.');

        const appRef = db.collection('mentor_applications').doc(applicationId);
        const appSnap = await appRef.get();
        if (!appSnap.exists) throw new HttpsError('not-found', 'Application not found.');
        const userId = String(appSnap.data()?.userId || '').trim();

        const batch = db.batch();
        batch.update(appRef, {
          status: 'rejected',
          rejectionReason: reason,
          reviewedBy: adminUid,
          reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        if (userId) {
          const rejectedNotif = {
            type: 'mentor_rejected',
            title: 'Mentor Application Update',
            body: `Your mentor application was not approved at this time: ${reason}`,
            route: '/mentorship',
            read: false,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          };
          batch.set(db.collection('notifications').doc(), { userId, ...rejectedNotif });
          batch.set(db.collection('users').doc(userId).collection('notifications').doc(), rejectedNotif);
        }
        await batch.commit();

        await writeAuditLog(adminUid, 'reject_mentor', userId || applicationId, reason, { applicationId });
        return { ok: true, applicationId };
      }

      case 'update_mentor_status': {
        const mentorId = String(data.mentorId || '').trim();
        if (!mentorId) throw new HttpsError('invalid-argument', 'Missing mentorId.');
        const patch = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
        if (typeof data.isActive === 'boolean') patch.isActive = data.isActive;
        if (typeof data.verified === 'boolean') patch.verified = data.verified;
        if (typeof data.featured === 'boolean') patch.featured = data.featured;

        await db.collection('mentors').doc(mentorId).set(patch, { merge: true });
        await writeAuditLog(adminUid, 'update_mentor_status', mentorId, 'Updated mentor status flags', patch);
        return { ok: true, mentorId };
      }

      /* ------------------------------------------------------------------ */
      /*  FAMILY GUARDRAILS (MIRRORED TO BOTH LINK & CHILD USER DOC)        */
      /* ------------------------------------------------------------------ */
      case 'update_child_guardrails': {
        const linkId = String(data.linkId || '').trim();
        if (!linkId) throw new HttpsError('invalid-argument', 'Missing linkId.');

        const linkRef = db.collection('parent_child_links').doc(linkId);
        const linkSnap = await linkRef.get();
        if (!linkSnap.exists) throw new HttpsError('not-found', 'Parent-child link not found.');
        const linkData = linkSnap.data() || {};
        const childUid = String(linkData.childUid || '').trim();

        const weeklyCreditAllowance = Math.max(0, Number(data.weeklyCreditAllowance ?? linkData.weeklyCreditAllowance ?? 100));
        const restrictCommunityDm = Boolean(data.restrictCommunityDm);
        const examFocusMode = Boolean(data.examFocusMode);
        const accountPaused = Boolean(data.accountPaused);
        const quietHoursStart = data.quietHoursStart ? String(data.quietHoursStart) : null;
        const quietHoursEnd = data.quietHoursEnd ? String(data.quietHoursEnd) : null;

        const guardrails = {
          restrictCommunityDm,
          examFocusMode,
          accountPaused,
          quietHoursStart,
          quietHoursEnd,
          updatedByAdmin: adminUid,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        const batch = db.batch();
        batch.set(
          linkRef,
          {
            weeklyCreditAllowance,
            permissions: {
              ...(linkData.permissions || {}),
              restrictCommunityDm,
              examFocusMode,
              accountPaused,
            },
            guardrails,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        if (childUid) {
          batch.set(
            db.collection('users').doc(childUid),
            {
              parentGuardrails: guardrails,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();

        await writeAuditLog(
          adminUid,
          'update_child_guardrails',
          childUid || linkId,
          `Updated family guardrails (DM restricted: ${restrictCommunityDm}, allowance: ${weeklyCreditAllowance})`,
          { linkId, restrictCommunityDm, examFocusMode, accountPaused, weeklyCreditAllowance }
        );
        return { ok: true, linkId, childUid };
      }

      case 'revoke_family_invite_code': {
        const codeId = String(data.codeId || '').trim();
        if (!codeId) throw new HttpsError('invalid-argument', 'Missing codeId.');
        await db.collection('family_invite_codes').doc(codeId).delete();
        await writeAuditLog(adminUid, 'revoke_family_invite_code', codeId, `Revoked family invite code ${codeId}`);
        return { ok: true, codeId };
      }

      /* ------------------------------------------------------------------ */
      /*  INSTITUTION UPDATE (VERIFICATION / QUOTAS / SUSPENSION)           */
      /* ------------------------------------------------------------------ */
      case 'update_institution_admin': {
        const instId = String(data.instId || '').trim();
        if (!instId) throw new HttpsError('invalid-argument', 'Missing instId.');
        const patch = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
        if (data.verificationStatus) {
          patch.verificationStatus = String(data.verificationStatus);
        }
        if (data.seatLimit !== undefined) {
          patch.seatLimit = Math.max(1, Number(data.seatLimit) || 25);
        }
        if (data.creditPool !== undefined) {
          patch.creditPool = Math.max(0, Number(data.creditPool) || 0);
        }
        await db.collection('institutions').doc(instId).set(patch, { merge: true });
        await writeAuditLog(adminUid, 'update_institution_admin', instId, 'Updated institution settings', patch);
        return { ok: true, instId };
      }

      /* ------------------------------------------------------------------ */
      /*  SUBSCRIPTION LIFECYCLE (CANCEL OR EXTEND)                         */
      /* ------------------------------------------------------------------ */
      case 'cancel_or_extend_subscription': {
        const subId = String(data.subId || '').trim();
        const mode = String(data.mode || '').trim(); // 'cancel' | 'extend'
        const extendDays = Math.max(1, Number(data.extendDays || 30));
        const reason = String(data.reason || '').trim();
        if (!subId || !['cancel', 'extend'].includes(mode)) {
          throw new HttpsError('invalid-argument', 'Invalid subId or mode.');
        }

        const subRef = db.collection('subscriptions').doc(subId);
        const subSnap = await subRef.get();
        if (!subSnap.exists) throw new HttpsError('not-found', 'Subscription not found.');
        const sub = subSnap.data() || {};
        const ownerUid = String(sub.ownerUid || '').trim();

        const batch = db.batch();
        const instId = sub.ownerType === 'institution' && sub.institutionId
          ? String(sub.institutionId).trim()
          : '';
        if (mode === 'cancel') {
          batch.update(subRef, {
            status: 'cancelled',
            cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
            cancelledBy: adminUid,
            cancelReason: reason || 'Cancelled by administrator',
          });
          if (ownerUid) {
            batch.set(
              db.collection('users').doc(ownerUid),
              {
                activeSubscription: admin.firestore.FieldValue.delete(),
                subscriptionExpiresAt: admin.firestore.FieldValue.delete(),
                is_unlimited: false,
                ai_unlimited: false,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
          if (instId) {
            batch.set(
              db.collection('institutions').doc(instId),
              {
                'activeSubscription.status': 'cancelled',
                verificationStatus: 'expired',
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
        } else {
          const baseDate = sub.expiresAt && typeof sub.expiresAt.toDate === 'function'
            ? sub.expiresAt.toDate()
            : new Date();
          const baseMs = Math.max(Date.now(), baseDate.getTime());
          const nextExpiry = admin.firestore.Timestamp.fromMillis(
            baseMs + extendDays * 24 * 60 * 60 * 1000
          );
          batch.update(subRef, {
            status: 'active',
            expiresAt: nextExpiry,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          if (ownerUid) {
            batch.set(
              db.collection('users').doc(ownerUid),
              {
                subscriptionExpiresAt: nextExpiry,
                'activeSubscription.expiresAt': nextExpiry,
                'activeSubscription.status': 'active',
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
          if (instId) {
            batch.set(
              db.collection('institutions').doc(instId),
              {
                subscriptionExpiresAt: nextExpiry,
                'activeSubscription.expiresAt': nextExpiry,
                'activeSubscription.status': 'active',
                verificationStatus: 'active',
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
        }
        await batch.commit();

        await writeAuditLog(
          adminUid,
          `subscription_${mode}`,
          ownerUid || subId,
          mode === 'cancel' ? `Cancelled subscription ${subId}` : `Extended subscription ${subId} by ${extendDays}d`,
          { subId, extendDays, reason }
        );
        return { ok: true, subId, mode };
      }

      /* ------------------------------------------------------------------ */
      /*  CHALLENGE QUESTION SAMPLING (ANSWER-KEY-FREE + MEDIA/CHAIN SAFE)  */
      /* ------------------------------------------------------------------ */
      case 'sample_challenge_questions': {
        const examType = String(data.examType || '').trim();
        const subject = String(data.subject || '').trim();
        const qType = String(data.questionType || 'MCQ').trim();
        const year = data.year ? String(data.year).trim() : '';
        const count = Math.min(60, Math.max(1, Number(data.count || 20)));

        if (!examType || !subject) {
          throw new HttpsError('invalid-argument', 'Missing examType or subject.');
        }

        let query = db.collection('past_questions').doc(examType).collection(subject);
        if (year && year !== 'All') {
          query = query.where('year', '==', year);
        }
        const snap = await query.limit(Math.max(120, count * 4)).get();

        // Filter valid question docs, excluding stimuli/passages/metadata docs
        const candidates = [];
        for (const doc of snap.docs) {
          if (doc.id === 'stimuli' || doc.id === 'passages' || doc.id.startsWith('_')) continue;
          const q = doc.data() || {};
          const docType = String(q.type || q.question_type || 'MCQ').toUpperCase();
          if (qType.toUpperCase() === 'MCQ' && docType !== 'MCQ' && docType !== 'OBJ' && docType !== 'OBJECTIVE') {
            continue;
          }
          if (qType.toUpperCase() === 'THEORY' && docType !== 'THEORY' && docType !== 'ESSAY') {
            continue;
          }
          const text = String(q.question_text || q.question || '').trim();
          if (!text) continue;
          const opts = Array.isArray(q.options) ? q.options : [];
          if (qType.toUpperCase() === 'MCQ' && opts.length < 2) continue;

          // Respect Answer-Key-Free architecture: preserve ai_resolved_answer or pinned answer, never fabricate 'A'
          const resolvedAnswer = q.correct_answer || q.correctAnswer || q.ai_resolved_answer || null;
          candidates.push({
            id: doc.id,
            question_number: q.question_number ?? null,
            year: q.year ? String(q.year) : null,
            type: docType,
            question: text,
            question_text: text,
            options: opts,
            correctAnswer: resolvedAnswer,
            correct_answer: resolvedAnswer,
            ai_resolved_answer: q.ai_resolved_answer || null,
            explanation: q.explanation || q.ai_explanation || '',
            topic: q.topic || '',
            instruction: q.instruction || '',
            passage: q.passage || q.section_text || '',
            media_url: q.media_url || q.image_url || null,
            stimulus_id: q.stimulus_id || null,
            sub_questions: Array.isArray(q.sub_questions) ? q.sub_questions : [],
          });
        }

        // Fisher-Yates shuffle
        for (let i = candidates.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }

        return {
          ok: true,
          totalMatched: candidates.length,
          questions: candidates.slice(0, count),
        };
      }

      /* ------------------------------------------------------------------ */
      /*  SERVER-SIDE ORPHAN SUBJECT SCAN & RECURSIVE CLEANUP               */
      /* ------------------------------------------------------------------ */
      case 'scan_orphan_subjects': {
        const configDoc = await db.collection('exam_config').doc('metadata').get();
        const configData = configDoc.exists ? (configDoc.data() || {}) : {};
        const subjectsMap = configData.subjects || {};
        const examTypes = Array.isArray(configData.examTypes)
          ? configData.examTypes
          : Object.keys(subjectsMap);

        const orphans = [];
        for (const examType of examTypes) {
          const registered = new Set(
            Array.isArray(subjectsMap[examType]) ? subjectsMap[examType] : []
          );
          const subCols = await db.collection('past_questions').doc(examType).listCollections();
          for (const col of subCols) {
            if (!registered.has(col.id)) {
              const countSnap = await col.count().get();
              orphans.push({
                examType,
                subject: col.id,
                docCount: countSnap.count || 0,
              });
            }
          }
        }
        return { ok: true, orphans };
      }

      case 'delete_orphan_subject': {
        const examType = String(data.examType || '').trim();
        const subject = String(data.subject || '').trim();
        if (!examType || !subject) {
          throw new HttpsError('invalid-argument', 'Missing examType or subject.');
        }
        const colRef = db.collection('past_questions').doc(examType).collection(subject);
        await db.recursiveDelete(colRef);
        await writeAuditLog(
          adminUid,
          'delete_orphan_subject',
          `${examType}/${subject}`,
          `Recursively deleted orphaned subject bank ${examType} / ${subject}`
        );
        return { ok: true, examType, subject };
      }

      /* ------------------------------------------------------------------ */
      /*  CASCADE DELETE STUDY GROUP / HUB                                  */
      /* ------------------------------------------------------------------ */
      case 'delete_study_group_cascade': {
        const hubId = String(data.hubId || '').trim();
        if (!hubId) throw new HttpsError('invalid-argument', 'Missing hubId.');
        const hubRef = db.collection('communityHubs').doc(hubId);

        // Clean members' joinedHubs references first
        const membersSnap = await hubRef.collection('members').get();
        const memberUids = membersSnap.docs.map((d) => d.id);
        for (let i = 0; i < memberUids.length; i += 400) {
          const chunk = memberUids.slice(i, i + 400);
          const batch = db.batch();
          for (const mUid of chunk) {
            batch.delete(db.collection('users').doc(mUid).collection('joinedHubs').doc(hubId));
          }
          await batch.commit();
        }

        await db.recursiveDelete(hubRef);
        await writeAuditLog(
          adminUid,
          'delete_study_group_cascade',
          hubId,
          `Cascade-deleted study group ${hubId} and ${memberUids.length} member references`
        );
        return { ok: true, hubId, cleanedMembers: memberUids.length };
      }

      default:
        throw new HttpsError('invalid-argument', `Unsupported admin action "${action}".`);
    }
  }
);
