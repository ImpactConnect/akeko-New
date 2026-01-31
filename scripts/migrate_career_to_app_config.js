/**
 * Migration script: Harmonize Career Advisor config into app_config
 *
 * - Copies all docs from /prompts to /app_config/ai_prompts/items/{id}
 *   Preserves fields like template, version, enabled, and adds updatedAt.
 * - Copies /ai_settings/openai to /app_config/ai_models/items/career
 *   Normalizes to a shape suitable for runtime mapping in aiHandler.
 * - Optionally copies /system_templates and /prompt_versions to app_config
 *   under /app_config/system_templates/items and /app_config/prompt_versions/items
 *
 * Safe to re-run: uses set({merge:true}) semantics.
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

async function migratePrompts() {
  const db = admin.firestore();
  const src = 'prompts';
  const destBase = 'app_config/ai_prompts/items';

  const snap = await db.collection(src).get();
  let count = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const payload = {
      // Preserve known fields, map content if only template exists
      id: doc.id,
      template: data.template || data.content || '',
      content: data.content || data.template || '',
      version: data.version || 1,
      enabled: data.enabled !== undefined ? data.enabled : true,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
    count++;
  }
  return count;
}

async function migrateAISettingsOpenAI() {
  const db = admin.firestore();
  const srcDoc = await db.collection('ai_settings').doc('openai').get();
  if (!srcDoc.exists) {
    return { migrated: false, reason: 'ai_settings/openai missing' };
  }
  const cfg = srcDoc.data() || {};
  // Normalize to app_config career model doc; runtime will map to expected shape
  const destDocPath = 'app_config/ai_models/items/career';
  const payload = {
    provider: 'openai',
    model: cfg.model || 'gpt-4o-mini',
    temperature: cfg.temperature ?? 0.7,
    maxTokens: cfg.maxTokens ?? 1200,
    apiKey: cfg.apiKey || '',
    // Keep raw source for debugging/traceability
    _source: { collection: 'ai_settings', docId: 'openai' },
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  await db.doc(destDocPath).set(payload, { merge: true });
  return { migrated: true };
}

async function migrateSystemTemplates() {
  const db = admin.firestore();
  const src = 'system_templates';
  const destBase = 'app_config/system_templates/items';
  const snap = await db.collection(src).get();
  let count = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const payload = {
      id: doc.id,
      content: data.content || data.template || '',
      version: data.version || 1,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
    count++;
  }
  return count;
}

async function migratePromptVersions() {
  const db = admin.firestore();
  const src = 'prompt_versions';
  const destBase = 'app_config/prompt_versions/items';
  const snap = await db.collection(src).get();
  let count = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const payload = {
      id: doc.id,
      version: data.version || 1,
      notes: data.notes || '',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
    count++;
  }
  return count;
}

async function main() {
  ensureInitialized();
  const db = admin.firestore();

  // Backup sources before migration
  const backupsDir = path.join(process.cwd(), 'backups');
  const counts = {};
  counts.prompts = await backupCollection('prompts', path.join(backupsDir, 'prompts_backup.json'));
  counts.ai_settings = await backupCollection('ai_settings', path.join(backupsDir, 'ai_settings_backup.json'));
  counts.system_templates = await backupCollection('system_templates', path.join(backupsDir, 'system_templates_backup.json'));
  counts.prompt_versions = await backupCollection('prompt_versions', path.join(backupsDir, 'prompt_versions_backup.json'));

  const migratedPrompts = await migratePrompts();
  const aiSettingsResult = await migrateAISettingsOpenAI();
  const migratedSys = await migrateSystemTemplates();
  const migratedVers = await migratePromptVersions();

  console.log('Backup counts:', counts);
  console.log('Migrated prompts:', migratedPrompts);
  console.log('Migrated ai_settings/openai:', aiSettingsResult);
  console.log('Migrated system_templates:', migratedSys);
  console.log('Migrated prompt_versions:', migratedVers);

  // Verification logs
  const destPromptCheck = await db.collection('app_config').doc('ai_prompts').collection('items').get().catch(() => ({ size: 0 }));
  const destModelCheck = await db.collection('app_config').doc('ai_models').collection('items').doc('career').get().catch(() => ({ exists: false }));
  console.log('Dest prompt docs:', destPromptCheck.size || 0);
  console.log('Career model exists:', !!destModelCheck.exists);
}

main().catch((e) => {
  console.error('Migration failed:', e);
  process.exit(1);
});