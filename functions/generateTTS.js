const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getTutorSettings, synthesizeTTSAndUpload } = require('./utils/aiHandler');

exports.generateTTS = functions
  .runWith({ secrets: ['GOOGLE_TTS_API_KEY'] })
  .https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, text, language, voiceName } = data;
    if (!uid || !sessionId || !text) {
      return res.status(400).json({ error: 'uid, sessionId, text are required' });
    }

    const settings = await getTutorSettings();
    const TTS_KEY = process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_API_KEY || '';
    // Map simple language choices to Google TTS language codes
    const langMap = {
      'en': 'en-US',
      'en-US': 'en-US',
      'yo': 'yo-NG',
      'ha': 'ha-NG',
      'ig': 'ig-NG',
    };
    const langCode = langMap[language] || language || settings?.default_voice_language || 'en-US';
    let voiceUrl;
    try {
      voiceUrl = await synthesizeTTSAndUpload(text, langCode, TTS_KEY, {
        uid,
        sessionId,
        voiceName: voiceName || settings?.default_voice_name,
      });
    } catch (e) {
      // Fallback to English if requested language isn't supported
      if (langCode !== 'en-US') {
        voiceUrl = await synthesizeTTSAndUpload(text, 'en-US', TTS_KEY, {
          uid,
          sessionId,
          voiceName: voiceName || settings?.default_voice_name,
        });
      } else {
        throw e;
      }
    }

    // Optionally, we could update message by ID if provided; for now, return URL
    return res.status(200).json({ ok: true, voice_url: voiceUrl });
  } catch (e) {
    console.error('generateTTS error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});