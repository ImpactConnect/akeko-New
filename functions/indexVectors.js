const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { v1beta1 } = require('@google-cloud/aiplatform');

// Scheduled function: upsert queued vectors into Vertex AI Vector Search index
exports.indexVectors = functions.pubsub.schedule('every 1 minutes').onRun(async () => {
  const db = admin.firestore();
  const projectId = process.env.GCP_PROJECT || process.env.GCLOUD_PROJECT || process.env.FUNCTIONS_EMULATOR_PROJECT || process.env.FIREBASE_CONFIG?.projectId;
  const location = process.env.VECTOR_INDEX_LOCATION || 'us-central1';
  const indexId = process.env.VECTOR_INDEX_ID;
  if (!projectId || !indexId) {
    console.warn('indexVectors: Missing GCP project or VECTOR_INDEX_ID');
    return 'Missing config';
  }

  const client = new v1beta1.VectorServiceClient({
    apiEndpoint: `${location}-aiplatform.googleapis.com`,
  });

  const itemsSnap = await db.collection('exam_prep').doc('vector_queue').collection('items').limit(50).get();
  if (itemsSnap.empty) return 'No vectors to index';

  const datapoints = itemsSnap.docs.map((d) => ({
    id: d.id,
    featureVector: d.data().vector,
    restricts: [
      { namespace: 'examType', allowTokens: [d.data().examType] },
      { namespace: 'subject', allowTokens: [d.data().subject] },
    ],
    crowdingTag: d.data().subject,
  }));

  try {
    await client.upsertDatapoints({
      index: `projects/${projectId}/locations/${location}/indexes/${indexId}`,
      datapoints,
    });

    // Mark processed
    for (const doc of itemsSnap.docs) await doc.ref.delete();
    return 'Index update complete';
  } catch (e) {
    await db.collection('ai_logs').add({ function: 'indexVectors', error: e.message, timestamp: new Date().toISOString() });
    console.error('indexVectors error:', e);
    return 'Indexing failed';
  }
});