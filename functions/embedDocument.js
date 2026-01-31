const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Scheduled function: create embeddings for docs queued in Firestore
exports.embedDocument = functions.pubsub.schedule('every 5 minutes').onRun(async () => {
  const db = admin.firestore();

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!GEMINI_API_KEY) {
    console.warn('embedDocument: Missing GEMINI_API_KEY/GOOGLE_GENAI_API_KEY');
    return 'No API key configured';
  }

  const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
  const embeddingModel = genAI.getGenerativeModel({ model: 'text-embedding-004' });

  const docsRef = db.collection('exam_prep').doc('docs_to_embed').collection('items').where('embedded', '==', false).limit(50);
  const snapshot = await docsRef.get();
  if (snapshot.empty) return 'No docs to embed';

  for (const doc of snapshot.docs) {
    const { text, examType, subject } = doc.data();
    if (!text) {
      await doc.ref.update({ embedded: true, error: 'missing_text' });
      continue;
    }

    try {
      const embedding = await embeddingModel.embedContent(text);
      const vector = embedding?.embedding?.values || [];
      if (!Array.isArray(vector) || vector.length === 0) {
        await doc.ref.update({ embedded: true, error: 'empty_vector' });
        continue;
      }

      await db.collection('exam_prep').doc('vector_queue').collection('items').add({
        vector,
        examType: examType || 'UNKNOWN',
        subject: subject || 'GENERAL',
        text,
        createdAt: Date.now(),
      });

      await doc.ref.update({ embedded: true });
    } catch (e) {
      await doc.ref.update({ embedded: true, error: e.message });
      await db.collection('ai_logs').add({ function: 'embedDocument', error: e.message, timestamp: new Date().toISOString() });
    }
  }

  return 'Embedding batch completed';
});