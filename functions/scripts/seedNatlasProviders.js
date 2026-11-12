/**
 * seedNatlasProviders.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Phase 1 Seeding Script for N-ATLAS (Nigerian National AI Model) Integration.
 * 
 * Idempotently creates or updates Firestore configuration documents:
 * 1. `tutor_ai/voice_settings` (Adds stt_engine, llm_engine, tts_engine, and natlas config)
 * 2. `tutor_ai/ai_providers/items/natlas` (Chat Tutor LLM Provider)
 * 3. `exam_prep/ai_providers/items/natlas` (Exam Prep Explainer Provider)
 * 
 * Safe Execution:
 * - Uses `{ merge: true }` semantics.
 * - Inspects existing documents first to preserve any pre-configured production API keys.
 * 
 * Usage:
 *   node functions/scripts/seedNatlasProviders.js
 * ─────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

// 1. Initialize Firebase Admin SDK safely
function initFirebaseAdmin() {
  if (admin.apps.length > 0) {
    return admin.app();
  }

  const possibleKeyPaths = [
    path.resolve(__dirname, '../../serviceAccount.json'),
    path.resolve(__dirname, '../serviceAccount.json'),
    path.resolve(process.cwd(), 'serviceAccount.json'),
    path.resolve(__dirname, '../../serviceAccountKey.json'),
    path.resolve(__dirname, '../serviceAccountKey.json'),
    path.resolve(process.cwd(), 'serviceAccountKey.json'),
  ];

  for (const keyPath of possibleKeyPaths) {
    if (fs.existsSync(keyPath)) {
      try {
        const sa = require(keyPath);
        console.log(`[seedNatlas] Using service account key at: ${keyPath}`);
        return admin.initializeApp({
          credential: admin.credential.cert(sa)
        });
      } catch (e) {
        console.warn(`[seedNatlas] Failed to parse service account at ${keyPath}:`, e.message);
      }
    }
  }

  console.log('[seedNatlas] No service account key file found; attempting default Google Cloud credentials...');
  return admin.initializeApp();
}

initFirebaseAdmin();
const db = admin.firestore();

async function seedNatlasProviders() {
  console.log('====================================================');
  console.log('🚀 Starting Phase 1: N-ATLAS Firestore Seeding');
  console.log('====================================================\n');

  try {
    // -------------------------------------------------------------------------
    // 1. Seed tutor_ai/voice_settings
    // -------------------------------------------------------------------------
    console.log('📦 (1/3) Checking tutor_ai/voice_settings...');
    const voiceSettingsRef = db.doc('tutor_ai/voice_settings');
    const voiceSettingsSnap = await voiceSettingsRef.get();
    const existingVoiceData = voiceSettingsSnap.exists ? voiceSettingsSnap.data() : {};

    // Preserve existing natlas api_key if already configured
    const existingNatlasKey = existingVoiceData?.natlas?.api_key || '';
    const natlasApiKey = (existingNatlasKey && existingNatlasKey !== 'ENV_VAR_REFERENCE')
      ? existingNatlasKey
      : 'ENV_VAR_REFERENCE';

    const voiceSettingsPatch = {
      // Retain or initialize granular engine selectors (defaulting safely to whisper & openai)
      stt_engine: existingVoiceData.stt_engine || 'whisper', // 'whisper' | 'natlas'
      llm_engine: existingVoiceData.llm_engine || 'openai',  // 'openai' | 'natlas'
      tts_engine: existingVoiceData.tts_engine || '9jalingo', // '9jalingo' | 'yarngpt' | 'openai'
      natlas: {
        base_url: existingVoiceData?.natlas?.base_url || 'https://api.natlas.ai/v1',
        asr_endpoint: existingVoiceData?.natlas?.asr_endpoint || 'https://api.natlas.ai/v1/audio/transcriptions',
        model: existingVoiceData?.natlas?.model || 'n-atlas-8b-instruct',
        api_key: natlasApiKey,
        enabled: existingVoiceData?.natlas?.enabled ?? false,
        description: 'N-ATLAS Nigerian Speech & Language Intelligence Engine'
      },
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    };

    await voiceSettingsRef.set(voiceSettingsPatch, { merge: true });
    console.log('✅ Successfully seeded tutor_ai/voice_settings with N-ATLAS fields.\n');

    // -------------------------------------------------------------------------
    // 2. Seed tutor_ai/ai_providers/items/natlas
    // -------------------------------------------------------------------------
    console.log('📦 (2/3) Checking tutor_ai/ai_providers/items/natlas...');
    const tutorNatlasRef = db.doc('tutor_ai/ai_providers/items/natlas');
    const tutorNatlasSnap = await tutorNatlasRef.get();
    const existingTutorNatlas = tutorNatlasSnap.exists ? tutorNatlasSnap.data() : {};

    const existingTutorKey = existingTutorNatlas.api_key || existingTutorNatlas.apiKey || '';
    const tutorApiKey = (existingTutorKey && existingTutorKey !== 'ENV_VAR_REFERENCE')
      ? existingTutorKey
      : 'ENV_VAR_REFERENCE';

    const tutorNatlasDoc = {
      provider: 'natlas',
      id: 'natlas',
      name: 'N-ATLAS (Nigeria Multilingual Model)',
      base_url: existingTutorNatlas.base_url || 'https://api.natlas.ai/v1',
      model: existingTutorNatlas.model || 'n-atlas-8b-instruct',
      temperature: existingTutorNatlas.temperature ?? 0.65,
      max_tokens: existingTutorNatlas.max_tokens ?? 1500,
      api_key: tutorApiKey,
      apiKey: tutorApiKey,
      extra_headers: existingTutorNatlas.extra_headers || {
        'X-Application': 'Akeko AI Tutor'
      },
      description: 'National multilingual foundation model for Nigerian languages, Pidgin, and culturally grounded tutoring.',
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await tutorNatlasRef.set(tutorNatlasDoc, { merge: true });
    console.log('✅ Successfully seeded tutor_ai/ai_providers/items/natlas.\n');

    // -------------------------------------------------------------------------
    // 3. Seed exam_prep/ai_providers/items/natlas
    // -------------------------------------------------------------------------
    console.log('📦 (3/3) Checking exam_prep/ai_providers/items/natlas...');
    const examNatlasRef = db.doc('exam_prep/ai_providers/items/natlas');
    const examNatlasSnap = await examNatlasRef.get();
    const existingExamNatlas = examNatlasSnap.exists ? examNatlasSnap.data() : {};

    const existingExamKey = existingExamNatlas.api_key || existingExamNatlas.apiKey || '';
    const examApiKey = (existingExamKey && existingExamKey !== 'ENV_VAR_REFERENCE')
      ? existingExamKey
      : 'ENV_VAR_REFERENCE';

    const examNatlasDoc = {
      provider: 'natlas',
      name: 'natlas',
      display_name: 'N-ATLAS (Nigerian Exam Explainer)',
      is_active: existingExamNatlas.is_active ?? false,
      base_url: existingExamNatlas.base_url || existingExamNatlas.apiBase || 'https://api.natlas.ai/v1',
      apiBase: existingExamNatlas.apiBase || existingExamNatlas.base_url || 'https://api.natlas.ai/v1',
      model: existingExamNatlas.model || 'n-atlas-8b-instruct',
      temperature: existingExamNatlas.temperature ?? 0.4,
      max_tokens: existingExamNatlas.max_tokens ?? 3000,
      maxTokens: existingExamNatlas.maxTokens ?? 3000,
      api_key: examApiKey,
      apiKey: examApiKey,
      description: 'Homegrown Nigerian model for culturally grounded WAEC/JAMB exam explanations and hints.',
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await examNatlasRef.set(examNatlasDoc, { merge: true });
    console.log('✅ Successfully seeded exam_prep/ai_providers/items/natlas.\n');

    console.log('====================================================');
    console.log('🎉 Phase 1 Seeding Complete! All Firestore documents ready.');
    console.log('====================================================');
    return { success: true };
  } catch (error) {
    console.error('❌ Error during N-ATLAS seeding:', error);
    throw error;
  }
}

// Allow CLI execution or module export
if (require.main === module) {
  seedNatlasProviders()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
} else {
  module.exports = { seedNatlasProviders };
}
