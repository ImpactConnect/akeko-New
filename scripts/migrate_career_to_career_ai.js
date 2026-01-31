/**
 * Migration: Move Career Advisor data into a dedicated career_ai collection
 *
 * Target structure under /career_ai:
 * - ai_prompts/items/{career_shortlist|career_detail|chat_followup}
 * - ai_models/items/career
 * - system_templates/items/* (career-specific)
 * - prompt_versions/items/* (career-specific)
 *
 * Sources (in order of preference):
 * 1) app_config (if present from prior migration)
 * 2) legacy collections (prompts, ai_settings/openai, system_templates, prompt_versions)
 *
 * Creates backups in ./backups before migrating.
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

async function backupDoc(docPath, backupFile) {
  const db = admin.firestore();
  const snap = await db.doc(docPath).get();
  const payload = snap.exists ? { id: snap.id, data: snap.data() } : null;
  fs.mkdirSync(path.dirname(backupFile), { recursive: true });
  fs.writeFileSync(backupFile, JSON.stringify(payload, null, 2), 'utf8');
  return !!payload;
}

async function backupCollection(colPath, backupFile) {
  const db = admin.firestore();
  const snap = await db.collection(colPath).get();
  const arr = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  fs.mkdirSync(path.dirname(backupFile), { recursive: true });
  fs.writeFileSync(backupFile, JSON.stringify(arr, null, 2), 'utf8');
  return arr.length;
}

async function migratePromptsToCareerAI() {
  const db = admin.firestore();
  const destBase = 'career_ai/ai_prompts/items';

  // Prefer app_config prompts
  const appSnap = await db.collection('app_config').doc('ai_prompts').collection('items').get().catch(() => ({ empty: true, docs: [] }));
  let migrated = 0;
  if (!appSnap.empty) {
    for (const doc of appSnap.docs) {
      const d = doc.data();
      const payload = {
        id: doc.id,
        template: d.template || d.content || '',
        content: d.content || d.template || '',
        version: d.version || 1,
        enabled: d.enabled !== undefined ? d.enabled : true,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
      migrated++;
    }
    return migrated;
  }

  // Fallback to legacy /prompts
  const legacySnap = await db.collection('prompts').get();
  for (const doc of legacySnap.docs) {
    const d = doc.data();
    const payload = {
      id: doc.id,
      template: d.template || d.content || '',
      content: d.content || d.template || '',
      version: d.version || 1,
      enabled: d.enabled !== undefined ? d.enabled : true,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
    migrated++;
  }
  return migrated;
}

async function migrateCareerModelToCareerAI() {
  const db = admin.firestore();
  const destDocPath = 'career_ai/ai_models/items/career';

  // Prefer app_config career model
  const appDoc = await db.collection('app_config').doc('ai_models').collection('items').doc('career').get().catch(() => ({ exists: false }));
  if (appDoc.exists) {
    const d = appDoc.data() || {};
    const payload = {
      provider: d.provider || 'openai',
      model: d.model || 'gpt-4o-mini',
      temperature: d.temperature ?? 0.7,
      maxTokens: d.maxTokens ?? 1200,
      apiKey: d.apiKey || '',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.doc(destDocPath).set(payload, { merge: true });
    return { migrated: true, source: 'app_config' };
  }

  // Fallback to legacy ai_settings/openai
  const srcDoc = await db.collection('ai_settings').doc('openai').get();
  if (!srcDoc.exists) return { migrated: false, reason: 'no source found' };
  const cfg = srcDoc.data() || {};
  const payload = {
    provider: 'openai',
    model: cfg.model || 'gpt-4o-mini',
    temperature: cfg.temperature ?? 0.7,
    maxTokens: cfg.maxTokens ?? 1200,
    apiKey: cfg.apiKey || '',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  await db.doc(destDocPath).set(payload, { merge: true });
  return { migrated: true, source: 'ai_settings' };
}

async function migrateSystemTemplatesToCareerAI() {
  const db = admin.firestore();
  const destBase = 'career_ai/system_templates/items';

  // Prefer app_config/system_templates/items
  const appSnap = await db.collection('app_config').doc('system_templates').collection('items').get().catch(() => ({ empty: true, docs: [] }));
  let count = 0;
  if (!appSnap.empty) {
    for (const doc of appSnap.docs) {
      const d = doc.data();
      const payload = {
        id: doc.id,
        content: d.content || d.template || '',
        version: d.version || 1,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
      count++;
    }
    return count;
  }
  // Fallback legacy
  const legacySnap = await db.collection('system_templates').get();
  for (const doc of legacySnap.docs) {
    const d = doc.data();
    const payload = {
      id: doc.id,
      content: d.content || d.template || '',
      version: d.version || 1,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
    count++;
  }
  return count;
}

async function migratePromptVersionsToCareerAI() {
  const db = admin.firestore();
  const destBase = 'career_ai/prompt_versions/items';

  const appSnap = await db.collection('app_config').doc('prompt_versions').collection('items').get().catch(() => ({ empty: true, docs: [] }));
  let count = 0;
  if (!appSnap.empty) {
    for (const doc of appSnap.docs) {
      const d = doc.data();
      const payload = {
        id: doc.id,
        version: d.version || 1,
        notes: d.notes || '',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      await db.doc(`${destBase}/${doc.id}`).set(payload, { merge: true });
      count++;
    }
    return count;
  }
  const legacySnap = await db.collection('prompt_versions').get();
  for (const doc of legacySnap.docs) {
    const d = doc.data();
    const payload = {
      id: doc.id,
      version: d.version || 1,
      notes: d.notes || '',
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
  const backupsDir = path.join(process.cwd(), 'backups');

  // Backups
  await backupCollection('app_config/ai_prompts/items', path.join(backupsDir, 'app_config_ai_prompts_items_backup.json')).catch(() => 0);
  await backupDoc('app_config/ai_models/items/career', path.join(backupsDir, 'app_config_ai_models_career_backup.json')).catch(() => false);
  await backupCollection('app_config/system_templates/items', path.join(backupsDir, 'app_config_system_templates_items_backup.json')).catch(() => 0);
  await backupCollection('app_config/prompt_versions/items', path.join(backupsDir, 'app_config_prompt_versions_items_backup.json')).catch(() => 0);

  const promptsCount = await migratePromptsToCareerAI();
  const modelResult = await migrateCareerModelToCareerAI();
  const sysCount = await migrateSystemTemplatesToCareerAI();
  const verCount = await migratePromptVersionsToCareerAI();

  console.log('Migrated career_ai prompts:', promptsCount);
  console.log('Migrated career_ai model:', modelResult);
  console.log('Migrated career_ai system_templates:', sysCount);
  console.log('Migrated career_ai prompt_versions:', verCount);

  // Verify
  const destPromptCheck = await db.collection('career_ai').doc('ai_prompts').collection('items').get();
  const destModelCheck = await db.collection('career_ai').doc('ai_models').collection('items').doc('career').get();
  console.log('career_ai prompt docs:', destPromptCheck.size);
  console.log('career_ai model exists:', !!destModelCheck.exists);
}

main().catch((e) => {
  console.error('Career AI migration failed:', e);
  process.exit(1);
});