// Smoke test for AI Tutor end-to-end using real Firestore docs and HTTP function
// Steps:
// 1) Ensure you have a service account JSON or Application Default Credentials set.
//    Windows example: setx GOOGLE_APPLICATION_CREDENTIALS "C:\\path\\to\\serviceAccount.json"
// 2) Optionally set an API key env var: setx GOOGLE_GENAI_API_KEY "<your-gemini-key>"
// 3) Run: node scripts/smoke_tutor.js

const admin = require('firebase-admin');
const fetch = require('node-fetch');

function initAdmin() {
  // Prefer Application Default Credentials when USE_ADC=1
  const useADC = process.env.USE_ADC === '1';
  if (useADC) {
    admin.initializeApp({ credential: admin.credential.applicationDefault() });
    console.log('Initialized with Application Default Credentials (USE_ADC=1)');
    return;
  }
  try {
    if (!admin.apps.length && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.cert(require(process.env.GOOGLE_APPLICATION_CREDENTIALS)),
      });
      console.log('Initialized with GOOGLE_APPLICATION_CREDENTIALS');
      return;
    }
  } catch (e) {
    console.warn('Failed to init with GOOGLE_APPLICATION_CREDENTIALS:', e.message);
  }
  try {
    if (!admin.apps.length) {
      const sa = require('../serviceAccount.json');
      admin.initializeApp({ credential: admin.credential.cert(sa) });
      console.log('Initialized with local serviceAccount.json');
      return;
    }
  } catch (e) {
    console.warn('No local serviceAccount.json found, trying applicationDefault...');
  }
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.applicationDefault() });
    console.log('Initialized with applicationDefault credentials');
  }
}

initAdmin();

const db = admin.firestore();

async function ensureTutorProvider(providerId) {
  const pid = (providerId || 'openai').toLowerCase();
  // Do not force active provider unless explicitly requested
  const shouldSetActive = process.env.SMOKE_SET_ACTIVE === '1';
  if (shouldSetActive) {
    const activeRef = db.doc('tutor_ai/model_config/items/active_provider');
    try {
      await activeRef.set({ provider: pid }, { merge: true });
      console.log('Active provider set to', pid);
    } catch (e) {
      console.warn('Failed to write active_provider (Firestore). Continuing:', e.message);
    }
  }

  // Choose API key source based on provider
  let apiKey = '';
  let model = 'gpt-4o-mini';
  if (pid === 'openai') {
    apiKey = process.env.OPENAI_API_KEY || '';
    model = 'gpt-4o-mini';
  } else if (pid === 'openrouter') {
    apiKey = process.env.OPENROUTER_API_KEY || '';
    model = process.env.OPENROUTER_MODEL || 'gpt-4o-mini';
  } else if (pid === 'gemini' || pid === 'google') {
    apiKey = process.env.GOOGLE_GENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    model = 'gemini-1.5-flash';
  } else if (pid === 'deepseek') {
    apiKey = process.env.DEEPSEEK_API_KEY || '';
    model = 'deepseek-chat';
  }

  const provRef = db.doc(`tutor_ai/ai_providers/items/${pid}`);
  const provDoc = {
    id: pid,
    provider: pid,
    apiKey, // If empty, Cloud Functions will try env; otherwise uses this value
    model,
    temperature: 0.7,
    max_tokens: 1200,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  try {
    await provRef.set(provDoc, { merge: true });
  } catch (e) {
    console.warn('Failed to write provider config (Firestore). Continuing:', e.message);
  }
  console.log('Tutor provider seeded:', pid, 'API key present:', !!apiKey);
}

async function createTestSession(uid, sessionId) {
  const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
  try {
    await sessionRef.set({
      subject: 'Physics',
      level: 'Senior Secondary',
      language: 'en-US',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    console.log('Created test session at users/', uid, '/tutor_sessions/', sessionId);
  } catch (e) {
    console.warn('Failed to create test session (Firestore). If an existing session is available, set SMOKE_UID and SMOKE_SESSION_ID env vars to use it. Error:', e.message);
  }
}

async function callGenerateTutorResponse(uid, sessionId, text) {
  const base = 'https://us-central1-akeko-b7b96.cloudfunctions.net';
  const url = `${base}/generateTutorResponse`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid, sessionId, subject: 'Physics', level: 'Senior Secondary', text }),
  });
  const raw = await res.text();
  let json;
  try { json = JSON.parse(raw); } catch (_) { json = { raw }; }
  console.log('generateTutorResponse status:', res.status, 'ok:', res.ok);
  console.log('response:', JSON.stringify(json, null, 2));
}

async function main() {
  const uid = process.env.SMOKE_UID || 'smoke_user';
  const sessionId = process.env.SMOKE_SESSION_ID || 'smoke_session';
  const provider = process.env.SMOKE_PROVIDER || 'openai';

  await ensureTutorProvider(provider);
  await createTestSession(uid, sessionId);
  await callGenerateTutorResponse(uid, sessionId, 'Explain Newton\'s second law');
  try {
    const logsSnap = await db.collection('ai_logs').orderBy('timestamp', 'desc').limit(5).get();
    console.log('Recent ai_logs:');
    logsSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.function === 'generateTutorResponse') {
        console.log({ step: data.step, provider: data.provider, model: data.model, has_key: data.has_key, error: data.error });
      }
    });
  } catch (e) {
    console.warn('Failed to fetch ai_logs:', e.message);
  }
  console.log('Smoke tutor test complete');
}

main().catch((e) => {
  console.error('Smoke tutor failed:', e);
  process.exit(1);
});