/**
 * Phase 1 Push Notifications - Mentorship & Chat
 * Uses subcollection approach (users/{uid}/fcmTokens) for multi-device support
 */

const { onDocumentCreated, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

/**
 * Helper: Get all FCM tokens for a user (supports multiple devices)
 */
async function getUserTokens(userId) {
    const tokensSnapshot = await db
        .collection('users')
        .doc(userId)
        .collection('fcmTokens')
        .get();

    if (tokensSnapshot.empty) {
        return [];
    }

    return tokensSnapshot.docs.map(doc => doc.id);
}

/**
 * Helper: Send notification to multiple tokens and cleanup invalid ones
 * Uses DATA-ONLY messages so Flutter controls display (prevents double notifications)
 */
async function sendToUser(userId, notification, data) {
    const tokens = await getUserTokens(userId);

    if (tokens.length === 0) {
        console.log('No FCM tokens found for user:', userId);
        return;
    }

    // DATA-ONLY message: Flutter handles display via flutter_local_notifications
    // This prevents double notification (system + local)
    const response = await messaging.sendEachForMulticast({
        tokens: tokens,
        // NO 'notification' key - data only message
        data: {
            ...data,
            // Include title/body in data so Flutter can display it
            title: notification.title || '',
            body: notification.body || '',
        },
        android: {
            priority: 'high',
        },
        apns: {
            payload: {
                aps: {
                    'content-available': 1, // Enable background processing on iOS
                },
            },
        },
    });

    // Cleanup invalid tokens
    if (response.failureCount > 0) {
        const tokensToRemove = [];
        response.responses.forEach((resp, idx) => {
            if (!resp.success) {
                const errorCode = resp.error?.code;
                if (errorCode === 'messaging/invalid-registration-token' ||
                    errorCode === 'messaging/registration-token-not-registered') {
                    tokensToRemove.push(tokens[idx]);
                }
            }
        });

        // Remove invalid tokens
        for (const token of tokensToRemove) {
            await db.collection('users').doc(userId).collection('fcmTokens').doc(token).delete();
            console.log('Removed invalid token for user:', userId);
        }
    }

    console.log(`Sent ${response.successCount}/${tokens.length} notifications to user:`, userId);
}

/**
 * Helper: Create in-app notification
 */
async function createInAppNotification(userId, title, body, type, referenceId) {
    await db.collection('notifications').add({
        userId: userId,
        title: title,
        body: body,
        type: type,
        referenceId: referenceId,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}

// ==================== MENTORSHIP REQUEST NOTIFICATION ====================
exports.onMentorshipRequestCreated = onDocumentCreated(
    {
        document: 'mentorship_requests/{requestId}',
        database: '(default)',
    },
    async (event) => {
        console.log('=== onMentorshipRequestCreated TRIGGERED ===');
        console.log('Event params:', JSON.stringify(event.params));

        const data = event.data.data();
        console.log('Document data:', JSON.stringify(data));

        const mentorId = data.mentorId;
        const studentName = data.studentName || 'A student';
        const requestId = event.params.requestId;

        console.log('Processing request:', requestId, 'for mentor:', mentorId);

        try {
            const notification = {
                title: '🎓 New Mentorship Request',
                body: `${studentName} wants you as their mentor!`,
            };

            const notificationData = {
                type: 'mentorship_request',
                requestId: requestId,
                route: '/mentor/dashboard',
                click_action: 'FLUTTER_NOTIFICATION_CLICK',
            };

            await sendToUser(mentorId, notification, notificationData);
            await createInAppNotification(mentorId, notification.title, notification.body, 'mentorship_request', requestId);

            console.log('Mentorship request notification sent to mentor:', mentorId);
            return null;
        } catch (error) {
            console.error('Error sending mentorship request notification:', error);
            return null;
        }
    }
);

// ==================== REQUEST APPROVAL/REJECTION NOTIFICATION ====================
exports.onMentorshipRequestUpdated = onDocumentUpdated(
    {
        document: 'mentorship_requests/{requestId}',
        database: '(default)',
    },
    async (event) => {
        console.log('=== onMentorshipRequestUpdated TRIGGERED ===');
        console.log('Event params:', JSON.stringify(event.params));

        const before = event.data.before.data();
        const after = event.data.after.data();
        const requestId = event.params.requestId;

        console.log('Before status:', before.status, 'After status:', after.status);

        // Only trigger if status changed from pending
        if (before.status === 'pending' && after.status !== 'pending') {
            const studentId = after.studentId;
            const mentorName = after.mentorName || 'A mentor';
            const isApproved = after.status === 'approved';

            console.log('Status changed from pending to:', after.status, 'for student:', studentId);

            try {
                const notification = {
                    title: isApproved ? '✅ Request Accepted!' : '📋 Request Update',
                    body: isApproved
                        ? `${mentorName} accepted your mentorship request!`
                        : `${mentorName} declined your mentorship request.`,
                };

                const notificationData = {
                    type: 'mentorship_response',
                    requestId: requestId,
                    status: after.status,
                    route: '/my-mentors',
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                };

                await sendToUser(studentId, notification, notificationData);
                await createInAppNotification(studentId, notification.title, notification.body, 'mentorship_response', requestId);

                console.log('Mentorship response notification sent to student:', studentId);
                return null;
            } catch (error) {
                console.error('Error sending mentorship response notification:', error);
                return null;
            }
        }
        console.log('Status did not change from pending, skipping notification');
        return null;
    }
);

// ==================== SESSION CREATED (Request or Scheduled) ====================
exports.onMentorshipSessionCreated = onDocumentCreated(
    'mentorshipSessions/{sessionId}',
    async (event) => {
        const data = event.data.data();
        const mentorId = data.mentorId;
        const studentId = data.studentId;
        const studentName = data.studentName || 'A student';
        const mentorName = data.mentorName || 'Your mentor';
        const scheduledAt = data.scheduledAt?.toDate();
        const sessionId = event.params.sessionId;
        const status = data.status || 'pending_approval'; // Default to pending if missing

        const dateStr = scheduledAt
            ? `${scheduledAt.getDate()}/${scheduledAt.getMonth() + 1} at ${scheduledAt.getHours()}:${String(scheduledAt.getMinutes()).padStart(2, '0')}`
            : 'soon';

        try {
            if (status === 'pending_approval') {
                // CASE 1: New Session Request (Needs Approval)

                // Notify Mentor (Action Required)
                await sendToUser(mentorId, {
                    title: '📅 New Session Request',
                    body: `${studentName} requested a session for ${dateStr}`,
                }, {
                    type: 'session_request',
                    sessionId: sessionId,
                    route: '/mentor/dashboard', // Or specific session approval page
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                await createInAppNotification(mentorId, '📅 New Session Request', `${studentName} requested a session for ${dateStr}`, 'session_request', sessionId);

                // Notify Student (Acknowledgement) - In-App Only
                // Push notification removed to reduce spam/redundancy (Student knows they sent it)
                /* 
                await sendToUser(studentId, {
                    title: '⏳ Session Requested',
                    body: `Your request with ${mentorName} for ${dateStr} is pending approval`,
                }, {
                    type: 'session_request_sent',
                    sessionId: sessionId,
                    route: '/my-mentors',
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                */
                await createInAppNotification(studentId, '⏳ Session Requested', `Your request with ${mentorName} for ${dateStr} is pending approval`, 'session_request_sent', sessionId);

            } else {
                // CASE 2: Directly Scheduled (e.g. by Mentor or Auto-approved)

                // Notify Mentor
                await sendToUser(mentorId, {
                    title: '📅 New Session Scheduled',
                    body: `${studentName} scheduled a session for ${dateStr}`,
                }, {
                    type: 'session_scheduled',
                    sessionId: sessionId,
                    route: '/mentor/dashboard',
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                await createInAppNotification(mentorId, '📅 New Session Scheduled', `${studentName} scheduled a session for ${dateStr}`, 'session_scheduled', sessionId);

                // Notify Student
                await sendToUser(studentId, {
                    title: '✅ Session Confirmed',
                    body: `Your session with ${mentorName} is scheduled for ${dateStr}`,
                }, {
                    type: 'session_scheduled',
                    sessionId: sessionId,
                    route: '/my-mentors',
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                await createInAppNotification(studentId, '✅ Session Confirmed', `Your session with ${mentorName} is scheduled for ${dateStr}`, 'session_scheduled', sessionId);
            }

            console.log(`Session creation notifications sent for: ${sessionId} (Status: ${status})`);
            return null;
        } catch (error) {
            console.error('Error sending session notification:', error);
            return null;
        }
    }
);

// ==================== SESSION UPDATED (Approval/Rejection) ====================
exports.onMentorshipSessionUpdated = onDocumentUpdated(
    'mentorshipSessions/{sessionId}',
    async (event) => {
        const before = event.data.before.data();
        const after = event.data.after.data();
        const sessionId = event.params.sessionId;

        // Skip if status didn't change
        if (before.status === after.status) return null;

        const studentId = after.studentId;
        const mentorId = after.mentorId; // FIXED: Was missing!
        const mentorName = after.mentorName || 'Your mentor';
        const studentName = after.studentName || 'A student'; // FIXED: Was missing!
        const scheduledAt = after.scheduledAt?.toDate();
        const dateStr = scheduledAt
            ? `${scheduledAt.getDate()}/${scheduledAt.getMonth() + 1} at ${scheduledAt.getHours()}:${String(scheduledAt.getMinutes()).padStart(2, '0')}`
            : 'soon';

        console.log(`Session ${sessionId} status changed: ${before.status} -> ${after.status}`);

        try {
            // CASE 1: Approved (pending -> scheduled)
            if (before.status === 'pending_approval' && after.status === 'scheduled') {
                await sendToUser(studentId, {
                    title: '✅ Session Approved!',
                    body: `${mentorName} accepted your session for ${dateStr}`,
                }, {
                    type: 'session_approved',
                    sessionId: sessionId,
                    route: '/my-mentors',
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                await createInAppNotification(studentId, '✅ Session Approved!', `${mentorName} accepted your session for ${dateStr}`, 'session_approved', sessionId);
            }

            // CASE 2: Cancelled - Notify the OTHER party only
            else if (after.status === 'cancelled' && before.status !== 'cancelled') {
                const reason = after.requestChangesReason || after.cancellationReason || 'No reason provided';
                const cancelledBy = after.cancelledBy;

                if (cancelledBy === studentId) {
                    // Student cancelled -> Notify MENTOR only
                    await sendToUser(mentorId, {
                        title: '❌ Session Cancelled',
                        body: `${studentName} cancelled the session. Reason: ${reason}`,
                    }, {
                        type: 'session_cancelled',
                        sessionId: sessionId,
                        route: '/mentor/dashboard',
                        click_action: 'FLUTTER_NOTIFICATION_CLICK',
                    });
                    await createInAppNotification(mentorId, '❌ Session Cancelled', `${studentName} cancelled the session. Reason: ${reason}`, 'session_cancelled', sessionId);
                } else if (cancelledBy === mentorId) {
                    // Mentor cancelled -> Notify STUDENT only
                    await sendToUser(studentId, {
                        title: '❌ Session Cancelled',
                        body: `${mentorName} cancelled the session. Reason: ${reason}`,
                    }, {
                        type: 'session_cancelled',
                        sessionId: sessionId,
                        route: '/my-mentors',
                        click_action: 'FLUTTER_NOTIFICATION_CLICK',
                    });
                    await createInAppNotification(studentId, '❌ Session Cancelled', `${mentorName} cancelled the session. Reason: ${reason}`, 'session_cancelled', sessionId);
                }
                // If cancelledBy is neither, don't notify anyone (edge case)
            }

            // CASE 3: Changes Requested
            else if (after.status === 'changes_requested') {
                await sendToUser(studentId, {
                    title: '📝 Session Update Requested',
                    body: `${mentorName} requested changes to your session.`,
                }, {
                    type: 'session_changes',
                    sessionId: sessionId,
                    route: '/my-mentors',
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                await createInAppNotification(studentId, '📝 Session Update Requested', `${mentorName} requested changes to your session.`, 'session_changes', sessionId);
            }

            // CASE 4: Incoming Call (Call Started)
            else if (!before.callId && after.callId && after.status === 'in_progress') {
                const callerId = after.callStartedBy;
                const receiverId = (callerId === studentId) ? after.mentorId : studentId;
                const callerName = (callerId === studentId) ? studentName : mentorName;

                // Notify Receiver
                await sendToUser(receiverId, {
                    title: '📞 Incoming Call',
                    body: `${callerName} started the session call`,
                }, {
                    type: 'session_call',
                    sessionId: sessionId,
                    route: '/my-mentors', // Should ideally open call screen directly
                    click_action: 'FLUTTER_NOTIFICATION_CLICK',
                });
                // We don't save "Incoming Call" as persistent in-app notification usually, 
                // but let's do it for history if missed.
                await createInAppNotification(receiverId, '📞 Missed Call', `${callerName} started a call`, 'session_call', sessionId);
            }

            return null;
        } catch (error) {
            console.error('Error sending session update notification:', error);
            return null;
        }
    }
);

// ==================== SESSION REMINDER (Scheduled - runs every hour) ====================
exports.sessionReminder = onSchedule('every 1 hours', async (event) => {
    const now = new Date();
    const oneHourLater = new Date(now.getTime() + 55 * 60 * 1000); // 55 min from now
    const twoHoursLater = new Date(now.getTime() + 65 * 60 * 1000); // 65 min from now

    try {
        const sessions = await db.collection('mentorshipSessions')
            .where('status', '==', 'scheduled')
            .where('scheduledAt', '>=', admin.firestore.Timestamp.fromDate(oneHourLater))
            .where('scheduledAt', '<=', admin.firestore.Timestamp.fromDate(twoHoursLater))
            .get();

        let remindersSent = 0;

        for (const doc of sessions.docs) {
            const data = doc.data();

            // Skip if already reminded
            if (data.reminderSent) continue;

            const scheduledAt = data.scheduledAt.toDate();
            const timeStr = `${scheduledAt.getHours()}:${String(scheduledAt.getMinutes()).padStart(2, '0')}`;

            // Mark as reminded first to prevent duplicate sends
            await doc.ref.update({ reminderSent: true });

            // Send to both mentor and student
            const participants = [
                { userId: data.mentorId, otherName: data.studentName || 'your mentee' },
                { userId: data.studentId, otherName: data.mentorName || 'your mentor' },
            ];

            for (const { userId, otherName } of participants) {
                try {
                    await sendToUser(userId, {
                        title: '⏰ Session in 1 Hour',
                        body: `Your session with ${otherName} starts at ${timeStr}`,
                    }, {
                        type: 'session_reminder',
                        sessionId: doc.id,
                        route: '/session/' + doc.id,
                        click_action: 'FLUTTER_NOTIFICATION_CLICK',
                    });
                    await createInAppNotification(userId, '⏰ Session in 1 Hour', `Your session with ${otherName} starts at ${timeStr}`, 'session_reminder', doc.id);
                    remindersSent++;
                } catch (e) {
                    console.log('Failed to send reminder to:', userId, e.message);
                }
            }
        }

        console.log(`Session reminders: processed ${sessions.docs.length} sessions, sent ${remindersSent} notifications`);
        return null;
    } catch (error) {
        console.error('Error in session reminder:', error);
        return null;
    }
});

// ==================== CHAT MESSAGE NOTIFICATION ====================
exports.onNewChatMessage = onDocumentCreated(
    'mentorships/{mentorshipId}/messages/{messageId}',
    async (event) => {
        const messageData = event.data.data();
        const { senderId } = messageData;
        const mentorshipId = event.params.mentorshipId;

        try {
            // Get mentorship data to find recipient
            const mentorshipDoc = await db.collection('mentorships').doc(mentorshipId).get();

            if (!mentorshipDoc.exists) {
                console.log('Mentorship not found:', mentorshipId);
                return null;
            }

            const mentorshipData = mentorshipDoc.data();
            const { studentId, mentorId, studentName, mentorName } = mentorshipData;

            // Determine recipient (NOT the sender)
            const recipientId = senderId === studentId ? mentorId : studentId;
            const senderName = senderId === studentId ? (studentName || 'Student') : (mentorName || 'Mentor');

            // Create message preview
            let messagePreview = messageData.text || '';
            if (messagePreview.length > 50) {
                messagePreview = messagePreview.substring(0, 47) + '...';
            }
            if (messageData.type === 'file') {
                messagePreview = `📎 ${messageData.fileName || 'File'}`;
            } else if (messageData.type === 'voice') {
                messagePreview = '🎙️ Voice message';
            } else if (messageData.type === 'image') {
                messagePreview = '🖼️ Image';
            }

            await sendToUser(recipientId, {
                title: senderName,
                body: messagePreview,
            }, {
                type: 'chat_message',
                mentorshipId: mentorshipId,
                route: `/chat/${mentorshipId}`,
                click_action: 'FLUTTER_NOTIFICATION_CLICK',
            });

            // Don't create in-app notification for chat messages (they're already visible in chat)
            console.log('Chat notification sent to:', recipientId);
            return null;
        } catch (error) {
            console.error('Error sending chat notification:', error);
            return null;
        }
    }
);
