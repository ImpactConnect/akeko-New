const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
  getTutorSettings,
  loadTutorProviderConfig,
  getTutorAIPrompt,
  callLLMProvider,
  synthesizeTTSAndUpload,
} = require('./utils/aiHandler');

exports.generateTutorResponse = functions.https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, text, subject, level } = data;

    if (!uid || !sessionId) {
      return res.status(400).json({ error: 'uid and sessionId are required' });
    }

    const db = admin.firestore();
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const session = sessionSnap.data() || {};
    const language = session.language || 'en-US';
    const messagesCol = sessionRef.collection('messages');

    // Tutor settings and provider selection
    const tutorSettings = await getTutorSettings();
    const modelCfg = await loadTutorProviderConfig();

    // Build prompt using tutor prompt templates
    // Build prompt from app_config prompts per spec
    const tutorPromptDoc = await getTutorAIPrompt('tutor_response_prompt');
    const systemPrompt = typeof tutorPromptDoc?.content === 'string' ? tutorPromptDoc.content : '';
    const finalPrompt = `${systemPrompt}\n\nSubject: ${subject || session.subject || ''}\nLevel: ${level || session.level || ''}\n\nStudent Question:\n${(text || '').toString().trim()}`;

    let llmText;
    try {
      llmText = await callLLMProvider(modelCfg, finalPrompt);
    } catch (e) {
      // Fallback: try next provider if defined from tutor_ai settings
      const fallbacks = tutorSettings?.fallbackProviderOrder || [];
      const current = modelCfg.provider || 'openai';
      const nextProviders = fallbacks.filter((p) => p !== current);
      let success = false;
      for (const pid of nextProviders) {
        try {
          const altModelCfg = await loadTutorProviderConfig(pid);
          llmText = await callLLMProvider(altModelCfg, finalPrompt);
          success = true;
          break;
        } catch (_) {
          // continue
        }
      }
      if (!success) {
        await db.collection('ai_logs').add({ function: 'generateTutorResponse', step: 'LLM', error: e.message, timestamp: new Date().toISOString() });
        llmText = 'I’m having trouble generating a response right now. Please try again in a moment.';
      }
    }

    // Optional TTS
    let voiceUrl = null;
    if (tutorSettings?.enable_tts || tutorSettings?.tts?.enabled) {
      const TTS_KEY = process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_TTS_API_KEY; // keep env only
      try {
        const voiceName = tutorSettings?.default_voice_name || undefined;
        const langCode = language || tutorSettings?.default_voice_language || 'en-US';
        voiceUrl = await synthesizeTTSAndUpload(llmText, langCode, TTS_KEY, { uid, sessionId, voiceName });
      } catch (e) {
        await db.collection('ai_logs').add({ function: 'generateTutorResponse', step: 'TTS', error: e.message, timestamp: new Date().toISOString() });
      }
    }

    // Save assistant message into messages subcollection
    const replyDoc = {
      role: 'assistant',
      type: 'text',
      content: llmText,
      voiceUrl: voiceUrl || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await messagesCol.add(replyDoc);
    await sessionRef.update({ last_updated: admin.firestore.FieldValue.serverTimestamp() });

    return res.status(200).json({ ok: true, reply: llmText, voice_url: voiceUrl });
  } catch (err) {
    console.error('generateTutorResponse error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});