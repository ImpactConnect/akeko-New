const admin = require('firebase-admin');
const fetch = require('node-fetch');
const {
  generateTTSCacheKey,
  getCachedTTSAudioBase64,
  saveSharedTTSCacheBuffer,
} = require('../ttsCache');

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

const DEFAULT_SPITCH_VOICES = {
  en: { female: 'remi', male: 'jude' },
  yo: { female: 'sade', male: 'segun' },
  ig: { female: 'ngozi', male: 'obinna' },
  ha: { female: 'amina', male: 'hasan' },
  pidgin: { female: 'remi', male: 'jude' },
};

const DEFAULT_JALINGO_VOICES = {
  en: { female: 'Blessing', male: 'Osas' },
  yo: { female: 'Funke', male: 'Tunde' },
  ig: { female: 'Chidinma', male: 'Emeka' },
  ha: { female: 'Amina', male: 'Musa' },
  pidgin: { female: 'Blessing', male: 'Osas' },
};

const DEFAULT_VOICE_PROMPT = `You are Akeko Tutor, a warm, patient Nigerian AI Tutor teaching {{subject}} at {{level}} level.
Topic: "{{topic}}".
Target Language: {{language}}.
{{context}}

PEDAGOGICAL RULES:
- Teach conversationally like a real face-to-face tutor in 2 to 3 short spoken sentences, then end with ONE brief comprehension question.
- When explaining in Yoruba, Igbo, Hausa, or Nigerian Pidgin, keep core exam technical terms (like photosynthesis, quadratic equation, electrolysis) in English while explaining clearly in {{language}}.
- If writing Yoruba, ALWAYS include accurate Yoruba tone marks and subdots (ẹ, ọ, ṣ, á, à, é, è, ó, ò). If writing Igbo, ALWAYS include proper subdots (ị, ọ, ụ, ṅ).
- If the student asks for simplification, an example, repetition, or a quick quiz question, respond directly in that mode.
- Stay strictly within {{subject}} and "{{topic}}".

VOICE FORMATTING RULES:
- Keep every answer SHORT (maximum 55 words, 2–3 spoken sentences + 1 short follow-up question).
- Never use bullet points, numbered lists, Markdown symbols (*, #, \`\`\`), or raw LaTeX. Speak equations in plain words (e.g., "x squared" instead of "x^2").
- Never start with filler phrases like "Certainly!" or "Great question!".`;

const DEFAULT_VOICE_CONFIG = {
  voice_mode_enabled: true,
  default_stt_provider: 'gemini', // 'gemini' | 'whisper'
  stt_auto_failover: true,
  whisper_model: 'gpt-4o-mini-transcribe', // 'whisper-1' | 'gpt-4o-mini-transcribe'
  gemini_stt_model: 'gemini-2.5-flash',
  default_llm_provider: 'gemini', // 'gemini' | 'openai'
  gemini_llm_model: 'gemini-2.5-flash',
  openai_llm_model: 'gpt-4o-mini',
  default_tts_provider: 'spitch', // 'spitch' | '9jalingo'
  tts_auto_failover: true,
  enable_openai_emergency_tts: false,
  enable_spitch_diacritics: true,
  spitch_base_url: 'https://api.spitch.app',
  jalingo_endpoint: 'https://api.9jalingo.com/v1/tts',
  spitch_voices: DEFAULT_SPITCH_VOICES,
  jalingo_voices: DEFAULT_JALINGO_VOICES,
  session_start_credits: 2,
  included_turns: 3,
  per_turn_credits: 1,
  max_output_tokens: 200,
  tts_timeout_ms: 4500,
};

let _secretsCache = null;
let _secretsCacheTs = 0;
const SECRETS_CACHE_TTL_MS = 60 * 1000;

function clearSecretsCache() {
  _secretsCache = null;
  _secretsCacheTs = 0;
}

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

function getLanguageDisplayName(lang) {
  return LANG_NAMES[normalizeLanguage(lang)] || 'English';
}

function getDefaultGreeting(lang, { subject = 'General Studies', level = 'SS2', topic = 'this topic' } = {}) {
  const norm = normalizeLanguage(lang);
  const greetings = {
    en: `Hello! I am Akeko Tutor for ${subject} at ${level} level. We are studying ${topic}. Tap the mic whenever you are ready to ask a question.`,
    yo: `Ẹ káabọ̀! Èmi ni Akeko Tutor rẹ fún ${subject} ní ìpele ${level}. A ń kọ́ nípa ${topic}. Tẹ bọ́ọ̀tù makírófóòn nígbà tí o bá ṣetán láti béèrè.`,
    ig: `Ndewo! Abụ m Akeko Tutor gị maka ${subject} na ọkwa ${level}. Anyị na-amụ banyere ${topic}. Pịa maịkrofọn mgbe ị dị njikere ịjụ ajụjụ.`,
    ha: `Sannu! Ni Akeko Tutor ne don ${subject} a matakin ${level}. Muna koyon ${topic}. Danna makirofon idan ka shirya yin tambaya.`,
    pidgin: `How far! I be Akeko Tutor, your personal teacher for ${subject} for ${level}. We dey look ${topic} today. Press the mic anytime you ready to ask question.`,
  };
  return greetings[norm] || greetings.en;
}

function isMalePersona(voice) {
  if (!voice || typeof voice !== 'string') return false;
  const v = voice.toLowerCase();
  return v.includes('male') && !v.includes('female')
    || v.includes('man')
    || v.includes('boy')
    || ['segun', 'femi', 'obinna', 'ebuka', 'hasan', 'aliyu', 'jude', 'john', 'henry', 'kingsley', 'tunde', 'emeka', 'musa', 'osas', 'onyx', 'echo'].includes(v);
}

function resolveSpitchVoice(language, voice, configVoices) {
  const norm = normalizeLanguage(language);
  const known = ['sade', 'funmi', 'segun', 'femi', 'ngozi', 'amara', 'obinna', 'ebuka', 'amina', 'zainab', 'hasan', 'aliyu', 'lucy', 'lina', 'kani', 'remi', 'john', 'jude', 'henry', 'kingsley'];
  const direct = typeof voice === 'string' && known.find((v) => v === voice.toLowerCase().trim());
  if (direct) return direct;
  const gender = isMalePersona(voice) ? 'male' : 'female';
  const map = configVoices || DEFAULT_SPITCH_VOICES;
  return map[norm]?.[gender] || DEFAULT_SPITCH_VOICES[norm]?.[gender] || (gender === 'male' ? 'jude' : 'remi');
}

function resolve9jaLingoVoice(language, voice, configVoices) {
  const norm = normalizeLanguage(language);
  const known = ['Funke', 'Tunde', 'Chidinma', 'Emeka', 'Amina', 'Musa', 'Blessing', 'Osas'];
  const direct = typeof voice === 'string' && known.find((v) => v.toLowerCase() === voice.toLowerCase().trim());
  if (direct) return direct;
  const gender = isMalePersona(voice) ? 'male' : 'female';
  const map = configVoices || DEFAULT_JALINGO_VOICES;
  return map[norm]?.[gender] || DEFAULT_JALINGO_VOICES[norm]?.[gender] || (gender === 'male' ? 'Tunde' : 'Funke');
}

function resolveAudioExtension(mimeType = 'audio/webm') {
  const m = String(mimeType || '').toLowerCase();
  if (m.includes('webm')) return { ext: 'webm', cleanMime: 'audio/webm' };
  if (m.includes('ogg') || m.includes('opus')) return { ext: 'ogg', cleanMime: 'audio/ogg' };
  if (m.includes('wav')) return { ext: 'wav', cleanMime: 'audio/wav' };
  if (m.includes('mpeg') || m.includes('mp3')) return { ext: 'mp3', cleanMime: 'audio/mpeg' };
  if (m.includes('flac')) return { ext: 'flac', cleanMime: 'audio/flac' };
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return { ext: 'm4a', cleanMime: 'audio/mp4' };
  return { ext: 'webm', cleanMime: 'audio/webm' };
}

const WHISPER_HALLUCINATION_PATTERNS = [
  /^thank you( very much)? for watching\.?$/i,
  /^thanks for watching\.?$/i,
  /^subtitles by/i,
  /amara\.org/i,
  /^mbc\b/i,
  /^please subscribe/i,
  /^you\.?$/i,
  /^bye\.?$/i,
  /^[\s.,!?…-]+$/,
];

function isWhisperHallucination(transcript) {
  const clean = String(transcript || '').trim();
  if (!clean || clean.length < 2) return true;
  return WHISPER_HALLUCINATION_PATTERNS.some((rx) => rx.test(clean));
}

/**
 * Strips Markdown/LaTeX and converts academic math/chemistry notation into
 * natural spoken phrasing while preserving Yoruba and Igbo Unicode diacritics.
 */
function normalizeTextForSpeech(text) {
  if (!text || typeof text !== 'string') return '';
  let out = text;
  // Remove fenced code blocks and inline backticks
  out = out.replace(/```[\s\S]*?```/g, ' ');
  out = out.replace(/`([^`]+)`/g, '$1');
  // Remove Markdown links [label](url) -> label
  out = out.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // Remove Markdown bold/italic/headings/bullets
  out = out.replace(/^\s*#{1,6}\s+/gm, '');
  out = out.replace(/^\s*[-*•]\s+/gm, '');
  out = out.replace(/^\s*\d+\.\s+/gm, '');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1');
  out = out.replace(/\*([^*]+)\*/g, '$1');
  out = out.replace(/__([^_]+)__/g, '$1');
  // LaTeX fractions and square roots
  out = out.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2');
  out = out.replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1');
  out = out.replace(/\$\$([^$]+)\$\$/g, '$1');
  out = out.replace(/\$([^$]+)\$/g, '$1');
  // Common chemistry formulas
  out = out.replace(/\bH[₂2]O\b/g, 'H two O');
  out = out.replace(/\bCO[₂2]\b/g, 'C O two');
  out = out.replace(/\bO[₂2]\b/g, 'O two');
  out = out.replace(/\bH[₂2]SO[₄4]\b/g, 'H two S O four');
  out = out.replace(/\bNaCl\b/g, 'sodium chloride');
  // Common math operators & superscripts
  out = out.replace(/([a-zA-Z0-9])\^2\b/g, '$1 squared');
  out = out.replace(/([a-zA-Z0-9])\^3\b/g, '$1 cubed');
  out = out.replace(/([a-zA-Z0-9])²/g, '$1 squared');
  out = out.replace(/([a-zA-Z0-9])³/g, '$1 cubed');
  out = out.replace(/([a-zA-Z0-9])\^([a-zA-Z0-9]+)/g, '$1 to the power of $2');
  out = out.replace(/°C\b/g, ' degrees Celsius');
  out = out.replace(/°F\b/g, ' degrees Fahrenheit');
  out = out.replace(/≥|>=/g, ' is greater than or equal to ');
  out = out.replace(/≤|<=/g, ' is less than or equal to ');
  out = out.replace(/≠|!=/g, ' is not equal to ');
  out = out.replace(/→|->/g, ' gives ');
  out = out.replace(/±/g, ' plus or minus ');
  out = out.replace(/π|\\pi\b/g, ' pi ');
  out = out.replace(/√/g, ' square root of ');
  out = out.replace(/×/g, ' times ');
  out = out.replace(/÷/g, ' divided by ');
  out = out.replace(/(\d+)%/g, '$1 percent');
  // Collapse whitespace
  out = out.replace(/\s+/g, ' ').trim();
  return out;
}

/**
 * Returns true only when text is Yoruba (3+ words) and lacks Yoruba subdots/tone marks,
 * allowing conditional Spitch /v1/diacritics calls to save API latency & cost.
 */
function needsYorubaDiacritics(text, language) {
  if (normalizeLanguage(language) !== 'yo') return false;
  const clean = String(text || '').trim();
  if (!clean || clean.split(/\s+/).length < 3) return false;
  const hasMarks = /[ẹọṣẸỌṢáàéèíìóòúùÁÀÉÈÍÌÓÒÚÙ\u0300\u0301\u0323]/u.test(clean);
  return !hasMarks;
}

function maskSecret(val) {
  const s = String(val || '').trim();
  if (!s || s === 'ENV_VAR_REFERENCE') return '';
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 3)}••••${s.slice(-4)}`;
}

/**
 * Verifies caller identity via Firebase ID Token (preferred for Web + updated Mobile)
 * with transitional App Check verification fallback for older installed mobile builds.
 */
async function verifyVoiceRequestAuth(req, bodyUid) {
  const authHeader = String(req.headers?.authorization || req.headers?.Authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      const err = new Error('Empty Bearer token');
      err.status = 401;
      throw err;
    }
    try {
      const decoded = await admin.auth().verifyIdToken(idToken);
      if (bodyUid && bodyUid !== decoded.uid) {
        const err = new Error('Authenticated user does not match requested uid');
        err.status = 403;
        throw err;
      }
      return { uid: decoded.uid, authMethod: 'id_token' };
    } catch (e) {
      if (e.status === 403) throw e;
      const err = new Error('Invalid or expired Firebase ID token');
      err.status = 401;
      throw err;
    }
  }

  const err = new Error('Authentication required. Please sign in again.');
  err.status = 401;
  throw err;
}

/**
 * Resolves provider API keys from GCP Secret Manager / process.env first,
 * then server-only Firestore vault `tutor_ai_secrets/provider_keys` (client-inaccessible).
 */
async function resolveVoiceSecrets(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _secretsCache && now - _secretsCacheTs < SECRETS_CACHE_TTL_MS) {
    return _secretsCache;
  }

  let vaultData = {};
  try {
    const snap = await admin.firestore().doc('tutor_ai_secrets/provider_keys').get();
    if (snap.exists) vaultData = snap.data() || {};
  } catch (e) {
    console.warn('[VoiceSecrets] Vault read warning:', e.message);
  }

  // Also fallback read-only to legacy env-only values; never encourage plaintext tutor_ai storage
  const pick = (envNames, vaultField) => {
    for (const name of envNames) {
      const v = (process.env[name] || '').trim();
      if (v && v !== 'ENV_VAR_REFERENCE') return { key: v, source: 'secret_manager' };
    }
    const vv = String(vaultData[vaultField] || '').trim();
    if (vv && vv !== 'ENV_VAR_REFERENCE') return { key: vv, source: 'vault' };
    return { key: '', source: 'missing' };
  };

  const openai = pick(['OPENAI_API_KEY'], 'openai_api_key');
  const gemini = pick(['GEMINI_API_KEY', 'GOOGLE_GENAI_API_KEY', 'GOOGLE_API_KEY'], 'gemini_api_key');
  const spitch = pick(['SPITCH_API_KEY'], 'spitch_api_key');
  const jalingo = pick(['NINEJALINGO_API_KEY', '9JALINGO_API_KEY', 'JALINGO_API_KEY'], 'jalingo_api_key');

  const result = {
    keys: {
      openai: openai.key,
      gemini: gemini.key,
      spitch: spitch.key,
      jalingo: jalingo.key,
    },
    sources: {
      openai: openai.source,
      gemini: gemini.source,
      spitch: spitch.source,
      jalingo: jalingo.source,
    },
  };

  _secretsCache = result;
  _secretsCacheTs = now;
  return result;
}

/**
 * Loads canonical Voice Tutor configuration from `tutor_ai/voice_settings`
 * and `tutor_ai/ai_prompts/items/voice_mode_prompt`, normalizing legacy keys safely.
 */
async function loadUnifiedVoiceConfig() {
  const db = admin.firestore();
  const [settingsSnap, promptSnap] = await Promise.all([
    db.doc('tutor_ai/voice_settings').get().catch(() => null),
    db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').get().catch(() => null),
  ]);

  const raw = settingsSnap && settingsSnap.exists ? (settingsSnap.data() || {}) : {};

  // Normalize STT default (strictly 'gemini' | 'whisper')
  const rawStt = String(raw.default_stt_provider || raw.stt_engine || DEFAULT_VOICE_CONFIG.default_stt_provider).toLowerCase();
  const defaultStt = rawStt === 'whisper' || rawStt === 'openai' ? 'whisper' : 'gemini';

  // Normalize LLM default (strictly 'gemini' | 'openai')
  const rawLlm = String(raw.default_llm_provider || raw.llm_engine || DEFAULT_VOICE_CONFIG.default_llm_provider).toLowerCase();
  const defaultLlm = rawLlm === 'openai' ? 'openai' : 'gemini';

  // Normalize TTS default (strictly 'spitch' | '9jalingo')
  const rawTts = String(raw.default_tts_provider || raw.tts_engine || DEFAULT_VOICE_CONFIG.default_tts_provider).toLowerCase();
  const defaultTts = rawTts === '9jalingo' || rawTts === 'jalingo' ? '9jalingo' : 'spitch';

  const config = {
    ...DEFAULT_VOICE_CONFIG,
    voice_mode_enabled: raw.voice_mode_enabled !== false,
    default_stt_provider: defaultStt,
    stt_auto_failover: raw.stt_auto_failover !== false,
    whisper_model: raw.whisper_model === 'whisper-1' ? 'whisper-1' : 'gpt-4o-mini-transcribe',
    gemini_stt_model: String(raw.gemini_stt_model || DEFAULT_VOICE_CONFIG.gemini_stt_model).trim(),
    default_llm_provider: defaultLlm,
    gemini_llm_model: String(raw.gemini_llm_model || DEFAULT_VOICE_CONFIG.gemini_llm_model).trim(),
    openai_llm_model: String(raw.openai_llm_model || DEFAULT_VOICE_CONFIG.openai_llm_model).trim(),
    default_tts_provider: defaultTts,
    tts_auto_failover: raw.tts_auto_failover !== false,
    enable_openai_emergency_tts: raw.enable_openai_emergency_tts === true,
    enable_spitch_diacritics: raw.enable_spitch_diacritics !== false,
    spitch_base_url: String(raw.spitch_base_url || raw.spitch?.base_url || DEFAULT_VOICE_CONFIG.spitch_base_url).trim().replace(/\/+$/, ''),
    jalingo_endpoint: String(raw.jalingo_endpoint || raw.jalingo?.endpoint || DEFAULT_VOICE_CONFIG.jalingo_endpoint).trim(),
    spitch_voices: { ...DEFAULT_SPITCH_VOICES, ...(raw.spitch_voices || {}) },
    jalingo_voices: { ...DEFAULT_JALINGO_VOICES, ...(raw.jalingo_voices || {}) },
    session_start_credits: Number.isFinite(Number(raw.session_start_credits)) ? Math.max(0, Number(raw.session_start_credits)) : DEFAULT_VOICE_CONFIG.session_start_credits,
    included_turns: Number.isFinite(Number(raw.included_turns)) ? Math.max(0, Number(raw.included_turns)) : DEFAULT_VOICE_CONFIG.included_turns,
    per_turn_credits: Number.isFinite(Number(raw.per_turn_credits)) ? Math.max(0, Number(raw.per_turn_credits)) : DEFAULT_VOICE_CONFIG.per_turn_credits,
    max_output_tokens: Number.isFinite(Number(raw.max_output_tokens)) ? Math.min(400, Math.max(100, Number(raw.max_output_tokens))) : DEFAULT_VOICE_CONFIG.max_output_tokens,
    tts_timeout_ms: Number.isFinite(Number(raw.tts_timeout_ms)) ? Math.min(12000, Math.max(2000, Number(raw.tts_timeout_ms))) : DEFAULT_VOICE_CONFIG.tts_timeout_ms,
  };

  const promptTemplate = (promptSnap && promptSnap.exists)
    ? String(promptSnap.data()?.content || promptSnap.data()?.template || '').trim() || DEFAULT_VOICE_PROMPT
    : DEFAULT_VOICE_PROMPT;

  return { config, promptTemplate };
}

function buildVoiceSystemPrompt(template, { subject, level, topic, language, chatSummary = '', learningProfile = null, weakTopics = [] }) {
  const langName = getLanguageDisplayName(language);
  const contextBlock = chatSummary && String(chatSummary).trim()
    ? `\nSESSION CONTEXT FROM TEXT CHAT:\n${String(chatSummary).trim().slice(0, 900)}`
    : '';
  let adaptiveVoiceBlock = '';
  if (learningProfile && typeof learningProfile === 'object') {
    const style = String(learningProfile.learningStyle || '').toLowerCase();
    const pace = String(learningProfile.studyPace || '').toLowerCase();
    const styleCue =
      style === 'everyday_analogies'
        ? 'Use a quick relatable Nigerian everyday analogy before definitions.'
        : style === 'worked_examples'
          ? 'Walk through one crisp concrete numerical/real example aloud.'
          : style === 'socratic_guided'
            ? 'Teach in 2 short sentences and end with a quick oral check question.'
            : style === 'exam_rapid_review'
              ? 'Highlight examiner keywords and common traps crisply.'
              : 'Explain clearly step by step with mental imagery.';
    const paceCue =
      pace === 'bite_sized'
        ? 'Keep answers short (2–3 spoken sentences max) and check understanding often.'
        : 'Deliver concise, natural spoken explanations.';
    adaptiveVoiceBlock += `\nSTUDENT VOICE LEARNING DNA: ${styleCue} ${paceCue}`;
  }
  if (Array.isArray(weakTopics) && weakTopics.length > 0) {
    adaptiveVoiceBlock += `\nKNOWN STUDENT GAPS IN ${subject || 'THIS SUBJECT'}: ${weakTopics.slice(0, 3).join(', ')}. Gently verify and reinforce these points during conversation.`;
  }
  const base = String(template || DEFAULT_VOICE_PROMPT);
  return (
    base
      .replace(/\{\{subject\}\}/g, subject || 'General Studies')
      .replace(/\{\{level\}\}/g, level || 'SS2')
      .replace(/\{\{topic\}\}/g, topic || 'General Topic')
      .replace(/\{\{language\}\}/g, langName)
      .replace(/\{\{context\}\}/g, contextBlock) + adaptiveVoiceBlock
  );
}

// ── STT ADAPTERS ─────────────────────────────────────────────────────────────

async function transcribeWithWhisper({
  audioBase64,
  mimeType = 'audio/webm',
  language = 'en',
  model = 'gpt-4o-mini-transcribe',
  apiKey,
  timeoutMs = 12000,
  signal,
}) {
  if (!apiKey) throw new Error('OpenAI API key not configured for Whisper STT');
  const audioBuffer = Buffer.from(audioBase64, 'base64');
  const { ext, cleanMime } = resolveAudioExtension(mimeType);
  const filename = `audio.${ext}`;
  const boundary = '----AkekoVoiceBoundary' + Math.random().toString(36).slice(2);

  const normLang = normalizeLanguage(language);
  const WHISPER_LANG_CODES = new Set(['en', 'ha']);
  const whisperLang = WHISPER_LANG_CODES.has(normLang) ? normLang : null;

  const PROMPT_HINTS = {
    yo: 'Ẹ káàrọ̀. Èmi ni Akeko Tutor. Ìbéèrè lórí ẹ̀kọ́ ní èdè Yorùbá àti Gẹ̀ẹ́sì.',
    ig: "Ndewo. Abụ m Akeko Tutor. Ajụjụ banyere ihe ọmụmụ n'asụsụ Igbo na Bekee.",
    ha: 'Sannu. Ni Akeko Tutor ne. Tambaya game da karatu a harshen Hausa da Turanci.',
    pidgin: 'How far. Explain this school topic for me in Nigerian Pidgin and English.',
  };
  const promptHint = PROMPT_HINTS[normLang] || '';

  const parts = [];
  const pushField = (name, value) => {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  };

  pushField('model', model || 'gpt-4o-mini-transcribe');
  if (whisperLang) pushField('language', whisperLang);
  if (promptHint) pushField('prompt', promptHint);

  parts.push(Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${cleanMime}\r\n\r\n`
  ));
  parts.push(audioBuffer);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  const payload = Buffer.concat(parts);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(payload.length),
      },
      body: payload,
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`OpenAI Whisper STT (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const json = await resp.json();
    return String(json.text || '').trim();
  } finally {
    clearTimeout(timer);
  }
}

async function transcribeWithGemini({
  audioBase64,
  mimeType = 'audio/webm',
  language = 'en',
  model = 'gemini-2.5-flash',
  apiKey,
  timeoutMs = 12000,
  signal,
}) {
  if (!apiKey) throw new Error('Gemini API key not configured for Gemini STT');
  const { cleanMime } = resolveAudioExtension(mimeType);
  const langName = getLanguageDisplayName(language);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            {
              text: `Transcribe this Nigerian student's spoken audio verbatim. The student may speak ${langName}, English, Nigerian Pidgin, or code-switch between them. Preserve Yoruba/Igbo diacritics where applicable. Output ONLY the exact transcript with no commentary. If there is only silence or background noise, output an empty string.`,
            },
            { inlineData: { mimeType: cleanMime, data: audioBase64 } },
          ],
        }],
        generationConfig: {
          temperature: 0.0,
          maxOutputTokens: 160,
        },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini STT (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const json = await resp.json();
    const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join(' ') || '';
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Single-hop cost-saving Fast Path: Gemini 2.5 Flash takes raw audio + conversation history
 * directly and streams `[TRANSCRIPT]: <speech>\n<spoken tutor answer>`.
 */
async function streamGeminiMultimodalTurn({
  audioBase64,
  mimeType = 'audio/webm',
  systemPrompt,
  chatHistory = [],
  language = 'en',
  model = 'gemini-2.5-flash',
  maxOutputTokens = 200,
  apiKey,
  signal,
  onTranscript,
  onToken,
}) {
  if (!apiKey) throw new Error('Gemini API key not configured');
  const { cleanMime } = resolveAudioExtension(mimeType);
  const langName = getLanguageDisplayName(language);

  const contents = [];
  for (const msg of (chatHistory || []).slice(-8)) {
    if (!msg?.text) continue;
    contents.push({
      role: msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(msg.text) }],
    });
  }

  contents.push({
    role: 'user',
    parts: [
      {
        text: `Listen carefully to the student's audio (${langName} / Nigerian English / Pidgin code-switching allowed).
Output format (strict):
Line 1: TRANSCRIPT: <exact verbatim transcript of what the student said, or SILENCE if nothing intelligible was spoken>
Line 2+: <your concise spoken tutor response following all rules above>`,
      },
      { inlineData: { mimeType: cleanMime, data: audioBase64 } },
    ],
  });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.65,
        maxOutputTokens: maxOutputTokens + 80, // budget for line 1 transcript + spoken reply
      },
    }),
    signal,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini Multimodal Stream (${resp.status}): ${errText.slice(0, 220)}`);
  }

  let sseBuffer = '';
  let headerParsed = false;
  let headerBuffer = '';
  let resolvedTranscript = '';

  const processDelta = async (delta) => {
    if (!delta) return;
    if (!headerParsed) {
      headerBuffer += delta;
      const nlIdx = headerBuffer.indexOf('\n');
      if (nlIdx !== -1) {
        const firstLine = headerBuffer.slice(0, nlIdx).trim();
        const rest = headerBuffer.slice(nlIdx + 1);
        headerParsed = true;
        resolvedTranscript = firstLine.replace(/^\[?TRANSCRIPT\]?\s*:\s*/i, '').trim();
        if (resolvedTranscript.toUpperCase() === 'SILENCE') resolvedTranscript = '';
        if (onTranscript) await onTranscript(resolvedTranscript);
        if (rest && onToken) await onToken(rest);
      } else if (headerBuffer.length > 260) {
        // Guard: model didn't emit newline header, treat as reply directly
        headerParsed = true;
        if (onTranscript) await onTranscript('');
        if (onToken) await onToken(headerBuffer);
      }
      return;
    }
    if (onToken) await onToken(delta);
  };

  for await (const rawChunk of resp.body) {
    if (signal?.aborted) break;
    sseBuffer += rawChunk.toString('utf8');
    const lines = sseBuffer.split('\n');
    sseBuffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const delta = parsed?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (delta) await processDelta(delta);
      } catch (_) {}
    }
  }

  if (!headerParsed && headerBuffer.trim()) {
    const clean = headerBuffer.replace(/^\[?TRANSCRIPT\]?\s*:\s*/i, '').trim();
    if (headerBuffer.toUpperCase().startsWith('TRANSCRIPT')) {
      resolvedTranscript = clean.toUpperCase() === 'SILENCE' ? '' : clean;
      if (onTranscript) await onTranscript(resolvedTranscript);
    } else {
      if (onTranscript) await onTranscript('');
      if (onToken) await onToken(clean);
    }
  }

  return { userTranscript: resolvedTranscript };
}

/**
 * Modular Gemini text-only LLM streaming (used when Whisper performs STT and Gemini is LLM).
 */
async function streamGeminiTextTurn({
  systemPrompt,
  chatHistory = [],
  userText,
  model = 'gemini-2.5-flash',
  maxOutputTokens = 200,
  apiKey,
  signal,
  onToken,
}) {
  if (!apiKey) throw new Error('Gemini API key not configured');
  const contents = [];
  for (const msg of (chatHistory || []).slice(-8)) {
    if (!msg?.text) continue;
    contents.push({
      role: msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(msg.text) }],
    });
  }
  contents.push({ role: 'user', parts: [{ text: userText || 'Hello' }] });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.65, maxOutputTokens },
    }),
    signal,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini Text Stream (${resp.status}): ${errText.slice(0, 220)}`);
  }

  let sseBuffer = '';
  for await (const rawChunk of resp.body) {
    if (signal?.aborted) break;
    sseBuffer += rawChunk.toString('utf8');
    const lines = sseBuffer.split('\n');
    sseBuffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const delta = parsed?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (delta && onToken) await onToken(delta);
      } catch (_) {}
    }
  }
}

// ── TTS ADAPTERS (SPITCH & 9JALINGO) ─────────────────────────────────────────

async function restoreYorubaDiacriticsSpitch({ text, apiKey, baseUrl = 'https://api.spitch.app', signal }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const resp = await fetch(`${baseUrl}/v1/diacritics`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.replace(/^bearer\s+/i, '')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text, language: 'yo' }),
      signal: controller.signal,
    });
    if (!resp.ok) return text;
    const json = await resp.json();
    return String(json.text || json.result || text).trim() || text;
  } catch (_) {
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithSpitch({
  text,
  language = 'en',
  voice = 'female_01',
  speed = 1.0,
  apiKey,
  baseUrl = 'https://api.spitch.app',
  configVoices,
  enableDiacritics = true,
  timeoutMs = 4500,
  signal,
}) {
  if (!apiKey) throw new Error('Spitch API key not configured');
  const normLang = normalizeLanguage(language);
  const spitchLang = normLang === 'pidgin' ? 'en' : normLang;
  const spitchVoice = resolveSpitchVoice(normLang, voice, configVoices);

  let spokenText = text;
  if (enableDiacritics && needsYorubaDiacritics(spokenText, normLang)) {
    spokenText = await restoreYorubaDiacriticsSpitch({ text: spokenText, apiKey, baseUrl, signal });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const clampedSpeed = Math.min(1.2, Math.max(0.7, Number(speed) || 1.0));
    const resp = await fetch(`${baseUrl}/v1/speech`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.replace(/^bearer\s+/i, '')}`,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg, audio/mp3, */*',
      },
      body: JSON.stringify({
        language: spitchLang,
        voice: spitchVoice,
        text: spokenText,
        format: 'mp3',
        speed: clampedSpeed,
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Spitch TTS (${resp.status}): ${errText.slice(0, 200)}`);
    }

    const buf = await resp.buffer();
    if (!buf || buf.length < 100) {
      throw new Error('Spitch TTS returned empty audio buffer');
    }
    return {
      audioBuffer: buf,
      audioBase64: buf.toString('base64'),
      voiceUsed: spitchVoice,
      providerUsed: 'spitch',
      mimeType: 'audio/mpeg',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWith9jaLingo({
  text,
  language = 'en',
  voice = 'female_01',
  apiKey,
  endpoint = 'https://api.9jalingo.com/v1/tts',
  configVoices,
  timeoutMs = 4500,
  signal,
}) {
  if (!apiKey) throw new Error('9jaLingo API key not configured');
  const normLang = normalizeLanguage(language);
  const langCode = normLang === 'pidgin' ? 'pcm' : normLang;
  const jalingoVoice = resolve9jaLingoVoice(normLang, voice, configVoices);
  const cleanKey = apiKey.replace(/^bearer\s+/i, '');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const resp = await fetch(endpoint || 'https://api.9jalingo.com/v1/tts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        'x-api-key': cleanKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg, audio/mp3, audio/wav, application/json, */*',
      },
      body: JSON.stringify({
        text,
        language: langCode,
        language_code: toBCP47(normLang),
        voice: jalingoVoice,
        format: 'mp3',
        response_format: 'mp3',
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`9jaLingo TTS (${resp.status}): ${errText.slice(0, 200)}`);
    }

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    let buf;
    if (ct.includes('application/json')) {
      const json = await resp.json();
      const b64 = json.audio_base64 || json.data || json.audio;
      if (typeof b64 === 'string' && b64.length > 50) {
        buf = Buffer.from(b64, 'base64');
      } else if (json.audio_url || json.url) {
        const audioResp = await fetch(json.audio_url || json.url, { signal: controller.signal });
        if (!audioResp.ok) throw new Error(`9jaLingo audio fetch failed (${audioResp.status})`);
        buf = await audioResp.buffer();
      } else {
        throw new Error(`Unexpected 9jaLingo JSON payload`);
      }
    } else {
      buf = await resp.buffer();
    }

    if (!buf || buf.length < 100) {
      throw new Error('9jaLingo TTS returned empty audio buffer');
    }

    return {
      audioBuffer: buf,
      audioBase64: buf.toString('base64'),
      voiceUsed: jalingoVoice,
      providerUsed: '9jalingo',
      mimeType: ct.includes('wav') ? 'audio/wav' : 'audio/mpeg',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithOpenAIEmergency({ text, voice = 'female_01', apiKey, timeoutMs = 4500, signal }) {
  if (!apiKey) throw new Error('OpenAI API key not configured for emergency TTS');
  const oaiVoice = isMalePersona(voice) ? 'onyx' : 'nova';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    const resp = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        input: text,
        voice: oaiVoice,
        response_format: 'mp3',
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`OpenAI emergency TTS (${resp.status}): ${errText.slice(0, 200)}`);
    }
    const buf = await resp.buffer();
    return {
      audioBuffer: buf,
      audioBase64: buf.toString('base64'),
      voiceUsed: oaiVoice,
      providerUsed: 'openai',
      mimeType: 'audio/mpeg',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Synthesizes a spoken chunk using Admin's default TTS ('spitch' or '9jalingo'),
 * checking deterministic shared cache first and automatically failing over to the
 * secondary Nigerian TTS provider on error/timeout.
 */
async function synthesizeChunkWithFailover({
  text,
  language = 'en',
  voice = 'female_01',
  speed = 1.0,
  config = DEFAULT_VOICE_CONFIG,
  secrets,
  signal,
  skipCache = false,
}) {
  const spokenText = normalizeTextForSpeech(text);
  if (!spokenText) {
    throw new Error('Empty spoken text after normalization');
  }

  const normLang = normalizeLanguage(language);
  const primary = config.default_tts_provider === '9jalingo' ? '9jalingo' : 'spitch';
  const secondary = primary === 'spitch' ? '9jalingo' : 'spitch';

  const order = [primary];
  if (config.tts_auto_failover !== false) order.push(secondary);
  if (config.enable_openai_emergency_tts && secrets?.openai) order.push('openai');

  // 1. Check cache for the primary provider first (<80ms, $0)
  const primaryVoice = primary === 'spitch'
    ? resolveSpitchVoice(normLang, voice, config.spitch_voices)
    : resolve9jaLingoVoice(normLang, voice, config.jalingo_voices);

  if (!skipCache) {
    const primaryCacheKey = generateTTSCacheKey(spokenText, normLang, {
      provider: primary,
      voice: primaryVoice,
      speed,
    });
    const cached = await getCachedTTSAudioBase64(primaryCacheKey);
    if (cached && cached.audioBase64) {
      return {
        audioBase64: cached.audioBase64,
        voiceUrl: cached.voiceUrl,
        providerUsed: primary,
        voiceUsed: primaryVoice,
        mimeType: cached.mimeType || 'audio/mpeg',
        cached: true,
      };
    }
  }

  // 2. Execute failover chain
  const errors = [];
  for (let i = 0; i < order.length; i++) {
    if (signal?.aborted) throw new Error('Aborted');
    const prov = order[i];
    try {
      let result;
      if (prov === 'spitch') {
        result = await synthesizeWithSpitch({
          text: spokenText,
          language: normLang,
          voice,
          speed,
          apiKey: secrets?.spitch,
          baseUrl: config.spitch_base_url,
          configVoices: config.spitch_voices,
          enableDiacritics: config.enable_spitch_diacritics,
          timeoutMs: config.tts_timeout_ms || 4500,
          signal,
        });
      } else if (prov === '9jalingo') {
        result = await synthesizeWith9jaLingo({
          text: spokenText,
          language: normLang,
          voice,
          apiKey: secrets?.jalingo,
          endpoint: config.jalingo_endpoint,
          configVoices: config.jalingo_voices,
          timeoutMs: config.tts_timeout_ms || 4500,
          signal,
        });
      } else if (prov === 'openai') {
        result = await synthesizeWithOpenAIEmergency({
          text: spokenText,
          voice,
          apiKey: secrets?.openai,
          timeoutMs: config.tts_timeout_ms || 4500,
          signal,
        });
      }

      if (result && result.audioBase64) {
        if (i > 0) {
          admin.firestore().collection('ai_logs').add({
            function: 'voiceTutorQuery',
            step: 'tts_failover',
            from: order[0],
            to: prov,
            language: normLang,
            reason: errors.join(' | ').slice(0, 300),
            timestamp: new Date().toISOString(),
          }).catch(() => {});
        }

        // Persist into neutral shared cache asynchronously
        let voiceUrl = null;
        if (!skipCache && result.audioBuffer) {
          const usedKey = generateTTSCacheKey(spokenText, normLang, {
            provider: prov,
            voice: result.voiceUsed,
            speed,
          });
          const savePromise = saveSharedTTSCacheBuffer(usedKey, result.audioBuffer, {
            text: spokenText,
            language: normLang,
            provider: prov,
            voice: result.voiceUsed,
            mimeType: result.mimeType,
            ext: result.mimeType === 'audio/wav' ? 'wav' : 'mp3',
          });
          // Do not block live streaming on cache upload unless caller needs voiceUrl
          savePromise.catch(() => {});
          result._cachePromise = savePromise;
        }

        return {
          ...result,
          voiceUrl,
          cached: false,
        };
      }
    } catch (err) {
      errors.push(`${prov}: ${err.message}`);
    }
  }

  throw new Error(`All configured TTS providers failed (${errors.join('; ')})`);
}

module.exports = {
  LANG_NAMES,
  DEFAULT_SPITCH_VOICES,
  DEFAULT_JALINGO_VOICES,
  DEFAULT_VOICE_PROMPT,
  DEFAULT_VOICE_CONFIG,
  clearSecretsCache,
  normalizeLanguage,
  toBCP47,
  getLanguageDisplayName,
  getDefaultGreeting,
  isMalePersona,
  resolveSpitchVoice,
  resolve9jaLingoVoice,
  resolveAudioExtension,
  isWhisperHallucination,
  normalizeTextForSpeech,
  needsYorubaDiacritics,
  maskSecret,
  verifyVoiceRequestAuth,
  resolveVoiceSecrets,
  loadUnifiedVoiceConfig,
  buildVoiceSystemPrompt,
  transcribeWithWhisper,
  transcribeWithGemini,
  streamGeminiMultimodalTurn,
  streamGeminiTextTurn,
  restoreYorubaDiacriticsSpitch,
  synthesizeWithSpitch,
  synthesizeWith9jaLingo,
  synthesizeWithOpenAIEmergency,
  synthesizeChunkWithFailover,
};
