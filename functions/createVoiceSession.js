const functions = require('firebase-functions');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');

// Declare secrets — these are the API keys stored in Firebase Secret Manager
const ELEVENLABS_API_KEY = defineSecret('ELEVENLABS_API_KEY');
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');

/**
 * createVoiceSession — Creates a real-time voice conversation session.
 *
 * Reads the active provider from Firestore (tutor_ai/voice_settings),
 * uses the API keys stored there (or falls back to Firebase secrets),
 * creates a session with ElevenLabs or OpenAI, and returns a client token.
 *
 * The Flutter app then connects directly to ElevenLabs/OpenAI via WebSocket
 * using this token — audio never goes through Firebase Storage.
 *
 * POST /createVoiceSession
 * Body: { uid, sessionId, language, subject, topic, level }
 * Response: {
 *   provider: 'elevenlabs' | 'openai',
 *   // ElevenLabs:
 *   conversation_url: 'wss://api.elevenlabs.io/v1/convai/conversation?agent_id=...',
 *   signed_url: '...',  // signed URL with auth token embedded
 *   // OpenAI:
 *   client_secret: '...',  // ephemeral token
 *   model: '...',
 * }
 */
exports.createVoiceSession = functions.https.onRequest({
  secrets: [ELEVENLABS_API_KEY, OPENAI_API_KEY],
  timeoutSeconds: 30,
  memory: '256MB',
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
    const { uid, sessionId, language, subject, topic, level } = data;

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

    // ── 2. Deduct 1 AI credit ───────────────────────────────────────────────
    try {
      const { checkAndDeductCredits } = require('./utils/creditHandler');
      await checkAndDeductCredits(uid, 1);
    } catch (creditErr) {
      if (creditErr.code === 'resource-exhausted') {
        return res.status(402).json({ error: creditErr.message, code: 'resource-exhausted' });
      }
      throw creditErr;
    }

    // ── 3. Load voice settings from Firestore ───────────────────────────────
    const voiceSettingsSnap = await db.doc('tutor_ai/voice_settings').get();
    const voiceSettings = voiceSettingsSnap.exists ? voiceSettingsSnap.data() : {};

    const activeProvider = voiceSettings?.active_provider || 'elevenlabs';
    const voiceModeEnabled = voiceSettings?.voice_mode_enabled !== false;

    if (!voiceModeEnabled) {
      return res.status(403).json({ error: 'Voice mode is currently disabled by admin', code: 'voice_disabled' });
    }

    // ── 4. Load tutor system prompt from Firestore ──────────────────────────
    let systemPrompt = `You are an expert AI tutor helping a student with ${subject || 'their studies'} at ${level || 'secondary'} level.
Topic: ${topic || 'General'}.
Language: ${language || 'English'}.

VOICE MODE RULES (strictly follow these):
- Keep all responses SHORT: 2-4 sentences maximum.
- Speak conversationally, as if talking to a student face-to-face.
- Do NOT use bullet points, numbered lists, markdown, or code blocks.
- Do NOT say "Certainly!" or similar filler phrases.
- Ask ONE follow-up question at the end of your response to check understanding.
- If the student speaks in Yoruba, Igbo, or Hausa, respond in that same language.
- Be encouraging and patient.`;

    try {
      const promptDoc = await db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').get();
      if (promptDoc.exists) {
        let p = promptDoc.data()?.content || promptDoc.data()?.template || '';
        if (p) {
          p = p.replace('{{subject}}', subject || 'studies')
               .replace('{{level}}', level || 'secondary')
               .replace('{{topic}}', topic || 'General')
               .replace('{{language}}', language || 'English');
          systemPrompt = p;
        }
      }
    } catch (_) { /* use default prompt */ }

    // ── 5. Create session with active provider ─────────────────────────────

    if (activeProvider === 'elevenlabs') {
      return await _createElevenLabsSession(res, voiceSettings, systemPrompt, uid, sessionId, language);
    } else if (activeProvider === 'openai') {
      return await _createOpenAISession(res, voiceSettings, systemPrompt, language);
    } else {
      return res.status(400).json({ error: `Unknown provider: ${activeProvider}` });
    }

  } catch (e) {
    console.error('[createVoiceSession] error:', e);
    return res.status(500).json({ error: e.message || 'Internal server error' });
  }
});

// ── ElevenLabs Session ──────────────────────────────────────────────────────

async function _createElevenLabsSession(res, voiceSettings, systemPrompt, uid, sessionId, language) {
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
    // Request a signed WebSocket URL from ElevenLabs
    // This embeds auth into the URL so the client doesn't need the API key
    const fetch = require('node-fetch');
    const signedUrlResp = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get_signed_url?agent_id=${encodeURIComponent(agentId)}`,
      {
        method: 'GET',
        headers: {
          'xi-api-key': apiKey,
        },
      }
    );

    if (!signedUrlResp.ok) {
      const errBody = await signedUrlResp.text();
      console.error('[createVoiceSession] ElevenLabs signed URL error:', signedUrlResp.status, errBody);
      return res.status(502).json({
        error: `ElevenLabs API error: ${signedUrlResp.status}. Check your Agent ID and API key.`,
        code: 'elevenlabs_error',
      });
    }

    const signedData = await signedUrlResp.json();
    const signedUrl = signedData.signed_url;

    if (!signedUrl) {
      return res.status(502).json({ error: 'ElevenLabs did not return a signed URL', code: 'elevenlabs_error' });
    }

    return res.status(200).json({
      provider: 'elevenlabs',
      signed_url: signedUrl,         // wss://... with auth embedded
      agent_id: agentId,
      model: elSettings.model || 'eleven_flash_v2_5',
      stt_model: elSettings.stt_model || 'scribe_v1',
      language: language || 'en',
    });

  } catch (e) {
    console.error('[createVoiceSession] ElevenLabs fetch error:', e);
    return res.status(502).json({ error: `Failed to reach ElevenLabs: ${e.message}`, code: 'elevenlabs_error' });
  }
}

// ── OpenAI Realtime Session ─────────────────────────────────────────────────

async function _createOpenAISession(res, voiceSettings, systemPrompt, language) {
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
    const sessionResp = await fetch('https://api.openai.com/v1/realtime/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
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
        error: `OpenAI API error: ${sessionResp.status}. Check your API key and model access.`,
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
      model,
      voice,
      language: language || 'en',
    });

  } catch (e) {
    console.error('[createVoiceSession] OpenAI fetch error:', e);
    return res.status(502).json({ error: `Failed to reach OpenAI: ${e.message}`, code: 'openai_error' });
  }
}
