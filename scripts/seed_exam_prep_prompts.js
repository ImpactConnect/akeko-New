const admin = require('firebase-admin');
const serviceAccount = require('../serviceAccount.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

async function seedExamPrep() {
  console.log('Seeding Firestore: exam_prep prompts and provider config');

  // Minimal provider config — replace apiKey with env reference or real key
  await db
    .doc('exam_prep/ai_providers/items/openai')
    .set(
      {
        provider: 'openai',
        apiKey: 'ENV',
        apiBase: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        temperature: 0.5,
        maxTokens: 2000,
        updatedAt: new Date(),
      },
      { merge: true }
    );

  await db.doc('exam_prep/config').set({ active_provider: 'openai' }, { merge: true });

  // Focus Areas prompt — returns max 5 concise bullets
  await db
    .doc('exam_prep/system_prompts/items/focus_areas')
    .set(
      {
        id: 'focus_areas',
        template:
          'You are Akeko+, an exam prep assistant. Subject: {{course}}. Topic(s): {{topics}}. Generate up to 5 concise, student-friendly focus areas that best prepare for these topics. Avoid duplication and keep each item short (6–12 words). Return ONLY valid JSON: {"focus_areas": ["string", ...]} — no explanations.',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      { merge: true }
    );

  // Focus Questions prompt — uses focus areas to generate questions
  await db
    .doc('exam_prep/system_prompts/items/focus_questions')
    .set(
      {
        id: 'focus_questions',
        template:
          'You are Akeko+, an exam prep assistant. Subject: {{course}}. Topic(s): {{topics}}. First, derive concise focus areas internally. Then generate {{question_count}} practice questions of type {{question_type}} strictly aligned with the topics. Return ONLY valid JSON: {"focus_areas": ["string"], "questions": [{"question": "string", "options": ["string"] | null, "correct_option": "string" | null}]}. For MCQ, include 3–5 options and a correct_option. For Theory, set options=null and correct_option=null. No text outside JSON.',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      { merge: true }
    );

  console.log('Seeding complete.');
}

seedExamPrep()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });