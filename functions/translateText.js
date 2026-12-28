const { onRequest } = require('firebase-functions/v2/https');
const https = require('https');
const { verifyBearerToken } = require('./utils/httpAuthGuard');

// Free Google Translate using the unofficial public endpoint
// Supports Yoruba (yo), Hausa (ha), Igbo (ig) and many more languages
// No API key required! Use minimal resources to avoid quota issues.
exports.translateText = onRequest(
  {
    memory: '256MiB',
    timeoutSeconds: 30,
    minInstances: 0,
    maxInstances: 10,
  },
  async (req, res) => {
    try {
      if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
      }
      const decoded = await verifyBearerToken(req, res);
      if (!decoded) return;

      const data = req.body || {};
      const { uid, sessionId, text, target } = data;
      if (!sessionId || !text || !target) {
        return res.status(400).json({ error: 'sessionId, text, and target are required' });
      }
      if (uid && uid !== decoded.uid) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const cleanTarget = String(target).trim();
      if (!/^[a-z]{2,5}(?:-[a-zA-Z]{2,4})?$/.test(cleanTarget)) {
        return res.status(400).json({ error: 'Invalid target language code' });
      }
      const cleanText = String(text).slice(0, 12000);

      // Use the free Google Translate endpoint (no API key needed)
      const encodedText = encodeURIComponent(cleanText);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(cleanTarget)}&dt=t&q=${encodedText}`;

      // Use https module for Node.js compatibility
      const translated = await new Promise((resolve, reject) => {
        https.get(url, (response) => {
          let data = '';
          response.on('data', chunk => data += chunk);
          response.on('end', () => {
            try {
              if (response.statusCode !== 200) {
                reject(new Error(`Translate HTTP ${response.statusCode}: ${data.substring(0, 100)}`));
                return;
              }
              const json = JSON.parse(data);
              // Extract all translated segments and join them
              let result = '';
              if (json && json[0] && Array.isArray(json[0])) {
                result = json[0]
                  .filter(item => item && item[0])
                  .map(item => item[0])
                  .join('');
              }
              resolve(result);
            } catch (e) {
              reject(e);
            }
          });
          response.on('error', reject);
        }).on('error', reject);
      });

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
  }
);