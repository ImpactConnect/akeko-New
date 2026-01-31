/**
 * Adaptive Study Plan
 * Firestore trigger that adjusts upcoming tasks based on task completion performance.
 */

const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

const db = admin.firestore();

/**
 * Trigger: When a study task is updated
 * Action: If task was just completed with low score, add weakness focus task
 */
exports.adaptStudyPlan = onDocumentUpdated(
    {
        document: "study_tasks/{taskId}",
        region: "us-central1",
    },
    async (event) => {
        const before = event.data?.before?.data();
        const after = event.data?.after?.data();

        if (!before || !after) {
            console.log("[AdaptStudyPlan] No data, skipping");
            return;
        }

        // Only trigger when status changes to "completed"
        if (before.status === "completed" || after.status !== "completed") {
            return;
        }

        console.log("[AdaptStudyPlan] Task completed:", event.params.taskId);

        const { userId, planId, subject, taskType, score } = after;

        if (!userId || !planId || !subject) {
            console.log("[AdaptStudyPlan] Missing required fields");
            return;
        }

        try {
            // Get the study plan
            const planDoc = await db.collection("study_plans").doc(planId).get();
            if (!planDoc.exists) {
                console.log("[AdaptStudyPlan] Plan not found");
                return;
            }

            const plan = planDoc.data();

            // Determine if we need to adapt
            const scoreValue = typeof score === "number" ? score : null;

            if (scoreValue !== null && scoreValue < 60) {
                // Low score: Schedule a follow-up weakness focus task
                console.log(`[AdaptStudyPlan] Low score (${scoreValue}%) - adding weakness task`);

                // Find tomorrow's date
                const tomorrow = new Date();
                tomorrow.setDate(tomorrow.getDate() + 1);
                tomorrow.setHours(10, 0, 0, 0); // Default to 10 AM

                // Check if there's already a weakness task for this subject tomorrow
                const existingQuery = await db.collection("study_tasks")
                    .where("userId", "==", userId)
                    .where("planId", "==", planId)
                    .where("subject", "==", subject)
                    .where("taskType", "==", "weaknessFocus")
                    .where("date", ">=", admin.firestore.Timestamp.fromDate(new Date(tomorrow.setHours(0, 0, 0, 0))))
                    .where("date", "<=", admin.firestore.Timestamp.fromDate(new Date(tomorrow.setHours(23, 59, 59, 999))))
                    .limit(1)
                    .get();

                if (!existingQuery.empty) {
                    console.log("[AdaptStudyPlan] Weakness task already exists for tomorrow");
                    return;
                }

                // Create new weakness focus task
                const newTask = {
                    userId,
                    planId,
                    subject,
                    taskType: "weaknessFocus",
                    title: `Review: ${subject} (Need Practice)`,
                    description: `Based on your recent score of ${scoreValue}%, let's practice ${subject} again.`,
                    duration: 30, // 30 minutes
                    status: "pending",
                    date: admin.firestore.Timestamp.fromDate(tomorrow),
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    aiGenerated: true,
                    metadata: {
                        triggeredBy: event.params.taskId,
                        reason: "low_score",
                        originalScore: scoreValue,
                    },
                };

                await db.collection("study_tasks").add(newTask);
                console.log("[AdaptStudyPlan] Created follow-up weakness task");

                // Update plan metadata to track adaptations
                await db.collection("study_plans").doc(planId).update({
                    lastAdaptation: admin.firestore.FieldValue.serverTimestamp(),
                    adaptationCount: admin.firestore.FieldValue.increment(1),
                });

            } else if (scoreValue !== null && scoreValue >= 85) {
                // High score: Mark subject as strong in plan
                console.log(`[AdaptStudyPlan] High score (${scoreValue}%) - marking subject as strong`);

                const strongSubjects = plan.strongSubjects || [];
                if (!strongSubjects.includes(subject)) {
                    await db.collection("study_plans").doc(planId).update({
                        strongSubjects: admin.firestore.FieldValue.arrayUnion(subject),
                    });
                }
            }

        } catch (error) {
            console.error("[AdaptStudyPlan] Error:", error);
            // Log to ai_logs for debugging
            await db.collection("ai_logs").add({
                function: "adaptStudyPlan",
                taskId: event.params.taskId,
                error: error.message,
                timestamp: new Date().toISOString(),
            });
        }
    }
);
