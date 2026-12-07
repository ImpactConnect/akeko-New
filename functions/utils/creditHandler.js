const admin = require('firebase-admin');
const functions = require('firebase-functions');
const { sendLowCreditWarning, LOW_CREDIT_WARNING } = require('./creditNotifications');

const DEFAULT_COSTS = {
    tutor_chat: 1,
    tutor_visual_illustration: 3,
    voice_tutor_session: 5,
    note_summarize: 2,
    exam_hint: 1,
    exam_evaluate: 1,
    exam_teach: 1,
    exam_analyze_results: 2,
    theory_evaluate: 3,
    career_assessment: 5,
    resume_generate: 5,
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
 * Checks if user has enough credits and deducts them.
 * @param {string} uid User ID
 * @param {number} cost Cost in credits
 * @returns {Promise<boolean>} True if successful
 * @throws {functions.https.HttpsError} If insufficient credits
 */
async function checkAndDeductCredits(uid, cost) {
    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);

    // Variable to store new balance for notification after transaction
    let newBalanceAfterDeduction = null;

    const result = await db.runTransaction(async (transaction) => {
        const doc = await transaction.get(userRef);
        if (!doc.exists) {
            throw new functions.https.HttpsError('not-found', 'User profile not found.');
        }

        const data = doc.data();
        const isUnlimited = data.ai_unlimited === true;
        const currentCredits = data.ai_credits || 0;

        // Bypass for unlimited users
        if (isUnlimited) {
            return { success: true, newBalance: null };
        }

        if (currentCredits < cost) {
            throw new functions.https.HttpsError(
                'resource-exhausted',
                `Insufficient AI Credits. Required: ${cost}, Available: ${currentCredits}. Please upgrade.`
            );
        }

        // Deduct credits
        const newBalance = currentCredits - cost;
        transaction.update(userRef, {
            ai_credits: newBalance,
            last_ai_usage: admin.firestore.FieldValue.serverTimestamp()
        });

        return { success: true, newBalance };
    });

    // After transaction completes, check if we need to send low credit warning
    // This is done outside the transaction to not block the AI response
    if (result.newBalance !== null && result.newBalance <= LOW_CREDIT_WARNING && result.newBalance > 0) {
        // Fire and forget - don't await to avoid slowing down the AI response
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

module.exports = {
    checkAndDeductCredits,
    getCreditCost,
    deductActionCredits,
    DEFAULT_COSTS,
};
