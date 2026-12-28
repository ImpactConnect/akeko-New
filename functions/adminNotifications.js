const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

const db = admin.firestore();

/**
 * Cloud Function to send admin notifications to users
 * Called from admin panel with title, body, audience, and optional action data
 */
exports.sendAdminNotification = onCall(
    {
        region: 'us-central1',
        cors: true,
        timeoutSeconds: 300,
        memory: '512MiB',
        // Allow public invocation - auth is enforced inside the function
        invoker: 'public',
    },
    async (request) => {
        // Verify admin authentication
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Authentication required');
        }

        const adminUid = request.auth.uid;

        // Check if user is admin
        // Check if user is admin
        let isAdmin = false;

        // 1. Check strict 'admins' collection
        const adminDoc = await db.collection('admins').doc(adminUid).get();
        if (adminDoc.exists) {
            isAdmin = true;
        } else {
            // 2. Check 'users' collection for role='admin'
            const userDoc = await db.collection('users').doc(adminUid).get();
            if (userDoc.exists && userDoc.data().role === 'admin') {
                isAdmin = true;
            }
        }

        if (!isAdmin) {
            throw new HttpsError('permission-denied', 'Admin access required');
        }

        const {
            title,
            body,
            audience = 'all',
            educationLevel,
            academicStream,
            stateFilter,
            missingCareerOnly = false,
            actionLabel,
            actionRoute,
            imageUrl,
        } = request.data || {};

        if (!title || !body) {
            throw new HttpsError('invalid-argument', 'Title and body are required');
        }

        console.log(`Admin ${adminUid} sending notification to audience: ${audience}`);

        try {
            // Build base query based on audience role
            let usersQuery = db.collection('users');

            if (audience === 'students') {
                usersQuery = usersQuery.where('role', '==', 'student');
            } else if (audience === 'mentors') {
                usersQuery = usersQuery.where('role', '==', 'mentor');
            } else if (audience === 'parents') {
                usersQuery = usersQuery.where('role', '==', 'parent');
            } else if (audience === 'institutions') {
                usersQuery = usersQuery.where('role', 'in', ['institution_admin', 'teacher', 'counselor']);
            }

            const usersSnapshot = await usersQuery.get();

            // Apply granular segment filters in-memory (avoids composite index requirements)
            const matchedDocs = usersSnapshot.docs.filter((doc) => {
                const d = doc.data() || {};
                if (educationLevel && String(educationLevel).toLowerCase() !== 'all') {
                    const userEd = String(d.educationLevel || '').toLowerCase();
                    if (!userEd.includes(String(educationLevel).toLowerCase())) return false;
                }
                if (academicStream && String(academicStream).toLowerCase() !== 'all') {
                    const userStream = String(d.academicStream || '').toLowerCase();
                    if (userStream !== String(academicStream).toLowerCase()) return false;
                }
                if (stateFilter && String(stateFilter).trim()) {
                    const userState = String(d.state || '').toLowerCase();
                    if (!userState.includes(String(stateFilter).trim().toLowerCase())) return false;
                }
                if (missingCareerOnly) {
                    const ed = String(d.educationLevel || '').toLowerCase();
                    const hasCareer = Boolean(String(d.careerPathChoice || '').trim());
                    const hasSpec = Boolean(String(d.specialization || '').trim());
                    if (ed.includes('second') && hasCareer) return false;
                    if (ed.includes('undergrad') && hasSpec) return false;
                    if (!ed.includes('second') && !ed.includes('undergrad')) return false;
                }
                return true;
            });

            console.log(`Matched ${matchedDocs.length}/${usersSnapshot.size} users for audience=${audience}`);

            const matchedUserIds = matchedDocs.map((d) => d.id);
            const tokensSet = new Set();

            // Parallelize fcmTokens reads in batches of 50 to avoid sequential N+1 timeout
            for (let i = 0; i < matchedDocs.length; i += 50) {
                const slice = matchedDocs.slice(i, i + 50);
                const snaps = await Promise.all(
                    slice.map((userDoc) =>
                        db.collection('users').doc(userDoc.id).collection('fcmTokens').get()
                    )
                );
                for (const tokensSnapshot of snaps) {
                    tokensSnapshot.docs.forEach((t) => {
                        const tok = (t.data() && t.data().token) ? String(t.data().token).trim() : t.id;
                        if (tok) tokensSet.add(tok);
                    });
                }
            }
            const tokens = Array.from(tokensSet);

            console.log(`Collected ${tokens.length} unique FCM tokens across ${matchedUserIds.length} matched users`);

            // Always create in-app notifications for matched users (Web + Mobile),
            // chunked by 200 users (200 * 2 writes = 400 ops, safely under Firestore's 500-op WriteBatch limit)
            for (let i = 0; i < matchedUserIds.length; i += 200) {
                const chunk = matchedUserIds.slice(i, i + 200);
                const inAppBatch = db.batch();
                for (const uid of chunk) {
                    const userNotifRef = db.collection('users').doc(uid).collection('notifications').doc();
                    inAppBatch.set(userNotifRef, {
                        type: 'admin_broadcast',
                        title,
                        body,
                        route: actionRoute || null,
                        imageUrl: imageUrl || null,
                        read: false,
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                    const topNotifRef = db.collection('notifications').doc();
                    inAppBatch.set(topNotifRef, {
                        userId: uid,
                        type: 'admin_broadcast',
                        title,
                        body,
                        route: actionRoute || null,
                        read: false,
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                }
                await inAppBatch.commit();
            }

            if (tokens.length === 0) {
                await db.collection('admin_notifications').add({
                    title,
                    body,
                    audience,
                    educationLevel: educationLevel || null,
                    academicStream: academicStream || null,
                    stateFilter: stateFilter || null,
                    missingCareerOnly: Boolean(missingCareerOnly),
                    actionLabel: actionLabel || null,
                    actionRoute: actionRoute || null,
                    imageUrl: imageUrl || null,
                    sentBy: adminUid,
                    sentAt: admin.firestore.FieldValue.serverTimestamp(),
                    recipientCount: matchedUserIds.length,
                    status: 'sent',
                });

                return { success: true, recipientCount: matchedUserIds.length };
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

                // DATA-ONLY message: Flutter handles display via flutter_local_notifications
                // This prevents double notification (system + local)
                const message = {
                    // NOTE: NO 'notification' key - data only message
                    data: {
                        ...data,
                        // Include title/body in data so Flutter can display it
                        title: title,
                        body: body,
                        imageUrl: imageUrl || '',
                    },
                    tokens: batchTokens,
                    android: {
                        priority: 'high',
                    },
                    apns: {
                        payload: {
                            aps: {
                                'content-available': 1, // Enable background processing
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
                educationLevel: educationLevel || null,
                academicStream: academicStream || null,
                stateFilter: stateFilter || null,
                missingCareerOnly: Boolean(missingCareerOnly),
                actionLabel: actionLabel || null,
                actionRoute: actionRoute || null,
                imageUrl: imageUrl || null,
                sentBy: adminUid,
                sentAt: admin.firestore.FieldValue.serverTimestamp(),
                recipientCount: matchedUserIds.length,
                successCount,
                failureCount,
                status: failureCount > successCount ? 'partial' : 'sent',
            });

            console.log(`Notification sent successfully to ${matchedUserIds.length} users`);
            return {
                success: true,
                recipientCount: matchedUserIds.length,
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

            throw new HttpsError('internal', `Failed to send notification: ${error.message}`);
        }
    }
);
