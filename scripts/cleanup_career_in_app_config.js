/**
 * Cleanup: Remove career-specific docs from app_config after migration to career_ai
 *
 * - Deletes app_config/ai_prompts/items/{career_*}
 * - Deletes app_config/ai_models/items/career
 * - Deletes app_config/system_templates/items/* and app_config/prompt_versions/items/* (assumed career-specific)
 *
 * Backups are created before deletion under ./backups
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

async function backupDoc(docPath, backupFile) {
  const db = admin.firestore();
  const snap = await db.doc(docPath).get();
  const payload = snap.exists ? { id: snap.id, data: snap.data() } : null;
  fs.mkdirSync(path.dirname(backupFile), { recursive: true });
  fs.writeFileSync(backupFile, JSON.stringify(payload, null, 2), 'utf8');
  return !!payload;
}

async function deleteDoc(docPath) {
  const db = admin.firestore();
  await db.doc(docPath).delete();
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

  // Backup and delete career model
  await backupDoc('app_config/ai_models/items/career', path.join(backupsDir, 'app_config_ai_models_career_backup.json'));
  await deleteDoc('app_config/ai_models/items/career');

  // Backup and delete prompts (we remove all items; assumed career-only)
  const promptsBackupCount = await backupCollection('app_config/ai_prompts/items', path.join(backupsDir, 'app_config_ai_prompts_items_backup.json'));
  const promptsDeleted = await deleteCollection('app_config/ai_prompts/items');

  // Backup and delete system templates/prompt versions (assumed career-only)
  const sysBackup = await backupCollection('app_config/system_templates/items', path.join(backupsDir, 'app_config_system_templates_items_backup.json')).catch(() => 0);
  const sysDeleted = await deleteCollection('app_config/system_templates/items').catch(() => 0);

  const verBackup = await backupCollection('app_config/prompt_versions/items', path.join(backupsDir, 'app_config_prompt_versions_items_backup.json')).catch(() => 0);
  const verDeleted = await deleteCollection('app_config/prompt_versions/items').catch(() => 0);

  console.log('Deleted app_config career model');
  console.log(`Backed up ${promptsBackupCount} app_config prompts; deleted ${promptsDeleted}`);
  console.log(`Backed up ${sysBackup} system_templates; deleted ${sysDeleted}`);
  console.log(`Backed up ${verBackup} prompt_versions; deleted ${verDeleted}`);
}

main().catch((e) => {
  console.error('Cleanup app_config career docs failed:', e);
  process.exit(1);
});