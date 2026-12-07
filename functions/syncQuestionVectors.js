/**
 * syncQuestionVectors.js
 * Event-driven Firestore v2 trigger that keeps `question_vectors` synchronized
 * in real time whenever `past_questions/{examType}/{subject}/{questionId}` is
 * created, updated, or deleted (via ingestExamPdf or Flutter Admin views).
 *
 * Strictly read-only with respect to `past_questions` — never mutates source docs.
 */

const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const admin = require('firebase-admin');
const {
  upsertQuestionVector,
  deleteQuestionVector,
} = require('./utils/vectorStore');

/**
 * Core handler extracted for direct unit-testability.
 */
async function handlePastQuestionWrite(event) {
  const { examType, subject, questionId } = event.params || {};
  if (!examType || !subject || !questionId) return { ignored: true, reason: 'missing_params' };

  // Guard: ignore nested passages container doc (`past_questions/{examType}/{subject}/passages/...`)
  if (questionId === 'passages' || questionId.startsWith('_')) {
    return { ignored: true, reason: 'reserved_document_id' };
  }

  const afterSnap = event.data ? event.data.after : null;

  // Handle Deletion (including cascade deletes from exam_prep_service.dart)
  if (!afterSnap || !afterSnap.exists) {
    try {
      return await deleteQuestionVector(examType, subject, questionId);
    } catch (err) {
      console.warn(`[syncQuestionVector] Delete sync warning for ${examType}/${subject}/${questionId}:`, err.message);
      return { deleted: false, error: err.message };
    }
  }

  const afterData = afterSnap.data() || {};
  const questionText = (afterData.question_text || afterData.question || '').toString().trim();
  if (!questionText) {
    return { ignored: true, reason: 'not_a_question_doc' };
  }

  try {
    return await upsertQuestionVector({
      examType,
      subject,
      questionId,
      questionData: afterData,
      sourceType: 'past_question',
    });
  } catch (err) {
    console.error(`[syncQuestionVector] Upsert failed for ${examType}/${subject}/${questionId}:`, err.message);
    try {
      await admin.firestore().collection('ai_logs').add({
        function: 'syncQuestionVector',
        exam_type: examType,
        subject,
        question_id: questionId,
        error: err.message,
        timestamp: new Date().toISOString(),
      });
    } catch (_) {}
    return { skipped: true, error: err.message };
  }
}

exports.syncQuestionVector = onDocumentWritten(
  {
    document: 'past_questions/{examType}/{subject}/{questionId}',
    timeoutSeconds: 120,
    memory: '512MiB',
  },
  handlePastQuestionWrite
);

exports.handlePastQuestionWrite = handlePastQuestionWrite;
