const admin = require('firebase-admin');
const crypto = require('crypto');

// TTS cache TTL: 7 days
const TTS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Generate deterministic, provider-aware cache key from TTS parameters.
 * Prevents stale audio collisions when Admin switches TTS provider, voice, or speed.
 *
 * Backwards-compatible signature:
 * - generateTTSCacheKey(text, language)
 * - generateTTSCacheKey(text, language, { provider, voice, speed })
 *
 * @param {string} text
 * @param {string} language
 * @param {{ provider?: string, voice?: string, speed?: number }} [opts]
 * @returns {string} SHA-256 hex digest
 */
function generateTTSCacheKey(text, language, opts = {}) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
  const cleanLang = String(language || 'en').toLowerCase().trim();
  const cleanProvider = String(opts.provider || 'default').toLowerCase().trim();
  const cleanVoice = String(opts.voice || 'default').toLowerCase().trim();
  const cleanSpeed = Number.isFinite(Number(opts.speed)) ? Number(opts.speed).toFixed(2) : '1.00';
  const content = `${cleanProvider}|${cleanVoice}|${cleanLang}|${cleanSpeed}|${cleanText}`;
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Look up cached TTS entry (returns metadata { voiceUrl, storagePath, provider, voice } or null).
 */
async function getCachedTTSEntry(cacheKey) {
  try {
    const doc = await admin.firestore().collection('tts_cache').doc(cacheKey).get();
    if (!doc.exists) return null;

    const data = doc.data() || {};
    const createdAt = data.createdAt?.toMillis ? data.createdAt.toMillis() : 0;
    const now = Date.now();

    if (createdAt && now - createdAt > TTS_CACHE_TTL_MS) {
      admin.firestore().collection('tts_cache').doc(cacheKey).delete().catch(() => {});
      return null;
    }

    if (!data.voiceUrl && !data.storagePath) return null;
    return {
      voiceUrl: data.voiceUrl || null,
      storagePath: data.storagePath || null,
      provider: data.provider || null,
      voice: data.voice || null,
      mimeType: data.mimeType || 'audio/mpeg',
    };
  } catch (err) {
    console.warn('[TTSCache] Read warning:', err.message);
    return null;
  }
}

/**
 * Backwards-compatible helper returning cached voiceUrl or null.
 */
async function getCachedTTS(cacheKey) {
  const entry = await getCachedTTSEntry(cacheKey);
  return entry ? entry.voiceUrl : null;
}

/**
 * Read cached MP3 audio bytes directly from neutral shared Cloud Storage path
 * (`tts_cache/{cacheKey}.mp3`) and return base64 for zero-cost SSE chunk playback.
 */
async function getCachedTTSAudioBase64(cacheKey) {
  const entry = await getCachedTTSEntry(cacheKey);
  if (!entry) return null;
  try {
    if (entry.storagePath) {
      const bucket = admin.storage().bucket();
      const [buf] = await bucket.file(entry.storagePath).download();
      if (buf && buf.length > 0) {
        return {
          audioBase64: buf.toString('base64'),
          voiceUrl: entry.voiceUrl,
          provider: entry.provider,
          voice: entry.voice,
          mimeType: entry.mimeType || 'audio/mpeg',
        };
      }
    }
  } catch (err) {
    console.warn('[TTSCache] Storage read miss:', err.message);
  }
  return null;
}

/**
 * Upload synthesized audio buffer into neutral shared Storage path `tts_cache/{cacheKey}.mp3`
 * (never leaking per-user Storage paths) and index in Firestore `tts_cache/{cacheKey}`.
 */
async function saveSharedTTSCacheBuffer(cacheKey, audioBuffer, {
  text = '',
  language = 'en',
  provider = 'spitch',
  voice = 'default',
  mimeType = 'audio/mpeg',
  ext = 'mp3',
} = {}) {
  try {
    const bucket = admin.storage().bucket();
    const storagePath = `tts_cache/${cacheKey}.${ext}`;
    const file = bucket.file(storagePath);
    const token = crypto.randomBytes(12).toString('hex');

    await file.save(audioBuffer, {
      contentType: mimeType,
      metadata: {
        cacheControl: 'public, max-age=604800',
        metadata: { firebaseStorageDownloadTokens: token },
      },
      resumable: false,
    });

    const voiceUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(storagePath)}?alt=media&token=${token}`;

    await admin.firestore().collection('tts_cache').doc(cacheKey).set({
      voiceUrl,
      storagePath,
      provider,
      voice,
      mimeType,
      language,
      text: String(text || '').substring(0, 200),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { voiceUrl, storagePath };
  } catch (err) {
    console.warn('[TTSCache] Save buffer warning:', err.message);
    return { voiceUrl: null, storagePath: null };
  }
}

/**
 * Backwards-compatible metadata writer for external URLs.
 */
async function setCachedTTS(cacheKey, voiceUrl, text, language, meta = {}) {
  try {
    await admin.firestore().collection('tts_cache').doc(cacheKey).set({
      voiceUrl,
      storagePath: meta.storagePath || null,
      provider: meta.provider || 'default',
      voice: meta.voice || 'default',
      mimeType: meta.mimeType || 'audio/mpeg',
      text: String(text || '').substring(0, 200),
      language,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('[TTSCache] Metadata write warning:', err.message);
  }
}

module.exports = {
  generateTTSCacheKey,
  getCachedTTS,
  getCachedTTSEntry,
  getCachedTTSAudioBase64,
  saveSharedTTSCacheBuffer,
  setCachedTTS,
  TTS_CACHE_TTL_MS,
};
