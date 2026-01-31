/**
 * Generate Task Recommendation
 * AI-powered function that acts as an Accountability Partner.
 */

const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const db = admin.firestore();

/**
 * Callable function: Get AI recommendation for what to study next
 * Now wraps the shared accountability logic.
 */
exports.generateTaskRecommendation = onCall(
    { timeoutSeconds: 60, memory: "256MiB" },
    async (request) => {
        console.log("[TaskRecommendation] Function invoked");

        const { userId, context = "home_screen" } = request.data || {};

        if (!userId) {
            throw new Error("userId is required");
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
