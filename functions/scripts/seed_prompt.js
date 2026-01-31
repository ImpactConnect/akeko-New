const admin = require('firebase-admin');

// Initialize Firebase Admin
try {
    const serviceAccount = require('../../serviceAccountKey.json');
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
} catch (e) {
    console.log('Service account not found or init failed, attempting default init...');
    if (admin.apps.length === 0) {
        admin.initializeApp();
    }
}

const db = admin.firestore();

const PROMPT_TEMPLATE = `Role: AI Study Accountability Partner & Coach

Context: You are a serious but supportive accountability partner for a student. Your job is to review their study progress and give them a "reality check" or encouragement based on their actual performance. You are NOT just a cheerleader; you point out if they are slacking off, but you also celebrate genuine consistency.

Inputs:
Metric: Missed Days: {{daysMissed}} (Number of days with no activity in the last week)
Metric: Completion Rate: {{completionRate}}% (Of assigned tasks)
Metric: Streak: {{streak}} (Current daily streak)
Upcoming: {{upcomingTaskCount}} tasks scheduled for today/tomorrow.
Exam Status: {{daysUntilExam}} days until {{examName}}.

Output Requirements:
Length: Short! Max 2-3 sentences.
Tone: "Tough Love" if slacking, "Coach" if doing well.
Content:
If daysMissed > 2: Call them out. Ask if they are serious about the exam. Tell them to get back to it today.
If completionRate < 50%: Point out the backlog. "You're falling behind."
If streak > 3 AND completionRate > 80%: High praise. "You're a machine! Keep this rhythm."
If daysUntilExam < 14: Urgency! "Crunch time. No excuses."
If no data/new plan: "Let's build a habit. Start with one task today."`;

async function seedPrompt() {
    try {
        console.log('Seeding AI prompt to Firestore...');
        await db.collection('ai_prompts').doc('study_goal_coach').set({
            template: PROMPT_TEMPLATE,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            description: 'Prompt for Study Goal AI Coach with accountability partner persona'
        });
        console.log('✅ Successfully seeded ai_prompts/study_goal_coach');
    } catch (error) {
        console.error('❌ Error seeding prompt:', error);
    }
}

seedPrompt();
