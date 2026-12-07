const admin = require('firebase-admin');

/**
 * Server-side App Check token verification middleware
 * Protects HTTP endpoints against scrapers, bot abuse, and unauthorized callers.
 * Allows bypass if APP_CHECK_DISABLED === 'true' or in emulator/testing environments.
 */
async function verifyAppCheck(req, res, next) {
  // Allow explicit bypass for automated test runners or local emulators
  if (process.env.APP_CHECK_DISABLED === 'true' || process.env.FUNCTIONS_EMULATOR === 'true' || process.env.NODE_ENV === 'test') {
    return next ? next() : true;
  }

  const appCheckToken = req.header ? (req.header('X-Firebase-AppCheck') || req.header('x-firebase-appcheck')) : (req.headers && (req.headers['x-firebase-appcheck'] || req.headers['X-Firebase-AppCheck']));

  if (!appCheckToken) {
    console.warn('[AppCheck] Missing App Check token on endpoint:', req.path || req.originalUrl);
    if (res && res.status) {
      return res.status(401).json({ error: 'Unauthorized: Missing App Check token' });
    }
    return false;
  }

  try {
    const appCheckClaims = await admin.appCheck().verifyToken(appCheckToken);
    req.appCheck = appCheckClaims;
    return next ? next() : true;
  } catch (err) {
    console.warn('[AppCheck] Invalid App Check token:', err.message);
    if (res && res.status) {
      return res.status(401).json({ error: 'Unauthorized: Invalid App Check token' });
    }
    return false;
  }
}

module.exports = { verifyAppCheck };
