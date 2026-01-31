/**
 * Payment Verification
 * Handles secure verification of Paystack payments
 */

const { onCall } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const https = require('https');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();

/**
 * Verify Paystack payment and credit user account
 * - Verifies transaction with Paystack API
 * - Prevents replay attacks
 * - Updates user credits and transaction history
 */
exports.verifyPaystackPayment = onCall(
    {
        region: 'us-central1',
        memory: '256MiB',
        secrets: ['PAYSTACK_SECRET_KEY'],
    },
    async (request) => {
        const { reference, plan_id } = request.data;

        if (!request.auth) {
            throw new Error('Authentication required');
        }

        if (!reference || typeof reference !== 'string') {
            throw new Error('Payment reference is required');
        }

        if (!plan_id || typeof plan_id !== 'string') {
            throw new Error('Plan ID is required');
        }

        const userId = request.auth.uid;
        const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;

        if (!paystackSecretKey) {
            throw new Error('Payment system not configured');
        }

        console.log(`Verifying payment ${reference} for user ${userId}`);

        try {
            // Run in transaction
            const result = await db.runTransaction(async (transaction) => {
                // 1. Check if this reference has already been processed
                const processedRef = db.collection('processed_payments').doc(reference);
                const processedDoc = await transaction.get(processedRef);

                if (processedDoc.exists) {
                    throw new Error('This payment has already been processed');
                }

                // 2. Verify payment with Paystack
                const verificationResult = await verifyWithPaystack(reference, paystackSecretKey);

                if (!verificationResult.success) {
                    throw new Error(verificationResult.message || 'Payment verification failed');
                }

                // 3. Get plan details
                const planRef = db.collection('credit_plans').doc(plan_id);
                const planDoc = await transaction.get(planRef);

                if (!planDoc.exists) {
                    throw new Error('Invalid plan');
                }

                const planData = planDoc.data();

                if (!planData.active) {
                    throw new Error('This plan is no longer available');
                }

                // 4. Verify amount matches (in kobo for Paystack Nigeria)
                const expectedAmount = planData.price * 100; // Convert to kobo
                if (verificationResult.amount !== expectedAmount) {
                    throw new Error('Payment amount mismatch');
                }

                // 5. Get user document
                const userRef = db.collection('users').doc(userId);
                const userDoc = await transaction.get(userRef);

                if (!userDoc.exists) {
                    throw new Error('User not found');
                }

                const userData = userDoc.data();
                const currentCredits = userData.ai_credits || 0;
                const creditsToAdd = planData.credits || 0;

                // 6. Mark payment as processed
                transaction.set(processedRef, {
                    user_id: userId,
                    plan_id: plan_id,
                    amount: verificationResult.amount,
                    processed_at: admin.firestore.FieldValue.serverTimestamp(),
                });

                // 7. Update user credits
                transaction.update(userRef, {
                    ai_credits: currentCredits + creditsToAdd,
                });

                // 8. Add transaction history
                const historyRef = db.collection('users').doc(userId)
                    .collection('transaction_history').doc();
                transaction.set(historyRef, {
                    type: 'purchase',
                    amount: creditsToAdd,
                    description: `Purchased ${planData.name}`,
                    reference: reference,
                    plan_name: planData.name,
                    price_paid: planData.price,
                    timestamp: admin.firestore.FieldValue.serverTimestamp(),
                });

                return {
                    success: true,
                    credits_added: creditsToAdd,
                    new_balance: currentCredits + creditsToAdd,
                    plan: planData.name,
                };
            });

            console.log(`Successfully verified payment ${reference} for user ${userId}`);
            return result;

        } catch (error) {
            console.error('Error verifying payment:', error);
            throw new Error(error.message || 'Failed to verify payment');
        }
    }
);

/**
 * Verify transaction with Paystack API
 */
async function verifyWithPaystack(reference, secretKey) {
    return new Promise((resolve, reject) => {
        const options = {
            hostname: 'api.paystack.co',
            port: 443,
            path: `/transaction/verify/${reference}`,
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

                    if (response.status && response.data.status === 'success') {
                        resolve({
                            success: true,
                            amount: response.data.amount,
                            customer_email: response.data.customer.email,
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

        req.on('error', (error) => {
            reject(error);
        });

        req.end();
    });
}
