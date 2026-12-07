const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const fetch = require('node-fetch');
const { OpenAI } = require('openai');

/**
 * voiceTutorQuery — Handles voice turns for the AI tutor with real-time SSE streaming
 * and dynamic conversational language adaptation.
 * 
 * Supports:
 * - Streaming mode (Phase 2 low-latency): SSE token streaming + sentence-boundary TTS chunk delivery (<1.2s latency).
 * - Non-streaming legacy mode: single JSON payload response.
 * - Conversational adaptation (Phase 3): detects verbal requests to change language mid-call
 *   (e.g., "Explain that again in Yoruba" -> switches target language & voice to Yoruba).
 * - User Profile Language Preference: saves and defaults to users/{uid}.preferred_voice_language.
 * 
 * Switchable provider modes:
 * 1. 'openai_native'   : OpenAI Whisper STT -> GPT-4o-mini -> OpenAI TTS (with sentence chunking).
 * 2. 'hybrid_elevenlabs': OpenAI Whisper STT -> GPT-4o-mini -> ElevenLabs TTS (with YarnGPT fallback for local African languages).
 * 3. 'hybrid_yarngpt'   : OpenAI Whisper STT -> GPT-4o-mini -> YarnGPT TTS (African native voices: Yoruba, Igbo, Hausa, Pidgin).
 * 4. 'hybrid_9jalingo'  : OpenAI Whisper STT -> GPT-4o-mini -> 9jaLingo TTS (Nigerian authentic voices: Yoruba, Hausa, Igbo, Pidgin, Naija English).
 * 
 * POST /voiceTutorQuery
 */

const LANG_NAMES = {
  en: 'English',
  yo: 'Yoruba',
  yoruba: 'Yoruba',
  ig: 'Igbo',
  igbo: 'Igbo',
  ha: 'Hausa',
  hausa: 'Hausa',
  pidgin: 'Nigerian Pidgin',
  pcm: 'Nigerian Pidgin',
};

function normalizeLanguage(lang) {
  if (!lang || typeof lang !== 'string') return 'en';
  const clean = lang.toLowerCase().trim().replace(/_/g, '-');
  if (clean === 'yo' || clean.startsWith('yo-') || clean === 'yoruba') return 'yo';
  if (clean === 'ha' || clean.startsWith('ha-') || clean === 'hausa') return 'ha';
  if (clean === 'ig' || clean.startsWith('ig-') || clean === 'igbo') return 'ig';
  if (clean === 'pcm' || clean.startsWith('pcm-') || clean === 'pidgin' || clean.includes('pidgin')) return 'pidgin';
  if (clean === 'en' || clean.startsWith('en-') || clean === 'english') return 'en';
  return 'en';
}

function toBCP47(lang) {
  const norm = normalizeLanguage(lang);
  const map = {
    yo: 'yo-NG',
    ha: 'ha-NG',
    ig: 'ig-NG',
    pidgin: 'pcm-NG',
    en: 'en-NG',
  };
  return map[norm] || 'en-NG';
}

exports.voiceTutorQuery = onRequest({
  timeoutSeconds: 60,
  memory: '512MB',
  cors: true,
}, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type,X-Firebase-AppCheck,Accept');
    return res.status(204).send('');
  }

  const data = req.body || {};
  const {
    uid, sessionId, audioBase64, mimeType = 'audio/wav',
    subject = 'General Studies', topic = 'General Topic', level = 'SS2',
    language, voice, chatSummary = '', chatHistory = [],
    welcomeText = '', firstMessage = '', stream = false,
    textToSynthesize = ''
  } = data;

  const isStreaming = stream === true || req.headers?.accept === 'text/event-stream';

  if (!uid || !sessionId) {
    if (isStreaming) {
      res.writeHead(400, { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' });
      res.write(`data: ${JSON.stringify({ type: 'error', error: 'uid and sessionId are required' })}\n\n`);
      return res.end();
    }
    return res.status(400).json({ error: 'uid and sessionId are required' });
  }

  try {
    // 1. Fetch active provider configuration from Firestore (tutor_ai/voice_settings)
    const settingsDoc = await admin.firestore().doc('tutor_ai/voice_settings').get();
    const voiceSettings = settingsDoc.exists ? settingsDoc.data() : {};
    
    const providerMode = voiceSettings.active_provider || voiceSettings.provider || 'hybrid_yarngpt';

    // Fetch API keys (checks voice_settings, tts_providers doc, and env vars)
    const oaiKey = (voiceSettings?.openai?.api_key || process.env.OPENAI_API_KEY || '').trim();
    const elevenKey = (voiceSettings?.elevenlabs?.api_key || process.env.ELEVENLABS_API_KEY || '').trim();
    let yarnKey = (
      voiceSettings?.yarngpt?.api_key ||
      process.env.YARNGPT_API_KEY ||
      process.env.YARN_API_KEY ||
      process.env.YARN_GPT_API_KEY ||
      ''
    ).trim();

    if (!yarnKey || yarnKey === 'ENV_VAR_REFERENCE') {
      try {
        const yarnDoc = await admin.firestore().doc('tutor_ai/tts_providers/items/yarngpt').get();
        if (yarnDoc.exists) {
          const k = (yarnDoc.data()?.api_key || '').trim();
          if (k && k !== 'ENV_VAR_REFERENCE') yarnKey = k;
        }
      } catch (_) {}
    }

    // Fetch 9jaLingo credentials & endpoint
    let jalingoKey = (
      voiceSettings?.jalingo?.api_key ||
      process.env['9JALINGO_API_KEY'] ||
      process.env.NINEJALINGO_API_KEY ||
      process.env.JALINGO_API_KEY ||
      ''
    ).trim();

    if (!jalingoKey || jalingoKey === 'ENV_VAR_REFERENCE') {
      try {
        const jDoc = await admin.firestore().doc('tutor_ai/tts_providers/items/9jalingo').get();
        if (jDoc.exists) {
          const k = (jDoc.data()?.api_key || '').trim();
          if (k && k !== 'ENV_VAR_REFERENCE') jalingoKey = k;
        } else {
          const altDoc = await admin.firestore().doc('tutor_ai/tts_providers/items/jalingo').get();
          if (altDoc.exists) {
            const k = (altDoc.data()?.api_key || '').trim();
            if (k && k !== 'ENV_VAR_REFERENCE') jalingoKey = k;
          }
        }
      } catch (_) {}
    }

    const jalingoEndpoint = (
      voiceSettings?.jalingo?.endpoint ||
      process.env['9JALINGO_ENDPOINT'] ||
      process.env.NINEJALINGO_ENDPOINT ||
      process.env.JALINGO_ENDPOINT ||
      'https://api.9jalingo.com/v1/tts'
    ).trim();

    // Fetch N-ATLAS credentials & endpoints
    let natlasKey = (
      voiceSettings?.natlas?.api_key ||
      process.env.NATLAS_API_KEY ||
      process.env.N_ATLAS_API_KEY ||
      ''
    ).trim();

    if (!natlasKey || natlasKey === 'ENV_VAR_REFERENCE') {
      try {
        const nDoc = await admin.firestore().doc('tutor_ai/ai_providers/items/natlas').get();
        if (nDoc.exists) {
          const k = (nDoc.data()?.api_key || nDoc.data()?.apiKey || '').trim();
          if (k && k !== 'ENV_VAR_REFERENCE') natlasKey = k;
        }
      } catch (_) {}
    }

    const natlasBaseUrl = (
      voiceSettings?.natlas?.base_url ||
      process.env.NATLAS_BASE_URL ||
      'https://api.natlas.ai/v1'
    ).trim();

    const natlasAsrEndpoint = (
      voiceSettings?.natlas?.asr_endpoint ||
      process.env.NATLAS_ASR_ENDPOINT ||
      `${natlasBaseUrl}/audio/transcriptions`
    ).trim();

    const natlasModel = (
      voiceSettings?.natlas?.model ||
      'n-atlas-8b-instruct'
    ).trim();

    // Resolve granular engine selectors with backwards-compatible defaults
    const sttEngine = (voiceSettings.stt_engine || (providerMode === 'hybrid_natlas_9jalingo' ? 'natlas' : 'whisper')).toLowerCase();
    const llmEngine = (voiceSettings.llm_engine || (providerMode === 'hybrid_natlas_9jalingo' ? 'natlas' : 'openai')).toLowerCase();
    const ttsEngine = (voiceSettings.tts_engine || (providerMode === 'hybrid_natlas_9jalingo' ? '9jalingo' : (providerMode === 'hybrid_9jalingo' ? '9jalingo' : (providerMode === 'hybrid_yarngpt' ? 'yarngpt' : 'openai')))).toLowerCase();

    // 2. Resolve active language & voice persona (request param -> user profile preference -> default)
    let userPrefLang = null;
    let userPrefVoice = null;
    try {
      const userDoc = await admin.firestore().doc(`users/${uid}`).get();
      if (userDoc.exists) {
        userPrefLang = userDoc.data()?.preferred_voice_language || userDoc.data()?.preferred_voice_language_code;
        userPrefVoice = userDoc.data()?.preferred_voice;
      }
    } catch (_) {}

    let activeLanguage = normalizeLanguage(language || userPrefLang || 'en');
    let activeVoice = (voice || userPrefVoice || 'female_01').trim();
    let currentLangName = LANG_NAMES[activeLanguage] || 'English';

    // Fallback welcome greetings per language if welcomeText is missing
    const DEFAULT_GREETINGS = {
      en: `Hello! I am Akeko Tutor, your AI tutor for ${subject} at ${level} level. We are continuing your session on ${topic}. Hold the mic button whenever you are ready to speak.`,
      yo: `Ẹ káabọ̀! Èmi ni Akeko Tutor, olùkọ̀ AI rẹ fún ${subject} ní ìpele ${level}. A ń tẹ̀síwájú ìdánilẹ́kọ̀ọ́ rẹ lórí ${topic}. Nígbà tí o bá ti ṣetán, tẹ bọ́ọ̀tù makírófóòn mú kí o béèrè.`,
      yoruba: `Ẹ káabọ̀! Èmi ni Akeko Tutor, olùkọ̀ AI rẹ fún ${subject} ní ìpele ${level}. A ń tẹ̀síwájú ìdánilẹ́kọ̀ọ́ rẹ lórí ${topic}. Nígbà tí o bá ti ṣetán, tẹ bọ́ọ̀tù makírófóòn mú kí o béèrè.`,
      ig: `Ndewo! Abụ m Akeko Tutor, onye nkuzi AI gị maka ${subject} na ọkwa ${level}. Anyị na-aga n'ihu nkuzi gị na ${topic}. Mgbe ị dị njikere, jide bọtụn maịkrofọn ma ajụ.`,
      igbo: `Ndewo! Abụ m Akeko Tutor, onye nkuzi AI gị maka ${subject} na ọkwa ${level}. Anyị na-aga n'ihu nkuzi gị na ${topic}. Mgbe ị dị njikere, jide bọtụn maịkrofọn ma ajụ.`,
      ha: `Sannu! Ni Akeko Tutor ne, malamin AI ɗin ku don ${subject} a matakin ${level}. Muna ci gaba da darasin ku na ${topic}. Sa'ad da kuka shirya, riƙe maɓallin makirofon ku tambaye.`,
      hausa: `Sannu! Ni Akeko Tutor ne, malamin AI ɗin ku don ${subject} a matakin ${level}. Muna ci gaba da darasin ku na ${topic}. Sa'ad da kuka shirya, riƙe maɓallin makirofon ku tambaye.`,
      pidgin: `How far! Na Akeko Tutor, your personal AI teacher for ${subject} for ${level}. We dey continue your lesson on ${topic}. Press down the mic button whenever you wan talk.`,
    };

    const initialGreeting = welcomeText || firstMessage || DEFAULT_GREETINGS[activeLanguage] || DEFAULT_GREETINGS['en'];

    // =========================================================================
    // BRANCH A: LOW-LATENCY SSE STREAMING (<1.2s to first audio chunk)
    // =========================================================================
    if (isStreaming) {
      if (!oaiKey) {
        res.writeHead(503, { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' });
        res.write(`data: ${JSON.stringify({ type: 'error', error: 'OpenAI API key not configured.' })}\n\n`);
        return res.end();
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        'Access-Control-Allow-Origin': '*',
      });

      const sendEvent = (eventData) => {
        res.write(`data: ${JSON.stringify(eventData)}\n\n`);
        if (typeof res.flush === 'function') res.flush();
      };

      let userTranscript = '';
      let activeSttProvider = 'whisper';

      // 1. Transcribe incoming user audio (N-ATLAS ASR or Whisper STT with auto-failover)
      if (audioBase64) {
        console.log(`[voiceTutorQuery:stream] Transcribing user audio (engine: ${sttEngine}, lang: ${activeLanguage})...`);
        let transcribed = false;

        if (sttEngine === 'natlas' && natlasKey && natlasKey !== 'ENV_VAR_REFERENCE') {
          try {
            console.log(`[voiceTutorQuery:stream] Attempting N-ATLAS ASR transcription...`);
            userTranscript = await _transcribeNATLAS(audioBase64, mimeType, natlasKey, natlasAsrEndpoint, activeLanguage);
            activeSttProvider = 'natlas';
            transcribed = true;
            console.log(`[voiceTutorQuery:stream] N-ATLAS ASR transcript: "${userTranscript}"`);
          } catch (natlasSttErr) {
            console.warn('[voiceTutorQuery:stream] N-ATLAS ASR error, failing over to Whisper:', natlasSttErr.message);
            admin.firestore().collection('ai_logs').add({
              function: 'voiceTutorQuery',
              step: 'stt_failover_stream',
              from: 'natlas',
              to: 'whisper',
              reason: natlasSttErr.message,
              timestamp: new Date().toISOString(),
            }).catch(() => {});
          }
        }

        if (!transcribed) {
          try {
            userTranscript = await _transcribeWhisper(audioBase64, mimeType, oaiKey, activeLanguage);
            activeSttProvider = 'whisper';
            console.log(`[voiceTutorQuery:stream] Whisper transcript: "${userTranscript}"`);
          } catch (sttErr) {
            console.warn('[voiceTutorQuery:stream] Whisper STT error:', sttErr.message);
            userTranscript = '[Audio processed]';
          }
        }

        sendEvent({ type: 'transcript', userTranscript, sttEngine: activeSttProvider });

        // 2. Conversational Language Adaptation (detect spoken intent to switch language)
        const switchIntent = _detectLanguageSwitchIntent(userTranscript);
        if (switchIntent && switchIntent !== activeLanguage) {
          console.log(`[voiceTutorQuery:stream] Verbal language switch detected: "${userTranscript}" -> ${switchIntent}`);
          activeLanguage = switchIntent;
          currentLangName = LANG_NAMES[activeLanguage] || activeLanguage;

          sendEvent({
            type: 'language_switched',
            newLanguage: activeLanguage,
            bcp47: toBCP47(activeLanguage),
            langName: currentLangName,
          });

          // Asynchronously persist preferred voice language to user profile
          admin.firestore().doc(`users/${uid}`).set({
            preferred_voice_language: toBCP47(activeLanguage),
            preferred_voice_language_code: activeLanguage,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true }).catch(err => {
            console.warn('[voiceTutorQuery] Profile language update warning:', err.message);
          });
        }
      }

      // 3. If Welcome Greeting (no audio), synthesize initial greeting chunks directly
      if (!audioBase64) {
        console.log(`[voiceTutorQuery:stream] Synthesizing welcome greeting for ${currentLangName}...`);
        const sentences = _splitTextIntoSentences(initialGreeting);
        let idx = 0;
        for (const sentence of sentences) {
          try {
            const b64 = await _synthesizeTTSChunk({
              text: sentence,
              providerMode,
              language: activeLanguage,
              voice: activeVoice,
              voiceSettings,
              oaiKey,
              elevenKey,
              yarnKey,
              jalingoKey,
              jalingoEndpoint,
            });
            sendEvent({
              type: 'audio_chunk',
              index: idx++,
              sentenceText: sentence,
              audioBase64: b64,
              mimeType: 'audio/mpeg',
            });
          } catch (e) {
            console.warn('[voiceTutorQuery:stream] Welcome greeting chunk error:', e.message);
            sendEvent({
              type: 'text_chunk',
              index: idx++,
              sentenceText: sentence,
            });
          }
        }

        sendEvent({
          type: 'done',
          assistantText: initialGreeting,
          totalChunks: idx,
          provider: providerMode,
        });

        res.end();
        return;
      }

      // 4. Build system prompt & chat messages for LLM
      const dynamicSystemPrompt = _buildVoiceSystemPrompt({
        subject,
        topic,
        level,
        langName: currentLangName,
        chatSummary,
      });

      const messages = [{ role: 'system', content: dynamicSystemPrompt }];
      const MAX_HISTORY_TURNS = 10;
      if (Array.isArray(chatHistory)) {
        for (const msg of chatHistory.slice(-MAX_HISTORY_TURNS)) {
          if (msg.role && msg.text) {
            messages.push({ role: msg.role, content: msg.text });
          }
        }
      }
      messages.push({ role: 'user', content: userTranscript || 'Hello' });

      // 5. Stream LLM tokens with sentence-boundary detection (N-ATLAS or OpenAI with failover)
      let streamObj = null;
      let activeLlmProvider = 'openai';

      if (llmEngine === 'natlas' && natlasKey && natlasKey !== 'ENV_VAR_REFERENCE') {
        try {
          console.log(`[voiceTutorQuery:stream] Attempting N-ATLAS LLM stream (${natlasModel})...`);
          const natlasClient = new OpenAI({
            apiKey: natlasKey,
            baseURL: natlasBaseUrl,
            defaultHeaders: {
              'X-Application': 'Akeko AI Tutor',
            },
            timeout: 8000,
          });

          streamObj = await natlasClient.chat.completions.create({
            model: natlasModel,
            messages: messages,
            temperature: 0.65,
            max_tokens: 600,
            stream: true,
          });
          activeLlmProvider = 'natlas';
        } catch (natlasLlmErr) {
          console.warn('[voiceTutorQuery:stream] N-ATLAS stream failed, auto-failing over to OpenAI:', natlasLlmErr.message);
          admin.firestore().collection('ai_logs').add({
            function: 'voiceTutorQuery',
            step: 'llm_stream_failover',
            from: 'natlas',
            to: 'openai',
            reason: natlasLlmErr.message,
            timestamp: new Date().toISOString(),
          }).catch(() => {});
        }
      }

      if (!streamObj) {
        const openai = new OpenAI({ apiKey: oaiKey });
        console.log(`[voiceTutorQuery:stream] Starting OpenAI LLM stream for ${currentLangName}...`);
        streamObj = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: messages,
          temperature: 0.7,
          max_tokens: 600,
          stream: true,
        });
        activeLlmProvider = 'openai';
      }

      let chunkIndex = 0;
      let audioChunkCount = 0;
      let fullAssistantText = '';
      let currentSentenceBuffer = '';

      for await (const part of streamObj) {
        const delta = part.choices[0]?.delta?.content || '';
        if (!delta) continue;

        fullAssistantText += delta;
        currentSentenceBuffer += delta;

        let extracted = _extractSentence(currentSentenceBuffer);
        while (extracted) {
          currentSentenceBuffer = extracted.remainder;
          const sentence = extracted.sentence;

          console.log(`[voiceTutorQuery:stream] Sentence #${chunkIndex} (${currentLangName}): "${sentence}"`);

          try {
            const b64 = await _synthesizeTTSChunk({
              text: sentence,
              providerMode,
              language: activeLanguage,
              voice: activeVoice,
              voiceSettings,
              oaiKey,
              elevenKey,
              yarnKey,
              jalingoKey,
              jalingoEndpoint,
            });

            audioChunkCount++;
            sendEvent({
              type: 'audio_chunk',
              index: chunkIndex++,
              sentenceText: sentence,
              audioBase64: b64,
              mimeType: 'audio/mpeg',
            });
          } catch (ttsErr) {
            console.warn(`[voiceTutorQuery:stream] TTS chunk #${chunkIndex} error:`, ttsErr.message);
            sendEvent({
              type: 'text_chunk',
              index: chunkIndex++,
              sentenceText: sentence,
            });
          }

          extracted = _extractSentence(currentSentenceBuffer);
        }
      }

      // Process any remaining tail text
      if (currentSentenceBuffer.trim().length > 0) {
        const finalSentence = currentSentenceBuffer.trim();
        console.log(`[voiceTutorQuery:stream] Final sentence tail #${chunkIndex}: "${finalSentence}"`);

        try {
          const b64 = await _synthesizeTTSChunk({
            text: finalSentence,
            providerMode,
            language: activeLanguage,
            voice: activeVoice,
            voiceSettings,
            oaiKey,
            elevenKey,
            yarnKey,
            jalingoKey,
            jalingoEndpoint,
          });

          audioChunkCount++;
          sendEvent({
            type: 'audio_chunk',
            index: chunkIndex++,
            sentenceText: finalSentence,
            audioBase64: b64,
            mimeType: 'audio/mpeg',
          });
        } catch (ttsErr) {
          console.warn(`[voiceTutorQuery:stream] Final TTS chunk error:`, ttsErr.message);
          sendEvent({
            type: 'text_chunk',
            index: chunkIndex++,
            sentenceText: finalSentence,
          });
        }
      }

      // 6. Send completion event & close stream
      sendEvent({
        type: 'done',
        assistantText: fullAssistantText,
        totalChunks: chunkIndex,
        audioChunks: audioChunkCount,
        provider: providerMode,
        sttEngine: activeSttProvider,
        llmEngine: activeLlmProvider,
        activeLanguage: activeLanguage,
        ttsError: (audioChunkCount === 0 && fullAssistantText.length > 0),
      });

      res.end();

      // Asynchronously log to Firestore
      _logTurnToFirestore(uid, sessionId, userTranscript, fullAssistantText).catch(e => {
        console.warn('[voiceTutorQuery:stream] Firestore logging warning:', e.message);
      });

      return;
    }

    // =========================================================================
    // BRANCH B: NON-STREAMING LEGACY MODE (Single Full-Body Response)
    // =========================================================================
    let responseAudioB64 = '';
    let userTranscript = '';
    let assistantText = '';

    if (!oaiKey) {
      return res.status(503).json({ error: 'OpenAI API key not configured.', code: 'no_api_key' });
    }

    // Special: Fast audio retry synthesis for a previously generated text
    if (textToSynthesize && typeof textToSynthesize === 'string' && textToSynthesize.trim().length > 0) {
      assistantText = textToSynthesize.trim();
      try {
        responseAudioB64 = await _synthesizeTTSChunk({
          text: assistantText,
          providerMode,
          language: activeLanguage,
          voice: activeVoice,
          voiceSettings,
          oaiKey,
          elevenKey,
          yarnKey,
          jalingoKey,
          jalingoEndpoint,
        });
      } catch (ttsErr) {
        console.warn('[voiceTutorQuery] Direct retry TTS synthesis failed:', ttsErr.message);
        responseAudioB64 = '';
      }
      return res.status(200).json({
        provider: providerMode,
        audioBase64: responseAudioB64,
        assistantText: assistantText,
        activeLanguage: activeLanguage,
        bcp47: toBCP47(activeLanguage),
        ttsError: !responseAudioB64,
      });
    }

    // Welcome greeting
    if (!audioBase64) {
      assistantText = initialGreeting;
      try {
        responseAudioB64 = await _synthesizeTTSChunk({
          text: assistantText,
          providerMode,
          language: activeLanguage,
          voice: activeVoice,
          voiceSettings,
          oaiKey,
          elevenKey,
          yarnKey,
          jalingoKey,
          jalingoEndpoint,
        });
      } catch (ttsErr) {
        console.warn('[voiceTutorQuery] Welcome greeting TTS failed, returning text fallback:', ttsErr.message);
        responseAudioB64 = '';
      }
    } else {
      // 1. Transcribe (N-ATLAS ASR with Whisper auto-failover)
      let activeSttProvider = 'whisper';
      let transcribed = false;

      if (sttEngine === 'natlas' && natlasKey && natlasKey !== 'ENV_VAR_REFERENCE') {
        try {
          console.log(`[voiceTutorQuery] Attempting N-ATLAS ASR transcription...`);
          userTranscript = await _transcribeNATLAS(audioBase64, mimeType, natlasKey, natlasAsrEndpoint, activeLanguage);
          activeSttProvider = 'natlas';
          transcribed = true;
        } catch (natlasSttErr) {
          console.warn('[voiceTutorQuery] N-ATLAS ASR error, failing over to Whisper:', natlasSttErr.message);
          admin.firestore().collection('ai_logs').add({
            function: 'voiceTutorQuery',
            step: 'stt_failover_nonstream',
            from: 'natlas',
            to: 'whisper',
            reason: natlasSttErr.message,
            timestamp: new Date().toISOString(),
          }).catch(() => {});
        }
      }

      if (!transcribed) {
        userTranscript = await _transcribeWhisper(audioBase64, mimeType, oaiKey, activeLanguage);
        activeSttProvider = 'whisper';
      }

      // 2. Check verbal language switch
      const switchIntent = _detectLanguageSwitchIntent(userTranscript);
      if (switchIntent && switchIntent !== activeLanguage) {
        activeLanguage = switchIntent;
        currentLangName = LANG_NAMES[activeLanguage] || activeLanguage;
        admin.firestore().doc(`users/${uid}`).set({
          preferred_voice_language: toBCP47(activeLanguage),
          preferred_voice_language_code: activeLanguage,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true }).catch(err => {
          console.warn('[voiceTutorQuery] Profile language update warning:', err.message);
        });
      }

      // 3. LLM reasoning (N-ATLAS or GPT-4o-mini with auto-failover)
      const dynamicSystemPrompt = _buildVoiceSystemPrompt({
        subject,
        topic,
        level,
        langName: currentLangName,
        chatSummary,
      });

      const messages = [{ role: 'system', content: dynamicSystemPrompt }];
      const MAX_HISTORY_TURNS = 10;
      if (Array.isArray(chatHistory)) {
        for (const msg of chatHistory.slice(-MAX_HISTORY_TURNS)) {
          if (msg.role && msg.text) messages.push({ role: msg.role, content: msg.text });
        }
      }
      messages.push({ role: 'user', content: userTranscript });

      let activeLlmProvider = 'openai';

      if (llmEngine === 'natlas' && natlasKey && natlasKey !== 'ENV_VAR_REFERENCE') {
        try {
          console.log(`[voiceTutorQuery] Attempting N-ATLAS LLM reasoning (${natlasModel})...`);
          const natlasClient = new OpenAI({
            apiKey: natlasKey,
            baseURL: natlasBaseUrl,
            defaultHeaders: {
              'X-Application': 'Akeko AI Tutor',
            },
            timeout: 8000,
          });
          const completion = await natlasClient.chat.completions.create({
            model: natlasModel,
            messages: messages,
            temperature: 0.65,
            max_tokens: 600,
          });
          assistantText = completion.choices?.[0]?.message?.content || '';
          activeLlmProvider = 'natlas';
        } catch (natlasLlmErr) {
          console.warn('[voiceTutorQuery] N-ATLAS LLM failed, auto-failing over to OpenAI:', natlasLlmErr.message);
          admin.firestore().collection('ai_logs').add({
            function: 'voiceTutorQuery',
            step: 'llm_nonstream_failover',
            from: 'natlas',
            to: 'openai',
            reason: natlasLlmErr.message,
            timestamp: new Date().toISOString(),
          }).catch(() => {});
        }
      }

      if (!assistantText) {
        const openai = new OpenAI({ apiKey: oaiKey });
        const completion = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: messages,
          temperature: 0.7,
          max_tokens: 600,
        });
        assistantText = completion.choices?.[0]?.message?.content || '';
        activeLlmProvider = 'openai';
      }

      // 4. TTS Synthesis (graceful fallback if audio synthesis fails)
      try {
        responseAudioB64 = await _synthesizeTTSChunk({
          text: assistantText,
          providerMode,
          language: activeLanguage,
          voice: activeVoice,
          voiceSettings,
          oaiKey,
          elevenKey,
          yarnKey,
          jalingoKey,
          jalingoEndpoint,
        });
      } catch (ttsErr) {
        console.warn('[voiceTutorQuery] Turn TTS synthesis failed, returning text fallback:', ttsErr.message);
        responseAudioB64 = '';
      }
    }

    // Log turn to Firestore
    _logTurnToFirestore(uid, sessionId, userTranscript, assistantText).catch(e => {
      console.warn('[voiceTutorQuery] Firestore logging warning:', e.message);
    });

    return res.status(200).json({
      provider: providerMode,
      sttEngine: activeSttProvider,
      llmEngine: activeLlmProvider,
      audioBase64: responseAudioB64,
      userTranscript: userTranscript,
      assistantText: assistantText,
      activeLanguage: activeLanguage,
      bcp47: toBCP47(activeLanguage),
      ttsError: !responseAudioB64 && assistantText.length > 0,
    });

  } catch (e) {
    console.error('[voiceTutorQuery] Unhandled error:', e);
    if (isStreaming) {
      try {
        res.write(`data: ${JSON.stringify({ type: 'error', error: e.message || 'Internal voice error' })}\n\n`);
        res.end();
      } catch (_) {}
      return;
    }
    return res.status(500).json({ error: e.message || 'Internal voice error' });
  }
});

// =============================================================================
// Helper Functions for Sentence Splitting, Verbal Intent, STT, and TTS
// =============================================================================

/**
 * Builds the pedagogical system prompt tailored to the target language and topic.
 */
function _buildVoiceSystemPrompt({ subject, topic, level, langName, chatSummary }) {
  return `You are Akeko, an expert, encouraging AI voice tutor.
Subject: ${subject}
Topic: ${topic}
Level: ${level}
Target Spoken Language: ${langName}

PEDAGOGICAL TEACHER BEHAVIOR (CRITICAL):
1. SOCRATIC TUTORING: Act like a patient teacher face-to-face. Explain concepts briefly (2-3 sentences), then ALWAYS end with ONE probing follow-up question to check understanding or prompt the student's thinking.
2. CONVERSATIONAL ADAPTATION:
   - SIMPLIFICATION: If the student asks to simplify ("Explain it simply", "I don't get it"), break down the idea using basic everyday words and simple analogies.
   - EXAMPLES: If the student asks for an example ("Give me an example"), provide a clear, practical example relevant to their level.
   - REPETITION: If the student asks to repeat ("Explain that again", "Say it again"), re-explain the concept using fresh, simpler phrasing.
   - QUIZ MODE: If the student asks to be tested ("Quiz me", "Test my knowledge"), ask ONE verbal question about "${topic}", wait for their answer, and evaluate them encouragingly.
   - LANGUAGE SWITCH: If the student requested to switch language, acknowledge the change warmly in the new language and continue teaching the topic smoothly.

CRITICAL MANDATORY RULES FOR VOICE CONVERSATION:
1. STRICT LANGUAGE LOCK: You MUST generate your response ONLY and EXCLUSIVELY in ${langName} (Èdè ${langName}).
   - EVERY SINGLE WORD & SENTENCE MUST BE IN ${langName}.
   - YOU ARE STRICTLY FORBIDDEN FROM RESPONDING IN ENGLISH OR SWITCHING TO ENGLISH AT ANY POINT (unless target language is English).
   - Even if the student's question is in English or translated to English, translate all concepts and reply ONLY in ${langName}.
2. STICK STRICTLY to the subject "${subject}" and topic "${topic}".
   - If the user asks about an unrelated topic, politely decline in ${langName} and remind them of "${topic}".
3. Keep your answers CONCISE (2 to 3 sentences maximum + 1 follow-up question).
4. Never output markdown formatting, bullet points, numbers, or math equations like LaTeX. Format words clearly for natural speech synthesis.
5. Context from recent chat: ${chatSummary || 'New voice tutoring session.'}`;
}

/**
 * Detects verbal intent to switch language mid-session from student transcript.
 * Returns ISO code: 'yo' | 'ha' | 'ig' | 'pidgin' | 'en' | null.
 */
function _detectLanguageSwitchIntent(transcript) {
  if (!transcript || typeof transcript !== 'string') return null;
  const text = transcript.toLowerCase();

  const LANGS = [
    { code: 'yo', patterns: ['yoruba', 'yorùbá'] },
    { code: 'ha', patterns: ['hausa'] },
    { code: 'ig', patterns: ['igbo'] },
    { code: 'pidgin', patterns: ['nigerian pidgin', 'pidgin', 'broken english', 'broken'] },
    { code: 'en', patterns: ['english'] },
  ];

  for (const item of LANGS) {
    for (const pat of item.patterns) {
      const regexes = [
        new RegExp('\\b(switch|change|translate|convert|flip)\\s+(to|into)\\s+' + pat + '\\b', 'i'),
        new RegExp('\\b(explain|teach|say|speak|repeat|talk|continue|answer|reply|respond)\\b.*\\b(in|with|using)\\s+' + pat + '\\b', 'i'),
        new RegExp('\\b(can we|could we|can you|could you|please)?\\s*(speak|talk|use)\\s+(in\\s+|with\\s+|using\\s+|nigerian\\s+)?' + pat + '\\b', 'i'),
        new RegExp('\\b' + pat + '\\s+(please|na him i wan hear|abeg)\\b', 'i'),
        new RegExp('\\b(in|into)\\s+' + pat + '\\s+(please|now)?\\b', 'i'),
      ];
      if (regexes.some(r => r.test(text))) {
        return item.code;
      }
    }
  }

  // Native African phrasing
  if (/\b(sọ|so)\s+(ni|l'|lédè|léde)\s+(yoruba|yorùbá)\b/i.test(text)) return 'yo';
  if (/\b(ẹ|e)\s+ba\s+mi\s+sọ\s+yoruba\b/i.test(text)) return 'yo';
  if (/\b(yi|magana)\s+da\s+hausa\b/i.test(text)) return 'ha';
  if (/\b(sụọ|suo)\s+(asụsụ|asusu)\s+igbo\b/i.test(text)) return 'ig';
  if (/\b(chọrọ|choro)\s+ka\s+anyi\s+suo\s+igbo\b/i.test(text)) return 'ig';
  if (/\b(follow|folo)\s+me\s+talk\s+(pidgin|broken)\b/i.test(text)) return 'pidgin';
  if (/\b(speak|talk)\s+pidgin\s+(abeg|jare|for me)\b/i.test(text)) return 'pidgin';

  return null;
}

/**
 * Extracts a complete sentence from a streaming token buffer.
 * Detects . ! ? and newlines, with guardrails for abbreviations and numbers.
 */
function _extractSentence(buffer) {
  // 1. Look for standard sentence enders (. ! ?) followed by whitespace or end of string
  const match = buffer.match(/^(.*?[.!?\n])(\s+.*|$)/s);
  if (match && match[1].trim().length >= 15) {
    const candidate = match[1];
    const lastChar = candidate[candidate.length - 1];

    // Ignore period if followed by a digit (e.g., 3.14 or SS.2)
    if (lastChar === '.' && buffer[candidate.length] && /\d/.test(buffer[candidate.length])) {
      return null;
    }

    // Ignore common abbreviations like "Mr.", "Mrs.", "Dr.", "Prof.", "e.g.", "i.e."
    if (/\b(mr|mrs|ms|dr|prof|eg|ie)\.$/i.test(candidate.trim())) {
      return null;
    }

    return {
      sentence: candidate.trim(),
      remainder: match[2] ? match[2].trimStart() : '',
    };
  }

  // 2. If buffer exceeds 120 characters without punctuation, split at comma or semicolon
  if (buffer.length >= 120) {
    const commaMatch = buffer.match(/^(.*?[,;:])(\s+.*|$)/s);
    if (commaMatch && commaMatch[1].trim().length >= 35) {
      return {
        sentence: commaMatch[1].trim(),
        remainder: commaMatch[2] ? commaMatch[2].trimStart() : '',
      };
    }
  }

  return null;
}

/**
 * Splits a full text into discrete sentences.
 */
function _splitTextIntoSentences(text) {
  if (!text) return [];
  const list = [];
  let remaining = text.trim();
  while (remaining.length > 0) {
    const res = _extractSentence(remaining);
    if (res) {
      list.push(res.sentence);
      remaining = res.remainder.trim();
    } else {
      list.push(remaining);
      break;
    }
  }
  return list;
}

/**
 * Unified multi-provider TTS synthesizer per sentence chunk.
 * Handles YarnGPT, ElevenLabs, and OpenAI TTS with resilient fallbacks.
 */
async function _synthesizeTTSChunk({
  text,
  providerMode,
  language,
  voice,
  voiceSettings,
  oaiKey,
  elevenKey,
  yarnKey,
  jalingoKey,
  jalingoEndpoint,
}) {
  const normLang = normalizeLanguage(language);
  const isMale = typeof voice === 'string' && (
    voice.toLowerCase().includes('male') ||
    voice.toLowerCase().includes('man') ||
    voice.toLowerCase().includes('boy')
  );

  // Multi-persona 9jaLingo voices (female vs male)
  const JALINGO_VOICES = {
    yo: isMale ? 'Tunde' : 'Funke',
    ig: isMale ? 'Emeka' : 'Chidinma',
    ha: isMale ? 'Musa' : 'Amina',
    pidgin: isMale ? 'Osas' : 'Blessing',
    en: isMale ? 'Osas' : 'Blessing',
  };
  const KNOWN_JALINGO = ['Funke', 'Tunde', 'Chidinma', 'Emeka', 'Amina', 'Musa', 'Blessing', 'Osas'];
  const matchedJalingoVoice = KNOWN_JALINGO.find(v => v.toLowerCase() === (voice || '').toLowerCase());
  const jalingoVoice = matchedJalingoVoice || JALINGO_VOICES[normLang] || (isMale ? 'Tunde' : 'Funke');

  // Multi-persona YarnGPT voices (female vs male)
  const YARN_VOICES = {
    yo: isMale ? 'Dayo' : 'Wura',
    ig: isMale ? 'Emeka' : 'Chinenye',
    ha: isMale ? 'Umar' : 'Amina',
    pidgin: isMale ? 'Osagie' : 'Idera',
    en: isMale ? 'Osagie' : 'Idera',
  };

  const KNOWN_YARN = ['Wura', 'Dayo', 'Femi', 'Chinenye', 'Emeka', 'Umar', 'Amina', 'Idera', 'Osagie'];
  const matchedYarnVoice = KNOWN_YARN.find(v => v.toLowerCase() === (voice || '').toLowerCase());
  const yarnVoice = matchedYarnVoice || YARN_VOICES[normLang] || (isMale ? 'Dayo' : 'Wura');

  // OpenAI TTS voice resolution
  const KNOWN_OAI = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'];
  const matchedOaiVoice = KNOWN_OAI.find(v => v.toLowerCase() === (voice || '').toLowerCase());
  const oaiVoice = matchedOaiVoice || voiceSettings?.openai?.voice || (isMale ? 'onyx' : 'nova');

  if (providerMode === 'hybrid_9jalingo' || providerMode === 'hybrid_natlas_9jalingo' || (voiceSettings?.tts_engine === '9jalingo')) {
    if (jalingoKey) {
      try {
        return await _synthesize9jaLingo(text, normLang, jalingoVoice, jalingoKey, jalingoEndpoint);
      } catch (err) {
        console.warn('[voiceTutorQuery] 9jaLingo chunk failed, falling back to YarnGPT/OpenAI:', err.message);
        if (yarnKey) {
          try {
            return await _synthesizeYarnGPT(text, yarnVoice, yarnKey);
          } catch (yarnErr) {
            console.warn('[voiceTutorQuery] YarnGPT fallback also failed:', yarnErr.message);
          }
        }
        if (oaiKey) return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
        throw err;
      }
    } else if (yarnKey) {
      console.warn('[voiceTutorQuery] 9jaLingo key not configured, falling back to YarnGPT');
      try {
        return await _synthesizeYarnGPT(text, yarnVoice, yarnKey);
      } catch (err) {
        if (oaiKey) return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
        throw err;
      }
    } else if (oaiKey) {
      console.warn('[voiceTutorQuery] 9jaLingo & YarnGPT keys not configured, falling back to OpenAI');
      return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
    } else {
      throw new Error('No API key configured for speech synthesis.');
    }
  } else if (providerMode === 'hybrid_yarngpt') {
    if (yarnKey) {
      try {
        return await _synthesizeYarnGPT(text, yarnVoice, yarnKey);
      } catch (err) {
        console.warn('[voiceTutorQuery] YarnGPT failed on chunk, using OpenAI TTS fallback:', err.message);
        if (oaiKey) return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
        throw err;
      }
    } else if (oaiKey) {
      return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
    } else {
      throw new Error('No API key configured for speech synthesis.');
    }
  } else if (providerMode === 'hybrid_elevenlabs') {
    const isLocalLang = ['yo', 'ig', 'ha', 'pidgin'].includes(normLang);
    if (isLocalLang && yarnKey) {
      try {
        return await _synthesizeYarnGPT(text, yarnVoice, yarnKey);
      } catch (err) {
        if (oaiKey) return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
        throw err;
      }
    } else if (isLocalLang && oaiKey) {
      return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
    } else {
      if (!elevenKey) {
        if (oaiKey) return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
        throw new Error('ElevenLabs API key missing.');
      }
      const voiceId = voiceSettings?.elevenlabs?.voice_id || '21m00Tcm4TlvDq8ikWAM';
      return await _synthesizeElevenLabs(text, voiceId, elevenKey, normLang);
    }
  } else {
    // openai_native or default
    return await _synthesizeOpenAITTS(text, oaiVoice, oaiKey);
  }
}

/**
 * Transcribes user speech via OpenAI Whisper STT with language filtering.
 */
async function _transcribeWhisper(audioBase64, mimeType, apiKey, language) {
  const audioBuffer = Buffer.from(audioBase64, 'base64');
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
  const filename = mimeType.includes('wav') ? 'audio.wav' : mimeType.includes('mp3') ? 'audio.mp3' : 'audio.m4a';

  const langMap = { yoruba: 'yo', yo: 'yo', igbo: 'ig', ig: 'ig', hausa: 'ha', ha: 'ha', en: 'en', english: 'en' };
  const rawLang = langMap[language] || 'en';

  const WHISPER_SUPPORTED_CODES = ['en', 'ha', 'ar', 'fr', 'es', 'de', 'zh', 'ja', 'hi', 'pt', 'ru', 'it', 'sw', 'tr'];
  const whisperLang = WHISPER_SUPPORTED_CODES.includes(rawLang) ? rawLang : null;

  const PROMPT_HINTS = {
    yo: "Ẹ kú àárọ̀. Èmi ni Akeko Tutor. Sọ èdè Yorùbá fún mi. Àwọn ìbéèrè ni Yorùbá.",
    yoruba: "Ẹ kú àárọ̀. Èmi ni Akeko Tutor. Sọ èdè Yorùbá fún mi. Àwọn ìbéèrè ni Yorùbá.",
    ig: "Ndewo. Abụ m Akeko Tutor. Sụọ asụsụ Igbo. Ajụjụ n'asụsụ Igbo.",
    igbo: "Ndewo. Abụ m Akeko Tutor. Sụọ asụsụ Igbo. Ajụjụ n'asụsụ Igbo.",
    ha: "Sannu. Ni Akeko Tutor ne. Yi magana da harshen Hausa. Tambayoyi a harshen Hausa.",
    hausa: "Sannu. Ni Akeko Tutor ne. Yi magana da harshen Hausa. Tambayoyi a harshen Hausa.",
    pidgin: "How far. I be Akeko Tutor. Speak Nigerian Pidgin for me.",
  };
  const whisperPrompt = PROMPT_HINTS[language];

  let postData = [];
  postData.push(Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="model"\r\n\r\n` +
    `whisper-1\r\n`
  ));
  if (whisperLang) {
    postData.push(Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="language"\r\n\r\n` +
      `${whisperLang}\r\n`
    ));
  }
  if (whisperPrompt) {
    postData.push(Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="prompt"\r\n\r\n` +
      `${whisperPrompt}\r\n`
    ));
  }
  postData.push(Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`
  ));
  postData.push(audioBuffer);
  postData.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  const payload = Buffer.concat(postData);

  const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': payload.length,
    },
    body: payload,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Whisper STT failed (${resp.status}): ${errText}`);
  }

  const resJson = await resp.json();
  return resJson.text || '';
}

/**
 * Transcribes user speech via N-ATLAS Speech Recognition API (with 6s timeout guard).
 */
async function _transcribeNATLAS(audioBase64, mimeType, apiKey, asrEndpoint, language) {
  if (!apiKey || apiKey === 'ENV_VAR_REFERENCE') {
    throw new Error('N-ATLAS API key not configured.');
  }

  const endpoint = (asrEndpoint && asrEndpoint.trim().length > 0)
    ? asrEndpoint.trim()
    : 'https://api.natlas.ai/v1/audio/transcriptions';

  const audioBuffer = Buffer.from(audioBase64, 'base64');
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
  const filename = mimeType.includes('wav') ? 'audio.wav' : mimeType.includes('mp3') ? 'audio.mp3' : 'audio.m4a';

  const normLang = normalizeLanguage(language);
  const langMap = { yo: 'yo', ig: 'ig', ha: 'ha', pidgin: 'pcm', en: 'en' };
  const targetLang = langMap[normLang] || 'en';

  let postData = [];
  postData.push(Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="model"\r\n\r\n` +
    `n-atlas-asr\r\n`
  ));
  postData.push(Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="language"\r\n\r\n` +
    `${targetLang}\r\n`
  ));
  postData.push(Buffer.from(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`
  ));
  postData.push(audioBuffer);
  postData.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  const payload = Buffer.concat(postData);

  // 6-second timeout guard
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey.replace(/^bearer\s+/i, '')}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': payload.length,
        'X-Application': 'Akeko AI Tutor',
      },
      body: payload,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`N-ATLAS ASR failed (${resp.status}): ${errText}`);
    }

    const resJson = await resp.json();
    return resJson.text || resJson.transcript || '';
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('N-ATLAS ASR request timed out (>6s)');
    }
    throw err;
  }
}

/**
 * Synthesizes speech using OpenAI TTS API.
 */
async function _synthesizeOpenAITTS(text, voice, apiKey) {
  const resp = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'tts-1',
      input: text,
      voice: voice || 'alloy',
      response_format: 'mp3',
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI TTS failed (${resp.status}): ${errText}`);
  }

  const audioBuf = await resp.buffer();
  return audioBuf.toString('base64');
}

/**
 * Synthesizes speech using ElevenLabs TTS API.
 */
async function _synthesizeElevenLabs(text, voiceId, apiKey, language) {
  const langMap = { yoruba: 'yo', yo: 'yo', igbo: 'ig', ig: 'ig', hausa: 'ha', ha: 'ha', en: 'en' };
  const langCode = langMap[language] || 'en';

  const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      'Accept': 'audio/mpeg',
    },
    body: JSON.stringify({
      text: text,
      model_id: 'eleven_multilingual_v2',
      language_code: langCode,
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`ElevenLabs TTS failed (${resp.status}): ${errText}`);
  }

  const audioBuf = await resp.buffer();
  return audioBuf.toString('base64');
}

/**
 * Synthesizes speech using YarnGPT African voice API.
 */
async function _synthesizeYarnGPT(text, voice, apiKey) {
  if (!apiKey || apiKey === 'ENV_VAR_REFERENCE') {
    throw new Error('YarnGPT API key not configured.');
  }

  const authHeader = apiKey.toLowerCase().startsWith('bearer ') ? apiKey : `Bearer ${apiKey}`;

  let resp;
  try {
    resp = await fetch('https://yarngpt.ai/api/v1/tts', {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: text,
        voice: voice || 'Wura',
        response_format: 'mp3',
      }),
    });
  } catch (e) {
    console.warn('[voiceTutorQuery] Primary YarnGPT endpoint fetch failed, trying api.yarngpt.ai:', e.message);
  }

  if (!resp || !resp.ok) {
    try {
      resp = await fetch('https://api.yarngpt.ai/v1/tts', {
        method: 'POST',
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: text,
          voice: voice || 'Wura',
          response_format: 'mp3',
        }),
      });
    } catch (e2) {
      throw new Error(`YarnGPT connection failed: ${e2.message}`);
    }
  }

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`YarnGPT TTS failed (${resp.status}): ${errText}`);
  }

  const audioBuf = await resp.buffer();
  return audioBuf.toString('base64');
}

/**
 * Synthesizes speech using 9jaLingo Nigerian voice API.
 * Supports streaming audio/mpeg/wav responses as well as JSON payloads (audio_base64 or audio_url).
 */
async function _synthesize9jaLingo(text, language, voice, apiKey, endpoint = 'https://api.9jalingo.com/v1/tts') {
  if (!apiKey || apiKey === 'ENV_VAR_REFERENCE') {
    throw new Error('9jaLingo API key not configured.');
  }

  const cleanEndpoint = (endpoint && endpoint.trim().length > 0) ? endpoint.trim() : 'https://api.9jalingo.com/v1/tts';
  const authHeader = apiKey.toLowerCase().startsWith('bearer ') ? apiKey : `Bearer ${apiKey}`;

  const langCode = (function(l) {
    if (l === 'yo' || l === 'yoruba') return 'yo';
    if (l === 'ha' || l === 'hausa') return 'ha';
    if (l === 'ig' || l === 'igbo') return 'ig';
    if (l === 'pidgin' || l === 'pcm') return 'pcm';
    return 'en';
  })(language);

  const payload = {
    text: text,
    language: langCode,
    language_code: toBCP47(langCode),
    voice: voice || 'Funke',
    format: 'mp3',
    response_format: 'mp3',
  };

  let resp;
  try {
    resp = await fetch(cleanEndpoint, {
      method: 'POST',
      headers: {
        'Authorization': authHeader,
        'x-api-key': apiKey.replace(/^bearer\s+/i, ''),
        'Content-Type': 'application/json',
        'Accept': 'audio/mpeg, audio/mp3, audio/wav, application/json, */*',
      },
      body: JSON.stringify(payload),
    });
  } catch (fetchErr) {
    throw new Error(`9jaLingo connection failed (${cleanEndpoint}): ${fetchErr.message}`);
  }

  if (!resp.ok) {
    let errDetail = '';
    try {
      errDetail = await resp.text();
    } catch (_) {}
    throw new Error(`9jaLingo TTS failed (${resp.status}): ${errDetail || resp.statusText}`);
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  // If JSON response returned
  if (contentType.includes('application/json')) {
    const json = await resp.json();
    if (json.audio_base64 && typeof json.audio_base64 === 'string') {
      return json.audio_base64;
    } else if (json.data && typeof json.data === 'string' && json.data.length > 50) {
      return json.data;
    } else if (json.audio && typeof json.audio === 'string' && json.audio.length > 50) {
      return json.audio;
    } else if (json.audio_url || json.url) {
      const audioUrl = json.audio_url || json.url;
      const fileResp = await fetch(audioUrl);
      if (!fileResp.ok) throw new Error(`Failed to fetch 9jaLingo audio URL (${fileResp.status})`);
      const buf = await fileResp.buffer();
      return buf.toString('base64');
    } else {
      throw new Error(`Unexpected JSON response from 9jaLingo: ${JSON.stringify(json).slice(0, 150)}`);
    }
  }

  // Binary audio stream
  const audioBuf = await resp.buffer();
  return audioBuf.toString('base64');
}

/**
 * Silently logs turn messages to Firestore.
 */
async function _logTurnToFirestore(uid, sessionId, userTranscript, assistantText) {
  try {
    const msgCol = admin.firestore().collection(`users/${uid}/tutor_sessions/${sessionId}/messages`);
    if (userTranscript && userTranscript !== '[Voice input processed]' && userTranscript !== '[Audio processed]') {
      await msgCol.add({
        role: 'user',
        text: userTranscript,
        type: 'voice',
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    if (assistantText) {
      await msgCol.add({
        role: 'assistant',
        text: assistantText,
        type: 'voice',
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  } catch (e) {
    console.warn('[voiceTutorQuery] Firestore log failed:', e.message);
  }
}
