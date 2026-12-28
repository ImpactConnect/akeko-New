const admin = require('firebase-admin');
const functions = require('firebase-functions');
const { sendLowCreditWarning, LOW_CREDIT_WARNING } = require('./creditNotifications');
const {
    toDayKey,
    toIsoWeekKey,
    isNotExpired,
    resolveEffectiveEntitlements,
    assertParentGuardrailsAllowed,
} = require('./entitlementEngine');

const DEFAULT_COSTS = {
    tutor_chat: 1,
    tutor_visual_illustration: 3,
    voice_tutor_session: 5,
    voice_tutor_turn: 3,
    note_summarize: 2,
    exam_hint: 1,
    exam_evaluate: 1,
    exam_teach: 1,
    exam_analyze_results: 2,
    theory_evaluate: 3,
    career_assessment: 5,
    resume_generate: 5,
    resume_extract_url: 1,
    resume_tailor: 2,
    resume_optimize: 2,
    resume_positioning: 2,
    resume_chat: 1,
    resume_scratch: 2,
    resume_finetune: 2,
    study_insight: 1,
};

let cachedCosts = null;
let lastCostsFetch = 0;
const COSTS_CACHE_TTL_MS = 5 * 60 * 1000; // Cache config for 5 minutes

/**
 * Fetch credit cost for a specific action from Firestore app_config/credit_costs
 * with in-memory caching and fallback to DEFAULT_COSTS.
 * @param {string} action Feature action key
 * @returns {Promise<number>}
 */
async function getCreditCost(action) {
    const now = Date.now();
    if (cachedCosts && (now - lastCostsFetch < COSTS_CACHE_TTL_MS)) {
        return cachedCosts[action] ?? DEFAULT_COSTS[action] ?? 1;
    }
    try {
        const doc = await admin.firestore()
            .collection('app_config').doc('credit_costs').get();
        if (doc.exists && doc.data()) {
            cachedCosts = doc.data();
            lastCostsFetch = now;
            return cachedCosts[action] ?? DEFAULT_COSTS[action] ?? 1;
        }
    } catch (err) {
        console.warn('[CreditHandler] Failed to read app_config/credit_costs, using defaults:', err.message);
    }
    return DEFAULT_COSTS[action] ?? 1;
}

/**
 * Checks if user has enough credits (or active fair-use subscription) and deducts atomically.
 * - Honors Personal + Parent + School + Sponsor active subscriptions (with expiry validation!)
 * - Enforces Parent Guardrails (`accountPaused`, `weeklyCreditAllowance`)
 * - Enforces Daily Fair-Use Text Cap on unlimited plans to prevent bot/sharing abuse
 * - Deducts `org_credits` (expiring org/parent/sponsor pool) before personal `ai_credits`
 *
 * @param {string} uid User ID
 * @param {number} cost Cost in credits
 * @returns {Promise<boolean>} True if successful
 * @throws {functions.https.HttpsError} If insufficient credits or blocked by guardrail
 */
async function checkAndDeductCredits(uid, cost) {
    if (!uid || typeof uid !== 'string') {
        throw new functions.https.HttpsError('invalid-argument', 'Valid uid is required.');
    }
    if (!Number.isFinite(cost) || cost < 0) {
        throw new functions.https.HttpsError('invalid-argument', 'Invalid credit cost.');
    }

    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);

    // Pre-resolve cross-persona entitlements outside transaction (handles School/Parent/Sponsor seats)
    let effective = null;
    try {
        effective = await resolveEffectiveEntitlements(db, uid);
    } catch {
        effective = null;
    }

    const now = new Date();
    const dayKey = toDayKey(now);
    const weekKey = toIsoWeekKey(now);
    const dayRef = userRef.collection('usage_counters').doc(`day_${dayKey}`);
    const weekRef = userRef.collection('usage_counters').doc(`week_${weekKey}`);

    const result = await db.runTransaction(async (transaction) => {
        const [doc, daySnap, weekSnap] = await Promise.all([
            transaction.get(userRef),
            transaction.get(dayRef),
            transaction.get(weekRef),
        ]);
        if (!doc.exists) {
            throw new functions.https.HttpsError('not-found', 'User profile not found.');
        }

        const data = doc.data() || {};

        // 1. Enforce Parent Guardrails (Pause)
        assertParentGuardrailsAllowed(data.parentGuardrails);

        if (cost === 0) {
            return { success: true, newBalance: null };
        }

        // 2. Check active non-expired Fair-Use Unlimited Text entitlement
        const legacyUnlimitedFlag = data.ai_unlimited === true || data.is_unlimited === true;
        const legacyExpiry = data.subscriptionExpiresAt || data.unlimitedExpiresAt || null;
        const legacyUnlimitedActive = legacyUnlimitedFlag && isNotExpired(legacyExpiry);
        const isFairUseUnlimited = Boolean(effective?.fairUseUnlimitedText) || legacyUnlimitedActive;

        if (isFairUseUnlimited) {
            const fairUseDailyLimit = Number(effective?.quotas?.daily_text_turn_fair_use || 200);
            const usedToday = Number((daySnap.exists ? daySnap.data()?.textTurns : 0) || 0);
            if (fairUseDailyLimit > 0 && usedToday >= fairUseDailyLimit) {
                throw new functions.https.HttpsError(
                    'resource-exhausted',
                    `Daily fair-use limit (${fairUseDailyLimit} AI interactions/day) reached. Your allowance resets tomorrow.`
                );
            }
            transaction.set(
                dayRef,
                {
                    textTurns: usedToday + 1,
                    date: dayKey,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
            );
            return { success: true, newBalance: null };
        }

        // 3. Enforce Parent Weekly Credit Guardrail
        const weeklyCap = Number(data.parentGuardrails?.weeklyCreditAllowance || 0);
        const usedThisWeek = Number((weekSnap.exists ? weekSnap.data()?.creditsSpent : 0) || 0);
        if (weeklyCap > 0 && usedThisWeek + cost > weeklyCap) {
            throw new functions.https.HttpsError(
                'resource-exhausted',
                `Weekly AI credit allowance (${weeklyCap} credits/week) reached. Ask your parent/guardian to adjust your limit.`
            );
        }

        const orgCredits = Number(data.org_credits || 0);
        const personalCredits = Number(data.ai_credits || 0);
        const totalAvailable = orgCredits + personalCredits;

        if (totalAvailable < cost) {
            throw new functions.https.HttpsError(
                'resource-exhausted',
                `Insufficient AI Credits. Required: ${cost}, Available: ${totalAvailable}. Please upgrade.`
            );
        }

        // 4. Deduct expiring org_credits first, then personal ai_credits
        const fromOrg = Math.min(orgCredits, cost);
        const fromPersonal = cost - fromOrg;
        const newOrgBalance = orgCredits - fromOrg;
        const newPersonalBalance = personalCredits - fromPersonal;

        const updates = {
            ai_credits: newPersonalBalance,
            last_ai_usage: admin.firestore.FieldValue.serverTimestamp(),
        };
        if (fromOrg > 0) {
            updates.org_credits = newOrgBalance;
        }
        transaction.update(userRef, updates);

        transaction.set(
            weekRef,
            {
                creditsSpent: usedThisWeek + cost,
                week: weekKey,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
        );

        return { success: true, newBalance: newOrgBalance + newPersonalBalance };
    });

    // After transaction completes, check if we need to send low credit warning
    if (result.newBalance !== null && result.newBalance <= LOW_CREDIT_WARNING && result.newBalance > 0) {
        sendLowCreditWarning(uid, result.newBalance).catch(err => {
            console.error('[CreditHandler] Failed to send low credit warning:', err);
        });
    }

    return true;
}

/**
 * Deduct credits for a named feature action using centralized pricing
 * @param {string} uid User ID
 * @param {string} action Feature action key
 * @returns {Promise<boolean>}
 */
async function deductActionCredits(uid, action) {
    const cost = await getCreditCost(action);
    return checkAndDeductCredits(uid, cost);
}

/**
 * Refunds previously reserved credits when a downstream AI/network call fails.
 * - Never mints credits for active unlimited-text subscribers
 * - Supports restoring `org_credits` or personal `ai_credits`
 * - Rolls back `usage_counters/week_{weekKey}.creditsSpent` so failed calls don't consume weekly allowance
 *
 * @param {string} uid User ID
 * @param {number} cost Credits to restore
 * @param {string} reason Short description
 * @param {{ source?: 'ai_credits' | 'org_credits' }} [opts]
 */
async function refundCredits(uid, cost, reason = 'AI processing failed', opts = {}) {
    if (!uid || !Number.isFinite(cost) || cost <= 0) return false;
    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);
    const weekKey = toIsoWeekKey(new Date());
    const weekRef = userRef.collection('usage_counters').doc(`week_${weekKey}`);
    const targetField = opts && opts.source === 'org_credits' ? 'org_credits' : 'ai_credits';

    return db.runTransaction(async (tx) => {
        const [snap, weekSnap] = await Promise.all([
            tx.get(userRef),
            tx.get(weekRef),
        ]);
        if (!snap.exists) return false;
        const data = snap.data() || {};
        const legacyUnlimited = (data.ai_unlimited === true || data.is_unlimited === true)
            && isNotExpired(data.subscriptionExpiresAt || data.unlimitedExpiresAt || null);
        const subPlanUnlimited =
            data.activeSubscription?.status === 'active' &&
            isNotExpired(data.activeSubscription?.expiresAt || null) &&
            (data.activeSubscription?.planSnapshot?.fair_use_unlimited_text === true ||
                data.activeSubscription?.planSnapshot?.is_unlimited === true);
        if (legacyUnlimited || subPlanUnlimited) return false;

        const currentBucket = Number(data[targetField] || 0);
        tx.update(userRef, { [targetField]: currentBucket + cost });

        if (weekSnap.exists) {
            const usedThisWeek = Number(weekSnap.data()?.creditsSpent || 0);
            tx.set(
                weekRef,
                {
                    creditsSpent: Math.max(0, usedThisWeek - cost),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
            );
        }

        const historyRef = userRef.collection('transaction_history').doc();
        tx.set(historyRef, {
            type: 'refund',
            amount: cost,
            walletSource: targetField,
            description: reason,
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
        return true;
    });
}

module.exports = {
    checkAndDeductCredits,
    getCreditCost,
    deductActionCredits,
    refundCredits,
    DEFAULT_COSTS,
};
