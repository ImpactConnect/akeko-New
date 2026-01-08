/**
 * Generate Task Recommendation
 * AI-powered function that suggests what to study next based on patterns.
 */

const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const {
    loadProviderConfig,
    getPromptTemplate,
    fillTemplate,
    callLLM,
    parseJsonResponse,
} = require("./utils/smartLearningAI");

const db = admin.firestore();

// Default prompt if Firestore prompt is not set
const DEFAULT_RECOMMENDATION_PROMPT = `You are an intelligent study advisor. Based on the student's study patterns and performance, recommend what they should study next.

Student Context:
- Current exam: {{examType}}
- Days until exam: {{daysUntilExam}}
- Subjects: {{subjects}}
- Recent activity: {{recentActivity}}
- Gaps (subjects not studied recently): {{gapSubjects}}
- Weak subjects: {{weakSubjects}}
- Strong subjects: {{strongSubjects}}
- Today's pending tasks: {{pendingTasks}}

Analyze this data and provide a personalized recommendation. Consider:
1. Subjects they haven't studied in 2+ days
2. Weak subjects that need more practice
3. Balance between subjects
4. Time until exam

Respond ONLY with valid JSON (no markdown):
{
  "recommendation": "One-sentence recommendation explaining what to do next",
  "suggestedTask": {
    "type": "topicStudy|weaknessFocus|revision|pastQuestions",
    "subject": "Subject name",
    "topic": "Specific topic if applicable",
    "duration": 30
  },
  "reason": "Brief explanation of why this is recommended",
  "priority": "high|medium|low"
}`;

/**
 * Callable function: Get AI recommendation for what to study next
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
            // 1. Get active study plan
            const plansQuery = await db.collection("study_plans")
                .where("userId", "==", userId)
                .where("status", "==", "active")
                .limit(1)
                .get();

            if (plansQuery.empty) {
                return {
                    recommendation: "Create a study plan to get personalized recommendations!",
                    suggestedTask: null,
                    reason: "No active study plan found",
                    priority: "high",
                };
            }

            const plan = { id: plansQuery.docs[0].id, ...plansQuery.docs[0].data() };
            console.log("[TaskRecommendation] Plan found:", plan.id);

            // 2. Get recent tasks (last 7 days)
            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);

            const recentTasksQuery = await db.collection("study_tasks")
                .where("userId", "==", userId)
                .where("date", ">=", admin.firestore.Timestamp.fromDate(weekAgo))
                .orderBy("date", "desc")
                .limit(50)
                .get();

            const recentTasks = recentTasksQuery.docs.map(d => ({ id: d.id, ...d.data() }));

            // 3. Analyze patterns
            const analysis = analyzeStudyPatterns(recentTasks, plan);
            console.log("[TaskRecommendation] Analysis:", JSON.stringify(analysis));

            // 4. Get today's pending tasks
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);

            const pendingQuery = await db.collection("study_tasks")
                .where("userId", "==", userId)
                .where("status", "==", "pending")
                .where("date", ">=", admin.firestore.Timestamp.fromDate(today))
                .where("date", "<", admin.firestore.Timestamp.fromDate(tomorrow))
                .get();

            const pendingTasks = pendingQuery.docs.map(d => {
                const data = d.data();
                return `${data.subject}: ${data.title || data.taskType}`;
            });

            // 5. Calculate days until exam
            let daysUntilExam = "Unknown";
            if (plan.examDate) {
                const examDate = plan.examDate?.toDate?.() || new Date(plan.examDate);
                daysUntilExam = Math.ceil((examDate - new Date()) / (1000 * 60 * 60 * 24));
            }

            // 6. Load AI config and prompt
            const providerConfig = await loadProviderConfig();
            let promptTemplate = await getPromptTemplate("task_recommendation");
            if (!promptTemplate) {
                promptTemplate = DEFAULT_RECOMMENDATION_PROMPT;
            }

            // 7. Fill prompt with data
            const prompt = fillTemplate(promptTemplate, {
                examType: plan.examType || "Exam",
                daysUntilExam: daysUntilExam,
                subjects: JSON.stringify(plan.subjects || []),
                recentActivity: JSON.stringify(analysis.recentActivity),
                gapSubjects: analysis.gapSubjects.join(", ") || "None",
                weakSubjects: (plan.weakSubjects || []).join(", ") || "None identified",
                strongSubjects: (plan.strongSubjects || []).join(", ") || "None identified",
                pendingTasks: pendingTasks.join("; ") || "No pending tasks today",
            });

            // 8. Call LLM
            console.log("[TaskRecommendation] Calling LLM...");
            const llmResponse = await callLLM(providerConfig, prompt);

            // 9. Parse and return
            const recommendation = parseJsonResponse(llmResponse);

            // 10. Cache the recommendation
            await db.collection("study_plans").doc(plan.id).update({
                lastRecommendation: recommendation,
                lastRecommendationAt: admin.firestore.FieldValue.serverTimestamp(),
            });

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
                recommendation: "Continue with your scheduled tasks for today.",
                suggestedTask: null,
                reason: "AI recommendation unavailable",
                priority: "medium",
            };
        }
    }
);

/**
 * Analyze study patterns from recent tasks
 */
function analyzeStudyPatterns(tasks, plan) {
    const subjects = plan.subjects || [];
    const subjectLastStudied = {};
    const subjectScores = {};
    const recentActivity = [];

    // Initialize subjects
    for (const subject of subjects) {
        subjectLastStudied[subject] = null;
        subjectScores[subject] = [];
    }

    // Process tasks
    for (const task of tasks) {
        const subject = task.subject;
        if (!subject) continue;

        // Track last studied date
        const taskDate = task.date?.toDate?.() || new Date(task.date);
        if (task.status === "completed") {
            if (!subjectLastStudied[subject] || taskDate > subjectLastStudied[subject]) {
                subjectLastStudied[subject] = taskDate;
            }

            // Track scores
            if (typeof task.score === "number") {
                if (!subjectScores[subject]) subjectScores[subject] = [];
                subjectScores[subject].push(task.score);
            }
        }

        // Add to recent activity (last 5)
        if (recentActivity.length < 5 && task.status === "completed") {
            recentActivity.push({
                subject,
                type: task.taskType,
                date: taskDate.toISOString().split("T")[0],
                score: task.score,
            });
        }
    }

    // Find gap subjects (not studied in 2+ days)
    const twoDaysAgo = new Date();
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

    const gapSubjects = subjects.filter(subject => {
        const lastDate = subjectLastStudied[subject];
        return !lastDate || lastDate < twoDaysAgo;
    });

    return {
        subjectLastStudied,
        subjectScores,
        recentActivity,
        gapSubjects,
    };
}
