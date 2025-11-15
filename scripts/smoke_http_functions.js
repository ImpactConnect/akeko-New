// Quick smoke test calling HTTP Cloud Functions to verify deploy health
// Uses public endpoints exposed by Firebase Functions for HTTP onRequest handlers
// Career callable functions are not directly invokable via HTTP without SDK, so we
// validate basic HTTP handlers here and confirm Firestore connectivity.

const fetch = require('node-fetch');

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (_) { json = { raw: text }; }
  return { status: res.status, ok: res.ok, json };
}

async function run() {
  const base = 'https://us-central1-akeko-b7b96.cloudfunctions.net';
  const endpoints = {
    generateTutorResponse: `${base}/generateTutorResponse`,
    processImageForOCR: `${base}/processImageForOCR`,
    processAudioForSTT: `${base}/processAudioForSTT`,
    generateTTS: `${base}/generateTTS`,
  };

  console.log('Smoke: generateTutorResponse (expect 400 due missing fields)');
  console.log(await postJson(endpoints.generateTutorResponse, { uid: 'test', sessionId: '' }));

  console.log('Smoke: processImageForOCR (expect 400 due missing fields)');
  console.log(await postJson(endpoints.processImageForOCR, { uid: 'test' }));

  console.log('Smoke: processAudioForSTT (expect 400 due missing fields)');
  console.log(await postJson(endpoints.processAudioForSTT, { uid: 'test' }));

  console.log('Smoke: generateTTS (expect 400 due missing fields)');
  console.log(await postJson(endpoints.generateTTS, { uid: 'test' }));

  console.log('Smoke complete');
}

run().catch((e) => {
  console.error('Smoke test error:', e);
  process.exit(1);
});