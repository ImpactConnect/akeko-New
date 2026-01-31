const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Seeds a dedicated prompt used to translate tutor replies into a target language for TTS
// Path: tutor_ai/ai_prompts/items/tutor_speech_translate_v1
exports.seedTutorSpeechPrompt = functions.https.onRequest(async (req, res) => {
  try {
    const db = admin.firestore();
    const promptId = 'tutor_speech_translate_v1';
    const template = `You are Akeko+, a helpful language-aware tutor.
Translate the following assistant reply into {{targetLangName}}.
Keep technical accuracy, numbers, formulas, and names. Use natural, conversational tone suitable for audio.
Do not add explanations or editorial notes. Return ONLY the translated text.

Original:
{{text}}`;

    await db.doc(`tutor_ai/ai_prompts/items/${promptId}`).set({
      id: promptId,
      content: template,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    return res.status(200).json({ ok: true, id: promptId });
  } catch (err) {
    console.error('[seedTutorSpeechPrompt] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});