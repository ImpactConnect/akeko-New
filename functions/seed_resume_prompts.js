const admin = require('firebase-admin');
admin.initializeApp();

async function seed() {
  const db = admin.firestore();
  const prompts = [
    {
      id: 'generate_resume_v1',
      template: `You are a resume generator.
Return JSON with keys: summary, experience (array), education (array), skills (array).
Use the following inputs.
Title: {{title}}
TargetRoles: {{targetRoles}}
Summary: {{summary}}
Education: {{education}}
Experience: {{experience}}
Skills: {{skills}}
Respond ONLY with minified JSON.`,
    },
    {
      id: 'ats_score_v1',
      template: `Score this resume for ATS matching (0-100). Return {"score": number}.
TargetRoles: {{targetRoles}}
Summary: {{summary}}
Education: {{education}}
Experience: {{experience}}
Skills: {{skills}}`,
    },
  ];

  for (const p of prompts) {
    await db.doc(`resume_ai/ai_prompts/items/${p.id}`).set({
      id: p.id,
      template: p.template,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    console.log('Seeded prompt', p.id);
  }
  console.log('Done.');
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});