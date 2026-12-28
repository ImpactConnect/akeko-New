/**
 * seedAppPrompts.js
 * HTTP Cloud Function to seed the `app_prompts` collection in Firestore.
 * Using v1 (functions.https.onRequest) for predictable URL.
 * Run once via: curl https://us-central1-akeko-b7b96.cloudfunctions.net/seedAppPrompts
 */
const functions = require('firebase-functions');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase-admin/app');

try { initializeApp(); } catch (_) { }
const db = getFirestore();

const prompts = {
    theory_grading: {
        description: 'Prompt for evaluating theory exam answers with partial scoring.',
        template: `You are an expert examiner for {{subject}} ({{examType}}).
Evaluate each of the following student answers. For each question:
1. Identify what the student got correct (list specific points).
2. Identify what the student got wrong or missed (with brief explanations).
3. Assign a score out of the maximum marks for that question.
4. Provide constructive feedback.

Return a JSON object:
{
  "questions": [
    {
      "question_index": 0,
      "question_text": "...",
      "score": 3,
      "max_score": 5,
      "correct_points": ["Point A", "Point B"],
      "incorrect_points": ["Point C was wrong because..."],
      "feedback": "Good attempt, but you missed..."
    }
  ],
  "total_score": 75,
  "max_total": 100,
  "percentage": 75,
  "overall_feedback": "...",
  "weaknesses": ["Topic A", "Topic B"]
}

Student Answers:
{{answers}}`,
    },
    session_analysis: {
        description: 'Prompt for analyzing exam session strengths and weaknesses.',
        template: `Analyze the student's exam performance and identify:
1. Strengths (topics where the student performed well)
2. Weaknesses (topics where the student needs improvement)
3. Recommendations for future study

Subject: {{subject}}
Results: {{results}}

Return JSON:
{
  "strengths": ["Topic A", "Topic B"],
  "weaknesses": ["Topic C", "Topic D"],
  "recommendations": ["Focus on...", "Practice more..."]
}`,
    },
    hint_generation: {
        description: 'Prompt for generating hints for a question.',
        template: `You are a helpful tutor. Provide hints for solving the following question without giving away the answer.

Subject: {{subject}}
Question: {{question}}
Options: {{options}}
{{#if passage}}Passage: {{passage}}{{/if}}

Provide 2-3 progressive hints that guide the student toward the solution.`,
    },
    topic_detection: {
        description: 'Prompt for detecting the topic of a question.',
        template: `Identify the specific topic or concept being tested in the following question.

Subject: {{subject}}
Question: {{question}}

Return the topic name only (e.g., "Electrochemistry", "Photosynthesis").`,
    },
};

exports.seedAppPrompts = functions.https.onRequest(async (req, res) => {
    try {
        const batch = db.batch();
        for (const [id, data] of Object.entries(prompts)) {
            const payload = {
                id,
                ...data,
                content: data.template,
                updated_at: FieldValue.serverTimestamp(),
            };
            batch.set(db.doc(`exam_prep/system_prompts/items/${id}`), payload, { merge: true });
            batch.set(db.doc(`app_prompts/${id}`), payload, { merge: true });
        }
        await batch.commit();
        res.status(200).send({ success: true, seeded: Object.keys(prompts) });
    } catch (e) {
        console.error('Error seeding prompts:', e);
        res.status(500).send({ error: e.message });
    }
});
