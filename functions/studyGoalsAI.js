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
 * Scheduled function that runs every 30 minutes
 * Sends reminder notifications for upcoming goal tasks
 */
exports.goalTaskReminder = onSchedule(
    {
        schedule: '*/30 * * * *', // Every 30 minutes
        timeZone: 'Africa/Lagos',
        retryCount: 1,
    },
    async (event) => {
        console.log('=== goalTaskReminder TRIGGERED ===');

        try {
            const now = new Date();
            const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);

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

                    // Check if task is within the next 30-60 minutes
                    const timeDiff = taskTime.getTime() - now.getTime();
                    if (timeDiff > 30 * 60 * 1000 && timeDiff <= 60 * 60 * 1000) {
                        // Check if reminder already sent (using metadata)
                        if (task.reminderSent) continue;

                        // Send reminder
                        await sendTaskReminder(goal.userId, task, goal.title, goalId, taskDoc.id);

                        // Mark reminder as sent
                        await taskDoc.ref.update({ reminderSent: true });
                        console.log(`Sent task reminder for ${task.subject} at ${task.scheduledTime}`);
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

// Helper: Send task reminder notification
async function sendTaskReminder(userId, task, goalTitle, goalId, taskId) {
    const tokensSnapshot = await db.collection('users').doc(userId)
        .collection('fcmTokens').get();

    if (tokensSnapshot.empty) return;

    const tokens = tokensSnapshot.docs.map(d => d.data().token);

    const messaging = admin.messaging();
    await messaging.sendEachForMulticast({
        tokens,
        notification: {
            title: `⏰ Study Time: ${task.subject}`,
            body: `Your ${task.activityType.replace('_', ' ')} session starts at ${task.scheduledTime}`,
        },
        data: {
            type: 'goal_task_reminder',
            goalId,
            taskId,
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
    });

    // Create in-app notification
    await db.collection('users').doc(userId).collection('notifications').add({
        title: `⏰ Upcoming: ${task.subject}`,
        body: `Time to prepare for your ${task.activityType.replace('_', ' ')} session at ${task.scheduledTime}`,
        type: 'goal_task_reminder',
        referenceId: goalId,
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
            // Fetch the goal
            const goalDoc = await db.collection('studyGoals').doc(goalId).get();
            if (!goalDoc.exists) {
                throw new Error('Goal not found');
            }

            const goal = goalDoc.data();
            const daysRemaining = Math.ceil((goal.deadline.toDate() - new Date()) / (1000 * 60 * 60 * 24));

            // Fetch all tasks
            const tasksSnapshot = await db.collection('studyGoals').doc(goalId)
                .collection('tasks').orderBy('date').get();

            const now = new Date();
            const tasks = tasksSnapshot.docs.map(t => {
                const data = t.data();
                return {
                    subject: data.subject,
                    type: data.activityType,
                    status: data.status,
                    date: data.date.toDate(),
                    isUpcoming: data.date.toDate() > now && data.status === 'pending',
                };
            });

            const completed = tasks.filter(t => t.status === 'completed').length;
            const missed = tasks.filter(t => t.status === 'missed').length;
            const pending = tasks.filter(t => t.status === 'pending').length;
            const upcomingTasks = tasks.filter(t => t.isUpcoming).slice(0, 5);

            // Generate cache key
            const crypto = require('crypto');
            const dataHash = crypto.createHash('md5')
                .update(JSON.stringify({
                    goalId,
                    completed,
                    missed,
                    pending,
                    currentStreak: goal.currentStreak || 0,
                    daysRemaining
                }))
                .digest('hex');

            // Check cache
            const cacheRef = db.collection('studyGoals').doc(goalId).collection('aiCoach').doc('detailInsight');
            const cacheDoc = await cacheRef.get();

            if (cacheDoc.exists && cacheDoc.data()?.hash === dataHash) {
                console.log('Returning cached insight for goal detail');
                return { insight: cacheDoc.data().insight, cached: true };
            }

            // Build prompt
            const upcomingContext = upcomingTasks.length > 0
                ? upcomingTasks.map(t => `- ${t.subject} (${t.type}) on ${t.date.toLocaleDateString()}`).join('\n')
                : 'No upcoming tasks scheduled';

            const prompt = `You are a study accountability partner providing assessment for a specific study goal.

GOAL: "${goal.title}"
EXAM: ${goal.examType === 'custom' ? goal.customExamName : goal.examType}
DEADLINE: ${daysRemaining} days remaining
OBJECTIVES: ${(goal.objectives || []).join('; ')}

TASK PROGRESS:
- Completed: ${completed}
- Missed: ${missed}  
- Pending: ${pending}
- Current streak: ${goal.currentStreak || 0} days
- Best streak: ${goal.longestStreak || 0} days

UPCOMING TASKS:
${upcomingContext}

Provide 2-3 concise, actionable assessments and recommendations as an accountability partner. Be specific about:
- Compliance assessment (based on completed vs missed)
- Timeline assessment (can they finish on time at current pace?)
- Specific next steps

Format: Return ONLY a JSON array of 2-3 insight strings (max 120 chars each).`;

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

            console.log(`Generated new insight for goal ${goalId}`);
            return { insight: insightText, cached: false };

        } catch (error) {
            console.error('Error getting goal detail coach insight:', error);
            throw new Error(`Failed to get AI insight: ${error.message}`);
        }
    }
);

