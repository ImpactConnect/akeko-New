const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Seeds/updates tutor TTS settings under tutor_ai/tts_settings
// Also seeds tts_model_config/items/active_provider for default provider selection
exports.seedTutorSpeechSettings = functions.https.onRequest(async (req, res) => {
  try {
    const db = admin.firestore();
    const ttsSettingsRef = db.doc('tutor_ai/tts_settings');
    const current = (await ttsSettingsRef.get()).data() || {};

    const tts = {
      enabled: true,
      provider: 'yarngpt',
      response_format: 'mp3',
      default_voice_map: {
        english: 'Idera',
        yoruba: 'Wura',
        igbo: 'Chinenye',
        hausa: 'Umar',
      },
    };

    await ttsSettingsRef.set({ ...(current || {}), ...tts }, { merge: true });

    // Seed active TTS provider selector
    const activeRef = db.doc('tutor_ai/tts_model_config/items/active_provider');
    await activeRef.set({ provider: 'yarngpt', updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });

    return res.status(200).json({ ok: true, tts, active_provider: 'yarngpt' });
  } catch (err) {
    console.error('[seedTutorSpeechSettings] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});