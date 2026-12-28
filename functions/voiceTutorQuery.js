const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { OpenAI } = require('openai');
const { checkAndDeductCredits, refundCredits } = require('./utils/creditHandler');
const { consumeMeteredFeature, rollbackMeteredUsage } = require('./utils/entitlementEngine');
const {
  LANG_NAMES,
  normalizeLanguage,
  toBCP47,
  getDefaultGreeting,
  isWhisperHallucination,
  verifyVoiceRequestAuth,
  resolveVoiceSecrets,
  loadUnifiedVoiceConfig,
  buildVoiceSystemPrompt,
  transcribeWithWhisper,
  transcribeWithGemini,
  streamGeminiMultimodalTurn,
  streamGeminiTextTurn,
  synthesizeChunkWithFailover,
} = require('./utils/voiceEngineUtils');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

exports.voiceTutorQuery = onRequest({
  timeoutSeconds: 60,
  memory: '512MiB',
  cors: true,
  secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Firebase-AppCheck,Accept');
    return res.status(204).send('');
  }

  const data = req.body || {};
  const isStreaming = data.stream === true || String(req.headers?.accept || '').includes('text/event-stream');

  // Client disconnect / barge-in cancellation signal — stops downstream LLM & paid TTS immediately!
  const reqAbort = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      reqAbort.abort();
    }
  });

  const writeSseError = (status, error, code) => {
    if (!res.headersSent) {
      res.writeHead(status, {
        'Content-Type': 'text/event-stream',
        'Access-Control-Allow-Origin': '*',
      });
    }
    res.write(`data: ${JSON.stringify({ type: 'error', error, code })}\n\n`);
    res.end();
  };

  let uid = null;
  let turnCreditReserved = 0;
  let voiceReservation = null;

  try {
    // 1. Authenticate request (Bearer Firebase ID Token or verified App Check fallback)
    const authInfo = await verifyVoiceRequestAuth(req, data.uid);
    uid = authInfo.uid;

    const {
      sessionId,
      audioBase64,
      mimeType = 'audio/webm',
      subject = 'General Studies',
      topic = 'General Topic',
      level = 'SS2',
      language,
      voice,
      speed = 1.0,
      chatSummary = '',
      chatHistory = [],
      welcomeText = '',
      firstMessage = '',
      textToSynthesize = '',
    } = data;

    if (!sessionId) {
      return isStreaming
        ? writeSseError(400, 'sessionId is required', 'invalid_argument')
        : res.status(400).json({ error: 'sessionId is required' });
    }

    // 2. Load unified Admin config & server-side secrets
    const [{ config, promptTemplate }, secretsInfo] = await Promise.all([
      loadUnifiedVoiceConfig(),
      resolveVoiceSecrets(),
    ]);
    const secrets = secretsInfo.keys;

    if (!config.voice_mode_enabled) {
      return isStreaming
        ? writeSseError(403, 'Voice Tutor is currently paused by an administrator.', 'voice_disabled')
        : res.status(403).json({ error: 'Voice Tutor is currently paused by an administrator.', code: 'voice_disabled' });
    }

    // 3. Resolve language, persona, Learning DNA & known subject gaps
    let userPrefLang = null;
    let userPrefVoice = null;
    let userLearningProfile = null;
    let subjectWeakTopics = [];
    try {
      const [userDoc, weakSnap] = await Promise.all([
        admin.firestore().doc(`users/${uid}`).get(),
        admin.firestore().collection(`users/${uid}/weakness_progress`).limit(20).get().catch(() => null),
      ]);
      if (userDoc.exists) {
        const u = userDoc.data() || {};
        userPrefLang = u.preferred_voice_language_code || u.preferred_voice_language;
        userPrefVoice = u.preferred_voice;
        if (u.learningProfile && typeof u.learningProfile === 'object') {
          userLearningProfile = u.learningProfile;
        }
      }
      if (weakSnap && !weakSnap.empty) {
        const subjLow = String(subject || '').toLowerCase();
        subjectWeakTopics = weakSnap.docs
          .map((d) => d.data() || {})
          .filter((w) => {
            const isWeak = w.classification === 'weakness' || Number(w.scorePercent ?? 100) < 75;
            const wSub = String(w.subject || '').toLowerCase();
            return isWeak && w.topic && (!subjLow || wSub.includes(subjLow) || subjLow.includes(wSub));
          })
          .map((w) => `${w.topic} (${Math.round(Number(w.scorePercent || 0))}%)`)
          .slice(0, 3);
      }
    } catch (_) {}

    let activeLanguage = normalizeLanguage(language || userPrefLang || 'en');
    const activeVoice = String(voice || userPrefVoice || 'female_01').trim();
    let currentLangName = LANG_NAMES[activeLanguage] || 'English';

    const initialGreeting = String(welcomeText || firstMessage || '').trim()
      || getDefaultGreeting(activeLanguage, { subject, level, topic });

    // 4. Special fast-path: Direct TTS retry for an already-generated text
    if (textToSynthesize && typeof textToSynthesize === 'string' && textToSynthesize.trim().length > 0) {
      const synth = await synthesizeChunkWithFailover({
        text: textToSynthesize.trim(),
        language: activeLanguage,
        voice: activeVoice,
        speed,
        config,
        secrets,
        signal: reqAbort.signal,
      });
      return res.status(200).json({
        userTranscript: '',
        assistantText: textToSynthesize.trim(),
        audioBase64: synth.audioBase64,
        mimeType: synth.mimeType || 'audio/mpeg',
        ttsEngine: synth.providerUsed,
        cached: Boolean(synth.cached),
        provider: config.default_tts_provider === '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch',
      });
    }

    // 5. Plan-aware per-turn Voice metering (welcome greetings are free; enforces plan monthly/daily voice caps & credit spillover)
    const metaRef = admin.firestore().doc(`users/${uid}/tutor_sessions/${sessionId}/voice_meta/active`);
    if (audioBase64) {
      let perTurnCredits = config.per_turn_credits || 3;
      try {
        const metaSnap = await metaRef.get();
        if (metaSnap.exists) {
          const md = metaSnap.data() || {};
          if (Number.isFinite(Number(md.perTurnCredits)) && Number(md.perTurnCredits) > 0) {
            perTurnCredits = Number(md.perTurnCredits);
          }
        }
      } catch (_) {}

      try {
        voiceReservation = await consumeMeteredFeature(uid, {
          meterType: 'voice_turn',
          featureKey: 'ai_tutor_voice',
          creditFallbackCost: Math.max(1, Number(perTurnCredits || 3)),
          description: `Voice Tutor Turn (${subject})`,
          extraMeta: { sessionId, subject, language: activeLanguage },
        });
        turnCreditReserved = Number(voiceReservation?.creditsCharged || 0);
      } catch (creditErr) {
        const code = creditErr.code || 'resource-exhausted';
        const httpStatus = code === 'permission-denied' ? 403 : 402;
        if (code === 'resource-exhausted' || code === 'permission-denied') {
          return isStreaming
            ? writeSseError(httpStatus, creditErr.message, code)
            : res.status(httpStatus).json({ error: creditErr.message, code });
        }
        throw creditErr;
      }
    }

    // =========================================================================
    // BRANCH A: LOW-LATENCY SSE STREAMING (<1.4s Time-to-First-Audio)
    // =========================================================================
    if (isStreaming) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        'Access-Control-Allow-Origin': '*',
      });

      const sendEvent = (eventData) => {
        if (reqAbort.signal.aborted || res.writableEnded) return;
        res.write(`data: ${JSON.stringify(eventData)}\n\n`);
        if (typeof res.flush === 'function') res.flush();
      };

      // A1. Welcome Greeting (no user audio) — served from shared cache at $0 whenever possible
      if (!audioBase64) {
        const sentences = _splitTextIntoSentences(initialGreeting);
        let idx = 0;
        let audioChunks = 0;
        let usedTts = config.default_tts_provider;
        let cacheHits = 0;

        for (const sentence of sentences) {
          if (reqAbort.signal.aborted) break;
          try {
            const synth = await synthesizeChunkWithFailover({
              text: sentence,
              language: activeLanguage,
              voice: activeVoice,
              speed,
              config,
              secrets,
              signal: reqAbort.signal,
            });
            usedTts = synth.providerUsed;
            if (synth.cached) cacheHits++;
            audioChunks++;
            sendEvent({
              type: 'audio_chunk',
              index: idx++,
              sentenceText: sentence,
              audioBase64: synth.audioBase64,
              mimeType: synth.mimeType || 'audio/mpeg',
              ttsEngine: synth.providerUsed,
              cached: Boolean(synth.cached),
            });
          } catch (e) {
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
          audioChunks,
          cacheHits,
          provider: usedTts === '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch',
          ttsEngine: usedTts,
          activeLanguage,
          ttsError: audioChunks === 0 && initialGreeting.length > 0,
        });
        if (!res.writableEnded) res.end();
        return;
      }

      // A2. Ordered Bounded-Concurrency TTS Pipeline (does NOT block LLM token reading!)
      const MAX_TTS_CONCURRENCY = 2;
      let activeTtsCount = 0;
      const pendingLaunchQueue = [];
      const orderedSlots = [];
      let nextFlushIndex = 0;
      let nextChunkIndex = 0;
      let audioChunkCount = 0;
      let cacheHitCount = 0;
      let lastTtsProviderUsed = config.default_tts_provider;

      const drainOrderedEvents = () => {
        while (orderedSlots[nextFlushIndex] && orderedSlots[nextFlushIndex].done) {
          const slot = orderedSlots[nextFlushIndex];
          nextFlushIndex++;
          if (reqAbort.signal.aborted) continue;
          if (slot.audioBase64) {
            audioChunkCount++;
            if (slot.cached) cacheHitCount++;
            lastTtsProviderUsed = slot.ttsEngine || lastTtsProviderUsed;
            sendEvent({
              type: 'audio_chunk',
              index: slot.index,
              sentenceText: slot.sentenceText,
              audioBase64: slot.audioBase64,
              mimeType: slot.mimeType || 'audio/mpeg',
              ttsEngine: slot.ttsEngine,
              cached: Boolean(slot.cached),
            });
          } else {
            sendEvent({
              type: 'text_chunk',
              index: slot.index,
              sentenceText: slot.sentenceText,
            });
          }
        }
      };

      const pumpTtsQueue = () => {
        while (activeTtsCount < MAX_TTS_CONCURRENCY && pendingLaunchQueue.length > 0) {
          const item = pendingLaunchQueue.shift();
          if (reqAbort.signal.aborted) {
            item.slot.done = true;
            item.resolve();
            drainOrderedEvents();
            continue;
          }
          activeTtsCount++;
          synthesizeChunkWithFailover({
            text: item.sentenceText,
            language: item.language,
            voice: activeVoice,
            speed,
            config,
            secrets,
            signal: reqAbort.signal,
          })
            .then((synth) => {
              item.slot.audioBase64 = synth.audioBase64;
              item.slot.mimeType = synth.mimeType || 'audio/mpeg';
              item.slot.ttsEngine = synth.providerUsed;
              item.slot.cached = synth.cached;
            })
            .catch((err) => {
              console.warn(`[voiceTutorQuery] TTS chunk #${item.slot.index} fallback to text:`, err.message);
            })
            .finally(() => {
              activeTtsCount--;
              item.slot.done = true;
              drainOrderedEvents();
              item.resolve();
              pumpTtsQueue();
            });
        }
      };

      const ttsPromises = [];
      const enqueueSentenceForTTS = (sentenceText, langAtTime) => {
        const clean = String(sentenceText || '').trim();
        if (!clean || reqAbort.signal.aborted) return;
        const idx = nextChunkIndex++;
        const slot = { index: idx, sentenceText: clean, done: false };
        orderedSlots[idx] = slot;
        const p = new Promise((resolve) => {
          pendingLaunchQueue.push({ slot, sentenceText: clean, language: langAtTime, resolve });
        });
        ttsPromises.push(p);
        pumpTtsQueue();
      };

      let userTranscript = '';
      let activeSttProvider = config.default_stt_provider;
      let activeLlmProvider = config.default_llm_provider;
      let fullAssistantText = '';
      let currentSentenceBuffer = '';
      let emittedSentenceCount = 0;

      const handleLanguageAdaptation = (transcript) => {
        const switchIntent = _detectLanguageSwitchIntent(transcript);
        if (switchIntent && switchIntent !== activeLanguage) {
          activeLanguage = switchIntent;
          currentLangName = LANG_NAMES[activeLanguage] || activeLanguage;
          sendEvent({
            type: 'language_switched',
            newLanguage: activeLanguage,
            bcp47: toBCP47(activeLanguage),
            langName: currentLangName,
          });
          admin.firestore().doc(`users/${uid}`).set({
            preferred_voice_language: toBCP47(activeLanguage),
            preferred_voice_language_code: activeLanguage,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true }).catch(() => {});
        }
      };

      const feedLlmDelta = (delta) => {
        if (!delta || reqAbort.signal.aborted) return;
        fullAssistantText += delta;
        currentSentenceBuffer += delta;

        // First sentence fires fast (~>=24 chars) for <1.4s TTFA; subsequent short clauses coalesce up to ~170 chars
        const minLen = emittedSentenceCount === 0 ? 22 : 95;
        let extracted = _extractSentence(currentSentenceBuffer, minLen);
        while (extracted) {
          currentSentenceBuffer = extracted.remainder;
          emittedSentenceCount++;
          enqueueSentenceForTTS(extracted.sentence, activeLanguage);
          extracted = _extractSentence(currentSentenceBuffer, 95);
        }
      };

      // A3. Decide Fast Path (Single-Hop Gemini Multimodal) vs Modular Path
      const canUseGeminiSingleHop =
        config.default_stt_provider === 'gemini' &&
        config.default_llm_provider === 'gemini' &&
        Boolean(secrets.gemini);

      let usedSingleHop = false;
      let abortedForSilence = false;

      if (canUseGeminiSingleHop) {
        try {
          const dynamicPrompt = buildVoiceSystemPrompt(promptTemplate, {
            subject,
            level,
            topic,
            language: activeLanguage,
            chatSummary,
            learningProfile: userLearningProfile,
            weakTopics: subjectWeakTopics,
          });
          activeSttProvider = 'gemini';
          activeLlmProvider = 'gemini';
          await streamGeminiMultimodalTurn({
            audioBase64,
            mimeType,
            systemPrompt: dynamicPrompt,
            chatHistory,
            language: activeLanguage,
            model: config.gemini_llm_model || 'gemini-2.5-flash',
            maxOutputTokens: config.max_output_tokens || 200,
            apiKey: secrets.gemini,
            signal: reqAbort.signal,
            onTranscript: async (transcript) => {
              userTranscript = transcript;
              if (isWhisperHallucination(userTranscript)) {
                abortedForSilence = true;
                reqAbort.abort();
                return;
              }
              sendEvent({ type: 'transcript', userTranscript, sttEngine: 'gemini' });
              handleLanguageAdaptation(userTranscript);
            },
            onToken: async (delta) => {
              if (!abortedForSilence) feedLlmDelta(delta);
            },
          });
          usedSingleHop = true;
        } catch (singleHopErr) {
          if (abortedForSilence) {
            if (voiceReservation) {
              await rollbackMeteredUsage(uid, voiceReservation).catch(() => {});
              voiceReservation = null;
              turnCreditReserved = 0;
            }
            if (!res.writableEnded) {
              res.write(`data: ${JSON.stringify({ type: 'stt_empty', message: "I didn't catch that clearly — tap the mic and try again." })}\n\n`);
              res.write(`data: ${JSON.stringify({ type: 'done', assistantText: '', totalChunks: 0, audioChunks: 0, activeLanguage })}\n\n`);
              res.end();
            }
            return;
          }
          if (reqAbort.signal.aborted) {
            if (!res.writableEnded) res.end();
            return;
          }
          console.warn('[voiceTutorQuery] Gemini single-hop failed, falling back to modular path:', singleHopErr.message);
          admin.firestore().collection('ai_logs').add({
            function: 'voiceTutorQuery',
            step: 'stt_failover_stream',
            from: 'gemini',
            to: 'whisper',
            reason: singleHopErr.message.slice(0, 240),
            timestamp: new Date().toISOString(),
          }).catch(() => {});
        }
      }

      // A4. Modular Path (Whisper STT or Gemini STT -> Gemini / OpenAI LLM)
      if (!usedSingleHop) {
        const sttRes = await _runSttWithFailover({
          audioBase64,
          mimeType,
          language: activeLanguage,
          config,
          secrets,
          signal: reqAbort.signal,
        });
        userTranscript = sttRes.transcript;
        activeSttProvider = sttRes.providerUsed;

        if (isWhisperHallucination(userTranscript)) {
          if (voiceReservation) {
            await rollbackMeteredUsage(uid, voiceReservation).catch(() => {});
            voiceReservation = null;
            turnCreditReserved = 0;
          }
          sendEvent({ type: 'stt_empty', message: "I didn't catch that clearly — tap the mic and try again." });
          sendEvent({ type: 'done', assistantText: '', totalChunks: 0, audioChunks: 0, activeLanguage });
          if (!res.writableEnded) res.end();
          return;
        }

        sendEvent({ type: 'transcript', userTranscript, sttEngine: activeSttProvider });
        handleLanguageAdaptation(userTranscript);

        const dynamicPrompt = buildVoiceSystemPrompt(promptTemplate, {
          subject,
          level,
          topic,
          language: activeLanguage,
          chatSummary,
          learningProfile: userLearningProfile,
          weakTopics: subjectWeakTopics,
        });

        activeLlmProvider = await _runLlmStreamWithFailover({
          systemPrompt: dynamicPrompt,
          chatHistory,
          userTranscript,
          config,
          secrets,
          signal: reqAbort.signal,
          onToken: feedLlmDelta,
        });
      }

      // Flush final tail sentence
      if (!reqAbort.signal.aborted && currentSentenceBuffer.trim().length > 0) {
        enqueueSentenceForTTS(currentSentenceBuffer.trim(), activeLanguage);
      }

      // Wait for all in-flight TTS chunks to finish in order
      await Promise.allSettled(ttsPromises);
      drainOrderedEvents();

      if (!reqAbort.signal.aborted && !res.writableEnded) {
        sendEvent({
          type: 'done',
          assistantText: fullAssistantText.trim(),
          totalChunks: nextChunkIndex,
          audioChunks: audioChunkCount,
          cacheHits: cacheHitCount,
          provider: lastTtsProviderUsed === '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch',
          sttEngine: activeSttProvider,
          llmEngine: activeLlmProvider,
          ttsEngine: lastTtsProviderUsed,
          activeLanguage,
          ttsError: audioChunkCount === 0 && fullAssistantText.trim().length > 0,
        });
        res.end();
      }

      // Increment session turn counter & persist messages asynchronously
      if (fullAssistantText.trim()) {
        metaRef.set({
          turnsUsed: admin.firestore.FieldValue.increment(1),
          lastTurnAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true }).catch(() => {});
        _logTurnToFirestore(uid, sessionId, userTranscript, fullAssistantText.trim()).catch(() => {});
      }
      return;
    }

    // =========================================================================
    // BRANCH B: NON-STREAMING MODE (Fixed variable scoping — zero ReferenceError)
    // =========================================================================
    let userTranscript = '';
    let assistantText = '';
    let activeSttProvider = config.default_stt_provider;
    let activeLlmProvider = config.default_llm_provider;
    let activeTtsProvider = config.default_tts_provider;
    let responseAudioB64 = '';
    let responseMimeType = 'audio/mpeg';

    if (!audioBase64) {
      assistantText = initialGreeting;
    } else {
      const sttRes = await _runSttWithFailover({
        audioBase64,
        mimeType,
        language: activeLanguage,
        config,
        secrets,
        signal: reqAbort.signal,
      });
      userTranscript = sttRes.transcript;
      activeSttProvider = sttRes.providerUsed;

      if (isWhisperHallucination(userTranscript)) {
        if (voiceReservation) {
          await rollbackMeteredUsage(uid, voiceReservation).catch(() => {});
          voiceReservation = null;
          turnCreditReserved = 0;
        }
        return res.status(200).json({
          userTranscript: '',
          assistantText: '',
          audioBase64: '',
          sttEmpty: true,
          message: "I didn't catch that clearly — tap the mic and try again.",
          activeLanguage,
        });
      }

      const switchIntent = _detectLanguageSwitchIntent(userTranscript);
      if (switchIntent && switchIntent !== activeLanguage) {
        activeLanguage = switchIntent;
        currentLangName = LANG_NAMES[activeLanguage] || activeLanguage;
      }

      const dynamicPrompt = buildVoiceSystemPrompt(promptTemplate, {
        subject,
        level,
        topic,
        language: activeLanguage,
        chatSummary,
        learningProfile: userLearningProfile,
        weakTopics: subjectWeakTopics,
      });

      activeLlmProvider = await _runLlmStreamWithFailover({
        systemPrompt: dynamicPrompt,
        chatHistory,
        userTranscript,
        config,
        secrets,
        signal: reqAbort.signal,
        onToken: (delta) => { assistantText += delta; },
      });
      assistantText = assistantText.trim();
    }

    if (assistantText) {
      try {
        const synth = await synthesizeChunkWithFailover({
          text: assistantText,
          language: activeLanguage,
          voice: activeVoice,
          speed,
          config,
          secrets,
          signal: reqAbort.signal,
        });
        responseAudioB64 = synth.audioBase64;
        responseMimeType = synth.mimeType || 'audio/mpeg';
        activeTtsProvider = synth.providerUsed;
      } catch (ttsErr) {
        console.warn('[voiceTutorQuery:non-stream] TTS error:', ttsErr.message);
      }

      if (audioBase64) {
        metaRef.set({
          turnsUsed: admin.firestore.FieldValue.increment(1),
          lastTurnAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true }).catch(() => {});
        _logTurnToFirestore(uid, sessionId, userTranscript, assistantText).catch(() => {});
      }
    }

    return res.status(200).json({
      userTranscript,
      assistantText,
      audioBase64: responseAudioB64,
      mimeType: responseMimeType,
      provider: activeTtsProvider === '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch',
      sttEngine: activeSttProvider,
      llmEngine: activeLlmProvider,
      ttsEngine: activeTtsProvider,
      activeLanguage,
    });
  } catch (err) {
    if (uid && voiceReservation) {
      await rollbackMeteredUsage(uid, voiceReservation, 'Voice turn processing error').catch(() => {});
    } else if (uid && turnCreditReserved > 0) {
      await refundCredits(uid, turnCreditReserved, 'Voice turn processing error').catch(() => {});
    }
    const status = err.status || 500;
    console.error('[voiceTutorQuery] Error:', err.message);
    if (isStreaming) {
      return writeSseError(status, err.message || 'Voice processing error', err.code || 'voice_error');
    }
    return res.status(status).json({ error: err.message || 'Voice processing error' });
  }
});

// ── INTERNAL ORCHESTRATION HELPERS ───────────────────────────────────────────

async function _runSttWithFailover({ audioBase64, mimeType, language, config, secrets, signal }) {
  const primary = config.default_stt_provider === 'whisper' ? 'whisper' : 'gemini';
  const secondary = primary === 'whisper' ? 'gemini' : 'whisper';
  const order = config.stt_auto_failover !== false ? [primary, secondary] : [primary];

  const errors = [];
  for (let i = 0; i < order.length; i++) {
    const prov = order[i];
    try {
      let transcript = '';
      if (prov === 'whisper') {
        transcript = await transcribeWithWhisper({
          audioBase64,
          mimeType,
          language,
          model: config.whisper_model || 'gpt-4o-mini-transcribe',
          apiKey: secrets.openai,
          signal,
        });
      } else {
        transcript = await transcribeWithGemini({
          audioBase64,
          mimeType,
          language,
          model: config.gemini_stt_model || 'gemini-2.5-flash',
          apiKey: secrets.gemini,
          signal,
        });
      }
      if (i > 0) {
        admin.firestore().collection('ai_logs').add({
          function: 'voiceTutorQuery',
          step: 'stt_failover',
          from: order[0],
          to: prov,
          reason: errors.join(' | ').slice(0, 240),
          timestamp: new Date().toISOString(),
        }).catch(() => {});
      }
      return { transcript, providerUsed: prov };
    } catch (e) {
      errors.push(`${prov}: ${e.message}`);
    }
  }
  throw new Error(`All configured STT engines failed (${errors.join('; ')})`);
}

async function _runLlmStreamWithFailover({ systemPrompt, chatHistory, userTranscript, config, secrets, signal, onToken }) {
  const primary = config.default_llm_provider === 'openai' ? 'openai' : 'gemini';
  const secondary = primary === 'openai' ? 'gemini' : 'openai';
  const order = [primary, secondary];

  const errors = [];
  for (let i = 0; i < order.length; i++) {
    const prov = order[i];
    try {
      if (prov === 'gemini' && secrets.gemini) {
        await streamGeminiTextTurn({
          systemPrompt,
          chatHistory,
          userText: userTranscript,
          model: config.gemini_llm_model || 'gemini-2.5-flash',
          maxOutputTokens: config.max_output_tokens || 200,
          apiKey: secrets.gemini,
          signal,
          onToken,
        });
        return 'gemini';
      }
      if (prov === 'openai' && secrets.openai) {
        const openai = new OpenAI({ apiKey: secrets.openai });
        const messages = [{ role: 'system', content: systemPrompt }];
        for (const msg of (chatHistory || []).slice(-8)) {
          if (msg?.role && msg?.text) {
            messages.push({ role: msg.role === 'model' ? 'assistant' : msg.role, content: String(msg.text) });
          }
        }
        messages.push({ role: 'user', content: userTranscript || 'Hello' });

        const streamObj = await openai.chat.completions.create({
          model: config.openai_llm_model || 'gpt-4o-mini',
          messages,
          temperature: 0.65,
          max_tokens: config.max_output_tokens || 200,
          stream: true,
        }, { signal });

        for await (const part of streamObj) {
          if (signal?.aborted) break;
          const delta = part.choices?.[0]?.delta?.content || '';
          if (delta) onToken(delta);
        }
        return 'openai';
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      errors.push(`${prov}: ${e.message}`);
    }
  }
  throw new Error(`All configured LLM engines failed (${errors.join('; ')})`);
}

function _detectLanguageSwitchIntent(text) {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  const patterns = [
    { lang: 'yo', regex: /\b(speak|explain|talk|switch|teach|translate|reply|answer|say|continue|use)\b.*?\b(yoruba|yorùbá)\b|\b(in\s+yoruba|in\s+yorùbá)\b|\bsọ\s+(ni|ní)\s+yor[uù]b[aá]\b|\bṣàlàyé\s+(ni|ní)\s+yor[uù]b[aá]\b/i },
    { lang: 'ha', regex: /\b(speak|explain|talk|switch|teach|translate|reply|answer|say|continue|use)\b.*?\b(hausa)\b|\b(in\s+hausa)\b|\b(yi\s+)?magana\s+da\s+hausa\b|\bbayani\s+da\s+hausa\b/i },
    { lang: 'ig', regex: /\b(speak|explain|talk|switch|teach|translate|reply|answer|say|continue|use)\b.*?\b(igbo|ìgbò)\b|\b(in\s+igbo|in\s+ìgbò)\b|\bsụọ\s+(asụsụ\s+)?igbo\b|\bkọwaa\s+n['’]asụsụ\s+igbo\b/i },
    { lang: 'pidgin', regex: /\b(speak|explain|talk|switch|teach|translate|reply|answer|say|continue|use)\b.*?\b(pidgin|naija|broken)\b|\b(in\s+pidgin|for\s+pidgin)\b|\btalk\s+pidgin\b|\bbreak\s+am\s+down\s+(for|in)\s+pidgin\b/i },
    { lang: 'en', regex: /\b(speak|explain|talk|switch|teach|translate|reply|answer|say|continue|use)\b.*?\b(english)\b|\b(back\s+to\s+english|in\s+english)\b/i },
  ];
  for (const p of patterns) {
    if (p.regex.test(lower)) return p.lang;
  }
  return null;
}

function _extractSentence(buffer, minLength = 22) {
  if (!buffer || buffer.length < minLength) return null;
  const regex = /([.!?]+)(?:\s+|$|\n)/g;
  let match;
  while ((match = regex.exec(buffer)) !== null) {
    const endIdx = match.index + match[1].length;
    const candidate = buffer.substring(0, endIdx).trim();
    if (candidate.length < minLength) continue;
    if (/\b(?:Mr|Mrs|Ms|Dr|Prof|St|e\.g|i\.e|vs|Fig|No|Eq)\.$/.test(candidate)) continue;
    if (/\d\.$/.test(candidate) && buffer[endIdx] && /\d/.test(buffer[endIdx])) continue;
    return {
      sentence: candidate,
      remainder: buffer.substring(endIdx).trim(),
    };
  }
  return null;
}

function _splitTextIntoSentences(text) {
  if (!text) return [];
  const list = [];
  let remaining = text.trim();
  while (remaining.length > 0) {
    const res = _extractSentence(remaining, 18);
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

async function _logTurnToFirestore(uid, sessionId, userTranscript, assistantText) {
  try {
    const msgCol = admin.firestore().collection(`users/${uid}/tutor_sessions/${sessionId}/messages`);
    if (userTranscript) {
      await msgCol.add({
        role: 'user',
        sender: 'user',
        text: userTranscript,
        content: userTranscript,
        type: 'voice',
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    if (assistantText) {
      await msgCol.add({
        role: 'assistant',
        sender: 'ai',
        text: assistantText,
        content: assistantText,
        type: 'voice',
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  } catch (e) {
    console.warn('[voiceTutorQuery] Firestore log warning:', e.message);
  }
}
