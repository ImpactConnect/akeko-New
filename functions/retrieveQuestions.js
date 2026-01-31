const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { v1beta1 } = require('@google-cloud/aiplatform');

// Callable function: given a question, examType, subject, return nearest neighbors from vector index
exports.retrieveQuestions = functions.https.onCall(async (data, context) => {
  const { question, examType, subject } = data || {};
  if (!question || !examType || !subject) {
    throw new functions.https.HttpsError('invalid-argument', 'question, examType, subject are required');
  }

  // Require auth unless explicitly allowed via env for dev
  const allowPublic = process.env.ALLOW_PUBLIC_RAG === 'true';
  if (!allowPublic && !context?.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Authentication required');
  }

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!GEMINI_API_KEY) throw new functions.https.HttpsError('failed-precondition', 'Missing GEMINI_API_KEY');

  const projectId = process.env.GCP_PROJECT || process.env.GCLOUD_PROJECT || process.env.FIREBASE_CONFIG?.projectId;
  const location = process.env.VECTOR_INDEX_LOCATION || 'us-central1';
  const indexId = process.env.VECTOR_INDEX_ID;
  const endpointId = process.env.VECTOR_INDEX_ENDPOINT_ID;
  const deployedIndexId = process.env.VECTOR_DEPLOYED_INDEX_ID;
  if (!projectId) throw new functions.https.HttpsError('failed-precondition', 'Missing project id');
  if (!indexId && !(endpointId && deployedIndexId)) {
    throw new functions.https.HttpsError('failed-precondition', 'Provide VECTOR_INDEX_ID or VECTOR_INDEX_ENDPOINT_ID + VECTOR_DEPLOYED_INDEX_ID');
  }

  try {
    const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
    const embeddingModel = genAI.getGenerativeModel({ model: 'text-embedding-004' });
    const embed = await embeddingModel.embedContent(question);
    const queryVector = embed?.embedding?.values || [];

    const client = new v1beta1.VectorServiceClient({
      apiEndpoint: `${location}-aiplatform.googleapis.com`,
    });

    const request = {
      queries: [{
        featureVector: queryVector,
        restricts: [
          { namespace: 'examType', allowTokens: [examType] },
          { namespace: 'subject', allowTokens: [subject] },
        ],
      }],
      numNeighbors: 5,
    };

    if (endpointId && deployedIndexId) {
      request.indexEndpoint = `projects/${projectId}/locations/${location}/indexEndpoints/${endpointId}`;
      request.deployedIndexId = deployedIndexId;
    } else {
      request.index = `projects/${projectId}/locations/${location}/indexes/${indexId}`;
    }

    const [response] = await client.findNeighbors(request);

    const neighbors = (response?.nearestNeighbors?.[0]?.neighbors || []).map((n) => ({
      score: n.distance,
      id: n.datapoint?.datapointId,
      // optional: return text if stored; for now only id & score
    }));
    return { neighbors };
  } catch (e) {
    await admin.firestore().collection('ai_logs').add({ function: 'retrieveQuestions', error: e.message, timestamp: new Date().toISOString() });
    throw new functions.https.HttpsError('internal', e.message || 'Vector search failed');
  }
});