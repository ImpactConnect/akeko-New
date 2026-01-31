const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getTutorSettings, getTutorAIPrompt, loadTutorProviderConfig, callLLMProvider, speechToTextFromUrl } = require('./utils/aiHandler');

exports.processAudioForSTT = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, audio_url, language } = data;
    if (!uid || !sessionId || !audio_url) {
      return res.status(400).json({ error: 'uid, sessionId, audio_url are required' });
    }

    const db = admin.firestore();
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) return res.status(404).json({ error: 'Session not found' });
    const session = sessionSnap.data() || {};
    const messagesCol = sessionRef.collection('messages');

    const settings = await getTutorSettings();
    if (!(settings?.enable_stt || settings?.stt?.enabled)) return res.status(200).json({ ok: true, transcript: '' });

    // Speech-to-Text via Google API
    const modelCfg = await loadTutorProviderConfig();
    const SPEECH_KEY = process.env.GOOGLE_SPEECH_API_KEY || process.env.GOOGLE_API_KEY || '';
    const rawTranscript = await speechToTextFromUrl(
      audio_url,
      SPEECH_KEY,
      language || session.language || 'en-US'
    );

    // Optional cleanup via LLM using app_config STT cleaner prompt
    let cleanedTranscript = rawTranscript;
    try {
      const sttPrompt = await getTutorAIPrompt('stt_cleaner_prompt');
      if (sttPrompt?.content) {
        const combined = `${sttPrompt.content}\n\n${rawTranscript}`;
        cleanedTranscript = await callLLMProvider(modelCfg, combined);
      }
    } catch (e) {
      await db.collection('ai_logs').add({ function: 'processAudioForSTT', step: 'LLM-clean', error: e.message, timestamp: new Date().toISOString() });
    }

    // Update the ORIGINAL user message with the transcript
    if (data.messageId) {
      await messagesCol.doc(data.messageId).update({
        transcript: cleanedTranscript,
        content: cleanedTranscript, // Also update content so AI sees it naturally
        last_updated: admin.firestore.FieldValue.serverTimestamp()
      });
    } else {
      // Fallback: Append system message if no messageId provided
      const sysMsg = {
        role: 'system',
        type: 'audio',
        content: cleanedTranscript,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      await messagesCol.add(sysMsg);
    }

    await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });

    return res.status(200).json({ ok: true, transcript: cleanedTranscript });
  } catch (e) {
    console.error('processAudioForSTT error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});