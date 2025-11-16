const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getTutorSettings, synthesizeTTSAndUpload } = require('./utils/aiHandler');

exports.generateTTS = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, text, language, voiceName } = data;
    if (!uid || !sessionId || !text) {
      return res.status(400).json({ error: 'uid, sessionId, text are required' });
    }

    const settings = await getTutorSettings();
    const TTS_KEY = process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_API_KEY || '';
    const voiceUrl = await synthesizeTTSAndUpload(text, language || settings?.default_voice_language || 'en-US', TTS_KEY, {
      uid,
      sessionId,
      voiceName: voiceName || settings?.default_voice_name,
    });

    // Optionally, we could update message by ID if provided; for now, return URL
    return res.status(200).json({ ok: true, voice_url: voiceUrl });
  } catch (e) {
    console.error('generateTTS error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});