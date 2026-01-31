const { onDocumentCreated, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

// ==================== MENTORSHIP REQUEST NOTIFICATION ====================
// Triggered when a new mentorship request is created
exports.onMentorshipRequestCreated = onDocumentCreated(
    'mentorship_requests/{requestId}',
    async (event) => {
        const data = event.data.data();
        const mentorId = data.mentorId;
        const studentName = data.studentName || 'A student';

        try {
            // Get mentor's FCM token
            const mentorDoc = await db.collection('users').doc(mentorId).get();
            if (!mentorDoc.exists) return null;

            const mentorData = mentorDoc.data();
            const fcmToken = mentorData.fcmToken;

            if (fcmToken) {
                const message = {
                    notification: {
                        title: 'New Mentorship Request',
                        body: `${studentName} wants you as their mentor!`,
                    },
                    data: {
                        type: 'mentorship_request',
                        requestId: event.params.requestId,
                    },
                    token: fcmToken,
                };
                await messaging.send(message);
                console.log('Mentorship request notification sent to:', mentorId);
            }

            // Also create in-app notification
            await db.collection('notifications').add({
                userId: mentorId,
                title: 'New Mentorship Request',
                body: `${studentName} wants you as their mentor!`,
                type: 'mentorship_request',
                referenceId: event.params.requestId,
                read: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            return null;
        } catch (error) {
            console.error('Error sending notification:', error);
            return null;
        }
    }
);

// ==================== REQUEST APPROVAL NOTIFICATION ====================
exports.onMentorshipRequestUpdated = onDocumentUpdated(
    'mentorship_requests/{requestId}',
    async (event) => {
        const before = event.data.before.data();
        const after = event.data.after.data();

        // Only trigger if status changed from pending
        if (before.status === 'pending' && after.status !== 'pending') {
            const studentId = after.studentId;
            const mentorName = after.mentorName || 'A mentor';
            const isApproved = after.status === 'approved';

            try {
                const studentDoc = await db.collection('users').doc(studentId).get();
                if (!studentDoc.exists) return null;

                const studentData = studentDoc.data();
                const fcmToken = studentData.fcmToken;

                if (fcmToken) {
                    const message = {
                        notification: {
                            title: isApproved ? 'Request Accepted! 🎉' : 'Request Update',
                            body: isApproved
                                ? `${mentorName} accepted your mentorship request!`
                                : `${mentorName} declined your mentorship request.`,
                        },
                        data: {
                            type: 'mentorship_response',
                            requestId: event.params.requestId,
                            status: after.status,
                        },
                        token: fcmToken,
                    };
                    await messaging.send(message);
                }

                // In-app notification
                await db.collection('notifications').add({
                    userId: studentId,
                    title: isApproved ? 'Request Accepted! 🎉' : 'Request Update',
                    body: isApproved
                        ? `${mentorName} accepted your mentorship request!`
                        : `${mentorName} declined your mentorship request.`,
                    type: 'mentorship_response',
                    referenceId: event.params.requestId,
                    read: false,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });

                return null;
            } catch (error) {
                console.error('Error sending notification:', error);
                return null;
            }
        }
        return null;
    }
);

// ==================== SESSION SCHEDULED NOTIFICATION ====================
exports.onSessionCreated = onDocumentCreated(
    'mentorship_sessions/{sessionId}',
    async (event) => {
        const data = event.data.data();
        const mentorId = data.mentorId;
        const studentName = data.studentName || 'A student';
        const scheduledAt = data.scheduledAt?.toDate();

        try {
            const mentorDoc = await db.collection('users').doc(mentorId).get();
            if (!mentorDoc.exists) return null;

            const mentorData = mentorDoc.data();
            const fcmToken = mentorData.fcmToken;

            const dateStr = scheduledAt
                ? `${scheduledAt.getDate()}/${scheduledAt.getMonth() + 1} at ${scheduledAt.getHours()}:${String(scheduledAt.getMinutes()).padStart(2, '0')}`
                : 'soon';

            if (fcmToken) {
                const message = {
                    notification: {
                        title: 'New Session Scheduled',
                        body: `${studentName} scheduled a session for ${dateStr}`,
                    },
                    data: {
                        type: 'session_scheduled',
                        sessionId: event.params.sessionId,
                    },
                    token: fcmToken,
                };
                await messaging.send(message);
            }

            await db.collection('notifications').add({
                userId: mentorId,
                title: 'New Session Scheduled',
                body: `${studentName} scheduled a session for ${dateStr}`,
                type: 'session_scheduled',
                referenceId: event.params.sessionId,
                read: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            return null;
        } catch (error) {
            console.error('Error sending notification:', error);
            return null;
        }
    }
);

// ==================== SESSION REMINDER (Scheduled) ====================
exports.sessionReminder = onSchedule('every 1 hours', async (event) => {
    const now = new Date();
    const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000);
    const twoHoursLater = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    try {
        const sessions = await db.collection('mentorship_sessions')
            .where('status', '==', 'scheduled')
            .where('scheduledAt', '>=', admin.firestore.Timestamp.fromDate(oneHourLater))
            .where('scheduledAt', '<=', admin.firestore.Timestamp.fromDate(twoHoursLater))
            .get();

        for (const doc of sessions.docs) {
            const data = doc.data();
            if (data.reminderSent) continue;

            const scheduledAt = data.scheduledAt.toDate();
            const timeStr = `${scheduledAt.getHours()}:${String(scheduledAt.getMinutes()).padStart(2, '0')}`;

            // Mark as reminded
            await doc.ref.update({ reminderSent: true });

            // Send to both mentor and student
            for (const userId of [data.mentorId, data.studentId]) {
                const userDoc = await db.collection('users').doc(userId).get();
                if (!userDoc.exists) continue;

                const userData = userDoc.data();
                const otherName = userId === data.mentorId ? data.studentName : data.mentorName;

                if (userData.fcmToken) {
                    try {
                        await messaging.send({
                            notification: {
                                title: 'Session Reminder ⏰',
                                body: `Your session with ${otherName} starts at ${timeStr}`,
                            },
                            data: { type: 'session_reminder', sessionId: doc.id },
                            token: userData.fcmToken,
                        });
                    } catch (e) {
                        console.log('Failed to send reminder to:', userId);
                    }
                }

                await db.collection('notifications').add({
                    userId: userId,
                    title: 'Session Reminder ⏰',
                    body: `Your session with ${otherName} starts at ${timeStr}`,
                    type: 'session_reminder',
                    referenceId: doc.id,
                    read: false,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });
            }
        }

        console.log(`Processed ${sessions.docs.length} session reminders`);
        return null;
    } catch (error) {
        console.error('Error in session reminder:', error);
        return null;
    }
});
