/**
 * Credit Notifications
 * Helpers for sending low credit warnings and credit-related notifications
 */

const admin = require('firebase-admin');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

// Low credit thresholds
const LOW_CREDIT_WARNING = 10;
const CRITICAL_CREDIT_WARNING = 3;

/**
 * Get all FCM tokens for a user (supports multiple devices)
 */
async function getUserTokens(userId) {
    const tokensSnap = await db.collection('users').doc(userId).collection('fcmTokens').get();
    return tokensSnap.docs.map(doc => doc.data().token).filter(t => t);
}

/**
 * Send notification to user
 */
async function sendToUser(userId, notification, data = {}) {
    const tokens = await getUserTokens(userId);
    if (tokens.length === 0) {
        console.log(`[CreditNotifications] No FCM tokens for user ${userId}`);
        return;
    }

    const payload = {
        data: {
            title: notification.title || '',
            body: notification.body || '',
            ...Object.fromEntries(
                Object.entries(data).map(([k, v]) => [k, String(v)])
            ),
        },
        android: { priority: 'high' },
        apns: {
            payload: {
                aps: { contentAvailable: true, sound: 'default' },
            },
        },
    };

    for (const token of tokens) {
        try {
            await messaging.send({ ...payload, token });
        } catch (error) {
            if (error.code === 'messaging/invalid-registration-token' ||
                error.code === 'messaging/registration-token-not-registered') {
                // Token cleanup - fire and forget
                db.collection('users').doc(userId).collection('fcmTokens')
                    .where('token', '==', token).get()
                    .then(snap => snap.docs.forEach(d => d.ref.delete()));
            }
        }
    }
}

/**
 * Create in-app notification
 */
async function createInAppNotification(userId, title, body, type, referenceId = null) {
    await db.collection('notifications').add({
        userId,
        title,
        body,
        type,
        referenceId,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}

/**
 * Send low credit warning notification
 * Called after credit deduction when balance is low
 */
async function sendLowCreditWarning(userId, newBalance) {
    // Prevent duplicate notifications - check if we recently sent one
    const recentNotifs = await db.collection('notifications')
        .where('userId', '==', userId)
        .where('type', '==', 'credit_warning')
        .orderBy('createdAt', 'desc')
        .limit(1)
        .get();

    if (!recentNotifs.empty) {
        const lastNotif = recentNotifs.docs[0].data();
        const lastTime = lastNotif.createdAt?.toDate();
        if (lastTime) {
            const hoursSince = (Date.now() - lastTime.getTime()) / (1000 * 60 * 60);
            if (hoursSince < 24) {
                console.log(`[CreditNotifications] Skipping - sent warning ${hoursSince.toFixed(1)}h ago`);
                return;
            }
        }
    }

    const isCritical = newBalance <= CRITICAL_CREDIT_WARNING;

    const title = isCritical
        ? '⚠️ Credits Almost Gone!'
        : '💳 Low Credit Balance';

    const body = isCritical
        ? `Only ${newBalance} credits left! Top up now to keep using AI features.`
        : `You have ${newBalance} credits remaining. Consider topping up soon.`;

    console.log(`[CreditNotifications] Sending low credit warning to ${userId}: ${newBalance} credits`);

    try {
        // Send push notification
        await sendToUser(userId, { title, body }, {
            type: 'credit_warning',
            balance: String(newBalance),
            route: '/credits/purchase',
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        });

        // Create in-app notification
        await createInAppNotification(userId, title, body, 'credit_warning', null);

        console.log(`[CreditNotifications] Low credit warning sent to ${userId}`);
    } catch (error) {
        console.error('[CreditNotifications] Error sending warning:', error);
    }
}

/**
 * Send achievement notification (streak milestones, completions)
 */
async function sendAchievementNotification(userId, achievementType, details = {}) {
    let title = '🏆 Achievement Unlocked!';
    let body = 'You earned a new achievement!';

    switch (achievementType) {
        case 'streak_7':
            title = '🔥 7-Day Streak!';
            body = 'Amazing! You\'ve studied for 7 days in a row. Keep it up!';
            break;
        case 'streak_14':
            title = '🔥🔥 14-Day Streak!';
            body = 'Incredible! 2 weeks of consistent learning. You\'re on fire!';
            break;
        case 'streak_30':
            title = '🏆 30-Day Streak!';
            body = 'Legendary! A full month of dedication. You\'re unstoppable!';
            break;
        case 'streak_100':
            title = '👑 100-Day Streak!';
            body = 'Unbelievable! 100 days of learning. You\'re a true champion!';
            break;
        case 'goal_completed':
            title = '🎯 Goal Completed!';
            body = details.goalName
                ? `You completed "${details.goalName}"! Great job!`
                : 'You completed a study goal! Celebrate your progress!';
            break;
        case 'first_session':
            title = '🎉 First Steps!';
            body = 'You completed your first AI tutoring session!';
            break;
    }

    console.log(`[CreditNotifications] Sending achievement to ${userId}: ${achievementType}`);

    try {
        await sendToUser(userId, { title, body }, {
            type: 'achievement',
            achievementType,
            route: '/profile',
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        });

        await createInAppNotification(userId, title, body, 'achievement', achievementType);

        console.log(`[CreditNotifications] Achievement notification sent: ${achievementType}`);
    } catch (error) {
        console.error('[CreditNotifications] Error sending achievement:', error);
    }
}

module.exports = {
    sendLowCreditWarning,
    sendAchievementNotification,
    LOW_CREDIT_WARNING,
    CRITICAL_CREDIT_WARNING,
};
