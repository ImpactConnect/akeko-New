const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { checkAndDeductCredits, refundCredits } = require('./utils/creditHandler');
const {
  normalizeLanguage,
  getLanguageDisplayName,
  getDefaultGreeting,
  verifyVoiceRequestAuth,
  resolveVoiceSecrets,
  loadUnifiedVoiceConfig,
  buildVoiceSystemPrompt,
} = require('./utils/voiceEngineUtils');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

exports.createVoiceSession = onRequest({
  timeoutSeconds: 30,
  memory: '256MiB',
  cors: true,
  secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Firebase-AppCheck');
    return res.status(204).send('');
  }

  let uid = null;
  let chargedCredits = 0;

  try {
    const data = req.body || {};
    const authInfo = await verifyVoiceRequestAuth(req, data.uid);
    uid = authInfo.uid;

    const { sessionId, language, voice, subject, topic, level, chatSummary } = data;
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId is required' });
    }

    const db = admin.firestore();

    // 1. Validate feature flag & provider readiness BEFORE deducting any credits
    const [{ config, promptTemplate }, secretsInfo] = await Promise.all([
      loadUnifiedVoiceConfig(),
      resolveVoiceSecrets(),
    ]);

    if (!config.voice_mode_enabled) {
      return res.status(403).json({
        error: 'Voice Tutor is currently paused by an administrator.',
        code: 'voice_disabled',
      });
    }

    const hasAnyBrainKey = Boolean(secretsInfo.keys.gemini || secretsInfo.keys.openai);
    if (!hasAnyBrainKey) {
      return res.status(503).json({
        error: 'Voice Tutor AI engines are not yet configured. Please contact an administrator.',
        code: 'no_api_key',
      });
    }

    // 2. Verify tutor session belongs to user
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) {
      return res.status(404).json({ error: 'Tutor session not found' });
    }

    // 3. Resolve language & voice persona (request -> user profile -> default)
    let userPrefLang = null;
    let userPrefVoice = null;
    try {
      const userDoc = await db.doc(`users/${uid}`).get();
      if (userDoc.exists) {
        userPrefLang = userDoc.data()?.preferred_voice_language_code || userDoc.data()?.preferred_voice_language;
        userPrefVoice = userDoc.data()?.preferred_voice;
      }
    } catch (_) {}

    const sessionLang = normalizeLanguage(language || userPrefLang || 'en');
    const sessionVoice = String(voice || userPrefVoice || 'female_01').trim();
    const langName = getLanguageDisplayName(sessionLang);

    const subjectName = String(subject || sessionSnap.data()?.subject || 'General Studies').trim();
    const topicName = String(topic || sessionSnap.data()?.topic || 'General Topic').trim();
    const levelName = String(level || sessionSnap.data()?.level || 'SS2').trim();

    // 4. Deduct session entry credits only AFTER all preconditions pass
    const entryCost = Number(config.session_start_credits || 0);
    if (entryCost > 0) {
      try {
        await checkAndDeductCredits(uid, entryCost);
        chargedCredits = entryCost;
      } catch (creditErr) {
        if (creditErr.code === 'resource-exhausted') {
          return res.status(402).json({ error: creditErr.message, code: 'resource-exhausted' });
        }
        throw creditErr;
      }
    }

    // 5. Build prompt & normalized native welcome greeting (supports en, yo, ig, ha, pidgin)
    const systemPrompt = buildVoiceSystemPrompt(promptTemplate, {
      subject: subjectName,
      level: levelName,
      topic: topicName,
      language: sessionLang,
      chatSummary: chatSummary || '',
    });

    const firstMessage = getDefaultGreeting(sessionLang, {
      subject: subjectName,
      level: levelName,
      topic: topicName,
    });

    // 6. Initialize voice session metering metadata
    await sessionRef.collection('voice_meta').doc('active').set({
      turnsUsed: 0,
      includedTurns: config.included_turns,
      perTurnCredits: config.per_turn_credits,
      language: sessionLang,
      voice: sessionVoice,
      defaultSttProvider: config.default_stt_provider,
      defaultLlmProvider: config.default_llm_provider,
      defaultTtsProvider: config.default_tts_provider,
      startedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    const providerLabel = config.default_tts_provider === '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch';

    console.log(
      `[createVoiceSession] uid=${uid} lang=${langName} stt=${config.default_stt_provider} llm=${config.default_llm_provider} tts=${config.default_tts_provider} entryCredits=${chargedCredits}`
    );

    return res.status(200).json({
      provider: providerLabel,
      default_stt_provider: config.default_stt_provider,
      default_llm_provider: config.default_llm_provider,
      default_tts_provider: config.default_tts_provider,
      system_prompt: systemPrompt,
      first_message: firstMessage,
      language: sessionLang,
      voice: sessionVoice,
      included_turns: config.included_turns,
      per_turn_credits: config.per_turn_credits,
      credits_charged: chargedCredits,
    });
  } catch (e) {
    // Auto-refund if credits were charged before an unexpected internal failure
    if (uid && chargedCredits > 0) {
      await refundCredits(uid, chargedCredits, 'Voice session initialization error').catch(() => {});
    }
    const status = e.status || 500;
    console.error('[createVoiceSession] error:', e.message);
    return res.status(status).json({ error: e.message || 'Internal server error' });
  }
});
