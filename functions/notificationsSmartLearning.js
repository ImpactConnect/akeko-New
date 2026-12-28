/**
 * Smart Learning Push Notifications
 * Scheduled functions for study reminders, daily digest, and exam countdown
 */

const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

// ==================== HELPERS (from notificationsPhase1.js) ====================

/**
 * Get all FCM tokens for a user (supports multiple devices)
 */
async function getUserTokens(userId) {
    const tokensSnapshot = await db.collection('users').doc(userId)
        .collection('fcmTokens').get();

    const tokens = [];
    tokensSnapshot.forEach(doc => {
        // Use document ID as token (safer schema)
        tokens.push({ id: doc.id, token: doc.id });
    });
    return tokens;
}

/**
 * Send notification to multiple tokens and cleanup invalid ones
 */
async function sendToUser(userId, notification, data = {}) {
    const tokens = await getUserTokens(userId);
    if (tokens.length === 0) {
        console.log(`No FCM tokens found for user ${userId}`);
        return false;
    }

    const tokenStrings = tokens.map(t => t.token);

    try {
        const response = await messaging.sendEachForMulticast({
            tokens: tokenStrings,
            notification,
            data: {
                ...data,
                click_action: 'FLUTTER_NOTIFICATION_CLICK',
            },
            android: {
                priority: 'high',
                notification: {
                    channelId: 'smart_learning_channel',
                    priority: 'high',
                    defaultSound: true,
                },
            },
            apns: {
                payload: {
                    aps: {
                        sound: 'default',
                        badge: 1,
                    },
                },
            },
        });

        // Cleanup invalid tokens
        const invalidTokenIds = [];
        response.responses.forEach((resp, idx) => {
            if (!resp.success && resp.error) {
                const errorCode = resp.error.code;
                if (
                    errorCode === 'messaging/invalid-registration-token' ||
                    errorCode === 'messaging/registration-token-not-registered'
                ) {
                    invalidTokenIds.push(tokens[idx].id);
                }
            }
        });

        // Delete invalid tokens
        for (const tokenId of invalidTokenIds) {
            await db.collection('users').doc(userId)
                .collection('fcmTokens').doc(tokenId).delete();
            console.log(`Deleted invalid token ${tokenId} for user ${userId}`);
        }

        const successCount = response.responses.filter(r => r.success).length;
        console.log(`Successfully sent to ${successCount}/${tokens.length} devices for user ${userId}`);
        return successCount > 0;
    } catch (error) {
        console.error(`Error sending to user ${userId}:`, error);
        return false;
    }
}

/**
 * Create in-app notification
 */
async function createInAppNotification(userId, title, body, type, referenceId = null) {
    const payload = {
        title,
        body,
        type,
        referenceId,
        route: '/learning',
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await Promise.all([
        db.collection('users').doc(userId).collection('notifications').add(payload),
        db.collection('notifications').add({ userId, ...payload }),
    ]);
}

// ==================== STUDY TASK REMINDER ====================
/**
 * Runs every 15 minutes to check for upcoming study tasks with scheduled times
 * Sends reminder 15-30 minutes before the task
 */
exports.studyTaskReminder = onSchedule(
    {
        schedule: 'every 15 minutes',
        timeZone: 'Africa/Lagos', // WAT timezone
        retryCount: 1,
    },
    async (event) => {
        console.log('=== studyTaskReminder TRIGGERED ===');

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        // Get current time + 15-30 minute window
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();

        // Calculate time range (next 15-30 minutes)
        const minMinutes = currentMinute + 15;
        const maxMinutes = currentMinute + 30;

        // Format as HH:mm for comparison
        const formatTime = (hour, minute) => {
            const h = Math.floor(minute / 60) + hour;
            const m = minute % 60;
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        };

        const minTime = formatTime(currentHour, minMinutes);
        const maxTime = formatTime(currentHour, maxMinutes);

        console.log(`Looking for tasks with scheduledTime between ${minTime} and ${maxTime}`);

        try {
            // Query today's pending tasks (filter scheduledTime in memory to avoid multi-field inequality errors)
            const tasksSnapshot = await db.collection('study_tasks')
                .where('status', '==', 'pending')
                .where('date', '>=', admin.firestore.Timestamp.fromDate(today))
                .where('date', '<', admin.firestore.Timestamp.fromDate(new Date(today.getTime() + 24 * 60 * 60 * 1000)))
                .get();

            const dueDocs = tasksSnapshot.docs.filter((doc) => {
                const st = String(doc.data()?.scheduledTime || '');
                return st >= minTime && st <= maxTime;
            });

            if (dueDocs.length === 0) {
                console.log('No tasks found in the time window');
                return null;
            }

            console.log(`Found ${dueDocs.length} tasks to remind`);

            for (const doc of dueDocs) {
                const task = doc.data();
                const userId = task.userId;
                const subject = task.subject || 'Study';
                const topic = task.topic || task.taskType || 'Session';
                const scheduledTime = task.scheduledTime || '';

                // Check if we already sent a reminder for this task
                const reminderKey = `reminder_sent_${doc.id}`;
                const alreadySent = task[reminderKey];
                if (alreadySent) {
                    console.log(`Reminder already sent for task ${doc.id}, skipping`);
                    continue;
                }

                // Send push notification
                await sendToUser(userId, {
                    title: `📚 Study Time: ${subject}`,
                    body: `${topic} starts at ${scheduledTime}. Time to prepare!`,
                }, {
                    type: 'study_task_reminder',
                    taskId: doc.id,
                    route: '/smart-learning',
                });

                // Create in-app notification
                await createInAppNotification(
                    userId,
                    `📚 Study Time: ${subject}`,
                    `${topic} starts at ${scheduledTime}. Time to prepare!`,
                    'study_task_reminder',
                    doc.id
                );

                // Mark reminder as sent
                await doc.ref.update({ [`reminder_sent_${doc.id}`]: true });

                console.log(`Sent reminder for task ${doc.id} to user ${userId}`);
            }

            return null;
        } catch (error) {
            console.error('Error in studyTaskReminder:', error);
            return null;
        }
    }
);

// ==================== DAILY STUDY DIGEST ====================
/**
 * Runs daily at 7:00 AM to send morning study digest
 */
exports.dailyStudyDigest = onSchedule(
    {
        schedule: '0 7 * * *', // 7:00 AM every day
        timeZone: 'Africa/Lagos', // WAT timezone
        retryCount: 1,
    },
    async (event) => {
        console.log('=== dailyStudyDigest TRIGGERED ===');

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);

        try {
            // Get all active study plans
            const plansSnapshot = await db.collection('study_plans')
                .where('status', '==', 'active')
                .get();

            if (plansSnapshot.empty) {
                console.log('No active study plans found');
                return null;
            }

            console.log(`Found ${plansSnapshot.size} active plans`);

            // Group by user to avoid duplicate notifications
            const userPlans = new Map();
            plansSnapshot.forEach(doc => {
                const plan = doc.data();
                if (!userPlans.has(plan.userId)) {
                    userPlans.set(plan.userId, []);
                }
                userPlans.get(plan.userId).push({ id: doc.id, ...plan });
            });

            // For each user, get today's tasks and send digest
            for (const [userId, plans] of userPlans) {
                // Get today's pending tasks for this user
                const tasksSnapshot = await db.collection('study_tasks')
                    .where('userId', '==', userId)
                    .where('status', '==', 'pending')
                    .where('date', '>=', admin.firestore.Timestamp.fromDate(today))
                    .where('date', '<', admin.firestore.Timestamp.fromDate(tomorrow))
                    .get();

                const taskCount = tasksSnapshot.size;

                if (taskCount === 0) {
                    console.log(`No tasks for user ${userId} today, skipping`);
                    continue;
                }

                // Get subjects for today
                const subjects = new Set();
                tasksSnapshot.forEach(doc => {
                    const task = doc.data();
                    if (task.subject) subjects.add(task.subject);
                });

                const subjectList = Array.from(subjects).slice(0, 3).join(', ');
                const moreSubjects = subjects.size > 3 ? ` +${subjects.size - 3} more` : '';

                // Send push notification
                await sendToUser(userId, {
                    title: `📋 Good morning! ${taskCount} study task${taskCount > 1 ? 's' : ''} today`,
                    body: subjectList ? `Today: ${subjectList}${moreSubjects}` : 'Check your study plan!',
                }, {
                    type: 'daily_study_digest',
                    route: '/smart-learning',
                });

                // Create in-app notification
                await createInAppNotification(
                    userId,
                    `📋 Daily Study Plan`,
                    `You have ${taskCount} study task${taskCount > 1 ? 's' : ''} today: ${subjectList}${moreSubjects}`,
                    'daily_study_digest',
                    null
                );

                console.log(`Sent daily digest to user ${userId}: ${taskCount} tasks`);
            }

            return null;
        } catch (error) {
            console.error('Error in dailyStudyDigest:', error);
            return null;
        }
    }
);

// ==================== EXAM COUNTDOWN REMINDER ====================
/**
 * Runs daily at 8:00 AM to check for upcoming exams (7, 3, 1 days before)
 */
exports.examCountdownReminder = onSchedule(
    {
        schedule: '0 8 * * *', // 8:00 AM every day
        timeZone: 'Africa/Lagos', // WAT timezone
        retryCount: 1,
    },
    async (event) => {
        console.log('=== examCountdownReminder TRIGGERED ===');

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        // Calculate target dates (7, 3, 1 days from now)
        const targetDays = [7, 3, 1];
        const targetDates = targetDays.map(days => {
            const date = new Date(today.getTime() + days * 24 * 60 * 60 * 1000);
            return { days, date };
        });

        try {
            // Get all active study plans with exam dates
            const plansSnapshot = await db.collection('study_plans')
                .where('status', '==', 'active')
                .get();

            if (plansSnapshot.empty) {
                console.log('No active study plans found');
                return null;
            }

            for (const doc of plansSnapshot.docs) {
                const plan = doc.data();
                const examDate = plan.examDate?.toDate();

                if (!examDate) continue;

                const userId = plan.userId;
                const examType = plan.examType || 'Exam';

                // Check if exam date matches any target
                for (const target of targetDates) {
                    const targetDateStr = target.date.toDateString();
                    const examDateStr = examDate.toDateString();

                    if (targetDateStr === examDateStr) {
                        const daysText = target.days === 1
                            ? 'TOMORROW'
                            : `in ${target.days} days`;

                        const emoji = target.days === 1 ? '🚨' : '⏰';

                        // Check if we already sent this countdown
                        const countdownKey = `countdown_${target.days}_sent`;
                        if (plan[countdownKey]) {
                            console.log(`Countdown ${target.days} already sent for plan ${doc.id}`);
                            continue;
                        }

                        // Send push notification
                        await sendToUser(userId, {
                            title: `${emoji} ${examType} Exam ${daysText}!`,
                            body: target.days === 1
                                ? 'Final review day! You\'ve got this! 💪'
                                : `Keep up the preparation! ${target.days} days to go.`,
                        }, {
                            type: 'exam_countdown',
                            planId: doc.id,
                            daysRemaining: String(target.days),
                            route: '/smart-learning',
                        });

                        // Create in-app notification
                        await createInAppNotification(
                            userId,
                            `${emoji} ${examType} Exam ${daysText}!`,
                            target.days === 1
                                ? 'Final review day! You\'ve got this! 💪'
                                : `Keep up the preparation! ${target.days} days to go.`,
                            'exam_countdown',
                            doc.id
                        );

                        // Mark countdown as sent
                        await doc.ref.update({ [countdownKey]: true });

                        console.log(`Sent ${target.days}-day countdown to user ${userId} for ${examType}`);
                    }
                }
            }

            return null;
        } catch (error) {
            console.error('Error in examCountdownReminder:', error);
            return null;
        }
    }
);

// ==================== WEAKNESS NUDGE ====================
/**
 * Runs daily at 6:00 PM to remind users about neglected weak topics
 * Prioritizes by severity and days since last studied
 */
exports.weaknessNudge = onSchedule(
    {
        schedule: '0 18 * * *', // 6:00 PM every day
        timeZone: 'Africa/Lagos', // WAT timezone
        retryCount: 1,
    },
    async (event) => {
        console.log('=== weaknessNudge TRIGGERED ===');

        const now = new Date();
        const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

        try {
            // Get all users with active study plans
            const plansSnapshot = await db.collection('study_plans')
                .where('status', '==', 'active')
                .get();

            if (plansSnapshot.empty) {
                console.log('No active study plans found');
                return null;
            }

            // Get unique user IDs
            const userIds = new Set();
            plansSnapshot.forEach(doc => {
                const plan = doc.data();
                if (plan.userId) userIds.add(plan.userId);
            });

            console.log(`Found ${userIds.size} users with active plans`);

            for (const userId of userIds) {
                try {
                    // Check if we already sent a nudge today
                    const userRef = db.collection('users').doc(userId);
                    const userDoc = await userRef.get();

                    if (userDoc.exists) {
                        const userData = userDoc.data();
                        const lastNudge = userData.lastWeaknessNudge?.toDate();
                        if (lastNudge && lastNudge.toDateString() === now.toDateString()) {
                            console.log(`Already sent nudge to ${userId} today, skipping`);
                            continue;
                        }
                    }

                    // Get user's weakness data
                    const weaknessSnapshot = await userRef
                        .collection('weakness_data')
                        .orderBy('severity', 'desc')
                        .limit(10)
                        .get();

                    if (weaknessSnapshot.empty) {
                        console.log(`No weakness data for user ${userId}`);
                        continue;
                    }

                    // Find the most urgent weakness (high severity + not studied recently)
                    let bestWeakness = null;
                    let daysSinceStudied = 0;

                    for (const doc of weaknessSnapshot.docs) {
                        const weakness = doc.data();
                        const lastStudied = weakness.last_studied?.toDate();

                        // Skip if studied within 3 days
                        if (lastStudied && lastStudied > threeDaysAgo) {
                            continue;
                        }

                        // Calculate days since last studied
                        let days = 7; // Default if never studied
                        if (lastStudied) {
                            days = Math.floor((now - lastStudied) / (24 * 60 * 60 * 1000));
                        }

                        // Take the first one that passes the filter (already sorted by severity)
                        if (!bestWeakness) {
                            bestWeakness = { id: doc.id, ...weakness };
                            daysSinceStudied = days;
                            break;
                        }
                    }

                    if (!bestWeakness) {
                        console.log(`No neglected weaknesses for user ${userId}`);
                        continue;
                    }

                    const topic = bestWeakness.topic || bestWeakness.id || 'a topic';
                    const subject = bestWeakness.subject || 'Study';
                    const daysText = daysSinceStudied === 7
                        ? 'a while'
                        : `${daysSinceStudied} day${daysSinceStudied > 1 ? 's' : ''}`;

                    // Send push notification
                    await sendToUser(userId, {
                        title: `🎯 Time to tackle ${topic}!`,
                        body: `You haven't reviewed ${subject} - ${topic} in ${daysText}. A quick session can help!`,
                    }, {
                        type: 'weakness_nudge',
                        topic,
                        subject,
                        route: '/smart-learning',
                    });

                    // Create in-app notification
                    await createInAppNotification(
                        userId,
                        `🎯 Time to tackle ${topic}!`,
                        `You haven't reviewed ${subject} - ${topic} in ${daysText}. A quick session can help!`,
                        'weakness_nudge',
                        bestWeakness.id
                    );

                    // Mark nudge as sent today
                    await userRef.update({
                        lastWeaknessNudge: admin.firestore.FieldValue.serverTimestamp(),
                    });

                    console.log(`Sent weakness nudge to ${userId}: ${topic} (${daysText})`);

                } catch (userError) {
                    console.error(`Error processing user ${userId}:`, userError);
                    // Continue to next user
                }
            }

            return null;
        } catch (error) {
            console.error('Error in weaknessNudge:', error);
            return null;
        }
    }
);
