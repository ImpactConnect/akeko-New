/**
 * Unit & Regression Tests for MCQ Answer-Key Integrity, Blind Examiner Verification,
 * Explanation-vs-Key Contradiction Recovery, and Currency Dollar vs. LaTeX Safety.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  OPTION_LETTERS,
  detectExplanationAnswerMismatch,
  matchAnswerToOptionLetter,
  assembleVerifiedMcq,
  verifyMcqBatchBlindly,
} = require('../utils/mcqIntegrity');

test('MCQ Integrity: Solve-first value-anchored assembly always maps correctOptionText to exact shuffled letter', () => {
  const raw = {
    question: 'If you spend ₦200 on groceries, ₦150 on utilities, and ₦100 on entertainment, what are your total expenses?',
    solutionSteps: 'Total = ₦200 + ₦150 + ₦100 = ₦450.',
    correctOptionText: '₦450',
    distractors: ['₦400', '₦350', '₦300', '₦450'], // includes duplicate of right answer to verify deduplication
    explanation: 'Adding all expenses: ₦200 + ₦150 + ₦100 = ₦450.',
  };

  // Run across 25 iterations with a continuous deterministic PRNG to verify shuffling covers all positions
  const seenLetters = new Set();
  let state = 123456789;
  const rng = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let s = 0; s < 25; s++) {
    const mcq = assembleVerifiedMcq(raw, { rng });
    assert.ok(mcq);
    assert.equal(mcq.options.length, 4);
    assert.equal(mcq.options[mcq.correctIndex], '₦450');
    assert.equal(OPTION_LETTERS[mcq.correctIndex], mcq.correctAnswer);
    assert.equal(mcq.needsBlindVerification, false);
    seenLetters.add(mcq.correctAnswer);
  }
  assert.ok(seenLetters.size >= 3, 'Shuffling should distribute answers across options instead of always A');
});

test('MCQ Integrity: Exact screenshot regression ($200 + $150 + $100 = $450) repairs claimed A ($400) -> B ($450)', () => {
  // Exact failure case from user screenshot:
  // Claimed correctAnswer was "A" ($400), while explanation proved Total = $200 + $150 + $100 = $450 (Option B).
  const corruptedQuestion = {
    question: 'If you spend $200 on groceries, $150 on utilities, and $100 on entertainment, what are your total expenses?',
    options: ['$400', '$450', '$350', '$300'],
    correctAnswer: 'A',
    explanation: 'Total expenses can be calculated by adding all the expenses: Total = $200 + $150 + $100 = $450.',
  };

  const mismatch = detectExplanationAnswerMismatch({
    options: corruptedQuestion.options,
    claimedLetter: 'A',
    explanation: corruptedQuestion.explanation,
  });
  assert.equal(mismatch.mismatch, true);
  assert.equal(mismatch.suggestedLetter, 'B');

  const assembled = assembleVerifiedMcq(corruptedQuestion);
  assert.ok(assembled);
  assert.equal(assembled.correctAnswer, 'B');
  assert.equal(assembled.correctIndex, 1);
  assert.equal(assembled.repairedFromMismatch, true);
});

test('MCQ Integrity: Value-as-key ("$450") resolves to Option B instead of silently falling back to A', () => {
  const raw = {
    question: 'What is $200 + $150 + $100?',
    options: ['$400', '$450', '$350', '$300'],
    correctAnswer: '$450',
    explanation: 'The sum is $450.',
  };

  assert.equal(matchAnswerToOptionLetter('$450', raw.options), 'B');
  const assembled = assembleVerifiedMcq(raw);
  assert.equal(assembled.correctAnswer, 'B');
  assert.equal(assembled.correctIndex, 1);

  // Unresolvable garbage key MUST NOT default to 'A'
  assert.equal(matchAnswerToOptionLetter('unknown_value', raw.options), null);
  const unkeyed = assembleVerifiedMcq({
    question: 'Capital of Nigeria?',
    options: ['Lagos', 'Abuja', 'Kano', 'Ibadan'],
    correctAnswer: '',
    explanation: '',
  });
  assert.equal(unkeyed.correctAnswer, '');
  assert.equal(unkeyed.needsBlindVerification, true);
});

test('MCQ Integrity: Independent blind Chief Examiner verifier agrees, repairs letter-slips, and drops ambiguous/conflicting MCQs', async () => {
  const inputQuestions = [
    // Q0: Generator and Verifier agree (keep)
    {
      id: 'q0',
      type: 'mcq',
      question: 'What is 15 + 25?',
      options: ['30', '40', '45', '50'],
      correctAnswer: 'B',
      explanation: '15 + 25 = 40.',
    },
    // Q1: Generator had wrong letter A, explanation & blind verifier prove B (auto-repair to B!)
    {
      id: 'q1',
      type: 'mcq',
      question: 'If you spend $200, $150, and $100, what is the total?',
      options: ['$400', '$450', '$350', '$300'],
      correctAnswer: 'A',
      explanation: 'Total = $200 + $150 + $100 = $450.',
    },
    // Q2: Verifier flags AMBIGUOUS (drop!)
    {
      id: 'q2',
      type: 'mcq',
      question: 'Which is a prime number?',
      options: ['2', '3', '4', '6'],
      correctAnswer: 'A',
      explanation: '2 is prime.',
    },
    // Q3: True factual conflict (generator says C with contradicting explanation, verifier says D -> drop!)
    {
      id: 'q3',
      type: 'mcq',
      question: 'Conflicting fact question',
      options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
      correctAnswer: 'C',
      explanation: 'Gamma is asserted here.',
    },
    // Q4: Theory passes through untouched
    {
      id: 'q4',
      type: 'theory',
      question: 'Explain osmosis.',
      options: [],
      correctAnswer: 'Movement of water across a semi-permeable membrane.',
      explanation: 'Movement of water across a semi-permeable membrane.',
    },
  ];

  let capturedPrompt = '';
  const mockCallLLM = async (_cfg, messages) => {
    capturedPrompt = messages[1].content;
    // Blindness check: prompt MUST NOT leak claimed correctAnswer or explanation!
    assert.ok(!capturedPrompt.includes('Gamma is asserted here'), 'Verifier must not see generator explanation');
    return JSON.stringify({
      verdicts: [
        { idx: 0, solvedValue: '40', verifiedOptionText: '40', verifiedLetter: 'B', briefProof: '15 + 25 = 40.' },
        { idx: 1, solvedValue: '$450', verifiedOptionText: '$450', verifiedLetter: 'B', briefProof: '200 + 150 + 100 = 450.' },
        { idx: 2, solvedValue: '2 and 3', verifiedOptionText: '', verifiedLetter: 'AMBIGUOUS', briefProof: 'Both A and B are prime.' },
        { idx: 3, solvedValue: 'Delta', verifiedOptionText: 'Delta', verifiedLetter: 'D', briefProof: 'Delta is correct.' },
      ],
    });
  };

  const { questions, stats } = await verifyMcqBatchBlindly({
    questions: inputQuestions,
    providerCfg: { model: 'test' },
    subject: 'Mathematics',
    examLabel: 'Study Drill',
    callLLMGeneric: mockCallLLM,
  });

  assert.equal(stats.checked, 4);
  assert.equal(stats.agreed, 1);
  assert.equal(stats.repaired, 1);
  assert.equal(stats.dropped, 2);

  assert.deepEqual(
    questions.map((q) => q.id),
    ['q0', 'q1', 'q4']
  );
  assert.equal(questions[0].correctAnswer, 'B');
  assert.equal(questions[1].correctAnswer, 'B');
  assert.equal(questions[2].type, 'theory');
});

test('MathMarkdown source invariant: escapeCurrencyDollars protects currency while preserving KaTeX math', () => {
  const mathPath = path.join(__dirname, '../../web-app/src/components/ui/math-markdown.tsx');
  const src = fs.readFileSync(mathPath, 'utf8');
  assert.ok(src.includes('export function escapeCurrencyDollars'), 'MathMarkdown must export escapeCurrencyDollars');
  assert.ok(src.includes('return escapeCurrencyDollars(normalized)'), 'normalizeMathDelimiters must call escapeCurrencyDollars');
});
