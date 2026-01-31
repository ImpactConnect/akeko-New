// Quick smoke for tutor area list init stage
const fetch = require('node-fetch');

const BASE = process.env.FUNCTIONS_BASE_URL || 'https://us-central1-akeko-b7b96.cloudfunctions.net';
const UID = process.env.SMOKE_UID || 'smoke_user_http';
const SESSION_ID = process.env.SMOKE_SESSION_ID || 'smoke_session_http';

async function main() {
  const url = `${BASE}/generateTutorResponse`;
  const payload = {
    uid: UID,
    sessionId: SESSION_ID,
    subject: 'Data Analytics',
    level: 'Undergraduate',
    topic: 'Data Analytics Training',
    stage: 'init',
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.text();
  console.log('status:', res.status, 'ok:', res.ok);
  console.log('body:', body);
}

main().catch((e) => {
  console.error('Error:', e.message);
  process.exit(1);
});