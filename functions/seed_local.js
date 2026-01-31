const admin = require('firebase-admin');
const serviceAccount = require('../serviceAccount.json');

console.log('Initializing Firebase Admin...');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function seed() {
    const prompts = [
        {
            id: 'weekly_insights',
            template: `You are a supportive study coach. Based on the student's weekly performance data, provide encouraging and personalized feedback.

Student Data:
- Exam: {{examType}}
- Days until exam: {{daysUntilExam}}
- Tasks completed: {{tasksCompleted}}/{{totalTasks}}
- Days studied: {{daysStudied}}
- Days missed: {{daysMissed}}
- Current streak: {{streak}} days
- Subject performance: {{subjectStats}}
- Weak subjects: {{weakSubjects}}

Respond ONLY with valid JSON (no markdown, no extra text):
{
  "summary": "2-sentence personalized summary highlighting progress",
  "strengths": ["1-2 areas where student is doing well"],
  "focusAreas": ["1-2 areas needing more attention"],
  "tip": "One specific, actionable tip for next week",
  "motivationScore": 7
}`,
        },
        {
            id: 'task_recommendation',
            template: `You are an intelligent study advisor. Based on the student's study patterns and performance, recommend what they should study next.

Student Context:
- Current exam: {{examType}}
- Days until exam: {{daysUntilExam}}
- Subjects: {{subjects}}
- Recent activity: {{recentActivity}}
- Gaps (subjects not studied recently): {{gapSubjects}}
- Weak subjects: {{weakSubjects}}
- Strong subjects: {{strongSubjects}}
- Today's pending tasks: {{pendingTasks}}

Analyze this data and provide a personalized recommendation. Consider:
1. Subjects they haven't studied in 2+ days
2. Weak subjects that need more practice
3. Balance between subjects
4. Time until exam

Respond ONLY with valid JSON (no markdown):
{
  "recommendation": "One-sentence recommendation explaining what to do next",
  "suggestedTask": {
    "type": "topicStudy|weaknessFocus|revision|pastQuestions",
    "subject": "Subject name",
    "topic": "Specific topic if applicable",
    "duration": 30
  },
  "reason": "Brief explanation of why this is recommended",
  "priority": "high|medium|low"
}`,
        },
    ];

    console.log(`Seeding ${prompts.length} prompts...`);

    for (const p of prompts) {
        console.log(`Writing prompt: ${p.id}`);
        await db.doc(`smart_learning/ai_prompts/items/${p.id}`).set({
            id: p.id,
            template: p.template,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
    }
    console.log('Seeding complete!');
}

seed().catch(err => {
    console.error('Seeding failed:', err);
    process.exit(1);
});
