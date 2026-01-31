/**
 * AI Features for Study Goals
 * - analyzeStudyGoal: Analyze goal and generate initial insights
 * - trackGoalProgress: Update insights on task completion
 * - generateWeeklyGoalReport: Scheduled weekly AI report
 */

const { onCall } = require('firebase-functions/v2/https');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { callLLMProvider, loadTutorProviderConfig } = require('./utils/aiHandler');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();

// ==================== ANALYZE STUDY GOAL ====================
/**
 * Callable function to analyze a study goal and generate AI insights
 * Called after goal creation
 */
exports.analyzeStudyGoal = onCall(
    {
        region: 'us-central1',
        memory: '512MiB',
    },
    async (request) => {
        const { goalId } = request.data;

        if (!request.auth) {
            throw new Error('Authentication required');
        }

        if (!goalId) {
            throw new Error('goalId is required');
        }

        console.log(`Analyzing goal: ${goalId}`);

        try {
            // Get the goal
            const goalDoc = await db.collection('studyGoals').doc(goalId).get();
            if (!goalDoc.exists) {
                throw new Error('Goal not found');
            }

            const goal = goalDoc.data();

            // Build prompt for AI analysis
            const examName = goal.examType === 'custom'
                ? goal.customExamName || 'Custom Exam'
                : goal.examType;

            const objectivesList = goal.objectives.map((o, i) => `${i + 1}. ${o}`).join('\n');

            const daysRemaining = Math.ceil(
                (goal.deadline.toDate() - new Date()) / (1000 * 60 * 60 * 24)
            );

            const prompt = `You are an educational accountability partner helping a student achieve their study goal.

Goal: "${goal.title}"
Exam: ${examName}
Deadline: ${daysRemaining} days from now
Objectives:
${objectivesList}

Provide 3-4 brief, actionable insights to help the student achieve this goal. Each insight should be:
- Specific and practical
- Encouraging but realistic
- Related to effective study strategies for this type of exam

Format as a JSON array of strings, each insight being 1-2 sentences.
Example: ["Focus on...", "Consider scheduling...", "Don't forget to..."]`;

            // Call AI
            const modelCfg = await loadTutorProviderConfig();
            const messages = [{ role: 'user', content: prompt }];
            const response = await callLLMProvider(modelCfg, messages);

            // Parse insights from response
            let insights = [];
            try {
                // Try to extract JSON array from response
                const jsonMatch = response.match(/\[[\s\S]*\]/);
                if (jsonMatch) {
                    insights = JSON.parse(jsonMatch[0]);
                }
            } catch (e) {
                // Fallback: split by newlines or use as single insight
                insights = response.split('\n').filter(line =>
                    line.trim().length > 10 && !line.startsWith('{') && !line.startsWith('[')
                ).slice(0, 4);
            }

            // Update goal with insights
            await db.collection('studyGoals').doc(goalId).update({
                aiInsights: insights,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            console.log(`Generated ${insights.length} insights for goal ${goalId}`);

            return { success: true, insights };
        } catch (error) {
            console.error('Error analyzing goal:', error);
            throw new Error(`Failed to analyze goal: ${error.message}`);
        }
    }
);

// ==================== TRACK GOAL PROGRESS ====================
/**
 * Triggered when a task is updated (completed/missed)
 * Updates AI insights based on progress
 */
exports.trackGoalProgress = onDocumentWritten(
    {
        document: 'studyGoals/{goalId}/tasks/{taskId}',
        region: 'us-central1',
    },
    async (event) => {
        const before = event.data.before?.data();
        const after = event.data.after?.data();

        // Only trigger on status change to 'completed'
        if (!after || before?.status === after.status) {
            return null;
        }

        if (after.status !== 'completed') {
            return null;
        }

        const { goalId, taskId } = event.params;
        console.log(`Task ${taskId} completed for goal ${goalId}`);

        try {
            // Get goal and all tasks for stats
            const goalDoc = await db.collection('studyGoals').doc(goalId).get();
            if (!goalDoc.exists) return null;

            const goal = goalDoc.data();
            const tasksSnapshot = await db.collection('studyGoals').doc(goalId)
                .collection('tasks').get();

            const tasks = tasksSnapshot.docs.map(d => d.data());
            const completed = tasks.filter(t => t.status === 'completed').length;
            const total = tasks.length;
            const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

            // Generate progress insight
            let progressInsight = '';
            if (completionRate < 30) {
                progressInsight = `Great start! You've completed ${completed} tasks. Keep building momentum!`;
            } else if (completionRate < 60) {
                progressInsight = `You're making solid progress at ${completionRate}% completion. Stay consistent!`;
            } else if (completionRate < 90) {
                progressInsight = `Excellent work! ${completionRate}% complete. The finish line is in sight!`;
            } else {
                progressInsight = `Outstanding! You're at ${completionRate}% completion. Almost there!`;
            }

            // Update goal with new progress insight
            const existingInsights = goal.aiInsights || [];
            // Keep max 5 insights, remove oldest if needed
            const updatedInsights = [...existingInsights.slice(-4), progressInsight];

            await db.collection('studyGoals').doc(goalId).update({
                aiInsights: updatedInsights,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            console.log(`Updated progress insight for goal ${goalId}`);
            return null;
        } catch (error) {
            console.error('Error tracking progress:', error);
            return null;
        }
    }
);

// ==================== GENERATE WEEKLY REPORT ====================
/**
 * Scheduled function that runs every Sunday at 8 PM
 * Generates AI weekly report for all active goals
 */
exports.generateWeeklyGoalReport = onSchedule(
    {
        schedule: '0 20 * * 0', // 8 PM every Sunday
        timeZone: 'Africa/Lagos',
        retryCount: 1,
    },
    async (event) => {
        console.log('=== generateWeeklyGoalReport TRIGGERED ===');

        try {
            // Get all active goals
            const goalsSnapshot = await db.collection('studyGoals')
                .where('status', '==', 'active')
                .get();

            if (goalsSnapshot.empty) {
                console.log('No active goals found');
                return null;
            }

            console.log(`Processing ${goalsSnapshot.size} active goals`);

            const now = new Date();
            const weekStart = new Date(now);
            weekStart.setDate(now.getDate() - 7);
            const weekId = `${weekStart.getFullYear()}-W${Math.ceil(weekStart.getDate() / 7)}`;

            for (const goalDoc of goalsSnapshot.docs) {
                const goal = goalDoc.data();
                const goalId = goalDoc.id;

                try {
                    // Get this week's tasks
                    const tasksSnapshot = await db.collection('studyGoals').doc(goalId)
                        .collection('tasks')
                        .where('date', '>=', admin.firestore.Timestamp.fromDate(weekStart))
                        .where('date', '<=', admin.firestore.Timestamp.fromDate(now))
                        .get();

                    const tasks = tasksSnapshot.docs.map(d => d.data());
                    const completed = tasks.filter(t => t.status === 'completed').length;
                    const missed = tasks.filter(t => t.status === 'missed').length;
                    const pending = tasks.filter(t => t.status === 'pending').length;
                    const total = tasks.length;

                    if (total === 0) {
                        console.log(`No tasks this week for goal ${goalId}`);
                        continue;
                    }

                    // Generate AI analysis
                    const completionRate = Math.round((completed / total) * 100);
                    const prompt = `You are an educational coach reviewing a student's weekly study progress.

Goal: "${goal.title}"
This Week's Stats:
- Completed: ${completed} tasks
- Missed: ${missed} tasks  
- Still Pending: ${pending} tasks
- Completion Rate: ${completionRate}%
- Days until exam: ${Math.ceil((goal.deadline.toDate() - now) / (1000 * 60 * 60 * 24))}

Provide a brief (2-3 sentences) weekly analysis and encouragement. Be specific about what to improve or maintain. Keep it motivating but honest.`;

                    const modelCfg = await loadTutorProviderConfig();
                    const messages = [{ role: 'user', content: prompt }];
                    const analysis = await callLLMProvider(modelCfg, messages);

                    // Save weekly report
                    await db.collection('studyGoals').doc(goalId)
                        .collection('weeklyReports').doc(weekId).set({
                            weekStart: admin.firestore.Timestamp.fromDate(weekStart),
                            weekEnd: admin.firestore.Timestamp.fromDate(now),
                            completed,
                            missed,
                            pending,
                            total,
                            completionRate,
                            aiAnalysis: analysis,
                            createdAt: admin.firestore.FieldValue.serverTimestamp(),
                        });

                    // Send notification
                    await sendWeeklyReportNotification(goal.userId, goal.title, completionRate, goalId);

                    console.log(`Generated weekly report for goal ${goalId}`);
                } catch (goalError) {
                    console.error(`Error processing goal ${goalId}:`, goalError);
                }
            }

            return null;
        } catch (error) {
            console.error('Error in generateWeeklyGoalReport:', error);
            return null;
        }
    }
);

// Helper: Send weekly report notification
async function sendWeeklyReportNotification(userId, goalTitle, completionRate, goalId) {
    const tokensSnapshot = await db.collection('users').doc(userId)
        .collection('fcmTokens').get();

    if (tokensSnapshot.empty) return;

    const tokens = tokensSnapshot.docs.map(d => d.data().token);
    const emoji = completionRate >= 80 ? '🌟' : completionRate >= 50 ? '📊' : '💪';

    const messaging = admin.messaging();
    await messaging.sendEachForMulticast({
        tokens,
        notification: {
            title: `${emoji} Weekly Report: ${goalTitle}`,
            body: `You achieved ${completionRate}% this week! Tap to see your full report.`,
        },
        data: {
            type: 'weekly_report_ready',
            goalId,
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
    });

    // Create in-app notification
    await db.collection('users').doc(userId).collection('notifications').add({
        title: `${emoji} Weekly Report Ready`,
        body: `Your weekly progress report for "${goalTitle}" is ready. ${completionRate}% completion rate.`,
        type: 'weekly_report_ready',
        referenceId: goalId,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}

// ==================== GOAL TASK REMINDER ====================
/**
 * Scheduled function that runs every 5 minutes
 * Sends reminder notifications for upcoming goal tasks at:
 * - 30 minutes before
 * - 10 minutes before
 * - At task time (Start now!)
 */
exports.goalTaskReminder = onSchedule(
    {
        schedule: '*/5 * * * *', // Every 5 minutes for better timing accuracy
        timeZone: 'Africa/Lagos',
        retryCount: 1,
    },
    async (event) => {
        console.log('=== goalTaskReminder TRIGGERED ===');

        try {
            const now = new Date();

            // Get all active goals
            const goalsSnapshot = await db.collection('studyGoals')
                .where('status', '==', 'active')
                .get();

            if (goalsSnapshot.empty) {
                console.log('No active goals found');
                return null;
            }

            for (const goalDoc of goalsSnapshot.docs) {
                const goal = goalDoc.data();
                const goalId = goalDoc.id;

                // Get pending tasks for today
                const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

                const tasksSnapshot = await db.collection('studyGoals').doc(goalId)
                    .collection('tasks')
                    .where('date', '>=', admin.firestore.Timestamp.fromDate(todayStart))
                    .where('date', '<', admin.firestore.Timestamp.fromDate(todayEnd))
                    .where('status', '==', 'pending')
                    .get();

                for (const taskDoc of tasksSnapshot.docs) {
                    const task = taskDoc.data();
                    const [hour, minute] = task.scheduledTime.split(':').map(Number);
                    const taskTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
                    const timeDiffMs = taskTime.getTime() - now.getTime();
                    const timeDiffMin = Math.round(timeDiffMs / (60 * 1000));

                    // Initialize reminder tracking
                    const reminders = task.remindersSent || {};

                    // 30 minute reminder (25-35 min window)
                    if (timeDiffMin >= 25 && timeDiffMin <= 35 && !reminders['30min']) {
                        await sendTaskReminder(goal.userId, task, goal.title, goalId, taskDoc.id, '30min');
                        await taskDoc.ref.update({ 'remindersSent.30min': true });
                        console.log(`Sent 30-min reminder for ${task.subject}`);
                    }

                    // 10 minute reminder (7-15 min window)
                    if (timeDiffMin >= 7 && timeDiffMin <= 15 && !reminders['10min']) {
                        await sendTaskReminder(goal.userId, task, goal.title, goalId, taskDoc.id, '10min');
                        await taskDoc.ref.update({ 'remindersSent.10min': true });
                        console.log(`Sent 10-min reminder for ${task.subject}`);
                    }

                    // On-time reminder (-2 to +5 min window)
                    if (timeDiffMin >= -2 && timeDiffMin <= 5 && !reminders['now']) {
                        await sendTaskReminder(goal.userId, task, goal.title, goalId, taskDoc.id, 'now');
                        await taskDoc.ref.update({ 'remindersSent.now': true });
                        console.log(`Sent START NOW reminder for ${task.subject}`);
                    }

                    // Missed task reminder (-15 to -5 min window, i.e., 5-15 mins late)
                    if (timeDiffMin >= -15 && timeDiffMin <= -5 && !reminders['missed']) {
                        // Mark as missed in Firestore
                        await taskDoc.ref.update({
                            status: 'missed',
                            'remindersSent.missed': true
                        });

                        // Send notification
                        await sendTaskReminder(goal.userId, task, goal.title, goalId, taskDoc.id, 'missed');
                        console.log(`Sent MISSED reminder for ${task.subject}`);
                    }
                }
            }

            return null;
        } catch (error) {
            console.error('Error in goalTaskReminder:', error);
            return null;
        }
    }
);

// Helper: Send task reminder notification with action buttons
async function sendTaskReminder(userId, task, goalTitle, goalId, taskId, reminderType) {
    const tokensSnapshot = await db.collection('users').doc(userId)
        .collection('fcmTokens').get();

    if (tokensSnapshot.empty) return;

    const tokens = tokensSnapshot.docs.map(d => d.id);

    // Configure notification based on reminder type
    let title, body, urgency;
    switch (reminderType) {
        case '30min':
            title = `📅 30 min: ${task.subject}`;
            body = `Your ${task.activityType.replace('_', ' ')} starts at ${task.scheduledTime}. Get ready!`;
            urgency = 'low';
            break;
        case '10min':
            title = `⏰ 10 min: ${task.subject}`;
            body = `Almost time! Your study session starts at ${task.scheduledTime}`;
            urgency = 'normal';
            break;
        case 'now':
            title = `🚀 Start Now: ${task.subject}`;
            body = `Time to begin! Your ${task.activityType.replace('_', ' ')} session is starting now.`;
            urgency = 'high';
            break;
        case 'missed':
            title = `⚠️ Missed Task: ${task.subject}`;
            body = `You missed your ${task.activityType.replace('_', ' ')} session. Ready to reschedule?`;
            urgency = 'normal';
            break;
        default:
            title = `⏰ Study Time: ${task.subject}`;
            body = `Your session starts at ${task.scheduledTime}`;
            urgency = 'normal';
    }

    const messaging = admin.messaging();

    // Send push notification with action buttons (Android)
    await messaging.sendEachForMulticast({
        tokens,
        notification: {
            title,
            body,
        },
        data: {
            type: 'goal_task_reminder',
            reminderType,
            goalId,
            taskId,
            subject: task.subject,
            activityType: task.activityType,
            scheduledTime: task.scheduledTime,
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
        android: {
            priority: urgency === 'high' ? 'high' : 'normal',
            notification: {
                channelId: 'study_reminders',
                priority: urgency === 'high' ? 'max' : 'default',
                defaultSound: true,
                defaultVibrateTimings: true,
                clickAction: 'FLUTTER_NOTIFICATION_CLICK',
            },
        },
        apns: {
            payload: {
                aps: {
                    sound: 'default',
                    badge: 1,
                    category: 'TASK_REMINDER', // For iOS action buttons
                },
            },
        },
    });

    // Create in-app notification with actions
    await db.collection('users').doc(userId).collection('notifications').add({
        title,
        body,
        type: 'goal_task_reminder',
        reminderType,
        referenceId: goalId,
        taskId,
        subject: task.subject,
        activityType: task.activityType,
        scheduledTime: task.scheduledTime,
        actions: ['start', 'reschedule'],
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}

// ==================== AI COACH - GOALS OVERVIEW ====================
/**
 * Get AI Coach insight for the Study Goals overview page
 * Analyzes all user goals, tasks, progress, and provides accountability insights
 * Implements caching to avoid regeneration if data hasn't changed
 */
exports.getStudyGoalsCoachInsight = onCall(
    {
        region: 'us-central1',
        memory: '512MiB',
    },
    async (request) => {
        if (!request.auth) {
            throw new Error('Authentication required');
        }

        const userId = request.auth.uid;
        console.log(`Getting AI Coach insight for user: ${userId}`);

        try {
            // Fetch all active goals
            const goalsSnapshot = await db.collection('studyGoals')
                .where('userId', '==', userId)
                .where('status', '==', 'active')
                .orderBy('deadline')
                .get();

            if (goalsSnapshot.empty) {
                return { insight: 'Create your first study goal to get personalized AI coaching!', cached: false };
            }

            // Build context data
            const goalsData = [];
            let totalTasks = 0;
            let completedTasks = 0;
            let missedTasks = 0;
            let bestStreak = 0;

            for (const goalDoc of goalsSnapshot.docs) {
                const goal = goalDoc.data();
                const daysRemaining = Math.ceil((goal.deadline.toDate() - new Date()) / (1000 * 60 * 60 * 24));

                // Get tasks for this goal
                const tasksSnapshot = await db.collection('studyGoals').doc(goalDoc.id)
                    .collection('tasks').get();

                let goalCompleted = 0;
                let goalMissed = 0;
                let goalPending = 0;

                tasksSnapshot.docs.forEach(t => {
                    const task = t.data();
                    if (task.status === 'completed') goalCompleted++;
                    else if (task.status === 'missed') goalMissed++;
                    else goalPending++;
                });

                totalTasks += tasksSnapshot.size;
                completedTasks += goalCompleted;
                missedTasks += goalMissed;
                if ((goal.longestStreak || 0) > bestStreak) bestStreak = goal.longestStreak || 0;

                goalsData.push({
                    title: goal.title,
                    exam: goal.examType === 'custom' ? goal.customExamName : goal.examType,
                    daysRemaining,
                    objectives: goal.objectives?.slice(0, 3) || [],
                    completed: goalCompleted,
                    missed: goalMissed,
                    pending: goalPending,
                    currentStreak: goal.currentStreak || 0,
                    progress: tasksSnapshot.size > 0 ? Math.round(goalCompleted / tasksSnapshot.size * 100) : 0,
                });
            }

            // Generate cache key from data hash
            const crypto = require('crypto');
            const dataHash = crypto.createHash('md5')
                .update(JSON.stringify({ goalsData, totalTasks, completedTasks, missedTasks }))
                .digest('hex');

            // Check cache
            const cacheRef = db.collection('users').doc(userId).collection('aiCoachCache').doc('goalsOverview');
            const cacheDoc = await cacheRef.get();

            if (cacheDoc.exists && cacheDoc.data()?.hash === dataHash) {
                console.log('Returning cached insight for goals overview');
                return { insight: cacheDoc.data().insight, cached: true };
            }

            // Build prompt
            const goalsContext = goalsData.map((g, i) =>
                `Goal ${i + 1}: "${g.title}" (${g.exam})\n  - ${g.daysRemaining} days remaining\n  - Progress: ${g.progress}% (${g.completed} completed, ${g.missed} missed, ${g.pending} pending)\n  - Current streak: ${g.currentStreak} days\n  - Objectives: ${g.objectives.join(', ')}`
            ).join('\n\n');

            const prompt = `You are a supportive study accountability partner helping a student manage their study goals.

STUDENT'S CURRENT STUDY GOALS:
${goalsContext}

OVERALL STATS:
- Total goals: ${goalsData.length}
- Total tasks: ${totalTasks} (${completedTasks} completed, ${missedTasks} missed)
- Best streak: ${bestStreak} days

Provide 2-3 concise, actionable insights as an accountability partner. Consider:
- Which goals need urgent attention based on deadline vs progress?
- Praise for good streaks or completion rates
- Specific recommendations to improve

Format: Return ONLY a JSON array of 2-3 short insight strings (max 100 chars each).
Example: ["Great progress on Chemistry! Keep the streak going.", "Math goal needs attention - only 20% done with 5 days left."]`;

            // Call LLM
            const modelCfg = await loadTutorProviderConfig();
            const response = await callLLMProvider(modelCfg, [{ role: 'user', content: prompt }]);

            // Parse insights
            let insights = [];
            try {
                const jsonMatch = response.match(/\[[\s\S]*\]/);
                if (jsonMatch) {
                    insights = JSON.parse(jsonMatch[0]);
                }
            } catch (e) {
                insights = [response.trim().slice(0, 200)];
            }

            const insightText = insights.slice(0, 3).join('\n\n');

            // Cache the result
            await cacheRef.set({
                insight: insightText,
                hash: dataHash,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            console.log(`Generated new insight for goals overview`);
            return { insight: insightText, cached: false };

        } catch (error) {
            console.error('Error getting goals coach insight:', error);
            throw new Error(`Failed to get AI insight: ${error.message}`);
        }
    }
);

// ==================== AI COACH - GOAL DETAIL ====================
/**
 * Get AI Coach insight for a specific goal's detail page
 * Analyzes goal objectives, tasks, compliance, streaks, and provides recommendations
 */
exports.getGoalDetailCoachInsight = onCall(
    {
        region: 'us-central1',
        memory: '512MiB',
    },
    async (request) => {
        const { goalId } = request.data;

        if (!request.auth) {
            throw new Error('Authentication required');
        }

        if (!goalId) {
            throw new Error('goalId is required');
        }

        console.log(`Getting AI Coach insight for goal: ${goalId}`);

        try {
            // Fetch the prompt template from Firestore
            const promptDoc = await db.collection('ai_prompts').doc('study_goal_coach').get();
            let promptTemplate;

            if (promptDoc.exists && promptDoc.data()?.template) {
                promptTemplate = promptDoc.data().template;
            } else {
                // Default prompt template (should be stored in Firestore)
                promptTemplate = `Role: AI Study Accountability Partner & Coach

Context: You are a serious but supportive accountability partner for a student. Your job is to review their study progress and give them a "reality check" or encouragement based on their actual performance. You are NOT just a cheerleader; you point out if they are slacking off, but you also celebrate genuine consistency.

Inputs:
Metric: Missed Days: {{daysMissed}} (Number of days with no activity in the last week)
Metric: Completion Rate: {{completionRate}}% (Of assigned tasks)
Metric: Streak: {{streak}} (Current daily streak)
Upcoming: {{upcomingTaskCount}} tasks scheduled for today/tomorrow.
Exam Status: {{daysUntilExam}} days until {{examName}}.

Output Requirements:
Length: Short! Max 2-3 sentences.
Tone: "Tough Love" if slacking, "Coach" if doing well.
Content:
If daysMissed > 2: Call them out. Ask if they are serious about the exam. Tell them to get back to it today.
If completionRate < 50%: Point out the backlog. "You're falling behind."
If streak > 3 AND completionRate > 80%: High praise. "You're a machine! Keep this rhythm."
If daysUntilExam < 14: Urgency! "Crunch time. No excuses."
If no data/new plan: "Let's build a habit. Start with one task today."`;
            }

            // Fetch the goal
            const goalDoc = await db.collection('studyGoals').doc(goalId).get();
            if (!goalDoc.exists) {
                throw new Error('Goal not found');
            }

            const goal = goalDoc.data();
            const daysUntilExam = Math.ceil((goal.deadline.toDate() - new Date()) / (1000 * 60 * 60 * 24));
            const examName = goal.examType === 'custom' ? (goal.customExamName || 'your exam') : goal.examType;

            // Fetch all tasks
            const tasksSnapshot = await db.collection('studyGoals').doc(goalId)
                .collection('tasks').orderBy('date').get();

            const now = new Date();
            const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

            // Calculate metrics
            let completed = 0;
            let missed = 0;
            let totalTasks = 0;
            let upcomingTaskCount = 0;
            const daysWithActivity = new Set();

            tasksSnapshot.docs.forEach(t => {
                const task = t.data();
                const taskDate = task.date.toDate();

                if (task.status === 'completed') {
                    completed++;
                    // Track days with completed tasks in last week
                    if (taskDate >= oneWeekAgo && taskDate <= now) {
                        daysWithActivity.add(taskDate.toDateString());
                    }
                } else if (task.status === 'missed') {
                    missed++;
                }

                totalTasks++;

                // Count upcoming tasks (today and tomorrow)
                if (task.status === 'pending' && taskDate >= now && taskDate <= tomorrow) {
                    upcomingTaskCount++;
                }
            });

            // Calculate days missed in last 7 days
            const daysMissed = 7 - daysWithActivity.size;
            const completionRate = totalTasks > 0 ? Math.round((completed / totalTasks) * 100) : 0;
            const streak = goal.currentStreak || 0;

            // Generate cache key
            const crypto = require('crypto');
            const dataHash = crypto.createHash('md5')
                .update(JSON.stringify({
                    goalId,
                    daysMissed,
                    completionRate,
                    streak,
                    upcomingTaskCount,
                    daysUntilExam
                }))
                .digest('hex');

            // Check cache
            const cacheRef = db.collection('studyGoals').doc(goalId).collection('aiCoach').doc('detailInsight');
            const cacheDoc = await cacheRef.get();

            if (cacheDoc.exists && cacheDoc.data()?.hash === dataHash) {
                console.log('Returning cached insight for goal detail');
                return { insight: cacheDoc.data().insight, cached: true };
            }

            // Replace variables in template
            const prompt = promptTemplate
                .replace(/\{\{daysMissed\}\}/g, daysMissed)
                .replace(/\{\{completionRate\}\}/g, completionRate)
                .replace(/\{\{streak\}\}/g, streak)
                .replace(/\{\{upcomingTaskCount\}\}/g, upcomingTaskCount)
                .replace(/\{\{daysUntilExam\}\}/g, daysUntilExam)
                .replace(/\{\{examName\}\}/g, examName);

            // Call LLM
            const modelCfg = await loadTutorProviderConfig();
            const response = await callLLMProvider(modelCfg, [{ role: 'user', content: prompt }]);

            // Clean up response - just get the insight text (2-3 sentences)
            let insightText = response.trim();

            // Remove any markdown formatting or extra content
            insightText = insightText.replace(/^["']|["']$/g, '').trim();
            if (insightText.length > 300) {
                insightText = insightText.slice(0, 300) + '...';
            }

            // Cache the result
            await cacheRef.set({
                insight: insightText,
                hash: dataHash,
                metrics: { daysMissed, completionRate, streak, upcomingTaskCount, daysUntilExam },
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            console.log(`Generated new insight for goal ${goalId}: daysMissed=${daysMissed}, completionRate=${completionRate}%`);
            return { insight: insightText, cached: false };

        } catch (error) {
            console.error('Error getting goal detail coach insight:', error);
            throw new Error(`Failed to get AI insight: ${error.message}`);
        }
    }
);


