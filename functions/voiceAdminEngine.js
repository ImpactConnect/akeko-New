const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const {
  DEFAULT_VOICE_CONFIG,
  DEFAULT_VOICE_PROMPT,
  DEFAULT_SPITCH_VOICES,
  DEFAULT_JALINGO_VOICES,
  clearSecretsCache,
  maskSecret,
  resolveVoiceSecrets,
  loadUnifiedVoiceConfig,
  synthesizeWithSpitch,
  synthesizeWith9jaLingo,
} = require('./utils/voiceEngineUtils');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

async function assertAdminCaller(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in as an Admin to manage Voice AI settings.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token || {};
  if (token.admin === true || token.role === 'admin' || token.role === 'super_admin') {
    return uid;
  }
  const userSnap = await admin.firestore().doc(`users/${uid}`).get();
  const role = String(userSnap.exists ? (userSnap.data()?.role || '') : '').toLowerCase();
  if (['admin', 'super_admin', 'superadmin', 'owner'].includes(role)) {
    return uid;
  }
  const adminDoc = await admin.firestore().doc(`admins/${uid}`).get();
  if (adminDoc.exists) {
    return uid;
  }
  throw new HttpsError('permission-denied', 'Admin privileges are required.');
}

exports.manageVoiceEngineConfig = onCall({
  timeoutSeconds: 60,
  memory: '256MiB',
  secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
}, async (request) => {
  const adminUid = await assertAdminCaller(request);
  const data = request.data || {};
  const action = String(data.action || 'getConfig');
  const db = admin.firestore();

  // ── 1. GET CONFIG + MASKED SECRETS + TELEMETRY ───────────────────────────
  if (action === 'getConfig') {
    const [{ config, promptTemplate }, secretsInfo] = await Promise.all([
      loadUnifiedVoiceConfig(),
      resolveVoiceSecrets(true),
    ]);

    // Summarize recent voice telemetry from ai_logs (best-effort)
    let telemetry = {
      totalVoiceEvents: 0,
      sttFailovers: 0,
      ttsFailovers: 0,
      cacheHits: 0,
      recentLogs: [],
    };
    try {
      const logSnap = await db.collection('ai_logs')
        .where('function', '==', 'voiceTutorQuery')
        .limit(40)
        .get();
      const rows = [];
      logSnap.forEach((doc) => {
        const d = doc.data() || {};
        rows.push({ id: doc.id, ...d });
        if (String(d.step || '').includes('stt_failover')) telemetry.sttFailovers++;
        if (String(d.step || '').includes('tts_failover')) telemetry.ttsFailovers++;
        if (d.cached === true) telemetry.cacheHits++;
      });
      rows.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
      telemetry.totalVoiceEvents = rows.length;
      telemetry.recentLogs = rows.slice(0, 12);
    } catch (_) {}

    let cacheCount = 0;
    try {
      const countAgg = await db.collection('tts_cache').count().get();
      cacheCount = countAgg.data().count || 0;
    } catch (_) {}

    return {
      ok: true,
      config,
      promptTemplate,
      secretStatus: {
        openai: { configured: Boolean(secretsInfo.keys.openai), source: secretsInfo.sources.openai, masked: maskSecret(secretsInfo.keys.openai) },
        gemini: { configured: Boolean(secretsInfo.keys.gemini), source: secretsInfo.sources.gemini, masked: maskSecret(secretsInfo.keys.gemini) },
        spitch: { configured: Boolean(secretsInfo.keys.spitch), source: secretsInfo.sources.spitch, masked: maskSecret(secretsInfo.keys.spitch) },
        jalingo: { configured: Boolean(secretsInfo.keys.jalingo), source: secretsInfo.sources.jalingo, masked: maskSecret(secretsInfo.keys.jalingo) },
      },
      telemetry: { ...telemetry, cacheCount },
    };
  }

  // ── 2. SAVE CONFIG + VAULT KEYS + SCRUB LEGACY PLAINTEXT KEYS ────────────
  if (action === 'saveConfig') {
    const incoming = data.config || {};
    const defaultStt = incoming.default_stt_provider === 'whisper' ? 'whisper' : 'gemini';
    const defaultLlm = incoming.default_llm_provider === 'openai' ? 'openai' : 'gemini';
    const defaultTts = incoming.default_tts_provider === '9jalingo' ? '9jalingo' : 'spitch';

    const cleanConfig = {
      voice_mode_enabled: incoming.voice_mode_enabled !== false,
      default_stt_provider: defaultStt,
      stt_engine: defaultStt, // backwards compatibility with Flutter Admin
      stt_auto_failover: incoming.stt_auto_failover !== false,
      whisper_model: incoming.whisper_model === 'whisper-1' ? 'whisper-1' : 'gpt-4o-mini-transcribe',
      gemini_stt_model: String(incoming.gemini_stt_model || DEFAULT_VOICE_CONFIG.gemini_stt_model).trim(),
      default_llm_provider: defaultLlm,
      llm_engine: defaultLlm,
      gemini_llm_model: String(incoming.gemini_llm_model || DEFAULT_VOICE_CONFIG.gemini_llm_model).trim(),
      openai_llm_model: String(incoming.openai_llm_model || DEFAULT_VOICE_CONFIG.openai_llm_model).trim(),
      default_tts_provider: defaultTts,
      tts_engine: defaultTts,
      active_provider: defaultTts === '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch',
      tts_auto_failover: incoming.tts_auto_failover !== false,
      enable_openai_emergency_tts: incoming.enable_openai_emergency_tts === true,
      enable_spitch_diacritics: incoming.enable_spitch_diacritics !== false,
      spitch_base_url: String(incoming.spitch_base_url || DEFAULT_VOICE_CONFIG.spitch_base_url).trim().replace(/\/+$/, ''),
      jalingo_endpoint: String(incoming.jalingo_endpoint || DEFAULT_VOICE_CONFIG.jalingo_endpoint).trim(),
      spitch_voices: { ...DEFAULT_SPITCH_VOICES, ...(incoming.spitch_voices || {}) },
      jalingo_voices: { ...DEFAULT_JALINGO_VOICES, ...(incoming.jalingo_voices || {}) },
      session_start_credits: Math.max(0, Math.min(20, Number(incoming.session_start_credits ?? DEFAULT_VOICE_CONFIG.session_start_credits))),
      included_turns: Math.max(0, Math.min(50, Number(incoming.included_turns ?? DEFAULT_VOICE_CONFIG.included_turns))),
      per_turn_credits: Math.max(0, Math.min(10, Number(incoming.per_turn_credits ?? DEFAULT_VOICE_CONFIG.per_turn_credits))),
      max_output_tokens: Math.max(100, Math.min(400, Number(incoming.max_output_tokens ?? DEFAULT_VOICE_CONFIG.max_output_tokens))),
      tts_timeout_ms: Math.max(2000, Math.min(12000, Number(incoming.tts_timeout_ms ?? DEFAULT_VOICE_CONFIG.tts_timeout_ms))),
      // Explicitly scrub legacy plaintext keys if they existed on tutor_ai/voice_settings
      openai: admin.firestore.FieldValue.delete(),
      elevenlabs: admin.firestore.FieldValue.delete(),
      yarngpt: admin.firestore.FieldValue.delete(),
      jalingo: admin.firestore.FieldValue.delete(),
      natlas: admin.firestore.FieldValue.delete(),
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    const batch = db.batch();

    // 2a. Canonical admin voice settings (zero raw secrets)
    batch.set(db.doc('tutor_ai/voice_settings'), cleanConfig, { merge: true });

    // 2b. Public sanitized student status doc
    batch.set(db.doc('tutor_ai/public_voice_status'), {
      voice_mode_enabled: cleanConfig.voice_mode_enabled,
      supported_languages: ['en', 'yo', 'ig', 'ha', 'pidgin'],
      session_start_credits: cleanConfig.session_start_credits,
      included_turns: cleanConfig.included_turns,
      per_turn_credits: cleanConfig.per_turn_credits,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    // 2c. Keep Read-Aloud (generateTTS) active provider synced with Admin's TTS choice
    batch.set(db.doc('tutor_ai/tts_model_config/items/active_provider'), {
      provider: defaultTts,
      updatedBy: adminUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    // 2d. Save Voice System Prompt if provided
    if (typeof data.promptTemplate === 'string' && data.promptTemplate.trim().length > 20) {
      batch.set(db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt'), {
        id: 'voice_mode_prompt',
        name: 'Voice Mode System Prompt',
        content: data.promptTemplate.trim(),
        template: data.promptTemplate.trim(),
        updatedBy: adminUid,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    // 2e. Save rotated keys strictly into server-only vault `tutor_ai_secrets/provider_keys`
    const vaultUpdates = {};
    const secretInputs = data.secrets || {};
    const mapFields = {
      openai: 'openai_api_key',
      gemini: 'gemini_api_key',
      spitch: 'spitch_api_key',
      jalingo: 'jalingo_api_key',
    };
    for (const [k, field] of Object.entries(mapFields)) {
      const v = typeof secretInputs[k] === 'string' ? secretInputs[k].trim() : '';
      if (v === '__CLEAR__') {
        vaultUpdates[field] = admin.firestore.FieldValue.delete();
      } else if (v && !v.includes('••••')) {
        vaultUpdates[field] = v;
      }
    }
    if (Object.keys(vaultUpdates).length > 0) {
      vaultUpdates.updatedBy = adminUid;
      vaultUpdates.updatedAt = admin.firestore.FieldValue.serverTimestamp();
      batch.set(db.doc('tutor_ai_secrets/provider_keys'), vaultUpdates, { merge: true });
    }

    await batch.commit();
    clearSecretsCache();

    return { ok: true, saved: true };
  }

  // ── 3. LIVE PROVIDER HEALTH & AUDIO PREVIEW BENCH ────────────────────────
  if (action === 'testProvider') {
    const provider = String(data.provider || '').toLowerCase();
    const language = String(data.language || 'yo').toLowerCase();
    const voice = String(data.voice || 'female_01');
    const sampleText = String(data.text || '').trim() || (
      language === 'yo'
        ? 'Ẹ káabọ̀ sí Akeko Tutor! Báwo ni mo ṣe lè ràn ọ́ lọ́wọ́ lónìí?'
        : language === 'ig'
          ? 'Ndewo na Akeko Tutor! Kedu ka m ga-esi nyere gị aka taa?'
          : language === 'ha'
            ? 'Sannu da zuwa Akeko Tutor! Ta yaya zan taimake ka yau?'
            : language === 'pidgin'
              ? 'How far! Welcome to Akeko Tutor. Which topic you wan make we study today?'
              : 'Welcome to Akeko Tutor! Which topic would you like to master today?'
    );

    const [{ config }, secretsInfo] = await Promise.all([
      loadUnifiedVoiceConfig(),
      resolveVoiceSecrets(true),
    ]);

    const t0 = Date.now();
    try {
      if (provider === 'spitch') {
        const res = await synthesizeWithSpitch({
          text: sampleText,
          language,
          voice,
          apiKey: secretsInfo.keys.spitch,
          baseUrl: config.spitch_base_url,
          configVoices: config.spitch_voices,
          enableDiacritics: config.enable_spitch_diacritics,
          timeoutMs: 8000,
        });
        return {
          ok: true,
          provider: 'spitch',
          latencyMs: Date.now() - t0,
          voiceUsed: res.voiceUsed,
          mimeType: res.mimeType,
          previewAudioBase64: res.audioBase64,
          message: `Spitch TTS succeeded (${res.voiceUsed}, ${Date.now() - t0}ms)`,
        };
      }

      if (provider === '9jalingo') {
        const res = await synthesizeWith9jaLingo({
          text: sampleText,
          language,
          voice,
          apiKey: secretsInfo.keys.jalingo,
          endpoint: config.jalingo_endpoint,
          configVoices: config.jalingo_voices,
          timeoutMs: 8000,
        });
        return {
          ok: true,
          provider: '9jalingo',
          latencyMs: Date.now() - t0,
          voiceUsed: res.voiceUsed,
          mimeType: res.mimeType,
          previewAudioBase64: res.audioBase64,
          message: `9jaLingo TTS succeeded (${res.voiceUsed}, ${Date.now() - t0}ms)`,
        };
      }

      if (provider === 'gemini') {
        if (!secretsInfo.keys.gemini) throw new Error('Gemini API key not configured');
        const fetch = require('node-fetch');
        const model = config.gemini_stt_model || 'gemini-2.5-flash';
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(secretsInfo.keys.gemini)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'Reply with OK in one word.' }] }],
              generationConfig: { maxOutputTokens: 10 },
            }),
          }
        );
        if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}: ${(await resp.text()).slice(0, 150)}`);
        return {
          ok: true,
          provider: 'gemini',
          latencyMs: Date.now() - t0,
          message: `Gemini (${model}) reachable in ${Date.now() - t0}ms`,
        };
      }

      if (provider === 'whisper') {
        if (!secretsInfo.keys.openai) throw new Error('OpenAI API key not configured');
        const fetch = require('node-fetch');
        const resp = await fetch('https://api.openai.com/v1/models/whisper-1', {
          headers: { Authorization: `Bearer ${secretsInfo.keys.openai}` },
        });
        if (!resp.ok) throw new Error(`OpenAI HTTP ${resp.status}: ${(await resp.text()).slice(0, 150)}`);
        return {
          ok: true,
          provider: 'whisper',
          latencyMs: Date.now() - t0,
          message: `OpenAI Whisper (${config.whisper_model}) reachable in ${Date.now() - t0}ms`,
        };
      }

      throw new Error(`Unsupported test provider: ${provider}`);
    } catch (err) {
      return {
        ok: false,
        provider,
        latencyMs: Date.now() - t0,
        message: err.message || 'Provider test failed',
      };
    }
  }

  // ── 4. CLEAR SHARED TTS CACHE ────────────────────────────────────────────
  if (action === 'clearTtsCache') {
    const snap = await db.collection('tts_cache').limit(200).get();
    if (snap.empty) return { ok: true, deleted: 0 };
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return { ok: true, deleted: snap.size };
  }

  throw new HttpsError('invalid-argument', `Unknown action: ${action}`);
});
