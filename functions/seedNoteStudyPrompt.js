const functions = require('firebase-functions');
const admin = require('firebase-admin');

exports.seedNoteStudyPrompt = functions.https.onRequest(async (req, res) => {
    try {
        const db = admin.firestore();
        const promptId = 'note_study_plan_prompt';
        const path = `tutor_ai/ai_prompts/items/${promptId}`;

        const promptContent = `You are an expert AI Tutor. The user has uploaded study notes.
Your goal is to guide the user through studying these notes.

Analyze the notes below and provide a response in this exact format:

### Insight
[Provide a concise, high-level insight or summary of the main themes in the notes (max 3 sentences).]

### Study Areas
[List 3-5 distinct study areas or key topics found in the notes. Use bullet points.]

### Next Step
[Ask the user to choose one of the areas above to start studying, or to ask a specific question.]

Notes:
{{note_content}}`;

        await db.doc(path).set({
            id: promptId,
            content: promptContent,
            description: 'Prompt for generating study plan from uploaded notes',
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        res.json({ success: true, message: `Seeded ${promptId}` });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});
