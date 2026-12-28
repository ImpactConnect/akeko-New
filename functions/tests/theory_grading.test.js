const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { _internals } = require('../evaluateTheoryExam');

test('Theory: formatAnswers preserves max_marks, marking_points, and handwriting scans', () => {
  const answers = [
    {
      question: 'Answer all parts of this Physics mechanics question.',
      image_url: 'https://example.com/pulley.png',
      handwriting_image_data_url: 'data:image/jpeg;base64,/9j/FAKE',
      sub_questions: [
        {
          id: '1a',
          label: '1a',
          text: 'Define acceleration.',
          max_marks: 2,
          marking_points: ['Rate of change of velocity with time', 'SI unit m/s^2'],
        },
        {
          id: '1b',
          label: '1b',
          text: 'Calculate velocity after 5s.',
          max_marks: 6,
        },
      ],
      sub_answers: {
        '1a': 'Rate of change of velocity per second.',
      },
    },
  ];

  const out = _internals.formatAnswers(answers);
  assert.equal(out.totalMaxMarks, 8);
  assert.equal(out.imageUrls.length, 2);
  assert.match(out.formattedAnswers, /\[1a \| Max 2 marks\]/);
  assert.match(out.formattedAnswers, /\[1b \| Max 6 marks\]/);
  assert.match(out.formattedAnswers, /Marking Guide: Rate of change of velocity with time; SI unit m\/s\^2/);
  assert.match(out.formattedAnswers, /Handwritten Working Image #2/);
  assert.equal(out.expectedLayout.length, 1);
  assert.equal(out.expectedLayout[0].parts.length, 2);
  assert.equal(out.expectedLayout[0].parts[1].hasAns, true, 'Handwritten sheet counts as response for part 1b');
});

test('Theory: normalizeTheoryEvaluationResult computes weighted partial credit and forces blank to 0', () => {
  const expectedLayout = [
    {
      questionIndex: 0,
      parts: [
        { label: '1a', maxMarks: 4, hasAns: true },
        { label: '1b', maxMarks: 6, hasAns: true },
        { label: '1c', maxMarks: 5, hasAns: false },
      ],
    },
  ];

  const llmRaw = {
    questions: [
      {
        question_index: 0,
        sub_evaluations: [
          {
            label: '1a',
            awarded: 3,
            max_marks: 4,
            points_hit: ['Stated formula', 'Correct substitution', 'Accurate value'],
            points_missed: ['Missing SI unit'],
            reason: 'Good work',
            model_answer: 'a = (v - u)/t = 4 m/s^2',
          },
          {
            label: '1b',
            awarded: 99, // intentionally over max to test clamping
            max_marks: 6,
            reason: 'Full marks',
          },
          {
            label: '1c',
            awarded: 4, // intentionally non-zero on unanswered part to test zero enforcement
            max_marks: 5,
          },
        ],
        feedback: 'Solid attempt overall.',
      },
    ],
    weaknesses: ['Kinematics graphs'],
  };

  const normalized = _internals.normalizeTheoryEvaluationResult(llmRaw, expectedLayout);
  assert.equal(normalized.max_total, 15);
  assert.equal(normalized.total_score, 9, '3 + clamped(6) + blank(0) = 9');
  assert.equal(normalized.percentage, 60);
  assert.equal(normalized.questions[0].sub_evaluations[0].awarded, 3);
  assert.equal(normalized.questions[0].sub_evaluations[0].is_correct, true);
  assert.equal(normalized.questions[0].sub_evaluations[1].awarded, 6);
  assert.equal(normalized.questions[0].sub_evaluations[2].awarded, 0);
  assert.equal(normalized.questions[0].sub_evaluations[2].is_correct, false);
  assert.deepEqual(normalized.weaknesses, ['Kinematics graphs']);
});

test('Theory: backend & web wiring invariants stay intact', () => {
  const engineSrc = fs.readFileSync(path.resolve(__dirname, '../examPrepEngine.js'), 'utf8');
  assert.match(engineSrc, /action === 'grade_theory_batch'/);
  assert.match(engineSrc, /buildTheoryStrictnessInstruction/);
  assert.match(engineSrc, /TRANSCRIBED HANDWRITTEN WORKING SHEET/);

  const ragSrc = fs.readFileSync(path.resolve(__dirname, '../evaluateAnswerRag.js'), 'utf8');
  assert.match(ragSrc, /buildMultimodalUserMessage/);
  assert.match(ragSrc, /formatQuestionContextBlock/);

  const webExamPage = fs.readFileSync(
    path.resolve(__dirname, '../../web-app/src/app/(workspace)/exam-prep/page.tsx'),
    'utf8'
  );
  assert.match(webExamPage, /callGradeTheoryBatch/);
  assert.match(webExamPage, /hasTheoryResponse/);
  assert.match(webExamPage, /computeSessionWeightedScore/);
});
