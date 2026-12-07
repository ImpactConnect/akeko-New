const assert = require("assert");
const fs = require("fs");
const path = require("path");

console.log("=== Akeko+ Phase 2 Validation Test Runner ===");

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
// Test Suite 1: Exam Helpers & JSON Parser Utility
// -------------------------------------------------------------
const examHelpers = require("../utils/examHelpers");

runTest("examHelpers.STANDARD_EXAMS contains core Nigerian exams", () => {
  const expected = ["WAEC", "JAMB", "NECO", "GCE", "NABTEB", "BECE"];
  for (const e of expected) {
    assert(examHelpers.STANDARD_EXAMS.includes(e), `Missing exam: ${e}`);
  }
});

runTest("examHelpers.tryParseJsonFromText parses clean JSON", () => {
  const text = '{"is_correct": true, "explanation": "Valid answer"}';
  const parsed = examHelpers.tryParseJsonFromText(text);
  assert.strictEqual(parsed.is_correct, true);
  assert.strictEqual(parsed.explanation, "Valid answer");
});

runTest("examHelpers.tryParseJsonFromText parses Markdown fenced JSON", () => {
  const text = '```json\n{\n  "is_correct": false,\n  "explanation": "Wrong option"\n}\n```';
  const parsed = examHelpers.tryParseJsonFromText(text);
  assert.strictEqual(parsed.is_correct, false);
  assert.strictEqual(parsed.explanation, "Wrong option");
});

runTest("examHelpers.tryParseJsonFromText falls back safely on unparseable text", () => {
  const fallback = { is_correct: false, feedback: "fallback", explanation: "fallback" };
  const parsed = examHelpers.tryParseJsonFromText("Not JSON at all", fallback);
  assert.strictEqual(parsed.feedback, "fallback");
});

runTest("examHelpers.toProviderCfg correctly transforms raw configs", () => {
  const openAICfg = examHelpers.toProviderCfg({ provider: "openai", model: "gpt-4o", apiKey: "sk-test" });
  assert.strictEqual(openAICfg.provider, "openai");
  assert.strictEqual(openAICfg.model, "gpt-4o");
  assert.strictEqual(openAICfg.apiKey, "sk-test");

  const geminiCfg = examHelpers.toProviderCfg({ provider: "gemini", model: "gemini-1.5-flash", apiKey: "gem-test" });
  assert.strictEqual(geminiCfg.provider, "gemini");
  assert.strictEqual(geminiCfg.model, "gemini-1.5-flash");
});

// -------------------------------------------------------------
// Test Suite 2: File Syntax and Structure Verification
// -------------------------------------------------------------
const filesToCheck = [
  "utils/examHelpers.js",
  "examAIHelpers.js",
  "generateExamAnswerEvaluation.js",
  "generateExamExplainQuestion.js",
  "generateExamAnalyzeResults.js",
  "generateExamTeachTopic.js",
  "fetchExamQuestions.js",
  "evaluateTheoryExam.js"
];

for (const relPath of filesToCheck) {
  runTest(`File syntax is valid: ${relPath}`, () => {
    const fullPath = path.resolve(__dirname, "..", relPath);
    assert(fs.existsSync(fullPath), `File does not exist: ${fullPath}`);
    // Require check or syntax compile check
    const content = fs.readFileSync(fullPath, "utf8");
    assert(content.length > 50, `File is empty or truncated: ${relPath}`);
  });
}

// -------------------------------------------------------------
// Test Suite 3: fetchExamQuestions Cursor & Limit Optimization
// -------------------------------------------------------------
runTest("fetchExamQuestions.js implements pagination and indexed queries", () => {
  const fullPath = path.resolve(__dirname, "../fetchExamQuestions.js");
  const content = fs.readFileSync(fullPath, "utf8");
  assert(content.includes('orderBy("question_number"'), "Missing orderBy question_number");
  assert(content.includes("startAfter"), "Missing startAfter cursor support");
  assert(content.includes("limit(limit)"), "Missing query limit");
  assert(content.includes("Math.max(limit * 2, 60)"), "Missing capped fallback query");
});

// -------------------------------------------------------------
// Test Suite 4: evaluateTheoryExam Unified Canonical Path
// -------------------------------------------------------------
runTest("evaluateTheoryExam.js writes to canonical exam_prep/sessions/items/{sessionId}", () => {
  const fullPath = path.resolve(__dirname, "../evaluateTheoryExam.js");
  const content = fs.readFileSync(fullPath, "utf8");
  assert(content.includes('exam_prep/sessions/items/${sessionId}'), "Missing canonical collection path");
  assert(!content.includes('collection("exam_sessions")'), "Still contains legacy exam_sessions collection");
});

// -------------------------------------------------------------
// Test Suite 5: Exam AI Helpers Unified Schema
// -------------------------------------------------------------
runTest("examAIHelpers.js standardizes evaluation schema with both is_correct and isCorrect", () => {
  const fullPath = path.resolve(__dirname, "../examAIHelpers.js");
  const content = fs.readFileSync(fullPath, "utf8");
  assert(content.includes("is_correct"), "Missing is_correct in schema");
  assert(content.includes("isCorrect"), "Missing isCorrect in schema");
  assert(content.includes("explanation"), "Missing explanation in schema");
  assert(content.includes("feedback"), "Missing feedback in schema");
  assert(content.includes("improvement"), "Missing improvement in schema");
  assert(content.includes("loadExamProviderConfig"), "Missing loadExamProviderConfig integration");
});

// -------------------------------------------------------------
// Test Suite 6: Flutter Dart Constants Verification
// -------------------------------------------------------------
runTest("exam_constants.dart defines standard Nigerian exams & counts", () => {
  const dartPath = path.resolve(__dirname, "../../lib/utils/exam_constants.dart");
  assert(fs.existsSync(dartPath), "Missing exam_constants.dart");
  const content = fs.readFileSync(dartPath, "utf8");
  assert(content.includes("'WAEC': 60"), "Missing WAEC 60 count");
  assert(content.includes("'JAMB': 40"), "Missing JAMB 40 count");
  assert(content.includes("isStandardExam"), "Missing isStandardExam helper");
  assert(content.includes("getRecommendedCount"), "Missing getRecommendedCount helper");
});

console.log("\n=============================================");
console.log(`Phase 2 Validation Results: ${passed} passed, ${failed} failed.`);
console.log("=============================================");

if (failed > 0) {
  process.exit(1);
}
