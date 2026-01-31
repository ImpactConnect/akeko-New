const admin = require('firebase-admin');
const serviceAccount = require('../serviceAccount.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

async function seedExamPrepPrompts() {
  console.log('Seeding exam_prep/system_prompts items…');

  const hintTemplate = (
    "You are Akeko+, a helpful exam tutor.\n" +
    "Provide 2–3 concise hints for the question below without revealing the correct option.\n" +
    "Focus on definitions, relationships, and elimination logic. Keep each hint one sentence.\n\n" +
    "Subject: {{subject}}\nTopic: {{topic}}\nQuestion: {{question}}\n\n" +
    "Return as a short markdown bullet list."
  );

  await db.doc('exam_prep/system_prompts/items/question_hint').set({
    id: 'question_hint',
    title: 'Exam Question Hints',
    content: hintTemplate,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }, { merge: true });

  console.log('Seeded: exam_prep/system_prompts/items/question_hint');
}

seedExamPrepPrompts()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });