/**
 * verifyVectorBackfill.js
 * Non-destructive completeness & parity audit tool for Phase 3.
 * Compares valid question counts per `(examType, subject)` in `past_questions`
 * against indexed native vectors in `question_vectors`, and verifies that
 * `exam_prep/vector_queue/items` has 0 unmigrated items remaining.
 *
 * Can be invoked as:
 *   - Admin Callable Cloud Function: `verifyVectorBackfill`
 *   - Local CLI script: `node functions/verifyVectorBackfill.js`
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
if (!admin.apps.length) {
  try {
    const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'akeko-b7b96';
    admin.initializeApp(process.env.FIREBASE_CONFIG ? undefined : { projectId });
  } catch (_) {}
}

const { VECTOR_COLLECTION, buildVectorDocId } = require('./utils/vectorStore');
const { discoverExamSubjectPairs } = require('./backfillQuestionVectors');

async function auditVectorParity() {
  const db = admin.firestore();
  const pairs = await discoverExamSubjectPairs(db);
  const report = [];
  let totalSourceQuestions = 0;
  let totalIndexedVectors = 0;
  let totalMissing = 0;

  // Single projected scan of `question_vectors` (omits 768-float embedding payloads for speed)
  const vecColRef = db.collection(VECTOR_COLLECTION);
  const vecProj = typeof vecColRef.select === 'function' ? vecColRef.select('source_type', 'exam_type', 'subject') : vecColRef;
  const allVecSnap = await vecProj.get();
  const indexedByPair = new Map();
  for (const d of allVecSnap.docs) {
    const vd = d.data() || {};
    if (vd.source_type && vd.source_type !== 'past_question') continue;
    const key = `${vd.exam_type}::${vd.subject}`;
    if (!indexedByPair.has(key)) indexedByPair.set(key, new Set());
    indexedByPair.get(key).add(d.id);
  }

  for (const { examType, subject } of pairs) {
    const srcCol = db.collection('past_questions').doc(examType).collection(subject);
    const srcProj = typeof srcCol.select === 'function' ? srcCol.select('question_text', 'question') : srcCol;
    const srcSnap = await srcProj.get();
    const validSourceIds = [];
    for (const doc of srcSnap.docs) {
      if (doc.id === 'passages' || doc.id.startsWith('_')) continue;
      const d = doc.data() || {};
      const qText = (d.question_text || d.question || '').toString().trim();
      if (qText) validSourceIds.push(doc.id);
    }

    const indexedVectorIds = indexedByPair.get(`${examType}::${subject}`) || new Set();
    const missingQuestionIds = validSourceIds.filter(
      (qId) => !indexedVectorIds.has(buildVectorDocId(examType, subject, qId))
    );

    totalSourceQuestions += validSourceIds.length;
    totalIndexedVectors += indexedVectorIds.size;
    totalMissing += missingQuestionIds.length;

    report.push({
      examType,
      subject,
      sourceCount: validSourceIds.length,
      vectorCount: indexedVectorIds.size,
      missingCount: missingQuestionIds.length,
      sampleMissingIds: missingQuestionIds.slice(0, 10),
    });
  }

  // Check vector_queue drain status
  const queueSnap = await db.collection('exam_prep').doc('vector_queue').collection('items').get();
  let unmigratedQueueItems = 0;
  for (const qDoc of queueSnap.docs) {
    const qData = qDoc.data() || {};
    if (qData.migrated_to_native !== true && String(qData.text || '').trim()) {
      unmigratedQueueItems++;
    }
  }

  return {
    readyForCutover: totalMissing === 0 && unmigratedQueueItems === 0,
    totalPairsChecked: pairs.length,
    totalSourceQuestions,
    totalIndexedVectors,
    totalMissing,
    unmigratedQueueItems,
    breakdown: report,
    checkedAt: new Date().toISOString(),
  };
}

exports.verifyVectorBackfill = onCall(
  {
    timeoutSeconds: 300,
    memory: '512MiB',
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
      throw new HttpsError('permission-denied', 'Admin privileges required');
    }
    return auditVectorParity();
  }
);

exports.auditVectorParity = auditVectorParity;

if (require.main === module) {
  auditVectorParity()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(summary.readyForCutover ? 0 : 1);
    })
    .catch((err) => {
      console.error('[VerifyVectorBackfill] Error:', err);
      process.exit(1);
    });
}
