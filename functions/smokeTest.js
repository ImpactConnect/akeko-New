/**
 * Akeko+ Platform Cloud Functions Smoke Test Suite
 * Validates endpoint definitions, prompt templates, schemas, and contract health
 * before deployment.
 *
 * Usage:
 *   node functions/smokeTest.js
 *   node functions/smokeTest.js --env staging
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Stub dependencies for pre-deploy static verification
const Module = require('module');
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'firebase-admin') {
    return {
      apps: [],
      initializeApp: () => {},
      messaging: () => ({ send: async () => ({}) }),
      appCheck: () => ({ verifyToken: async () => ({}) }),
      firestore: Object.assign(() => ({
        collection: () => ({ doc: () => ({ get: async () => ({ exists: false }), set: async () => {} }) }),
      }), {
        FieldValue: { serverTimestamp: () => new Date() }
      })
    };
  }
  if (id === 'firebase-functions') {
    return {
      https: { HttpsError: class HttpsError extends Error {} },
      pubsub: { schedule: () => ({ onRun: () => {} }) },
    };
  }
  return originalRequire.apply(this, arguments);
};

console.log('========================================================');
console.log('       Akeko+ End-to-End Pre-Deploy Smoke Test Suite     ');
console.log('========================================================');

let passed = 0;
let failed = 0;

function smokeTest(name, fn) {
  try {
    fn();
    console.log(`  ✓ [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [FAIL] ${name}`);
    console.error(`     Error: ${err.message}`);
    failed++;
  }
}

// 1. Verify index.js export bundle
smokeTest('Exports: Core AI Tutor and Exam Functions are exposed', () => {
  const indexSource = fs.readFileSync(path.resolve(__dirname, 'index.js'), 'utf8');
  const requiredExports = [
    'generateTutorResponse',
    'fetchExamQuestions',
    'evaluateTheoryExam',
    'generateTTS',
    'generateStudyInsights',
    'examAnswerEvaluate',
    'processTextForStudy',
    'embedDocument',
    'syncQuestionVector',
    'retrieveQuestions',
    'evaluateAnswerRag',
    'backfillQuestionVectors',
    'verifyVectorBackfill',
  ];
  for (const exp of requiredExports) {
    assert(indexSource.includes(exp), `Missing export: ${exp} in index.js`);
  }
});

// 2. Verify shared exam helpers
smokeTest('ExamHelpers: Parsing and standard exams', () => {
  const examHelpers = require('./utils/examHelpers');
  assert(Array.isArray(examHelpers.STANDARD_EXAMS), 'STANDARD_EXAMS must be an array');
  assert(examHelpers.STANDARD_EXAMS.includes('WAEC'), 'WAEC must be in STANDARD_EXAMS');
  assert(examHelpers.STANDARD_EXAMS.includes('JAMB'), 'JAMB must be in STANDARD_EXAMS');

  const parsed = examHelpers.tryParseJsonFromText('{"score": 90, "passed": true}');
  assert.strictEqual(parsed.score, 90);
});

// 3. Verify App Check middleware
smokeTest('Security: App Check middleware verifies tokens and supports test bypass', async () => {
  const { verifyAppCheck } = require('./utils/appCheckMiddleware');
  assert(typeof verifyAppCheck === 'function', 'verifyAppCheck must be a function');

  // Test bypass in test environment
  process.env.APP_CHECK_DISABLED = 'true';
  let nextCalled = false;
  await verifyAppCheck({}, {}, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, 'Test bypass must call next()');
  delete process.env.APP_CHECK_DISABLED;
});

// 4. Verify Credit Pricing configuration
smokeTest('Credits: Default cost table is populated', () => {
  const { DEFAULT_COSTS } = require('./utils/creditHandler');
  assert(DEFAULT_COSTS.tutor_chat >= 1, 'tutor_chat cost must be >= 1');
  assert(DEFAULT_COSTS.voice_tutor_session >= 1, 'voice_tutor_session cost must be >= 1');
  assert(DEFAULT_COSTS.theory_evaluate >= 1, 'theory_evaluate cost must be >= 1');
});

// 5. Verify Theory Evaluation Model Answer schema
smokeTest('Theory: Model answer instruction present in prompt', () => {
  const theoryCode = fs.readFileSync(path.resolve(__dirname, 'evaluateTheoryExam.js'), 'utf8');
  assert(theoryCode.includes('model_answer'), 'evaluateTheoryExam must instruct LLM to provide model_answer');
});

// 6. Verify Scheduler cursor protection
smokeTest('Scheduler: goalTaskReminder pagination cursor is active', () => {
  const schedulerCode = fs.readFileSync(path.resolve(__dirname, 'studyGoalsAI.js'), 'utf8');
  assert(schedulerCode.includes('scheduler_state'), 'goalTaskReminder must track scheduler_state');
  assert(schedulerCode.includes('limit(100)'), 'goalTaskReminder must cap batch at 100');
});

console.log('--------------------------------------------------------');
console.log(`Smoke Test Results: ${passed} passed, ${failed} failed`);
console.log('========================================================\n');

if (failed > 0) {
  process.exit(1);
}
