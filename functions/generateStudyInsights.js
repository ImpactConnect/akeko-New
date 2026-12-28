/**
 * Generate Study Insights
 * Cloud Function that generates personalized weekly progress insights using AI.
 */

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const {
    loadProviderConfig,
    getPromptTemplate,
    fillTemplate,
    callLLM,
    parseJsonResponse,
    DEFAULT_WEEKLY_INSIGHTS_PROMPT,
} = require("./utils/smartLearningAI");

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

const db = admin.firestore();

/**
 * Callable function: Generate AI-powered weekly study insights
 */
exports.generateStudyInsights = onCall(
    { timeoutSeconds: 60, memory: "256MiB", secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
    async (request) => {
        if (!request.auth || !request.auth.uid) {
            throw new HttpsError("unauthenticated", "Authentication required.");
        }

        const { userId: requestedUid, planId } = request.data || {};
        const userId = String(requestedUid || request.auth.uid).trim();

        // Enforce strict user isolation
        if (request.auth.uid !== userId) {
            throw new HttpsError("permission-denied", "You can only generate insights for your own study plan.");
        }

        try {
            // 1. Load study plan
            let plan;
            if (planId) {
                const planDoc = await db.collection("study_plans").doc(planId).get();
                if (!planDoc.exists) {
                    throw new Error("Plan not found");
                }
                plan = { id: planDoc.id, ...planDoc.data() };
            } else {
                // Get active plan
                const plansQuery = await db
                    .collection("study_plans")
                    .where("userId", "==", userId)
                    .where("status", "==", "active")
                    .limit(1)
                    .get();

                if (plansQuery.empty) {
                    return {
                        summary: "No active study plan found. Create a plan to get personalized insights!",
                        strengths: [],
                        focusAreas: [],
                        tip: "Start by creating your first study plan.",
                        motivationScore: 5,
                    };
                }
                plan = { id: plansQuery.docs[0].id, ...plansQuery.docs[0].data() };
            }

            console.log("[GenerateStudyInsights] Plan loaded:", plan.id);

            // 2. Calculate date range for current week
            const now = new Date();
            const weekStart = new Date(now);
            weekStart.setDate(now.getDate() - now.getDay() + 1); // Monday
            weekStart.setHours(0, 0, 0, 0);

            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 6); // Sunday
            weekEnd.setHours(23, 59, 59, 999);

            // 3. Load tasks for this week
            const tasksQuery = await db
                .collection("study_tasks")
                .where("planId", "==", plan.id)
                .where("userId", "==", userId)
                .where("date", ">=", admin.firestore.Timestamp.fromDate(weekStart))
                .where("date", "<=", admin.firestore.Timestamp.fromDate(weekEnd))
                .get();

            const tasks = tasksQuery.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
            console.log("[GenerateStudyInsights] Tasks loaded:", tasks.length);

            // 4. Calculate statistics
            const stats = calculateStats(tasks, plan);
            console.log("[GenerateStudyInsights] Stats:", JSON.stringify(stats));

            // 5. Load AI provider config
            const providerConfig = await loadProviderConfig();
            console.log("[GenerateStudyInsights] Provider:", providerConfig.provider);

            // 6. Load or use default prompt template
            let promptTemplate = await getPromptTemplate("weekly_insights");
            if (!promptTemplate) {
                console.log("[GenerateStudyInsights] Using default prompt");
                promptTemplate = DEFAULT_WEEKLY_INSIGHTS_PROMPT;
            }

            // 7. Fill template with stats
            const prompt = fillTemplate(promptTemplate, {
                examType: plan.examType || "Exam",
                daysUntilExam: stats.daysUntilExam,
                tasksCompleted: stats.tasksCompleted,
                totalTasks: stats.totalTasks,
                daysStudied: stats.daysStudied,
                daysMissed: stats.daysMissed,
                streak: stats.streak,
                subjectStats: JSON.stringify(stats.subjectPerformance),
                weakSubjects: stats.weakSubjects.join(", ") || "None identified",
            });

            // 8. Call LLM
            console.log("[GenerateStudyInsights] Calling LLM...");
            const llmResponse = await callLLM(providerConfig, prompt);
            console.log("[GenerateStudyInsights] LLM response length:", llmResponse.length);

            // 9. Parse and return response
            const insights = parseJsonResponse(llmResponse);

            // 10. Cache the insights (optional - for display without regenerating)
            await db.collection("study_plans").doc(plan.id).update({
                lastInsights: insights,
                lastInsightsGeneratedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            return insights;

        } catch (error) {
            console.error("[GenerateStudyInsights] ERROR:", error.message);

            // Log to Firestore for debugging
            await db.collection("ai_logs").add({
                function: "generateStudyInsights",
                userId,
                planId,
                error: error.message,
                timestamp: new Date().toISOString(),
            });

            throw new Error(`Failed to generate insights: ${error.message}`);
        }
    }
);

/**
 * Calculate study statistics from tasks
 */
function calculateStats(tasks, plan) {
    const completed = tasks.filter((t) => t.status === "completed");
    const missed = tasks.filter(
        (t) => t.status === "pending" && new Date(t.date?.toDate?.() || t.date) < new Date()
    );

    // Days with at least one completed task
    const daysStudied = new Set(
        completed.map((t) => {
            const d = t.date?.toDate?.() || new Date(t.date);
            return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        })
    ).size;

    // Calculate subject performance
    const subjectPerformance = {};
    const subjectScores = {};

    for (const task of completed) {
        const subject = task.subject || "Unknown";
        if (!subjectPerformance[subject]) {
            subjectPerformance[subject] = { completed: 0, total: 0 };
            subjectScores[subject] = [];
        }
        subjectPerformance[subject].completed++;
        if (task.score !== undefined && task.score !== null) {
            subjectScores[subject].push(task.score);
        }
    }

    // Add missed tasks to totals
    for (const task of tasks) {
        const subject = task.subject || "Unknown";
        if (!subjectPerformance[subject]) {
            subjectPerformance[subject] = { completed: 0, total: 0 };
        }
        subjectPerformance[subject].total++;
    }

    // Calculate averages
    for (const [subject, scores] of Object.entries(subjectScores)) {
        if (scores.length > 0) {
            const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
            subjectPerformance[subject].avgScore = Math.round(avg);
        }
    }

    // Identify weak subjects (below 60% completion or low scores)
    const weakSubjects = Object.entries(subjectPerformance)
        .filter(([_, stats]) => {
            const completionRate = stats.total > 0 ? stats.completed / stats.total : 1;
            const hasLowScore = stats.avgScore !== undefined && stats.avgScore < 60;
            return completionRate < 0.6 || hasLowScore;
        })
        .map(([subject]) => subject);

    // Calculate days until exam
    let daysUntilExam = null;
    if (plan.examDate) {
        const examDate = plan.examDate?.toDate?.() || new Date(plan.examDate);
        const now = new Date();
        daysUntilExam = Math.ceil((examDate - now) / (1000 * 60 * 60 * 24));
    }

    // Calculate streak (consecutive days with completed tasks)
    const streak = calculateStreak(completed);

    return {
        tasksCompleted: completed.length,
        totalTasks: tasks.length,
        daysStudied,
        daysMissed: missed.length > 0 ? new Set(
            missed.map((t) => {
                const d = t.date?.toDate?.() || new Date(t.date);
                return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
            })
        ).size : 0,
        streak,
        daysUntilExam: daysUntilExam !== null ? daysUntilExam : "Unknown",
        subjectPerformance,
        weakSubjects,
    };
}

/**
 * Calculate current streak of consecutive study days
 */
function calculateStreak(completedTasks) {
    if (completedTasks.length === 0) return 0;

    // Get unique dates, sorted descending
    const dates = [...new Set(
        completedTasks.map((t) => {
            const d = t.date?.toDate?.() || new Date(t.date);
            return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        })
    )].sort((a, b) => b - a);

    if (dates.length === 0) return 0;

    let streak = 1;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    // Check if most recent activity is today or yesterday
    const mostRecent = new Date(dates[0]);
    if (mostRecent < yesterday) {
        return 0; // Streak broken
    }

    // Count consecutive days
    for (let i = 0; i < dates.length - 1; i++) {
        const current = new Date(dates[i]);
        const next = new Date(dates[i + 1]);
        const diff = (current - next) / (1000 * 60 * 60 * 24);

        if (diff === 1) {
            streak++;
        } else {
            break;
        }
    }

    return streak;
}
