/**
 * Backup and delete legacy /ai_providers collection (if present).
 *
 * - Saves JSON backup to ./backups/ai_providers_backup.json
 * - Deletes all documents in /ai_providers
 *
 * Run: node scripts/cleanup_ai_providers.js
 */
const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

function ensureInitialized() {
  if (!admin.apps.length) {
    try {
      const sa = require(path.join(process.cwd(), 'serviceAccount.json'));
      admin.initializeApp({ credential: admin.credential.cert(sa) });
    } catch (_) {
      admin.initializeApp();
    }
  }
}

async function backupCollection(db, colPath, backupFile) {
  const snap = await db.collection(colPath).get();
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  fs.mkdirSync(path.join(process.cwd(), 'backups'), { recursive: true });
  fs.writeFileSync(backupFile, JSON.stringify(items, null, 2));
  console.log(`Backed up ${items.length} docs from ${colPath} -> ${backupFile}`);
  return items.length;
}

async function deleteCollection(db, colPath) {
  const snap = await db.collection(colPath).get();
  const batch = db.batch();
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
  console.log(`Deleted ${snap.size} docs from ${colPath}`);
}

async function run() {
  ensureInitialized();
  const db = admin.firestore();
  const target = 'ai_providers';
  const backupFile = path.join(process.cwd(), 'backups', `${target}_backup.json`);
  const count = await backupCollection(db, target, backupFile);
  if (count > 0) {
    await deleteCollection(db, target);
  } else {
    console.log(`Collection ${target} is empty or does not exist; nothing to delete.`);
  }
  console.log('Cleanup of ai_providers completed.');
}

run().catch((e) => {
  console.error('Cleanup failed:', e);
  process.exit(1);
});