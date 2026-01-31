/**
 * Seeds translation prompt document (if you choose to drive translations via LLM in future).
 * For now translations use Google Cloud Translate API, but we keep a prompt for consistency.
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
    admin.initializeApp();
  }
}

async function main() {
  initAdmin();
  const db = admin.firestore();
  const docRef = db.collection('ai_tutor_prompts').doc('translation');
  await docRef.set(
    {
      system_prompt:
        'You are a helpful translator for Akeko+. When asked, you translate academic content concisely and preserve terminology. Avoid adding explanations unless requested.',
      instruction_prompt:
        'Translate the given text to the target language. Keep bullets and numbering. Use everyday words when possible and avoid slang.',
      clarification_prompt:
        'If the text contains math or formulas, keep them unchanged and translate surrounding text only.',
      updated_at: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
  console.log('Translation prompts seeded.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});