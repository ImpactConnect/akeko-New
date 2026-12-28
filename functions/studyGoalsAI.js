/**
 * AI Features for Study Goals
 * - analyzeStudyGoal: Analyze goal and generate initial insights
 * - trackGoalProgress: Update insights on task completion
 * - generateWeeklyGoalReport: Scheduled weekly AI report
 */

const { onCall } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { callLLMProvider, loadTutorProviderConfig } = require('./utils/aiHandler');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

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
        secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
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
        secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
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
            
            // ISO 8601 week calculation to guarantee unique week IDs across year/month boundaries
            function getISOWeek(date) {
                const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
                const dayNum = d.getUTCDay() || 7;
                d.setUTCDate(d.getUTCDate() + 4 - dayNum);
                const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
                return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
            }
            const weekId = `${weekStart.getFullYear()}-W${String(getISOWeek(weekStart)).padStart(2, '0')}`;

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
        schedule: '*/15 * * * *', // Every 15 minutes with window tolerances to prevent quota exhaustion
        timeZone: 'Africa/Lagos',
        retryCount: 1,
    },
    async (event) => {
        console.log('=== goalTaskReminder TRIGGERED ===');

        try {
            const now = new Date();

            // Cursor-based pagination: process up to 100 active goals per invocation
            const cursorDoc = await db.collection('scheduler_state').doc('goalTaskReminder').get().catch(() => null);
            const lastGoalId = cursorDoc && cursorDoc.exists ? cursorDoc.data()?.lastGoalId : null;

            let goalsQuery = db.collection('studyGoals')
                .where('status', '==', 'active')
                .orderBy(admin.firestore.FieldPath.documentId())
                .limit(100);

            if (lastGoalId) {
                goalsQuery = goalsQuery.startAfter(lastGoalId);
            }

            let goalsSnapshot = await goalsQuery.get();

            // If reached the end of collection, wrap around to start
            if (goalsSnapshot.empty && lastGoalId) {
                goalsQuery = db.collection('studyGoals')
                    .where('status', '==', 'active')
                    .orderBy(admin.firestore.FieldPath.documentId())
                    .limit(100);
                goalsSnapshot = await goalsQuery.get();
            }

            if (goalsSnapshot.empty) {
                console.log('No active goals found');
                return null;
            }

            // Save new cursor for next scheduled cycle
            const newestLastId = goalsSnapshot.docs[goalsSnapshot.docs.length - 1].id;
            await db.collection('scheduler_state').doc('goalTaskReminder').set({
                lastGoalId: newestLastId,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            }, { merge: true }).catch(() => {});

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

    // Create in-app notification with actions (Mobile subcollection + Web top-level Bell)
    const notifPayload = {
        title,
        body,
        type: 'goal_task_reminder',
        reminderType,
        referenceId: goalId,
        taskId,
        subject: task.subject,
        activityType: task.activityType,
        scheduledTime: task.scheduledTime,
        route: '/learning',
        actions: ['start', 'reschedule'],
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await Promise.all([
        db.collection('users').doc(userId).collection('notifications').add(notifPayload),
        db.collection('notifications').add({ userId, ...notifPayload }),
    ]);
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
        secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
    },
    async (request) => {
        if (!request.auth) {
            throw new Error('Authentication required');
        }

        const userId = request.auth.uid;
        console.log(`Getting AI Coach insight for user: ${userId}`);

        try {
            // Fetch all active goals (sort in memory to avoid composite index issues)
            const goalsSnapshot = await db.collection('studyGoals')
                .where('userId', '==', userId)
                .where('status', '==', 'active')
                .get();

            // Also pull live weaknesses & mistake vault so the AI Coach gives unified advice
            const [weakSnap, vaultSnap] = await Promise.all([
                db.collection('users').doc(userId).collection('weakness_progress').limit(15).get().catch(() => null),
                db.collection('users').doc(userId).collection('mistake_vault').limit(15).get().catch(() => null),
            ]);
            const topWeaknesses = weakSnap
                ? weakSnap.docs
                    .map((d) => d.data() || {})
                    .filter((w) => w.classification === 'weakness' || Number(w.scorePercent ?? 100) < 70)
                    .slice(0, 4)
                    .map((w) => `${w.subject || 'Subject'}: ${w.topic || 'Topic'} (${w.scorePercent ?? 0}%)`)
                : [];
            const unresolvedMistakes = vaultSnap
                ? vaultSnap.docs.filter((d) => d.data()?.status !== 'conquered').length
                : 0;

            if (goalsSnapshot.empty) {
                if (topWeaknesses.length > 0) {
                    return {
                        insight: `You have ${topWeaknesses.length} priority weak topic(s) detected (${topWeaknesses[0]}). Create a Smart Study Goal to auto-schedule 20-min drills this week!`,
                        cached: false,
                    };
                }
                return { insight: 'Create your first Smart Study Goal to unlock your adaptive weekly timetable and daily AI coaching!', cached: false };
            }

            const sortedGoalDocs = [...goalsSnapshot.docs].sort((a, b) => {
                const da = a.data()?.deadline?.toMillis ? a.data().deadline.toMillis() : Number.MAX_SAFE_INTEGER;
                const dbMs = b.data()?.deadline?.toMillis ? b.data().deadline.toMillis() : Number.MAX_SAFE_INTEGER;
                return da - dbMs;
            });

            // Build context data
            const goalsData = [];
            let totalTasks = 0;
            let completedTasks = 0;
            let missedTasks = 0;
            let bestStreak = 0;

            for (const goalDoc of sortedGoalDocs) {
                const goal = goalDoc.data();
                const deadlineDate = goal.deadline?.toDate ? goal.deadline.toDate() : new Date(Date.now() + 30 * 86400000);
                const daysRemaining = Math.ceil((deadlineDate - new Date()) / (1000 * 60 * 60 * 24));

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
                .update(JSON.stringify({ goalsData, totalTasks, completedTasks, missedTasks, topWeaknesses, unresolvedMistakes }))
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
- Exam Weaknesses detected: ${topWeaknesses.length > 0 ? topWeaknesses.join('; ') : 'None yet'}
- Unresolved Mistake Vault questions: ${unresolvedMistakes}

Provide 2-3 concise, actionable insights as an accountability partner. Consider:
- Which goals or exam weaknesses need urgent attention based on deadline vs progress?
- Praise for good streaks or completion rates
- Specific concrete next study block recommendation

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
        secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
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

// ==================== ADAPTIVE STUDY SCHEDULE GENERATOR (WEB + MOBILE UNIFIED) ====================
exports.generateAdaptiveStudySchedule = onCall(
    {
        region: 'us-central1',
        memory: '512MiB',
        timeoutSeconds: 60,
    },
    async (request) => {
        if (!request.auth) {
            throw new Error('Authentication required');
        }
        const userId = request.auth.uid;
        const data = request.data || {};
        const title = String(data.title || '').trim();
        const examType = String(data.examType || 'Custom').trim();
        const rawSubjects = Array.isArray(data.subjects) && data.subjects.length > 0
            ? data.subjects.map((s) => String(s).trim()).filter(Boolean)
            : [String(data.subject || 'General Study').trim()].filter(Boolean);
        const primarySubject = rawSubjects[0] || 'General Study';
        const level = String(data.level || 'Secondary').trim();
        const dailyMinutes = Math.max(15, Math.min(180, Number(data.dailyMinutes || 45)));
        const preferredDays = Array.isArray(data.preferredDays) && data.preferredDays.length > 0
            ? data.preferredDays.map(Number).filter((d) => d >= 0 && d <= 6)
            : [1, 2, 3, 4, 5, 6]; // Mon-Sat (0=Sun..6=Sat)
        const preferredTime = String(data.preferredTime || '17:00').trim();
        const syllabusId = data.syllabusId ? String(data.syllabusId).trim() : null;
        const customTopics = Array.isArray(data.topics)
            ? data.topics.map((t) => String(t).trim()).filter(Boolean)
            : [];

        if (!title) {
            throw new Error('Goal title is required.');
        }

        const now = new Date();
        const parsedDeadline = data.deadline ? new Date(String(data.deadline)) : null;
        const deadlineDate = parsedDeadline && !Number.isNaN(parsedDeadline.getTime()) && parsedDeadline > now
            ? parsedDeadline
            : new Date(now.getTime() + 30 * 86400000);
        const daysUntilDeadline = Math.max(1, Math.ceil((deadlineDate.getTime() - now.getTime()) / 86400000));
        const crunchMode = Boolean(data.crunchMode) || daysUntilDeadline <= 14;
        const weeklyHours = Math.max(1, Math.round((dailyMinutes * preferredDays.length) / 60));

        // 1. Gather real syllabus topics + live EWMA weaknesses + unresolved mistakes
        const syllabusTopicPool = [];
        if (syllabusId) {
            const sylSnap = await db.collection('users').doc(userId).collection('syllabuses').doc(syllabusId).get();
            if (sylSnap.exists) {
                const sylData = sylSnap.data() || {};
                const mods = Array.isArray(sylData.modules) ? sylData.modules : [];
                mods.forEach((m) => {
                    const topics = Array.isArray(m.topics) ? m.topics : [];
                    topics.forEach((t) => {
                        if (t.completed || t.status === 'mastered') return;
                        syllabusTopicPool.push({
                            subject: String(sylData.subject || primarySubject),
                            topic: String(t.title || 'Core Topic'),
                            isHighYield: Boolean(t.isHighYield),
                        });
                    });
                });
            }
        }

        const weakSnap = await db.collection('users').doc(userId).collection('weakness_progress').limit(20).get().catch(() => null);
        const matchedWeaknesses = [];
        if (weakSnap) {
            const subjLower = rawSubjects.map((s) => s.toLowerCase());
            weakSnap.docs.forEach((d) => {
                const w = d.data() || {};
                const isWeak = w.classification === 'weakness' || Number(w.scorePercent ?? 100) < 70;
                if (!isWeak || !w.topic || String(w.topic).toLowerCase() === 'general') return;
                const wSub = String(w.subject || '').toLowerCase();
                if (subjLower.some((s) => wSub.includes(s) || s.includes(wSub))) {
                    matchedWeaknesses.push({
                        subject: String(w.subject || primarySubject),
                        topic: String(w.topic),
                        scorePercent: Number(w.scorePercent || 0),
                    });
                }
            });
        }

        // 2. Build upcoming scheduled dates (next 21 days or until deadline, max 24 tasks)
        const scheduleDates = [];
        const horizonDays = Math.min(28, Math.max(7, daysUntilDeadline));
        const cursor = new Date(now);
        cursor.setHours(9, 0, 0, 0);
        for (let offset = 0; offset < horizonDays && scheduleDates.length < 21; offset++) {
            const d = new Date(cursor.getTime() + offset * 86400000);
            if (preferredDays.includes(d.getDay())) {
                scheduleDates.push(d);
            }
        }
        if (scheduleDates.length === 0) {
            scheduleDates.push(new Date(cursor.getTime() + 86400000));
        }

        // Sort high-yield syllabus topics first during crunch mode
        if (crunchMode && syllabusTopicPool.length > 1) {
            syllabusTopicPool.sort((a, b) => Number(b.isHighYield) - Number(a.isHighYield));
        }

        const plannedTasks = [];
        let sylIdx = 0;
        let weakIdx = 0;
        let customIdx = 0;

        scheduleDates.forEach((dateObj, idx) => {
            const isLastSlot = idx === scheduleDates.length - 1;
            const subjectForDay = rawSubjects[idx % rawSubjects.length] || primarySubject;
            let activityType = 'topicStudy';
            let taskTitle = `${subjectForDay}: Core Concept Study`;
            let topicList = [];
            let isHighYield = false;

            if (isLastSlot && scheduleDates.length >= 4) {
                activityType = 'pastQuestions';
                taskTitle = `Full Timed Mock Checkpoint · ${subjectForDay}`;
                topicList = ['Timed Mock Review'];
                isHighYield = true;
            } else if (weakIdx < matchedWeaknesses.length && (crunchMode ? idx % 2 === 0 : idx % 3 === 1)) {
                const w = matchedWeaknesses[weakIdx++];
                activityType = 'weaknessFocus';
                taskTitle = `Weakness Fix: ${w.topic}`;
                topicList = [w.topic];
                isHighYield = true;
            } else if (crunchMode && idx % 2 === 1) {
                const sylPick = syllabusTopicPool[sylIdx % Math.max(1, syllabusTopicPool.length)];
                activityType = 'pastQuestions';
                taskTitle = sylPick
                    ? `Past Questions Drill: ${sylPick.topic}`
                    : `${examType} Past Questions Sprint · ${subjectForDay}`;
                topicList = sylPick ? [sylPick.topic] : [subjectForDay];
                isHighYield = true;
            } else if (sylIdx < syllabusTopicPool.length) {
                const item = syllabusTopicPool[sylIdx++];
                activityType = idx % 3 === 2 ? 'pastQuestions' : 'topicStudy';
                taskTitle = activityType === 'pastQuestions'
                    ? `Practice CBT: ${item.topic}`
                    : `Study Topic: ${item.topic}`;
                topicList = [item.topic];
                isHighYield = item.isHighYield;
            } else if (customIdx < customTopics.length) {
                const ct = customTopics[customIdx++];
                activityType = idx % 2 === 1 ? 'pastQuestions' : 'topicStudy';
                taskTitle = activityType === 'pastQuestions' ? `Practice: ${ct}` : `Study: ${ct}`;
                topicList = [ct];
            } else {
                activityType = idx % 2 === 0 ? 'topicStudy' : 'pastQuestions';
                taskTitle = activityType === 'pastQuestions'
                    ? `${examType} Past Questions · ${subjectForDay}`
                    : `Guided Revision Session · ${subjectForDay}`;
                topicList = [subjectForDay];
            }

            plannedTasks.push({
                date: dateObj,
                scheduledTime: preferredTime,
                activityType,
                subject: subjectForDay,
                title: taskTitle,
                topics: topicList,
                durationMinutes: dailyMinutes,
                isHighYield,
            });
        });

        // 3. Create Goal + Batch-Write Tasks
        const goalRef = db.collection('studyGoals').doc();
        const initialInsights = [
            crunchMode
                ? `Crunch Mode active (${daysUntilDeadline}d left): prioritized high-yield drills and past questions.`
                : `Scheduled ${plannedTasks.length} focused ${dailyMinutes}m sessions across your preferred study days.`,
            matchedWeaknesses.length > 0
                ? `Auto-injected ${Math.min(matchedWeaknesses.length, 6)} weakness drill(s) from your CBT history.`
                : `Complete a quick Exam Prep practice to auto-feed weak topics into your timetable.`,
        ];

        const batch = db.batch();
        batch.set(goalRef, {
            userId,
            title,
            examType,
            subject: primarySubject,
            subjects: rawSubjects,
            level,
            objectives: customTopics.length > 0 ? customTopics : rawSubjects,
            weeklyHours,
            dailyMinutes,
            preferredDays,
            preferredTime,
            syllabusId,
            crunchMode,
            deadline: admin.firestore.Timestamp.fromDate(deadlineDate),
            progress: 0,
            completedTasksCount: 0,
            totalTasksCount: plannedTasks.length,
            currentStreak: 0,
            longestStreak: 0,
            aiInsights: initialInsights,
            status: 'active',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        plannedTasks.forEach((pt, i) => {
            const tRef = goalRef.collection('tasks').doc();
            batch.set(tRef, {
                goalId: goalRef.id,
                userId,
                order: i + 1,
                date: admin.firestore.Timestamp.fromDate(pt.date),
                scheduledTime: pt.scheduledTime,
                activityType: pt.activityType,
                subject: pt.subject,
                title: pt.title,
                topics: pt.topics,
                durationMinutes: pt.durationMinutes,
                isHighYield: pt.isHighYield,
                status: 'pending',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        });

        await batch.commit();

        return {
            ok: true,
            goalId: goalRef.id,
            tasksCreated: plannedTasks.length,
            crunchMode,
            aiInsights: initialInsights,
        };
    }
);

// ==================== 1-CLICK SMART BACKLOG REBALANCER ====================
exports.rebalanceOverdueStudyTasks = onCall(
    {
        region: 'us-central1',
        memory: '256MiB',
        timeoutSeconds: 60,
    },
    async (request) => {
        if (!request.auth) {
            throw new Error('Authentication required');
        }
        const userId = request.auth.uid;
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const goalsSnap = await db.collection('studyGoals')
            .where('userId', '==', userId)
            .where('status', '==', 'active')
            .get();

        let rescheduledCount = 0;
        const batch = db.batch();

        for (const gDoc of goalsSnap.docs) {
            const gData = gDoc.data() || {};
            const preferredDays = Array.isArray(gData.preferredDays) && gData.preferredDays.length > 0
                ? gData.preferredDays.map(Number)
                : [1, 2, 3, 4, 5, 6];
            const tasksSnap = await gDoc.ref.collection('tasks').get();
            const overdue = tasksSnap.docs.filter((d) => {
                const t = d.data() || {};
                if (t.status !== 'pending' && t.status !== 'missed') return false;
                const dt = t.date?.toDate ? t.date.toDate() : null;
                return Boolean(dt && dt < todayStart);
            });

            if (overdue.length === 0) continue;

            // Build next 14 open preferred dates starting today
            const slots = [];
            for (let offset = 0; offset < 21 && slots.length < Math.max(overdue.length, 7); offset++) {
                const candidate = new Date(todayStart.getTime() + offset * 86400000);
                candidate.setHours(9, 0, 0, 0);
                if (preferredDays.includes(candidate.getDay()) || offset === 0) {
                    slots.push(candidate);
                }
            }

            overdue.forEach((docSnap, idx) => {
                const targetDate = slots[idx % slots.length] || todayStart;
                batch.update(docSnap.ref, {
                    date: admin.firestore.Timestamp.fromDate(targetDate),
                    status: 'pending',
                    'metadata.rebalancedAt': new Date().toISOString(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                rescheduledCount++;
            });
        }

        if (rescheduledCount > 0) {
            await batch.commit();
        }

        return {
            ok: true,
            rescheduledCount,
            summary:
                rescheduledCount > 0
                    ? `Smoothly redistributed ${rescheduledCount} overdue task(s) across your upcoming study days.`
                    : 'No overdue tasks found — your study schedule is already up to date!',
        };
    }
);

// ==================== EXAM COUNTDOWN CRUNCH MODE ====================
exports.activateExamCrunchMode = onCall(
    {
        region: 'us-central1',
        memory: '256MiB',
        timeoutSeconds: 60,
    },
    async (request) => {
        if (!request.auth) {
            throw new Error('Authentication required');
        }
        const userId = request.auth.uid;
        const goalId = String(request.data?.goalId || '').trim();
        const enabled = Boolean(request.data?.enabled);
        if (!goalId) throw new Error('goalId is required.');

        const goalRef = db.collection('studyGoals').doc(goalId);
        const goalSnap = await goalRef.get();
        if (!goalSnap.exists || goalSnap.data()?.userId !== userId) {
            throw new Error('Study goal not found.');
        }

        const batch = db.batch();
        let upgradedTasks = 0;

        if (enabled) {
            const tasksSnap = await goalRef.collection('tasks').where('status', '==', 'pending').get();
            tasksSnap.docs.forEach((d, idx) => {
                const t = d.data() || {};
                if (t.activityType === 'topicStudy') {
                    const nextType = idx % 2 === 0 ? 'pastQuestions' : 'weaknessFocus';
                    const rawTitle = String(t.title || t.subject || 'Topic');
                    const cleanTopic = rawTitle.replace(/^(Study Topic:|Study:|Guided Revision Session ·)\s*/i, '');
                    batch.update(d.ref, {
                        activityType: nextType,
                        title:
                            nextType === 'pastQuestions'
                                ? `Crunch Past Qs: ${cleanTopic}`
                                : `Crunch Gap Drill: ${cleanTopic}`,
                        isHighYield: true,
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                    upgradedTasks++;
                }
            });
        }

        batch.update(goalRef, {
            crunchMode: enabled,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await batch.commit();
        return { ok: true, crunchMode: enabled, upgradedTasks };
    }
);


