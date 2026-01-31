const admin = require('firebase-admin');
const crypto = require('crypto');

// TTS cache TTL: 7 days (enough for recurring content, not too long for storage)
const TTS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Generate cache key from TTS parameters
 * @param {string} text - Text to convert to speech
 * @param {string} language - Target language code
 * @returns {string} - SHA256 hash cache key
 */
function generateTTSCacheKey(text, language) {
    const content = `${text.trim()}|${(language || 'en-US').toLowerCase()}`;
    return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Check TTS cache for existing audio
 * @param {string} cacheKey - Cache key to lookup
 * @returns {Promise<string|null>} - Cached voice URL or null if not found/expired
 */
async function getCachedTTS(cacheKey) {
    try {
        const doc = await admin.firestore().collection('tts_cache').doc(cacheKey).get();

        if (!doc.exists) {
            console.log(`[TTSCache] Cache miss: ${cacheKey.substring(0, 12)}...`);
            return null;
        }

        const data = doc.data();
        const createdAt = data.createdAt?.toMillis() || 0;
        const now = Date.now();

        // Check if cache expired
        if (now - createdAt > TTS_CACHE_TTL_MS) {
            console.log(`[TTSCache] Cache expired: ${cacheKey.substring(0, 12)}...`);
            // Delete expired cache entry asynchronously
            admin.firestore().collection('tts_cache').doc(cacheKey).delete().catch(() => { });
            return null;
        }

        console.log(`[TTSCache] Cache hit: ${cacheKey.substring(0, 12)}... (age: ${Math.round((now - createdAt) / 1000 / 3600)}h)`);
        return data.voiceUrl || null;
    } catch (err) {
        console.error('[TTSCache] Error reading cache:', err);
        return null;
    }
}

/**
 * Save TTS audio URL to cache
 * @param {string} cacheKey - Cache key
 * @param {string} voiceUrl - Audio URL
 * @param {string} text - Original text (for debugging)
 * @param {string} language - Language code
 * @returns {Promise<void>}
 */
async function setCachedTTS(cacheKey, voiceUrl, text, language) {
    try {
        await admin.firestore().collection('tts_cache').doc(cacheKey).set({
            voiceUrl,
            text: text.substring(0, 200), // Store first 200 chars for debugging
            language,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`[TTSCache] Cached TTS: ${cacheKey.substring(0, 12)}...`);
    } catch (err) {
        console.error('[TTSCache] Error writing cache:', err);
        // Don't throw - cache write failure should not break the function
    }
}

module.exports = {
    generateTTSCacheKey,
    getCachedTTS,
    setCachedTTS,
    TTS_CACHE_TTL_MS,
};
