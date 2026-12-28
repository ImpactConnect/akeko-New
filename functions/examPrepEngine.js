/**
 * Akeko+ Unified Exam Prep AI Engine (Node.js 22 2nd Gen Callable)
 *
 * Single reliable `onCall` endpoint (`examPrepAssistant`) replacing fragile legacy HTTP proxies:
 *  - action: 'hint'                 – Socratic near-answer hint without spoiling the answer
 *  - action: 'eli10'                – Simplified "Explain Like I'm 10" with relatable Nigerian analogy
 *  - action: 'analyze_results'      – Post-exam performance diagnosis + balanced strengths & weaknesses sync
 *  - action: 'generate_custom_exam' – Custom / University / Syllabus / Weakness / Parent AI exam generator
 *  - action: 'parse_exam_paper'     – Parses uploaded/pasted exam paper text into structured MCQ/Theory JSON
 *
 * Plus verified portal endpoints:
 *  - saveScopedExamBank             – Saves Institution or Parent question banks
 *  - publishScheduledExam           – Schedules a windowed Timed or AI-Assisted exam + student notifications
 *  - recordScheduledExamSubmission  – Records student completion & score on a scheduled exam
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const {
  callLLMGeneric,
  fillTemplateLoose,
} = require('./utils/aiHandler');
const {
  loadDomainAiConfig,
  getDomainPrompt,
  callDomainLLM,
} = require('./utils/unifiedAiRouter');
const { deductActionCredits, refundCredits, getCreditCost } = require('./utils/creditHandler');
const {
  stripOptionPrefix,
  resolveOptionalAnswerKey,
  computeContextHash,
  normalizeAndLinkQuestions,
  commitNormalizedQuestionsToFirestore,
} = require('./utils/questionIngestNormalizer');
const {
  formatQuestionContextBlock,
  buildMultimodalUserMessage,
  evaluateExamBatchWithContext,
} = require('./utils/examContextBuilder');
const { syncSubjectMetadata } = require('./utils/examConfigMetadata');
const {
  OPTION_LETTERS,
  detectExplanationAnswerMismatch,
  matchAnswerToOptionLetter,
  assembleVerifiedMcq,
  verifyMcqBatchBlindly,
} = require('./utils/mcqIntegrity');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

function cleanAndParseJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI returned an empty response.');
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    const firstNewline = cleaned.indexOf('\n');
    cleaned = firstNewline !== -1 ? cleaned.slice(firstNewline + 1) : cleaned.replace(/^```[a-zA-Z]*/, '');
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, cleaned.lastIndexOf('```')).trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

async function resolveExamProvider() {
  const examCfg = await loadDomainAiConfig('exam_prep');
  return {
    providerId: examCfg.providerId,
    apiKey: examCfg.apiKey,
    apiBase: examCfg.apiBase,
    model: examCfg.model || 'gemini-2.5-flash',
    temperature: examCfg.temperature ?? 0.4,
    maxTokens: examCfg.maxTokens ?? 2800,
    extraHeaders: examCfg.extraHeaders,
    enableHints: examCfg.enableHints,
    enableEli10: examCfg.enableEli10,
    enableDiagnosis: examCfg.enableDiagnosis,
    enableCustomMock: examCfg.enableCustomMock,
    theoryGradingStrictness: examCfg.theoryGradingStrictness || 'balanced',
  };
}

function buildTheoryStrictnessInstruction(strictnessRaw) {
  const strictness = String(strictnessRaw || 'balanced').toLowerCase();
  if (strictness === 'strict') {
    return 'GRADING STRICTNESS (STRICT / WAEC CHIEF EXAMINER): Award marks ONLY for precise academic terminology, complete derivations, units, and all required key points. Do not award full marks for vague or incomplete responses.';
  }
  if (strictness === 'encouraging') {
    return 'GRADING STRICTNESS (ENCOURAGING / FORMATIVE): Give constructive partial credit for clear conceptual understanding even if phrasing is informal, while pointing out exactly what is needed for full exam marks.';
  }
  return 'GRADING STRICTNESS (BALANCED): Award fair partial marks when core concepts and supporting steps are accurate, and clearly note any missing details or units.';
}

async function gradeSingleTheoryRubric(providerCfg, payload = {}) {
  const question = String(payload.question || '').trim();
  const subject = String(payload.subject || 'General').trim();
  const examType = String(payload.examType || 'Theory').trim();
  const passage = String(payload.passage || '').trim();
  const instruction = String(payload.instruction || payload.context || '').trim();
  const mainMediaUrl = String(
    payload.imageUrl || payload.mediaUrl || payload.image_url || payload.media_url || ''
  ).trim();
  const subQuestions = Array.isArray(payload.subQuestions) ? payload.subQuestions : [];
  const answersByPart =
    payload.answersByPart && typeof payload.answersByPart === 'object' ? payload.answersByPart : {};
  const singleAnswer = String(payload.userAnswer || '').trim();
  const handwritingDataUrl = String(payload.handwritingImageDataUrl || '').trim();

  if (!question && subQuestions.length === 0) {
    throw new HttpsError('invalid-argument', 'question is required for theory rubric grading.');
  }

  let transcribedText = '';
  if (handwritingDataUrl && handwritingDataUrl.startsWith('data:image/')) {
    try {
      const ocrResp = await callLLMGeneric(
        { ...providerCfg, temperature: 0.1, maxTokens: 1200 },
        [
          {
            role: 'system',
            content:
              'Transcribe handwritten exam solutions accurately, preserving ALL question/sub-part labels (e.g., 1(a), (b), (i), (ii)) and mathematical/chemical formulas in LaTeX ($...$). Return ONLY the transcribed solution text.',
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `Transcribe this student's handwritten ${subject} solution cleanly, keeping every part label intact:`,
              },
              {
                type: 'image_url',
                image_url: { url: handwritingDataUrl },
              },
            ],
          },
        ]
      );
      transcribedText = String(ocrResp || '').trim();
    } catch (ocrErr) {
      console.warn('[ExamPrepAssistant] Handwriting OCR fallback:', ocrErr.message);
    }
  }

  const diagramUrls = [];
  if (mainMediaUrl) diagramUrls.push(mainMediaUrl);

  const hasHandwrittenSheet = Boolean(transcribedText);
  const normalizedParts =
    subQuestions.length > 0
      ? subQuestions.map((sq, idx) => {
          const id = String(sq.id || sq.label || `part_${idx + 1}`);
          const label = String(sq.label || `${String.fromCharCode(97 + idx)})`);
          const maxMarks = Math.max(1, Number(sq.maxMarks || sq.max_marks || 5));
          const typed = String(answersByPart[id] || answersByPart[label] || '').trim();
          const partImg = String(sq.media_url || sq.image_url || sq.imageUrl || '').trim();
          if (partImg && !diagramUrls.includes(partImg)) diagramUrls.push(partImg);
          return {
            id,
            label,
            prompt: String(sq.prompt || sq.text || ''),
            partImg,
            maxMarks,
            markingPoints: Array.isArray(sq.markingPoints || sq.marking_points)
              ? sq.markingPoints || sq.marking_points
              : sq.answer
                ? [String(sq.answer)]
                : [],
            studentAnswer: typed,
          };
        })
      : [
          {
            id: 'main',
            label: 'Main Essay',
            prompt: question,
            partImg: '',
            maxMarks: Math.max(1, Number(payload.maxMarks || 10)),
            markingPoints: [],
            studentAnswer: singleAnswer,
          },
        ];

  const contextBlock = formatQuestionContextBlock({
    passage,
    instruction,
    mediaUrl: mainMediaUrl,
    stimulusTitle: payload.stimulusTitle,
    precedingChain: payload.precedingChain,
  });

  const strictnessInstruction = buildTheoryStrictnessInstruction(
    providerCfg.theoryGradingStrictness
  );

  const handwrittenBlock = hasHandwrittenSheet
    ? `\n=== TRANSCRIBED HANDWRITTEN WORKING SHEET (MATCH LABELLED SECTIONS TO CORRESPONDING PARTS BELOW) ===\n${transcribedText}\n====================================================================================================\n`
    : '';

  const rubricPrompt = `You are a Chief ${examType} ${subject} Examiner grading a theory/essay question with PARTIAL RUBRIC CREDIT (not binary pass/fail).
${strictnessInstruction}
${contextBlock ? `\n=== PRECEDING CONTEXT (DIAGRAM / TABLE / PASSAGE / CHAIN) ===\n${contextBlock}\n=============================================================\n` : ''}${handwrittenBlock}
Main Question Stem: ${question || 'Answer the structured sub-questions below:'}

Parts & Typed Student Responses (Evaluate sequentially — later parts like 1(b) or 1(c) may build on context or values from 1(a)! If a Handwritten Working Sheet is provided above, map any labelled section matching each part label e.g. (a), (b), (i) to that part even if the typed response is blank):
${normalizedParts
  .map(
    (p) =>
      `[${p.label} | Max ${p.maxMarks} marks]${p.partImg ? ' [Has Attached Sub-Diagram]' : ''}\nPrompt: ${p.prompt}\n${p.markingPoints.length > 0 ? `Marking Guide: ${p.markingPoints.join('; ')}\n` : ''}Typed Student Answer: ${p.studentAnswer || (hasHandwrittenSheet ? '(Check Handwritten Working Sheet above for this part)' : '(Blank / Unanswered)')}`
  )
  .join('\n\n')}

GRADING RULES:
1. Inspect all attached diagrams, tables, chemical equations, passages, preceding parts, AND the handwritten working sheet (if provided) carefully to deduce the authoritative academic solution for each part.
2. Award fair partial marks (0 to maxMarks) for each part based on marking points demonstrated (including valid method/carry-forward steps in dependent calculations). If neither typed text nor handwritten working addresses a part, award 0.
3. List specific "pointsHit" (what earned marks) and "pointsMissed" (what lost marks).
4. Provide a crisp "modelAnswer" showing how to score full marks. Use KaTeX ($...$) for formulas.
5. In "weaknesses", list 0-3 concise canonical syllabus topic names where the student lost marks (not full questions).

Return EXCLUSIVELY valid JSON:
{
  "parts": [
    {
      "id": "part_id",
      "label": "1(a)",
      "awarded": 3,
      "maxMarks": 5,
      "pointsHit": ["Correctly defined..."],
      "pointsMissed": ["Did not include SI unit..."],
      "feedback": "Concise examiner comment",
      "modelAnswer": "Complete full-marks solution"
    }
  ],
  "overallRemark": "2-sentence summary of the student's written exam technique.",
  "weaknesses": ["Topic Name 1"]
}`;

  const rubricMsg = buildMultimodalUserMessage(rubricPrompt, diagramUrls);
  const raw = await callLLMGeneric(
    { ...providerCfg, temperature: 0.25, maxTokens: 2200 },
    [
      {
        role: 'system',
        content: `Grade with fair partial rubric marks using full visual, chain, and handwritten context. ${strictnessInstruction} Output valid JSON only.`,
      },
      rubricMsg,
    ]
  );

  let parsed = {};
  try {
    parsed = cleanAndParseJson(raw);
  } catch (_) {}

  const gradedParts = normalizedParts.map((p, idx) => {
    const match = Array.isArray(parsed.parts)
      ? parsed.parts.find((gp) => gp.id === p.id || gp.label === p.label) || parsed.parts[idx]
      : null;
    const hasAnyInput = Boolean(p.studentAnswer) || hasHandwrittenSheet;
    const awarded = hasAnyInput
      ? Math.max(0, Math.min(p.maxMarks, Math.round(Number(match?.awarded ?? 0))))
      : 0;
    return {
      id: p.id,
      label: p.label,
      awarded,
      maxMarks: p.maxMarks,
      pointsHit: Array.isArray(match?.pointsHit) ? match.pointsHit.map(String) : [],
      pointsMissed: Array.isArray(match?.pointsMissed) ? match.pointsMissed.map(String) : [],
      feedback: String(
        match?.feedback || (hasAnyInput ? 'Evaluated against marking scheme.' : 'Unanswered.')
      ),
      modelAnswer: String(match?.modelAnswer || ''),
    };
  });

  const totalAwarded = gradedParts.reduce((s, p) => s + p.awarded, 0);
  const totalMax = Math.max(1, gradedParts.reduce((s, p) => s + p.maxMarks, 0));
  const percentage = Math.round((totalAwarded / totalMax) * 100);
  const weaknesses = Array.isArray(parsed.weaknesses)
    ? parsed.weaknesses.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 4)
    : [];

  return {
    ok: true,
    is_correct: percentage >= 60,
    totalAwarded,
    totalMax,
    percentage,
    transcribedText: transcribedText || undefined,
    parts: gradedParts,
    weaknesses,
    overallRemark: String(
      parsed.overallRemark || `You earned ${totalAwarded}/${totalMax} marks (${percentage}%).`
    ),
    explanation: gradedParts
      .map((p) => `**${p.label} (${p.awarded}/${p.maxMarks}):** ${p.feedback}`)
      .join('\n\n'),
    correct_answer: gradedParts.map((p) => `${p.label}: ${p.modelAnswer}`).join('\n\n'),
  };
}

function stripOptionLetter(opt) {
  return stripOptionPrefix(opt);
}

exports.examPrepAssistant = onCall(
  { timeoutSeconds: 240, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to use Exam Prep AI.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const action = String(data.action || '').trim().toLowerCase();

    if (!action) {
      throw new HttpsError('invalid-argument', 'action is required.');
    }

    const providerCfg = await resolveExamProvider();

    // ---------------- 1. SOCRATIC HINT (NO SPOILER, FULL PRECEDING CONTEXT + VISION) ----------------
    if (action === 'hint') {
      if (providerCfg.enableHints === false) {
        throw new HttpsError('failed-precondition', 'AI Exam Hints are currently disabled by an administrator.');
      }
      const question = String(data.question || '').trim();
      const subject = String(data.subject || 'General').trim();
      const topic = String(data.topic || subject).trim();
      const examType = String(data.examType || 'Exam').trim();
      const options = Array.isArray(data.options) ? data.options.slice(0, 5) : [];
      const mediaUrl = String(data.imageUrl || data.mediaUrl || data.image_url || data.media_url || '').trim();
      const contextBlock = formatQuestionContextBlock({
        passage: data.passage,
        instruction: data.instruction,
        mediaUrl,
        stimulusTitle: data.stimulusTitle,
        stimulusType: data.stimulusType,
        questionNumber: data.questionNumber,
        precedingChain: data.precedingChain,
      });

      if (!question) {
        throw new HttpsError('invalid-argument', 'question is required for hint.');
      }

      const hintCost = await getCreditCost('exam_hint');
      await deductActionCredits(uid, 'exam_hint');

      const formattedOptions = options.length > 0
        ? options.map((o, i) => `${String.fromCharCode(65 + i)}. ${stripOptionLetter(o)}`).join('\n')
        : '(Theory / Free response)';

      const template = await getDomainPrompt('exam_prep', 'question_hint');
      const fullQuestionWithContext = contextBlock ? `${contextBlock}\n\nQuestion: ${question}` : question;
      const prompt = fillTemplateLoose(template, {
        examType,
        subject,
        topic,
        question: fullQuestionWithContext,
        options: formattedOptions,
      });

      const userMsg = buildMultimodalUserMessage(prompt, mediaUrl ? [mediaUrl] : []);
      let text = '';
      try {
        text = String(
          (await callLLMGeneric(
            { ...providerCfg, temperature: providerCfg.temperature ?? 0.4, maxTokens: 380 },
            [
              { role: 'system', content: 'Give concise Socratic exam hints grounded in any attached diagram/table/passage without spoiling the answer.' },
              userMsg,
            ]
          )) || ''
        ).trim();
      } catch (llmErr) {
        await refundCredits(uid, hintCost, 'Exam hint AI failure').catch(() => {});
        throw llmErr;
      }

      return { ok: true, text };
    }

    // ---------------- 2. EXPLAIN LIKE I'M 10 (CONTEXT-AWARE + VISION) ----------------
    if (action === 'eli10') {
      if (providerCfg.enableEli10 === false) {
        throw new HttpsError('failed-precondition', 'Explain Like 10 is currently disabled by an administrator.');
      }
      const question = String(data.question || '').trim();
      const subject = String(data.subject || 'General').trim();
      const topic = String(data.topic || subject).trim();
      const correctAnswer = String(data.correctAnswer || '').trim();
      const revealAnswer = Boolean(data.revealAnswer);
      const mediaUrl = String(data.imageUrl || data.mediaUrl || data.image_url || data.media_url || '').trim();
      const contextBlock = formatQuestionContextBlock({
        passage: data.passage,
        instruction: data.instruction,
        mediaUrl,
        stimulusTitle: data.stimulusTitle,
        stimulusType: data.stimulusType,
        questionNumber: data.questionNumber,
        precedingChain: data.precedingChain,
      });

      if (!question) {
        throw new HttpsError('invalid-argument', 'question is required for eli10.');
      }

      const eli10Cost = await getCreditCost('exam_teach');
      await deductActionCredits(uid, 'exam_teach');

      const answerContext = revealAnswer && correctAnswer
        ? `Correct Answer: ${correctAnswer}`
        : 'Note: Do NOT spoil the final option letter yet; explain the underlying concept simply so the student can figure it out!';

      const template = await getDomainPrompt('exam_prep', 'explain_like_10');
      const fullQuestionWithContext = contextBlock ? `${contextBlock}\n\nQuestion: ${question}` : question;
      const prompt = fillTemplateLoose(template, {
        subject,
        topic,
        question: fullQuestionWithContext,
        answerContext,
      });

      const userMsg = buildMultimodalUserMessage(prompt, mediaUrl ? [mediaUrl] : []);
      let text = '';
      try {
        text = String(
          (await callLLMGeneric(
            { ...providerCfg, temperature: 0.5, maxTokens: 500 },
            [
              { role: 'system', content: 'Explain academic exam concepts in ultra-simple, warm, relatable language.' },
              userMsg,
            ]
          )) || ''
        ).trim();
      } catch (llmErr) {
        await refundCredits(uid, eli10Cost, 'Exam ELI10 AI failure').catch(() => {});
        throw llmErr;
      }

      return { ok: true, text };
    }

    // ---------------- 3. POST-EXAM PERFORMANCE DIAGNOSIS + WEAKNESS SYNC ----------------
    if (action === 'analyze_results') {
      if (providerCfg.enableDiagnosis === false) {
        throw new HttpsError(
          'failed-precondition',
          'AI Post-Exam Diagnosis is currently paused by the administrator.'
        );
      }
      const examType = String(data.examType || 'CBT').trim();
      const subject = String(data.subject || 'General').trim();
      const items = Array.isArray(data.items) ? data.items.slice(0, 40) : [];
      const correctCount = Number(data.correctCount || 0);
      const totalCount = Math.max(1, Number(data.totalCount || items.length || 1));
      const scorePercent = Math.round((correctCount / totalCount) * 100);

      // Build deterministic topic breakdown first so stats are 100% accurate
      const topicMap = new Map();
      for (const it of items) {
        const t = String(it?.topic || subject || 'General').trim() || 'General';
        if (!topicMap.has(t)) {
          topicMap.set(t, { topic: t, correct: 0, total: 0 });
        }
        const entry = topicMap.get(t);
        entry.total += 1;
        if (it?.isCorrect) entry.correct += 1;
      }

      const topicBreakdown = Array.from(topicMap.values())
        .map((t) => ({
          ...t,
          percent: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
        }))
        .sort((a, b) => a.percent - b.percent);

      const missedSamples = items
        .filter((it) => !it?.isCorrect)
        .slice(0, 10)
        .map(
          (it, idx) =>
            `${idx + 1}. [Topic: ${it.topic || subject}] Q: ${String(it.question || '').slice(0, 180)} | Picked: ${it.chosen || 'Skipped'} | Correct: ${it.correct || ''}`
        )
        .join('\n');

      let diagnosis = {
        headline:
          scorePercent >= 75
            ? `Strong ${examType} ${subject} performance (${scorePercent}%)!`
            : scorePercent >= 50
              ? `Solid effort (${scorePercent}%) — a few targeted fixes will push you over 75%!`
              : `Great diagnostic run (${scorePercent}%) — we found exact topics to strengthen!`,
        summary:
          missedSamples.length > 0
            ? `You scored ${correctCount}/${totalCount} in ${examType} ${subject}. Reviewing your missed questions and drilling your lowest-scoring topics will quickly raise your score.`
            : `Outstanding accuracy! You answered every evaluated question correctly in ${examType} ${subject}.`,
        strengths: topicBreakdown.filter((t) => t.percent >= 70).map((t) => t.topic).slice(0, 3),
        weaknesses: topicBreakdown.filter((t) => t.percent < 70).map((t) => t.topic).slice(0, 4),
        recommendations: [
          'Review every missed question carefully and note the examiner trap.',
          'Save missed questions to your Spaced-Repetition Flashcards for 48-hour recall.',
          'Run a 10-question Weakness Drill on your lowest-scoring topic.',
        ],
        topWeakTopic: topicBreakdown.length > 0 && topicBreakdown[0].percent < 75 ? topicBreakdown[0].topic : null,
      };

      try {
        const prompt = `You are Akeko+ Chief Exam Coach diagnosing a student's completed ${examType} ${subject} test.
Score: ${correctCount}/${totalCount} (${scorePercent}%)
Topic Accuracy Breakdown: ${JSON.stringify(topicBreakdown)}
Sample Missed Questions:
${missedSamples || 'None — 100% score!'}

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "headline": "Short 6-10 word encouraging diagnostic headline",
  "summary": "2 concise sentences summarizing performance honestly and pointing out the #1 pattern behind missed answers.",
  "strengths": ["Up to 3 specific strength topics/skills"],
  "weaknesses": ["Up to 4 specific weak sub-topics to work on (empty array if 100%)"],
  "recommendations": ["3 crisp, actionable next steps for this student"],
  "topWeakTopic": "Single most urgent topic to study next (or null if 100%)"
}`;
        const raw = await callLLMGeneric(
          { ...providerCfg, temperature: 0.4, maxTokens: 700 },
          [
            { role: 'system', content: 'Output strictly valid JSON only.' },
            { role: 'user', content: prompt },
          ]
        );
        const parsed = cleanAndParseJson(raw);
        if (parsed.headline && parsed.summary) {
          diagnosis = {
            headline: String(parsed.headline).trim(),
            summary: String(parsed.summary).trim(),
            strengths: Array.isArray(parsed.strengths)
              ? parsed.strengths.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
              : diagnosis.strengths,
            weaknesses: Array.isArray(parsed.weaknesses)
              ? parsed.weaknesses.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
              : diagnosis.weaknesses,
            recommendations: Array.isArray(parsed.recommendations)
              ? parsed.recommendations.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
              : diagnosis.recommendations,
            topWeakTopic: parsed.topWeakTopic ? String(parsed.topWeakTopic).trim() : diagnosis.topWeakTopic,
          };
        }
      } catch (err) {
        console.warn('[ExamPrepAssistant] Diagnosis LLM fallback used:', err.message);
      }

      // Sync BOTH detected weaknesses AND strengths with EWMA Rolling Mastery,
      // Auto-Topic Guard (never save "General"!), Error Classification & Mistake Vault Sync!
      const topicPctMap = new Map();
      const topicCountMap = new Map();
      for (const tb of topicBreakdown) {
        const lk = String(tb.topic || '').toLowerCase();
        topicPctMap.set(lk, tb.percent);
        topicCountMap.set(lk, { correct: tb.correct, total: tb.total });
      }
      const isGenericTopicName = (t) => {
        const clean = String(t || '').trim().toLowerCase();
        return !clean || ['general', 'misc', 'miscellaneous', 'unknown', 'other', subject.toLowerCase()].includes(clean);
      };

      const filteredWeaknesses = (diagnosis.weaknesses || []).filter((w) => !isGenericTopicName(w));
      const filteredStrengths = (diagnosis.strengths || []).filter((s) => !isGenericTopicName(s));

      // Smart Pacing Coach Summary from per-question timeSpentSec (if provided)
      const timedItems = items.filter((it) => typeof it?.timeSpentSec === 'number' && it.timeSpentSec >= 0);
      let pacingCoach = null;
      if (timedItems.length >= 2) {
        const avgSec = Math.round(
          timedItems.reduce((acc, it) => acc + Number(it.timeSpentSec || 0), 0) / timedItems.length
        );
        const rushedWrong = timedItems.filter((it) => !it.isCorrect && Number(it.timeSpentSec) <= 10).length;
        const slowWrong = timedItems.filter((it) => !it.isCorrect && Number(it.timeSpentSec) >= 60).length;
        const retriedCorrect = items.filter((it) => it.isCorrect && Number(it.attempts || 1) >= 2).length;
        pacingCoach = {
          avgSecondsPerQuestion: avgSec,
          rushedWrongCount: rushedWrong,
          slowWrongCount: slowWrong,
          shakyRetryCount: retriedCorrect,
          summary:
            rushedWrong >= 2
              ? `Averaged ${avgSec}s/question, but you rushed ${rushedWrong} missed questions in under 10s — slow down to spot exam traps.`
              : slowWrong >= 2
                ? `Averaged ${avgSec}s/question and spent 60s+ on ${slowWrong} missed items — flag tough questions early and return later.`
                : `Healthy exam pacing at ${avgSec}s/question.${retriedCorrect > 0 ? ` ${retriedCorrect} item(s) took a retry — save them to flashcards.` : ''}`,
        };
      }

      const hasSyncItems = filteredWeaknesses.length > 0 || filteredStrengths.length > 0 || items.length > 0;

      if (hasSyncItems) {
        try {
          const makeKey = (label) =>
            `${subject}_${label}`
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '')
              .slice(0, 70);

          const progCol = db.collection('users').doc(uid).collection('weakness_progress');
          const batch = db.batch();

          const upsertMastery = async (label, fallbackPct, isStrengthCandidate) => {
            const cleanKey = makeKey(label);
            if (!cleanKey) return;
            const progRef = progCol.doc(cleanKey);
            const existingSnap = await progRef.get().catch(() => null);
            const prev = existingSnap && existingSnap.exists ? existingSnap.data() || {} : {};

            const counts = topicCountMap.get(label.toLowerCase()) || {
              correct: isStrengthCandidate ? 1 : 0,
              total: 1,
            };
            const sessionPct = topicPctMap.has(label.toLowerCase())
              ? topicPctMap.get(label.toLowerCase())
              : fallbackPct;

            const prevSeen = Number(prev.totalQuestionsSeen || prev.attempts || 0);
            const prevCorrect = Number(prev.totalCorrect || 0);
            const newSeen = prevSeen + Math.max(1, counts.total);
            const newCorrect = prevCorrect + Math.max(0, counts.correct);
            const prevEwma = typeof prev.ewmaAccuracy === 'number' ? prev.ewmaAccuracy : prev.scorePercent;
            const ewmaAccuracy =
              typeof prevEwma === 'number'
                ? Math.round(0.65 * sessionPct + 0.35 * prevEwma)
                : sessionPct;

            // Only promote to Verified Strength if EWMA >= 75% AND at least 2–3 questions seen (prevents 1-question lucky mastery)
            const verifiedStrength = ewmaAccuracy >= 75 && newSeen >= 2;
            const errorType =
              pacingCoach && pacingCoach.rushedWrongCount >= 2 && !verifiedStrength
                ? 'careless_pacing'
                : pacingCoach && pacingCoach.slowWrongCount >= 2 && !verifiedStrength
                  ? 'conceptual'
                  : 'application';

            const prevHistory = Array.isArray(prev.history) ? prev.history : [];
            const nextHistory = [
              ...prevHistory,
              {
                scorePercent: sessionPct,
                dateIso: new Date().toISOString(),
                source: 'exam_prep_cbt',
              },
            ].slice(-8);

            batch.set(
              progRef,
              {
                subject,
                topic: label,
                focusLabel: label,
                scorePercent: ewmaAccuracy,
                ewmaAccuracy,
                lastSessionPercent: sessionPct,
                totalQuestionsSeen: newSeen,
                totalCorrect: newCorrect,
                passed: verifiedStrength,
                classification: verifiedStrength ? 'strength' : 'weakness',
                status: verifiedStrength ? 'mastered' : 'needs_boost',
                gapType: errorType,
                source: 'exam_prep_cbt',
                examType,
                history: nextHistory,
                attempts: admin.firestore.FieldValue.increment(1),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
              },
              { merge: true }
            );

            if (!verifiedStrength) {
              const legacyRef = db
                .collection('users')
                .doc(uid)
                .collection('weakness_data')
                .doc(cleanKey);
              batch.set(
                legacyRef,
                {
                  subject,
                  topic: label,
                  severity: ewmaAccuracy < 50 ? 9 : 7,
                  source: 'exam_prep_cbt',
                  last_studied: admin.firestore.FieldValue.serverTimestamp(),
                  updated_at: admin.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
              );
            }
          };

          for (const wk of filteredWeaknesses.slice(0, 5)) {
            await upsertMastery(wk, Math.min(65, scorePercent), false);
          }
          for (const st of filteredStrengths.slice(0, 5)) {
            await upsertMastery(st, Math.max(75, scorePercent), true);
          }

          // Mistake Vault Auto-Sync ("Wrong Answer Vault": tracks missed -> conquered after 2 consecutive wins)
          const vaultCol = db.collection('users').doc(uid).collection('mistake_vault');
          for (const it of items.slice(0, 30)) {
            const qText = String(it?.question || '').trim();
            if (!qText) continue;
            const qHash = qText
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .slice(0, 64);
            if (!qHash) continue;
            const vRef = vaultCol.doc(`${subject.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20)}_${qHash}`);

            if (!it.isCorrect) {
              batch.set(
                vRef,
                {
                  subject,
                  examType,
                  topic: isGenericTopicName(it.topic) ? filteredWeaknesses[0] || subject : String(it.topic).trim(),
                  question: qText,
                  options: Array.isArray(it.options) ? it.options.slice(0, 5) : [],
                  correctAnswer: String(it.correct || '').trim(),
                  lastChosen: String(it.chosen || 'Skipped').trim(),
                  explanation: String(it.explanation || '').trim(),
                  status: 'unresolved',
                  consecutiveCorrect: 0,
                  missCount: admin.firestore.FieldValue.increment(1),
                  errorType:
                    typeof it.timeSpentSec === 'number' && it.timeSpentSec <= 10
                      ? 'rushed'
                      : typeof it.timeSpentSec === 'number' && it.timeSpentSec >= 60
                        ? 'conceptual'
                        : 'application',
                  updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                  createdAt: admin.firestore.FieldValue.serverTimestamp(),
                },
                { merge: true }
              );
            } else {
              // If already in vault, increment consecutiveCorrect toward "conquered"
              const existingVault = await vRef.get().catch(() => null);
              if (existingVault && existingVault.exists) {
                const prevStreak = Number(existingVault.data()?.consecutiveCorrect || 0);
                const nextStreak = prevStreak + 1;
                batch.set(
                  vRef,
                  {
                    consecutiveCorrect: nextStreak,
                    status: nextStreak >= 2 ? 'conquered' : 'improving',
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                  },
                  { merge: true }
                );
              }
            }
          }

          await batch.commit();
        } catch (syncErr) {
          console.warn('[ExamPrepAssistant] Mastery/Vault sync skipped:', syncErr.message);
        }
      }

      return {
        ok: true,
        diagnosis,
        topicBreakdown,
        pacingCoach,
      };
    }

    // ---------------- 4. CUSTOM / UNIVERSITY / SYLLABUS / WEAKNESS / PARENT AI EXAM GENERATOR ----------------
    if (action === 'generate_custom_exam') {
      if (providerCfg.enableCustomMock === false) {
        throw new HttpsError(
          'failed-precondition',
          'AI Custom Mock Generation is currently paused by the administrator.'
        );
      }
      const drillKind = String(data.drillKind || (data.isWeaknessDrill ? 'weakness' : 'custom')).toLowerCase();
      const subject = String(data.subject || 'General Study').trim();
      const level = String(data.level || 'Secondary / University').trim();
      const difficulty = String(data.difficulty || 'medium').trim().toLowerCase();
      const examLabel = String(
        data.examLabel ||
          (drillKind === 'weakness'
            ? 'Weakness Drill'
            : drillKind === 'syllabus'
              ? 'Syllabus Knowledge Test'
              : drillKind === 'parent_ai'
                ? 'Parent AI Practice Exam'
                : 'Custom Exam')
      ).trim();
      const singleFocus = data.focusTopic ? [String(data.focusTopic).trim()] : [];
      const topicsList = Array.isArray(data.topics)
        ? data.topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
        : singleFocus.filter(Boolean);
      const syllabusObjectives = Array.isArray(data.syllabusObjectives)
        ? data.syllabusObjectives.map((o) => String(o).trim()).filter(Boolean).slice(0, 18)
        : [];
      const noteText = String(data.noteText || '').trim().slice(0, 12000);
      const questionType = String(data.questionType || 'MCQ').toUpperCase(); // 'MCQ' | 'THEORY' | 'ALL'
      const count = Math.max(5, Math.min(30, Number(data.count || data.questionCount || 10)));

      if (topicsList.length === 0 && !noteText && !subject) {
        throw new HttpsError(
          'invalid-argument',
          'Provide a subject/topic or upload study notes to build a custom exam.'
        );
      }

      const mcqTarget =
        questionType === 'THEORY' ? 0 : questionType === 'ALL' ? Math.max(3, count - 2) : count;
      const theoryTarget = count - mcqTarget;

      const modeDescription =
        drillKind === 'weakness'
          ? 'Targeted Weakness & Learning Gap Remediation Drill'
          : drillKind === 'syllabus'
            ? 'Syllabus Coverage Knowledge Verification Test'
            : drillKind === 'parent_ai'
              ? 'Parent-Assigned Subject Mastery Assessment'
              : 'Custom Course / Topic / Note Exam Simulation';

      const prompt = `You are an expert ${examLabel} examiner building a rigorous ${count}-question exam for a ${level} student.
Subject / Course: ${subject}
Mode: ${modeDescription}
Difficulty: ${difficulty}
Focus Topics: ${topicsList.length > 0 ? topicsList.join(', ') : subject}
${syllabusObjectives.length > 0 ? `Syllabus Learning Objectives to Test:\n- ${syllabusObjectives.join('\n- ')}\n` : ''}Question Breakdown: ${mcqTarget} Objective MCQ question(s) and ${theoryTarget} Theory/Essay question(s).
${noteText ? `\nSOURCE LECTURE NOTES / MATERIAL:\n"""\n${noteText}\n"""\nGround questions strictly in these notes plus standard ${level} exam concepts.` : ''}

REQUIREMENTS:
1. Mix Direct conceptual questions and Applied/Scenario exam-twist questions. Distribute evenly across the Focus Topics.
2. For Objective MCQs (SOLVE-FIRST VALUE-ANCHORED — ZERO LETTER ERRORS):
   - Set "type": "mcq".
   - FIRST write "solutionSteps" solving the question completely from start to finish and explicitly verifying the final value/fact.
   - THEN set "correctOptionText" to the EXACT single right answer text matching your solved result (WITHOUT any "A. "/"B. " prefix).
   - THEN set "distractors" to an array of EXACTLY 3 plausible but unmistakably WRONG option strings (all distinct from "correctOptionText" and from each other, WITHOUT "A. "/"B. " prefixes).
   - Also provide a crisp student-facing "explanation".
3. For Theory questions: set "type": "theory", "options": [], and put the concise Marking Scheme inside "correctAnswer" and "explanation".
4. Include a clear "topic" tag on every question. Use KaTeX LaTeX ($...$) ONLY for mathematical/scientific formulas — for currency/money problems default to Nigerian Naira (₦) and NEVER wrap plain dollar currency amounts like $200 inside $...$ math delimiters.

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "questions": [
    {
      "id": "cq_1",
      "type": "mcq",
      "topic": "Specific Topic Name",
      "question": "Clear exam question",
      "solutionSteps": "Step 1: ... Step 2: ... Verified final answer = ...",
      "correctOptionText": "Exact right answer value",
      "distractors": ["Wrong option 1", "Wrong option 2", "Wrong option 3"],
      "explanation": "Step-by-step solution + key exam rule"
    }
  ]
}`;

      const raw = await callLLMGeneric(
        { ...providerCfg, temperature: 0.35, maxTokens: 4200 },
        [
          { role: 'system', content: 'You are an expert exam writer. Solve every question accurately before constructing options. Output strictly valid JSON only.' },
          { role: 'user', content: prompt },
        ]
      );

      let parsed;
      try {
        parsed = cleanAndParseJson(raw);
      } catch (err) {
        throw new HttpsError('internal', `Could not generate custom exam: ${err.message}`);
      }

      const rawQs = Array.isArray(parsed.questions) ? parsed.questions : [];
      const assembled = rawQs
        .filter((q) => q && String(q.question || '').trim())
        .slice(0, count)
        .map((q, idx) => {
          const isTheory =
            String(q.type || '').toLowerCase() === 'theory' ||
            (!q.correctOptionText && (!Array.isArray(q.options) || q.options.length < 2));
          if (isTheory) {
            return {
              id: String(q.id || `cq_${Date.now()}_${idx + 1}`),
              questionNumber: idx + 1,
              type: 'theory',
              topic: String(q.topic || topicsList[0] || subject).trim(),
              year: String(new Date().getFullYear()),
              question: String(q.question).trim(),
              options: [],
              correctAnswer: String(q.correctAnswer || q.explanation || '').trim(),
              explanation: String(q.explanation || q.solutionSteps || '').trim(),
            };
          }
          const mcq = assembleVerifiedMcq(q, { maxOptions: 4, shuffle: true });
          if (!mcq) return null;
          return {
            id: String(q.id || `cq_${Date.now()}_${idx + 1}`),
            questionNumber: idx + 1,
            type: 'mcq',
            topic: String(q.topic || topicsList[0] || subject).trim(),
            year: String(new Date().getFullYear()),
            question: mcq.question,
            options: mcq.options,
            correctAnswer: mcq.correctAnswer,
            explanation: mcq.explanation,
          };
        })
        .filter(Boolean);

      const { questions: verifiedQuestions } = await verifyMcqBatchBlindly({
        questions: assembled,
        providerCfg,
        subject,
        examLabel,
        callLLMGeneric,
      });

      const questions = verifiedQuestions.map((q, idx) => ({
        ...q,
        questionNumber: idx + 1,
      }));

      if (questions.length === 0) {
        throw new HttpsError('internal', 'No valid exam questions were generated. Please retry.');
      }

      return {
        ok: true,
        examLabel,
        subject,
        questions,
      };
    }

    // ---------------- 5. PARSE UPLOADED SCHOOL / PARENT EXAM PAPER ----------------
    if (action === 'parse_exam_paper') {
      const rawText = String(data.rawText || '').trim().slice(0, 18000);
      const subject = String(data.subject || 'General').trim();
      const term = String(data.term || '').trim();
      const category = String(data.category || 'mock').trim();

      if (!rawText || rawText.length < 20) {
        throw new HttpsError(
          'invalid-argument',
          'Provide exam paper text (or upload a document) with at least one question.'
        );
      }

      const prompt = `You are Akeko+ Exam Parser. Convert the uploaded ${subject} (${term || category}) exam paper into clean structured JSON questions (up to 40 questions).

RAW EXAM PAPER TEXT:
"""
${rawText}
"""

RULES:
1. Extract EVERY distinct exam question faithfully. Preserve formulas using KaTeX ($...$).
2. For MCQ questions: set "type": "mcq", extract options WITHOUT leading "A. "/"B. " letters, infer or preserve the correct letter ("A"-"D") in "correctAnswer", and write a brief accurate "explanation".
3. For Theory/Essay questions: set "type": "theory", "options": [], put the expected marking guide in "correctAnswer" and "explanation".
4. Infer a concise academic "topic" tag for each question (never just "General" unless unclassifiable).

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "questions": [
    {
      "id": "q_1",
      "type": "mcq",
      "topic": "Topic Name",
      "question": "Question text",
      "options": ["Opt 1", "Opt 2", "Opt 3", "Opt 4"],
      "correctAnswer": "A",
      "explanation": "Concise solution"
    }
  ]
}`;

      const raw = await callLLMGeneric(
        { ...providerCfg, temperature: 0.2, maxTokens: 4500 },
        [
          { role: 'system', content: 'You are an accurate academic exam parser. Return strictly valid JSON.' },
          { role: 'user', content: prompt },
        ]
      );

      let parsed;
      try {
        parsed = cleanAndParseJson(raw);
      } catch (err) {
        throw new HttpsError('internal', `Could not parse exam paper: ${err.message}`);
      }

      const rawQs = Array.isArray(parsed.questions) ? parsed.questions : [];
      const questions = rawQs
        .filter((q) => q && String(q.question || '').trim())
        .slice(0, 40)
        .map((q, idx) => {
          const isTheory =
            String(q.type || '').toLowerCase() === 'theory' ||
            !Array.isArray(q.options) ||
            q.options.length < 2;
          const cleanOpts = isTheory
            ? []
            : q.options.slice(0, 5).map((o) => stripOptionLetter(o));
          let ans = String(q.correctAnswer || '').trim();
          const expText = String(q.explanation || '').trim();
          if (!isTheory) {
            // Never silently default to 'A' — match option text or explicit letter only
            ans = matchAnswerToOptionLetter(ans, cleanOpts) || '';
            const check = detectExplanationAnswerMismatch({
              options: cleanOpts,
              claimedLetter: ans,
              explanation: expText,
            });
            if (check.mismatch && check.suggestedLetter) {
              ans = check.suggestedLetter;
            }
          }
          return {
            id: String(q.id || `bank_q_${Date.now()}_${idx + 1}`),
            questionNumber: idx + 1,
            type: isTheory ? 'theory' : 'mcq',
            topic: String(q.topic || subject).trim(),
            year: term || String(new Date().getFullYear()),
            question: String(q.question).trim(),
            options: cleanOpts,
            correctAnswer: ans,
            explanation: expText,
          };
        });

      if (questions.length === 0) {
        throw new HttpsError(
          'invalid-argument',
          'No valid questions could be extracted. Check your file or paste numbered questions.'
        );
      }

      return { ok: true, questions };
    }

    // ---------------- 6. AUTO-DETECT SUBJECT & TEACHABLE TOPIC FOR EMBEDDED AI TUTOR ----------------
    if (action === 'detect_topic') {
      const question = String(data.question || '').trim();
      const subjectHint = String(data.subject || '').trim();
      const topicHint = String(data.topic || '').trim();
      const options = Array.isArray(data.options) ? data.options.slice(0, 5) : [];

      if (!question) {
        throw new HttpsError('invalid-argument', 'question is required for detect_topic.');
      }

      const fallbackSubject = subjectHint || 'General Studies';
      const isGenericTopic =
        !topicHint ||
        ['general', 'misc', 'miscellaneous', 'unknown', 'past question'].includes(
          topicHint.toLowerCase()
        ) ||
        topicHint.toLowerCase() === fallbackSubject.toLowerCase();

      try {
        const prompt = `You are Akeko+ Curriculum Classifier. Identify the exact academic Subject and specific, teachable Curriculum Topic for this exam question so an AI Tutor can build a focused Study Outline for the student.

Exam Subject Hint: ${fallbackSubject}
Existing Topic Tag: ${topicHint || 'None'}
Question: ${question}
${options.length > 0 ? `Options:\n${options.map((o, i) => `${String.fromCharCode(65 + i)}. ${stripOptionLetter(o)}`).join('\n')}` : ''}

RULES:
1. Keep "subject" clean and standard (e.g. "Data Processing", "Physics", "Chemistry", "Biology", "Mathematics", "Literature-in-English"). Prefer "${fallbackSubject}" unless clearly mismatched.
2. Make "topic" specific and curriculum-accurate (3 to 7 words, e.g. "Correlation Coefficient & Data Interpretation", NOT vague like "General" or "Questions").
3. Include a 1-sentence "focusNote" summarizing what the AI Tutor will teach in the Study Outline.

Return EXCLUSIVELY valid JSON:
{
  "subject": "Standard Subject Name",
  "topic": "Specific Curriculum Topic Title",
  "focusNote": "1 concise sentence describing what this study session will cover."
}`;

        const raw = await callLLMGeneric(
          { ...providerCfg, temperature: 0.2, maxTokens: 260 },
          [
            { role: 'system', content: 'Return strictly valid JSON only.' },
            { role: 'user', content: prompt },
          ]
        );
        const parsed = cleanAndParseJson(raw);
        return {
          ok: true,
          subject: String(parsed.subject || fallbackSubject).trim(),
          topic: String(
            parsed.topic || (!isGenericTopic ? topicHint : `${fallbackSubject} Core Concepts`)
          ).trim(),
          focusNote: String(
            parsed.focusNote ||
              'Akeko AI will build a structured Study Outline around this question topic and guide you step-by-step.'
          ).trim(),
        };
      } catch (_) {
        return {
          ok: true,
          subject: fallbackSubject,
          topic: !isGenericTopic ? topicHint : `${fallbackSubject} Key Concepts`,
          focusNote:
            'Akeko AI will build a structured Study Outline around this question topic and guide you step-by-step.',
        };
      }
    }

    // ---------------- 7. PRACTICE ANSWER CHECK & 1-RETRY FEEDBACK (MULTIMODAL + CHAIN CONTEXT) ----------------
    if (action === 'check_practice_answer') {
      const question = String(data.question || '').trim();
      const subject = String(data.subject || 'General').trim();
      const examType = String(data.examType || '').trim();
      const questionDocId = String(data.questionDocId || '').trim();
      const topic = String(data.topic || subject).trim();
      const options = Array.isArray(data.options)
        ? data.options.slice(0, 5).map((o) => stripOptionLetter(o))
        : [];
      const chosenLetter =
        resolveOptionalAnswerKey(data.chosenLetter, options, false) ||
        String(data.chosenLetter || '').trim().toUpperCase().charAt(0);
      let correctLetter = resolveOptionalAnswerKey(data.correctLetter, options, false) || '';
      const attemptNumber = Math.max(1, Number(data.attemptNumber || 1));
      let officialExplanation = String(data.explanation || '').trim();

      const mediaUrl = String(data.imageUrl || data.mediaUrl || data.image_url || data.media_url || '').trim();
      const instruction = String(data.instruction || data.context || '').trim();
      const passage = String(data.passage || data.passage_text || '').trim();
      const stimulusId = String(data.stimulusId || data.stimulus_id || '').trim() || null;
      const contextBlock = formatQuestionContextBlock({
        passage,
        instruction,
        mediaUrl,
        stimulusTitle: data.stimulusTitle,
        stimulusType: data.stimulusType,
        questionNumber: data.questionNumber,
        precedingChain: data.precedingChain,
      });

      if (!question || !chosenLetter) {
        throw new HttpsError(
          'invalid-argument',
          'question and chosenLetter are required.'
        );
      }

      // Contradiction Guard: if the supplied correctLetter contradicts the question's own
      // explanation (e.g. claimed "A: $400" while explanation proves "$450" = option B),
      // invalidate the stale key and let the independent multimodal verifier resolve the truth!
      if (correctLetter && officialExplanation && options.length >= 2) {
        const contradiction = detectExplanationAnswerMismatch({
          options,
          claimedLetter: correctLetter,
          explanation: officialExplanation,
        });
        if (contradiction.mismatch) {
          console.warn(
            `[ExamPrepAssistant] check_practice_answer caught contradiction (${contradiction.reason}). Triggering independent AI resolution.`
          );
          correctLetter = '';
        }
      }

      // Answer-Key-Free Past Question Resolution (or Contradiction Recovery):
      // Deduce the verified answer key using ALL preceding context (diagram vision, table, passage/cloze, chain siblings)
      let newlyResolvedTopic = '';
      if (!correctLetter && options.length >= 2) {
        try {
          const solvePrompt = `You are a verified ${examType || ''} ${subject} (${topic}) chief examiner.
Carefully use ALL preceding context (attached diagram/graph/circuit, data table, chemical equation, comprehension/cloze passage, and earlier chained questions) to solve the question FIRST and identify the single factually accurate option (A-${String.fromCharCode(64 + options.length)}).
${contextBlock ? `\n=== PRECEDING CONTEXT ===\n${contextBlock}\n=========================\n` : ''}
Question: ${question}
Options:
${options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')}

Return ONLY valid JSON:
{"solvedValue": "Exact final calculated value or concept", "correctOptionText": "Exact text of matching option without A./B. prefix", "correctLetter": "A", "topic": "Specific 2-5 word topic", "explanation": "Concise 1-2 sentence academic solution"}`;

          const solveMsg = buildMultimodalUserMessage(solvePrompt, mediaUrl ? [mediaUrl] : []);
          const solveRaw = await callLLMGeneric(
            { ...providerCfg, temperature: 0.0, maxTokens: 320 },
            [
              { role: 'system', content: 'Output strictly valid JSON only.' },
              solveMsg,
            ]
          );
          const solved = cleanAndParseJson(solveRaw);
          const cand =
            matchAnswerToOptionLetter(solved.correctOptionText, options) ||
            matchAnswerToOptionLetter(solved.solvedValue, options) ||
            resolveOptionalAnswerKey(solved.correctLetter, options, false);
          if (cand) {
            correctLetter = cand;
            if (solved.explanation) {
              officialExplanation = String(solved.explanation).trim();
            }
            if (solved.topic && String(solved.topic).trim().toLowerCase() !== 'general') {
              newlyResolvedTopic = String(solved.topic).trim();
            }

            // Persist invalidation-safe AI resolution cache to past_questions when coordinates exist
            if (
              examType &&
              subject &&
              questionDocId &&
              !['CUSTOM', 'DRILL', 'SYLLABUS', 'ASSIGNED'].includes(examType.toUpperCase()) &&
              !questionDocId.startsWith('q-') &&
              !questionDocId.startsWith('cq_')
            ) {
              const ctxHash = computeContextHash({
                question_text: question,
                options,
                instruction,
                passage,
                media_url: mediaUrl,
                stimulus_id: stimulusId,
                sub_questions: [],
              });
              db.collection('past_questions')
                .doc(examType)
                .collection(subject)
                .doc(questionDocId)
                .update({
                  ai_resolved_answer: correctLetter,
                  ...(officialExplanation ? { ai_explanation: officialExplanation } : {}),
                  ...(newlyResolvedTopic ? { ai_topic: newlyResolvedTopic } : {}),
                  ai_context_hash: ctxHash,
                  ai_evaluated_at: admin.firestore.FieldValue.serverTimestamp(),
                })
                .catch(() => {});
            }
          }
        } catch (solveErr) {
          console.warn('[ExamPrepAssistant] On-the-fly context answer key resolve failed:', solveErr.message);
        }
      }

      if (!correctLetter) {
        return {
          ok: true,
          isCorrect: false,
          canRetry: attemptNumber === 1,
          attemptNumber,
          resolvedCorrectLetter: '',
          headline: attemptNumber === 1 ? 'Let us double-check that choice' : 'Answer Recorded',
          comment:
            officialExplanation ||
            'Could not verify the official answer key for this question right now. Review the options carefully or tap Study Topic with AI Tutor.',
        };
      }

      const isCorrect = chosenLetter === correctLetter;
      const canRetry = !isCorrect && attemptNumber === 1;
      const chosenIdx = chosenLetter.charCodeAt(0) - 65;
      const correctIdx = correctLetter.charCodeAt(0) - 65;
      const chosenText = options[chosenIdx] || chosenLetter;
      const correctText = options[correctIdx] || correctLetter;
      const effectiveTopic = newlyResolvedTopic || topic;

      let headline = isCorrect
        ? attemptNumber === 1
          ? 'Spot On! Correct on First Try'
          : 'Great Recovery! Correct on Retry'
        : canRetry
          ? 'Not Quite Right — You Have 1 Retry!'
          : `Incorrect — Correct Answer is ${correctLetter}`;

      // Deterministic fallback comment if LLM fails
      let comment = isCorrect
        ? officialExplanation ||
          `**${chosenLetter} (${chosenText})** is right because it directly satisfies the core rule in ${effectiveTopic}.`
        : canRetry
          ? `Option **${chosenLetter} (${chosenText})** isn't quite right for this question. Think carefully about the key relationship in **${effectiveTopic}** and try one more time!`
          : `Option **${chosenLetter}** is not right here. The correct choice is **${correctLetter} (${correctText})**.${officialExplanation ? `\n\n${officialExplanation}` : ''}`;

      try {
        const ctxPrefix = contextBlock ? `${contextBlock}\n\n` : '';
        const prompt = canRetry
          ? `You are Akeko+ Practice Coach giving instant feedback on a student's FIRST attempt (wrong) in ${subject} (${effectiveTopic}).
${ctxPrefix}Question: ${question}
Options:
${options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')}
Student Picked: ${chosenLetter} (${chosenText}) — INCORRECT.

STRICT NO-SPOILER RULES (Student gets 1 retry!):
1. DO NOT reveal that ${correctLetter} is the correct answer, and DO NOT name or quote the correct option!
2. In 2-3 friendly, clear sentences (under 80 words):
   - Explain gently WHY option ${chosenLetter} ("${chosenText}") does not match the question/diagram/table/passage.
   - Give one sharp guiding clue from the context so the student can figure out the right option on their 1 retry.
3. Use KaTeX ($...$) for any math/formulas.`
          : isCorrect
            ? `You are Akeko+ Practice Coach praising and reinforcing a student's CORRECT answer (${attemptNumber === 1 ? '1st try' : '2nd try'}) in ${subject} (${effectiveTopic}).
${ctxPrefix}Question: ${question}
Correct Option Picked: ${chosenLetter} (${chosenText})
${officialExplanation ? `Verified Notes: ${officialExplanation}` : ''}

RULES:
1. In 2-3 crisp, encouraging sentences (under 85 words), confirm WHY **${chosenLetter} (${chosenText})** is right based on the concept/context and highlight the key exam takeaway.
2. Use KaTeX ($...$) for any math/formulas.`
            : `You are Akeko+ Practice Coach explaining the final answer after the student used their retry and missed in ${subject} (${effectiveTopic}).
${ctxPrefix}Question: ${question}
Student's 2nd Try: ${chosenLetter} (${chosenText}) — INCORRECT.
Correct Answer: ${correctLetter} (${correctText})
${officialExplanation ? `Verified Notes: ${officialExplanation}` : ''}

RULES:
1. In 3 clear, supportive sentences (under 95 words):
   - Briefly clarify why **${chosenLetter} (${chosenText})** doesn't fit.
   - Clearly explain why **${correctLetter} (${correctText})** is the correct answer using the passage/diagram/table/rule.
2. Use KaTeX ($...$) for any math/formulas.`;

        const feedbackMsg = buildMultimodalUserMessage(prompt, mediaUrl ? [mediaUrl] : []);
        const llmText = String(
          (await callLLMGeneric({ ...providerCfg, temperature: 0.35, maxTokens: 300 }, [
            {
              role: 'system',
              content:
                'Give concise, encouraging, pedagogically sharp exam practice feedback in Markdown.',
            },
            feedbackMsg,
          ])) || ''
        ).trim();

        if (llmText) {
          comment = llmText;
        }
      } catch (err) {
        console.warn('[ExamPrepAssistant] check_practice_answer fallback used:', err.message);
      }

      return {
        ok: true,
        isCorrect,
        canRetry,
        attemptNumber,
        resolvedCorrectLetter: correctLetter,
        resolvedExplanation: officialExplanation || comment,
        resolvedTopic: effectiveTopic,
        headline,
        comment,
      };
    }

    // ---------------- 8. MULTI-PART RUBRIC THEORY GRADING (+ VISION DIAGRAMS, TABLES & HANDWRITTEN OCR) ----------------
    if (action === 'grade_theory_rubric') {
      return await gradeSingleTheoryRubric(providerCfg, data);
    }

    // ---------------- 8B. BATCH THEORY RUBRIC GRADING (AUTO-RUN ON FINAL EXAM SUBMIT) ----------------
    if (action === 'grade_theory_batch') {
      const subject = String(data.subject || 'General').trim();
      const examType = String(data.examType || 'Theory').trim();
      const items = Array.isArray(data.items) ? data.items.slice(0, 25) : [];

      if (items.length === 0) {
        return { ok: true, results: {}, weaknesses: [] };
      }

      const results = {};
      const allWeaknesses = new Set();
      const concurrency = 3;
      let cursor = 0;

      const worker = async () => {
        while (cursor < items.length) {
          const currentIdx = cursor++;
          const item = items[currentIdx];
          const itemId = String(item?.id || `q_${currentIdx}`);
          try {
            const evalRes = await gradeSingleTheoryRubric(providerCfg, {
              ...item,
              subject: item?.subject || subject,
              examType: item?.examType || examType,
            });
            results[itemId] = evalRes;
            if (Array.isArray(evalRes.weaknesses)) {
              evalRes.weaknesses.forEach((w) => allWeaknesses.add(w));
            }
          } catch (itemErr) {
            console.warn(`[ExamPrepAssistant] grade_theory_batch failed for ${itemId}:`, itemErr.message);
            const fallbackMax =
              Array.isArray(item?.subQuestions) && item.subQuestions.length > 0
                ? item.subQuestions.reduce(
                    (sum, sq) => sum + Math.max(1, Number(sq.maxMarks || sq.max_marks || 5)),
                    0
                  )
                : Math.max(1, Number(item?.maxMarks || 10));
            results[itemId] = {
              ok: false,
              is_correct: false,
              totalAwarded: 0,
              totalMax: fallbackMax,
              percentage: 0,
              parts: [],
              weaknesses: [],
              overallRemark: 'Automatic grading timed out for this question. You can retry grading individually.',
              explanation: 'Automatic grading timed out for this question.',
              correct_answer: '',
            };
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
      );

      return {
        ok: true,
        results,
        weaknesses: Array.from(allWeaknesses).slice(0, 12),
      };
    }

    // ---------------- 9. ADAPTIVE DIAGNOSTIC PLACEMENT QUESTION GENERATOR ----------------
    if (action === 'adaptive_diagnostic_step') {
      const subject = String(data.subject || 'Mathematics').trim();
      // Strip academic stream labels like "(Science)" or "(Art)" so e.g. "SS3 (Science)" never hijacks "English"!
      const rawLevel = String(data.level || 'Secondary').trim();
      const cleanLevel = rawLevel.replace(/\([^)]*\)/g, '').trim() || 'Secondary';
      const history = Array.isArray(data.history) ? data.history.slice(-15) : [];

      // Adaptive difficulty ladder: escalate on correct, step down on wrong
      let difficulty = 'medium';
      if (history.length > 0) {
        const last = history[history.length - 1];
        const prevDiff = String(last?.difficulty || 'medium').toLowerCase();
        if (last?.isCorrect) {
          difficulty = prevDiff === 'easy' ? 'medium' : 'hard';
        } else {
          difficulty = prevDiff === 'hard' ? 'medium' : 'easy';
        }
      }

      const coveredTopics = history.map((h) => String(h.topic || '')).filter(Boolean);
      const subLower = subject.toLowerCase();
      const isQuantStem = /math|physic|chem|stat|calc|engin|econ|account|further/.test(subLower);
      const isNonBioScience =
        /english|literature|government|history|civic|commerce|crk|irk|crs|irs|yoruba|igbo|hausa|french|social|business|economics|accounting|marketing/.test(
          subLower
        );

      let domainHint = `Strictly stay within authentic ${subject} curriculum topics.`;
      if (subLower.includes('english') && !subLower.includes('literature')) {
        domainHint =
          'Strictly test English Language curriculum skills: Lexis & Structure, Concord / Subject-Verb Agreement, Nearest in Meaning (Synonyms), Opposite in Meaning (Antonyms), Idioms & Figurative Expressions, Sentence Interpretation, Register, or Oral English (Vowel/Consonant sounds & Emphatic Stress). NEVER ask science, biology, or math questions.';
      } else if (subLower.includes('literature')) {
        domainHint =
          'Strictly test Literature in English: literary devices, figures of speech, unseen poetry/prose appreciation, drama elements, and African/non-African literary terms.';
      }

      const buildDiagPrompt = (extraStrict = false) => `You are an expert ${subject} Chief Examiner conducting an Adaptive Diagnostic Placement Test.
TARGET SUBJECT (STRICT LOCK): ${subject}
STUDENT GRADE LEVEL: ${cleanLevel}
QUESTION NUMBER: ${history.length + 1} of 8
TARGET DIFFICULTY: ${difficulty.toUpperCase()}
DOMAIN REQUIREMENT: ${domainHint}
ALREADY TESTED TOPICS (choose a DIFFERENT topic strictly inside ${subject}): ${coveredTopics.join(', ') || 'None yet'}.
${extraStrict ? `\nCRITICAL CORRECTION: Your previous draft went off-subject! The question MUST be 100% about ${subject} ONLY. Any question about Biology, Photosynthesis, Physics, or another subject is STRICTLY FORBIDDEN.` : ''}

Generate ONE authentic ${subject} Objective MCQ question at ${difficulty} difficulty using SOLVE-FIRST value-anchored construction:
- FIRST solve the question in "solutionSteps" and verify the exact answer,
- THEN set "correctOptionText" to the single exact right answer (NO "A."/"B." prefix),
- THEN set "distractors" to EXACTLY 3 distinct wrong option strings (NO "A."/"B." prefix),
- specific ${subject} curriculum "topic",
- concise "explanation".
${isQuantStem ? 'Use KaTeX ($...$) ONLY for math/chemical formulas — use ₦ for currency and NEVER wrap plain dollar amounts inside $...$.' : 'Write clear, plain exam prose without unnecessary LaTeX.'}

Return EXCLUSIVELY valid JSON:
{
  "question": {
    "id": "diag_${Date.now()}",
    "subject": "${subject}",
    "type": "mcq",
    "difficulty": "${difficulty}",
    "topic": "Specific ${subject} Topic",
    "question": "${subject} question text",
    "solutionSteps": "Worked derivation proving the exact answer",
    "correctOptionText": "Exact right answer",
    "distractors": ["Wrong 1", "Wrong 2", "Wrong 3"],
    "explanation": "Concise explanation"
  }
}`;

      const runDiagLlm = async (extraStrict) => {
        const raw = await callLLMGeneric(
          { ...providerCfg, temperature: extraStrict ? 0.2 : 0.35, maxTokens: 650 },
          [
            {
              role: 'system',
              content: `You are strictly a ${subject} examiner. Solve before constructing options. Output ONLY valid JSON containing a ${subject} multiple-choice question. Never switch to another subject.`,
            },
            { role: 'user', content: buildDiagPrompt(extraStrict) },
          ]
        );
        const parsed = cleanAndParseJson(raw);
        return parsed.question || parsed;
      };

      let q = await runDiagLlm(false);
      // Guardrail: if a non-science subject drifted into obvious Biology/Physics/Chemistry content, regenerate once!
      const combinedText = `${q.topic || ''} ${q.question || ''}`.toLowerCase();
      if (
        isNonBioScience &&
        /photosynthesis|chlorophyll|mitochondri|ribosome|osmosis|cell membrane|newton'?s law|velocity|acceleration|molarity|covalent|electrolysis|periodic table/.test(
          combinedText
        )
      ) {
        console.warn(
          `[ExamPrepAssistant] Adaptive diagnostic drifted off-subject for "${subject}" ("${q.topic}"). Retrying strictly.`
        );
        q = await runDiagLlm(true);
      }

      const assembledDiag = assembleVerifiedMcq(q, { maxOptions: 4, shuffle: true });
      if (!assembledDiag) {
        throw new HttpsError('internal', 'Could not generate a valid diagnostic question. Please retry.');
      }

      const diagItem = {
        id: String(q.id || `diag_${Date.now()}`),
        subject,
        questionNumber: history.length + 1,
        type: 'mcq',
        difficulty,
        topic: String(q.topic || subject).trim(),
        year: String(new Date().getFullYear()),
        question: assembledDiag.question,
        options: assembledDiag.options,
        correctAnswer: assembledDiag.correctAnswer,
        explanation: assembledDiag.explanation,
      };

      const { questions: verifiedDiag } = await verifyMcqBatchBlindly({
        questions: [diagItem],
        providerCfg,
        subject,
        examLabel: 'Adaptive Diagnostic',
        callLLMGeneric,
      });

      return {
        ok: true,
        difficulty,
        question: verifiedDiag[0] || diagItem,
      };
    }

    // ---------------- 10. AI STAGING VERIFIER & TOPIC TAGGER (Admin/School/Sponsor Upload) ----------------
    if (action === 'verify_and_tag_batch') {
      const subject = String(data.subject || 'General').trim();
      const rawQuestions = Array.isArray(data.questions) ? data.questions.slice(0, 25) : [];
      if (rawQuestions.length === 0) {
        throw new HttpsError('invalid-argument', 'Provide at least one staged question to verify.');
      }

      const prompt = `You are Akeko+ Quality Assurance Chief Examiner for ${subject}.
Review the staged exam questions below. For EACH question:
1. Replace vague topics ("General", empty) with a specific authentic syllabus topic name.
2. If "correctAnswer" is blank/missing for an MCQ, solve and fill the verified letter ("A"-"D").
3. If "explanation" is blank, write a concise 1–2 sentence solution.

Staged Questions:
${JSON.stringify(
  rawQuestions.map((q, i) => ({
    idx: i,
    type: q.type,
    topic: q.topic || '',
    question: String(q.question || '').slice(0, 300),
    options: Array.isArray(q.options) ? q.options.slice(0, 4) : [],
    correctAnswer: q.correctAnswer || '',
    explanation: q.explanation || '',
  }))
)}

Return EXCLUSIVELY valid JSON:
{
  "updates": [
    { "idx": 0, "topic": "Specific Topic", "correctAnswer": "B", "explanation": "Concise solution" }
  ]
}`;

      const raw = await callLLMGeneric(
        { ...providerCfg, temperature: 0.2, maxTokens: 3200 },
        [
          { role: 'system', content: 'Output strictly valid JSON only.' },
          { role: 'user', content: prompt },
        ]
      );
      const parsed = cleanAndParseJson(raw);
      const updates = Array.isArray(parsed.updates) ? parsed.updates : [];
      const enriched = rawQuestions.map((q, i) => {
        const u = updates.find((item) => Number(item.idx) === i);
        if (!u) return q;
        return {
          ...q,
          topic: String(u.topic || q.topic || subject).trim(),
          correctAnswer: String(q.correctAnswer || u.correctAnswer || '').trim(),
          explanation: String(q.explanation || u.explanation || '').trim(),
        };
      });

      return { ok: true, questions: enriched };
    }

    // ---------------- 11. GROUP-AWARE BATCH EXAM GRADER (Timed CBT, JAMB /400 Marathon & Admin AI Preview) ----------------
    if (action === 'evaluate_exam_batch') {
      const examType = String(data.examType || 'CBT').trim();
      const defaultSubject = String(data.subject || 'General').trim();
      const rawItems = Array.isArray(data.items) ? data.items.slice(0, 200) : [];
      const persistCache = data.persistCache !== false;

      if (rawItems.length === 0) {
        throw new HttpsError('invalid-argument', 'items array is required for evaluate_exam_batch.');
      }

      const { results, resolvedByAiCount } = await evaluateExamBatchWithContext({
        db,
        providerCfg,
        examType,
        defaultSubject,
        items: rawItems,
        persistCache,
      });

      // Compute aggregate & per-subject summaries (ready for both single-subject CBT and 4-subject JAMB /400 Marathon)
      const bySubject = new Map();
      let totalCorrect = 0;
      for (const r of results) {
        if (r.isCorrect) totalCorrect += 1;
        if (!bySubject.has(r.subject)) {
          bySubject.set(r.subject, { subject: r.subject, correct: 0, total: 0, scaled100: 0 });
        }
        const entry = bySubject.get(r.subject);
        entry.total += 1;
        if (r.isCorrect) entry.correct += 1;
      }

      const perSubject = Array.from(bySubject.values()).map((s) => ({
        ...s,
        scaled100: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
      }));
      const utmeScore400 = perSubject.reduce((sum, s) => sum + s.scaled100, 0);
      const totalQuestions = results.length;
      const scorePercent = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

      return {
        ok: true,
        results,
        resolvedByAiCount,
        summary: {
          totalCorrect,
          totalQuestions,
          scorePercent,
          utmeScore400,
          perSubject,
        },
      };
    }

    // ---------------- 12. STUDENT QUESTION / ANSWER ERROR REPORT + INSTANT BLIND RE-CHECK ----------------
    if (action === 'report_question_error') {
      const question = String(data.question || '').trim();
      if (!question) {
        throw new HttpsError('invalid-argument', 'question is required to report an issue.');
      }
      const subject = String(data.subject || 'General').trim();
      const examType = String(data.examType || 'CBT').trim();
      const topic = String(data.topic || subject).trim();
      const questionDocId = String(data.questionDocId || '').trim();
      const options = Array.isArray(data.options)
        ? data.options.slice(0, 5).map((o) => stripOptionLetter(o))
        : [];
      const claimedCorrectAnswer = String(data.claimedCorrectAnswer || '').trim().toUpperCase();
      const studentAnswer = String(data.studentAnswer || '').trim().toUpperCase();
      const explanation = String(data.explanation || '').trim();
      const studentNote = String(data.studentNote || '').trim().slice(0, 600);
      const mediaUrl = String(data.imageUrl || data.mediaUrl || '').trim();

      let aiAudit = null;
      if (options.length >= 2) {
        try {
          const auditPrompt = `You are a Chief Examiner auditing a student-reported answer key dispute for ${examType} ${subject} (${topic}).
Solve the question independently from first principles. Do NOT assume the existing answer key is right.

Question: ${question}
Options:
${options.map((o, i) => `${OPTION_LETTERS[i]}. ${o}`).join('\n')}

Return ONLY valid JSON:
{"solvedValue": "Exact final answer", "verifiedOptionText": "Exact text of the right option without A./B. prefix", "verifiedLetter": "A", "briefProof": "1-2 concise sentences proving the right option"}`;

          const auditMsg = buildMultimodalUserMessage(auditPrompt, mediaUrl ? [mediaUrl] : []);
          const auditRaw = await callLLMGeneric(
            { ...providerCfg, temperature: 0.0, maxTokens: 320 },
            [
              { role: 'system', content: 'Output strictly valid JSON only.' },
              auditMsg,
            ]
          );
          const parsedAudit = cleanAndParseJson(auditRaw);
          const verifiedLetter =
            matchAnswerToOptionLetter(parsedAudit.verifiedOptionText, options) ||
            matchAnswerToOptionLetter(parsedAudit.solvedValue, options) ||
            matchAnswerToOptionLetter(parsedAudit.verifiedLetter, options) ||
            '';
          if (verifiedLetter) {
            const agreedWithKey =
              Boolean(claimedCorrectAnswer) &&
              verifiedLetter === claimedCorrectAnswer.charAt(0);
            aiAudit = {
              verifiedLetter,
              agreedWithKey,
              briefProof: String(parsedAudit.briefProof || '').trim(),
            };
          }
        } catch (auditErr) {
          console.warn('[ExamPrepAssistant] report_question_error audit failed:', auditErr.message);
        }
      }

      const reportRef = await db.collection('question_error_reports').add({
        reporterUid: uid,
        examType,
        subject,
        topic,
        questionDocId: questionDocId || null,
        question,
        options,
        claimedCorrectAnswer: claimedCorrectAnswer || null,
        studentAnswer: studentAnswer || null,
        explanation: explanation || null,
        studentNote: studentNote || null,
        aiAudit,
        status: aiAudit && !aiAudit.agreedWithKey ? 'confirmed_mismatch' : 'open',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        reportId: reportRef.id,
        aiAudit,
      };
    }

    throw new HttpsError('invalid-argument', `Unsupported examPrepAssistant action: ${action}`);
  }
);

function sanitizeBankQuestions(rawQuestions, defaultSubject, defaultTerm) {
  if (!Array.isArray(rawQuestions)) return [];
  return rawQuestions
    .filter(
      (q) =>
        q &&
        (String(q.question || q.question_text || '').trim() ||
          Array.isArray(q.subQuestions || q.sub_questions || q.questions))
    )
    .slice(0, 80)
    .map((q, idx) => {
      const isTheory =
        String(q.type || '').toLowerCase() === 'theory' ||
        !Array.isArray(q.options) ||
        q.options.length < 2;
      const cleanOpts = isTheory
        ? []
        : q.options.slice(0, 5).map((o) => stripOptionLetter(o)).filter(Boolean);
      const resolvedAns =
        resolveOptionalAnswerKey(
          q.correctAnswer ?? q.correct_answer ?? q.answer,
          cleanOpts,
          isTheory
        ) || '';
      return {
        id: String(q.id || `q_${Date.now()}_${idx + 1}`),
        questionNumber: Number(q.questionNumber || q.question_number || idx + 1) || idx + 1,
        type: isTheory ? 'theory' : 'mcq',
        topic: String(q.topic || defaultSubject || 'General').trim(),
        year: String(q.year || defaultTerm || new Date().getFullYear()).trim(),
        question: String(q.question || q.question_text || '').trim(),
        options: cleanOpts,
        correctAnswer: resolvedAns,
        explanation: String(q.explanation || '').trim(),
        ...(q.instruction ? { instruction: String(q.instruction).trim() } : {}),
        ...(q.passage ? { passage: String(q.passage).trim() } : {}),
        ...(q.imageUrl || q.image_url || q.media_url
          ? { imageUrl: String(q.imageUrl || q.image_url || q.media_url).trim() }
          : {}),
        ...(q.stimulusId || q.stimulus_id
          ? { stimulusId: String(q.stimulusId || q.stimulus_id).trim() }
          : {}),
        ...(Array.isArray(q.subQuestions || q.sub_questions)
          ? { subQuestions: q.subQuestions || q.sub_questions }
          : {}),
      };
    });
}

async function verifyInstitutionStaffAccess(instId, uid) {
  const instRef = db.collection('institutions').doc(instId);
  const [instSnap, memberSnap, userSnap] = await Promise.all([
    instRef.get(),
    instRef.collection('members').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);
  if (!instSnap.exists) {
    throw new HttpsError('not-found', 'Institution not found.');
  }
  const instData = instSnap.data() || {};
  const memberData = memberSnap.exists ? memberSnap.data() : null;
  const userData = userSnap.data() || {};
  const role = String(userData.role || '').toLowerCase();
  const isAdmin = role === 'admin' || role === 'super_admin';
  const isOwner = instData.adminUid === uid;
  const isStaff =
    memberData &&
    memberData.status === 'active' &&
    ['institution_admin', 'teacher', 'counselor'].includes(String(memberData.role || ''));
  if (!isAdmin && !isOwner && !isStaff) {
    throw new HttpsError('permission-denied', 'Only institution staff can manage school exams.');
  }
  return { instRef, instData, userData };
}

/**
 * Saves an Institution Exam Question Bank (`institutions/{instId}/exam_banks/{bankId}`)
 * OR a Parent AI Exam Bank (`parent_exams/{bankId}`).
 */
exports.saveScopedExamBank = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const scope = String(data.scope || '').toLowerCase(); // 'institution' | 'parent'
    const title = String(data.title || '').trim();
    const subject = String(data.subject || '').trim();
    const term = String(data.term || 'First Term').trim();
    const category = String(data.category || 'mock').toLowerCase(); // 'past' | 'practice' | 'mock'
    const level = String(data.level || '').trim();
    const questions = sanitizeBankQuestions(data.questions, subject, term);

    if (!title || !subject || questions.length === 0) {
      throw new HttpsError(
        'invalid-argument',
        'Title, subject, and at least one valid question are required.'
      );
    }

    const qTypes = new Set(questions.map((q) => q.type));
    const questionFormat =
      qTypes.size > 1 ? 'all' : qTypes.has('theory') ? 'Theory' : 'MCQ';

    if (scope === 'institution') {
      const institutionId = String(data.institutionId || '').trim();
      if (!institutionId) {
        throw new HttpsError('invalid-argument', 'institutionId is required.');
      }
      const { instRef, instData, userData } = await verifyInstitutionStaffAccess(institutionId, uid);
      const bankRef = data.bankId
        ? instRef.collection('exam_banks').doc(String(data.bankId))
        : instRef.collection('exam_banks').doc();

      await bankRef.set(
        {
          institutionId,
          institutionName: instData.name || 'School',
          title,
          subject,
          term,
          category: ['past', 'practice', 'mock'].includes(category) ? category : 'mock',
          level,
          classId: data.classId ? String(data.classId) : 'all',
          questionFormat,
          questionCount: questions.length,
          questions,
          createdByUid: uid,
          createdByName: userData.fullName || userData.displayName || 'School Staff',
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { ok: true, bankId: bankRef.id, questionCount: questions.length };
    }

    if (scope === 'parent') {
      const userSnap = await db.collection('users').doc(uid).get();
      const userData = userSnap.data() || {};
      const role = String(userData.role || '').toLowerCase();
      if (!['parent', 'admin', 'super_admin'].includes(role)) {
        throw new HttpsError('permission-denied', 'Only parent accounts can save family exams.');
      }

      const linksSnap = await db
        .collection('parent_child_links')
        .where('parentUid', '==', uid)
        .get();
      const activeChildUids = linksSnap.docs
        .filter((d) => d.data()?.status === 'active')
        .map((d) => String(d.data().childUid));

      const requestedChildren = Array.isArray(data.childUids)
        ? data.childUids.map(String).filter((c) => activeChildUids.includes(c))
        : activeChildUids;
      const targetChildUids = requestedChildren.length > 0 ? requestedChildren : activeChildUids;

      const bankRef = data.bankId
        ? db.collection('parent_exams').doc(String(data.bankId))
        : db.collection('parent_exams').doc();

      await bankRef.set(
        {
          parentUid: uid,
          parentName: userData.fullName || userData.displayName || 'Parent',
          childUids: targetChildUids,
          title,
          subject,
          term: term || 'Parent Practice',
          category: 'practice',
          level,
          questionFormat,
          questionCount: questions.length,
          questions,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { ok: true, bankId: bankRef.id, questionCount: questions.length };
    }

    if (scope === 'sponsor') {
      const userSnap = await db.collection('users').doc(uid).get();
      const userData = userSnap.data() || {};
      const role = String(userData.role || '').toLowerCase();
      if (!['sponsor', 'admin', 'super_admin'].includes(role) && !userData.isSponsor) {
        throw new HttpsError('permission-denied', 'Only sponsor accounts can save sponsor exam banks.');
      }

      const bankRef = data.bankId
        ? db.collection('sponsor_exams').doc(String(data.bankId))
        : db.collection('sponsor_exams').doc();

      await bankRef.set(
        {
          sponsorUid: uid,
          sponsorName: userData.fullName || userData.displayName || 'Sponsor',
          beneficiaryUids: Array.isArray(data.beneficiaryUids) ? data.beneficiaryUids.map(String) : [],
          title,
          subject,
          term: term || 'Sponsor Assessment',
          category: ['past', 'practice', 'mock'].includes(category) ? category : 'mock',
          level,
          questionFormat,
          questionCount: questions.length,
          questions,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return { ok: true, bankId: bankRef.id, questionCount: questions.length };
    }

    throw new HttpsError('invalid-argument', 'scope must be "institution", "parent", or "sponsor".');
  }
);

/**
 * Publishes a windowed Scheduled Exam (`scheduled_exams/{id}`) from either an Institution
 * (whole school, specific class, OR individual student) or a Parent (specific child or all children),
 * and pushes persistent student notifications so it appears on Dashboard + Exam Prep Hub.
 */
exports.publishScheduledExam = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const sourceType = String(data.sourceType || '').toLowerCase(); // 'institution' | 'parent'
    const title = String(data.title || '').trim();
    const subject = String(data.subject || '').trim();
    const term = String(data.term || '').trim();
    const category = String(data.category || 'mock').toLowerCase();
    const pacingMode =
      String(data.pacingMode || 'timed_cbt').toLowerCase() === 'ai_assisted'
        ? 'ai_assisted'
        : 'timed_cbt';
    const allowAiTools =
      typeof data.allowAiTools === 'boolean'
        ? data.allowAiTools
        : pacingMode === 'ai_assisted';
    const durationMinutes = Math.max(5, Math.min(240, Number(data.durationMinutes || 30)));
    const examBoardSource = String(data.examBoardSource || '').trim(); // optional fallback if no custom bank
    const bankId = data.bankId ? String(data.bankId).trim() : null;

    if (!title || !subject) {
      throw new HttpsError('invalid-argument', 'Title and subject are required.');
    }

    const nowMs = Date.now();
    const fromMs = data.availableFromIso ? Date.parse(String(data.availableFromIso)) : nowMs;
    const untilMs = data.availableUntilIso
      ? Date.parse(String(data.availableUntilIso))
      : nowMs + 7 * 24 * 60 * 60 * 1000;
    const safeFromMs = Number.isFinite(fromMs) ? fromMs : nowMs;
    const safeUntilMs = Number.isFinite(untilMs) && untilMs > safeFromMs
      ? untilMs
      : safeFromMs + 24 * 60 * 60 * 1000;

    let sourceId = uid;
    let creatorName = 'Coordinator';
    let sourceLabel = 'Assigned Exam';
    let targetUids = [];
    let targetScope = String(data.targetScope || 'student').toLowerCase(); // 'all' | 'class' | 'student'
    let targetClassId = data.targetClassId ? String(data.targetClassId) : null;
    let targetClassName = data.targetClassName ? String(data.targetClassName) : null;
    let questions = sanitizeBankQuestions(data.questions, subject, term);

    if (sourceType === 'institution') {
      const institutionId = String(data.institutionId || '').trim();
      if (!institutionId) {
        throw new HttpsError('invalid-argument', 'institutionId is required.');
      }
      const { instRef, instData, userData } = await verifyInstitutionStaffAccess(institutionId, uid);
      sourceId = institutionId;
      creatorName = userData.fullName || userData.displayName || instData.adminName || 'School Staff';
      sourceLabel = instData.name || 'School';

      // Load questions from saved bankId if not passed inline
      if (questions.length === 0 && bankId) {
        const bankSnap = await instRef.collection('exam_banks').doc(bankId).get();
        if (bankSnap.exists) {
          questions = sanitizeBankQuestions(bankSnap.data()?.questions, subject, term);
        }
      }

      // Resolve target students (all / class / specific single student)
      const membersSnap = await instRef.collection('members').where('role', '==', 'student').get();
      const activeStudents = membersSnap.docs
        .map((d) => ({ uid: d.id, ...(d.data() || {}) }))
        .filter((m) => m.status !== 'removed');

      if (targetScope === 'student' && data.targetStudentUid) {
        const singleUid = String(data.targetStudentUid).trim();
        const found = activeStudents.find((s) => s.uid === singleUid);
        if (!found) {
          throw new HttpsError('not-found', 'Target student is not an active member of this school.');
        }
        targetUids = [found.uid];
        targetClassName = found.fullName || 'Individual Student';
      } else if (targetScope === 'class' && targetClassId && targetClassId !== 'all') {
        targetUids = activeStudents
          .filter((s) => s.classId === targetClassId)
          .map((s) => s.uid);
        const clsSnap = await instRef.collection('classes').doc(targetClassId).get();
        if (clsSnap.exists) targetClassName = clsSnap.data()?.name || targetClassName;
      } else {
        targetScope = 'all';
        targetUids = activeStudents.map((s) => s.uid);
        targetClassName = 'All Active Students';
      }
    } else if (sourceType === 'parent') {
      const userSnap = await db.collection('users').doc(uid).get();
      const userData = userSnap.data() || {};
      const role = String(userData.role || '').toLowerCase();
      if (!['parent', 'admin', 'super_admin'].includes(role)) {
        throw new HttpsError('permission-denied', 'Only parent accounts can schedule family exams.');
      }
      creatorName = userData.fullName || userData.displayName || 'Parent';
      sourceLabel = `${creatorName} (Parent)`;

      if (questions.length === 0 && bankId) {
        const bankSnap = await db.collection('parent_exams').doc(bankId).get();
        if (bankSnap.exists && bankSnap.data()?.parentUid === uid) {
          questions = sanitizeBankQuestions(bankSnap.data()?.questions, subject, term);
        }
      }

      const linksSnap = await db
        .collection('parent_child_links')
        .where('parentUid', '==', uid)
        .get();
      const activeLinks = linksSnap.docs
        .map((d) => d.data() || {})
        .filter((l) => l.status === 'active');

      if (data.targetStudentUid) {
        const childUid = String(data.targetStudentUid).trim();
        const match = activeLinks.find((l) => String(l.childUid) === childUid);
        if (!match) {
          throw new HttpsError('permission-denied', 'You are not actively linked to this child.');
        }
        targetScope = 'student';
        targetUids = [childUid];
        targetClassName = match.childName || 'Child';
      } else {
        targetScope = 'all';
        targetUids = activeLinks.map((l) => String(l.childUid));
        targetClassName = 'All Linked Children';
      }
    } else if (sourceType === 'sponsor') {
      const userSnap = await db.collection('users').doc(uid).get();
      const userData = userSnap.data() || {};
      const role = String(userData.role || '').toLowerCase();
      if (!['sponsor', 'admin', 'super_admin'].includes(role) && !userData.isSponsor) {
        throw new HttpsError('permission-denied', 'Only sponsor accounts can schedule beneficiary exams.');
      }
      creatorName = userData.fullName || userData.displayName || 'Sponsor';
      sourceLabel = `${creatorName} (Sponsor)`;

      if (questions.length === 0 && bankId) {
        const bankSnap = await db.collection('sponsor_exams').doc(bankId).get();
        if (bankSnap.exists && bankSnap.data()?.sponsorUid === uid) {
          questions = sanitizeBankQuestions(bankSnap.data()?.questions, subject, term);
        }
      }

      const codeSnaps = await db
        .collection('sponsor_codes')
        .where('sponsorId', '==', uid)
        .limit(50)
        .get();
      const codeDocs = [...codeSnaps.docs];
      const seenCodes = new Set(codeDocs.map((d) => d.id));
      const assignedCodes = Array.isArray(userData.assignedSponsorCodes)
        ? userData.assignedSponsorCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
        : [];
      for (const c of assignedCodes) {
        if (seenCodes.has(c)) continue;
        const snap = await db.collection('sponsor_codes').doc(c).get();
        if (snap.exists) {
          codeDocs.push(snap);
          seenCodes.add(c);
        }
      }

      const beneficiaryMap = new Map();
      await Promise.all(
        codeDocs.map(async (cDoc) => {
          const redSnap = await cDoc.ref.collection('redemptions').limit(500).get().catch(() => null);
          if (redSnap) {
            redSnap.docs.forEach((rd) => {
              beneficiaryMap.set(rd.id, String(rd.data()?.fullName || 'Scholar'));
            });
          }
        })
      );

      if (data.targetStudentUid) {
        const studentUid = String(data.targetStudentUid).trim();
        if (!beneficiaryMap.has(studentUid)) {
          throw new HttpsError('permission-denied', 'Target scholar is not a beneficiary of your sponsor codes.');
        }
        targetScope = 'student';
        targetUids = [studentUid];
        targetClassName = beneficiaryMap.get(studentUid) || 'Scholar';
      } else {
        targetScope = 'all';
        targetUids = Array.from(beneficiaryMap.keys());
        targetClassName = 'All Sponsored Scholars';
      }
    } else {
      throw new HttpsError('invalid-argument', 'sourceType must be "institution", "parent", or "sponsor".');
    }

    if (targetUids.length === 0) {
      throw new HttpsError('failed-precondition', 'No active students found for the selected target.');
    }

    const questionCount =
      questions.length > 0 ? questions.length : Math.max(5, Math.min(60, Number(data.questionCount || 20)));

    const existingId = data.scheduledExamId ? String(data.scheduledExamId).trim() : null;
    if (existingId) {
      const existingRef = db.collection('scheduled_exams').doc(existingId);
      const existingSnap = await existingRef.get();
      if (!existingSnap.exists) {
        throw new HttpsError('not-found', 'Scheduled exam not found.');
      }
      const existingData = existingSnap.data() || {};
      const canEdit =
        existingData.creatorUid === uid ||
        (sourceType === 'institution' && existingData.sourceId === sourceId);
      if (!canEdit) {
        throw new HttpsError('permission-denied', 'You do not have permission to edit this scheduled exam.');
      }
      await existingRef.set(
        {
          title,
          subject,
          term,
          category,
          pacingMode,
          allowAiTools,
          durationMinutes,
          availableFrom: admin.firestore.Timestamp.fromMillis(safeFromMs),
          availableUntil: admin.firestore.Timestamp.fromMillis(safeUntilMs),
          questionCount,
          ...(questions.length > 0 ? { questions } : {}),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return {
        ok: true,
        scheduledExamId: existingRef.id,
        targetCount: Array.isArray(existingData.targetUids) ? existingData.targetUids.length : targetUids.length,
        updated: true,
      };
    }

    const assignRef = db.collection('scheduled_exams').doc();
    const payload = {
      sourceType,
      sourceId,
      sourceLabel,
      creatorUid: uid,
      creatorName,
      title,
      subject,
      term,
      category,
      examBoardSource: examBoardSource || (questions.length > 0 ? 'CUSTOM_BANK' : 'JAMB'),
      bankId,
      targetScope,
      targetClassId: targetClassId || null,
      targetClassName: targetClassName || null,
      targetUids,
      targetCount: targetUids.length,
      availableFrom: admin.firestore.Timestamp.fromMillis(safeFromMs),
      availableUntil: admin.firestore.Timestamp.fromMillis(safeUntilMs),
      pacingMode,
      allowAiTools,
      durationMinutes,
      questionCount,
      questions,
      submissions: {},
      status: 'active',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    const batch = db.batch();
    batch.set(assignRef, payload);

    // Push persistent notifications to every targeted student (up to 400 per batch)
    const modeLabel =
      pacingMode === 'ai_assisted' ? 'AI-Assisted Exam' : `Timed CBT (${durationMinutes}m)`;
    const dueStr = new Date(safeUntilMs).toLocaleDateString('en-NG', {
      month: 'short',
      day: 'numeric',
    });

    for (const studentUid of targetUids.slice(0, 400)) {
      const notifRef = db.collection('notifications').doc();
      batch.set(notifRef, {
        userId: studentUid,
        type: 'scheduled_exam',
        title: `New Exam Assigned: ${title}`,
        body: `${sourceLabel} assigned a ${subject} ${modeLabel}. Complete by ${dueStr}.`,
        scheduledExamId: assignRef.id,
        route: `/exam-prep?scheduledExamId=${assignRef.id}`,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      ok: true,
      scheduledExamId: assignRef.id,
      targetCount: targetUids.length,
    };
  }
);

/**
 * Records a student's completed attempt on a `scheduled_exams/{scheduledExamId}` document
 * so Schools and Parents can track scores & completion live.
 */
exports.recordScheduledExamSubmission = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const scheduledExamId = String(data.scheduledExamId || '').trim();
    if (!scheduledExamId) {
      throw new HttpsError('invalid-argument', 'scheduledExamId is required.');
    }

    const ref = db.collection('scheduled_exams').doc(scheduledExamId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Scheduled exam not found.');
    }
    const examData = snap.data() || {};
    const targets = Array.isArray(examData.targetUids) ? examData.targetUids : [];
    if (!targets.includes(uid)) {
      throw new HttpsError('permission-denied', 'You are not assigned to this scheduled exam.');
    }

    const examStatus = String(examData.status || 'active').toLowerCase();
    if (examStatus === 'closed' || examStatus === 'cancelled') {
      throw new HttpsError('failed-precondition', 'This scheduled exam is closed and no longer accepting submissions.');
    }

    const GRACE_MS = 5 * 60 * 1000;
    const dueMs = examData.dueDate?.toMillis ? examData.dueDate.toMillis() : 0;
    if (dueMs > 0 && Date.now() > dueMs + GRACE_MS) {
      throw new HttpsError('deadline-exceeded', 'The submission window for this scheduled exam has closed.');
    }

    const existingSub = examData.submissions && examData.submissions[uid];
    if (existingSub && examData.allowRetake !== true) {
      throw new HttpsError('already-exists', 'You have already submitted this scheduled exam.');
    }

    // Server-side grading when question bank with answer keys and student answers are available
    let correct = Math.max(0, Math.floor(Number(data.correct || 0)));
    let total = Math.max(1, Math.floor(Number(data.total || 1)));
    const storedQuestions = Array.isArray(examData.questions) ? examData.questions : [];
    const submittedAnswers = data.answers && typeof data.answers === 'object' ? data.answers : null;

    if (storedQuestions.length > 0) {
      const keyedCount = storedQuestions.filter((q) => q && (q.correctAnswer || q.correctOption)).length;
      if (submittedAnswers && keyedCount === storedQuestions.length) {
        let serverCorrect = 0;
        storedQuestions.forEach((q, idx) => {
          const expected = String(q.correctAnswer || q.correctOption || '').trim().toUpperCase().charAt(0);
          const chosen = String(submittedAnswers[q.id] ?? submittedAnswers[idx] ?? '').trim().toUpperCase().charAt(0);
          if (expected && chosen && expected === chosen) serverCorrect += 1;
        });
        correct = serverCorrect;
        total = storedQuestions.length;
      } else {
        total = Math.min(total, storedQuestions.length);
        correct = Math.min(correct, total);
      }
    } else {
      const maxQ = Math.max(1, Number(examData.questionCount || total));
      total = Math.min(total, maxQ);
      correct = Math.min(correct, total);
    }

    const scorePercent = Math.round((correct / total) * 100);

    await ref.update({
      [`submissions.${uid}`]: {
        score: correct,
        total,
        scorePercent,
        elapsedSeconds: Math.max(0, Number(data.elapsedSeconds || 0)),
        sessionId: data.sessionId ? String(data.sessionId) : null,
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { ok: true, scorePercent };
  }
);

/**
 * Creates a shareable or Coordinator/Admin-directed Peer / Class Mock Challenge
 * (`exam_challenges/{code}`), enforces rules & exam flow settings, targets specific
 * cohorts/students, and dispatches live in-app + push notifications.
 */
async function verifyPlatformAdmin(uid) {
  const [adminDoc, userSnap] = await Promise.all([
    db.collection('admins').doc(uid).get(),
    db.collection('users').doc(uid).get(),
  ]);
  const uData = userSnap.exists ? userSnap.data() || {} : {};
  const role = String(uData.role || '').toLowerCase();
  const isAdmin =
    adminDoc.exists || ['admin', 'super_admin', 'superadmin', 'owner'].includes(role);
  if (!isAdmin) {
    throw new HttpsError('permission-denied', 'Platform Admin access required.');
  }
  return uData;
}

function normalizeChallengeRules(rawRules, fallbackPacing, fallbackAllowAi) {
  const r = rawRules && typeof rawRules === 'object' ? rawRules : {};
  const pacingMode =
    String(r.pacingMode || fallbackPacing || 'timed_cbt').toLowerCase() === 'practice'
      ? 'practice'
      : 'timed_cbt';
  const vis = String(r.leaderboardVisibility || 'live').toLowerCase();
  const leaderboardVisibility = ['live', 'after_window', 'coordinator_only'].includes(vis)
    ? vis
    : 'live';
  const maxAttemptsRaw = Number(r.maxAttempts ?? 1);
  return {
    pacingMode,
    allowAiTools:
      typeof r.allowAiTools === 'boolean'
        ? r.allowAiTools
        : Boolean(fallbackAllowAi ?? pacingMode === 'practice'),
    shuffleQuestions: Boolean(r.shuffleQuestions),
    shuffleOptions: Boolean(r.shuffleOptions),
    lockNavigation: Boolean(r.lockNavigation),
    enforceFocusMode: Boolean(r.enforceFocusMode),
    showInstantFeedback:
      pacingMode === 'practice' ? r.showInstantFeedback !== false : false,
    maxAttempts: Number.isFinite(maxAttemptsRaw) ? Math.max(0, Math.min(10, maxAttemptsRaw)) : 1,
    leaderboardVisibility,
    customInstructions: String(r.customInstructions || '').trim().slice(0, 600),
  };
}

async function generateUniqueChallengeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 6; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const snap = await db.collection('exam_challenges').doc(code).get();
    if (!snap.exists) return code;
  }
  return `AK${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

async function sendChallengeNotifications({
  code,
  title,
  subject,
  sourceLabel,
  targetUids,
  rules,
  durationMinutes,
  availableUntilMs,
  isReminder = false,
}) {
  const uniqueUids = Array.from(new Set((targetUids || []).map(String).filter(Boolean)));
  if (uniqueUids.length === 0) return 0;

  const modeText =
    rules.pacingMode === 'practice'
      ? 'Practice Challenge'
      : `Timed Challenge (${durationMinutes}m)`;
  const dueStr = availableUntilMs
    ? new Date(availableUntilMs).toLocaleDateString('en-NG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const notifTitle = isReminder
    ? `Reminder: ${title} (${code})`
    : `Class Challenge Invite: ${title}`;
  const notifBody = isReminder
    ? `${sourceLabel} reminded you to complete the ${subject} ${modeText} (Code: ${code})${dueStr ? ` before ${dueStr}` : ''}.`
    : `${sourceLabel} invited you to a ${subject} ${modeText}. Code: ${code}${dueStr ? ` · Ends ${dueStr}` : ''}.`;
  const route = `/exam-prep?challenge=${code}`;

  for (let i = 0; i < uniqueUids.length; i += 180) {
    const chunk = uniqueUids.slice(i, i + 180);
    const batch = db.batch();
    for (const studentUid of chunk) {
      const topRef = db.collection('notifications').doc();
      batch.set(topRef, {
        userId: studentUid,
        type: 'exam_challenge',
        title: notifTitle,
        body: notifBody,
        challengeCode: code,
        sourceLabel,
        subject,
        route,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      const subRef = db.collection('users').doc(studentUid).collection('notifications').doc();
      batch.set(subRef, {
        type: 'exam_challenge',
        title: notifTitle,
        body: notifBody,
        challengeCode: code,
        sourceLabel,
        subject,
        route,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }

  // Best-effort FCM push for mobile devices (capped to avoid function timeouts)
  try {
    const tokenSet = new Set();
    const tokenChunks = uniqueUids.slice(0, 120);
    await Promise.all(
      tokenChunks.map(async (studentUid) => {
        const tSnap = await db.collection('users').doc(studentUid).collection('fcmTokens').get();
        tSnap.docs.forEach((d) => tokenSet.add(d.id));
      })
    );
    const tokens = Array.from(tokenSet);
    if (tokens.length > 0) {
      for (let i = 0; i < tokens.length; i += 500) {
        await admin.messaging().sendEachForMulticast({
          tokens: tokens.slice(i, i + 500),
          data: {
            type: 'exam_challenge',
            code,
            title: notifTitle,
            body: notifBody,
            route,
          },
          android: { priority: 'high' },
          apns: { payload: { aps: { 'content-available': 1, sound: 'default' } } },
        });
      }
    }
  } catch (fcmErr) {
    console.warn('[PeerChallenge] FCM multicast warning:', fcmErr.message);
  }

  return uniqueUids.length;
}

exports.createPeerChallenge = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const sourceTypeRaw = String(data.sourceType || 'student').toLowerCase();
    const sourceType = ['admin', 'institution'].includes(sourceTypeRaw)
      ? sourceTypeRaw
      : 'student';

    const title = String(data.title || 'Friendly Mock Challenge').trim();
    const subject = String(data.subject || 'General').trim();
    const examType = String(data.examType || 'MOCK').trim();
    const durationMinutes = Math.max(5, Math.min(180, Number(data.durationMinutes || 15)));
    const rules = normalizeChallengeRules(data.rules, data.pacingMode, data.allowAiTools);

    let questions = sanitizeBankQuestions(data.questions, subject, '').slice(0, 40);
    let sourceId = uid;
    let creatorName = 'Scholar';
    let sourceLabel = 'Scholar';
    let targetScope = String(data.targetScope || 'public_code').toLowerCase();
    let targetClassId = data.targetClassId ? String(data.targetClassId).trim() : null;
    let targetLabel = String(data.targetLabel || '').trim() || 'Open Invite Code';
    let targetUids = Array.isArray(data.targetUids)
      ? Array.from(new Set(data.targetUids.map(String).filter(Boolean)))
      : [];
    let allowPublicCodeJoin =
      typeof data.allowPublicCodeJoin === 'boolean'
        ? data.allowPublicCodeJoin
        : sourceType === 'student';

    const nowMs = Date.now();
    const fromMs = data.availableFromIso ? Date.parse(String(data.availableFromIso)) : nowMs;
    const untilMs = data.availableUntilIso
      ? Date.parse(String(data.availableUntilIso))
      : sourceType === 'student'
        ? 0
        : nowMs + 7 * 24 * 60 * 60 * 1000;
    const safeFromMs = Number.isFinite(fromMs) ? fromMs : nowMs;
    const safeUntilMs =
      untilMs && Number.isFinite(untilMs) && untilMs > safeFromMs
        ? untilMs
        : sourceType === 'student'
          ? 0
          : safeFromMs + 24 * 60 * 60 * 1000;

    if (sourceType === 'institution') {
      const institutionId = String(data.institutionId || '').trim();
      if (!institutionId) {
        throw new HttpsError('invalid-argument', 'institutionId is required.');
      }
      const { instRef, instData, userData } = await verifyInstitutionStaffAccess(institutionId, uid);
      sourceId = institutionId;
      creatorName = String(
        userData.fullName || userData.displayName || instData.adminName || 'School Staff'
      ).trim();
      sourceLabel = String(instData.name || 'School').trim();

      if (questions.length === 0 && data.bankId) {
        const bankSnap = await instRef.collection('exam_banks').doc(String(data.bankId)).get();
        if (bankSnap.exists) {
          questions = sanitizeBankQuestions(bankSnap.data()?.questions, subject, '').slice(0, 40);
        }
      }

      const membersSnap = await instRef.collection('members').where('role', '==', 'student').get();
      const activeStudents = membersSnap.docs
        .map((d) => ({ uid: d.id, ...(d.data() || {}) }))
        .filter((m) => m.status !== 'removed');

      if (targetScope === 'selected' && targetUids.length > 0) {
        const activeSet = new Set(activeStudents.map((s) => s.uid));
        targetUids = targetUids.filter((id) => activeSet.has(id));
        targetLabel = `${targetUids.length} Selected Student${targetUids.length === 1 ? '' : 's'}`;
      } else if (targetScope === 'class' && targetClassId && targetClassId !== 'all') {
        targetUids = activeStudents
          .filter((s) => s.classId === targetClassId)
          .map((s) => s.uid);
        const clsSnap = await instRef.collection('classes').doc(targetClassId).get();
        const clsName = clsSnap.exists ? clsSnap.data()?.name : null;
        targetLabel = clsName || 'Selected Class';
      } else {
        targetScope = 'all';
        targetUids = activeStudents.map((s) => s.uid);
        targetLabel = `All ${sourceLabel} Students`;
      }

      if (targetUids.length === 0 && !allowPublicCodeJoin) {
        throw new HttpsError(
          'failed-precondition',
          'No active students matched the target audience (or enable Open Code Join).'
        );
      }
    } else if (sourceType === 'admin') {
      const adminData = await verifyPlatformAdmin(uid);
      sourceId = 'akeko_admin';
      creatorName = String(
        adminData.fullName || adminData.displayName || request.auth.token.name || 'Akeko+ Admin'
      ).trim();
      sourceLabel = 'Akeko+ Admin';

      if (targetScope === 'selected') {
        targetLabel = `${targetUids.length} Invited Student${targetUids.length === 1 ? '' : 's'}`;
      } else if (targetScope === 'institution' && data.institutionId) {
        const instId = String(data.institutionId).trim();
        const instSnap = await db.collection('institutions').doc(instId).get();
        const membersSnap = await db
          .collection('institutions')
          .doc(instId)
          .collection('members')
          .where('role', '==', 'student')
          .get();
        targetUids = membersSnap.docs
          .filter((d) => d.data()?.status !== 'removed')
          .map((d) => d.id);
        targetLabel = instSnap.exists ? instSnap.data()?.name || 'Selected School' : 'Selected School';
      } else if (targetScope === 'all' || targetScope === 'segment') {
        const eduFilter = String(data.educationLevel || 'all').trim().toLowerCase();
        const clsFilter = String(data.currentClass || 'all').trim().toLowerCase();
        const streamFilter = String(data.academicStream || 'all').trim().toLowerCase();

        const usersSnap = await db
          .collection('users')
          .where('role', '==', 'student')
          .limit(500)
          .get();

        targetUids = usersSnap.docs
          .filter((d) => {
            const u = d.data() || {};
            if (eduFilter !== 'all') {
              const uEdu = String(u.educationLevel || '').toLowerCase();
              if (eduFilter === 'jss') {
                if (!String(u.currentClass || '').toLowerCase().startsWith('jss')) return false;
              } else if (eduFilter === 'ss') {
                const c = String(u.currentClass || '').toLowerCase();
                if (!uEdu.includes('second') || c.startsWith('jss')) return false;
              } else if (!uEdu.includes(eduFilter)) {
                return false;
              }
            }
            if (clsFilter !== 'all') {
              if (String(u.currentClass || '').toLowerCase() !== clsFilter) return false;
            }
            if (streamFilter !== 'all') {
              if (String(u.academicStream || '').toLowerCase() !== streamFilter) return false;
            }
            return true;
          })
          .map((d) => d.id);

        const parts = [];
        if (eduFilter !== 'all') parts.push(eduFilter.toUpperCase());
        if (clsFilter !== 'all') parts.push(clsFilter.toUpperCase());
        if (streamFilter !== 'all') parts.push(streamFilter);
        targetLabel = parts.length > 0 ? `${parts.join(' · ')} Students` : 'All Platform Students';
      } else {
        targetScope = 'public_code';
        allowPublicCodeJoin = true;
        targetLabel = 'Open Platform Code';
      }
    } else {
      const userSnap = await db.collection('users').doc(uid).get();
      const uData = userSnap.data() || {};
      creatorName = String(
        uData.fullName || uData.displayName || request.auth.token.name || 'Scholar'
      ).trim();
      sourceLabel = creatorName;
      targetScope = 'public_code';
      allowPublicCodeJoin = true;
    }

    if (questions.length < 3) {
      throw new HttpsError('invalid-argument', 'Provide at least 3 questions for a challenge.');
    }

    const code = await generateUniqueChallengeCode();
    const entries = {};
    if (sourceType === 'student' && typeof data.creatorScorePercent === 'number') {
      entries[uid] = {
        uid,
        name: creatorName,
        score: Number(data.creatorCorrect || 0),
        total: questions.length,
        scorePercent: Math.round(Number(data.creatorScorePercent)),
        elapsedSeconds: Number(data.creatorElapsedSeconds || 0),
        tabSwitches: 0,
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
    }

    await db
      .collection('exam_challenges')
      .doc(code)
      .set({
        code,
        title,
        subject,
        examType,
        durationMinutes,
        questionCount: questions.length,
        questions,
        sourceType,
        sourceId,
        sourceLabel,
        creatorUid: uid,
        creatorName,
        status: 'active',
        availableFrom: admin.firestore.Timestamp.fromMillis(safeFromMs),
        availableUntil:
          safeUntilMs > 0 ? admin.firestore.Timestamp.fromMillis(safeUntilMs) : null,
        targetScope,
        targetClassId,
        targetLabel,
        targetUids,
        invitedCount: targetUids.length,
        allowPublicCodeJoin,
        rules,
        activeParticipants: {},
        entries,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

    let notifiedCount = 0;
    if (targetUids.length > 0) {
      notifiedCount = await sendChallengeNotifications({
        code,
        title,
        subject,
        sourceLabel,
        targetUids,
        rules,
        durationMinutes,
        availableUntilMs: safeUntilMs,
      });
    }

    return { ok: true, code, targetCount: notifiedCount };
  }
);

/**
 * Validates challenge eligibility, active window, maxAttempts & rules when a student
 * enters a Peer/Class Challenge, and logs live `activeParticipants.{uid}` for monitoring.
 */
exports.startPeerChallengeAttempt = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const code = String(request.data?.code || '').trim().toUpperCase();
    if (!code) {
      throw new HttpsError('invalid-argument', 'Challenge code is required.');
    }

    const ref = db.collection('exam_challenges').doc(code);
    const userSnap = await db.collection('users').doc(uid).get();
    const uData = userSnap.data() || {};
    const name = String(
      uData.fullName || uData.displayName || request.auth.token.name || 'Scholar'
    ).trim();

    const rules = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        throw new HttpsError('not-found', `Challenge "${code}" was not found.`);
      }

      const c = snap.data() || {};
      const status = String(c.status || 'active').toLowerCase();
      if (status === 'paused') {
        throw new HttpsError(
          'failed-precondition',
          'This challenge is currently paused by the coordinator.'
        );
      }
      if (status === 'closed') {
        throw new HttpsError(
          'failed-precondition',
          'This challenge has been closed and is no longer accepting attempts.'
        );
      }

      const nowMs = Date.now();
      const fromMs = c.availableFrom?.toMillis ? c.availableFrom.toMillis() : 0;
      const untilMs = c.availableUntil?.toMillis ? c.availableUntil.toMillis() : 0;
      if (fromMs > nowMs) {
        throw new HttpsError(
          'failed-precondition',
          `This challenge opens on ${new Date(fromMs).toLocaleString('en-NG')}.`
        );
      }
      if (untilMs > 0 && untilMs < nowMs) {
        throw new HttpsError('failed-precondition', 'The deadline for this challenge has passed.');
      }

      const targets = Array.isArray(c.targetUids) ? c.targetUids : [];
      const allowPublic = c.allowPublicCodeJoin !== false;
      if (!allowPublic && targets.length > 0 && !targets.includes(uid) && c.creatorUid !== uid) {
        throw new HttpsError(
          'permission-denied',
          'This challenge is invite-only and your account is not on the target student list.'
        );
      }

      const normalizedRules = normalizeChallengeRules(c.rules);
      const activeMap = c.activeParticipants && typeof c.activeParticipants === 'object' ? c.activeParticipants : {};
      const prevPart = activeMap[uid] || {};
      const entries = c.entries && typeof c.entries === 'object' ? c.entries : {};
      const hasSubmitted = Boolean(entries[uid]);
      const prevAttempts = Math.max(Number(prevPart.attemptCount || 0), hasSubmitted ? 1 : 0);

      if (normalizedRules.maxAttempts > 0 && prevAttempts >= normalizedRules.maxAttempts) {
        throw new HttpsError(
          'failed-precondition',
          `Maximum attempts (${normalizedRules.maxAttempts}) already reached for this challenge.`
        );
      }

      tx.update(ref, {
        [`activeParticipants.${uid}`]: {
          uid,
          name,
          status: 'in_progress',
          attemptCount: prevAttempts + 1,
          tabSwitches: 0,
          startedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return normalizedRules;
    });

    return { ok: true, rules };
  }
);

/**
 * Records a participant's score on an existing Peer Mock Challenge (`exam_challenges/{code}`).
 */
exports.submitPeerChallengeScore = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const code = String(data.code || '').trim().toUpperCase();
    if (!code) {
      throw new HttpsError('invalid-argument', 'Challenge code is required.');
    }

    const ref = db.collection('exam_challenges').doc(code);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Challenge code not found.');
    }

    const challengeData = snap.data() || {};
    const cStatus = String(challengeData.status || 'active').toLowerCase();
    if (cStatus === 'closed' || cStatus === 'paused') {
      throw new HttpsError(
        'failed-precondition',
        `This challenge is currently ${cStatus} and is not accepting score submissions.`
      );
    }

    const GRACE_MS = 5 * 60 * 1000;
    const untilMs = challengeData.availableUntil?.toMillis ? challengeData.availableUntil.toMillis() : 0;
    if (untilMs > 0 && Date.now() > untilMs + GRACE_MS) {
      throw new HttpsError('deadline-exceeded', 'The deadline for this challenge has passed.');
    }

    const targets = Array.isArray(challengeData.targetUids) ? challengeData.targetUids : [];
    const allowPublic = challengeData.allowPublicCodeJoin !== false;
    if (!allowPublic && targets.length > 0 && !targets.includes(uid) && challengeData.creatorUid !== uid) {
      throw new HttpsError('permission-denied', 'You are not authorized to submit to this invite-only challenge.');
    }

    const rules = normalizeChallengeRules(challengeData.rules);
    const existingEntry = challengeData.entries && challengeData.entries[uid];
    const activePart = challengeData.activeParticipants && challengeData.activeParticipants[uid];
    if (existingEntry && rules.maxAttempts > 0 && Number(activePart?.attemptCount || 1) >= rules.maxAttempts && activePart?.status === 'submitted') {
      throw new HttpsError('already-exists', 'Your final attempt for this challenge has already been submitted.');
    }

    const userSnap = await db.collection('users').doc(uid).get();
    const uData = userSnap.data() || {};
    const name = String(
      uData.fullName || uData.displayName || request.auth.token.name || 'Scholar'
    ).trim();

    let correct = Math.max(0, Math.floor(Number(data.correct || 0)));
    let total = Math.max(1, Math.floor(Number(data.total || 1)));
    const storedQuestions = Array.isArray(challengeData.questions) ? challengeData.questions : [];
    const submittedAnswers = data.answers && typeof data.answers === 'object' ? data.answers : null;

    if (storedQuestions.length > 0) {
      const keyedCount = storedQuestions.filter((q) => q && (q.correctAnswer || q.correctOption)).length;
      if (submittedAnswers && keyedCount === storedQuestions.length) {
        let serverCorrect = 0;
        storedQuestions.forEach((q, idx) => {
          const expected = String(q.correctAnswer || q.correctOption || '').trim().toUpperCase().charAt(0);
          const chosen = String(submittedAnswers[q.id] ?? submittedAnswers[idx] ?? '').trim().toUpperCase().charAt(0);
          if (expected && chosen && expected === chosen) serverCorrect += 1;
        });
        correct = serverCorrect;
        total = storedQuestions.length;
      } else {
        total = Math.min(total, storedQuestions.length);
        correct = Math.min(correct, total);
      }
    } else {
      const maxQ = Math.max(1, Number(challengeData.questionCount || total));
      total = Math.min(total, maxQ);
      correct = Math.min(correct, total);
    }

    const scorePercent = Math.round((correct / total) * 100);
    const tabSwitches = Math.max(0, Number(data.tabSwitches || 0));

    const elapsedSeconds = Math.max(0, Number(data.elapsedSeconds || 0));

    await ref.update({
      [`entries.${uid}`]: {
        uid,
        name,
        score: correct,
        total,
        scorePercent,
        elapsedSeconds,
        tabSwitches,
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      [`activeParticipants.${uid}.status`]: 'submitted',
      [`activeParticipants.${uid}.tabSwitches`]: tabSwitches,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // If this Timed CBT Test belongs to a Study Group, automatically post the student's result card!
    if (challengeData.groupId) {
      try {
        const updatedSnap = await ref.get();
        const allEntries = Object.values((updatedSnap.data() || {}).entries || {});
        allEntries.sort((a, b) => {
          const diff = Number(b.scorePercent || 0) - Number(a.scorePercent || 0);
          if (diff !== 0) return diff;
          return Number(a.elapsedSeconds || 999999) - Number(b.elapsedSeconds || 999999);
        });
        const rank = Math.max(1, allEntries.findIndex((e) => e.uid === uid) + 1);
        const postingMode = challengeData.resultPostingMode || 'full_public';
        const showRawScore = postingMode === 'full_public' || rank <= 10;

        const mins = Math.floor(elapsedSeconds / 60);
        const secs = elapsedSeconds % 60;
        const timeStr = `${mins}m ${String(secs).padStart(2, '0')}s`;

        await db
          .collection('communityHubs')
          .doc(String(challengeData.groupId))
          .collection('posts')
          .add({
            authorId: uid,
            authorName: name,
            authorRole: String(uData.role || 'student'),
            postKind: 'cbt_result',
            text: showRawScore
              ? `Completed **${challengeData.title || 'Timed CBT Test'}** — scored **${scorePercent}%** (${correct}/${total}) in ${timeStr} · Currently ranked **#${rank}** of ${allEntries.length}!`
              : `Completed **${challengeData.title || 'Timed CBT Test'}** in ${timeStr}! Check the Timed CBT Results tab to see the group podium.`,
            attachment: {
              challengeCode: code,
              testTitle: challengeData.title || 'Timed CBT Test',
              subject: challengeData.subject || 'General',
              score: showRawScore ? correct : null,
              total: showRawScore ? total : null,
              scorePercent: showRawScore ? scorePercent : null,
              rank: showRawScore ? rank : null,
              participantsCount: allEntries.length,
              timeStr,
              resultPostingMode: postingMode,
            },
            likeCount: 0,
            likedBy: [],
            commentCount: 0,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
      } catch (e) {
        console.error('[submitPeerChallengeScore] Non-fatal group post error:', e);
      }
    }

    return { ok: true, scorePercent };
  }
);

/**
 * Allows Platform Admin or Institution Staff to monitor, update rules/status, invite more
 * students, or send notification reminders for an existing challenge (`exam_challenges/{code}`).
 */
exports.managePeerChallenge = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const code = String(data.code || '').trim().toUpperCase();
    const action = String(data.action || '').trim().toLowerCase();
    if (!code || !action) {
      throw new HttpsError('invalid-argument', 'code and action are required.');
    }

    const ref = db.collection('exam_challenges').doc(code);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Challenge not found.');
    }
    const c = snap.data() || {};

    let authorized = c.creatorUid === uid;
    if (!authorized && c.sourceType === 'institution' && c.sourceId) {
      try {
        await verifyInstitutionStaffAccess(c.sourceId, uid);
        authorized = true;
      } catch {}
    }
    if (!authorized) {
      try {
        await verifyPlatformAdmin(uid);
        authorized = true;
      } catch {}
    }
    if (!authorized) {
      throw new HttpsError('permission-denied', 'You are not authorized to manage this challenge.');
    }

    const rules = normalizeChallengeRules(c.rules);
    const untilMs = c.availableUntil?.toMillis ? c.availableUntil.toMillis() : 0;

    if (action === 'update_status') {
      const nextStatus = String(data.status || '').toLowerCase();
      if (!['active', 'paused', 'closed'].includes(nextStatus)) {
        throw new HttpsError('invalid-argument', 'status must be active, paused, or closed.');
      }
      await ref.update({
        status: nextStatus,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { ok: true, status: nextStatus };
    }

    if (action === 'update_rules') {
      const nextRules = normalizeChallengeRules(
        { ...rules, ...(data.rules || {}) },
        rules.pacingMode,
        rules.allowAiTools
      );
      const patch = {
        rules: nextRules,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
      if (typeof data.durationMinutes === 'number') {
        patch.durationMinutes = Math.max(5, Math.min(180, Number(data.durationMinutes)));
      }
      if (typeof data.allowPublicCodeJoin === 'boolean') {
        patch.allowPublicCodeJoin = data.allowPublicCodeJoin;
      }
      if (data.availableUntilIso) {
        const ms = Date.parse(String(data.availableUntilIso));
        if (Number.isFinite(ms)) patch.availableUntil = admin.firestore.Timestamp.fromMillis(ms);
      }
      await ref.update(patch);
      return { ok: true, rules: nextRules };
    }

    if (action === 'invite_students') {
      const incoming = Array.isArray(data.targetUids)
        ? data.targetUids.map(String).filter(Boolean)
        : [];
      const existing = Array.isArray(c.targetUids) ? c.targetUids.map(String) : [];
      const existingSet = new Set(existing);
      const newlyAdded = Array.from(new Set(incoming)).filter((id) => !existingSet.has(id));
      const merged = Array.from(new Set([...existing, ...incoming]));

      await ref.update({
        targetUids: merged,
        invitedCount: merged.length,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      let notified = 0;
      if (newlyAdded.length > 0) {
        notified = await sendChallengeNotifications({
          code,
          title: String(c.title || 'Challenge'),
          subject: String(c.subject || 'General'),
          sourceLabel: String(c.sourceLabel || 'Coordinator'),
          targetUids: newlyAdded,
          rules,
          durationMinutes: Number(c.durationMinutes || 15),
          availableUntilMs: untilMs,
          isReminder: false,
        });
      }
      return { ok: true, addedCount: newlyAdded.length, notifiedCount: notified, invitedCount: merged.length };
    }

    if (action === 'remind_pending') {
      const existing = Array.isArray(c.targetUids) ? c.targetUids.map(String) : [];
      const entries = c.entries && typeof c.entries === 'object' ? c.entries : {};
      const pending = existing.filter((studentUid) => !entries[studentUid]);
      const notified = await sendChallengeNotifications({
        code,
        title: String(c.title || 'Challenge'),
        subject: String(c.subject || 'General'),
        sourceLabel: String(c.sourceLabel || 'Coordinator'),
        targetUids: pending,
        rules,
        durationMinutes: Number(c.durationMinutes || 15),
        availableUntilMs: untilMs,
        isReminder: true,
      });
      return { ok: true, remindedCount: notified };
    }

    throw new HttpsError('invalid-argument', `Unsupported managePeerChallenge action: ${action}`);
  }
);

/**
 * Returns Institutions & searchable Students list for the Admin Challenge Studio.
 */
exports.fetchAdminChallengeTargets = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    await verifyPlatformAdmin(request.auth.uid);

    const [instSnap, studentSnap] = await Promise.all([
      db.collection('institutions').limit(100).get(),
      db.collection('users').where('role', '==', 'student').limit(300).get(),
    ]);

    const institutions = instSnap.docs.map((d) => {
      const x = d.data() || {};
      return {
        id: d.id,
        name: String(x.name || 'School'),
        shortCode: String(x.shortCode || ''),
        institutionType: String(x.institutionType || 'School'),
      };
    });

    const students = studentSnap.docs.map((d) => {
      const x = d.data() || {};
      return {
        uid: d.id,
        fullName: String(x.fullName || x.displayName || 'Student'),
        email: String(x.email || ''),
        educationLevel: String(x.educationLevel || ''),
        currentClass: String(x.currentClass || ''),
        academicStream: String(x.academicStream || ''),
        institutionId: String(x.institutionId || ''),
      };
    });

    return { ok: true, institutions, students };
  }
);

/**
 * Allows Verified Sponsors, Institutions, or Admins to submit a staged question pack
 * (with optional shared passage/diagram stimuli) into `question_submissions` for Admin review,
 * OR direct-publish into `past_questions` when invoked by an Admin!
 */
exports.submitSponsorQuestionPack = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const examType = String(data.examType || '').trim();
    const subject = String(data.subject || '').trim();
    const year = String(data.year || new Date().getFullYear()).trim();
    const title = String(data.title || `${examType} ${subject} Pack`).trim();
    const stimuli = Array.isArray(data.stimuli) ? data.stimuli.slice(0, 10) : [];
    const questions = sanitizeBankQuestions(data.questions, subject, year);

    if (!examType || !subject || questions.length === 0) {
      throw new HttpsError(
        'invalid-argument',
        'examType, subject, and at least one staged question are required.'
      );
    }

    const [userSnap, adminSnap] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('admins').doc(uid).get(),
    ]);
    const uData = userSnap.data() || {};
    const rawRole = String(uData.role || '');
    const role = rawRole.toLowerCase();
    const isAdmin =
      adminSnap.exists ||
      ['admin', 'super_admin', 'superadmin', 'owner'].includes(role);
    const publishDirect = isAdmin && Boolean(data.publishDirect);

    if (publishDirect) {
      const norm = normalizeAndLinkQuestions(data.questions, {
        examType,
        subject,
        year,
      });
      if (!norm.valid) {
        throw new HttpsError(
          'invalid-argument',
          `Validation failed: ${norm.errors.slice(0, 10).join('; ')}`
        );
      }

      const mergedStimuli = [...norm.stimuli];
      for (const st of stimuli) {
        if (!st || !st.id) continue;
        if (!mergedStimuli.some((m) => m.id === st.id)) {
          mergedStimuli.push({
            id: String(st.id),
            year,
            stimulus_type: String(st.stimulusType || (st.mediaUrl ? 'diagram' : 'passage')),
            title: String(st.title || 'Reference Exhibit'),
            instruction: String(st.instruction || '') || null,
            content_markdown: String(st.passage || '') || null,
            passage: String(st.passage || '') || null,
            media_url: st.mediaUrl ? String(st.mediaUrl) : null,
            assigned_questions: [],
          });
        }
      }

      const stats = await commitNormalizedQuestionsToFirestore(db, {
        examType,
        subject,
        questions: norm.questions,
        stimuli: mergedStimuli,
      });
      await syncSubjectMetadata(db, examType, subject, { ensureSubjectListed: true });

      return { ok: true, status: 'published', publishedCount: stats.totalWritten };
    }

    const subRef = db.collection('question_submissions').doc();
    await subRef.set({
      title,
      examType,
      subject,
      year,
      stimuli,
      questions,
      questionCount: questions.length,
      submitterUid: uid,
      submitterName: String(uData.fullName || uData.displayName || 'Contributor'),
      submitterRole: role || 'institution',
      institutionId: data.institutionId ? String(data.institutionId) : uData.institutionId || null,
      status: 'pending_review',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { ok: true, status: 'pending_review', submissionId: subRef.id };
  }
);
