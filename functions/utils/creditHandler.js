const admin = require('firebase-admin');
const functions = require('firebase-functions');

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

    return db.runTransaction(async (transaction) => {
        const doc = await transaction.get(userRef);
        if (!doc.exists) {
            throw new functions.https.HttpsError('not-found', 'User profile not found.');
        }

        const data = doc.data();
        const isUnlimited = data.ai_unlimited === true;
        const currentCredits = data.ai_credits || 0;

        // Bypass for unlimited users
        if (isUnlimited) {
            return true;
        }

        if (currentCredits < cost) {
            throw new functions.https.HttpsError(
                'resource-exhausted',
                `Insufficient AI Credits. Required: ${cost}, Available: ${currentCredits}. Please upgrade.`
            );
        }

        // Deduct credits
        transaction.update(userRef, {
            ai_credits: currentCredits - cost,
            last_ai_usage: admin.firestore.FieldValue.serverTimestamp()
        });

        return true;
    });
}

module.exports = { checkAndDeductCredits };
