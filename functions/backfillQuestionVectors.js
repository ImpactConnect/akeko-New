/**
 * backfillQuestionVectors.js
 * Non-destructive, resumable backfill worker for migrating:
 *   1. Unindexed embeddings in `exam_prep/vector_queue/items` (reuses 768-dim vectors at $0 API cost)
 *   2. All historical questions across `past_questions/{examType}/{subject}/{questionId}`
 *
 * Uses `listDocuments()` + `listCollections()` so phantom `past_questions/{examType}`
 * parent documents created by `ingestExamPdf.js` are discovered 100% reliably.
 *
 * Can be invoked as:
 *   - Admin Callable Cloud Function: `backfillQuestionVectors`
 *   - Local CLI script: `node functions/backfillQuestionVectors.js [--all] [--reset]`
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
if (!admin.apps.length) {
  try {
    const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'akeko-b7b96';
    admin.initializeApp(process.env.FIREBASE_CONFIG ? undefined : { projectId });
  } catch (_) {}
}

const {
  EMBEDDING_DIMENSION,
  upsertQuestionVector,
  upsertQuestionVectorsBatch,
  buildQueueVectorId,
} = require('./utils/vectorStore');

const STATE_DOC_PATH = 'scheduler_state/vectorBackfill';
const DEFAULT_BATCH_SIZE = Number(process.env.BACKFILL_BATCH_SIZE) || 50;
const DEFAULT_CONCURRENCY = Number(process.env.BACKFILL_CONCURRENCY) || 8;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Execute async mapper with bounded concurrency and exponential backoff on 429s.
 */
async function runWithConcurrency(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function runner() {
    while (cursor < items.length) {
      const idx = cursor++;
      let attempt = 0;
      while (attempt < 4) {
        try {
          results[idx] = await workerFn(items[idx], idx);
          break;
        } catch (err) {
          attempt++;
          const msg = String(err?.message || '');
          const isRateLimit = msg.includes('429') || msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('rate');
          if (isRateLimit && attempt < 4) {
            await sleep(500 * Math.pow(2, attempt));
            continue;
          }
          results[idx] = { error: msg };
          break;
        }
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runner());
  await Promise.all(workers);
  return results;
}

/**
 * Discover all `(examType, subject)` subcollections under `past_questions`,
 * including phantom parent documents that have no top-level fields.
 */
async function discoverExamSubjectPairs(db) {
  const pairs = [];
  const seen = new Set();

  const pastQuestionsCol = db.collection('past_questions');
  const examRefs = typeof pastQuestionsCol.listDocuments === 'function'
    ? await pastQuestionsCol.listDocuments()
    : (await pastQuestionsCol.get()).docs.map((d) => d.ref);

  for (const examRef of examRefs) {
    const examType = examRef.id;
    if (!examType || typeof examRef.listCollections !== 'function') continue;
    const subCols = await examRef.listCollections();
    for (const subCol of subCols) {
      const subject = subCol.id;
      const key = `${examType}::${subject}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push({ examType, subject });
      }
    }
  }

  pairs.sort((a, b) => `${a.examType}/${a.subject}`.localeCompare(`${b.examType}/${b.subject}`));
  return pairs;
}

/**
 * Part A: Drain `exam_prep/vector_queue/items` into `question_vectors` without deleting queue items.
 * Paginates by document ID so legacy items lacking `migrated_to_native` are never skipped.
 */
async function drainVectorQueueSlice(db, lastQueueDocId = null, batchSize = 100) {
  const FieldPath = admin.firestore.FieldPath;
  let query = db
    .collection('exam_prep')
    .doc('vector_queue')
    .collection('items')
    .orderBy(FieldPath.documentId())
    .limit(batchSize);

  if (lastQueueDocId) {
    query = query.startAfter(lastQueueDocId);
  }

  const snap = await query.get();
  if (snap.empty) {
    return { done: true, lastQueueDocId: null, migrated: 0, skipped: 0, failed: 0 };
  }

  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  await runWithConcurrency(snap.docs, DEFAULT_CONCURRENCY, async (doc) => {
    const data = doc.data() || {};
    if (data.migrated_to_native === true) {
      skipped++;
      return;
    }

    const text = (data.text || '').toString().trim();
    if (!text) {
      await doc.ref.set({ migrated_to_native: true, migration_note: 'empty_text' }, { merge: true });
      skipped++;
      return;
    }

    const hasValidPrecomputed =
      Array.isArray(data.vector) && data.vector.length === EMBEDDING_DIMENSION;

    const res = await upsertQuestionVector({
      examType: data.examType || 'UNKNOWN',
      subject: data.subject || 'GENERAL',
      questionId: doc.id,
      questionData: {
        question_text: text,
        year: 'QueuedDoc',
        type: 'StudyDoc',
      },
      precomputedVector: hasValidPrecomputed ? data.vector : null,
      sourceType: 'vector_queue',
      customVectorId: buildQueueVectorId(doc.id),
    });

    if (res?.error) {
      failed++;
    } else {
      await doc.ref.set(
        {
          migrated_to_native: true,
          native_vector_id: res.vectorId,
          migrated_at: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      migrated++;
    }
  });

  const nextCursor = snap.docs[snap.docs.length - 1].id;
  return {
    done: snap.docs.length < batchSize,
    lastQueueDocId: nextCursor,
    migrated,
    skipped,
    failed,
  };
}

/**
 * Execute one resumable slice of the backfill (queue drain -> past_questions).
 */
async function runBackfillStep({ batchSize = DEFAULT_BATCH_SIZE, reset = false } = {}) {
  const db = admin.firestore();
  const FieldPath = admin.firestore.FieldPath;
  const stateRef = db.doc(STATE_DOC_PATH);

  let state = {
    phase: 'queue_drain',
    pairs: null,
    pairIndex: 0,
    lastDocId: null,
    lastQueueDocId: null,
    stats: {
      queueMigrated: 0,
      queueSkipped: 0,
      questionsEmbedded: 0,
      questionsSkipped: 0,
      questionsFailed: 0,
    },
    completed: false,
  };

  if (!reset) {
    const existing = await stateRef.get();
    if (existing.exists && existing.data()) {
      state = { ...state, ...existing.data(), stats: { ...state.stats, ...(existing.data().stats || {}) } };
    }
  }

  if (state.completed && !reset) {
    return { ...state, message: 'Backfill already marked completed. Pass reset: true to re-verify.' };
  }

  // Step 1: Drain `vector_queue` first
  if (state.phase === 'queue_drain') {
    const qRes = await drainVectorQueueSlice(db, state.lastQueueDocId, Math.max(batchSize, 50));
    state.stats.queueMigrated += qRes.migrated;
    state.stats.queueSkipped += qRes.skipped;
    state.stats.questionsFailed += qRes.failed;

    if (qRes.done) {
      state.phase = 'past_questions';
      state.lastQueueDocId = null;
    } else {
      state.lastQueueDocId = qRes.lastQueueDocId;
    }

    await stateRef.set(
      { ...state, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );
    return state;
  }

  // Step 2: Discover `(examType, subject)` pairs if not cached in state
  if (!Array.isArray(state.pairs)) {
    state.pairs = await discoverExamSubjectPairs(db);
    state.pairIndex = 0;
    state.lastDocId = null;
  }

  if (state.pairIndex >= state.pairs.length) {
    state.completed = true;
    state.phase = 'completed';
    await stateRef.set(
      { ...state, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );
    return state;
  }

  const currentPair = state.pairs[state.pairIndex];
  const { examType, subject } = currentPair;

  let qQuery = db
    .collection('past_questions')
    .doc(examType)
    .collection(subject)
    .orderBy(FieldPath.documentId())
    .limit(batchSize);

  if (state.lastDocId) {
    qQuery = qQuery.startAfter(state.lastDocId);
  }

  const snap = await qQuery.get();
  if (snap.empty) {
    state.pairIndex += 1;
    state.lastDocId = null;
    if (state.pairIndex >= state.pairs.length) {
      state.completed = true;
      state.phase = 'completed';
    }
    await stateRef.set(
      { ...state, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );
    return state;
  }

  const validItems = [];
  for (const doc of snap.docs) {
    // Guard: never treat nested `passages` container doc as a question
    if (doc.id === 'passages' || doc.id.startsWith('_')) {
      state.stats.questionsSkipped += 1;
      continue;
    }
    const qData = doc.data() || {};
    const qText = (qData.question_text || qData.question || '').toString().trim();
    if (!qText) {
      state.stats.questionsSkipped += 1;
      continue;
    }
    validItems.push({ examType, subject, questionId: doc.id, questionData: qData });
  }

  if (validItems.length > 0) {
    try {
      const batchRes = await upsertQuestionVectorsBatch(validItems);
      state.stats.questionsEmbedded += batchRes.embedded;
      state.stats.questionsSkipped += batchRes.skipped;
      state.stats.questionsFailed += batchRes.failed;
    } catch (batchErr) {
      console.warn(`[Backfill] Batch fallback triggered for ${examType}/${subject}:`, batchErr.message);
      const outcomes = await runWithConcurrency(validItems, DEFAULT_CONCURRENCY, async (item) =>
        upsertQuestionVector({
          examType: item.examType,
          subject: item.subject,
          questionId: item.questionId,
          questionData: item.questionData,
          sourceType: 'past_question',
        })
      );
      for (const out of outcomes) {
        if (out?.error) state.stats.questionsFailed += 1;
        else if (out?.skipped) state.stats.questionsSkipped += 1;
        else state.stats.questionsEmbedded += 1;
      }
    }
  }

  if (snap.docs.length < batchSize) {
    state.pairIndex += 1;
    state.lastDocId = null;
    if (state.pairIndex >= state.pairs.length) {
      state.completed = true;
      state.phase = 'completed';
    }
  } else {
    state.lastDocId = snap.docs[snap.docs.length - 1].id;
  }

  await stateRef.set(
    { ...state, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
    { merge: true }
  );
  return state;
}

/**
 * Admin-authenticated Callable Function to trigger 1 or N slices of backfill.
 */
exports.backfillQuestionVectors = onCall(
  {
    timeoutSeconds: 540,
    memory: '1GiB',
    secrets: [OPENAI_API_KEY, GEMINI_API_KEY],
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }

    const uid = request.auth.uid;
    const db = admin.firestore();
    const [userSnap, adminSnap] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('admins').doc(uid).get(),
    ]);
    const role = (userSnap.data()?.role || '').toString();
    const isAdmin =
      adminSnap.exists ||
      ['admin', 'Admin', 'super_admin', 'superadmin', 'owner'].includes(role);
    if (!isAdmin) {
      throw new HttpsError('permission-denied', 'Admin privileges required to run vector backfill');
    }

    const batchSize = Math.min(Math.max(Number(request.data?.batchSize) || DEFAULT_BATCH_SIZE, 5), 100);
    const maxIterations = Math.min(Math.max(Number(request.data?.maxIterations) || 10, 1), 100);
    const reset = request.data?.reset === true;

    let latestState = null;
    for (let i = 0; i < maxIterations; i++) {
      latestState = await runBackfillStep({ batchSize, reset: i === 0 && reset });
      if (latestState.completed) break;
    }

    return latestState;
  }
);

exports.runBackfillStep = runBackfillStep;
exports.drainVectorQueueSlice = drainVectorQueueSlice;
exports.discoverExamSubjectPairs = discoverExamSubjectPairs;

// Local CLI execution: `node functions/backfillQuestionVectors.js [--all] [--reset]`
if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    const runAll = args.includes('--all');
    const reset = args.includes('--reset');
    console.log(`[Backfill] Starting (runAll=${runAll}, reset=${reset})...`);

    let step = 0;
    do {
      const state = await runBackfillStep({ batchSize: DEFAULT_BATCH_SIZE, reset: step === 0 && reset });
      step++;
      console.log(
        `[Backfill] Step ${step}: phase=${state.phase} pair=${state.pairIndex}/${state.pairs?.length ?? '?'} stats=${JSON.stringify(state.stats)}`
      );
      if (state.completed || !runAll) break;
    } while (true);

    process.exit(0);
  })().catch((err) => {
    console.error('[Backfill] Fatal error:', err);
    process.exit(1);
  });
}
