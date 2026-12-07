/**
 * evaluateTheoryExam.js
 * Cloud Function to evaluate all theory answers in a session.
 * Uses the same AI provider configuration as Exam Prep (from Firestore).
 * Reads prompt from exam_prep/system_prompts/items/theory_grading.
 * Returns per-question scores and overall percentage.
 */
const functions = require('firebase-functions');
const admin = require('firebase-admin');
const {
    loadExamProviderConfig,
    getExamPrompt,
    getExamSettings,
    fillTemplateLoose,
    callLLMGeneric,
} = require('./utils/aiHandler');

try { admin.initializeApp(); } catch (_) { }
const db = admin.firestore();

// Convert provider config to callLLMGeneric format
function toProviderCfg(modelCfg) {
    const provider = (modelCfg.provider || 'openai').toLowerCase();
    return {
        providerId: provider,
        apiBase: modelCfg.apiBase || (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'),
        apiKey: modelCfg.apiKey,
        model: modelCfg.model,
        temperature: modelCfg.temperature ?? 0.3,
        maxTokens: modelCfg.maxTokens ?? 8192,
    };
}

// Parse JSON from LLM response
function tryParseJsonFromText(text) {
    if (!text) return null;
    let clean = text.trim();

    // Remove markdown code blocks if present
    if (clean.includes('```json')) {
        clean = clean.replace(/```json/g, '').replace(/```/g, '');
    } else if (clean.includes('```')) {
        clean = clean.replace(/```/g, '');
    }

    // Try to find the JSON object
    const start = clean.indexOf('{');
    const end = clean.lastIndexOf('}');

    if (start >= 0 && end > start) {
        clean = clean.slice(start, end + 1);
        try {
            return JSON.parse(clean);
        } catch (e) {
            console.warn('[TheoryEval] strict JSON parse failed:', e.message);
            // Simple repair for common trailing commas
            try {
                return JSON.parse(clean.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']'));
            } catch (e2) {
                console.error('[TheoryEval] repair JSON parse failed:', e2.message);
                console.error('[TheoryEval] FAILED TEXT:', clean); // Log the text that failed
            }
        }
    } else {
        console.error('[TheoryEval] No JSON object found in response.');
        console.error('[TheoryEval] FAILED TEXT:', clean);
    }
    return null;
}

// Default fallback prompt - IMPROVED for accurate grading
const FALLBACK_PROMPT = `You are an expert {{examType}} {{subject}} examiner. Your task is to grade each student answer accurately.

CRITICAL GRADING RULES:
1. Each sub-question is worth 1 point. An unanswered sub-question scores 0.
2. For answered sub-questions, evaluate if the answer is CORRECT or INCORRECT based on the subject knowledge.
3. A supplied answer does NOT automatically mean correct - you must verify the content.
4. Calculate total_score = number of sub-questions answered CORRECTLY.
5. Calculate max_total = TOTAL number of sub-questions across all questions.
6. percentage = (total_score / max_total) * 100, rounded to nearest integer.

For each sub-question, provide:
- "is_correct": true if the answer demonstrates understanding and is factually correct, false otherwise
- "reason": Brief explanation why it's correct or incorrect
- "hint": Brief suggestion on how to approach this type of question
- "model_answer": The ideal, complete academic model answer for full marks

For weaknesses, extract the TOPIC NAME (not the full question), e.g.:
- Instead of "State three differences between electrochemical cell and electrolytic cell" 
- Use: "Electrochemical cells vs Electrolytic cells"
- Instead of "What is ionization energy?"
- Use: "Ionization energy"

Return JSON:
{
  "questions": [
    {
      "question_index": 0,
      "sub_evaluations": [
        {
          "label": "1a",
          "student_answer": "...",
          "is_correct": true,
          "reason": "Correctly identified...",
          "hint": "Remember to always...",
          "model_answer": "Comprehensive model answer..."
        }
      ],
      "score": 3,
      "max_score": 5,
      "feedback": "Overall feedback for this question"
    }
  ],
  "total_score": 2,
  "max_total": 22,
  "percentage": 9,
  "overall_feedback": "Summary of performance...",
  "weaknesses": ["Topic Name 1", "Topic Name 2", "Topic Name 3"]
}

{{answers}}`;

// Build formatted answers string with sub-question mapping
function formatAnswers(answers) {
    let totalSubQuestions = 0;
    let answeredSubQuestions = 0;

    const formatted = answers.map((a, i) => {
        let context = `\n=== QUESTION ${i + 1} ===\n`;
        context += `Main Question: ${a.question || ''}\n`;

        if (a.passage) context += `Passage: ${a.passage}\n`;

        if (a.sub_questions && Array.isArray(a.sub_questions)) {
            context += '\nSub-Questions and Student Answers:\n';
            a.sub_questions.forEach(sq => {
                const label = sq.label || sq.id || '';
                const text = sq.text || '';

                // Find student answer - check both id and label as keys
                let studentAnswer = '';
                if (a.sub_answers && typeof a.sub_answers === 'object') {
                    const id = sq.id?.toString() || '';
                    if (id && a.sub_answers[id]) {
                        studentAnswer = a.sub_answers[id];
                    } else if (label && a.sub_answers[label]) {
                        studentAnswer = a.sub_answers[label];
                    }
                }

                totalSubQuestions++;
                if (studentAnswer && studentAnswer.trim()) {
                    answeredSubQuestions++;
                }

                context += `  [${label}] Question: ${text}\n`;
                context += `  [${label}] Student Answer: ${studentAnswer || '(NOT ANSWERED)'}\n\n`;
            });
        } else {
            totalSubQuestions++;
            if (a.student_answer && a.student_answer.trim()) {
                answeredSubQuestions++;
            }
        }

        if (a.student_answer) {
            context += `Main Answer: ${a.student_answer}\n`;
        }

        return context;
    }).join('\n');

    // Add summary stats at start
    const header = `GRADING SUMMARY:
- Total Sub-Questions: ${totalSubQuestions}
- Sub-Questions Answered: ${answeredSubQuestions}
- Sub-Questions Unanswered: ${totalSubQuestions - answeredSubQuestions}

IMPORTANT: The percentage score should be based on CORRECTLY ANSWERED questions out of ${totalSubQuestions} total.
If only ${answeredSubQuestions} were answered and some of those are incorrect, the score will be even lower.

STUDENT ANSWERS TO EVALUATE:
${formatted}`;

    return header;
}

// Core evaluation logic (shared by onCall and onRequest)
async function evaluateTheoryAnswers({ sessionId, uid, answers, subject, examType }) {
    // Load AI provider config from Firestore (same as other exam functions)
    const modelCfg = await loadExamProviderConfig();
    const providerCfg = toProviderCfg(modelCfg);

    console.log(`[TheoryEval] Using provider: ${providerCfg.providerId}, model: ${providerCfg.model}`);

    // Get prompt template from Firestore
    let promptTemplate = '';
    try {
        const promptDoc = await getExamPrompt('theory_grading');
        promptTemplate = promptDoc.content || '';
    } catch (e) {
        console.warn('[TheoryEval] Failed to fetch prompt from Firestore, using fallback:', e.message);
    }

    if (!promptTemplate) {
        promptTemplate = FALLBACK_PROMPT;
    }

    // Build formatted answers
    const formattedAnswers = formatAnswers(answers);

    // Fill template
    const finalPrompt = fillTemplateLoose(promptTemplate, {
        subject: subject || 'General',
        examType: examType || 'Exam',
        answers: formattedAnswers,
    });

    // Build messages
    const messages = [
        {
            role: 'system',
            content: `You are Akeko+, an expert exam grading assistant for ${examType} ${subject}. 
Grade each answer accurately based on subject knowledge. 
An answered question is NOT automatically correct - verify the content.
Always respond with valid JSON only. Do not include markdown code blocks.`
        },
        { role: 'user', content: finalPrompt },
    ];

    // Call LLM
    let reply = '';
    try {
        reply = await callLLMGeneric(providerCfg, messages);
        console.log(`[TheoryEval] LLM response length: ${reply.length}`);
    } catch (e) {
        console.error('[TheoryEval] LLM call failed:', e);
        throw new Error('Failed to evaluate answers: ' + e.message);
    }

    // Parse JSON from response
    const result = tryParseJsonFromText(reply);
    if (!result || typeof result !== 'object') {
        console.error('[TheoryEval] Failed to parse JSON. Raw reply was:', reply);
        throw new Error('Invalid response from AI');
    }

    // Save result to canonical Firestore collection: exam_prep/sessions/items/{sessionId}
    if (sessionId) {
        try {
            await db.doc(`exam_prep/sessions/items/${sessionId}`).set({
                theory_evaluation: result,
                theory_evaluated_at: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        } catch (e) {
            console.warn('[TheoryEval] Failed to save to exam_prep/sessions/items:', e.message);
        }
    }

    return result;
}

// Callable function (requires auth)
exports.evaluateTheoryExam = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'User must be logged in.');
    }

    const { sessionId, uid, answers, subject, examType } = data;

    if (!sessionId || !uid || !answers || !Array.isArray(answers)) {
        throw new functions.https.HttpsError('invalid-argument', 'Missing required fields: sessionId, uid, answers');
    }

    try {
        return await evaluateTheoryAnswers({ sessionId, uid, answers, subject, examType });
    } catch (e) {
        console.error('[TheoryEval] Error:', e);
        throw new functions.https.HttpsError('internal', e.message || 'Evaluation failed');
    }
});

// HTTP function (requires Firebase Auth ID token)
exports.evaluateTheoryExamHttp = functions.https.onRequest(async (req, res) => {
    // CORS headers
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        return res.status(204).send('');
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // Verify Firebase ID token
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!idToken) {
        return res.status(401).json({ error: 'Unauthorized: missing authorization bearer token' });
    }

    let decodedUid = null;
    try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        decodedUid = decoded.uid;
    } catch (authErr) {
        return res.status(401).json({ error: 'Unauthorized: invalid or expired token' });
    }

    const { sessionId, uid, answers, subject, examType } = req.body;

    if (uid && decodedUid !== uid) {
        return res.status(403).json({ error: 'Forbidden: uid mismatch' });
    }

    if (!sessionId || !uid || !answers || !Array.isArray(answers)) {
        return res.status(400).json({ error: 'Missing required fields: sessionId, uid, answers' });
    }

    try {
        const result = await evaluateTheoryAnswers({ sessionId, uid, answers, subject, examType });
        return res.status(200).json(result);
    } catch (e) {
        console.error('[TheoryEval] HTTP error:', e);
        return res.status(500).json({ error: e.message || 'Evaluation failed' });
    }
});
