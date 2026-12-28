const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const {
  getTutorAIPrompt,
  fillTemplateLoose,
  callLLMGeneric,
} = require('./utils/aiHandler');
const {
  generateTTSCacheKey,
  getCachedTTS,
} = require('./ttsCache');
const {
  normalizeLanguage,
  getLanguageDisplayName,
  normalizeTextForSpeech,
  verifyVoiceRequestAuth,
  resolveVoiceSecrets,
  loadUnifiedVoiceConfig,
  resolveSpitchVoice,
  resolve9jaLingoVoice,
  synthesizeChunkWithFailover,
} = require('./utils/voiceEngineUtils');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

exports.generateTTS = onRequest({
  timeoutSeconds: 60,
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

  try {
    const data = req.body || {};
    await verifyVoiceRequestAuth(req, data.uid);

    const { text, language = 'en', voiceName, speed = 1.0 } = data;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'text is required' });
    }

    const [{ config }, secretsInfo] = await Promise.all([
      loadUnifiedVoiceConfig(),
      resolveVoiceSecrets(),
    ]);
    const secrets = secretsInfo.keys;

    const normLang = normalizeLanguage(language);
    const targetLangName = getLanguageDisplayName(normLang);
    const primaryProvider = config.default_tts_provider === '9jalingo' ? '9jalingo' : 'spitch';
    const resolvedVoice = primaryProvider === 'spitch'
      ? resolveSpitchVoice(normLang, voiceName || 'female_01', config.spitch_voices)
      : resolve9jaLingoVoice(normLang, voiceName || 'female_01', config.jalingo_voices);

    const cleanedInput = normalizeTextForSpeech(text).slice(0, 1200);
    if (!cleanedInput) {
      return res.status(400).json({ error: 'No speakable text provided' });
    }

    // 1. Check deterministic provider-aware shared cache FIRST (<80ms, $0)
    const cacheKey = generateTTSCacheKey(cleanedInput, normLang, {
      provider: primaryProvider,
      voice: resolvedVoice,
      speed,
    });
    const cachedUrl = await getCachedTTS(cacheKey);
    if (cachedUrl) {
      return res.status(200).json({
        ok: true,
        voice_url: cachedUrl,
        provider: primaryProvider,
        voice: resolvedVoice,
        cached: true,
      });
    }

    // 2. Optional translation when Read-Aloud requests a non-English language from English text
    let spokenText = cleanedInput;
    const isNonEnglishTarget = normLang !== 'en';
    const alreadyHasNativeHints = normLang === 'yo'
      ? /[ẹọṣáàéèóò]/i.test(cleanedInput)
      : normLang === 'ig'
        ? /[ịọụṅ]/i.test(cleanedInput)
        : false;

    if (isNonEnglishTarget && !alreadyHasNativeHints && data.skipTranslate !== true) {
      try {
        let translatePrompt = `Translate the following short academic explanation naturally into spoken ${targetLangName}. Keep key exam technical terms in English. Preserve Yoruba/Igbo diacritics accurately. Output only the spoken translation:\n\n${cleanedInput}`;
        try {
          const promptDoc = await getTutorAIPrompt('tutor_speech_translate_v1');
          if (promptDoc?.content) {
            translatePrompt = fillTemplateLoose(promptDoc.content, { text: cleanedInput, targetLangName });
          }
        } catch (_) {}

        const useGemini = (config.default_llm_provider === 'gemini' && secrets.gemini) || (!secrets.openai && secrets.gemini);
        const translated = await callLLMGeneric({
          providerId: useGemini ? 'gemini' : 'openai',
          apiKey: useGemini ? secrets.gemini : secrets.openai,
          model: useGemini ? (config.gemini_llm_model || 'gemini-2.5-flash') : (config.openai_llm_model || 'gpt-4o-mini'),
          temperature: 0.3,
          maxTokens: 450,
        }, [{ role: 'user', content: translatePrompt }]);
        if (translated && translated.trim()) {
          spokenText = normalizeTextForSpeech(translated);
        }
      } catch (e) {
        console.warn('[generateTTS] Translation skipped:', e.message);
      }
    }

    // 3. Synthesize using Admin's default Nigerian TTS ('spitch' or '9jalingo') with automatic failover
    const synth = await synthesizeChunkWithFailover({
      text: spokenText,
      language: normLang,
      voice: voiceName || 'female_01',
      speed,
      config,
      secrets,
    });

    // Wait for shared cache storage upload so we return a clean CDN-backed voice_url
    let voiceUrl = synth.voiceUrl || null;
    if (!voiceUrl && synth._cachePromise) {
      const saved = await synth._cachePromise;
      voiceUrl = saved?.voiceUrl || null;
    }

    return res.status(200).json({
      ok: true,
      voice_url: voiceUrl,
      audioBase64: voiceUrl ? undefined : synth.audioBase64,
      mimeType: synth.mimeType || 'audio/mpeg',
      provider: synth.providerUsed,
      voice: synth.voiceUsed,
      cached: Boolean(synth.cached),
    });
  } catch (e) {
    const status = e.status || 500;
    console.error('[generateTTS] error:', e.message);
    return res.status(status).json({ error: e.message || 'Internal error' });
  }
});
