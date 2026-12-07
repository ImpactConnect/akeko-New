/**
 * vectorStore.js
 * Shared Firestore Native Vector Search utility layer for Akeko+.
 *
 * Uses a dedicated `question_vectors` shadow collection so live `past_questions`
 * documents and Flutter Admin screens remain 100% untouched, unbloated, and
 * covered by just 3 collection-level vector indexes across all subjects.
 */

const admin = require('firebase-admin');
const crypto = require('crypto');
const fetchImpl = global.fetch || require('node-fetch');

const VECTOR_COLLECTION = 'question_vectors';
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
const EMBEDDING_PROVIDER = (process.env.EMBEDDING_PROVIDER || 'openai').toLowerCase();
const EMBEDDING_DIMENSION = 768;
const SETTINGS_CACHE_TTL_MS = 60 * 1000; // 60s cache for instant runtime rollback

let cachedSettings = null;
let cachedSettingsAt = 0;
let cachedOpenAIKey = null;
let cachedGeminiKey = null;

/**
 * Sanitize an identifier segment so composite Firestore document IDs
 * never contain `/` or leading/trailing whitespace.
 */
function normalizeIdSegment(value, fallback = 'UNKNOWN') {
  const raw = (value ?? '').toString().trim();
  if (!raw) return fallback;
  return raw.replace(/[\/\s]+/g, '_').replace(/[^a-zA-Z0-9_.-]/g, '');
}

/**
 * Deterministic ID in `question_vectors` for a past question:
 *   `${examType}__${subject}__${questionId}`
 */
function buildVectorDocId(examType, subject, questionId) {
  return `${normalizeIdSegment(examType)}__${normalizeIdSegment(subject)}__${normalizeIdSegment(questionId, 'doc')}`;
}

function buildStudyDocVectorId(docId) {
  return `study_doc__${normalizeIdSegment(docId, 'doc')}`;
}

function buildQueueVectorId(docId) {
  return `queue__${normalizeIdSegment(docId, 'doc')}`;
}

/**
 * Build rich canonical text used to generate the semantic embedding.
 */
function formatEmbeddingInput({
  examType = '',
  subject = '',
  topic = '',
  instruction = '',
  passage = '',
  questionText = '',
  options = [],
}) {
  const parts = [];
  if (examType || subject) {
    parts.push(`Exam: ${examType || 'General'} | Subject: ${subject || 'General'}`);
  }
  if (topic && topic !== 'General') {
    parts.push(`Topic: ${topic}`);
  }
  if (instruction) {
    parts.push(`Instruction: ${instruction}`);
  }
  if (passage) {
    parts.push(`Passage: ${String(passage).slice(0, 1500)}`);
  }
  parts.push(`Question: ${questionText || ''}`);
  if (Array.isArray(options) && options.length > 0) {
    parts.push(`Options: ${options.map(String).join(' | ')}`);
  }
  return parts.join('\n').trim().slice(0, 8000);
}

/**
 * Compute deterministic SHA-256 content hash so metadata-only edits
 * do not trigger redundant Gemini embedding API calls.
 */
function computeContentHash({
  questionText = '',
  options = [],
  correctAnswer = '',
  explanation = '',
  passage = '',
  instruction = '',
}) {
  const normalized = JSON.stringify({
    q: String(questionText || '').trim(),
    o: Array.isArray(options) ? options.map((x) => String(x).trim()) : [],
    a: String(correctAnswer || '').trim(),
    e: String(explanation || '').trim(),
    p: String(passage || '').trim().slice(0, 1500),
    i: String(instruction || '').trim(),
  });
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Validate a 768-dimensional float vector and wrap in Firestore FieldValue.vector().
 */
function toFirestoreVector(values) {
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION) {
    throw new Error(
      `Invalid vector dimension: expected ${EMBEDDING_DIMENSION}, received ${Array.isArray(values) ? values.length : typeof values}`
    );
  }
  for (let i = 0; i < values.length; i++) {
    const n = Number(values[i]);
    if (!Number.isFinite(n)) {
      throw new Error(`Invalid non-finite vector value at index ${i}`);
    }
    values[i] = n;
  }

  if (admin.firestore && admin.firestore.FieldValue && typeof admin.firestore.FieldValue.vector === 'function') {
    return admin.firestore.FieldValue.vector(values);
  }
  const firestorePkg = require('firebase-admin/firestore');
  if (firestorePkg.FieldValue && typeof firestorePkg.FieldValue.vector === 'function') {
    return firestorePkg.FieldValue.vector(values);
  }
  throw new Error('FieldValue.vector is not available in the installed firebase-admin version');
}

function isRealKey(val) {
  const s = String(val || '').trim();
  return s.length > 12 && !s.includes('ENV_VAR') && !s.includes('YOUR_') && !s.startsWith('${');
}

/**
 * Resolve OpenAI API key from environment or Firestore AI provider settings.
 */
async function resolveOpenAIApiKey(explicitKey) {
  if (isRealKey(explicitKey)) return explicitKey;
  if (isRealKey(process.env.OPENAI_API_KEY)) return process.env.OPENAI_API_KEY;
  if (isRealKey(cachedOpenAIKey)) return cachedOpenAIKey;

  try {
    const db = admin.firestore();
    for (const docPath of ['exam_prep/ai_providers/items/openai', 'tutor_ai/ai_providers/items/openai']) {
      const doc = await db.doc(docPath).get();
      if (doc.exists) {
        const d = doc.data() || {};
        const key = d.apiKey || d.api_key;
        if (isRealKey(key)) {
          cachedOpenAIKey = key;
          return key;
        }
      }
    }
  } catch (_) {}
  return null;
}

/**
 * Resolve Gemini API key from environment or Firestore AI provider settings.
 */
async function resolveGeminiApiKey(explicitKey) {
  if (isRealKey(explicitKey)) return explicitKey;
  const envKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.GOOGLE_API_KEY;
  if (isRealKey(envKey)) return envKey;
  if (isRealKey(cachedGeminiKey)) return cachedGeminiKey;

  try {
    const db = admin.firestore();
    for (const docPath of ['exam_prep/ai_providers/items/gemini', 'tutor_ai/ai_providers/items/gemini', 'exam_prep/providers']) {
      const doc = await db.doc(docPath).get();
      if (doc.exists) {
        const data = doc.data() || {};
        const geminiKey = data.apiKey || data.api_key || data.gemini?.apiKey || data.google?.apiKey;
        if (isRealKey(geminiKey)) {
          cachedGeminiKey = geminiKey;
          return geminiKey;
        }
      }
    }
  } catch (_) {}
  return null;
}

/**
 * Generate a 768-dimensional embedding vector.
 * Uses OpenAI `text-embedding-3-small` (dimensions: 768) by default to match
 * Akeko+'s active funded provider, or Gemini `gemini-embedding-001` when
 * EMBEDDING_PROVIDER=gemini.
 */
async function embedText(text, explicitApiKey = null) {
  const clean = String(text || '').trim().slice(0, 8000);
  if (!clean) {
    throw new Error('Cannot embed empty text');
  }

  if (EMBEDDING_PROVIDER === 'gemini') {
    const apiKey = await resolveGeminiApiKey(explicitApiKey);
    if (!apiKey) {
      throw new Error('Missing GEMINI_API_KEY / GOOGLE_GENAI_API_KEY for vector embedding');
    }
    const modelName = EMBEDDING_MODEL.startsWith('gemini-') ? EMBEDDING_MODEL : 'gemini-embedding-001';
    const resp = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${modelName}`,
          content: { parts: [{ text: clean }] },
          outputDimensionality: EMBEDDING_DIMENSION,
        }),
      }
    );
    const json = await resp.json();
    if (!resp.ok || json?.error) {
      throw new Error(`Gemini embedding error (${resp.status}): ${json?.error?.message || JSON.stringify(json)}`);
    }
    const values = json?.embedding?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION) {
      throw new Error(`Gemini embedding returned invalid vector length: ${values?.length || 0}`);
    }
    return values;
  }

  // Default: OpenAI `text-embedding-3-small` truncated natively to 768 dimensions
  const openAiKey = await resolveOpenAIApiKey(explicitApiKey);
  if (!openAiKey) {
    throw new Error('Missing OPENAI_API_KEY for vector embedding');
  }
  const resp = await fetchImpl('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiKey}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: clean,
      dimensions: EMBEDDING_DIMENSION,
    }),
  });
  const json = await resp.json();
  if (!resp.ok || json?.error) {
    throw new Error(`OpenAI embedding error (${resp.status}): ${json?.error?.message || JSON.stringify(json)}`);
  }
  const values = json?.data?.[0]?.embedding;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSION) {
    throw new Error(`OpenAI embedding returned invalid vector length: ${values?.length || 0}`);
  }
  return values;
}

/**
 * Generate 768-dimensional embeddings for an array of texts in a single batched API call.
 */
async function embedBatchTexts(texts, explicitApiKey = null) {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  const cleaned = texts.map((t) => String(t || '').trim().slice(0, 8000) || ' ');

  if (EMBEDDING_PROVIDER === 'gemini') {
    // Fallback to sequential Gemini calls if Gemini provider is explicitly selected
    const out = [];
    for (const c of cleaned) {
      out.push(await embedText(c, explicitApiKey));
    }
    return out;
  }

  const openAiKey = await resolveOpenAIApiKey(explicitApiKey);
  if (!openAiKey) {
    throw new Error('Missing OPENAI_API_KEY for batch vector embedding');
  }
  const resp = await fetchImpl('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiKey}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: cleaned,
      dimensions: EMBEDDING_DIMENSION,
    }),
  });
  const json = await resp.json();
  if (!resp.ok || json?.error) {
    throw new Error(`OpenAI batch embedding error (${resp.status}): ${json?.error?.message || JSON.stringify(json)}`);
  }
  const rows = Array.isArray(json?.data) ? json.data : [];
  if (rows.length !== cleaned.length) {
    throw new Error(`OpenAI batch embedding count mismatch: expected ${cleaned.length}, got ${rows.length}`);
  }
  rows.sort((a, b) => a.index - b.index);
  return rows.map((r) => r.embedding);
}

/**
 * Load runtime cutover settings from `app_config/vector_settings` (60s TTL).
 * Modes:
 *   - 'legacy': bypass native vector search (instant rollback switch)
 *   - 'shadow': return legacy response while running native findNearest() in background
 *   - 'firestore_native': serve native findNearest() with automatic fallback
 */
async function getVectorSettings() {
  const now = Date.now();
  if (cachedSettings && now - cachedSettingsAt < SETTINGS_CACHE_TTL_MS) {
    return cachedSettings;
  }

  const defaults = {
    mode: process.env.VECTOR_SEARCH_MODE || 'firestore_native',
    default_limit: 5,
    fallback_on_error: true,
  };

  try {
    const doc = await admin.firestore().collection('app_config').doc('vector_settings').get();
    if (doc.exists && doc.data()) {
      const data = doc.data();
      cachedSettings = {
        mode: data.mode || defaults.mode,
        default_limit: Number(data.default_limit) || defaults.default_limit,
        fallback_on_error: data.fallback_on_error !== false,
      };
      cachedSettingsAt = now;
      return cachedSettings;
    }
  } catch (_) {}

  cachedSettings = defaults;
  cachedSettingsAt = now;
  return cachedSettings;
}

function resetVectorSettingsCache() {
  cachedSettings = null;
  cachedSettingsAt = 0;
}

/**
 * Upsert a past question into `question_vectors` with SHA-256 deduplication.
 * Skips calling Gemini if `content_hash` already matches in Firestore.
 */
async function upsertQuestionVector({
  examType,
  subject,
  questionId,
  questionData,
  precomputedVector = null,
  sourceType = 'past_question',
  customVectorId = null,
}) {
  const db = admin.firestore();
  const questionText = (questionData.question_text || questionData.question || questionData.text || '').toString().trim();
  if (!questionText) {
    return { skipped: true, reason: 'empty_question_text' };
  }

  const options = Array.isArray(questionData.options) ? questionData.options : [];
  const correctAnswer = questionData.correct_answer ?? questionData.answer ?? questionData.correct_option ?? null;
  const explanation = questionData.explanation ?? null;
  const passage = questionData.passage ?? null;
  const instruction = questionData.instruction ?? null;
  const year = questionData.year ? String(questionData.year) : 'Unknown';
  const qType = questionData.type || 'MCQ';
  const topic = questionData.topic || 'General';
  const questionNumber =
    questionData.question_number !== undefined && questionData.question_number !== null
      ? parseInt(questionData.question_number, 10) || null
      : null;

  const vectorId = customVectorId || buildVectorDocId(examType, subject, questionId);
  const vectorRef = db.collection(VECTOR_COLLECTION).doc(vectorId);
  const contentHash = computeContentHash({
    questionText,
    options,
    correctAnswer,
    explanation,
    passage,
    instruction,
  });

  // Check existing vector doc to avoid redundant Gemini embedding API calls
  const existingSnap = await vectorRef.get();
  if (existingSnap.exists && existingSnap.data()?.content_hash === contentHash && !precomputedVector) {
    await vectorRef.set(
      {
        exam_type: String(examType || 'UNKNOWN'),
        subject: String(subject || 'GENERAL'),
        year,
        type: qType,
        topic,
        question_number: questionNumber,
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { skipped: true, reason: 'unchanged_content_hash', vectorId };
  }

  const rawVector =
    precomputedVector ||
    (await embedText(
      formatEmbeddingInput({
        examType,
        subject,
        topic,
        instruction,
        passage,
        questionText,
        options,
      })
    ));

  const firestoreVector = toFirestoreVector(rawVector);

  await vectorRef.set(
    {
      question_id: questionId || vectorId,
      source_type: sourceType,
      source_path:
        sourceType === 'past_question'
          ? `past_questions/${examType}/${subject}/${questionId}`
          : `${sourceType}/${questionId || vectorId}`,
      exam_type: String(examType || 'UNKNOWN'),
      subject: String(subject || 'GENERAL'),
      year,
      type: qType,
      topic,
      question_number: questionNumber,
      question_text: questionText,
      options,
      correct_answer: correctAnswer,
      explanation,
      media_url: questionData.media_url || questionData.image_url || null,
      content_hash: contentHash,
      embedding_model: EMBEDDING_MODEL,
      embedding_dimension: EMBEDDING_DIMENSION,
      embedding: firestoreVector,
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return { skipped: false, vectorId };
}

/**
 * Batch-upsert up to ~100 past questions into `question_vectors` using:
 *   1. Single `db.getAll(...)` read to skip unchanged content_hash docs
 *   2. Single batched OpenAI `/v1/embeddings` request
 *   3. Single Firestore `db.batch()` commit
 */
async function upsertQuestionVectorsBatch(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return { embedded: 0, skipped: 0, failed: 0 };
  }
  const db = admin.firestore();
  const prepared = [];
  let skipped = 0;

  for (const item of items) {
    const { examType, subject, questionId, questionData } = item;
    const questionText = (questionData?.question_text || questionData?.question || questionData?.text || '').toString().trim();
    if (!questionText) {
      skipped++;
      continue;
    }
    const options = Array.isArray(questionData.options) ? questionData.options : [];
    const correctAnswer = questionData.correct_answer ?? questionData.answer ?? questionData.correct_option ?? null;
    const explanation = questionData.explanation ?? null;
    const passage = questionData.passage ?? null;
    const instruction = questionData.instruction ?? null;
    const year = questionData.year ? String(questionData.year) : 'Unknown';
    const qType = questionData.type || 'MCQ';
    const topic = questionData.topic || 'General';
    const questionNumber =
      questionData.question_number !== undefined && questionData.question_number !== null
        ? parseInt(questionData.question_number, 10) || null
        : null;
    const vectorId = buildVectorDocId(examType, subject, questionId);
    const contentHash = computeContentHash({ questionText, options, correctAnswer, explanation, passage, instruction });

    prepared.push({
      examType,
      subject,
      questionId,
      questionText,
      options,
      correctAnswer,
      explanation,
      passage,
      instruction,
      year,
      qType,
      topic,
      questionNumber,
      mediaUrl: questionData.media_url || questionData.image_url || null,
      vectorId,
      vectorRef: db.collection(VECTOR_COLLECTION).doc(vectorId),
      contentHash,
    });
  }

  if (prepared.length === 0) {
    return { embedded: 0, skipped, failed: 0 };
  }

  // 1. Check existing hashes in 1 read round-trip
  const existingSnaps = await db.getAll(...prepared.map((p) => p.vectorRef));
  const toEmbed = [];
  for (let i = 0; i < prepared.length; i++) {
    const existing = existingSnaps[i];
    if (
      existing &&
      existing.exists &&
      existing.data()?.content_hash === prepared[i].contentHash &&
      existing.data()?.embedding_model === EMBEDDING_MODEL
    ) {
      skipped++;
    } else {
      toEmbed.push(prepared[i]);
    }
  }

  if (toEmbed.length === 0) {
    return { embedded: 0, skipped, failed: 0 };
  }

  // 2. Embed all changed/missing questions in 1 batched API request
  const inputs = toEmbed.map((p) =>
    formatEmbeddingInput({
      examType: p.examType,
      subject: p.subject,
      topic: p.topic,
      instruction: p.instruction,
      passage: p.passage,
      questionText: p.questionText,
      options: p.options,
    })
  );
  const vectors = await embedBatchTexts(inputs);

  // 3. Write all vectors in 1 Firestore batch commit
  const batch = db.batch();
  for (let i = 0; i < toEmbed.length; i++) {
    const p = toEmbed[i];
    batch.set(
      p.vectorRef,
      {
        question_id: p.questionId,
        source_type: 'past_question',
        source_path: `past_questions/${p.examType}/${p.subject}/${p.questionId}`,
        exam_type: String(p.examType || 'UNKNOWN'),
        subject: String(p.subject || 'GENERAL'),
        year: p.year,
        type: p.qType,
        topic: p.topic,
        question_number: p.questionNumber,
        question_text: p.questionText,
        options: p.options,
        correct_answer: p.correctAnswer,
        explanation: p.explanation,
        media_url: p.mediaUrl,
        content_hash: p.contentHash,
        embedding_model: EMBEDDING_MODEL,
        embedding_dimension: EMBEDDING_DIMENSION,
        embedding: toFirestoreVector(vectors[i]),
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
  await batch.commit();

  return { embedded: toEmbed.length, skipped, failed: 0 };
}

/**
 * Remove a deleted question's shadow vector document.
 */
async function deleteQuestionVector(examType, subject, questionId) {
  const vectorId = buildVectorDocId(examType, subject, questionId);
  await admin.firestore().collection(VECTOR_COLLECTION).doc(vectorId).delete();
  return { deleted: true, vectorId };
}

/**
 * Execute 1-hop Firestore Native Vector Search (`findNearest`) against `question_vectors`.
 */
async function findSimilarQuestions({
  question,
  examType = null,
  subject = null,
  limit = 5,
  queryVectorOverride = null,
}) {
  const db = admin.firestore();
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 5, 1), 50);
  const rawVector = queryVectorOverride || (await embedText(question));
  const queryVector = toFirestoreVector(rawVector);

  let baseQuery = db.collection(VECTOR_COLLECTION);
  if (examType && examType !== 'ALL' && subject && subject !== 'ALL') {
    baseQuery = baseQuery.where('exam_type', '==', examType).where('subject', '==', subject);
  } else if (subject && subject !== 'ALL') {
    baseQuery = baseQuery.where('subject', '==', subject);
  }

  let vectorQuery;
  try {
    vectorQuery = baseQuery.findNearest({
      vectorField: 'embedding',
      queryVector,
      limit: safeLimit,
      distanceMeasure: 'COSINE',
      distanceResultField: 'vector_distance',
    });
  } catch (_) {
    // Compatibility fallback for older minor versions of firebase-admin
    vectorQuery = baseQuery.findNearest('embedding', queryVector, {
      limit: safeLimit,
      distanceMeasure: 'COSINE',
    });
  }

  const snapshot = await vectorQuery.get();
  return snapshot.docs.map((doc) => {
    const d = doc.data() || {};
    const distance = typeof d.vector_distance === 'number' ? d.vector_distance : null;
    const similarity = distance !== null ? Number((1 - distance).toFixed(4)) : null;
    return {
      id: d.question_id || doc.id,
      vector_id: doc.id,
      score: similarity !== null ? similarity : distance,
      distance,
      exam_type: d.exam_type || examType,
      subject: d.subject || subject,
      year: d.year || null,
      type: d.type || 'MCQ',
      topic: d.topic || 'General',
      question_number: d.question_number ?? null,
      question_text: d.question_text || '',
      options: Array.isArray(d.options) ? d.options : [],
      correct_answer: d.correct_answer ?? null,
      explanation: d.explanation ?? null,
      media_url: d.media_url ?? null,
    };
  });
}

module.exports = {
  VECTOR_COLLECTION,
  EMBEDDING_MODEL,
  EMBEDDING_DIMENSION,
  normalizeIdSegment,
  buildVectorDocId,
  buildStudyDocVectorId,
  buildQueueVectorId,
  formatEmbeddingInput,
  computeContentHash,
  toFirestoreVector,
  embedText,
  embedBatchTexts,
  getVectorSettings,
  resetVectorSettingsCache,
  upsertQuestionVector,
  upsertQuestionVectorsBatch,
  deleteQuestionVector,
  findSimilarQuestions,
};
