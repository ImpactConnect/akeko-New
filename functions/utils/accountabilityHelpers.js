/**
 * Accountability Helper Logic
 * Shared logic for generating study accountability recommendations.
 */

const admin = require("firebase-admin");
const {
    loadProviderConfig,
    getPromptTemplate,
    fillTemplate,
    callLLM,
    parseJsonResponse,
} = require("./smartLearningAI");

const db = admin.firestore();

// Accountability Partner Prompt (Default)
const DEFAULT_ACCOUNTABILITY_PROMPT = `You are a serious but supportive study accountability partner. Your job is to review the student's progress and give them a "reality check" or encouragement based on their ACTUAL performance.

**Student Context:**
- Name: {{userName}}
- Exam: {{examType}} ({{daysUntilExam}} days left)
- Recent Tasks (Last 7 Days): {{totalTasks}} assigned
- Completion Rate: {{completionRate}}%
- Days Missed (Last 7 Days): {{daysMissed}}
- Current Streak: {{streak}} days
- Pending Today: {{pendingTasks}} count

**Your Task:**
Analyze their progress and provide a ONE-SENTENCE comment.
- If slacking (high missed days / low completion): Call them out firmly. Ask if they are serious. Tell them to focus.
- If doing well (high streak / high completion): Praise them but challenge them to keep it up.
- If average: Encourage them to push harder.
- If exam is near (< 14 days): Emphasize urgency.

**Response format (JSON):**
{
  "recommendation": "Your firm but supportive message here (Max 2 sentences)",
  "suggestedTask": null,
  "reason": "Accountability Check",
  "priority": "high"
}
`;

/**
 * Generates an accountability recommendation for a user.
 * @param {string} userId - The user ID.
 * @param {string} context - The context (e.g., 'trigger', 'home_screen').
 * @returns {Promise<Object>} - The recommendation object.
 */
async function generateAccountabilityRecommendation(userId, context = "unknown") {
    console.log(`[AccountabilityLogic] Generating for user ${userId} context=${context}`);

    try {
        // 1. Get user profile for name
        const userDoc = await db.collection("users").doc(userId).get();
        const userName = userDoc.exists ? (userDoc.data().displayName || "Student") : "Student";

        // 2. Get ALL active study plans
        const plansQuery = await db.collection("study_plans")
            .where("userId", "==", userId)
            .where("status", "==", "active")
            .get();

        if (plansQuery.empty) {
            return {
                recommendation: "Let's get started! Create a study plan to unlock your AI accountability partner.",
                suggestedTask: null,
                reason: "No active study plan found",
                priority: "high",
            };
        }

        // Aggregate Plan Data
        const plans = plansQuery.docs.map(d => ({ id: d.id, ...d.data() }));

        // Find nearest exam and summarize all exams
        let nearestExamDays = 999;
        let nearestExamName = "Unknown";
        const examSummaries = [];

        plans.forEach(p => {
            if (p.examDate) {
                const eDate = p.examDate?.toDate?.() || new Date(p.examDate);
                const days = Math.ceil((eDate - new Date()) / (1000 * 60 * 60 * 24));
                examSummaries.push(`${p.examType}: ${days} days`);

                if (days < nearestExamDays) {
                    nearestExamDays = days;
                    nearestExamName = p.examType;
                }
            } else {
                examSummaries.push(`${p.examType || "Plan"}: No date`);
            }
        });

        // Use the nearest exam for the main context variable, but pass full list too
        const primaryPlanId = plans[0].id; // We'll attach the result to the first plan for now, or all? 
        // Architecture decision: The UI likely reads from *one* plan or we need to update *all*. 
        // For now, let's update ALL plans with the same insight so the user sees it regardless of which card is "primary".

        const examContextString = examSummaries.join(", ");

        // 3. Get recent tasks (last 7 days) to calculate metrics


        // 3. Get recent tasks (last 7 days) to calculate metrics
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Start of today

        const weekAgo = new Date(today);
        weekAgo.setDate(weekAgo.getDate() - 7);

        const recentTasksQuery = await db.collection("study_tasks")
            .where("userId", "==", userId)
            .where("date", ">=", admin.firestore.Timestamp.fromDate(weekAgo))
            .orderBy("date", "desc") // Newest first
            .limit(100)
            .get();

        const recentTasks = recentTasksQuery.docs.map(d => ({ id: d.id, ...d.data() }));

        // 4. Calculate Accountability Metrics
        let totalTasks = 0;
        let completedTasks = 0;
        const daysWithActivity = new Set();
        const tasksByDate = {}; // Map tasks by date YYYY-MM-DD

        recentTasks.forEach(task => {
            const date = task.date?.toDate?.() || new Date(task.date);
            // Ignore tasks scheduled for FUTURE (if any returned by query)
            if (date > new Date()) return;

            totalTasks++;
            const dateKey = date.toISOString().split('T')[0];

            if (!tasksByDate[dateKey]) tasksByDate[dateKey] = [];
            tasksByDate[dateKey].push(task);

            if (task.status === 'completed') {
                completedTasks++;
                daysWithActivity.add(dateKey);
            }
        });

        const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        // Days Missed - Iterate last 7 days excluding today
        let daysMissed = 0;
        for (let i = 1; i <= 7; i++) {
            const d = new Date(today);
            d.setDate(d.getDate() - i);
            const dKey = d.toISOString().split('T')[0];
            if (!daysWithActivity.has(dKey)) {
                daysMissed++;
            }
        }

        // Streak Calculation
        let streak = 0;
        let checkDate = new Date(today);
        checkDate.setDate(checkDate.getDate() - 1); // Start checking from yesterday

        // Include today if active
        if (daysWithActivity.has(today.toISOString().split('T')[0])) {
            streak++;
        }

        // Count backwards
        while (true) {
            const dKey = checkDate.toISOString().split('T')[0];
            if (daysWithActivity.has(dKey)) {
                streak++;
                checkDate.setDate(checkDate.getDate() - 1);
            } else {
                break;
            }
        }

        // 5. Get Today's Pending Count
        const todayKey = today.toISOString().split('T')[0];
        const todaysTasks = tasksByDate[todayKey] || [];
        const pendingTodayCount = todaysTasks.filter(t => t.status !== 'completed').length;

        // 6. Calculate days until main exam (Nearest)
        let daysUntilExam = nearestExamDays !== 999 ? nearestExamDays : "Unknown";

        // 7. Load AI config and prompt
        const providerConfig = await loadProviderConfig();
        let promptTemplate = await getPromptTemplate("study_accountability_partner");
        if (!promptTemplate) {
            promptTemplate = DEFAULT_ACCOUNTABILITY_PROMPT;
        }

        // 8. Fill prompt with data
        const prompt = fillTemplate(promptTemplate, {
            userName: userName,
            examType: `${nearestExamName} (and others: ${examContextString})`,
            daysUntilExam: daysUntilExam,
            totalTasks: totalTasks,
            completionRate: completionRate,
            daysMissed: daysMissed,
            streak: streak,
            pendingTasks: pendingTodayCount,
        });

        // 9. Call LLM
        console.log(`[AccountabilityLogic] Calling LLM (streak=${streak}, missed=${daysMissed})...`);
        const llmResponse = await callLLM(providerConfig, prompt);

        // 10. Parse
        const recommendation = parseJsonResponse(llmResponse);

        // 11. Return both data and ALL planIds for the caller to save
        return {
            recommendation,
            planIds: plans.map(p => p.id), // Return array of IDs
            metrics: { streak, daysMissed, completionRate }
        };

    } catch (error) {
        console.error("[AccountabilityLogic] Error:", error);
        throw error;
    }
}

module.exports = {
    generateAccountabilityRecommendation,
};
