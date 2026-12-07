/**
 * seedAppConfig.js
 * Seeds `app_config/credit_costs` and `app_config/tutor_subjects` in Firestore.
 * Can be run locally via: node functions/seedAppConfig.js
 * Or invoked as a Firebase HTTP Cloud Function.
 */

const admin = require('firebase-admin');
if (!admin.apps.length) {
  try { admin.initializeApp(); } catch (_) { }
}

const db = admin.firestore();

const creditCosts = {
  tutor_chat: 1,
  voice_tutor_session: 5,
  note_summarize: 2,
  exam_hint: 1,
  exam_evaluate: 1,
  exam_teach: 1,
  exam_analyze_results: 2,
  theory_evaluate: 3,
  career_assessment: 5,
  resume_generate: 5,
  study_insight: 1,
  updated_at: admin.firestore.FieldValue.serverTimestamp(),
};

const tutorSubjects = {
  subjects: [
    'English Language',
    'Mathematics',
    'Further Mathematics',
    'Biology',
    'Chemistry',
    'Physics',
    'Agricultural Science',
    'Economics',
    'Government',
    'Literature in English',
    'Civic Education',
    'Commerce',
    'Financial Accounting',
    'Geography',
    'Computer Studies',
    'History',
    'CRS',
    'IRS',
  ],
  updated_at: admin.firestore.FieldValue.serverTimestamp(),
};

const vectorSettings = {
  mode: process.env.INITIAL_VECTOR_MODE || 'shadow', // 'legacy' | 'shadow' | 'firestore_native'
  default_limit: 5,
  fallback_on_error: true,
  updated_at: admin.firestore.FieldValue.serverTimestamp(),
};

async function seedAppConfig() {
  console.log('--- Seeding Firestore app_config Documents ---');
  await db.collection('app_config').doc('credit_costs').set(creditCosts, { merge: true });
  console.log('✓ app_config/credit_costs seeded');

  await db.collection('app_config').doc('tutor_subjects').set(tutorSubjects, { merge: true });
  console.log('✓ app_config/tutor_subjects seeded');

  await db.collection('app_config').doc('vector_settings').set(vectorSettings, { merge: true });
  console.log(`✓ app_config/vector_settings seeded (mode: ${vectorSettings.mode})`);
  console.log('--- App Config Seeding Complete ---');
}

// Export as HTTP function if required via Firebase Functions
exports.seedAppConfig = async (req, res) => {
  try {
    await seedAppConfig();
    return res.status(200).json({ success: true, message: 'app_config seeded successfully.' });
  } catch (err) {
    console.error('Error seeding app_config:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// If run from command line directly: node functions/seedAppConfig.js
if (require.main === module) {
  seedAppConfig()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
