const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const axios = require('axios');

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(JSON.stringify(input));
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signHs256Jwt(payload, secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(header);
  const encodedPayload = base64UrlEncode(payload);
  const data = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(signature)}`;
}

function buildManagementToken(accessKey, appSecret) {
  const now = Math.floor(Date.now() / 1000);
  return signHs256Jwt(
    {
      access_key: accessKey,
      type: 'management',
      version: 2,
      iat: now,
      nbf: now,
      exp: now + 3600,
      jti: crypto.randomUUID(),
    },
    appSecret
  );
}

function buildAppAuthToken({ accessKey, appSecret, roomId, userId, role }) {
  const now = Math.floor(Date.now() / 1000);
  return signHs256Jwt(
    {
      access_key: accessKey,
      room_id: roomId,
      user_id: userId,
      role,
      type: 'app',
      version: 2,
      iat: now,
      nbf: now,
      exp: now + 86400,
      jti: crypto.randomUUID(),
    },
    appSecret
  );
}

/**
 * Server-side 100ms Room & Auth Token generator for Web and Mobile clients.
 * Replaces client-side HmsConfig.managementToken usage so secrets never ship in web bundles.
 *
 * Input: { sessionId: string, role?: string }
 * Output: { token: string, roomId: string, role: string, expiresInSeconds: number }
 */
exports.generate100msToken = onCall({ region: 'us-central1', timeoutSeconds: 30 }, async (request) => {
  if (!request.auth) {
    throw new HttpsError(
      'unauthenticated',
      'You must be signed in to join a mentorship call.'
    );
  }

  const data = request.data || {};
  const uid = request.auth.uid;
  const sessionId = typeof data?.sessionId === 'string' ? data.sessionId.trim() : '';
  const requestedRole = typeof data?.role === 'string' ? data.role.trim() : 'speaker';
  const allowedRoles = ['speaker', 'host', 'guest', 'listener'];
  const role = allowedRoles.includes(requestedRole) ? requestedRole : 'speaker';

  if (!sessionId) {
    throw new HttpsError(
      'invalid-argument',
      'sessionId is required.'
    );
  }

  // Verify the caller belongs to this mentorship session
  const sessionSnap = await admin
    .firestore()
    .collection('mentorshipSessions')
    .doc(sessionId)
    .get();

  if (!sessionSnap.exists) {
    throw new HttpsError('not-found', 'Mentorship session not found.');
  }

  const session = sessionSnap.data() || {};
  const isParticipant = session.mentorId === uid || session.studentId === uid;
  if (!isParticipant) {
    throw new HttpsError(
      'permission-denied',
      'You are not authorized to join this mentorship session.'
    );
  }

  let accessKey = process.env.HMS_ACCESS_KEY || '';
  let appSecret = process.env.HMS_APP_SECRET || '';
  let templateId = process.env.HMS_TEMPLATE_ID || '';

  if (!accessKey || !appSecret || !templateId) {
    try {
      const hmsCfgSnap = await admin.firestore().doc('platform_secrets/hms').get();
      if (hmsCfgSnap.exists) {
        const cfg = hmsCfgSnap.data() || {};
        accessKey = accessKey || String(cfg.accessKey || cfg.HMS_ACCESS_KEY || '').trim();
        appSecret = appSecret || String(cfg.appSecret || cfg.HMS_APP_SECRET || '').trim();
        templateId = templateId || String(cfg.templateId || cfg.HMS_TEMPLATE_ID || '').trim();
      }
    } catch (cfgErr) {
      console.warn('[generate100msToken] Could not read platform_secrets/hms:', cfgErr.message);
    }
  }

  if (!accessKey || !appSecret || !templateId) {
    throw new HttpsError(
      'failed-precondition',
      '100ms server credentials (HMS_ACCESS_KEY, HMS_APP_SECRET, HMS_TEMPLATE_ID) are not configured.'
    );
  }

  const managementToken = buildManagementToken(accessKey, appSecret);
  const roomName = `session_${sessionId}`;
  const headers = {
    Authorization: `Bearer ${managementToken}`,
    'Content-Type': 'application/json',
  };

  let roomId = session.hmsRoomId || null;

  if (!roomId) {
    try {
      const createRes = await axios.post(
        'https://api.100ms.live/v2/rooms',
        {
          name: roomName,
          description: `Akeko+ mentorship session ${sessionId}`,
          template_id: templateId,
        },
        { headers, timeout: 10000 }
      );
      roomId = createRes.data?.id;
    } catch (err) {
      if (err.response && err.response.status === 409) {
        const lookupRes = await axios.get(
          `https://api.100ms.live/v2/rooms?name=${encodeURIComponent(roomName)}`,
          { headers, timeout: 10000 }
        );
        roomId = lookupRes.data?.data?.[0]?.id;
      } else {
        console.error('[generate100msToken] Room creation error:', err.message);
        throw new HttpsError(
          'internal',
          'Failed to initialize mentorship audio room.'
        );
      }
    }

    if (!roomId) {
      throw new HttpsError('internal', 'Could not resolve 100ms room ID.');
    }

    // Cache roomId on the session document to avoid redundant API calls
    await sessionSnap.ref.set({ hmsRoomId: roomId }, { merge: true });
  }

  const authToken = buildAppAuthToken({
    accessKey,
    appSecret,
    roomId,
    userId: uid,
    role,
  });

  return {
    token: authToken,
    roomId,
    role,
    expiresInSeconds: 86400,
  };
});
