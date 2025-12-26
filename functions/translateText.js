const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Free Google Translate using the unofficial public endpoint
// Supports Yoruba (yo), Hausa (ha), Igbo (ig) and many more languages
// No API key required!
exports.translateText = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, text, target } = data;
    if (!uid || !sessionId || !text || !target) {
      return res.status(400).json({ error: 'uid, sessionId, text, target are required' });
    }

    // Use the free Google Translate endpoint (no API key needed)
    // This is the same endpoint used by translate.google.com
    const encodedText = encodeURIComponent(text);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${target}&dt=t&q=${encodedText}`;

    const resp = await fetch(url);
    if (!resp.ok) {
      const errorText = await resp.text();
      return res.status(resp.status).json({
        error: `Translate HTTP ${resp.status}: ${errorText.substring(0, 100)}`
      });
    }

    const json = await resp.json();

    // The response format is: [[["translated","original",null,null,rank],...],...]
    // Extract all translated segments and join them
    let translated = '';
    if (json && json[0] && Array.isArray(json[0])) {
      translated = json[0]
        .filter(item => item && item[0])
        .map(item => item[0])
        .join('');
    }

    if (!translated) {
      return res.status(500).json({ error: 'Translation failed: empty result' });
    }

    // Return the translated text
    return res.status(200).json({
      ok: true,
      target,
      translated_text: translated
    });
  } catch (e) {
    console.error('translateText error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});