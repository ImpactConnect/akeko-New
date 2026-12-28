/**
 * Generate Task Recommendation
 * AI-powered function that acts as an Accountability Partner.
 */

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const db = admin.firestore();

/**
 * Callable function: Get AI recommendation for what to study next
 * Now wraps the shared accountability logic.
 */
exports.generateTaskRecommendation = onCall(
    { timeoutSeconds: 60, memory: "256MiB" },
    async (request) => {
        if (!request.auth || !request.auth.uid) {
            throw new HttpsError("unauthenticated", "Authentication required");
        }

        console.log("[TaskRecommendation] Function invoked");

        const requestedUid = request.data?.userId;
        const userId = requestedUid || request.auth.uid;
        const context = request.data?.context || "home_screen";

        if (userId !== request.auth.uid) {
            const adminSnap = await db.collection("admins").doc(request.auth.uid).get();
            if (!adminSnap.exists) {
                throw new HttpsError("permission-denied", "Cannot request recommendations for another user.");
            }
        }

        try {
            const { generateAccountabilityRecommendation } = require("./utils/accountabilityHelpers");

            // Run shared logic
            const result = await generateAccountabilityRecommendation(userId, context);
            const { recommendation, planIds } = result;

            // Cache the recommendation on ALL active plans
            const batch = db.batch();

            if (planIds && planIds.length > 0) {
                planIds.forEach(id => {
                    const ref = db.collection("study_plans").doc(id);
                    batch.update(ref, {
                        lastRecommendation: recommendation,
                        lastRecommendationAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                });
                await batch.commit();
            }

            return recommendation;

        } catch (error) {
            console.error("[TaskRecommendation] Error:", error);

            await db.collection("ai_logs").add({
                function: "generateTaskRecommendation",
                userId,
                error: error.message,
                timestamp: new Date().toISOString(),
            });

            // Return fallback recommendation
            return {
                recommendation: "Stay consistent with your study plan. One step at a time!",
                suggestedTask: null,
                reason: "Fallback",
                priority: "medium",
            };
        }
    }
);
