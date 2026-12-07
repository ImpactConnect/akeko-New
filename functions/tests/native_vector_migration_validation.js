/**
 * native_vector_migration_validation.js
 * End-to-End 5-Phase Validation Suite for Akeko+'s Zero-Downtime Migration
 * from Google Cloud Vertex AI Vector Search to Firestore Native Vector Search.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== Akeko+ Firestore Native Vector Migration Validation Suite ===');

// ---------------------------------------------------------------------------
// In-Memory Firestore & Gemini Mock Harness (Zero Network / Deterministic)
// ---------------------------------------------------------------------------
const store = new Map(); // docPath -> plain object
let embedApiCalls = 0;
let forceFindNearestError = false;

function make768Vector(seed = 1) {
  return Array.from({ length: 768 }, (_, i) => Number((((i + 1) * seed) % 10) * 0.01));
}

function cosineDistance(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 1 : 1 - dot / denom;
}

function getDocsUnderCollection(colPath) {
  const prefix = `${colPath}/`;
  const docs = [];
  for (const [k, v] of store.entries()) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length);
    if (rest.includes('/')) continue; // direct children only
    docs.push({ id: rest, path: k, data: () => ({ ...v }), exists: true, ref: makeDocRef(k) });
  }
  docs.sort((a, b) => a.id.localeCompare(b.id));
  return docs;
}

function makeQuery(colPath, filters = [], limitNum = null, startAfterId = null) {
  return {
    where(field, op, val) {
      return makeQuery(colPath, [...filters, { field, op, val }], limitNum, startAfterId);
    },
    orderBy() {
      return makeQuery(colPath, filters, limitNum, startAfterId);
    },
    startAfter(cursorId) {
      const id = typeof cursorId === 'string' ? cursorId : cursorId?.id;
      return makeQuery(colPath, filters, limitNum, id);
    },
    limit(n) {
      return makeQuery(colPath, filters, n, startAfterId);
    },
    findNearest(opts) {
      return {
        async get() {
          if (forceFindNearestError) {
            throw new Error('FAILED_PRECONDITION: Vector index is still building');
          }
          const qVec = opts.queryVector?._values || opts.queryVector;
          const lim = opts.limit || 5;
          const distField = opts.distanceResultField || 'vector_distance';

          let candidates = getDocsUnderCollection(colPath).filter((d) => {
            const data = d.data();
            return filters.every((f) => f.op === '==' && data[f.field] === f.val);
          });

          candidates = candidates
            .filter((d) => d.data().embedding && Array.isArray(d.data().embedding._values))
            .map((d) => {
              const raw = d.data();
              const dist = cosineDistance(qVec, raw.embedding._values);
              const enriched = { ...raw, [distField]: dist };
              return { id: d.id, ref: d.ref, exists: true, data: () => enriched };
            })
            .sort((a, b) => a.data()[distField] - b.data()[distField])
            .slice(0, lim);

          return { empty: candidates.length === 0, size: candidates.length, docs: candidates };
        },
      };
    },
    async get() {
      let docs = getDocsUnderCollection(colPath).filter((d) => {
        const data = d.data();
        return filters.every((f) => f.op === '==' && data[f.field] === f.val);
      });
      if (startAfterId) {
        const idx = docs.findIndex((d) => d.id === startAfterId);
        docs = idx >= 0 ? docs.slice(idx + 1) : docs.filter((d) => d.id > startAfterId);
      }
      if (limitNum !== null) {
        docs = docs.slice(0, limitNum);
      }
      return { empty: docs.length === 0, size: docs.length, docs };
    },
  };
}

function makeDocRef(docPath) {
  const parts = docPath.split('/');
  const id = parts[parts.length - 1];
  return {
    id,
    path: docPath,
    collection(subName) {
      return makeCollectionRef(`${docPath}/${subName}`);
    },
    async get() {
      const val = store.get(docPath);
      return {
        id,
        exists: val !== undefined,
        data: () => (val !== undefined ? { ...val } : undefined),
        ref: makeDocRef(docPath),
      };
    },
    async set(data, opts = {}) {
      if (opts && opts.merge && store.has(docPath)) {
        store.set(docPath, { ...store.get(docPath), ...data });
      } else {
        store.set(docPath, { ...data });
      }
    },
    async update(data) {
      const prev = store.get(docPath) || {};
      store.set(docPath, { ...prev, ...data });
    },
    async delete() {
      store.delete(docPath);
    },
    async listCollections() {
      // Discover subcollections even when docPath itself is a phantom document!
      const prefix = `${docPath}/`;
      const subNames = new Set();
      for (const k of store.keys()) {
        if (k.startsWith(prefix)) {
          const rest = k.slice(prefix.length);
          const subCol = rest.split('/')[0];
          if (subCol) subNames.add(subCol);
        }
      }
      return Array.from(subNames).map((name) => makeCollectionRef(`${docPath}/${name}`));
    },
  };
}

function makeCollectionRef(colPath) {
  const parts = colPath.split('/');
  const id = parts[parts.length - 1];
  const baseQuery = makeQuery(colPath);
  return {
    id,
    path: colPath,
    doc(docId) {
      const finalId = docId || `auto_${Math.random().toString(36).slice(2, 10)}`;
      return makeDocRef(`${colPath}/${finalId}`);
    },
    async add(data) {
      const ref = this.doc();
      await ref.set(data);
      return ref;
    },
    async listDocuments() {
      // Includes phantom parent documents!
      const prefix = `${colPath}/`;
      const docIds = new Set();
      for (const k of store.keys()) {
        if (k.startsWith(prefix)) {
          const rest = k.slice(prefix.length);
          const firstSeg = rest.split('/')[0];
          if (firstSeg) docIds.add(firstSeg);
        }
      }
      return Array.from(docIds).map((dId) => makeDocRef(`${colPath}/${dId}`));
    },
    where: baseQuery.where,
    orderBy: baseQuery.orderBy,
    limit: baseQuery.limit,
    findNearest: baseQuery.findNearest,
    get: baseQuery.get,
  };
}

const mockFirestoreInstance = {
  collection: (name) => makeCollectionRef(name),
  doc: (docPath) => makeDocRef(docPath),
  async getAll(...refs) {
    return Promise.all(refs.map((r) => r.get()));
  },
  batch() {
    const ops = [];
    return {
      set(ref, data, opts) {
        ops.push(() => ref.set(data, opts));
      },
      delete(ref) {
        ops.push(() => ref.delete());
      },
      async commit() {
        await Promise.all(ops.map((fn) => fn()));
      },
    };
  },
};

const FieldValueMock = {
  serverTimestamp: () => 'MOCK_TS',
  vector: (arr) => ({ _type: 'FieldValue.vector', _values: [...arr] }),
};

const FieldPathMock = {
  documentId: () => '__name__',
};

const Module = require('module');
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'firebase-admin') {
    const fn = () => mockFirestoreInstance;
    fn.FieldValue = FieldValueMock;
    fn.FieldPath = FieldPathMock;
    return {
      apps: [{}],
      initializeApp: () => {},
      firestore: fn,
    };
  }
  if (id === 'firebase-admin/firestore') {
    return { FieldValue: FieldValueMock, FieldPath: FieldPathMock };
  }
  if (id === 'firebase-functions') {
    return {
      https: {
        HttpsError: class HttpsError extends Error {
          constructor(code, message) {
            super(message);
            this.code = code;
          }
        },
        onCall: (handler) => {
          const wrapped = (data, ctx) => handler(data, ctx);
          wrapped._handler = handler;
          return wrapped;
        },
      },
      pubsub: {
        schedule: () => ({
          onRun: (fn) => fn,
        }),
      },
    };
  }
  if (id === 'firebase-functions/v2/firestore') {
    return {
      onDocumentWritten: (_opts, handler) => handler,
    };
  }
  if (id === 'firebase-functions/v2/https') {
    return {
      HttpsError: class HttpsError extends Error {
        constructor(code, message) {
          super(message);
          this.code = code;
        }
      },
      onCall: (_opts, handler) => (typeof _opts === 'function' ? _opts : handler),
    };
  }
  if (id === '@google/generative-ai') {
    return {
      GoogleGenerativeAI: class {
        getGenerativeModel({ model }) {
          if (model === 'text-embedding-004') {
            return {
              async embedContent(text) {
                embedApiCalls++;
                const seed = String(text).includes('osmosis') ? 2 : 5;
                return { embedding: { values: make768Vector(seed) } };
              },
            };
          }
          return {
            async generateContent() {
              return {
                response: {
                  text: () =>
                    JSON.stringify({
                      is_correct: true,
                      explanation: 'Correctly explained water movement across semi-permeable membrane.',
                      correct_answer: 'Osmosis is movement of water molecules from dilute to concentrated solution.',
                      feedback: 'Well structured definition.',
                      hint: 'Mention semi-permeable membrane.',
                    }),
                },
              };
            },
          };
        }
      },
    };
  }
  if (id === 'node-fetch') {
    return global.fetch || (async () => ({ ok: true, json: async () => ({}) }));
  }
  return originalRequire.apply(this, arguments);
};

process.env.GEMINI_API_KEY = 'test-gemini-key-12345';
process.env.OPENAI_API_KEY = 'test-openai-key-12345';

global.fetch = async (url, opts) => {
  const body = opts?.body ? JSON.parse(opts.body) : {};
  if (String(url).includes('api.openai.com')) {
    const inputs = Array.isArray(body.input) ? body.input : [body.input];
    const data = inputs.map((inp, index) => {
      embedApiCalls++;
      const seed = String(inp).includes('osmosis') ? 2 : 5;
      return { index, embedding: make768Vector(seed) };
    });
    return { ok: true, status: 200, json: async () => ({ data }) };
  }
  const inputText = String(body.content?.parts?.[0]?.text || '');
  embedApiCalls++;
  const seed = inputText.includes('osmosis') ? 2 : 5;
  return { ok: true, status: 200, json: async () => ({ embedding: { values: make768Vector(seed) } }) };
};

const vectorStore = require('../utils/vectorStore');
const { handlePastQuestionWrite } = require('../syncQuestionVectors');
const { embedDocument } = require('../embedDocument');
const { runBackfillStep, discoverExamSubjectPairs } = require('../backfillQuestionVectors');
const { auditVectorParity } = require('../verifyVectorBackfill');
const { retrieveQuestions } = require('../retrieveQuestions');
const { evaluateAnswerRag } = require('../evaluateAnswerRag');

let passed = 0;
let failed = 0;

async function testAsync(name, fn) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

(async () => {
  // -------------------------------------------------------------------------
  // PHASE 1 TESTS: Indexes, Rules & vectorStore Unit Verification
  // -------------------------------------------------------------------------
  await testAsync('P1-V01: firestore.indexes.json defines all 3 native 768-dim vector indexes on question_vectors', async () => {
    const idxJson = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../firestore.indexes.json'), 'utf8')
    );
    const vecIndexes = idxJson.indexes.filter((i) => i.collectionGroup === 'question_vectors');
    assert.strictEqual(vecIndexes.length, 3, `Expected 3 question_vectors indexes, found ${vecIndexes.length}`);
    for (const idx of vecIndexes) {
      const embField = idx.fields.find((f) => f.fieldPath === 'embedding');
      assert(embField && embField.vectorConfig, 'Missing vectorConfig on embedding field');
      assert.strictEqual(embField.vectorConfig.dimension, 768);
    }
  });

  await testAsync('P1-V02: firestore.rules locks question_vectors to admin-read and server-only write', async () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    assert(rules.includes('match /question_vectors/{vectorId}'), 'Missing question_vectors match rule');
    assert(rules.includes('allow write: if false;'), 'question_vectors must forbid direct client writes');
  });

  await testAsync('P1-V03: vectorStore validates 768 dimensions and computes deterministic hashes/IDs', async () => {
    const id = vectorStore.buildVectorDocId('WAEC', 'Literature in English', 'q_101');
    assert.strictEqual(id, 'WAEC__Literature_in_English__q_101');

    assert.throws(() => vectorStore.toFirestoreVector([1, 2, 3]), /expected 768/);
    const validVec = vectorStore.toFirestoreVector(make768Vector(1));
    assert.strictEqual(validVec._values.length, 768);
  });

  // -------------------------------------------------------------------------
  // PHASE 2 TESTS: Live Sync Trigger & embedDocument
  // -------------------------------------------------------------------------
  await testAsync('P2-V01: syncQuestionVector creates vector, deduplicates metadata-only edits, and ignores passages', async () => {
    store.clear();
    embedApiCalls = 0;

    // 1. Guard: passages container doc must be ignored
    const passRes = await handlePastQuestionWrite({
      params: { examType: 'WAEC', subject: 'Biology', questionId: 'passages' },
      data: { after: { exists: true, data: () => ({ title: 'Passage container' }) } },
    });
    assert.strictEqual(passRes.ignored, true);
    assert.strictEqual(embedApiCalls, 0);

    // 2. Create a live question -> embeds once
    const qData = {
      question_text: 'Define osmosis in living plant cells.',
      options: ['Diffusion of water across semi-permeable membrane', 'Active transport'],
      correct_answer: 'Diffusion of water across semi-permeable membrane',
      year: '2023',
      question_number: 1,
    };
    const createRes = await handlePastQuestionWrite({
      params: { examType: 'WAEC', subject: 'Biology', questionId: 'q1' },
      data: { after: { exists: true, data: () => qData } },
    });
    assert.strictEqual(createRes.skipped, false);
    assert.strictEqual(embedApiCalls, 1);
    assert(store.has('question_vectors/WAEC__Biology__q1'));

    // 3. Metadata-only edit (question_number changed) -> 0 extra Gemini embed calls!
    const metaEditRes = await handlePastQuestionWrite({
      params: { examType: 'WAEC', subject: 'Biology', questionId: 'q1' },
      data: { after: { exists: true, data: () => ({ ...qData, question_number: 12 }) } },
    });
    assert.strictEqual(metaEditRes.skipped, true);
    assert.strictEqual(metaEditRes.reason, 'unchanged_content_hash');
    assert.strictEqual(embedApiCalls, 1, 'Metadata edit must not call Gemini embedding API again');
    assert.strictEqual(store.get('question_vectors/WAEC__Biology__q1').question_number, 12);

    // 4. Delete question -> deletes shadow vector automatically
    const delRes = await handlePastQuestionWrite({
      params: { examType: 'WAEC', subject: 'Biology', questionId: 'q1' },
      data: { after: { exists: false } },
    });
    assert.strictEqual(delRes.deleted, true);
    assert(!store.has('question_vectors/WAEC__Biology__q1'));
  });

  await testAsync('P2-V02: embedDocument writes study_docs directly into question_vectors', async () => {
    store.clear();
    store.set('exam_prep/docs_to_embed/items/docA', {
      text: 'Osmosis and plasmolysis notes for SS2 Biology',
      examType: 'WAEC',
      subject: 'Biology',
      embedded: false,
    });

    const msg = await embedDocument();
    assert.strictEqual(msg, 'Embedding batch completed');
    assert.strictEqual(store.get('exam_prep/docs_to_embed/items/docA').embedded, true);
    assert(store.has('question_vectors/study_doc__docA'));
  });

  // -------------------------------------------------------------------------
  // PHASE 3 TESTS: Zero-Loss Queue Drain, Phantom Doc Backfill & Parity Audit
  // -------------------------------------------------------------------------
  await testAsync('P3-V01: Backfill reuses vector_queue vectors at $0 cost, discovers phantom exam docs, and passes parity audit', async () => {
    store.clear();
    embedApiCalls = 0;

    // Seed an existing queued vector (already has 768 floats from before migration)
    store.set('exam_prep/vector_queue/items/vq1', {
      vector: make768Vector(3),
      examType: 'JAMB',
      subject: 'Chemistry',
      text: 'Boyle law states pressure is inversely proportional to volume',
    });

    // Seed historical past_questions under PHANTOM parent `past_questions/WAEC` (no doc at `past_questions/WAEC`!)
    store.set('past_questions/WAEC/Biology/q10', {
      question_text: 'What is osmosis in plant cells?',
      options: ['Water diffusion across semi-permeable membrane', 'Transpiration'],
      correct_answer: 'Water diffusion across semi-permeable membrane',
      explanation: 'Water moves across a selectively permeable membrane.',
      year: '2022',
    });
    store.set('past_questions/WAEC/Biology/q11', {
      question_text: 'Which organelle is the powerhouse of the cell?',
      options: ['Mitochondrion', 'Ribosome'],
      correct_answer: 'Mitochondrion',
      year: '2021',
    });
    // Also seed nested passages container to ensure backfill + audit both ignore it
    store.set('past_questions/WAEC/Biology/passages', { info: 'container' });

    // Confirm phantom discovery finds WAEC/Biology
    const pairs = await discoverExamSubjectPairs(mockFirestoreInstance);
    assert.strictEqual(pairs.length, 1);
    assert.deepStrictEqual(pairs[0], { examType: 'WAEC', subject: 'Biology' });

    // Before backfill, parity audit must report readyForCutover === false
    const preAudit = await auditVectorParity();
    assert.strictEqual(preAudit.readyForCutover, false);
    assert.strictEqual(preAudit.totalMissing, 2);
    assert.strictEqual(preAudit.unmigratedQueueItems, 1);

    // Step 1 of backfill drains vector_queue with ZERO Gemini API calls!
    const s1 = await runBackfillStep({ batchSize: 40 });
    assert.strictEqual(s1.stats.queueMigrated, 1);
    assert.strictEqual(embedApiCalls, 0, 'Precomputed 768-dim queue vectors must be migrated with 0 Gemini calls');
    assert(store.has('exam_prep/vector_queue/items/vq1'), 'Source vector_queue item must NOT be deleted in Phase 3');
    assert.strictEqual(store.get('exam_prep/vector_queue/items/vq1').migrated_to_native, true);
    assert(store.has('question_vectors/queue__vq1'));

    // Step 2 of backfill embeds WAEC/Biology historical questions without modifying past_questions
    const beforeSourceSnapshot = JSON.stringify(store.get('past_questions/WAEC/Biology/q10'));
    const s2 = await runBackfillStep({ batchSize: 40 });
    assert.strictEqual(s2.completed, true);
    assert.strictEqual(s2.stats.questionsEmbedded, 2);
    assert.strictEqual(
      JSON.stringify(store.get('past_questions/WAEC/Biology/q10')),
      beforeSourceSnapshot,
      'past_questions source document must remain byte-for-byte untouched'
    );

    // After backfill, parity audit must report 100% completion (readyForCutover === true)
    const postAudit = await auditVectorParity();
    assert.strictEqual(postAudit.readyForCutover, true);
    assert.strictEqual(postAudit.totalMissing, 0);
    assert.strictEqual(postAudit.unmigratedQueueItems, 0);
  });

  // -------------------------------------------------------------------------
  // PHASE 4 TESTS: Shadow Mode, Native Cutover & Instant Rollback
  // -------------------------------------------------------------------------
  await testAsync('P4-V01: retrieveQuestions & evaluateAnswerRag support shadow, firestore_native, and instant legacy rollback + error fallback', async () => {
    // 1. Shadow Mode
    store.set('app_config/vector_settings', { mode: 'shadow', default_limit: 5, fallback_on_error: true });
    vectorStore.resetVectorSettingsCache();

    const shadowRes = await retrieveQuestions(
      { question: 'Explain osmosis in plant cells', examType: 'WAEC', subject: 'Biology' },
      { auth: { uid: 'student_1' } }
    );
    assert.strictEqual(shadowRes.mode, 'shadow');
    assert(shadowRes.neighbors.length > 0);

    // Allow microtask shadow promise to flush into ai_logs
    await new Promise((r) => setTimeout(r, 25));
    const logs = getDocsUnderCollection('ai_logs').map((d) => d.data());
    assert(logs.some((l) => l.step === 'vector_shadow_check'), 'Shadow mode must log vector_shadow_check to ai_logs');

    // 2. Flip to firestore_native -> 1-hop findNearest ranks osmosis question #1!
    store.set('app_config/vector_settings', { mode: 'firestore_native', default_limit: 5, fallback_on_error: true });
    vectorStore.resetVectorSettingsCache();

    const nativeRes = await retrieveQuestions(
      { question: 'Explain osmosis in plant cells', examType: 'WAEC', subject: 'Biology' },
      { auth: { uid: 'student_1' } }
    );
    assert.strictEqual(nativeRes.mode, 'firestore_native');
    assert.strictEqual(nativeRes.neighbors[0].id, 'q10');
    assert(nativeRes.neighbors[0].question_text.includes('osmosis'), 'Hydrated question_text must be returned in 1 hop');
    assert.strictEqual(nativeRes.neighbors[0].embedding, undefined, 'Raw 768-float vector must not bloat client payload');

    // evaluateAnswerRag in firestore_native mode
    const evalRes = await evaluateAnswerRag(
      {
        question: 'Define osmosis.',
        userAnswer: 'Movement of water molecules across a semi-permeable membrane.',
        examType: 'WAEC',
        subject: 'Biology',
      },
      { auth: { uid: 'student_1' } }
    );
    assert.strictEqual(evalRes.is_correct, true);
    assert(evalRes.explanation.length > 10);

    // 3. Simulate index still building error -> automatic zero-downtime fallback!
    forceFindNearestError = true;
    const fallbackRes = await retrieveQuestions(
      { question: 'Explain osmosis', examType: 'WAEC', subject: 'Biology' },
      { auth: { uid: 'student_1' } }
    );
    forceFindNearestError = false;
    assert.strictEqual(fallbackRes.mode, 'fallback_after_error');
    assert(fallbackRes.neighbors.length > 0, 'Must seamlessly serve past_questions fallback on index error');

    // 4. Instant Legacy Rollback toggle (`mode: 'legacy'`)
    store.set('app_config/vector_settings', { mode: 'legacy', default_limit: 5, fallback_on_error: true });
    vectorStore.resetVectorSettingsCache();

    const legacyRes = await retrieveQuestions(
      { question: 'Explain osmosis', examType: 'WAEC', subject: 'Biology' },
      { auth: { uid: 'student_1' } }
    );
    assert.strictEqual(legacyRes.mode, 'legacy');
    assert(legacyRes.neighbors.length > 0);
  });

  // -------------------------------------------------------------------------
  // PHASE 5 TESTS: Vertex AI Decommission & Dependency Hygiene
  // -------------------------------------------------------------------------
  await testAsync('P5-V01: @google-cloud/aiplatform and indexVectors cron are cleanly retired', async () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    assert.strictEqual(
      pkg.dependencies['@google-cloud/aiplatform'],
      undefined,
      '@google-cloud/aiplatform must be removed from functions/package.json'
    );

    const indexJs = fs.readFileSync(path.resolve(__dirname, '../index.js'), 'utf8');
    assert(!indexJs.includes("require('./indexVectors')"), 'indexVectors export must be removed from index.js');
    assert(indexJs.includes('syncQuestionVector'), 'syncQuestionVector must be exported in index.js');
    assert(indexJs.includes('backfillQuestionVectors'), 'backfillQuestionVectors must be exported in index.js');
    assert(indexJs.includes('verifyVectorBackfill'), 'verifyVectorBackfill must be exported in index.js');

    // Ensure no active runtime JS file imports @google-cloud/aiplatform
    const fnDir = path.resolve(__dirname, '..');
    const jsFiles = fs.readdirSync(fnDir).filter((f) => f.endsWith('.js'));
    for (const file of jsFiles) {
      const src = fs.readFileSync(path.join(fnDir, file), 'utf8');
      assert(
        !src.includes("require('@google-cloud/aiplatform')") && !src.includes('require("@google-cloud/aiplatform")'),
        `Active file ${file} still imports @google-cloud/aiplatform`
      );
    }
  });

  console.log('\n===============================================================');
  console.log(`Native Vector Migration Results: ${passed} passed, ${failed} failed.`);
  console.log('===============================================================');

  if (failed > 0) {
    process.exit(1);
  }
})();
