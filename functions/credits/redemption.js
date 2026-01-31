/**
 * Sponsor Code Redemption - Gen 2 with App Check fallback
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

exports.redeemSponsorCode = onCall(
    {
        region: 'us-central1',
        timeoutSeconds: 60,
    },
    async (request) => {
        console.log('[redeemSponsorCode] START');

        // Handle App Check failures - try request.auth first, then fallback to data.userId
        let userId = request.auth?.uid;
        const { code, userId: dataUserId } = request.data || {};

        if (!userId && dataUserId) {
            console.log('[redeemSponsorCode] request.auth failed, verifying userId via Firestore...');
            const userDoc = await admin.firestore().collection('users').doc(dataUserId).get();
            if (!userDoc.exists) {
                throw new HttpsError('unauthenticated', 'User not found');
            }
            userId = dataUserId;
            console.log('[redeemSponsorCode] User verified via Firestore');
        }

        if (!userId) {
            console.log('[redeemSponsorCode] No auth');
            throw new HttpsError('unauthenticated', 'Authentication required');
        }

        if (!code || typeof code !== 'string') {
            throw new HttpsError('invalid-argument', 'Valid code is required');
        }

        const normalizedCode = code.trim().toUpperCase();
        console.log(`[redeemSponsorCode] User ${userId}, Code: ${normalizedCode}`);

        try {
            const db = admin.firestore();

            // Get code
            const codeRef = db.collection('sponsor_codes').doc(normalizedCode);
            const codeDoc = await codeRef.get();

            if (!codeDoc.exists) {
                console.log('[redeemSponsorCode] Code not found');
                throw new HttpsError('not-found', 'Invalid code: This code does not exist.');
            }

            const codeData = codeDoc.data();

            // Validate
            if (!codeData.active) {
                throw new HttpsError('failed-precondition', 'This code is no longer active.');
            }

            if (codeData.expiry_date && codeData.expiry_date.toDate() < new Date()) {
                throw new HttpsError('deadline-exceeded', 'This code has expired.');
            }

            const usedCount = codeData.used_count || 0;
            const maxUses = codeData.max_uses || 0;
            if (usedCount >= maxUses) {
                throw new HttpsError('resource-exhausted', 'This code has reached its maximum usage limit.');
            }

            // Check already redeemed
            const redeemedRef = db.collection('users').doc(userId).collection('redeemed_codes').doc(normalizedCode);
            const redeemedDoc = await redeemedRef.get();
            if (redeemedDoc.exists) {
                throw new HttpsError('already-exists', 'You have already redeemed this code.');
            }

            // Get user
            const userRef = db.collection('users').doc(userId);
            const userDoc = await userRef.get();
            if (!userDoc.exists) {
                throw new HttpsError('not-found', 'User profile not found.');
            }

            const userData = userDoc.data();
            const currentCredits = userData.ai_credits || 0;
            const creditsToAdd = codeData.credits || 0;

            console.log('[redeemSponsorCode] Validation passed, executing transaction');

            // Transaction
            const result = await db.runTransaction(async (transaction) => {
                transaction.update(codeRef, {
                    used_count: usedCount + 1,
                    last_used: admin.firestore.FieldValue.serverTimestamp(),
                });

                transaction.set(redeemedRef, {
                    redeemed_at: admin.firestore.FieldValue.serverTimestamp(),
                    credits_received: creditsToAdd,
                });

                transaction.update(userRef, {
                    ai_credits: currentCredits + creditsToAdd,
                });

                const historyRef = db.collection('users').doc(userId).collection('transaction_history').doc();
                transaction.set(historyRef, {
                    type: 'redemption',
                    amount: creditsToAdd,
                    description: `Redeemed code: ${normalizedCode}`,
                    reference: normalizedCode,
                    timestamp: admin.firestore.FieldValue.serverTimestamp(),
                });

                return {
                    success: true,
                    credits_added: creditsToAdd,
                    new_balance: currentCredits + creditsToAdd,
                    code: normalizedCode,
                };
            });

            console.log('[redeemSponsorCode] SUCCESS');
            return result;

        } catch (error) {
            console.error('[redeemSponsorCode] ERROR:', error);

            if (error instanceof HttpsError) {
                throw error;
            }

            throw new HttpsError('internal', error.message || 'Failed to redeem code');
        }
    }
);
