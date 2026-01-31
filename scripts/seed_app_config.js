/**
 * Seed app_config for AI Tutor: prompts and model config.
 * Run: node scripts/seed_app_config.js
 */
const admin = require('firebase-admin');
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

function promptDoc(id, content) {
  return {
    id,
    content,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

function modelDoc() {
  return {
    provider: 'openai',
    model: 'gpt-4o-mini',
    max_tokens: 2048,
    temperature: 0.7,
    language: 'en-US',
    voice: 'en-US-Wavenet-F',
    use_tts: true,
    api_keys: {
      openai: '',
      deepseek: '',
      openrouter: '',
      gemini: ''
    },
    // Google HTTP API keys used by OCR/STT/TTS helpers
    googleVisionApiKey: process.env.GOOGLE_VISION_API_KEY || '',
    googleSpeechApiKey: process.env.GOOGLE_SPEECH_API_KEY || '',
    googleTTSApiKey: process.env.GOOGLE_TTS_API_KEY || '',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

function tutorSettingsDoc() {
  return {
    defaultProvider: 'openai',
    fallbackProviderOrder: ['openai', 'deepseek', 'openrouter'],
    ocr: { enabled: true },
    stt: { enabled: true },
    tts: { enabled: true },
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

async function run() {
  const db = initAdmin();
  const batch = db.batch();

  // Prompts
  const promptsCol = db.collection('app_config').doc('ai_prompts').collection('items');
  batch.set(promptsCol.doc('ocr_extract'), promptDoc(
    'ocr_extract',
    [
      'Convert the extracted text from the image into a clean and readable question or topic.',
      'Remove noise, page numbers, distortion artifacts, or unrelated text.',
      'Return only the cleaned result.'
    ].join('\n')
  ));

  batch.set(promptsCol.doc('audio_transcript_cleaner'), promptDoc(
    'audio_transcript_cleaner',
    [
      'Take the raw speech transcription and clean it up into a readable question.',
      'Correct grammar, punctuation, and incomplete fragments.',
      'Return only the improved question.'
    ].join('\n')
  ));

  batch.set(promptsCol.doc('tutor_response'), promptDoc(
    'tutor_response',
    [
      'Based on the student’s cleaned question, provide:',
      '1. A clear, structured explanation.',
      '2. Step-by-step working if it is a calculation.',
      '3. Simple examples.',
      '4. Important keywords.',
      '5. A short summary paragraph.',
      'Keep it within the subject: {{subject}} and academic level: {{level}}.'
    ].join('\n')
  ));

  // Model config
  const modelDocRef = db.collection('app_config').doc('ai_models').collection('items').doc('tutor');
  batch.set(modelDocRef, modelDoc(), { merge: true });

  // Tutor settings default
  const tutorSettingsRef = db.collection('tutor_settings').doc('default');
  batch.set(tutorSettingsRef, tutorSettingsDoc(), { merge: true });

  await batch.commit();
  console.log('Seeded app_config prompts, model, and tutor_settings/default');
}

run().catch((e) => {
  console.error('Seeding app_config failed:', e);
  process.exit(1);
});