/**
 * Opportunity Notifications
 * Triggers when a new opportunity is created and notifies users whose preferences match
 */

const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const admin = require('firebase-admin');

// Initialize if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

// ==================== HELPERS ====================

/**
 * Get all FCM tokens for a user (supports multiple devices)
 */
async function getUserTokens(userId) {
    const tokensSnap = await db.collection('users').doc(userId).collection('fcmTokens').get();
    return tokensSnap.docs
        .map((doc) => (doc.data() && doc.data().token ? String(doc.data().token).trim() : doc.id))
        .filter((t) => Boolean(t));
}

/**
 * Send notification to multiple tokens and cleanup invalid ones
 * Uses DATA-ONLY messages so Flutter controls display
 */
async function sendToUser(userId, notification, data = {}) {
    const tokens = await getUserTokens(userId);
    if (tokens.length === 0) {
        console.log(`No FCM tokens found for user ${userId}`);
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
        android: {
            priority: 'high',
        },
        apns: {
            payload: {
                aps: {
                    contentAvailable: true,
                    sound: 'default',
                },
            },
        },
    };

    const invalidTokens = [];

    for (const token of tokens) {
        try {
            await messaging.send({ ...payload, token });
            console.log(`Sent notification to ${userId} via token ${token.substring(0, 20)}...`);
        } catch (error) {
            if (
                error.code === 'messaging/invalid-registration-token' ||
                error.code === 'messaging/registration-token-not-registered'
            ) {
                invalidTokens.push(token);
            } else {
                console.error(`Error sending to ${userId}:`, error.message);
            }
        }
    }

    // Cleanup invalid tokens
    if (invalidTokens.length > 0) {
        const batch = db.batch();
        const tokensRef = db.collection('users').doc(userId).collection('fcmTokens');
        for (const token of invalidTokens) {
            const tokenDocs = await tokensRef.where('token', '==', token).get();
            tokenDocs.docs.forEach(doc => batch.delete(doc.ref));
        }
        await batch.commit();
        console.log(`Cleaned up ${invalidTokens.length} invalid tokens for ${userId}`);
    }
}

/**
 * Create in-app notification
 */
async function createInAppNotification(userId, title, body, type, referenceId = null) {
    await db.collection('notifications').add({
        userId: userId,
        title,
        body,
        type,
        referenceId,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
}

/**
 * Check if opportunity matches user preferences
 * Returns true if ANY preference criteria matches
 */
function matchesPreferences(opportunity, preferences) {
    if (!preferences || Object.keys(preferences).length === 0) {
        return false;
    }

    const oppCountry = (opportunity.country || '').toLowerCase().trim();
    const oppLevel = (opportunity.level || '').toLowerCase().trim();
    const oppFundType = (opportunity.fundType || '').toLowerCase().trim();
    const oppFields = (opportunity.field || []).map(f => f.toLowerCase().trim());

    // Determine if opportunity is local (Nigeria) or abroad
    const isLocal = oppCountry === 'nigeria';
    const oppLocation = isLocal ? 'local' : 'abroad';

    // User preferences (arrays/strings, normalized to lowercase)
    const prefCountries = (preferences.country || []).map(c => c.toLowerCase().trim());
    const prefFundTypes = (preferences.fundType || []).map(f => f.toLowerCase().trim());
    const prefLevel = (preferences.level || '').toLowerCase().trim();
    const prefLocations = (preferences.location || []).map(l => l.toLowerCase().trim());
    const prefFields = (preferences.field || []).map(f => f.toLowerCase().trim());

    // Check country match
    if (prefCountries.length > 0 && prefCountries.includes(oppCountry)) {
        console.log(`  ✓ Country match: ${oppCountry}`);
        return true;
    }

    // Check fund type match
    if (prefFundTypes.length > 0 && prefFundTypes.includes(oppFundType)) {
        console.log(`  ✓ Fund type match: ${oppFundType}`);
        return true;
    }

    // Check education level match
    if (prefLevel && oppLevel && prefLevel === oppLevel) {
        console.log(`  ✓ Level match: ${oppLevel}`);
        return true;
    }

    // Check location preference (Local/Abroad)
    if (prefLocations.length > 0 && prefLocations.includes(oppLocation)) {
        console.log(`  ✓ Location match: ${oppLocation}`);
        return true;
    }

    // Check field of study overlap
    if (prefFields.length > 0 && oppFields.length > 0) {
        const fieldMatch = prefFields.some(pf =>
            oppFields.some(of => of.includes(pf) || pf.includes(of))
        );
        if (fieldMatch) {
            console.log(`  ✓ Field match found`);
            return true;
        }
    }

    return false;
}

// ==================== MAIN TRIGGER ====================

exports.onOpportunityCreated = onDocumentCreated(
    {
        document: 'opportunities/{opportunityId}',
        database: '(default)',
    },
    async (event) => {
        console.log('=== onOpportunityCreated TRIGGERED ===');

        const opportunityId = event.params.opportunityId;
        const opportunity = event.data.data();

        if (!opportunity) {
            console.log('No opportunity data found');
            return null;
        }

        const title = opportunity.title || 'New Opportunity';
        const organization = opportunity.organization || opportunity.institution || '';
        console.log(`New opportunity: ${title} from ${organization}`);

        try {
            // Query all users who have opportunityPreferences set
            // We need to check each user's preferences individually
            const usersSnapshot = await db.collection('users')
                .where('role', '==', 'student')
                .get();

            if (usersSnapshot.empty) {
                console.log('No student users found');
                return null;
            }

            console.log(`Checking ${usersSnapshot.size} students for preference matches...`);

            let notifiedCount = 0;
            const batchPromises = [];

            for (const userDoc of usersSnapshot.docs) {
                const userId = userDoc.id;
                const userData = userDoc.data();
                const preferences = userData.opportunityPreferences;

                // Skip users without preferences
                if (!preferences || Object.keys(preferences).length === 0) {
                    continue;
                }

                console.log(`Checking user ${userId}...`);

                // Check if opportunity matches user preferences
                if (matchesPreferences(opportunity, preferences)) {
                    console.log(`  → Match! Notifying user ${userId}`);

                    // Prepare notification content
                    const notificationTitle = '🎓 New Opportunity for You!';
                    const notificationBody = organization
                        ? `${title} - ${organization}`
                        : title;

                    // Send push notification
                    batchPromises.push(
                        sendToUser(userId, {
                            title: notificationTitle,
                            body: notificationBody,
                        }, {
                            type: 'opportunity_match',
                            opportunityId: opportunityId,
                            route: '/opportunity/detail',
                            click_action: 'FLUTTER_NOTIFICATION_CLICK',
                        })
                    );

                    // Create in-app notification
                    batchPromises.push(
                        createInAppNotification(
                            userId,
                            notificationTitle,
                            notificationBody,
                            'opportunity_match',
                            opportunityId
                        )
                    );

                    notifiedCount++;
                }
            }

            // Wait for all notifications to be sent
            await Promise.all(batchPromises);

            console.log(`=== Notified ${notifiedCount} users about opportunity ${opportunityId} ===`);
            return null;

        } catch (error) {
            console.error('Error in onOpportunityCreated:', error);
            return null;
        }
    }
);
