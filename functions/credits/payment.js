/**
 * Payment Verification, Role-Aware Subscription Fulfillment & Paystack Webhook
 * Supports Admin-authored `subscription_plans` (with legacy `credit_plans` fallback),
 * Student / Parent / Institution / Sponsor / Add-On fulfillment, promo discounts,
 * and idempotent HMAC-SHA512 Paystack webhook handling.
 */

const crypto = require('crypto');
const https = require('https');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { toMillis } = require('../utils/entitlementEngine');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

function normalizeAudience(planData) {
  const raw = String(planData.audience || planData.plan_type || 'student').toLowerCase();
  if (raw === 'parent' || raw === 'family' || raw === 'family_pool') return 'parent';
  if (raw === 'institution' || raw === 'school' || raw === 'institution_termly') return 'institution';
  if (raw === 'sponsor' || raw === 'foundation') return 'sponsor';
  if (raw === 'addon' || raw === 'topup' || raw === 'boost') return 'addon';
  return 'student';
}

function buildPlanSnapshot(planId, planData) {
  const audience = normalizeAudience(planData);
  const validityDays = Math.max(1, Number(planData.validity_days || 30));
  const legacyCredits = Number(planData.credits || 0);
  const rawQuotas = planData.quotas && typeof planData.quotas === 'object' ? planData.quotas : {};
  const rawSeats =
    planData.seat_config && typeof planData.seat_config === 'object' ? planData.seat_config : {};
  const rawEnt =
    planData.entitlements && typeof planData.entitlements === 'object' ? planData.entitlements : {};

  const isUnlimitedLegacy = planData.is_unlimited === true || planData.ai_unlimited === true;
  const tierLevel = Number(
    planData.tier_level !== undefined
      ? planData.tier_level
      : isUnlimitedLegacy
        ? 2
        : Number(planData.price_ngn ?? planData.price ?? 0) > 0
          ? 1
          : 0
  );

  const maxStudentSeats = Math.max(
    1,
    Number(rawSeats.max_student_seats ?? planData.seat_allowance ?? 1)
  );
  const maxStaffSeats = Math.max(
    1,
    Number(rawSeats.max_staff_seats ?? (audience === 'institution' ? 5 : 1))
  );

  return {
    id: planId,
    name: String(planData.name || 'Akeko+ Plan'),
    slug: String(planData.slug || planId),
    audience,
    tier_level: tierLevel,
    billing_cycle: String(planData.billing_cycle || (validityDays >= 85 ? 'termly' : 'monthly')),
    validity_days: validityDays,
    price_ngn: Number(planData.price_ngn ?? planData.price ?? 0),
    currency: String(planData.currency || 'NGN').toUpperCase(),
    is_unlimited: isUnlimitedLegacy,
    fair_use_unlimited_text:
      planData.fair_use_unlimited_text === true || isUnlimitedLegacy || tierLevel >= 2,
    seat_config: {
      max_student_seats: maxStudentSeats,
      max_staff_seats: maxStaffSeats,
      allocation_mode: String(
        rawSeats.allocation_mode || (audience === 'student' ? 'individual' : 'per_seat')
      ),
    },
    quotas: {
      monthly_ai_credits: Number(rawQuotas.monthly_ai_credits ?? legacyCredits),
      pool_bonus_credits: Number(rawQuotas.pool_bonus_credits ?? 0),
      monthly_voice_turns: Number(
        rawQuotas.monthly_voice_turns ?? (isUnlimitedLegacy ? 120 : tierLevel >= 1 ? 40 : 5)
      ),
      daily_voice_turn_cap: Number(
        rawQuotas.daily_voice_turn_cap ?? (isUnlimitedLegacy ? 20 : 8)
      ),
      monthly_hd_images: Number(
        rawQuotas.monthly_hd_images ?? (isUnlimitedLegacy ? 45 : tierLevel >= 1 ? 10 : 0)
      ),
      daily_hd_image_cap: Number(
        rawQuotas.daily_hd_image_cap ?? (isUnlimitedLegacy ? 5 : 2)
      ),
      daily_text_turn_fair_use: Number(rawQuotas.daily_text_turn_fair_use ?? 180),
      allow_credit_overage_for_voice: rawQuotas.allow_credit_overage_for_voice !== false,
      allow_credit_overage_for_images: rawQuotas.allow_credit_overage_for_images !== false,
    },
    addon_grants:
      planData.addon_grants && typeof planData.addon_grants === 'object'
        ? {
            credits: Number(planData.addon_grants.credits || 0),
            voice_turns: Number(planData.addon_grants.voice_turns || 0),
            hd_images: Number(planData.addon_grants.hd_images || 0),
            extra_seats: Number(planData.addon_grants.extra_seats || 0),
          }
        : {
            credits: legacyCredits,
            voice_turns: 0,
            hd_images: 0,
            extra_seats: 0,
          },
    entitlements: {
      ai_tutor_text: rawEnt.ai_tutor_text !== false,
      ai_tutor_voice: rawEnt.ai_tutor_voice !== false,
      hd_visual_illustrations: rawEnt.hd_visual_illustrations !== false,
      exam_prep_cbt: rawEnt.exam_prep_cbt !== false,
      theory_ai_grading: rawEnt.theory_ai_grading !== false,
      study_planner: rawEnt.study_planner !== false,
      career_advisor: rawEnt.career_advisor !== false,
      resume_studio_ai: rawEnt.resume_studio_ai !== false,
      mock_interview: rawEnt.mock_interview === true || tierLevel >= 2,
      curriculum_push:
        rawEnt.curriculum_push === true ||
        audience === 'parent' ||
        audience === 'institution' ||
        audience === 'sponsor',
      weakness_exam_generator:
        rawEnt.weakness_exam_generator === true ||
        audience === 'parent' ||
        audience === 'institution' ||
        audience === 'sponsor',
      analytics_csv_export: rawEnt.analytics_csv_export === true || audience === 'institution',
    },
  };
}

async function resolvePlanDoc(planId) {
  const subRef = db.collection('subscription_plans').doc(planId);
  const subSnap = await subRef.get();
  if (subSnap.exists) {
    return { ref: subRef, data: subSnap.data() || {}, collection: 'subscription_plans' };
  }
  const legacyRef = db.collection('credit_plans').doc(planId);
  const legacySnap = await legacyRef.get();
  if (legacySnap.exists) {
    return { ref: legacyRef, data: legacySnap.data() || {}, collection: 'credit_plans' };
  }
  return null;
}

/**
 * Atomic idempotent fulfillment for Paystack purchases, webhooks, and Admin manual grants.
 */
async function fulfillPlanAtomically({
  userId,
  planId,
  planData,
  reference,
  amountKobo,
  currency = 'NGN',
  paymentSource = 'paystack',
  promoCode = null,
  customSeatOverride = null,
  customValidityDays = null,
  grantedByAdminUid = null,
}) {
  const snapshot = buildPlanSnapshot(planId, planData);
  if (customSeatOverride && Number(customSeatOverride) > 0) {
    snapshot.seat_config.max_student_seats = Math.floor(Number(customSeatOverride));
  }
  if (customValidityDays && Number(customValidityDays) > 0) {
    snapshot.validity_days = Math.floor(Number(customValidityDays));
  }

  const processedRef = db.collection('processed_payments').doc(reference);
  const userRef = db.collection('users').doc(userId);

  return db.runTransaction(async (tx) => {
    const [processedDoc, userDoc] = await Promise.all([
      tx.get(processedRef),
      tx.get(userRef),
    ]);

    if (processedDoc.exists) {
      return {
        alreadyProcessed: true,
        ...(processedDoc.data() || {}),
      };
    }

    if (!userDoc.exists) {
      throw new HttpsError('not-found', 'User account not found.');
    }

    const userData = userDoc.data() || {};
    const instId = userData.institutionId ? String(userData.institutionId) : null;
    let instSnap = null;
    let instRef = null;
    if (instId && (snapshot.audience === 'institution' || snapshot.audience === 'addon')) {
      instRef = db.collection('institutions').doc(instId);
      instSnap = await tx.get(instRef);
    }

    // Atomic promo-code validation & redemption lock inside the same ACID transaction
    let promoRef = null;
    let promoRedemptionRef = null;
    if (promoCode) {
      promoRef = db.collection('sponsor_codes').doc(String(promoCode).trim().toUpperCase());
      promoRedemptionRef = promoRef.collection('promo_redemptions').doc(userId);
      const [promoSnap, redemptionSnap] = await Promise.all([
        tx.get(promoRef),
        tx.get(promoRedemptionRef),
      ]);
      if (promoSnap.exists) {
        const pd = promoSnap.data() || {};
        const maxUses = Number(pd.max_uses || 0);
        const usedCount = Number(pd.used_count || 0);
        if (redemptionSnap.exists) {
          throw new HttpsError(
            'already-exists',
            'You have already redeemed this promo code.'
          );
        }
        if (pd.active === false || (maxUses > 0 && usedCount >= maxUses)) {
          throw new HttpsError(
            'failed-precondition',
            'This promo code has reached its redemption limit.'
          );
        }
        tx.update(promoRef, {
          used_count: usedCount + 1,
          last_used: admin.firestore.FieldValue.serverTimestamp(),
        });
        tx.set(promoRedemptionRef, {
          uid: userId,
          reference,
          plan_id: planId,
          redeemedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }

    const nowMs = Date.now();
    const validityMs = snapshot.validity_days * 24 * 60 * 60 * 1000;

    // Record idempotency lock first
    tx.set(processedRef, {
      user_id: userId,
      plan_id: planId,
      plan_name: snapshot.name,
      audience: snapshot.audience,
      amount: amountKobo,
      currency,
      payment_source: paymentSource,
      promo_code: promoCode || null,
      granted_by: grantedByAdminUid || null,
      processed_at: admin.firestore.FieldValue.serverTimestamp(),
    });

    const currentCredits = Number(userData.ai_credits || 0);
    const currentVoiceAddon = Number(userData.voice_turns_addon || 0);
    const currentImgAddon = Number(userData.hd_images_addon || 0);

    // CASE 1: ONE-TIME ADD-ON / BOOST PACK
    if (snapshot.audience === 'addon') {
      const grants = snapshot.addon_grants || {};
      const addCredits = Number(grants.credits || 0);
      const addVoice = Number(grants.voice_turns || 0);
      const addImages = Number(grants.hd_images || 0);
      const addSeats = Number(grants.extra_seats || 0);

      const userUpdates = {
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      if (addCredits > 0) userUpdates.ai_credits = currentCredits + addCredits;
      if (addVoice > 0) userUpdates.voice_turns_addon = currentVoiceAddon + addVoice;
      if (addImages > 0) userUpdates.hd_images_addon = currentImgAddon + addImages;

      if (addSeats > 0) {
        const role = String(userData.role || '').toLowerCase();
        if (role === 'parent') {
          userUpdates.maxChildren = Math.max(1, Number(userData.maxChildren || 1)) + addSeats;
        } else if (role === 'sponsor' || userData.isSponsor) {
          userUpdates.maxBeneficiaries =
            Math.max(0, Number(userData.maxBeneficiaries || 0)) + addSeats;
        }
      }

      tx.update(userRef, userUpdates);

      if (instRef && instSnap?.exists && (addCredits > 0 || addSeats > 0)) {
        const idata = instSnap.data() || {};
        const instUpdates = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
        if (addCredits > 0) instUpdates.creditPool = Number(idata.creditPool || 0) + addCredits;
        if (addSeats > 0) instUpdates.seatLimit = Number(idata.seatLimit || 25) + addSeats;
        tx.update(instRef, instUpdates);
      }

      const historyRef = userRef.collection('transaction_history').doc();
      tx.set(historyRef, {
        type: 'addon_purchase',
        amount: addCredits,
        voiceTurnsAdded: addVoice,
        hdImagesAdded: addImages,
        extraSeatsAdded: addSeats,
        description: `Purchased Add-On: ${snapshot.name}`,
        reference,
        plan_name: snapshot.name,
        price_paid: Math.round(amountKobo / 100),
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        success: true,
        audience: 'addon',
        plan: snapshot.name,
        credits_added: addCredits,
        voice_turns_added: addVoice,
        hd_images_added: addImages,
        extra_seats_added: addSeats,
        new_balance: currentCredits + addCredits,
      };
    }

    // CASE 2: TIME-BOUND SUBSCRIPTION (STUDENT / PARENT / INSTITUTION / SPONSOR)
    const subRef = db.collection('subscriptions').doc();
    let existingExpiryMs = toMillis(
      snapshot.audience === 'institution' && instSnap?.exists
        ? instSnap.data()?.subscriptionExpiresAt
        : userData.subscriptionExpiresAt || userData.activeSubscription?.expiresAt
    );
    const baseStartMs = existingExpiryMs > nowMs ? existingExpiryMs : nowMs;
    const expiresAtDate = new Date(baseStartMs + validityMs);
    const expiresAtTs = admin.firestore.Timestamp.fromDate(expiresAtDate);

    const activeSubSummary = {
      subscriptionId: subRef.id,
      planId,
      planName: snapshot.name,
      audience: snapshot.audience,
      tierLevel: snapshot.tier_level,
      billingCycle: snapshot.billing_cycle,
      status: 'active',
      seatLimit: snapshot.seat_config.max_student_seats,
      staffSeatLimit: snapshot.seat_config.max_staff_seats,
      startedAt: admin.firestore.FieldValue.serverTimestamp(),
      expiresAt: expiresAtTs,
      planSnapshot: snapshot,
    };

    tx.set(subRef, {
      ownerUid: userId,
      ownerType: snapshot.audience === 'institution' ? 'institution' : 'user',
      institutionId: snapshot.audience === 'institution' ? instId : null,
      audience: snapshot.audience,
      planId,
      planName: snapshot.name,
      planSnapshot: snapshot,
      status: 'active',
      seatLimit: snapshot.seat_config.max_student_seats,
      staffSeatLimit: snapshot.seat_config.max_staff_seats,
      startedAt: admin.firestore.FieldValue.serverTimestamp(),
      expiresAt: expiresAtTs,
      paymentSource,
      reference,
      amountPaidKobo: amountKobo,
      currency,
      promoCode: promoCode || null,
      grantedBy: grantedByAdminUid || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const bonusCredits = Number(snapshot.quotas.pool_bonus_credits || 0);
    const monthlyCredits = Number(snapshot.quotas.monthly_ai_credits || 0);
    let creditsGranted = 0;

    if (snapshot.audience === 'institution') {
      if (!instRef || !instSnap?.exists) {
        throw new HttpsError(
          'failed-precondition',
          'Complete your School / Institution setup before activating a school plan.'
        );
      }
      const idata = instSnap.data() || {};
      const currentPool = Number(idata.creditPool || 0);
      const poolAddition = bonusCredits > 0 ? bonusCredits : monthlyCredits;
      creditsGranted = poolAddition;

      tx.update(instRef, {
        seatLimit: snapshot.seat_config.max_student_seats,
        staffSeatLimit: snapshot.seat_config.max_staff_seats,
        creditPool: currentPool + poolAddition,
        activePlanId: planId,
        activePlanName: snapshot.name,
        subscriptionId: subRef.id,
        subscriptionExpiresAt: expiresAtTs,
        activeSubscription: activeSubSummary,
        verificationStatus: 'active',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      tx.update(userRef, {
        activeSubscription: activeSubSummary,
        subscriptionExpiresAt: expiresAtTs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (snapshot.audience === 'parent') {
      const poolAddition = bonusCredits > 0 ? bonusCredits : monthlyCredits;
      creditsGranted = poolAddition;
      tx.update(userRef, {
        ai_credits: currentCredits + poolAddition,
        maxChildren: snapshot.seat_config.max_student_seats,
        activeSubscription: activeSubSummary,
        subscriptionExpiresAt: expiresAtTs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else if (snapshot.audience === 'sponsor') {
      const poolAddition = bonusCredits > 0 ? bonusCredits : monthlyCredits;
      creditsGranted = poolAddition;
      tx.update(userRef, {
        isSponsor: true,
        ai_credits: currentCredits + poolAddition,
        maxBeneficiaries: snapshot.seat_config.max_student_seats,
        activeSubscription: activeSubSummary,
        subscriptionExpiresAt: expiresAtTs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      // Single Student subscription
      creditsGranted = monthlyCredits;
      const grantsFairUseUnlimited =
        snapshot.fair_use_unlimited_text === true || snapshot.is_unlimited === true;
      tx.update(userRef, {
        ai_credits: currentCredits + monthlyCredits,
        is_unlimited: grantsFairUseUnlimited,
        ai_unlimited: grantsFairUseUnlimited,
        activeSubscription: activeSubSummary,
        subscriptionExpiresAt: expiresAtTs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    const historyRef = userRef.collection('transaction_history').doc();
    tx.set(historyRef, {
      type: paymentSource === 'admin_grant' ? 'admin_grant' : 'subscription',
      amount: creditsGranted,
      description: `Activated ${snapshot.name} (${snapshot.validity_days} days)`,
      reference,
      subscriptionId: subRef.id,
      plan_id: planId,
      plan_name: snapshot.name,
      price_paid: Math.round(amountKobo / 100),
      expiresAt: expiresAtTs,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      success: true,
      subscription_id: subRef.id,
      audience: snapshot.audience,
      plan: snapshot.name,
      seat_limit: snapshot.seat_config.max_student_seats,
      credits_added: creditsGranted,
      new_balance: currentCredits + creditsGranted,
      is_unlimited:
        snapshot.audience === 'student' &&
        (snapshot.fair_use_unlimited_text === true || snapshot.is_unlimited === true),
      expires_at: expiresAtDate.toISOString(),
    };
  });
}

/**
 * Resolve Paystack Secret Key from process env, server-only vault `tutor_ai_secrets/paystack`,
 * or legacy `config/payment` fallback so deploy is never blocked when GCP Secret Manager
 * does not yet hold `PAYSTACK_SECRET_KEY`.
 */
async function resolvePaystackSecretKey() {
  if (process.env.PAYSTACK_SECRET_KEY && String(process.env.PAYSTACK_SECRET_KEY).trim()) {
    return String(process.env.PAYSTACK_SECRET_KEY).trim();
  }
  try {
    const vaultSnap = await db.doc('tutor_ai_secrets/paystack').get();
    if (vaultSnap && vaultSnap.exists) {
      const vd = vaultSnap.data() || {};
      const k = vd.paystack_secret_key || vd.secret_key || vd.secretKey || '';
      if (String(k).trim()) return String(k).trim();
    }
  } catch (_) {}
  try {
    const cfgSnap = await db.doc('config/payment').get();
    if (cfgSnap && cfgSnap.exists) {
      const cd = cfgSnap.data() || {};
      const k = cd.paystack_secret_key || cd.paystackSecretKey || '';
      if (String(k).trim()) return String(k).trim();
    }
  } catch (_) {}
  return '';
}

async function computeExpectedPlanPrice({ planData, promoCode }) {
  let basePriceNgn = Number(planData.price_ngn ?? planData.price ?? 0);
  const expectedCurrency = String(planData.currency || 'NGN').toUpperCase();
  let appliedPromo = null;

  if (typeof promoCode === 'string' && promoCode.trim()) {
    const normalizedPromo = promoCode.trim().toUpperCase();
    const promoSnap = await db.collection('sponsor_codes').doc(normalizedPromo).get();
    if (promoSnap.exists) {
      const pd = promoSnap.data() || {};
      const notExpired = !pd.expiry_date || pd.expiry_date.toDate() >= new Date();
      const withinUses = Number(pd.used_count || 0) < Number(pd.max_uses || 1);
      if (pd.active !== false && notExpired && withinUses && pd.code_type === 'promo_discount') {
        const pct = Math.min(90, Math.max(0, Number(pd.discount_percent || 0)));
        if (pct > 0) {
          basePriceNgn = Math.max(100, Math.round(basePriceNgn * (1 - pct / 100)));
          appliedPromo = normalizedPromo;
        }
      }
    }
  }

  return {
    basePriceNgn,
    expectedAmountKobo: Math.round(basePriceNgn * 100),
    expectedCurrency,
    appliedPromo,
  };
}

async function initializeWithPaystack({ email, amountKobo, currency, reference, metadata, secretKey }) {
  const payload = JSON.stringify({
    email,
    amount: amountKobo,
    currency,
    reference,
    metadata,
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.paystack.co',
        port: 443,
        path: '/transaction/initialize',
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.status && parsed.data?.access_code) {
              resolve({
                success: true,
                accessCode: String(parsed.data.access_code),
                authorizationUrl: String(parsed.data.authorization_url || ''),
                reference: String(parsed.data.reference || reference),
              });
            } else {
              resolve({
                success: false,
                message: parsed.message || 'Could not initialize Paystack checkout',
              });
            }
          } catch (error) {
            reject(error);
          }
        });
      }
    );

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

/**
 * Initialize a Paystack transaction server-side so price, currency, and promo discount
 * are computed authoritatively and locked into Paystack's access_code.
 */
exports.initializePaystackCheckout = onCall(
  {
    region: 'us-central1',
    memory: '256MiB',
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }

    const { plan_id, promo_code } = request.data || {};
    if (!plan_id || typeof plan_id !== 'string') {
      throw new HttpsError('invalid-argument', 'Plan ID is required');
    }

    const userId = request.auth.uid;
    const paystackSecretKey = await resolvePaystackSecretKey();
    if (!paystackSecretKey) {
      throw new HttpsError('failed-precondition', 'Payment system not configured');
    }

    const [resolved, userSnap] = await Promise.all([
      resolvePlanDoc(plan_id),
      db.collection('users').doc(userId).get(),
    ]);
    if (!resolved) {
      throw new HttpsError('not-found', 'Invalid subscription plan');
    }

    const planData = resolved.data;
    if (planData.active === false) {
      throw new HttpsError('failed-precondition', 'This plan is no longer available');
    }

    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const email = String(userData.email || request.auth.token?.email || '').trim().toLowerCase();
    if (!email) {
      throw new HttpsError('failed-precondition', 'A verified account email is required to pay.');
    }

    const pricing = await computeExpectedPlanPrice({ planData, promoCode: promo_code });
    if (pricing.expectedAmountKobo <= 0) {
      throw new HttpsError('failed-precondition', 'This plan does not require checkout payment.');
    }

    const reference = `AKEKO_${userId.slice(0, 6)}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const initResult = await initializeWithPaystack({
      email,
      amountKobo: pricing.expectedAmountKobo,
      currency: pricing.expectedCurrency,
      reference,
      metadata: {
        user_id: userId,
        plan_id,
        promo_code: pricing.appliedPromo || '',
      },
      secretKey: paystackSecretKey,
    });

    if (!initResult.success) {
      throw new HttpsError('failed-precondition', initResult.message || 'Paystack initialization failed');
    }

    return {
      ok: true,
      reference: initResult.reference,
      accessCode: initResult.accessCode,
      authorizationUrl: initResult.authorizationUrl,
      amountKobo: pricing.expectedAmountKobo,
      amountNgn: pricing.basePriceNgn,
      currency: pricing.expectedCurrency,
      appliedPromo: pricing.appliedPromo,
    };
  }
);

/**
 * Verify Paystack payment and fulfill Student / Parent / School / Sponsor / Add-On plan.
 */
exports.verifyPaystackPayment = onCall(
  {
    region: 'us-central1',
    memory: '256MiB',
  },
  async (request) => {
    const { reference, plan_id, promo_code } = request.data || {};

    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }
    if (!reference || typeof reference !== 'string') {
      throw new HttpsError('invalid-argument', 'Payment reference is required');
    }
    if (!plan_id || typeof plan_id !== 'string') {
      throw new HttpsError('invalid-argument', 'Plan ID is required');
    }

    const userId = request.auth.uid;
    const paystackSecretKey = await resolvePaystackSecretKey();
    if (!paystackSecretKey) {
      throw new HttpsError('failed-precondition', 'Payment system not configured');
    }

    const processedRef = db.collection('processed_payments').doc(reference);
    const preProcessed = await processedRef.get();
    if (preProcessed.exists) {
      throw new HttpsError('already-exists', 'This payment has already been processed');
    }

    const resolved = await resolvePlanDoc(plan_id);
    if (!resolved) {
      throw new HttpsError('not-found', 'Invalid subscription plan');
    }
    const planData = resolved.data;
    if (planData.active === false) {
      throw new HttpsError('failed-precondition', 'This plan is no longer available');
    }

    const { expectedCurrency, expectedAmountKobo, appliedPromo } = await computeExpectedPlanPrice({
      planData,
      promoCode: promo_code,
    });

    // Verify payment with Paystack outside transaction
    const verificationResult = await verifyWithPaystack(reference, paystackSecretKey);
    if (!verificationResult.success) {
      throw new HttpsError(
        'failed-precondition',
        verificationResult.message || 'Payment verification failed'
      );
    }

    if (
      verificationResult.currency &&
      String(verificationResult.currency).toUpperCase() !== expectedCurrency
    ) {
      throw new HttpsError('failed-precondition', 'Payment currency mismatch');
    }

    if (verificationResult.amount < expectedAmountKobo) {
      throw new HttpsError('failed-precondition', 'Payment amount mismatch');
    }

    // Verify Paystack transaction metadata matches requested plan & signed-in user
    const txMeta = verificationResult.metadata || {};
    const metaPlanId = String(txMeta.plan_id || txMeta.planId || '').trim();
    const metaUserId = String(txMeta.user_id || txMeta.uid || '').trim();
    if (metaPlanId && metaPlanId !== plan_id) {
      throw new HttpsError(
        'permission-denied',
        'Payment reference belongs to a different subscription plan.'
      );
    }
    if (metaUserId && metaUserId !== userId) {
      throw new HttpsError(
        'permission-denied',
        'Payment reference belongs to a different user account.'
      );
    }

    // Verify customer email matches signed-in account
    const userSnap = await db.collection('users').doc(userId).get();
    const userEmail = String(userSnap.data()?.email || request.auth.token?.email || '')
      .trim()
      .toLowerCase();
    if (
      userEmail &&
      verificationResult.customer_email &&
      userEmail !== String(verificationResult.customer_email).trim().toLowerCase()
    ) {
      throw new HttpsError(
        'permission-denied',
        'Payment email does not match signed-in account'
      );
    }

    const result = await fulfillPlanAtomically({
      userId,
      planId: plan_id,
      planData,
      reference,
      amountKobo: verificationResult.amount,
      currency: verificationResult.currency || expectedCurrency,
      paymentSource: 'paystack',
      promoCode: appliedPromo,
    });

    return result;
  }
);

/**
 * Paystack Webhook Endpoint (HMAC-SHA512 verified) for reliable background fulfillment & renewals.
 */
exports.paystackWebhook = onRequest(
  {
    region: 'us-central1',
    memory: '256MiB',
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).send('Method Not Allowed');
    }

    const secret = await resolvePaystackSecretKey();
    if (!secret) {
      return res.status(500).send('Webhook secret not configured');
    }

    const signature = String(req.headers['x-paystack-signature'] || '');
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
    const computed = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const compBuf = Buffer.from(computed, 'utf8');
    if (!signature || sigBuf.length !== compBuf.length || !crypto.timingSafeEqual(sigBuf, compBuf)) {
      return res.status(401).send('Invalid signature');
    }

    const event = req.body || {};
    const eventType = String(event.event || '');
    const data = event.data || {};

    try {
      if (eventType === 'charge.success') {
        const reference = String(data.reference || '').trim();
        const metadata = data.metadata || {};
        const userId = String(metadata.user_id || metadata.uid || '').trim();
        const planId = String(metadata.plan_id || '').trim();

        if (reference && userId && planId) {
          const resolved = await resolvePlanDoc(planId);
          if (resolved && resolved.data.active !== false) {
            const paidAmountKobo = Number(data.amount || 0);
            const paidCurrency = String(data.currency || 'NGN').toUpperCase();
            const expected = await computeExpectedPlanPrice({
              planData: resolved.data,
              promoCode: metadata.promo_code || null,
            });

            if (
              paidCurrency !== expected.expectedCurrency ||
              paidAmountKobo < expected.expectedAmountKobo
            ) {
              console.warn(
                JSON.stringify({
                  severity: 'WARNING',
                  event: 'paystack_webhook_amount_mismatch',
                  reference,
                  userId,
                  planId,
                  paidAmountKobo,
                  expectedAmountKobo: expected.expectedAmountKobo,
                  paidCurrency,
                  expectedCurrency: expected.expectedCurrency,
                })
              );
              await db.collection('payment_anomalies').doc(reference).set({
                reference,
                userId,
                planId,
                paidAmountKobo,
                expectedAmountKobo: expected.expectedAmountKobo,
                paidCurrency,
                expectedCurrency: expected.expectedCurrency,
                promoCode: metadata.promo_code || null,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
              }).catch(() => {});
              return res.status(200).json({ received: true, ignored: 'amount_or_currency_mismatch' });
            }

            await fulfillPlanAtomically({
              userId,
              planId,
              planData: resolved.data,
              reference,
              amountKobo: paidAmountKobo,
              currency: paidCurrency,
              paymentSource: 'paystack_webhook',
              promoCode: expected.appliedPromo,
            });
          }
        }
      } else if (eventType === 'subscription.disable' || eventType === 'invoice.payment_failed') {
        const subCode = String(data.subscription_code || '').trim();
        if (subCode) {
          const snap = await db
            .collection('subscriptions')
            .where('paystackSubscriptionCode', '==', subCode)
            .limit(5)
            .get();
          const newStatus = eventType === 'subscription.disable' ? 'canceled' : 'past_due';
          const batch = db.batch();
          for (const d of snap.docs) {
            const subData = d.data() || {};
            batch.update(d.ref, {
              status: newStatus,
              autoRenew: false,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            if (subData.ownerUid) {
              const userRef = db.collection('users').doc(String(subData.ownerUid));
              const userSnap = await userRef.get();
              const currentSubId = userSnap.exists
                ? String(userSnap.data()?.activeSubscription?.subscriptionId || '')
                : '';
              if (!currentSubId || currentSubId === d.id) {
                const userPatch = {
                  'activeSubscription.status': newStatus,
                  updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                };
                if (eventType === 'subscription.disable' && subData.audience === 'student') {
                  userPatch.is_unlimited = false;
                  userPatch.ai_unlimited = false;
                }
                batch.set(userRef, userPatch, { merge: true });
              }
            }
          }
          await batch.commit();
        }
      }
      return res.status(200).json({ received: true });
    } catch (err) {
      console.error('[paystackWebhook] processing error:', err.message);
      return res.status(500).json({ error: 'Webhook processing error' });
    }
  }
);

async function verifyWithPaystack(reference, secretKey) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.paystack.co',
      port: 443,
      path: `/transaction/verify/${encodeURIComponent(reference)}`,
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const response = JSON.parse(data);
          if (response.status && response.data?.status === 'success') {
            resolve({
              success: true,
              amount: Number(response.data.amount || 0),
              currency: response.data.currency || 'NGN',
              customer_email: response.data.customer?.email || '',
              metadata: response.data.metadata || {},
            });
          } else {
            resolve({
              success: false,
              message: response.message || 'Payment verification failed',
            });
          }
        } catch (error) {
          reject(error);
        }
      });
    });

    req.on('error', reject);
    req.end();
  });
}

module.exports.fulfillPlanAtomically = fulfillPlanAtomically;
module.exports.resolvePlanDoc = resolvePlanDoc;
module.exports.buildPlanSnapshot = buildPlanSnapshot;
module.exports.computeExpectedPlanPrice = computeExpectedPlanPrice;
