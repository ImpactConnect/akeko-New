// Smoke test for Tutor TTS configuration and YarnGPT integration
// - Seeds tutor TTS settings to use yarngpt
// - Calls generateTutorResponse with tts_language
// - Prints voice_url if synthesis succeeded

const admin = require('firebase-admin');
const fetch = require('node-fetch');

function initAdmin() {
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

async function seedTutorTtsSettings() {
  const ref = db.doc('tutor_ai/settings/items/tts');
  const doc = {
    provider: 'yarngpt',
    voices: {
      english: { voice: 'en-US', model: 'standard' },
      yoruba: { voice: 'yo-NG', model: 'standard' },
      igbo: { voice: 'ig-NG', model: 'standard' },
      hausa: { voice: 'ha-NG', model: 'standard' },
    },
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  await ref.set(doc, { merge: true });
  console.log('Seeded tutor_ai/settings/tts -> yarngpt');
}

async function callGenerateTutorResponse({ uid, sessionId, ttsLanguage }) {
  const base = process.env.FUNCTIONS_BASE_URL || 'https://us-central1-akeko-b7b96.cloudfunctions.net';
  const url = `${base}/generateTutorResponse`;
  const payload = {
    uid,
    sessionId,
    subject: 'Physics',
    level: 'Senior Secondary',
    topic: 'Forces and Motion',
    stage: 'qa',
    input_type: 'qa',
    text: "Explain Newton's second law with an example.",
    tts_language: ttsLanguage, // 'yoruba' | 'igbo' | 'hausa' | 'english'
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const raw = await res.text();
  let json;
  try { json = JSON.parse(raw); } catch (_) { json = { raw }; }
  console.log('generateTutorResponse status:', res.status, 'ok:', res.ok);
  console.log('response:', JSON.stringify(json, null, 2));
  const voiceUrl = json.voice_url || (json.data && json.data.voice_url) || '';
  if (voiceUrl) {
    console.log('voice_url:', voiceUrl);
  } else {
    console.warn('No voice_url returned. Check YarnGPT key or provider settings.');
  }
}

async function main() {
  const uid = process.env.SMOKE_UID || 'smoke_user_tts';
  const sessionId = process.env.SMOKE_SESSION_ID || 'smoke_session_tts';
  const ttsLanguage = process.env.SMOKE_TTS_LANG || 'yoruba';
  await seedTutorTtsSettings();
  // Ensure a basic session doc exists
  await db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId).set({
    subject: 'Physics',
    level: 'Senior Secondary',
    topic: 'Forces and Motion',
    last_updated: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  await callGenerateTutorResponse({ uid, sessionId, ttsLanguage });
  console.log('Smoke TTS config complete');
}

main().catch((e) => {
  console.error('Smoke TTS config failed:', e);
  process.exit(1);
});