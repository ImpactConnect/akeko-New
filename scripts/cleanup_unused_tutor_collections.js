/**
 * Cleanup unused AI Tutor collections in Firestore.
 * Currently removes legacy `ai_tutor_prompts` after making a local backup.
 *
 * Run: node scripts/cleanup_unused_tutor_collections.js
 */
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

function initAdmin() {
  try {
    const serviceAccount = require(path.join(process.cwd(), 'serviceAccount.json'));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
    return admin.firestore();
  } catch (e) {
    console.error('Failed to initialize Firebase Admin. Ensure serviceAccount.json exists.', e);
    process.exit(1);
  }
}

async function backupCollection(db, colPath, outFile) {
  const snap = await db.collection(colPath).get();
  const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const dir = path.dirname(outFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify({ collection: colPath, docs }, null, 2));
  console.log(`Backed up ${docs.length} docs from ${colPath} to ${outFile}`);
  return docs.length;
}

async function deleteCollection(db, colPath) {
  const snap = await db.collection(colPath).get();
  if (snap.empty) {
    console.log(`No documents to delete in ${colPath}`);
    return 0;
  }
  let count = 0;
  const batchSize = 250;
  const chunks = [];
  let current = [];
  snap.forEach((doc) => {
    current.push(doc);
    if (current.length >= batchSize) {
      chunks.push(current);
      current = [];
    }
  });
  if (current.length) chunks.push(current);

  for (const docs of chunks) {
    const batch = db.batch();
    docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    count += docs.length;
  }
  console.log(`Deleted ${count} docs from ${colPath}`);
  return count;
}

async function run() {
  const db = initAdmin();

  // Determine unused tutor-related collections from codebase analysis.
  // We currently use: app_config/ai_prompts, app_config/ai_models, tutor_settings, users, ai_providers (fallback only).
  // Unused legacy collection detected: ai_tutor_prompts
  const target = 'ai_tutor_prompts';
  const backupFile = path.join(process.cwd(), 'backups', `${target}_backup.json`);

  // Backup then delete
  const backedUp = await backupCollection(db, target, backupFile);
  if (backedUp > 0) {
    await deleteCollection(db, target);
  } else {
    console.log(`Collection ${target} is empty; nothing to delete.`);
  }

  console.log('Cleanup completed.');
}

run().catch((e) => {
  console.error('Cleanup failed:', e);
  process.exit(1);
});