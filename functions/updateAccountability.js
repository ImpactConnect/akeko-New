/**
 * Update Accountability On Task Change
 * Trigger: onDocumentWritten('study_tasks/{taskId}')
 */

const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

// Initialize app if not already initialized
if (admin.apps.length === 0) {
    admin.initializeApp();
}
const db = admin.firestore();

exports.updateAccountabilityOnTaskChange = onDocumentWritten(
    "study_tasks/{taskId}",
    async (event) => {
        const snapshot = event.data;
        if (!snapshot) {
            return; // No data (deleted?)
        }

        const data = snapshot.after.data();
        const previousData = snapshot.before.data();

        // Check if data actually changed significantly
        if (!data) return; // Deleted

        // Only trigger on Status or Score changes
        const statusChanged = data.status !== (previousData?.status);
        const scoreChanged = data.score !== (previousData?.score);

        // Also trigger on creation
        const isNew = !previousData;

        if (!isNew && !statusChanged && !scoreChanged) {
            return; // Irrelevant update
        }

        const userId = data.userId;
        if (!userId) return;

        console.log(`[AccountabilityTrigger] Task ${event.params.taskId} updated/created. Regenerating insights for user ${userId}...`);

        try {
            const { generateAccountabilityRecommendation } = require("./utils/accountabilityHelpers");

            // Run logic
            const result = await generateAccountabilityRecommendation(userId, "trigger_task_update");
            const { recommendation, planIds } = result;

            // Update ALL active plans with new recommendation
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
                console.log(`[AccountabilityTrigger] Success. Updated ${planIds.length} plans.`);
            } else {
                console.log(`[AccountabilityTrigger] Success (Local), but no active plans found to update.`);
            }

        } catch (error) {
            console.error("[AccountabilityTrigger] Error:", error);
        }
    }
);
