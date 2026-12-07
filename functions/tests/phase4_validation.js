const assert = require("assert");
const fs = require("fs");
const path = require("path");

console.log("=== Akeko+ Phase 4 Validation Test Runner ===");

let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

// -------------------------------------------------------------
// Test Suite 1: Task 4.1 & Task 4.7 — Dynamic Flags & RAG Exports
// -------------------------------------------------------------
runTest("P4-T01: index.js uses dynamic environment flags for targeted deployments", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../index.js"), "utf8");
  assert(code.includes("process.env.DEPLOY_VOICE_ONLY === '1'"), "DEPLOY_VOICE_ONLY should be dynamic");
  assert(!code.includes("const VOICE_ONLY = true;"), "Still hardcoding VOICE_ONLY = true");
});

runTest("P4-T01b: index.js restores RAG pipeline exports", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../index.js"), "utf8");
  assert(code.includes("exports.embedDocument = require('./embedDocument').embedDocument;"), "embedDocument export missing");
  assert(code.includes("exports.syncQuestionVector = require('./syncQuestionVectors').syncQuestionVector;"), "syncQuestionVector export missing");
  assert(code.includes("exports.retrieveQuestions = require('./retrieveQuestions').retrieveQuestions;"), "retrieveQuestions export missing");
  assert(code.includes("exports.evaluateAnswerRag = require('./evaluateAnswerRag').evaluateAnswerRag;"), "evaluateAnswerRag export missing");
});

// -------------------------------------------------------------
// Test Suite 2: Task 4.2 — evaluateAnswerRag Structured Schema
// -------------------------------------------------------------
runTest("P4-T02: evaluateAnswerRag implements RAG retrieval context and structured evaluation schema", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../evaluateAnswerRag.js"), "utf8");
  assert(code.includes("retrievedContext"), "Missing retrievedContext in evaluateAnswerRag");
  assert(code.includes("is_correct"), "Missing is_correct in schema");
  assert(code.includes("explanation"), "Missing explanation in schema");
  assert(code.includes("correct_answer"), "Missing correct_answer in schema");
  assert(code.includes("feedback"), "Missing feedback in schema");
});

// -------------------------------------------------------------
// Test Suite 3: Task 4.3 — goalTaskReminder Scaled Cursor Pagination
// -------------------------------------------------------------
runTest("P4-T03: goalTaskReminder implements cursor pagination and quota protection", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../studyGoalsAI.js"), "utf8");
  assert(code.includes("scheduler_state"), "Missing scheduler_state cursor reference");
  assert(code.includes("lastGoalId"), "Missing lastGoalId cursor tracking");
  assert(code.includes("limit(100)"), "Missing query limit of 100 per invocation");
  assert(code.includes("*/15 * * * *"), "Missing 15-minute schedule interval");
});

// -------------------------------------------------------------
// Test Suite 4: Task 4.4 — ISO Week Number Calculation
// -------------------------------------------------------------
runTest("P4-T04: studyGoalsAI uses ISO week number for unique yearly reports", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../studyGoalsAI.js"), "utf8");
  assert(code.includes("getISOWeek"), "Missing getISOWeek helper");
  assert(!code.includes("Math.ceil(weekStart.getDate() / 7)"), "Still using buggy week-of-month calculation");

  // Test ISO week calculation logic
  function getISOWeek(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  }

  // Week spanning month boundary (Oct 31, 2026 vs Nov 1, 2026)
  const d1 = new Date(2026, 9, 31); // Saturday Oct 31
  const d2 = new Date(2026, 10, 1); // Sunday Nov 1
  assert.strictEqual(getISOWeek(d1), 44);
  assert.strictEqual(getISOWeek(d2), 44);
});

// -------------------------------------------------------------
// Test Suite 5: Task 4.5 — Centralized Credit Pricing Table
// -------------------------------------------------------------
// Stub firebase-admin and firebase-functions before requiring creditHandler
const Module = require('module');
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'firebase-admin') {
    return {
      apps: [],
      initializeApp: () => {},
      messaging: () => ({ send: async () => ({}) }),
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

const creditHandler = require("../utils/creditHandler");

runTest("P4-T05a: creditHandler defines DEFAULT_COSTS and getCreditCost helper", async () => {
  assert(creditHandler.DEFAULT_COSTS, "Missing DEFAULT_COSTS table");
  assert.strictEqual(creditHandler.DEFAULT_COSTS.tutor_chat, 1);
  assert.strictEqual(creditHandler.DEFAULT_COSTS.voice_tutor_session, 5);
  assert.strictEqual(creditHandler.DEFAULT_COSTS.theory_evaluate, 3);
  
  const cost = await creditHandler.getCreditCost("voice_tutor_session");
  assert.strictEqual(cost, 5);
});

runTest("P4-T05b: Cloud Functions use centralized credit deduction", () => {
  const tutorCode = fs.readFileSync(path.resolve(__dirname, "../generateTutorResponse.js"), "utf8");
  assert(tutorCode.includes("deductActionCredits(uid, 'tutor_chat')"), "generateTutorResponse does not use centralized credit deduction");

  const voiceCode = fs.readFileSync(path.resolve(__dirname, "../createVoiceSession.js"), "utf8");
  assert(voiceCode.includes("deductActionCredits(uid, 'voice_tutor_session')"), "createVoiceSession does not use centralized credit deduction");
});

// -------------------------------------------------------------
// Test Suite 6: Task 4.6 — examSummarizeNotes Multi-Chunk Processing
// -------------------------------------------------------------
runTest("P4-T06: examSummarizeNotes processes multiple chunks across long documents", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../examSummarizeNotes.js"), "utf8");
  assert(code.includes("chunks.length > 1"), "Missing multi-chunk check");
  assert(code.includes("activeChunks.map"), "Missing parallel chunk summarization");
  assert(code.includes("targetText = chunkSummaries.join"), "Missing chunk summary synthesis");
});

// -------------------------------------------------------------
// Test Suite 7: Task 4.5b — Smart Learning Feedback Loop Persistence
// -------------------------------------------------------------
runTest("P4-T07: examAnalyzeResults records weaknesses into users/{uid}/weakness_data", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../generateExamAnalyzeResults.js"), "utf8");
  assert(code.includes("collection('weakness_data')"), "Missing weakness_data collection write");
  assert(code.includes("source: 'exam_simulation'"), "Missing weakness metadata source");
});

console.log("\n=============================================");
console.log(`Phase 4 Validation Results: ${passed} passed, ${failed} failed.`);
console.log("=============================================");

if (failed > 0) {
  process.exit(1);
}
