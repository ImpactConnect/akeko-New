const functions = require('firebase-functions');
const { RtcTokenBuilder, RtcRole } = require('agora-token');

/**
 * Generate Agora RTC Token for voice/video calls
 * 
 * Request body:
 * {
 *   channelName: string,  // e.g., "session_abc123"
 *   uid: number,          // User ID (0 for auto-assign)
 *   role: string          // "publisher" or "audience"
 * }
 * 
 * Response:
 * {
 *   token: string,
 *   channel: string,
 *   uid: number,
 *   expiresAt: number
 * }
 */
exports.generateAgoraToken = functions.https.onCall(async (data, context) => {
    const { channelName, uid = 0, role = 'publisher', userId } = data;

    // Safe logging without circular references
    console.log('🔍 Request:', {
        channelName: channelName,
        channelNameType: typeof channelName,
        userId: userId,
        uid: uid,
        role: role,
        hasAuthContext: !!context.auth,
        authUid: context.auth?.uid
    });

    // Validation
    if (!channelName || typeof channelName !== 'string') {
        throw new functions.https.HttpsError(
            'invalid-argument',
            'channelName is required and must be a string'
        );
    }

    if (!userId) {
        throw new functions.https.HttpsError(
            'invalid-argument',
            'userId is required'
        );
    }

    // Verify user has access to this session by checking Firestore
    // Channel name format: "session_<sessionId>"
    const sessionId = channelName.replace('session_', '');

    try {
        const admin = require('firebase-admin');
        const sessionDoc = await admin.firestore()
            .collection('mentorshipSessions')
            .doc(sessionId)
            .get();

        if (!sessionDoc.exists) {
            console.error('❌ Session not found:', sessionId);
            throw new functions.https.HttpsError(
                'not-found',
                'Session not found'
            );
        }

        const session = sessionDoc.data();
        const isMentor = session.mentorId === userId;
        const isStudent = session.studentId === userId;

        if (!isMentor && !isStudent) {
            console.error('❌ User not authorized for session:', { userId, sessionId });
            throw new functions.https.HttpsError(
                'permission-denied',
                'You do not have access to this session'
            );
        }

        console.log(`✅ User ${userId} authorized for session ${sessionId} as ${isMentor ? 'mentor' : 'student'}`);
    } catch (error) {
        if (error.code) throw error; // Re-throw HttpsError
        console.error('❌ Error checking session access:', error);
        throw new functions.https.HttpsError(
            'internal',
            'Failed to verify session access'
        );
    }

    let agoraConfig = {};
    try { agoraConfig = functions.config().agora || {}; } catch (_) {}
    const appId = process.env.AGORA_APP_ID || agoraConfig.app_id;
    const appCertificate = process.env.AGORA_APP_CERTIFICATE || agoraConfig.app_certificate;

    if (!appId || !appCertificate) {
        console.error('❌ Agora credentials not configured');
        throw new functions.https.HttpsError(
            'failed-precondition',
            'Agora credentials not configured. Run: firebase functions:config:set agora.app_id="YOUR_APP_ID" agora.app_certificate="YOUR_CERTIFICATE"'
        );
    }

    try {
        // Token expiration time (24 hours from now)
        const expirationTimeInSeconds = 86400; // 24 hours
        const currentTimestamp = Math.floor(Date.now() / 1000);
        const privilegeExpiredTs = currentTimestamp + expirationTimeInSeconds;

        // Determine role
        const userRole = role === 'audience'
            ? RtcRole.SUBSCRIBER
            : RtcRole.PUBLISHER;

        // Generate token
        const token = RtcTokenBuilder.buildTokenWithUid(
            appId,
            appCertificate,
            channelName,
            uid,
            userRole,
            privilegeExpiredTs
        );

        console.log(`✅ Generated Agora token for channel: ${channelName}, uid: ${uid}`);

        return {
            token,
            channel: channelName,
            uid,
            expiresAt: privilegeExpiredTs * 1000, // Convert to milliseconds
        };
    } catch (error) {
        console.error('❌ Error generating Agora token:', error);
        throw new functions.https.HttpsError(
            'internal',
            'Failed to generate Agora token',
            error.message
        );
    }
});
