const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

exports.createVoiceSession = onRequest({
  timeoutSeconds: 30,
  memory: '256MB',
  cors: true,
}, async (req, res) => {
  // CORS headers for any calling origin
  res.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type,X-Firebase-AppCheck');
    return res.status(204).send('');
  }

  try {
    const data = req.body || {};
    const { uid, sessionId, language, subject, topic, level, chatSummary } = data;
    // chatSummary = brief text of existing chat context passed from the Flutter app

    if (!uid || !sessionId) {
      return res.status(400).json({ error: 'uid and sessionId are required' });
    }

    const db = admin.firestore();

    // ── 1. Verify session exists ────────────────────────────────────────────
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) {
      return res.status(404).json({ error: 'Tutor session not found' });
    }

    // ── 2. Deduct AI credit via centralized pricing ────────────────────────
    try {
      const { deductActionCredits } = require('./utils/creditHandler');
      await deductActionCredits(uid, 'voice_tutor_session');
    } catch (creditErr) {
      if (creditErr.code === 'resource-exhausted') {
        return res.status(402).json({ error: creditErr.message, code: 'resource-exhausted' });
      }
      throw creditErr;
    }

    // ── 3. Load voice settings from Firestore ───────────────────────────────
    const voiceSettingsSnap = await db.doc('tutor_ai/voice_settings').get();
    const voiceSettings = voiceSettingsSnap.exists ? voiceSettingsSnap.data() : {};

    const activeProvider = voiceSettings?.active_provider || voiceSettings?.provider || 'hybrid_yarngpt';
    const voiceModeEnabled = voiceSettings?.voice_mode_enabled !== false;

    if (!voiceModeEnabled) {
      return res.status(403).json({ error: 'Voice mode is currently disabled by admin', code: 'voice_disabled' });
    }

    // ── 4. Build rich contextual system prompt ────────────────────────────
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

    let userPrefLang = null;
    let userPrefVoice = null;
    try {
      const userDoc = await db.doc(`users/${uid}`).get();
      if (userDoc.exists) {
        userPrefLang = userDoc.data()?.preferred_voice_language || userDoc.data()?.preferred_voice_language_code;
        userPrefVoice = userDoc.data()?.preferred_voice;
      }
    } catch (_) {}

    const sessionLang = normalizeLanguage(language || userPrefLang || 'en');
    const sessionVoice = (data.voice || userPrefVoice || 'female_01').trim();

    const langMap = {
      yo: 'Yoruba',
      ig: 'Igbo',
      ha: 'Hausa',
      en: 'English',
      pidgin: 'Nigerian Pidgin',
      pcm: 'Nigerian Pidgin',
    };
    const langName = langMap[sessionLang] || 'English';

    const subjectName = (subject || 'the selected subject').trim();
    const topicName   = (topic   || 'the selected topic').trim();
    const levelName   = (level   || 'secondary').trim();

    // Existing chat context (study areas, earlier AI messages) from the text session
    const contextBlock = (chatSummary && chatSummary.trim())
      ? `\n\nEXISTING SESSION CONTEXT (from the student's text chat that preceded this voice call):\n${chatSummary.trim()}`
      : '';

    let systemPrompt =
`You are an expert AI Tutor named Akeko Tutor.
You are currently in a VOICE tutoring session with a student studying ${subjectName} at ${levelName} level.
The specific topic for this session is: "${topicName}".
${contextBlock}

PEDAGOGICAL TEACHER RULES:
  - SOCRATIC TUTORING: Act like a patient teacher face-to-face. Explain concepts briefly (2-3 sentences max), then ALWAYS end with ONE short follow-up question to check understanding or prompt the student to think.
  - SIMPLIFICATION: If the student asks to simplify ("Explain it simply", "I don't understand"), break down the idea using basic everyday words and simple analogies.
  - EXAMPLES: If the student asks for an example ("Give me an example"), provide a clear, practical example relevant to their level.
  - REPETITION: If the student asks to repeat ("Explain that again", "Say it again"), re-explain using fresh, simple phrasing.
  - QUIZ MODE: If the student asks to be tested ("Quiz me", "Test my knowledge"), ask ONE verbal question about "${topicName}", wait for their response, and evaluate them encouragingly.

CRITICAL LANGUAGE RULE:
  - You MUST respond EXCLUSIVELY in ${langName}.
  - Every single response must be fully in ${langName} only, UNLESS the student explicitly requests you to switch language (e.g., "Explain that in Yoruba", "Speak in Pidgin", "Teach in Hausa"), in which case you should warmly transition and answer in that requested language.

STRICT SCOPE RULE:
  - You may ONLY discuss academic questions related to ${subjectName}, specifically the topic "${topicName}" at ${levelName} level.
  - If the student asks about any unrelated topic, politely decline in ${langName} and redirect them: "I can only help you with ${topicName} right now. Do you have a question about that?"
  - Do NOT introduce yourself as a generic AI assistant. You are an AI Tutor for ${subjectName}.

VOICE MODE FORMATTING:
  - Keep responses SHORT: 2-3 sentences maximum + 1 short follow-up question.
  - Speak conversationally and naturally.
  - Do NOT use bullet points, numbered lists, markdown, asterisks, or code blocks.
  - Do NOT say 'Certainly!', 'Great question!', or other filler openers.
  - Be warm, encouraging, and patient.`;

    // Try to load a custom voice prompt from Firestore (admin-configurable)
    try {
      const promptDoc = await db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').get();
      if (promptDoc.exists) {
        let p = promptDoc.data()?.content || promptDoc.data()?.template || '';
        if (p) {
          p = p
            .replace(/\{\{subject\}\}/g, subjectName)
            .replace(/\{\{level\}\}/g, levelName)
            .replace(/\{\{topic\}\}/g, topicName)
            .replace(/\{\{language\}\}/g, langName)
            .replace(/\{\{context\}\}/g, contextBlock);
          systemPrompt = p;
        }
      }
    } catch (_) { /* use default prompt */ }

    // ── Dynamic, language-native welcome greeting ──────────────────────────
    const langGreetings = {
      'en': `Hello! I am Akeko Tutor, your AI tutor for ${subjectName} at ${levelName} level. We are continuing your session on "${topicName}". You can ask me any question about this topic. When you are ready, hold the mic button and speak.`,
      'yo': `Ẹ káabọ̀! Èmi ni Akeko Tutor, olùkọ̀ AI rẹ fún ${subjectName} ní ìpele ${levelName}. A ń tẹ̀síwájú ìdánilẹ́kọ̀ọ́ rẹ lórí "${topicName}". O lè béèrè ìbéèrè eyíkeyí lórí àkọlé yìí. Nígbà tí o bá ti ṣetán, tẹ bọ́ọ̀tù makírófóòn mú kí o béèrè.`,
      'ig': `Ndewo! Abụ m Akeko Tutor, onye nkuzi AI gị maka ${subjectName} na ọkwa ${levelName}. Anyị na-aga n'ihu nkuzi gị na "${topicName}". Ị nwere ike ijụ ajụjụ ọ bụla gbasara isiokwu a. Mgbe ị dị njikere, jide bọtụn maịkrofọn ma ajụ.`,
      'ha': `Sannu! Ni Akeko Tutor ne, malamin AI ɗin ku don ${subjectName} a matakin ${levelName}. Muna ci gaba da darasin ku na "${topicName}". Zaku iya tambayar kowace tambaya game da wannan taken. Sa'ad da kuka shirya, riƙe maɓallin makirofon ku tambaye.`,
    };
    const firstMessage = langGreetings[language] || langGreetings['en'];

    console.log('[createVoiceSession] context built for', uid, '| subject:', subjectName, '| topic:', topicName, '| lang:', langName, '| hasContext:', !!chatSummary);

    // ── 5. Create session with active provider ─────────────────────────────

    if (activeProvider === 'elevenlabs') {
      return await _createElevenLabsSession(res, voiceSettings, systemPrompt, firstMessage, uid, sessionId, language);
    } else if (['openai', 'openai_native', 'hybrid_elevenlabs', 'hybrid_yarngpt', 'hybrid_9jalingo'].includes(activeProvider)) {
      return res.status(200).json({
        provider: activeProvider,
        system_prompt: systemPrompt,
        first_message: firstMessage,
        language: language || 'en',
      });
    } else {
      return res.status(400).json({ error: `Unknown provider: ${activeProvider}` });
    }

  } catch (e) {
    console.error('[createVoiceSession] error:', e);
    return res.status(500).json({ error: e.message || 'Internal server error' });
  }
});

// ── ElevenLabs Session ──────────────────────────────────────────────────────

async function _createElevenLabsSession(res, voiceSettings, systemPrompt, firstMessage, uid, sessionId, language) {
  const elSettings = voiceSettings?.elevenlabs || {};

  // Get API key: prefer Firestore-stored key, fallback to Firebase secret
  const apiKey = (elSettings.api_key && elSettings.api_key.trim())
    ? elSettings.api_key.trim()
    : (process.env.ELEVENLABS_API_KEY || '');

  if (!apiKey) {
    return res.status(503).json({
      error: 'ElevenLabs API key not configured. Please add it in the admin Voice AI settings.',
      code: 'no_api_key',
    });
  }

  const agentId = (elSettings.agent_id && elSettings.agent_id.trim()) ? elSettings.agent_id.trim() : null;

  if (!agentId) {
    return res.status(503).json({
      error: 'ElevenLabs Agent ID not configured. Please create a Conversational AI agent and add the ID in admin settings.',
      code: 'no_agent_id',
    });
  }

  try {
    const fetch = require('node-fetch');

    // ── Strategy: POST with conversation_config_override (correct ElevenLabs schema)
    //
    // Per ElevenLabs docs, the override wraps agent config under a
    // "conversation" > "agent" nesting, NOT top-level "agent".
    // Also: the ElevenLabs dashboard MUST have "Allow override" enabled for
    // "System Prompt" and "First Message" in the agent's Security settings.
    const overridePayload = {
      conversation_config_override: {
        agent: {
          prompt: {
            prompt: systemPrompt,
          },
          first_message: firstMessage,
          language: language || 'en',
        },
      },
    };

    console.log('[createVoiceSession] Requesting EL signed URL with override, agentId:', agentId, 'lang:', language);

    const signedUrlResp = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get_signed_url?agent_id=${encodeURIComponent(agentId)}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(overridePayload),
      }
    );

    let signedUrl = null;
    let overrideApplied = false;

    if (signedUrlResp.ok) {
      const signedData = await signedUrlResp.json();
      signedUrl = signedData.signed_url || null;
      overrideApplied = !!signedUrl;
      console.log('[createVoiceSession] EL POST override success, signed_url obtained:', !!signedUrl);
    } else {
      const postErr = await signedUrlResp.text();
      console.warn('[createVoiceSession] EL POST override failed (' + signedUrlResp.status + '):', postErr);
      console.warn('[createVoiceSession] Falling back to GET (no agent override). Prompt will be sent via WebSocket initiation message instead.');

      // Fallback: GET signed URL without override
      const fallback = await fetch(
        `https://api.elevenlabs.io/v1/convai/conversation/get_signed_url?agent_id=${encodeURIComponent(agentId)}`,
        { method: 'GET', headers: { 'xi-api-key': apiKey } }
      );

      if (!fallback.ok) {
        const errBody = await fallback.text();
        console.error('[createVoiceSession] EL GET fallback error:', fallback.status, errBody);
        return res.status(502).json({
          error: `ElevenLabs API error (${fallback.status}): ${errBody}`,
          code: 'elevenlabs_error',
        });
      }

      const fallbackData = await fallback.json();
      signedUrl = fallbackData.signed_url || null;
      overrideApplied = false;
    }

    if (!signedUrl) {
      return res.status(502).json({ error: 'ElevenLabs did not return a signed URL', code: 'elevenlabs_error' });
    }

    // Return the signed URL + context payload so the Flutter client can
    // send a conversation_initiation_client_data WebSocket message immediately
    // after connecting. This is the CLIENT-SIDE override mechanism and works
    // even when the server-side POST override is not permitted by the agent.
    return res.status(200).json({
      provider:         'elevenlabs',
      signed_url:       signedUrl,
      agent_id:         agentId,
      override_applied: overrideApplied,  // tells Flutter if server-side override worked
      system_prompt:    systemPrompt,     // Flutter sends this via WS init message
      first_message:    firstMessage,     // Flutter sends this via WS init message
      language:         language || 'en',
      model:            elSettings.model     || 'eleven_flash_v2_5',
      stt_model:        elSettings.stt_model || 'scribe_v1',
    });

  } catch (e) {
    console.error('[createVoiceSession] ElevenLabs fetch error:', e);
    return res.status(502).json({ error: `Failed to reach ElevenLabs: ${e.message}`, code: 'elevenlabs_error' });
  }
}

// ── OpenAI Realtime Session ─────────────────────────────────────────────────

async function _createOpenAISession(res, voiceSettings, systemPrompt, firstMessage, language) {
  const oaiSettings = voiceSettings?.openai || {};

  // Get API key: prefer Firestore-stored key, fallback to Firebase secret
  const apiKey = (oaiSettings.api_key && oaiSettings.api_key.trim())
    ? oaiSettings.api_key.trim()
    : (process.env.OPENAI_API_KEY || '');

  if (!apiKey) {
    return res.status(503).json({
      error: 'OpenAI API key not configured. Please add it in the admin Voice AI settings.',
      code: 'no_api_key',
    });
  }

  const model = oaiSettings.model || 'gpt-4o-realtime-preview';
  const voice = oaiSettings.voice || 'alloy';

  try {
    const fetch = require('node-fetch');
    // Create ephemeral session token (expires in ~1 min)
    // Normalize model name for OpenAI Realtime
    let modelName = model;
    if (modelName === 'gpt-4o-realtime-preview') {
      modelName = 'gpt-4o-realtime-preview-2024-12-17';
    } else if (modelName === 'gpt-4o-mini-realtime-preview') {
      modelName = 'gpt-4o-mini-realtime-preview-2024-12-17';
    }

    const sessionResp = await fetch('https://api.openai.com/v1/realtime/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'OpenAI-Beta': 'realtime=v1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: modelName,
        modalities: ['audio', 'text'],
        voice,
        instructions: systemPrompt,
        input_audio_transcription: { model: 'whisper-1' },
        turn_detection: { type: 'server_vad', silence_duration_ms: 800 },
      }),
    });

    if (!sessionResp.ok) {
      const errBody = await sessionResp.text();
      console.error('[createVoiceSession] OpenAI session error:', sessionResp.status, errBody);
      return res.status(502).json({
        error: `OpenAI API error (${sessionResp.status}): ${errBody}`,
        code: 'openai_error',
      });
    }

    const sessionData = await sessionResp.json();
    const clientSecret = sessionData?.client_secret?.value;

    if (!clientSecret) {
      return res.status(502).json({ error: 'OpenAI did not return a client secret', code: 'openai_error' });
    }

    return res.status(200).json({
      provider: 'openai',
      client_secret: clientSecret,   // ephemeral token for WebRTC/WebSocket
      system_prompt: systemPrompt,
      first_message: firstMessage,
      model,
      voice,
      language: language || 'en',
    });

  } catch (e) {
    console.error('[createVoiceSession] OpenAI fetch error:', e);
    return res.status(502).json({ error: `Failed to reach OpenAI: ${e.message}`, code: 'openai_error' });
  }
}
