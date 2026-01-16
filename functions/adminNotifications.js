const { onCall } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

const db = admin.firestore();

/**
 * Cloud Function to send admin notifications to users
 * Called from admin panel with title, body, audience, and optional action data
 */
exports.sendAdminNotification = onCall(
    { region: 'us-central1' },
    async (request) => {
        // Verify admin authentication
        if (!request.auth) {
            throw new Error('Authentication required');
        }

        const adminUid = request.auth.uid;

        // Check if user is admin
        const adminDoc = await db.collection('admins').doc(adminUid).get();
        if (!adminDoc.exists) {
            throw new Error('Admin access required');
        }

        const { title, body, audience, actionLabel, actionRoute, imageUrl } = request.data;

        if (!title || !body) {
            throw new Error('Title and body are required');
        }

        console.log(`Admin ${adminUid} sending notification to audience: ${audience}`);

        try {
            // Build query based on audience
            let usersQuery = db.collection('users');

            if (audience === 'students') {
                usersQuery = usersQuery.where('role', '==', 'student');
            } else if (audience === 'mentors') {
                usersQuery = usersQuery.where('role', '==', 'mentor');
            }
            // 'all' doesn't filter

            const usersSnapshot = await usersQuery.get();
            console.log(`Found ${usersSnapshot.size} users for audience: ${audience}`);

            // Collect FCM tokens
            const tokens = [];
            const userIds = [];

            for (const userDoc of usersSnapshot.docs) {
                const tokensSnapshot = await db.collection('users')
                    .doc(userDoc.id)
                    .collection('fcmTokens')
                    .get();

                tokensSnapshot.docs.forEach(t => {
                    if (t.data()?.token) {
                        tokens.push(t.data().token);
                        if (!userIds.includes(userDoc.id)) {
                            userIds.push(userDoc.id);
                        }
                    }
                });
            }

            console.log(`Collected ${tokens.length} FCM tokens from ${userIds.length} users`);

            if (tokens.length === 0) {
                // Log the notification even if no tokens
                await db.collection('admin_notifications').add({
                    title,
                    body,
                    audience,
                    actionLabel: actionLabel || null,
                    actionRoute: actionRoute || null,
                    imageUrl: imageUrl || null,
                    sentBy: adminUid,
                    sentAt: admin.firestore.FieldValue.serverTimestamp(),
                    recipientCount: 0,
                    status: 'sent',
                });

                return { success: true, recipientCount: 0 };
            }

            // Build notification payload
            const notification = {
                title,
                body,
            };

            if (imageUrl) {
                notification.imageUrl = imageUrl;
            }

            const data = {
                type: 'admin_broadcast',
                route: actionRoute || '',
                actionLabel: actionLabel || '',
            };

            // Send in batches (FCM limit is 500 per request)
            const batchSize = 500;
            let successCount = 0;
            let failureCount = 0;

            for (let i = 0; i < tokens.length; i += batchSize) {
                const batchTokens = tokens.slice(i, i + batchSize);

                const message = {
                    notification,
                    data,
                    tokens: batchTokens,
                    android: {
                        priority: 'high',
                        notification: {
                            channelId: 'admin_broadcasts',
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
                };

                try {
                    const response = await admin.messaging().sendEachForMulticast(message);
                    successCount += response.successCount;
                    failureCount += response.failureCount;
                    console.log(`Batch sent: ${response.successCount} success, ${response.failureCount} failed`);
                } catch (batchError) {
                    console.error('Batch send error:', batchError);
                    failureCount += batchTokens.length;
                }
            }

            // Log notification to history
            await db.collection('admin_notifications').add({
                title,
                body,
                audience,
                actionLabel: actionLabel || null,
                actionRoute: actionRoute || null,
                imageUrl: imageUrl || null,
                sentBy: adminUid,
                sentAt: admin.firestore.FieldValue.serverTimestamp(),
                recipientCount: userIds.length,
                successCount,
                failureCount,
                status: failureCount > successCount ? 'partial' : 'sent',
            });

            // Also create in-app notifications for each user
            const batch = db.batch();
            for (const userId of userIds) {
                const notifRef = db.collection('users').doc(userId).collection('notifications').doc();
                batch.set(notifRef, {
                    type: 'admin_broadcast',
                    title,
                    body,
                    route: actionRoute || null,
                    imageUrl: imageUrl || null,
                    read: false,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });
            }
            await batch.commit();

            console.log(`Notification sent successfully to ${userIds.length} users`);
            return {
                success: true,
                recipientCount: userIds.length,
                successCount,
                failureCount,
            };

        } catch (error) {
            console.error('Error sending admin notification:', error);

            // Log failed notification
            await db.collection('admin_notifications').add({
                title,
                body,
                audience,
                sentBy: adminUid,
                sentAt: admin.firestore.FieldValue.serverTimestamp(),
                recipientCount: 0,
                status: 'failed',
                error: error.message,
            });

            throw new Error(`Failed to send notification: ${error.message}`);
        }
    }
);
