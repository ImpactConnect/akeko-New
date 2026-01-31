/**
 * Seeds tutor settings for TTS and translation language options.
 * Usage: node scripts/seed_tutor_languages.js
 */
const admin = require('firebase-admin');
const path = require('path');

function initAdmin() {
  if (admin.apps.length) return;
  try {
    const serviceAccount = require(path.join(
      __dirname,
      '..',
      'functions',
      'serviceAccount.json'
    ));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  } catch (e) {
    // Fallback to ADC
    admin.initializeApp();
  }
}

async function main() {
  initAdmin();
  const db = admin.firestore();
  const docRef = db.collection('tutor_settings').doc('config');
  const payload = {
    supported_tts_languages: ['en-US', 'yo-NG', 'ha-NG', 'ig-NG'],
    default_voice_language: 'en-US',
    supported_translate_languages: ['yo', 'ha', 'ig'],
    default_translate_language: 'yo',
    updated_at: admin.firestore.FieldValue.serverTimestamp(),
  };
  await docRef.set(payload, { merge: true });
  console.log('Tutor language settings seeded.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});