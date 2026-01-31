// Smoke test for AI Tutor document processing + area list init
// - Calls processDocumentForStudy with a public TXT/PDF/DOCX URL
// - Calls generateTutorResponse with stage "init" to request area suggestions
// - Prints simple metrics and exits non-zero on failure
//
// Usage:
//   node scripts/smoke_tutor_document.js
//   FUNCTIONS_BASE_URL=https://us-central1-<project>.cloudfunctions.net \
//   SMOKE_DOC_URL=https://example.com/note.txt \
//   SMOKE_UID=smoke_user_http SMOKE_SESSION_ID=smoke_session_http node scripts/smoke_tutor_document.js

const fetch = require('node-fetch');

const BASE = process.env.FUNCTIONS_BASE_URL || 'https://us-central1-akeko-b7b96.cloudfunctions.net';
const DOC_URL = process.env.SMOKE_DOC_URL || 'https://www.w3.org/TR/PNG/iso_8859-1.txt';
const UID = process.env.SMOKE_UID || 'smoke_user_http';
const SESSION_ID = process.env.SMOKE_SESSION_ID || 'smoke_session_http';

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
  const endpoints = {
    processDocumentForStudy: `${BASE}/processDocumentForStudy`,
    generateTutorResponse: `${BASE}/generateTutorResponse`,
  };

  console.log(`[Smoke] POST ${endpoints.processDocumentForStudy}`);
  const proc = await postJson(endpoints.processDocumentForStudy, {
    uid: UID,
    sessionId: SESSION_ID,
    file_url: DOC_URL,
    file_type: 'txt',
  });
  console.log('[Smoke] processDocumentForStudy:', proc.status, proc.ok, JSON.stringify(proc.json).slice(0, 300) + '...');
  if (!proc.ok) {
    console.error('[Smoke] FAIL: processDocumentForStudy returned non-200');
    process.exit(1);
  }
  const cleaned = (proc.json.text || '').toString();
  const chunks = Number(proc.json.chunks || 0);
  if (!cleaned || cleaned.length < 50) {
    console.error('[Smoke] FAIL: cleaned text too short or empty');
    process.exit(2);
  }

  console.log(`[Smoke] POST ${endpoints.generateTutorResponse}`);
  const gen = await postJson(endpoints.generateTutorResponse, {
    uid: UID,
    sessionId: SESSION_ID,
    subject: 'Data Analytics',
    level: 'Undergraduate',
    topic: 'Data Analytics Training',
    stage: 'init',
  });
  console.log('[Smoke] generateTutorResponse:', gen.status, gen.ok, JSON.stringify(gen.json).slice(0, 300) + '...');
  if (!gen.ok) {
    console.error('[Smoke] FAIL: generateTutorResponse returned non-200');
    process.exit(3);
  }
  const reply = (gen.json.reply || '').toString();
  if (!reply || reply.length < 30) {
    console.error('[Smoke] FAIL: area list reply appears empty/too short');
    process.exit(4);
  }

  console.log('[Smoke] PASS');
  console.log(` - cleaned length: ${cleaned.length}`);
  console.log(` - chunk count: ${chunks}`);
  console.log(` - reply length: ${reply.length}`);
  process.exit(0);
}

run().catch((e) => {
  console.error('[Smoke] ERROR:', e.message);
  process.exit(10);
});