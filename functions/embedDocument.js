const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const {
  embedText,
  upsertQuestionVector,
  buildStudyDocVectorId,
} = require('./utils/vectorStore');

// Scheduled function: create native Firestore embeddings for docs queued in exam_prep/docs_to_embed/items
exports.embedDocument = functions.pubsub.schedule('every 5 minutes').onRun(async () => {
  const db = admin.firestore();

  const docsRef = db
    .collection('exam_prep')
    .doc('docs_to_embed')
    .collection('items')
    .where('embedded', '==', false)
    .limit(50);

  const snapshot = await docsRef.get();
  if (snapshot.empty) return 'No docs to embed';

  const keepLegacyQueue = process.env.LEGACY_VERTEX_QUEUE === 'true';

  for (const doc of snapshot.docs) {
    const data = doc.data() || {};
    const { text, examType, subject } = data;
    if (!text || !String(text).trim()) {
      await doc.ref.update({ embedded: true, error: 'missing_text' });
      continue;
    }

    try {
      const vector = await embedText(text);
      const vectorId = buildStudyDocVectorId(doc.id);

      // Primary write: directly into unified `question_vectors` with FieldValue.vector()
      await upsertQuestionVector({
        examType: examType || 'UNKNOWN',
        subject: subject || 'GENERAL',
        questionId: doc.id,
        questionData: {
          question_text: text,
          options: data.options || [],
          correct_answer: data.correct_answer || data.answer || null,
          explanation: data.explanation || null,
          year: data.year || 'StudyDoc',
          type: data.type || 'StudyDoc',
          topic: data.topic || 'General',
        },
        precomputedVector: vector,
        sourceType: 'study_doc',
        customVectorId: vectorId,
      });

      // Optional transitional dual-write if LEGACY_VERTEX_QUEUE === 'true'
      if (keepLegacyQueue) {
        await db.collection('exam_prep').doc('vector_queue').collection('items').add({
          vector,
          examType: examType || 'UNKNOWN',
          subject: subject || 'GENERAL',
          text,
          migrated_to_native: true,
          createdAt: Date.now(),
        });
      }

      await doc.ref.update({
        embedded: true,
        vector_id: vectorId,
        embedded_at: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (e) {
      await doc.ref.update({ embedded: true, error: e.message });
      await db.collection('ai_logs').add({
        function: 'embedDocument',
        doc_id: doc.id,
        error: e.message,
        timestamp: new Date().toISOString(),
      });
    }
  }

  return 'Embedding batch completed';
});
