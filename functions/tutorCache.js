const admin = require('firebase-admin');
const crypto = require('crypto');

// Cache configuration
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Generate cache key from query parameters
 * @param {string} [uid] - User ID (for user-scoped caching)
 * @param {string} subject - Subject name
 * @param {string} level - Education level
 * @param {string} topic - Topic name
 * @param {string} question - User question/query
 * @param {string} stage - Current stage (init, area_content, qa, el10)
 * @returns {string} - SHA256 hash cache key
 */
function generateCacheKey(arg1, arg2, arg3, arg4, arg5, arg6) {
    let uid, subject, level, topic, question, stage;
    if (arg6 !== undefined) {
        uid = arg1;
        subject = arg2;
        level = arg3;
        topic = arg4;
        question = arg5;
        stage = arg6;
    } else {
        // Fallback for 5-parameter callers
        uid = 'shared';
        subject = arg1;
        level = arg2;
        topic = arg3;
        question = arg4;
        stage = arg5;
    }
    const content = `${uid || 'anonymous'}|${subject}|${level}|${topic}|${question}|${stage}`.toLowerCase().trim();
    return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Check cache for existing response
 * @param {string} cacheKey - Cache key to lookup
 * @returns {Promise<object|null>} - Cached response object or null if not found/expired
 */
async function getCachedResponse(cacheKey) {
    try {
        const doc = await admin.firestore().collection('tutor_cache').doc(cacheKey).get();

        if (!doc.exists) {
            console.log(`[TutorCache] Cache miss: ${cacheKey.substring(0, 12)}...`);
            return null;
        }

        const data = doc.data();
        const createdAt = data.createdAt?.toMillis() || 0;
        const now = Date.now();

        // Check if cache expired
        if (now - createdAt > CACHE_TTL_MS) {
            console.log(`[TutorCache] Cache expired: ${cacheKey.substring(0, 12)}...`);
            // Delete expired cache entry asynchronously
            admin.firestore().collection('tutor_cache').doc(cacheKey).delete().catch(() => { });
            return null;
        }

        console.log(`[TutorCache] Cache hit: ${cacheKey.substring(0, 12)}... (age: ${Math.round((now - createdAt) / 1000)}s)`);
        return {
            reply: data.reply || '',
            voiceUrl: data.voiceUrl || null,
            stage: data.stage || 'qa',
        };
    } catch (err) {
        console.error('[TutorCache] Error reading cache:', err);
        return null;
    }
}

/**
 * Save response to cache
 * @param {string} cacheKey - Cache key
 * @param {string} reply - LLM response text
 * @param {string|null} voiceUrl - Optional voice URL
 * @param {string} stage - Response stage
 * @returns {Promise<void>}
 */
async function setCachedResponse(cacheKey, reply, voiceUrl, stage) {
    try {
        await admin.firestore().collection('tutor_cache').doc(cacheKey).set({
            reply,
            voiceUrl: voiceUrl || null,
            stage: stage || 'qa',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log(`[TutorCache] Cached response: ${cacheKey.substring(0, 12)}...`);
    } catch (err) {
        console.error('[TutorCache] Error writing cache:', err);
        // Don't throw - cache write failure should not break the function
    }
}

module.exports = {
    generateCacheKey,
    getCachedResponse,
    setCachedResponse,
    CACHE_TTL_MS,
};
