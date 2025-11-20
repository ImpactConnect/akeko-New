const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Simple HTTP function that translates text using Google Cloud Translate API v2
// Note: Using functions.config() for API key to avoid Secret Manager prompts during deploy.
// Set via: firebase functions:config:set translate.api_key="<YOUR_KEY>"
exports.translateText = functions.https.onRequest(async (req, res) => {
    try {
      const data = req.body || {};
      const { uid, sessionId, text, target } = data;
      if (!uid || !sessionId || !text || !target) {
        return res.status(400).json({ error: 'uid, sessionId, text, target are required' });
      }

      const cfg = functions.config() || {};
      const API_KEY = cfg.translate?.api_key || process.env.GOOGLE_TRANSLATE_API_KEY || process.env.GOOGLE_API_KEY || '';
      if (!API_KEY) {
        return res.status(500).json({ error: 'Translate API key missing' });
      }

      // Target must be a BCP-47 or ISO code like 'yo', 'ha', 'ig'
      const resp = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: text, target, format: 'text' }),
      });
      if (!resp.ok) {
        const t = await resp.text();
        return res.status(resp.status).json({ error: `Translate HTTP ${resp.status}: ${t}` });
      }
      const json = await resp.json();
      const translated = json?.data?.translations?.[0]?.translatedText || '';

      // Optionally, could write logs in Firestore; just return here
      return res.status(200).json({ ok: true, target, translated_text: translated });
    } catch (e) {
      console.error('translateText error:', e);
      return res.status(500).json({ error: e.message || 'Internal error' });
    }
  });