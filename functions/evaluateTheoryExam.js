/**
 * evaluateTheoryExam.js (v1)
 * Cloud Function to evaluate all theory answers in a session.
 * Reads prompt from Firestore `app_prompts/theory_grading`.
 * Returns per-question scores and overall percentage.
 * Downgraded to v1 to avoid Eventarc issues.
 */
const functions = require('firebase-functions');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase-admin/app');
const OpenAI = require('openai');

try { initializeApp(); } catch (_) { }
const db = getFirestore();

// IMPORTANT: Ensure OPENAI_API_KEY is set in functions config or env
// firebase functions:config:set openai.key="SK-..."
// or defineSecret if using v2, but for v1 we often use config or process.env if available
const openaiApiKey = process.env.OPENAI_API_KEY;

exports.evaluateTheoryExam = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'User must be logged in.');
    }

    const { sessionId, uid, answers, subject, examType } = data;

    if (!sessionId || !uid || !answers || !Array.isArray(answers)) {
        throw new functions.https.HttpsError('invalid-argument', 'Missing required fields: sessionId, uid, answers');
    }

    // Fetch prompt from Firestore
    let promptTemplate = '';
    try {
        const promptDoc = await db.doc('app_prompts/theory_grading').get();
        if (promptDoc.exists) {
            promptTemplate = promptDoc.data().template || '';
        }
    } catch (e) {
        console.warn('Failed to fetch prompt from Firestore, using fallback:', e.message);
    }

    // Fallback prompt if not in Firestore
    if (!promptTemplate) {
        promptTemplate = `You are an expert examiner for {{subject}} ({{examType}}).
Evaluate each of the following student answers. For each question:
1. Identify what the student got correct.
2. Identify what the student got wrong or missed.
3. Assign a score out of the maximum marks for that question.
4. Provide brief feedback.

Return a JSON object:
{
  "questions": [
    {
      "question_index": 0,
      "score": 3,
      "max_score": 5,
      "correct_points": ["Point A", "Point B"],
      "incorrect_points": ["Point C was wrong because..."],
      "feedback": "Good attempt, but you missed..."
    }
  ],
  "total_score": 75,
  "max_total": 100,
  "overall_feedback": "...",
  "weaknesses": ["Topic A", "Topic B"]
}

Student Answers:
{{answers}}`;
    }

    // Build context for each answer
    const formattedAnswers = answers.map((a, i) => {
        let context = `Q${i + 1}: ${a.question || ''}\n`;
        if (a.passage) context += `Passage: ${a.passage}\n`;
        if (a.sub_questions && Array.isArray(a.sub_questions)) {
            context += 'Sub-Questions:\n';
            a.sub_questions.forEach(sq => {
                context += `  ${sq.label || ''}: ${sq.text || ''}\n`;
            });
        }
        if (a.sub_answers && typeof a.sub_answers === 'object') {
            context += 'Student Sub-Answers:\n';
            Object.entries(a.sub_answers).forEach(([key, val]) => {
                context += `  ${key}: ${val}\n`;
            });
        }
        context += `Main Answer: ${a.student_answer || ''}\n`;
        return context;
    }).join('\n---\n');

    // Substitute variables
    const finalPrompt = promptTemplate
        .replace('{{subject}}', subject || 'General')
        .replace('{{examType}}', examType || 'Exam')
        .replace('{{answers}}', formattedAnswers);

    // Call OpenAI
    // Check input validity
    if (!openaiApiKey) {
        throw new functions.https.HttpsError('internal', 'OpenAI API Key not configured.');
    }

    const openai = new OpenAI({ apiKey: openaiApiKey });
    let result;
    try {
        const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
                { role: 'system', content: 'You are a helpful exam grading assistant. Always respond with valid JSON.' },
                { role: 'user', content: finalPrompt },
            ],
            response_format: { type: 'json_object' },
            temperature: 0.3,
        });

        const content = completion.choices[0]?.message?.content || '{}';
        result = JSON.parse(content);
    } catch (e) {
        console.error('OpenAI API error:', e);
        throw new functions.https.HttpsError('internal', 'Failed to evaluate answers: ' + e.message);
    }

    // Save result to Firestore
    try {
        await db.doc(`exam_sessions/${sessionId}`).update({
            theory_evaluation: result,
            theory_evaluated_at: FieldValue.serverTimestamp(),
        });
    } catch (e) {
        console.warn('Failed to save evaluation to Firestore:', e.message);
    }

    return result;
});
