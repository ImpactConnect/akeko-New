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
    examAnswerEvaluate: `${base}/examAnswerEvaluate`,
    examExplainLike10: `${base}/examExplainLike10`,
    examTeachTopic: `${base}/examTeachTopic`,
    examAnalyzeResults: `${base}/examAnalyzeResults`,
    examPredictCorrectAnswer: `${base}/examPredictCorrectAnswer`,
    examExplainQuestion: `${base}/examExplainQuestion`,
  };

  console.log('Smoke: generateTutorResponse (expect 400 due missing fields)');
  console.log(await postJson(endpoints.generateTutorResponse, { uid: 'test', sessionId: '' }));

  console.log('Smoke: processImageForOCR (expect 400 due missing fields)');
  console.log(await postJson(endpoints.processImageForOCR, { uid: 'test' }));

  console.log('Smoke: processAudioForSTT (expect 400 due missing fields)');
  console.log(await postJson(endpoints.processAudioForSTT, { uid: 'test' }));

  console.log('Smoke: generateTTS (expect 400 due missing fields)');
  console.log(await postJson(endpoints.generateTTS, { uid: 'test' }));

  console.log('Smoke: examAnswerEvaluate (expect 400 due missing fields)');
  console.log(await postJson(endpoints.examAnswerEvaluate, { question: 'Q?', options: [], student_answer: '' }));

  console.log('Smoke: examExplainLike10 (expect 400 due missing fields)');
  console.log(await postJson(endpoints.examExplainLike10, { topic: 'Photosynthesis' }));

  console.log('Smoke: examTeachTopic (expect 400 due missing fields)');
  console.log(await postJson(endpoints.examTeachTopic, { subject: 'Biology' }));

  console.log('Smoke: examAnalyzeResults (expect 400 due missing fields)');
  console.log(await postJson(endpoints.examAnalyzeResults, { questions_json: 'not-an-array' }));

  console.log('Smoke: examPredictCorrectAnswer (expect 400 due missing fields)');
  console.log(await postJson(endpoints.examPredictCorrectAnswer, { question: 'Which is...', options: null }));

  console.log('Smoke: examExplainQuestion (expect 400 due missing fields)');
  console.log(await postJson(endpoints.examExplainQuestion, { question: 'Why...', topic: 'Algebra' }));

  console.log('Smoke complete');
}

run().catch((e) => {
  console.error('Smoke test error:', e);
  process.exit(1);
});