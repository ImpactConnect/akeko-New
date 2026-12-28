/**
 * Shared MCQ Answer-Key Integrity & Blind Verification Engine.
 *
 * Prevents LLM-generated multiple-choice questions from ever serving a mismatched
 * answer key to students (e.g. marking Option A "$400" correct when the solution
 * proves Option B "$450").
 *
 * Five built-in guarantees:
 * 1. Solve-first, value-anchored assembly (`solutionSteps` -> `correctOptionText` + `distractors`)
 *    where deterministic backend code shuffles options and derives `correctAnswer` / `correctIndex`.
 * 2. Zero silent `'A'` or `0` fallbacks when a key is missing or given as text (`"$450"`).
 * 3. Deterministic explanation-vs-key contradiction detection & repair.
 * 4. Independent blind Chief Examiner batch verification (`temperature: 0.0`, no claimed key shown).
 * 5. Automatic removal of ambiguous / defective MCQs before reaching students.
 */

const { stripOptionPrefix, resolveOptionalAnswerKey } = require('./questionIngestNormalizer');

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

function cleanAndParseJsonLoose(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Empty JSON response');
  }
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    const firstNewline = cleaned.indexOf('\n');
    cleaned =
      firstNewline !== -1
        ? cleaned.slice(firstNewline + 1)
        : cleaned.replace(/^```[a-zA-Z]*/, '');
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, cleaned.lastIndexOf('```')).trim();
  }
  const firstObj = cleaned.indexOf('{');
  const firstArr = cleaned.indexOf('[');
  const start =
    firstObj !== -1 && (firstArr === -1 || firstObj < firstArr) ? firstObj : firstArr;
  const end =
    start === firstArr ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    cleaned = cleaned.slice(start, end + 1);
  }
  return JSON.parse(cleaned);
}

/**
 * Normalizes an option or answer string for semantic equality comparison.
 */
function normalizeOptionForCompare(value) {
  return stripOptionPrefix(String(value || ''))
    .replace(/\\\$|[\u20A6₦$£€]/g, (m) => (m === '\\$' ? '$' : m))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Normalizes a numeric/currency token (e.g. "$450.00" -> "450", "₦1,250" -> "1250").
 * Returns null if the string is not primarily a numeric/currency quantity.
 */
function extractPureNumericValue(text) {
  const cleaned = stripOptionPrefix(String(text || ''))
    .replace(/\\\$/g, '$')
    .replace(/^\s*(?:US\$|NGN|USD|EUR|GBP|[\u20A6₦$£€])\s*/i, '')
    .replace(/^\s*\((.+)\)\s*$/, '$1')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .replace(/\.+$/, '');

  if (/^-?\d+(?:\.\d+)?%?$/.test(cleaned)) {
    const isPct = cleaned.endsWith('%');
    const num = Number(isPct ? cleaned.slice(0, -1) : cleaned);
    if (Number.isFinite(num)) {
      return isPct ? `${num}%` : String(num);
    }
  }
  return null;
}

/**
 * Deterministic Fisher-Yates shuffle (supports optional custom rng for tests).
 */
function shuffleArray(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Attempts to extract an unambiguous final answer value from a step-by-step explanation.
 * Examples handled:
 * - "Total = $200 + $150 + $100 = $450." -> "$450"
 * - "Therefore, the total cost is ₦1,500." -> "₦1,500"
 * - "Thus x = 12." -> "12"
 * - "The correct answer is Option B ($450)." -> "$450"
 */
function extractFinalClaimedValuesFromExplanation(explanation) {
  const raw = String(explanation || '').replace(/\\\$/g, '$').trim();
  if (!raw) return [];

  const candidates = [];

  // 1. Explicit final equals expression (prefer the LAST `= value` in the explanation)
  const eqMatches = [...raw.matchAll(/=\s*([₦$£€]?\s*-?\d[\d,]*(?:\.\d+)?%?)(?=\s*(?:[.,;!?)\]]|$|\s))/g)];
  if (eqMatches.length > 0) {
    const lastEq = eqMatches[eqMatches.length - 1][1].trim();
    if (lastEq) candidates.push(lastEq);
  }

  // 2. Explicit conclusion phrases ("answer is ...", "total is ...", "result is ...", "equals ...")
  const phraseMatches = [
    ...raw.matchAll(
      /(?:correct\s+(?:answer|option)\s+is|answer\s+is|total(?:\s+expenses?)?\s+(?:is|are|equals)|result\s+is|value\s+is|equals)\s*(?:option\s+[A-E]\s*[:(-]?\s*)?([₦$£€]?\s*-?\d[\d,]*(?:\.\d+)?%?)(?=\s*(?:[.,;!?)\]]|$|\s))/gi
    ),
  ];
  if (phraseMatches.length > 0) {
    const lastPhrase = phraseMatches[phraseMatches.length - 1][1].trim();
    if (lastPhrase && !candidates.includes(lastPhrase)) {
      candidates.unshift(lastPhrase);
    }
  }

  return candidates;
}

/**
 * Checks whether an option matches an extracted candidate value (exact text or exact numeric/currency).
 */
function optionMatchesCandidateValue(optionText, candidateValue) {
  const normOpt = normalizeOptionForCompare(optionText);
  const normCand = normalizeOptionForCompare(candidateValue);
  if (!normOpt || !normCand) return false;
  if (normOpt === normCand) return true;

  const optNum = extractPureNumericValue(optionText);
  const candNum = extractPureNumericValue(candidateValue);
  if (optNum !== null && candNum !== null && optNum === candNum) {
    return true;
  }
  return false;
}

/**
 * Deterministic Contradiction Detector:
 * Checks whether `explanation` clearly proves a specific option that disagrees with `claimedLetter`.
 * Returns `{ mismatch: false }` unless the evidence points UNAMBIGUOUSLY to exactly one other option.
 */
function detectExplanationAnswerMismatch({ options, claimedLetter, explanation }) {
  if (!Array.isArray(options) || options.length < 2 || !explanation) {
    return { mismatch: false, suggestedLetter: null, reason: null };
  }

  const cleanLetter = String(claimedLetter || '').trim().toUpperCase().charAt(0);
  const claimedIdx = OPTION_LETTERS.indexOf(cleanLetter);
  const claimedOpt = claimedIdx >= 0 ? options[claimedIdx] : null;

  const candidates = extractFinalClaimedValuesFromExplanation(explanation);
  for (const cand of candidates) {
    const matchingIndices = [];
    options.forEach((opt, i) => {
      if (optionMatchesCandidateValue(opt, cand)) {
        matchingIndices.push(i);
      }
    });

    if (matchingIndices.length === 1) {
      const matchedIdx = matchingIndices[0];
      const matchedLetter = OPTION_LETTERS[matchedIdx];
      if (claimedIdx === -1 || matchedIdx !== claimedIdx) {
        return {
          mismatch: true,
          suggestedLetter: matchedLetter,
          reason: `Explanation concludes "${cand}" (matches ${matchedLetter}: "${options[matchedIdx]}"), contradicting claimed key "${cleanLetter || 'blank'}"${claimedOpt ? ` ("${claimedOpt}")` : ''}.`,
        };
      }
      // Explanation explicitly confirms the claimed key
      return { mismatch: false, suggestedLetter: matchedLetter, reason: null };
    }
  }

  // Also check explicit "Option B" / "correct answer is B" statements in explanation when no numeric override matched
  const explicitLetterMatch = String(explanation).match(
    /(?:correct\s+(?:answer|option)\s+is|answer\s+is)\s*(?:\*\*)?(?:option\s+)?([A-D])(?:\*\*)?(?=[\s.,;!?):]|$)/i
  );
  if (explicitLetterMatch) {
    const expLetter = explicitLetterMatch[1].toUpperCase();
    const expIdx = OPTION_LETTERS.indexOf(expLetter);
    if (expIdx >= 0 && expIdx < options.length && cleanLetter && expLetter !== cleanLetter) {
      return {
        mismatch: true,
        suggestedLetter: expLetter,
        reason: `Explanation explicitly states correct option is ${expLetter}, contradicting claimed key ${cleanLetter}.`,
      };
    }
  }

  return { mismatch: false, suggestedLetter: null, reason: null };
}

/**
 * Matches a free-form answer value (e.g. "$450", "B. $450", "B", or exact option text)
 * strictly against the provided `options` array. NEVER defaults to "A".
 */
function matchAnswerToOptionLetter(rawAnswer, cleanOptions) {
  if (rawAnswer === undefined || rawAnswer === null || !Array.isArray(cleanOptions) || cleanOptions.length < 2) {
    return null;
  }

  // Numeric index support (0..3)
  if (typeof rawAnswer === 'number' && Number.isInteger(rawAnswer)) {
    if (rawAnswer >= 0 && rawAnswer < cleanOptions.length && rawAnswer < OPTION_LETTERS.length) {
      return OPTION_LETTERS[rawAnswer];
    }
    return null;
  }

  const raw = String(rawAnswer).trim();
  if (!raw) return null;

  // 1. Exact text or numeric value match against options FIRST (handles "$450" -> "B"!)
  const valueMatches = [];
  cleanOptions.forEach((opt, idx) => {
    if (optionMatchesCandidateValue(opt, raw)) {
      valueMatches.push(idx);
    }
  });
  if (valueMatches.length === 1) {
    return OPTION_LETTERS[valueMatches[0]];
  }

  // 2. Standard letter / prefixed option resolver ("B", "B. $450", "Option C")
  const resolved = resolveOptionalAnswerKey(raw, cleanOptions, false);
  if (resolved) {
    const idx = OPTION_LETTERS.indexOf(resolved);
    if (idx >= 0 && idx < cleanOptions.length) {
      return resolved;
    }
  }

  return null;
}

/**
 * Assembles a clean, deduplicated, value-anchored MCQ from either:
 * - New Solve-First schema: `{ question, solutionSteps, correctOptionText, distractors: [3] }`
 * - Legacy schema: `{ question, options: [4], correctAnswer / correctIndex, explanation }`
 *
 * Returns null if the question cannot form a valid MCQ (missing stem or <2 distinct options).
 * NEVER silently falls back to 'A' when an answer key cannot be resolved.
 */
function assembleVerifiedMcq(rawQuestion, cfg = {}) {
  if (!rawQuestion || typeof rawQuestion !== 'object') return null;
  const questionText = String(rawQuestion.question || rawQuestion.question_text || '').trim();
  if (!questionText) return null;

  const allowBlankKey = Boolean(cfg.allowBlankKey);
  const shuffleValueAnchored = cfg.shuffle !== false;
  const rng = typeof cfg.rng === 'function' ? cfg.rng : Math.random;

  const solutionSteps = String(rawQuestion.solutionSteps || rawQuestion.solution_steps || '').trim();
  const rawExplanation = String(rawQuestion.explanation || '').trim();
  const explanation = rawExplanation || solutionSteps;

  const rawCorrectText = String(
    rawQuestion.correctOptionText ?? rawQuestion.correct_option_text ?? ''
  ).trim();
  const rawDistractors = Array.isArray(rawQuestion.distractors)
    ? rawQuestion.distractors
    : [];

  let finalOptions = [];
  let resolvedLetter = '';
  let repairedFromMismatch = false;
  let valueAnchored = false;

  // PATH A: Solve-First, Value-Anchored schema (`correctOptionText` + `distractors`)
  if (rawCorrectText) {
    const cleanCorrect = stripOptionPrefix(rawCorrectText);
    const seen = new Set();
    const correctKey = normalizeOptionForCompare(cleanCorrect);
    if (cleanCorrect && correctKey) {
      seen.add(correctKey);
      const uniqueDistractors = [];

      const candidatePool = [
        ...rawDistractors,
        ...(Array.isArray(rawQuestion.options) ? rawQuestion.options : []),
      ];

      for (const item of candidatePool) {
        const cleanOpt = stripOptionPrefix(String(item || ''));
        const norm = normalizeOptionForCompare(cleanOpt);
        if (!cleanOpt || !norm || seen.has(norm)) continue;
        seen.add(norm);
        uniqueDistractors.push(cleanOpt);
        if (uniqueDistractors.length >= 3) break;
      }

      if (uniqueDistractors.length >= 1) {
        const combined = [
          { text: cleanCorrect, isCorrect: true },
          ...uniqueDistractors.map((t) => ({ text: t, isCorrect: false })),
        ];
        const ordered = shuffleValueAnchored ? shuffleArray(combined, rng) : combined;
        finalOptions = ordered.map((x) => x.text);
        const correctIdx = ordered.findIndex((x) => x.isCorrect);
        resolvedLetter = OPTION_LETTERS[correctIdx] || '';
        valueAnchored = true;
      }
    }
  }

  // PATH B: Legacy options array + correctAnswer / correctIndex
  if (finalOptions.length < 2) {
    const rawOpts = Array.isArray(rawQuestion.options) ? rawQuestion.options : [];
    const maxOpts = cfg.maxOptions || 4;
    const seen = new Set();
    const deduped = [];
    for (const o of rawOpts.slice(0, maxOpts + 1)) {
      const cleanOpt = stripOptionPrefix(String(o || ''));
      const norm = normalizeOptionForCompare(cleanOpt);
      if (!cleanOpt || !norm || seen.has(norm)) continue;
      seen.add(norm);
      deduped.push(cleanOpt);
      if (deduped.length >= maxOpts) break;
    }
    if (deduped.length < 2) return null;
    finalOptions = deduped;

    // Resolve answer strictly (text match OR valid letter OR valid numeric index — NEVER silent 'A')
    const rawKey =
      rawQuestion.correctAnswer ??
      rawQuestion.correct_answer ??
      rawQuestion.correct_option ??
      rawQuestion.answer;

    let candidateLetter = matchAnswerToOptionLetter(rawKey, finalOptions);
    if (!candidateLetter && typeof rawQuestion.correctIndex === 'number') {
      candidateLetter = matchAnswerToOptionLetter(rawQuestion.correctIndex, finalOptions);
    }
    resolvedLetter = candidateLetter || '';
  }

  // Deterministic Contradiction Guard: verify explanation doesn't prove a different option!
  if (explanation) {
    const check = detectExplanationAnswerMismatch({
      options: finalOptions,
      claimedLetter: resolvedLetter,
      explanation,
    });
    if (check.mismatch && check.suggestedLetter) {
      console.warn(
        `[McqIntegrity] Repaired answer-key contradiction on "${questionText.slice(0, 70)}": ${check.reason}`
      );
      resolvedLetter = check.suggestedLetter;
      repairedFromMismatch = true;
    }
  }

  const correctIndex = resolvedLetter ? OPTION_LETTERS.indexOf(resolvedLetter) : -1;

  return {
    question: questionText,
    options: finalOptions,
    correctAnswer: resolvedLetter || (allowBlankKey ? '' : ''),
    correctIndex: correctIndex >= 0 ? correctIndex : -1,
    explanation,
    needsBlindVerification: !resolvedLetter,
    repairedFromMismatch,
    valueAnchored,
  };
}

/**
 * Runs an independent, blind Chief Examiner verification pass across a batch of MCQs.
 *
 * CRITICAL: The verifier NEVER sees the generator's `correctAnswer` or `explanation`.
 * It receives ONLY `{ idx, question, options }`, solves each item independently at temperature 0.0,
 * and returns the verified answer text + letter.
 *
 * Reconciliation policy:
 * - Agreement (Generator === Verifier): Keep & mark `aiVerified: true`.
 * - Generator missing key + Verifier resolved: Fill verified key & keep.
 * - Verifier marks "AMBIGUOUS" or "NONE": Drop defective question.
 * - Disagreement (Generator !== Verifier):
 *     - If Verifier matches the generator's own explanation (classic letter-slip bug):
 *       auto-repair to Verifier's key and keep!
 *     - Otherwise (true factual disagreement between two models):
 *       drop the disputed question (unless dropping would leave 0 questions, in which case
 *       prefer the blind temperature-0 verifier's answer & explanation).
 */
async function verifyMcqBatchBlindly({
  questions,
  providerCfg,
  subject,
  examLabel,
  callLLMGeneric,
}) {
  if (!Array.isArray(questions) || questions.length === 0) {
    return { questions: [], stats: { checked: 0, agreed: 0, repaired: 0, dropped: 0 } };
  }

  const mcqEntries = [];
  questions.forEach((q, idx) => {
    const isMcq =
      String(q.type || 'mcq').toLowerCase() !== 'theory' &&
      Array.isArray(q.options) &&
      q.options.length >= 2;
    if (isMcq) {
      mcqEntries.push({ idx, q });
    }
  });

  if (mcqEntries.length === 0 || typeof callLLMGeneric !== 'function') {
    return {
      questions,
      stats: { checked: 0, agreed: 0, repaired: 0, dropped: 0 },
    };
  }

  const blindPayload = mcqEntries.map(({ idx, q }) => ({
    idx,
    question: q.question,
    options: q.options.map((o, i) => `${OPTION_LETTERS[i]}. ${stripOptionPrefix(o)}`),
  }));

  const verifyPrompt = `You are an independent Chief Examiner auditing ${mcqEntries.length} ${examLabel || ''} ${subject || ''} multiple-choice questions for 100% factual and mathematical accuracy.

INSTRUCTIONS:
1. Solve EVERY question independently from first principles before looking at option letters.
2. Double-check all arithmetic, algebra, formulas, units, and definitions carefully.
3. For each item, return:
   - "idx": exact item idx
   - "solvedValue": the exact final answer value/fact you calculated
   - "verifiedOptionText": the EXACT text of the single matching option (without "A. " prefix), or "" if defective
   - "verifiedLetter": "A", "B", "C", or "D" matching that exact option, OR "NONE" if no option is correct, OR "AMBIGUOUS" if more than one option is correct or the question is flawed
   - "briefProof": 1 concise sentence verifying the answer

Questions to audit:
${JSON.stringify(blindPayload)}

Return EXCLUSIVELY valid JSON (no markdown fences):
{
  "verdicts": [
    {
      "idx": 0,
      "solvedValue": "...",
      "verifiedOptionText": "...",
      "verifiedLetter": "B",
      "briefProof": "..."
    }
  ]
}`;

  let verdicts = [];
  try {
    const raw = await callLLMGeneric(
      { ...providerCfg, temperature: 0.0, maxTokens: Math.min(3500, 400 + mcqEntries.length * 180) },
      [
        {
          role: 'system',
          content:
            'You are a meticulous, zero-error academic examiner verifying MCQ answers independently. Output strictly valid JSON only.',
        },
        { role: 'user', content: verifyPrompt },
      ]
    );
    const parsed = cleanAndParseJsonLoose(raw);
    verdicts = Array.isArray(parsed.verdicts) ? parsed.verdicts : [];
  } catch (err) {
    console.warn('[McqIntegrity] Blind verifier call failed; falling back to deterministic checks:', err.message);
    // Keep questions that have a valid non-empty key; drop unresolved ones if possible
    const safeList = questions.filter((q) => {
      if (String(q.type || 'mcq').toLowerCase() === 'theory') return true;
      return Boolean(q.correctAnswer || (typeof q.correctIndex === 'number' && q.correctIndex >= 0));
    });
    return {
      questions: safeList.length > 0 ? safeList : questions,
      stats: { checked: 0, agreed: 0, repaired: 0, dropped: questions.length - safeList.length },
    };
  }

  const verdictByIdx = new Map();
  for (const v of verdicts) {
    if (v && typeof v.idx !== 'undefined') {
      verdictByIdx.set(Number(v.idx), v);
    }
  }

  const kept = [];
  const fallbackDisputed = [];
  let agreed = 0;
  let repaired = 0;
  let dropped = 0;

  questions.forEach((q, idx) => {
    const isMcq =
      String(q.type || 'mcq').toLowerCase() !== 'theory' &&
      Array.isArray(q.options) &&
      q.options.length >= 2;
    if (!isMcq) {
      kept.push(q);
      return;
    }

    const v = verdictByIdx.get(idx);
    const genLetter =
      q.correctAnswer && /^[A-E]$/.test(String(q.correctAnswer).trim().toUpperCase())
        ? String(q.correctAnswer).trim().toUpperCase()
        : typeof q.correctIndex === 'number' && q.correctIndex >= 0
          ? OPTION_LETTERS[q.correctIndex]
          : '';

    if (!v) {
      if (genLetter) kept.push(q);
      else dropped += 1;
      return;
    }

    const rawVerdictLetter = String(v.verifiedLetter || '').trim().toUpperCase();
    if (rawVerdictLetter === 'NONE' || rawVerdictLetter === 'AMBIGUOUS') {
      console.warn(
        `[McqIntegrity] Dropping ${rawVerdictLetter} MCQ: "${String(q.question || '').slice(0, 80)}"`
      );
      dropped += 1;
      return;
    }

    // Resolve verifier's letter from verifiedOptionText FIRST so verifier can't slip on letters either
    const verLetter =
      matchAnswerToOptionLetter(v.verifiedOptionText, q.options) ||
      matchAnswerToOptionLetter(v.solvedValue, q.options) ||
      matchAnswerToOptionLetter(rawVerdictLetter, q.options);

    if (!verLetter) {
      if (genLetter) kept.push(q);
      else dropped += 1;
      return;
    }

    const verIdx = OPTION_LETTERS.indexOf(verLetter);
    const applyLetter = (item, letter, overrideExplanation) => {
      const out = { ...item };
      if ('correctAnswer' in out || !('correctIndex' in out)) {
        out.correctAnswer = letter;
      }
      if ('correctIndex' in out) {
        out.correctIndex = OPTION_LETTERS.indexOf(letter);
      }
      if (overrideExplanation) {
        out.explanation = overrideExplanation;
      }
      return out;
    };

    if (!genLetter) {
      repaired += 1;
      kept.push(applyLetter(q, verLetter, q.explanation || String(v.briefProof || '').trim()));
      return;
    }

    if (genLetter === verLetter) {
      agreed += 1;
      kept.push(q);
      return;
    }

    // Disagreement between Generator and Blind Verifier!
    // Check if the generator's OWN explanation actually supports the Verifier's option
    const expCheck = detectExplanationAnswerMismatch({
      options: q.options,
      claimedLetter: genLetter,
      explanation: q.explanation,
    });
    const explanationMatchesVerifier =
      expCheck.suggestedLetter === verLetter ||
      (v.verifiedOptionText &&
        q.explanation &&
        optionMatchesCandidateValue(v.verifiedOptionText, q.options[verIdx]) &&
        String(q.explanation).toLowerCase().includes(String(v.verifiedOptionText).toLowerCase()));

    if (explanationMatchesVerifier) {
      console.warn(
        `[McqIntegrity] Auto-repaired MCQ key ${genLetter} -> ${verLetter} (confirmed by explanation + blind verifier): "${String(q.question || '').slice(0, 70)}"`
      );
      repaired += 1;
      kept.push(applyLetter(q, verLetter, null));
      return;
    }

    // True conflict between generator & verifier: drop from student-facing exam!
    console.warn(
      `[McqIntegrity] Dropped disputed MCQ (generator=${genLetter}, verifier=${verLetter}): "${String(q.question || '').slice(0, 70)}"`
    );
    dropped += 1;
    fallbackDisputed.push(
      applyLetter(q, verLetter, String(v.briefProof || q.explanation || '').trim())
    );
  });

  // Safety net: if every single question was disputed, return the blind temperature-0 verified version
  const finalList = kept.length > 0 ? kept : fallbackDisputed.slice(0, 1);

  return {
    questions: finalList,
    stats: {
      checked: mcqEntries.length,
      agreed,
      repaired,
      dropped,
    },
  };
}

module.exports = {
  OPTION_LETTERS,
  normalizeOptionForCompare,
  extractPureNumericValue,
  extractFinalClaimedValuesFromExplanation,
  detectExplanationAnswerMismatch,
  matchAnswerToOptionLetter,
  assembleVerifiedMcq,
  verifyMcqBatchBlindly,
};
