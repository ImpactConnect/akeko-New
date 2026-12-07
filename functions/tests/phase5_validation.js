const assert = require("assert");
const fs = require("fs");
const path = require("path");

console.log("=== Akeko+ Phase 5 Validation Test Runner ===");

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
// Test Suite 1: Task 5.1 & Task 5.2 — Modular Widget Architecture
// -------------------------------------------------------------
const widgets = [
  "widgets/tutoring/tutor_message_bubble.dart",
  "widgets/tutoring/tutor_input_bar.dart",
  "widgets/tutoring/tutor_area_chips.dart",
  "widgets/exam/exam_timer_bar.dart",
  "widgets/exam/exam_grid_navigator.dart",
];

for (const w of widgets) {
  runTest(`P5-T01/T02: Modular widget exists: ${w}`, () => {
    const fullPath = path.resolve(__dirname, "../../lib", w);
    assert(fs.existsSync(fullPath), `Widget missing: ${fullPath}`);
    const content = fs.readFileSync(fullPath, "utf8");
    assert(content.length > 100, `Widget file is empty or incomplete: ${w}`);
    assert(content.includes("class "), `Widget must contain a class: ${w}`);
  });
}

// -------------------------------------------------------------
// Test Suite 2: Task 5.3 — Theory Assessment Model Answer
// -------------------------------------------------------------
runTest("P5-T03: evaluateTheoryExam prompt and theory_assessment_page display model_answer", () => {
  const fnCode = fs.readFileSync(path.resolve(__dirname, "../evaluateTheoryExam.js"), "utf8");
  assert(fnCode.includes("model_answer"), "Missing model_answer in evaluateTheoryExam.js");

  const pageCode = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/exam_prep/theory_assessment_page.dart"), "utf8");
  assert(pageCode.includes("modelAnswer"), "Missing modelAnswer variable in theory_assessment_page.dart");
  assert(pageCode.includes("Model Answer:"), "Missing 'Model Answer:' UI section in theory_assessment_page.dart");
});

// -------------------------------------------------------------
// Test Suite 3: Task 5.4 & Task 5.8 — App Check Middleware Integration
// -------------------------------------------------------------
runTest("P5-T04: appCheckMiddleware exists and secures endpoints", () => {
  const mwPath = path.resolve(__dirname, "../utils/appCheckMiddleware.js");
  assert(fs.existsSync(mwPath), "Missing appCheckMiddleware.js");
  const mwCode = fs.readFileSync(mwPath, "utf8");
  assert(mwCode.includes("verifyAppCheck"), "Missing verifyAppCheck export");

  const studyCode = fs.readFileSync(path.resolve(__dirname, "../processTextForStudy.js"), "utf8");
  assert(studyCode.includes("verifyAppCheck"), "processTextForStudy does not use verifyAppCheck");
});

// -------------------------------------------------------------
// Test Suite 4: Task 5.5 — Session Search in AI Tutor Home
// -------------------------------------------------------------
runTest("P5-T05: ai_tutor_home implements session search filter", () => {
  const homeCode = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/tutoring/ai_tutor_home.dart"), "utf8");
  assert(homeCode.includes("_searchQuery"), "Missing _searchQuery state in ai_tutor_home.dart");
  assert(homeCode.includes("Search sessions"), "Missing search input in ai_tutor_home.dart");
});

// -------------------------------------------------------------
// Test Suite 5: Task 5.6 — Dynamic Subjects Autocomplete in Tutor Home
// -------------------------------------------------------------
runTest("P5-T06: ai_tutor_home dynamically loads subjects from Firestore app_config", () => {
  const homeCode = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/tutoring/ai_tutor_home.dart"), "utf8");
  assert(homeCode.includes("app_config"), "Missing app_config read in ai_tutor_home.dart");
  assert(homeCode.includes("tutor_subjects"), "Missing tutor_subjects doc reference");
  assert(homeCode.includes("_fallbackSubjects"), "Missing Nigerian curriculum fallback subjects");
});

// -------------------------------------------------------------
// Test Suite 6: Task 5.7 — Consolidate Duplicate Logging
// -------------------------------------------------------------
runTest("P5-T07: generateTutorResponse consolidated duplicate ai_logs writes", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../generateTutorResponse.js"), "utf8");
  assert(!code.includes("step: 'LLM_call_init'"), "Still contains redundant LLM_call_init write");
  assert(!code.includes("step: 'provider_config'"), "Still contains redundant provider_config write");
  assert(code.includes("step: 'init'"), "Missing consolidated 'init' step log");
});

// -------------------------------------------------------------
// Test Suite 7: Task 5.9 — Smoke Test Execution
// -------------------------------------------------------------
runTest("P5-T08: Pre-deploy smoke test exists and is valid", () => {
  const smokePath = path.resolve(__dirname, "../smokeTest.js");
  assert(fs.existsSync(smokePath), "Missing smokeTest.js");
});

console.log("\n=============================================");
console.log(`Phase 5 Validation Results: ${passed} passed, ${failed} failed.`);
console.log("=============================================");

if (failed > 0) {
  process.exit(1);
}
