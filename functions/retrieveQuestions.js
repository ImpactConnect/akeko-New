const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
  getVectorSettings,
  findSimilarQuestions,
} = require('./utils/vectorStore');

/**
 * Safe non-vector fallback against `past_questions/{examType}/{subject}` so
 * live requests never fail during index creation or instant rollback (`mode: 'legacy'`).
 */
async function fetchLegacyQuestionsFallback(db, examType, subject, limit = 5) {
  if (!examType || !subject || examType === 'ALL' || subject === 'ALL') return [];
  const snap = await db
    .collection('past_questions')
    .doc(examType)
    .collection(subject)
    .limit(limit + 2)
    .get();

  const results = [];
  for (const doc of snap.docs) {
    if (doc.id === 'passages' || doc.id.startsWith('_')) continue;
    const d = doc.data() || {};
    const qText = (d.question_text || d.question || '').toString().trim();
    if (!qText) continue;
    results.push({
      id: doc.id,
      score: null,
      exam_type: examType,
      subject,
      year: d.year || null,
      type: d.type || 'MCQ',
      topic: d.topic || 'General',
      question_text: qText,
      options: Array.isArray(d.options) ? d.options : [],
      correct_answer: d.correct_answer ?? d.answer ?? d.correct_option ?? null,
      explanation: d.explanation ?? null,
    });
    if (results.length >= limit) break;
  }
  return results;
}

// Callable function: given a question, examType, subject, return nearest neighbors via Firestore Native Vector Search
exports.retrieveQuestions = functions.https.onCall(async (data, context) => {
  const { question, examType, subject, limit } = data || {};
  if (!question || !examType || !subject) {
    throw new functions.https.HttpsError('invalid-argument', 'question, examType, subject are required');
  }

  // Require auth unless explicitly allowed via env for dev
  const allowPublic = process.env.ALLOW_PUBLIC_RAG === 'true';
  if (!allowPublic && !context?.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Authentication required');
  }

  const db = admin.firestore();
  const settings = await getVectorSettings();
  const effectiveLimit = Math.min(Math.max(Number(limit) || settings.default_limit || 5, 1), 25);

  // Instant rollback switch: `app_config/vector_settings.mode === 'legacy'`
  if (settings.mode === 'legacy') {
    const neighbors = await fetchLegacyQuestionsFallback(db, examType, subject, effectiveLimit);
    return { neighbors, mode: 'legacy' };
  }

  // Shadow mode: return safe legacy results immediately while testing native findNearest() in background
  if (settings.mode === 'shadow') {
    const legacyPromise = fetchLegacyQuestionsFallback(db, examType, subject, effectiveLimit);
    const t0 = Date.now();
    findSimilarQuestions({ question, examType, subject, limit: effectiveLimit })
      .then((shadowNeighbors) =>
        db.collection('ai_logs').add({
          function: 'retrieveQuestions',
          step: 'vector_shadow_check',
          duration_ms: Date.now() - t0,
          result_count: shadowNeighbors.length,
          exam_type: examType,
          subject,
          timestamp: new Date().toISOString(),
        })
      )
      .catch((shadowErr) =>
        db.collection('ai_logs').add({
          function: 'retrieveQuestions',
          step: 'vector_shadow_error',
          error: shadowErr.message,
          exam_type: examType,
          subject,
          timestamp: new Date().toISOString(),
        })
      )
      .catch(() => {});

    const neighbors = await legacyPromise;
    return { neighbors, mode: 'shadow' };
  }

  // Primary mode: `firestore_native` (1-hop findNearest with automatic fallback)
  try {
    const neighbors = await findSimilarQuestions({
      question,
      examType,
      subject,
      limit: effectiveLimit,
    });

    if (neighbors.length === 0 && settings.fallback_on_error !== false) {
      const fallbackNeighbors = await fetchLegacyQuestionsFallback(db, examType, subject, effectiveLimit);
      return { neighbors: fallbackNeighbors, mode: 'firestore_native_empty_fallback' };
    }

    return { neighbors, mode: 'firestore_native' };
  } catch (e) {
    await db
      .collection('ai_logs')
      .add({
        function: 'retrieveQuestions',
        error: e.message,
        exam_type: examType,
        subject,
        timestamp: new Date().toISOString(),
      })
      .catch(() => {});

    if (settings.fallback_on_error !== false) {
      const fallbackNeighbors = await fetchLegacyQuestionsFallback(db, examType, subject, effectiveLimit);
      return { neighbors: fallbackNeighbors, mode: 'fallback_after_error' };
    }

    throw new functions.https.HttpsError('internal', e.message || 'Vector search failed');
  }
});
