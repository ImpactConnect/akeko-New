/**
 * Seed career_ai/ai_settings to configure provider models for Career Advisor.
 *
 * Populates: career_ai/ai_settings/items/{provider}
 * Sources:
 *  - Copies from top-level ai_settings if present
 *  - Otherwise creates sensible defaults for 'openai'
 *
 * Run: node scripts/seed_career_ai_settings.js
 */
const admin = require('firebase-admin');
const path = require('path');

function initAdmin() {
  try {
    const serviceAccount = require(path.join(process.cwd(), 'serviceAccount.json'));
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    return admin.firestore();
  } catch (e) {
    // Fallback to application default
    admin.initializeApp();
    return admin.firestore();
  }
}

async function copyProvider(db, providerId) {
  const src = await db.collection('ai_settings').doc(providerId).get();
  let data;
  if (src.exists) {
    const d = src.data() || {};
    data = {
      provider: d.provider || providerId,
      apiKey: d.apiKey || d.api_key || '',
      model: d.model || 'gpt-4o-mini',
      temperature: d.temperature ?? 0.7,
      maxTokens: d.maxTokens ?? d.max_tokens ?? 2000,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
  } else {
    // Default for missing provider
    data = {
      provider: providerId,
      apiKey: '',
      model: providerId === 'deepseek' ? 'deepseek-chat' : 'gpt-4o-mini',
      temperature: 0.7,
      maxTokens: 2000,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
  }
  const dest = db.collection('career_ai').doc('ai_settings').collection('items').doc(providerId);
  await dest.set(data, { merge: true });
}

async function run() {
  const db = initAdmin();
  const providers = ['openai', 'deepseek', 'gemini', 'openrouter'];
  for (const p of providers) {
    await copyProvider(db, p);
  }
  console.log('Seeded career_ai/ai_settings/items for providers:', providers.join(', '));
}

run().catch((e) => {
  console.error('Seeding career_ai settings failed:', e);
  process.exit(1);
});