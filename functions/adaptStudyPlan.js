/**
 * Adaptive Study Plan
 * Firestore triggers that adjust upcoming Study Goal & Plan tasks
 * whenever a task is completed with low mastery (< 65%).
 */

const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

async function resolveAdaptiveDurationMinutes(userId) {
  try {
    const uSnap = await db.collection("users").doc(userId).get();
    if (uSnap.exists) {
      const lp = uSnap.data()?.learningProfile;
      if (lp && typeof lp.dailyStudyMinutes === "number" && lp.dailyStudyMinutes > 0) {
        return Math.max(15, Math.min(45, Math.round(lp.dailyStudyMinutes / 2)));
      }
    }
  } catch (_) {}
  return 25;
}

async function injectGoalWeaknessTask({ userId, goalId, subject, scoreValue, triggeredBy }) {
  const goalRef = db.collection("studyGoals").doc(goalId);
  const goalSnap = await goalRef.get();
  if (!goalSnap.exists) return false;

  const tomorrowStart = new Date();
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  tomorrowStart.setHours(0, 0, 0, 0);
  const tomorrowEnd = new Date(tomorrowStart);
  tomorrowEnd.setHours(23, 59, 59, 999);
  const tomorrowSlot = new Date(tomorrowStart);
  tomorrowSlot.setHours(10, 0, 0, 0);

  const existing = await goalRef
    .collection("tasks")
    .where("subject", "==", subject)
    .where("activityType", "==", "weaknessFocus")
    .where("status", "==", "pending")
    .limit(1)
    .get()
    .catch(() => null);

  if (existing && !existing.empty) {
    return false;
  }

  const duration = await resolveAdaptiveDurationMinutes(userId);
  await goalRef.collection("tasks").add({
    userId,
    subject,
    activityType: "weaknessFocus",
    title: `Adaptive Rescue: ${subject}`,
    description: `Scheduled automatically after scoring ${scoreValue}% — rebuild gaps before advancing.`,
    duration,
    durationMinutes: duration,
    scheduledTime: "10:00 AM",
    status: "pending",
    date: admin.firestore.Timestamp.fromDate(tomorrowSlot),
    aiGenerated: true,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    metadata: {
      triggeredBy,
      reason: "low_score_adaptive_rescue",
      originalScore: scoreValue,
    },
  });

  await goalRef
    .update({
      totalTasksCount: admin.firestore.FieldValue.increment(1),
      lastAdaptation: admin.firestore.FieldValue.serverTimestamp(),
      adaptationCount: admin.firestore.FieldValue.increment(1),
    })
    .catch(() => {});

  return true;
}

/**
 * Trigger 1: Root `study_tasks/{taskId}` updates (supports both modern `goalId` and legacy `planId`)
 */
exports.adaptStudyPlan = onDocumentUpdated(
  {
    document: "study_tasks/{taskId}",
    region: "us-central1",
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after) return;

    if (before.status === "completed" || after.status !== "completed") {
      return;
    }

    const { userId, planId, goalId, subject, score } = after;
    if (!userId || !subject) return;

    const scoreValue = typeof score === "number" ? score : null;
    if (scoreValue === null) return;

    try {
      if (scoreValue < 65 && goalId) {
        await injectGoalWeaknessTask({
          userId,
          goalId,
          subject,
          scoreValue,
          triggeredBy: event.params.taskId,
        });
        return;
      }

      if (!planId) return;
      const planDoc = await db.collection("study_plans").doc(planId).get();
      if (!planDoc.exists) return;
      const plan = planDoc.data();

      if (scoreValue < 65) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(10, 0, 0, 0);

        const existingQuery = await db
          .collection("study_tasks")
          .where("userId", "==", userId)
          .where("planId", "==", planId)
          .where("subject", "==", subject)
          .where("taskType", "==", "weaknessFocus")
          .where("status", "==", "pending")
          .limit(1)
          .get();

        if (!existingQuery.empty) return;

        const duration = await resolveAdaptiveDurationMinutes(userId);
        await db.collection("study_tasks").add({
          userId,
          planId,
          subject,
          taskType: "weaknessFocus",
          title: `Adaptive Rescue: ${subject}`,
          description: `Based on your recent score of ${scoreValue}%, practice ${subject} gaps again.`,
          duration,
          status: "pending",
          date: admin.firestore.Timestamp.fromDate(tomorrow),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          aiGenerated: true,
          metadata: {
            triggeredBy: event.params.taskId,
            reason: "low_score",
            originalScore: scoreValue,
          },
        });

        await db.collection("study_plans").doc(planId).update({
          lastAdaptation: admin.firestore.FieldValue.serverTimestamp(),
          adaptationCount: admin.firestore.FieldValue.increment(1),
        });
      } else if (scoreValue >= 85) {
        const strongSubjects = plan.strongSubjects || [];
        if (!strongSubjects.includes(subject)) {
          await db.collection("study_plans").doc(planId).update({
            strongSubjects: admin.firestore.FieldValue.arrayUnion(subject),
          });
        }
      }
    } catch (error) {
      console.error("[AdaptStudyPlan] Error:", error);
    }
  }
);

/**
 * Trigger 2: Modern `studyGoals/{goalId}/tasks/{taskId}` completion trigger
 */
exports.adaptStudyGoalOnTaskUpdate = onDocumentUpdated(
  {
    document: "studyGoals/{goalId}/tasks/{taskId}",
    region: "us-central1",
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (!before || !after) return;

    if (before.status === "completed" || after.status !== "completed") {
      return;
    }

    const scoreValue = typeof after.score === "number" ? after.score : null;
    if (scoreValue === null || scoreValue >= 65) return;

    const goalId = event.params.goalId;
    const goalSnap = await db.collection("studyGoals").doc(goalId).get().catch(() => null);
    if (!goalSnap || !goalSnap.exists) return;

    const goalData = goalSnap.data() || {};
    const userId = String(after.userId || goalData.userId || "").trim();
    const subject = String(after.subject || goalData.subject || "Core Subject").trim();
    if (!userId) return;

    try {
      await injectGoalWeaknessTask({
        userId,
        goalId,
        subject,
        scoreValue,
        triggeredBy: event.params.taskId,
      });
    } catch (err) {
      console.error("[adaptStudyGoalOnTaskUpdate] Error:", err);
    }
  }
);
