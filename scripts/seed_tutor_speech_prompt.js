// Seed the tutor speech translate prompt directly to Firestore
const admin = require('firebase-admin');

function initAdmin() {
  const useADC = process.env.USE_ADC === '1';
  if (useADC) {
    admin.initializeApp({ credential: admin.credential.applicationDefault() });
    console.log('Initialized with Application Default Credentials (USE_ADC=1)');
    return;
  }
  try {
    if (!admin.apps.length && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.cert(require(process.env.GOOGLE_APPLICATION_CREDENTIALS)),
      });
      console.log('Initialized with GOOGLE_APPLICATIONS_CREDENTIALS');
      return;
    }
  } catch (e) {
    console.warn('Failed to init with GOOGLE_APPLICATION_CREDENTIALS:', e.message);
  }
  try {
    if (!admin.apps.length) {
      const sa = require('../serviceAccount.json');
      admin.initializeApp({ credential: admin.credential.cert(sa) });
      console.log('Initialized with local serviceAccount.json');
      return;
    }
  } catch (e) {
    console.warn('No local serviceAccount.json found, trying applicationDefault...');
  }
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.applicationDefault() });
    console.log('Initialized with applicationDefault credentials');
  }
}

initAdmin();

const db = admin.firestore();

async function seedPrompt() {
  const ref = db.doc('tutor_ai/ai_prompts/items/tutor_speech_translate_v1');
  const promptDoc = {
    id: 'tutor_speech_translate_v1',
    description: 'Translate tutor replies to target language for TTS with natural tone',
    template: [
      { role: 'system', content: 'You translate the assistant’s reply into the target language (Yorùbá, Igbo, or Hausa). Keep technical accuracy, friendly tone, and avoid code-switching unless helpful.' },
      { role: 'user', content: 'TARGET_LANGUAGE: {{target_language}}\nASSISTANT_REPLY: {{assistant_text}}' },
    ],
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  await ref.set(promptDoc, { merge: true });
  console.log('Seeded tutor_speech_translate_v1');
}

seedPrompt().catch((e) => {
  console.error('Seed prompt failed:', e);
  process.exit(1);
});