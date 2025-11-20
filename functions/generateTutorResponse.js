const functions = require('firebase-functions');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const {
  getTutorSettings,
  loadTutorProviderConfig,
  getTutorAIPrompt,
  fillTemplateLoose,
  callLLMProvider,
  synthesizeTTSAndUpload,
} = require('./utils/aiHandler');

// Declare secrets used by this function
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GOOGLE_TTS_API_KEY = defineSecret('GOOGLE_TTS_API_KEY');

exports.generateTutorResponse = functions
  .runWith({ secrets: [GEMINI_API_KEY, OPENAI_API_KEY, GOOGLE_TTS_API_KEY] })
  .https.onRequest(async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, text, subject, level, topic, stage, selected_area } = data;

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
    // Log the resolved provider/model for observability
    try {
      await admin
        .firestore()
        .collection('ai_logs')
        .add({
          function: 'generateTutorResponse',
          step: 'LLM_call_init',
          provider: modelCfg?.provider || 'unknown',
          model: modelCfg?.model || 'unknown',
          timestamp: new Date().toISOString(),
        });
      await admin
        .firestore()
        .collection('ai_logs')
        .add({
          function: 'generateTutorResponse',
          step: 'provider_config',
          provider: modelCfg?.provider || 'unknown',
          model: modelCfg?.model || 'unknown',
          has_key: !!modelCfg?.apiKey,
          timestamp: new Date().toISOString(),
        });
    } catch (_) {}

    // Build prompt by selecting a template per stage
    const subj = subject || session.subject || '';
    const lvl = level || session.level || '';
    const tpc = topic || session.topic || '';

    let promptId = 'tutor_response_prompt';
    let variables = { subject: subj, level: lvl };
    const currentStage = (stage || '').toString();
    if (currentStage === 'init') {
      promptId = 'tutor_area_list_prompt';
      variables = { subject: subj, level: lvl, topic: tpc };
    } else if (currentStage === 'area_content') {
      promptId = 'tutor_area_teach_prompt';
      const area = (selected_area || text || '').toString().trim();
      variables = { subject: subj, level: lvl, topic: tpc, area };
    } else if (currentStage === 'el10') {
      promptId = 'tutor_el10_prompt';
      variables = { subject: subj, level: lvl, topic: tpc, answer: (text || '').toString().trim() };
    } else {
      promptId = 'tutor_response_prompt';
      variables = { subject: subj, level: lvl, question: (text || '').toString().trim(), topic: tpc };
    }

    const promptDoc = await getTutorAIPrompt(promptId);
    const template = typeof promptDoc?.content === 'string' ? promptDoc.content : '';
    const finalPrompt = fillTemplateLoose(template, variables);

    let llmText;
    let hadError = false;
    try {
      llmText = await callLLMProvider(modelCfg, finalPrompt);
      try {
        await admin
          .firestore()
          .collection('ai_logs')
          .add({
            function: 'generateTutorResponse',
            step: 'LLM_call_success',
            provider: modelCfg?.provider || 'unknown',
            model: modelCfg?.model || 'unknown',
            timestamp: new Date().toISOString(),
          });
      } catch (_) {}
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
          try {
            await admin
              .firestore()
              .collection('ai_logs')
              .add({
                function: 'generateTutorResponse',
                step: 'LLM_fallback_success',
                provider: altModelCfg?.provider || pid,
                model: altModelCfg?.model || 'unknown',
                error: e.message,
                timestamp: new Date().toISOString(),
              });
          } catch (_) {}
          break;
        } catch (_) {
          // continue
        }
      }
      if (!success) {
        await db.collection('ai_logs').add({ function: 'generateTutorResponse', step: 'LLM', error: e.message, timestamp: new Date().toISOString() });
        llmText = 'I’m having trouble generating a response right now. Please try again in a moment.';
        hadError = true;
      }
    }

    // Post-process: for init stage, cap numbered list to 8 and keep short titles
    if (currentStage === 'init' && typeof llmText === 'string' && llmText.trim().length > 0) {
      try {
        const lines = llmText.split(/\r?\n/);
        const items = [];
        for (const ln of lines) {
          const m = ln.match(/^\s*(\d+)\s*[\.)-]\s*(.+)$/);
          if (m) {
            let title = (m[2] || '').trim();
            // Trim anything after colon or dash to keep titles short
            title = title.split(':')[0].split(' - ')[0].trim();
            items.push(title);
          }
        }
        if (items.length > 0) {
          const capped = items.slice(0, 8).map((t, i) => `${i + 1}. ${t}`);
          const instruction = 'Reply with the number or name of an area to start, or type a different area not listed.';
          llmText = [...capped, '', instruction].join('\n');
        }
      } catch (_) {
        // ignore post-process errors
      }
    }

    // Optional TTS
    let voiceUrl = null;
    if (tutorSettings?.enable_tts || tutorSettings?.tts?.enabled) {
      const TTS_KEY = process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_API_KEY || '';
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
      stage: currentStage || 'qa',
      error: hadError,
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