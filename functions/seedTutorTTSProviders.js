const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Seeds provider configs under tutor_ai/tts_providers/items/* and ensures active provider selector exists
// Docs include minimal fields: { provider, api_key: 'ENV_VAR_REFERENCE', model?, response_format? }
exports.seedTutorTTSProviders = functions.https.onRequest(async (req, res) => {
  try {
    const db = admin.firestore();
    const base = db.collection('tutor_ai').doc('tts_providers').collection('items');

    const yarngpt = {
      provider: 'yarngpt',
      name: 'YarnGPT',
      api_key: 'ENV_VAR_REFERENCE',
      response_format: 'mp3',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    const google = {
      provider: 'google',
      name: 'Google TTS',
      api_key: 'ENV_VAR_REFERENCE',
      response_format: 'mp3',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    const openai = {
      provider: 'openai',
      name: 'OpenAI TTS',
      api_key: 'ENV_VAR_REFERENCE',
      model: 'gpt-4o-mini-tts',
      response_format: 'mp3',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await base.doc('yarngpt').set(yarngpt, { merge: true });
    await base.doc('google').set(google, { merge: true });
    await base.doc('openai').set(openai, { merge: true });

    // Ensure active provider selector doc exists
    await db.doc('tutor_ai/tts_model_config/items/active_provider').set({ provider: 'yarngpt', updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });

    return res.status(200).json({ ok: true, seeded: ['yarngpt','google','openai'], active_provider: 'yarngpt' });
  } catch (err) {
    console.error('[seedTutorTTSProviders] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});