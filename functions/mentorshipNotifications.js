// Firebase Cloud Functions for Mentorship Notifications (V4+ API)

const { onDocumentCreated, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const admin = require('firebase-admin');

const db = admin.firestore();

/**
 * Send notification when a student requests mentorship
 */
exports.onMentorshipRequestCreated = onDocumentCreated('mentorship_requests/{requestId}', async (event) => {
    const snap = event.data;
    const requestData = snap.data();
    const { mentorId, studentName } = requestData;

    // Get mentor's FCM tokens
    const mentorTokensSnapshot = await db
        .collection('users')
        .doc(mentorId)
        .collection('fcmTokens')
        .get();

    if (mentorTokensSnapshot.empty) {
        console.log('No FCM tokens found for mentor:', mentorId);
        return null;
    }

    const tokens = mentorTokensSnapshot.docs.map(doc => doc.id);

    const payload = {
        notification: {
            title: '🎓 New Mentorship Request',
            body: `${studentName} wants you as their mentor!`,
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
        data: {
            type: 'mentorship_request',
            requestId: event.params.requestId,
            route: '/mentor/dashboard',
        },
    };

    return admin.messaging().sendEachForMulticast({
        tokens: tokens,
        notification: payload.notification,
        data: payload.data,
    });
});

/**
 * Send notification when mentor approves request
 */
exports.onMentorshipRequestApproved = onDocumentUpdated('mentorship_requests/{requestId}', async (event) => {
    const beforeData = event.data.before.data();
    const afterData = event.data.after.data();

    // Only trigger if status changed to 'approved'
    if (beforeData.status !== 'approved' && afterData.status === 'approved') {
        const { studentId, mentorName } = afterData;

        const studentTokensSnapshot = await db
            .collection('users')
            .doc(studentId)
            .collection('fcmTokens')
            .get();

        if (studentTokensSnapshot.empty) {
            console.log('No FCM tokens found for student:', studentId);
            return null;
        }

        const tokens = studentTokensSnapshot.docs.map(doc => doc.id);

        const payload = {
            notification: {
                title: '✅ Request Accepted!',
                body: `${mentorName} accepted your mentorship request!`,
                click_action: 'FLUTTER_NOTIFICATION_CLICK',
            },
            data: {
                type: 'request_approved',
                mentorshipId: event.params.requestId,
                route: '/my-mentors',
            },
        };

        return admin.messaging().sendEachForMulticast({
            tokens: tokens,
            notification: payload.notification,
            data: payload.data,
        });
    }

    return null;
});

/**
 * Send notification for new chat messages
 */
exports.onNewChatMessage = onDocumentCreated('mentorships/{mentorshipId}/messages/{messageId}', async (event) => {
    const snap = event.data;
    const messageData = snap.data();
    const { senderId } = messageData;

    // Get mentorship data to find recipient
    const mentorshipSnapshot = await db
        .collection('mentorships')
        .doc(event.params.mentorshipId)
        .get();

    if (!mentorshipSnapshot.exists) {
        return null;
    }

    const mentorshipData = mentorshipSnapshot.data();
    const { studentId, mentorId, studentName, mentorName } = mentorshipData;

    // Determine recipient (NOT the sender)
    const recipientId = senderId === studentId ? mentorId : studentId;
    const senderName = senderId === studentId ? studentName : mentorName;

    const recipientTokensSnapshot = await db
        .collection('users')
        .doc(recipientId)
        .collection('fcmTokens')
        .get();

    if (recipientTokensSnapshot.empty) {
        console.log('No FCM tokens found for recipient:', recipientId);
        return null;
    }

    const tokens = recipientTokensSnapshot.docs.map(doc => doc.id);

    // Create message preview
    let messagePreview = messageData.text || '';
    if (messageData.type === 'file') {
        messagePreview = `📎 ${messageData.fileName}`;
    } else if (messageData.type === 'voice') {
        messagePreview = '🎙️ Voice message';
    }

    const payload = {
        notification: {
            title: senderName,
            body: messagePreview,
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
        data: {
            type: 'chat_message',
            mentorshipId: event.params.mentorshipId,
            route: `/chat/${event.params.mentorshipId}`,
        },
    };

    return admin.messaging().sendEachForMulticast({
        tokens: tokens,
        notification: payload.notification,
        data: payload.data,
    });
});

/**
 * Send notification when mentor receives a new review
 */
exports.onNewReview = onDocumentCreated('mentor_reviews/{reviewId}', async (event) => {
    const snap = event.data;
    const reviewData = snap.data();
    const { mentorId, rating } = reviewData;

    const mentorTokensSnapshot = await db
        .collection('users')
        .doc(mentorId)
        .collection('fcmTokens')
        .get();

    if (mentorTokensSnapshot.empty) {
        console.log('No FCM tokens found for mentor:', mentorId);
        return null;
    }

    const tokens = mentorTokensSnapshot.docs.map(doc => doc.id);

    const stars = '⭐'.repeat(rating);

    const payload = {
        notification: {
            title: '📝 New Review Received!',
            body: `You received a ${stars} ${rating}-star review!`,
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
        data: {
            type: 'new_review',
            reviewId: event.params.reviewId,
            route: '/mentor/profile',
        },
    };

    return admin.messaging().sendEachForMulticast({
        tokens: tokens,
        notification: payload.notification,
        data: payload.data,
    });
});
