const admin = require('firebase-admin');
const functions = require('firebase-functions');
const { sendLowCreditWarning, LOW_CREDIT_WARNING } = require('./creditNotifications');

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

module.exports = { checkAndDeductCredits };
