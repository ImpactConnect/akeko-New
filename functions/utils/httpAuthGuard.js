const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

/**
 * Verifies a Firebase ID token from `Authorization: Bearer <token>`.
 * Responds with 401 and returns null when missing or invalid.
 */
async function verifyBearerToken(req, res) {
  const authHeader = String(req.headers.authorization || req.headers.Authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }

  try {
    return await admin.auth().verifyIdToken(token);
  } catch (err) {
    console.warn('[httpAuthGuard] Invalid token:', err && err.message ? err.message : err);
    res.status(401).json({ error: 'Invalid or expired authentication token' });
    return null;
  }
}

/**
 * Checks whether the verified caller is a platform admin.
 */
async function isAdminUser(decoded, db) {
  if (!decoded || !decoded.uid) return false;
  if (decoded.admin === true || decoded.role === 'admin') return true;
  const firestore = db || admin.firestore();
  try {
    const [snap, adminDoc] = await Promise.all([
      firestore.collection('users').doc(decoded.uid).get(),
      firestore.collection('admins').doc(decoded.uid).get(),
    ]);
    if (adminDoc.exists) return true;
    const data = snap.exists ? snap.data() || {} : {};
    const role = String(data.role || '').toLowerCase();
    return data.isAdmin === true || ['admin', 'super_admin', 'superadmin', 'owner'].includes(role);
  } catch {
    return false;
  }
}

module.exports = {
  verifyBearerToken,
  isAdminUser,
};
