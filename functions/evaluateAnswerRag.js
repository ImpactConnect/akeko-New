const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { callDomainLLM } = require('./utils/unifiedAiRouter');
const { tryParseJsonFromText } = require('./utils/examHelpers');
const { getVectorSettings, findSimilarQuestions } = require('./utils/vectorStore');
const { formatQuestionContextBlock, buildMultimodalUserMessage } = require('./utils/examContextBuilder');

async function loadLegacySampleContext(db, examType, subject) {
  const snap = await db
    .collection('past_questions')
    .doc(examType)
    .collection(subject)
    .limit(4)
    .get();
  if (snap.empty) return '';
  const samples = [];
  for (const d of snap.docs) {
    if (d.id === 'passages' || d.id.startsWith('_')) continue;
    const data = d.data() || {};
    const q = data.question || data.question_text;
    if (!q) continue;
    samples.push(`Q: ${q}\nA: ${data.correct_answer || data.answer || data.correct_option || 'N/A'}`);
    if (samples.length >= 3) break;
  }
  return samples.length > 0
    ? `\nReference syllabus questions for ${subject}:\n${samples.join('\n')}\n`
    : '';
}

// Callable function: LLM determines correctness + explanation with Firestore Native Vector RAG context
exports.evaluateAnswerRag = functions.https.onCall(async (data, context) => {
  if (process.env.ALLOW_PUBLIC_RAG !== 'true' && !context?.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Authentication required');
  }

  const {
    question,
    userAnswer,
    subject,
    examType = 'General',
    instruction,
    passage,
    imageUrl,
    mediaUrl,
    stimulusTitle,
    precedingChain,
  } = data || {};
  if (!question || !userAnswer || !subject) {
    throw new functions.https.HttpsError('invalid-argument', 'question, userAnswer, subject are required');
  }

  const db = admin.firestore();
  let retrievedContext = '';

  try {
    const settings = await getVectorSettings();

    if (settings.mode === 'legacy') {
      retrievedContext = await loadLegacySampleContext(db, examType, subject);
    } else if (settings.mode === 'shadow') {
      const t0 = Date.now();
      findSimilarQuestions({ question, examType, subject, limit: 3 })
        .then((matches) =>
          db.collection('ai_logs').add({
            function: 'evaluateAnswerRag',
            step: 'vector_shadow_check',
            duration_ms: Date.now() - t0,
            result_count: matches.length,
            exam_type: examType,
            subject,
            timestamp: new Date().toISOString(),
          })
        )
        .catch(() => {});
      retrievedContext = await loadLegacySampleContext(db, examType, subject);
    } else {
      // Primary: Firestore Native Vector Search (`findNearest`)
      try {
        const similar = await findSimilarQuestions({
          question,
          examType,
          subject,
          limit: 3,
        });
        if (similar.length > 0) {
          const formatted = similar.map(
            (item) =>
              `Q: ${item.question_text}\nA: ${item.correct_answer || 'N/A'}${item.explanation ? `\nExplanation: ${item.explanation}` : ''}`
          );
          retrievedContext = `\nSemantically matched syllabus reference questions for ${subject}:\n${formatted.join('\n\n')}\n`;
        } else {
          retrievedContext = await loadLegacySampleContext(db, examType, subject);
        }
      } catch (vecErr) {
        console.warn('[evaluateAnswerRag] Native vector search fell back to past_questions:', vecErr.message);
        retrievedContext = await loadLegacySampleContext(db, examType, subject);
      }
    }
  } catch (ctxErr) {
    console.warn('[evaluateAnswerRag] Context retrieval skipped:', ctxErr.message);
  }

  const resolvedMediaUrl = String(imageUrl || mediaUrl || '').trim();
  const contextBlock = formatQuestionContextBlock({
    passage,
    instruction,
    mediaUrl: resolvedMediaUrl,
    stimulusTitle,
    precedingChain,
  });

  const prompt = `You are an expert exam grader for ${examType} ${subject}.
Evaluate the student's answer for correctness and quality based on academic knowledge and all attached diagrams, tables, passages, and preceding chained context.
${retrievedContext}${contextBlock ? `\n${contextBlock}\n` : ''}
Question: ${question}
Student Answer: ${userAnswer}

Respond ONLY with a JSON object in this format:
{
  "is_correct": true or false,
  "explanation": "Clear explanation of why it is correct or incorrect",
  "correct_answer": "The ideal complete correct answer",
  "feedback": "constructive feedback for improvement",
  "hint": "A helpful study hint"
}`;

  try {
    const userMsg = buildMultimodalUserMessage(prompt, resolvedMediaUrl ? [resolvedMediaUrl] : []);
    const rawText = await callDomainLLM(
      'exam_prep',
      [userMsg],
      { callerName: 'evaluateAnswerRag', temperature: 0.3, maxTokens: 900 }
    );

    const parsed = tryParseJsonFromText(rawText, {
      is_correct: false,
      explanation: rawText,
      feedback: 'Evaluation complete.',
      hint: '',
    });

    return {
      is_correct: !!parsed.is_correct,
      isCorrect: !!parsed.is_correct,
      explanation: parsed.explanation || rawText,
      correct_answer: parsed.correct_answer || '',
      feedback: parsed.feedback || parsed.explanation || '',
      hint: parsed.hint || '',
      text: rawText,
    };
  } catch (e) {
    await db.collection('ai_logs').add({
      function: 'evaluateAnswerRag',
      error: e.message,
      timestamp: new Date().toISOString(),
    });
    throw new functions.https.HttpsError('internal', e.message || 'LLM evaluation failed');
  }
});
