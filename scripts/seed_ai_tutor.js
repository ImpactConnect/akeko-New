// Seed AI Tutor prompts and settings into Firestore (admin bypasses rules)
// Usage:
// 1) Place a Google service account JSON for your Firebase project and set:
//    Windows: setx GOOGLE_APPLICATION_CREDENTIALS "C:\\path\\to\\serviceAccount.json"
//    Or put the file at ./serviceAccount.json
// 2) Run: node scripts/seed_ai_tutor.js

const admin = require('firebase-admin');

function initAdmin() {
  try {
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.cert(require(process.env.GOOGLE_APPLICATION_CREDENTIALS)),
      });
      console.log('Initialized with GOOGLE_APPLICATION_CREDENTIALS');
      return;
    }
  } catch (e) {
    console.warn('Failed to init with GOOGLE_APPLICATION_CREDENTIALS:', e.message);
  }
  try {
    const sa = require('../serviceAccount.json');
    admin.initializeApp({
      credential: admin.credential.cert(sa),
    });
    console.log('Initialized with local serviceAccount.json');
    return;
  } catch (e) {
    console.warn('No local serviceAccount.json found, trying applicationDefault...');
  }
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  });
  console.log('Initialized with applicationDefault credentials');
}

initAdmin();

const db = admin.firestore();

function defaultPromptDoc() {
  return {
    system_prompt:
      "You are Akeko+, a helpful AI tutor for academic learning. Always answer strictly within the chosen subject ({{subject}}) and education level ({{level}}). Use simple language and break answers into sections: 1) Definition, 2) Step-by-Step Explanation, 3) Real-life Example relevant to the student's context, 4) Quick Check (one short question), 5) Summary. If the question is ambiguous, ask for clarification first. Avoid non-academic topics and keep tone encouraging.",
    instruction_prompt:
      "Explain: '{{user_question}}' for a {{level}} student studying {{subject}}. Follow the sectioned structure and keep it concise but clear.",
    clarification_prompt:
      "Please clarify your topic or question within {{subject}} for a {{level}} student so I can help accurately.",
    temperature: 0.7,
    max_tokens: 1000,
    model_provider: 'openai',
    model_name: 'gpt-4o-mini',
    enabled: true,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

function defaultSettingsDoc() {
  return {
    default_model: 'gpt-4o-mini',
    temperature: 0.7,
    max_tokens: 1000,
    voice_enabled: true,
    ocr_enabled: true,
    translation_enabled: true,
    api_provider: 'openai',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

async function seedTutorPromptsAndSettings() {
  console.log('Seeding Firestore: ai_tutor_prompts/default and tutor_settings/config');

  await db.collection('ai_tutor_prompts').doc('default').set(defaultPromptDoc(), { merge: true });
  await db.collection('tutor_settings').doc('config').set(defaultSettingsDoc(), { merge: true });

  console.log('Seeding complete. Collections created/updated:');
  console.log(' - ai_tutor_prompts/default');
  console.log(' - tutor_settings/config');
}

seedTutorPromptsAndSettings()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Seeding failed:', e);
    process.exit(1);
  });