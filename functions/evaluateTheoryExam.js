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
const { loadDomainAiConfig } = require('./utils/unifiedAiRouter');
const { buildMultimodalUserMessage } = require('./utils/examContextBuilder');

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

// Default fallback prompt — Weighted Partial-Credit Rubric Grading
const FALLBACK_PROMPT = `You are an expert {{examType}} {{subject}} Chief Examiner. Your task is to grade each student theory answer with fair PARTIAL RUBRIC MARKS (not binary pass/fail).

CRITICAL GRADING RULES:
1. Respect each sub-question's "Max Marks" allocation (shown as [Max X marks]). An unanswered sub-question scores 0.
2. Award fair partial marks (integer from 0 to max_marks) based on academic concepts, derivations, formulas, units, and marking points demonstrated — including method / carry-forward credit when a later sub-part builds on an earlier part.
3. A supplied answer does NOT automatically earn full marks — verify every step carefully against diagrams, tables, passages, and handwritten working images if attached.
4. Set "is_correct": true if awarded >= 60% of max_marks, else false.
5. For each question, score = sum of awarded across its sub_evaluations; max_score = sum of max_marks across its sub_evaluations.
6. total_score = sum of all question scores; max_total = sum of all question max_scores; percentage = Math.round((total_score / max_total) * 100).

For each sub-question, provide:
- "label": Exact sub-question label (e.g. "1a")
- "student_answer": Student's response (or transcribed handwritten summary)
- "awarded": Integer marks earned (0..max_marks)
- "max_marks": Integer maximum marks for this part
- "is_correct": true if awarded >= 60% of max_marks, false otherwise
- "points_hit": Array of concise marking points earned
- "points_missed": Array of concise marking points missed
- "reason": Brief examiner explanation of the marks awarded
- "hint": Brief study tip on how to score full marks on this question type
- "model_answer": Complete, authoritative academic model answer for full marks

For weaknesses, extract canonical TOPIC NAMES (not full questions), e.g. "Electrochemical cells vs Electrolytic cells", "Ionization energy".

Return valid JSON only:
{
  "questions": [
    {
      "question_index": 0,
      "sub_evaluations": [
        {
          "label": "1a",
          "student_answer": "...",
          "awarded": 4,
          "max_marks": 5,
          "is_correct": true,
          "points_hit": ["Correctly stated formula", "Accurate substitution"],
          "points_missed": ["Missing SI unit"],
          "reason": "Clear derivation with minor unit omission.",
          "hint": "Always include SI units on final numerical answers.",
          "model_answer": "Comprehensive model answer..."
        }
      ],
      "score": 4,
      "max_score": 5,
      "feedback": "Overall feedback for this question"
    }
  ],
  "total_score": 4,
  "max_total": 5,
  "percentage": 80,
  "overall_feedback": "Summary of performance...",
  "weaknesses": ["Topic Name 1", "Topic Name 2"]
}

{{answers}}`;

// Build formatted answers string with sub-question max_marks + collect multimodal diagram/handwriting URLs
function formatAnswers(answers) {
    let totalSubQuestions = 0;
    let answeredSubQuestions = 0;
    let totalMaxMarks = 0;
    const imageUrls = [];
    const expectedLayout = [];

    const addImg = (rawUrl) => {
        const u = String(rawUrl || '').trim();
        if (!u) return null;
        if (!imageUrls.includes(u) && imageUrls.length < 8) {
            imageUrls.push(u);
        }
        const idx = imageUrls.indexOf(u);
        return idx >= 0 ? idx + 1 : null;
    };

    const formatted = answers.map((a, i) => {
        let context = `\n=== QUESTION ${i + 1} ===\n`;
        const mainImgIdx = addImg(a.image_url || a.media_url);
        if (mainImgIdx) {
            context += `[Refer to Attached Question Diagram Image #${mainImgIdx}]\n`;
        }
        const hwImgIdx = addImg(a.handwriting_image_data_url || a.handwriting_image_url);
        if (hwImgIdx) {
            context += `[Refer to Attached Student Handwritten Working Image #${hwImgIdx} — inspect and map labelled solutions (a), (b), (i) across all parts below!]\n`;
        }
        if (a.instruction) {
            context += `Instruction / Table / Setup Context:\n${a.instruction}\n`;
        }
        if (a.passage) {
            context += `Passage / Extract:\n${a.passage}\n`;
        }
        context += `Main Question: ${a.question || ''}\n`;

        const questionPartsMeta = [];

        if (a.sub_questions && Array.isArray(a.sub_questions) && a.sub_questions.length > 0) {
            context += '\nSub-Questions and Student Answers (Evaluate sequentially — later parts like 1b/1c may depend on context or values from 1a!):\n';
            a.sub_questions.forEach((sq, sqIdx) => {
                const label = String(sq.label || sq.id || `${i + 1}${String.fromCharCode(97 + sqIdx)}`);
                const text = sq.text || sq.prompt || '';
                const maxMarks = Math.max(1, Number(sq.max_marks || sq.maxMarks || 5));
                const markingPoints = Array.isArray(sq.marking_points || sq.markingPoints)
                    ? (sq.marking_points || sq.markingPoints).map(String)
                    : sq.answer
                        ? [String(sq.answer)]
                        : [];
                const subImgIdx = addImg(sq.image_url || sq.media_url);

                // Find student answer - check both id and label as keys
                let studentAnswer = '';
                if (a.sub_answers && typeof a.sub_answers === 'object') {
                    const id = sq.id?.toString() || '';
                    if (id && a.sub_answers[id]) {
                        studentAnswer = String(a.sub_answers[id]);
                    } else if (label && a.sub_answers[label]) {
                        studentAnswer = String(a.sub_answers[label]);
                    }
                }

                totalSubQuestions++;
                totalMaxMarks += maxMarks;
                const hasAns = Boolean(studentAnswer && studentAnswer.trim()) || Boolean(hwImgIdx);
                if (hasAns) {
                    answeredSubQuestions++;
                }

                questionPartsMeta.push({ label, maxMarks, hasAns });

                context += `  [${label} | Max ${maxMarks} marks]${subImgIdx ? ` [Attached Diagram Image #${subImgIdx}]` : ''} Question: ${text}\n`;
                if (markingPoints.length > 0) {
                    context += `  [${label}] Marking Guide: ${markingPoints.join('; ')}\n`;
                }
                context += `  [${label}] Student Answer: ${studentAnswer || (hwImgIdx ? `(Check Student Handwritten Working Image #${hwImgIdx})` : '(NOT ANSWERED)')}\n\n`;
            });
        } else {
            const maxMarks = Math.max(1, Number(a.max_marks || a.maxMarks || 10));
            totalSubQuestions++;
            totalMaxMarks += maxMarks;
            const hasAns = Boolean(a.student_answer && String(a.student_answer).trim()) || Boolean(hwImgIdx);
            if (hasAns) {
                answeredSubQuestions++;
            }
            questionPartsMeta.push({ label: `${i + 1}`, maxMarks, hasAns });
            context += `[Max ${maxMarks} marks]\n`;
        }

        if (a.student_answer) {
            context += `Main Answer: ${a.student_answer}\n`;
        }

        expectedLayout.push({ questionIndex: i, parts: questionPartsMeta });
        return context;
    }).join('\n');

    const header = `GRADING SUMMARY:
- Total Sub-Questions: ${totalSubQuestions}
- Sub-Questions With Response (Typed or Handwritten): ${answeredSubQuestions}
- Sub-Questions Unanswered: ${totalSubQuestions - answeredSubQuestions}
- Total Available Marks: ${totalMaxMarks}

IMPORTANT:
1. Carefully inspect all attached diagrams, tables, chemical equations, passages, student handwritten working images, and preceding sub-parts (e.g., 1a -> 1b -> 1c) before grading.
2. Award partial marks (0..max_marks) per part according to [Max X marks] and compute percentage = Math.round((total_score / ${Math.max(1, totalMaxMarks)}) * 100).

STUDENT ANSWERS TO EVALUATE:
${formatted}`;

    return { formattedAnswers: header, imageUrls, expectedLayout, totalMaxMarks };
}

/**
 * Deterministically normalizes LLM evaluation output so weighted max_marks,
 * partial credit, and backward-compatible is_correct booleans are always consistent.
 */
function normalizeTheoryEvaluationResult(rawResult, expectedLayout = []) {
    const rawQuestions = Array.isArray(rawResult?.questions) ? rawResult.questions : [];
    const normalizedQuestions = [];
    let grandAwarded = 0;
    let grandMax = 0;

    const count = Math.max(expectedLayout.length, rawQuestions.length);
    for (let i = 0; i < count; i++) {
        const layoutQ = expectedLayout[i];
        const rawQ =
            rawQuestions.find((q) => Number(q?.question_index) === i) ||
            rawQuestions[i] ||
            {};
        const rawSubs = Array.isArray(rawQ.sub_evaluations) ? rawQ.sub_evaluations : [];
        const layoutParts = layoutQ?.parts || [];

        let qAwarded = 0;
        let qMax = 0;
        let normalizedSubs = [];

        if (layoutParts.length > 0) {
            normalizedSubs = layoutParts.map((lp, sIdx) => {
                const match =
                    rawSubs.find(
                        (s) =>
                            String(s?.label || '').trim().toLowerCase() ===
                            String(lp.label || '').trim().toLowerCase()
                    ) || rawSubs[sIdx] || {};
                const maxMarks = Math.max(1, Number(lp.maxMarks || match.max_marks || 5));
                let awarded = 0;
                if (lp.hasAns) {
                    if (typeof match.awarded === 'number' && !Number.isNaN(match.awarded)) {
                        awarded = Math.max(0, Math.min(maxMarks, Math.round(match.awarded)));
                    } else if (typeof match.score === 'number' && !Number.isNaN(match.score)) {
                        awarded = Math.max(0, Math.min(maxMarks, Math.round(match.score)));
                    } else {
                        awarded = match.is_correct ? maxMarks : 0;
                    }
                }
                const isCorrect =
                    typeof match.awarded === 'number' || typeof match.score === 'number'
                        ? awarded >= Math.ceil(maxMarks * 0.6)
                        : Boolean(match.is_correct) && lp.hasAns;

                qAwarded += awarded;
                qMax += maxMarks;

                return {
                    label: String(match.label || lp.label),
                    student_answer: String(match.student_answer || ''),
                    awarded,
                    max_marks: maxMarks,
                    is_correct: isCorrect,
                    points_hit: Array.isArray(match.points_hit)
                        ? match.points_hit.map(String)
                        : Array.isArray(match.pointsHit)
                            ? match.pointsHit.map(String)
                            : [],
                    points_missed: Array.isArray(match.points_missed)
                        ? match.points_missed.map(String)
                        : Array.isArray(match.pointsMissed)
                            ? match.pointsMissed.map(String)
                            : [],
                    reason: String(match.reason || (lp.hasAns ? 'Evaluated against marking rubric.' : 'Not answered.')),
                    hint: String(match.hint || ''),
                    model_answer: String(match.model_answer || match.modelAnswer || ''),
                };
            });
        } else {
            normalizedSubs = rawSubs.map((s) => {
                const maxMarks = Math.max(1, Number(s?.max_marks || s?.maxMarks || 1));
                const awarded =
                    typeof s?.awarded === 'number'
                        ? Math.max(0, Math.min(maxMarks, Math.round(s.awarded)))
                        : s?.is_correct
                            ? maxMarks
                            : 0;
                qAwarded += awarded;
                qMax += maxMarks;
                return {
                    label: String(s?.label || ''),
                    student_answer: String(s?.student_answer || ''),
                    awarded,
                    max_marks: maxMarks,
                    is_correct: awarded >= Math.ceil(maxMarks * 0.6),
                    points_hit: Array.isArray(s?.points_hit) ? s.points_hit.map(String) : [],
                    points_missed: Array.isArray(s?.points_missed) ? s.points_missed.map(String) : [],
                    reason: String(s?.reason || ''),
                    hint: String(s?.hint || ''),
                    model_answer: String(s?.model_answer || ''),
                };
            });
            if (qMax === 0) {
                qMax = Math.max(1, Number(rawQ.max_score || 5));
                qAwarded = Math.max(0, Math.min(qMax, Math.round(Number(rawQ.score || 0))));
            }
        }

        grandAwarded += qAwarded;
        grandMax += qMax;

        normalizedQuestions.push({
            question_index: i,
            sub_evaluations: normalizedSubs,
            score: qAwarded,
            max_score: qMax,
            feedback: String(rawQ.feedback || ''),
        });
    }

    const safeMax = Math.max(1, grandMax);
    const percentage = Math.round((grandAwarded / safeMax) * 100);
    const weaknesses = Array.isArray(rawResult?.weaknesses)
        ? rawResult.weaknesses.map((w) => String(w || '').trim()).filter(Boolean)
        : [];
    const strengths = Array.isArray(rawResult?.strengths)
        ? rawResult.strengths.map((s) => String(s || '').trim()).filter(Boolean)
        : [];

    return {
        ...rawResult,
        questions: normalizedQuestions,
        total_score: grandAwarded,
        max_total: safeMax,
        percentage,
        overall_feedback: String(
            rawResult?.overall_feedback ||
                `You scored ${grandAwarded} out of ${safeMax} marks (${percentage}%).`
        ),
        weaknesses,
        strengths,
    };
}

// Core evaluation logic (shared by onCall and onRequest)
async function evaluateTheoryAnswers({ sessionId, uid, answers, subject, examType }) {
    // Load AI provider config + grading strictness from Firestore
    const [modelCfg, domainCfg] = await Promise.all([
        loadExamProviderConfig(),
        loadDomainAiConfig('exam_prep').catch(() => ({})),
    ]);
    const providerCfg = toProviderCfg(modelCfg);
    const strictness = String(domainCfg?.theoryGradingStrictness || 'balanced').toLowerCase();
    const strictnessInstruction =
        strictness === 'strict'
            ? 'GRADING STRICTNESS (STRICT / WAEC CHIEF EXAMINER): Award marks ONLY for precise academic terminology, complete derivations, and all required key points. Do not award full marks for vague or partial responses.'
            : strictness === 'encouraging'
                ? 'GRADING STRICTNESS (ENCOURAGING / FORMATIVE): Give constructive credit for clear conceptual understanding even if phrasing or formatting is informal, while pointing out how to reach full exam standard.'
                : 'GRADING STRICTNESS (BALANCED): Award marks fairly when the core concept and key supporting steps are accurate, and explain any missing detail clearly.';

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

    // Build formatted answers + extract diagram/handwriting URLs + expected rubric layout
    const { formattedAnswers, imageUrls, expectedLayout } = formatAnswers(answers);

    // Fill template
    const finalPrompt = fillTemplateLoose(promptTemplate, {
        subject: subject || 'General',
        examType: examType || 'Exam',
        answers: formattedAnswers,
    });

    // Build messages (multimodal when diagrams/handwriting photos are attached)
    const messages = [
        {
            role: 'system',
            content: `You are Akeko+, an expert exam grading assistant for ${examType} ${subject}. 
Grade each answer with fair partial marks using all attached diagrams, tables, passages, handwritten workings, and preceding sub-parts.
Always return awarded, max_marks, points_hit, points_missed, is_correct, reason, hint, and model_answer for every sub-question.
An answered question is NOT automatically correct - verify the content.
${strictnessInstruction}
Always respond with valid JSON only. Do not include markdown code blocks.`
        },
        buildMultimodalUserMessage(finalPrompt, imageUrls),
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

    // Parse and normalize JSON from response
    const parsedResult = tryParseJsonFromText(reply);
    if (!parsedResult || typeof parsedResult !== 'object') {
        console.error('[TheoryEval] Failed to parse JSON. Raw reply was:', reply);
        throw new Error('Invalid response from AI');
    }
    const result = normalizeTheoryEvaluationResult(parsedResult, expectedLayout);

    // Save result to canonical Firestore collection: exam_prep/sessions/items/{sessionId}
    if (sessionId) {
        try {
            await db.doc(`exam_prep/sessions/items/${sessionId}`).set({
                theory_evaluation: result,
                score: result.total_score,
                total: result.max_total,
                score_percent: result.percentage,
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

// Export pure helpers for unit tests
exports._internals = {
    formatAnswers,
    normalizeTheoryEvaluationResult,
};
