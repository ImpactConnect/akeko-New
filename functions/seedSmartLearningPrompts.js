const functions = require('firebase-functions');
const admin = require('firebase-admin');

/**
 * Seed Smart Learning AI Prompts
 * Deploys default prompts to Firestore for generating study insights.
 * Setup: deploy, then curl/visit the URL.
 */
exports.seedSmartLearningPrompts = functions.https.onRequest(async (req, res) => {
    try {
        const db = admin.firestore();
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
        ];

        for (const p of prompts) {
            await db.doc(`smart_learning/ai_prompts/items/${p.id}`).set({
                id: p.id,
                template: p.template,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        }

        return res.status(200).json({
            ok: true,
            count: prompts.length,
            message: 'Smart Learning prompts seeded successfully.'
        });

    } catch (err) {
        console.error('[seedSmartLearningPrompts] Error', err);
        return res.status(500).json({ error: String(err && err.message || err) });
    }
});
