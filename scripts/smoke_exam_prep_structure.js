// Smoke test to verify exam_prep structure and recent sessions linkage
// Run: node scripts/smoke_exam_prep_structure.js

const admin = require('firebase-admin');
const path = require('path');

function initAdmin() {
  try {
    const sa = require(path.join(process.cwd(), 'serviceAccount.json'));
    admin.initializeApp({ credential: admin.credential.cert(sa) });
  } catch (_) {
    admin.initializeApp();
  }
  return admin.firestore();
}

async function run() {
  const db = initAdmin();

  const configDoc = await db.collection('exam_prep').doc('config').get();
  if (!configDoc.exists) throw new Error('Missing exam_prep/config');

  const promptsSnap = await db
    .collection('exam_prep')
    .doc('system_prompts')
    .collection('items')
    .get();
  if (promptsSnap.empty || promptsSnap.size < 7) throw new Error('Missing system prompts');

  const sessionsSnap = await db
    .collection('exam_prep')
    .doc('sessions')
    .collection('items')
    .where('user_id', '==', 'uid123')
    .limit(3)
    .get();

  console.log('Config:', configDoc.data());
  console.log('System prompts count:', promptsSnap.size);
  console.log('Sample sessions found:', sessionsSnap.size);
  sessionsSnap.forEach((d) => console.log('Session:', d.id, d.data()));

  console.log('Smoke test passed.');
}

run().then(() => process.exit(0)).catch((e) => {
  console.error('Smoke test failed:', e);
  process.exit(1);
});