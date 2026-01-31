/**
 * Backup and delete legacy /prompts_tutor collection
 *
 * - Saves JSON backup to ./backups/prompts_tutor_backup.json
 * - Deletes all documents in /prompts_tutor (batched)
 */
const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

function ensureInitialized() {
  try {
    if (!admin.apps.length) {
      const saPath = path.join(process.cwd(), 'serviceAccount.json');
      if (fs.existsSync(saPath)) {
        const serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8'));
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
          projectId: serviceAccount.project_id,
        });
      } else {
        admin.initializeApp();
      }
    }
  } catch (_) {}
}

async function backupCollection(colPath, backupFile) {
  const db = admin.firestore();
  const snap = await db.collection(colPath).get();
  const arr = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  fs.mkdirSync(path.dirname(backupFile), { recursive: true });
  fs.writeFileSync(backupFile, JSON.stringify(arr, null, 2), 'utf8');
  return arr.length;
}

async function deleteCollection(colPath, batchSize = 50) {
  const db = admin.firestore();
  let deleted = 0;
  while (true) {
    const snap = await db.collection(colPath).limit(batchSize).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deleted += snap.size;
    if (snap.size < batchSize) break;
  }
  return deleted;
}

async function main() {
  ensureInitialized();
  const backupsDir = path.join(process.cwd(), 'backups');
  const backupFile = path.join(backupsDir, 'prompts_tutor_backup.json');
  const count = await backupCollection('prompts_tutor', backupFile);
  const deleted = await deleteCollection('prompts_tutor');
  console.log(`Backed up ${count} doc(s) to ${backupFile}`);
  console.log(`Deleted ${deleted} doc(s) from /prompts_tutor`);
}

main().catch((e) => {
  console.error('Cleanup failed:', e);
  process.exit(1);
});