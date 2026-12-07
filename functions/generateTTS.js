const functions = require('firebase-functions');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const {
  getTutorTTSSettings,
  loadTutorProviderConfig,
  loadTutorTTSProviderConfig,
  getTutorAIPrompt,
  fillTemplateLoose,
  callLLMProvider,
  synthesizeTTSAndUpload,
  synthesizeYarnGPTTTSAndUpload,
  synthesizeOpenAITTSAndUpload,
  synthesize9jaLingoTTSAndUpload,
} = require('./utils/aiHandler');
const { generateTTSCacheKey, getCachedTTS, setCachedTTS } = require('./ttsCache');

// Declare secrets for providers
const GOOGLE_TTS_API_KEY = defineSecret('GOOGLE_TTS_API_KEY');
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const YARNGPT_API_KEY = defineSecret('YARNGPT_API_KEY');

exports.generateTTS = functions.https.onRequest({ secrets: [GOOGLE_TTS_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, YARNGPT_API_KEY] }, async (req, res) => {
  try {
    const data = req.body || {};
    const { uid, sessionId, text, language, voiceName } = data;
    if (!uid || !sessionId || !text) {
      return res.status(400).json({ error: 'uid, sessionId, text are required' });
    }

    // OPTIMIZATION 1: Check TTS cache first
    const langKey = (language || '').toLowerCase();
    const cacheKey = generateTTSCacheKey(text, language);
    const cachedUrl = await getCachedTTS(cacheKey);
    if (cachedUrl) {
      console.log('[TTS] Cache hit, returning in <100ms');
      return res.status(200).json({ ok: true, voice_url: cachedUrl, cached: true });
    }

    const settings = await getTutorTTSSettings();
    const ttsProviderCfg = await loadTutorTTSProviderConfig();
    const provider = (ttsProviderCfg?.provider || '').toLowerCase();

    // Resolve target language name and whether translation is required
    const targetMap = {
      'yo': 'Yoruba', 'yoruba': 'Yoruba', 'yor': 'Yoruba', 'yo-ng': 'Yoruba',
      'ig': 'Igbo', 'ibo': 'Igbo', 'igbo': 'Igbo', 'ig-ng': 'Igbo',
      'ha': 'Hausa', 'hau': 'Hausa', 'hausa': 'Hausa', 'ha-ng': 'Hausa',
      'pcm': 'Nigerian Pidgin', 'pcm-ng': 'Nigerian Pidgin', 'pidgin': 'Nigerian Pidgin',
      'en': 'English', 'en-us': 'English', 'english': 'English', '': 'English'
    };
    const targetLangName = targetMap[langKey] || 'English';
    const isPidgin = langKey.includes('pcm') || langKey.includes('pidgin');
    const needsTranslate = isPidgin || !targetLangName.toLowerCase().includes('english');

    // OPTIMIZATION 3: Translate using faster gpt-4o-mini model
    let translated = text;
    if (needsTranslate) {
      try {
        const promptDoc = await getTutorAIPrompt('tutor_speech_translate_v1');
        const template = typeof promptDoc?.content === 'string' ? promptDoc.content : '';
        const translatePrompt = fillTemplateLoose(template, { text, targetLangName });
        const modelCfg = await loadTutorProviderConfig();
        // Use faster mini model for translation
        const fastModelCfg = {
          ...modelCfg,
          model: 'gpt-4o-mini',
          maxTokens: 500, // Translation doesn't need many tokens
          temperature: 0.3 // Lower temperature for more consistent translation
        };
        translated = await callLLMProvider(fastModelCfg, translatePrompt);
      } catch (_) {
        translated = text; // fallback
      }
    }

    // If YarnGPT is configured as the TTS provider, synthesize via YarnGPT
    if (provider === 'yarngpt') {
      // Choose YarnGPT voice based on language (with settings override)
      const defaultVoiceMap = settings?.tts?.default_voice_map || { english: 'Idera', yoruba: 'Wura', igbo: 'Chinenye', hausa: 'Umar', pidgin: 'Idera' };
      const resolvedVoice = (function () {
        if (voiceName) return voiceName;
        const key = (targetLangName || 'English').toLowerCase();
        if (key.includes('yoruba')) return defaultVoiceMap.yoruba || 'Wura';
        if (key.includes('igbo')) return defaultVoiceMap.igbo || 'Chinenye';
        if (key.includes('hausa')) return defaultVoiceMap.hausa || 'Umar';
        if (key.includes('pidgin')) return defaultVoiceMap.pidgin || defaultVoiceMap.english || 'Idera';
        return defaultVoiceMap.english || 'Idera';
      })();
      const responseFormat = (settings?.response_format || ttsProviderCfg?.responseFormat || 'mp3').toLowerCase();
      const yarnKey = ttsProviderCfg?.apiKey || process.env.YARNGPT_API_KEY || '';
      if (!yarnKey) {
        return res.status(400).json({ error: 'YarnGPT API key missing' });
      }
      const voiceUrl = await synthesizeYarnGPTTTSAndUpload(translated, yarnKey, { voice: resolvedVoice, responseFormat }, { uid, sessionId });
      // Cache the result
      await setCachedTTS(cacheKey, voiceUrl, text, language);
      return res.status(200).json({ ok: true, voice_url: voiceUrl });
    }

    // OpenAI TTS
    if (provider === 'openai') {
      const openaiKey = ttsProviderCfg?.apiKey || process.env.OPENAI_API_KEY || '';
      if (!openaiKey) return res.status(400).json({ error: 'OpenAI API key missing' });
      const fmt = (settings?.response_format || ttsProviderCfg?.responseFormat || 'mp3').toLowerCase();
      const voice = voiceName || settings?.default_voice_name || 'alloy';
      const model = ttsProviderCfg?.model || 'gpt-4o-mini-tts';
      try {
        const voiceUrl = await synthesizeOpenAITTSAndUpload(translated, openaiKey, { voice, model, responseFormat: fmt }, { uid, sessionId });
        // Cache the result
        await setCachedTTS(cacheKey, voiceUrl, text, language);
        return res.status(200).json({ ok: true, voice_url: voiceUrl });
      } catch (e) {
        const msg = (e && e.message) ? e.message : 'Internal error';
        return res.status(500).json({ error: msg });
      }
    }

    // 9jaLingo Nigerian TTS
    if (provider === '9jalingo' || provider === 'jalingo') {
      const defaultVoiceMap = settings?.tts?.default_voice_map || { english: 'Blessing', yoruba: 'Funke', igbo: 'Chidinma', hausa: 'Amina', pidgin: 'Blessing' };
      const resolvedVoice = (function () {
        if (voiceName) return voiceName;
        const key = (targetLangName || 'English').toLowerCase();
        if (key.includes('yoruba')) return defaultVoiceMap.yoruba || 'Funke';
        if (key.includes('igbo')) return defaultVoiceMap.igbo || 'Chidinma';
        if (key.includes('hausa')) return defaultVoiceMap.hausa || 'Amina';
        if (key.includes('pidgin')) return defaultVoiceMap.pidgin || defaultVoiceMap.english || 'Blessing';
        return defaultVoiceMap.english || 'Blessing';
      })();
      const responseFormat = (settings?.response_format || ttsProviderCfg?.responseFormat || 'mp3').toLowerCase();
      const jalingoKey = ttsProviderCfg?.apiKey || process.env['9JALINGO_API_KEY'] || process.env.NINEJALINGO_API_KEY || process.env.JALINGO_API_KEY || '';
      const endpoint = ttsProviderCfg?.endpoint || process.env['9JALINGO_ENDPOINT'] || 'https://api.9jalingo.com/v1/tts';
      if (!jalingoKey) {
        return res.status(400).json({ error: '9jaLingo API key missing' });
      }
      try {
        const voiceUrl = await synthesize9jaLingoTTSAndUpload(
          translated,
          jalingoKey,
          { endpoint, language: langKey || 'en', voice: resolvedVoice, responseFormat },
          { uid, sessionId }
        );
        await setCachedTTS(cacheKey, voiceUrl, text, language);
        return res.status(200).json({ ok: true, voice_url: voiceUrl });
      } catch (e) {
        const msg = (e && e.message) ? e.message : 'Internal error';
        return res.status(500).json({ error: msg });
      }
    }

    // Default: Google TTS (legacy)
    const TTS_KEY = ttsProviderCfg?.apiKey || process.env.GOOGLE_TTS_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (!TTS_KEY) {
      return res.status(400).json({ error: 'Google TTS API key missing' });
    }
    // Map simple language choices to Google TTS language codes
    const langMap = {
      'en': 'en-US',
      'en-us': 'en-US',
      'en-US': 'en-US',
      'yo': 'yo-NG',
      'yo-ng': 'yo-NG',
      'ha': 'ha-NG',
      'ha-ng': 'ha-NG',
      'ig': 'ig-NG',
      'ig-ng': 'ig-NG',
      'pcm': 'en-NG',
      'pcm-ng': 'en-NG',
      'pidgin': 'en-NG',
    };
    const langCode = langMap[langKey] || language || settings?.default_voice_language || 'en-US';
    try {
      const voiceUrl = await synthesizeTTSAndUpload(translated, langCode, TTS_KEY, {
        uid,
        sessionId,
        voiceName: voiceName || settings?.default_voice_name,
      });
      // Cache the result
      await setCachedTTS(cacheKey, voiceUrl, text, language);
      return res.status(200).json({ ok: true, voice_url: voiceUrl });
    } catch (e) {
      // Fallback to English if requested language isn't supported
      if (langCode !== 'en-US') {
        const voiceUrl = await synthesizeTTSAndUpload(translated, 'en-US', TTS_KEY, {
          uid,
          sessionId,
          voiceName: voiceName || settings?.default_voice_name,
        });
        return res.status(200).json({ ok: true, voice_url: voiceUrl });
      }
      // Bubble up detailed error for easier debugging
      const msg = (e && e.message) ? e.message : 'Internal error';
      return res.status(500).json({ error: msg });
    }
  } catch (e) {
    console.error('generateTTS error:', e);
    return res.status(500).json({ error: e.message || 'Internal error' });
  }
});