const assert = require("assert");
const fs = require("fs");
const path = require("path");

console.log("=== Akeko+ Phase 3 Validation Test Runner ===");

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
// Test Suite 1: Task 3.1 — summarizeNote Focus Areas Extraction
// -------------------------------------------------------------
runTest("P3-T01: summarizeNote extracts real focus areas and returns them", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../summarizeNote.js"), "utf8");
  assert(code.includes("focusAreasPrompt"), "Missing focusAreasPrompt in summarizeNote.js");
  assert(code.includes("focus_areas: focusAreas"), "focus_areas is still returning empty or not mapped to focusAreas");
  assert(!code.includes("focus_areas: []"), "Still hardcoding focus_areas: []");
});

// -------------------------------------------------------------
// Test Suite 2: Task 3.2 — TTS Language in Note Summary
// -------------------------------------------------------------
runTest("P3-T02: ai_tutor_summary_page tracks and uses _currentDisplayLang for TTS", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/tutoring/ai_tutor_summary_page.dart"), "utf8");
  assert(code.includes("String _currentDisplayLang"), "Missing _currentDisplayLang state");
  assert(code.includes("_currentDisplayLang = targetLang"), "Not updating _currentDisplayLang on translation");
  assert(code.includes("'lang': _currentDisplayLang"), "Read aloud still hardcodes en-US instead of _currentDisplayLang");
});

// Stub firebase-admin in require cache before requiring any function modules
const Module = require('module');
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'firebase-admin') {
    return {
      firestore: Object.assign(() => ({
        collection: () => ({ doc: () => ({ get: async () => ({ exists: false }), set: async () => {} }) }),
      }), {
        FieldValue: { serverTimestamp: () => new Date() }
      })
    };
  }
  return originalRequire.apply(this, arguments);
};

// -------------------------------------------------------------
// Test Suite 3: Task 3.3 — User-Scoped Tutor Cache Key
// -------------------------------------------------------------
const { generateCacheKey } = require("../tutorCache");

runTest("P3-T03a: tutorCache generates user-isolated cache keys", () => {
  const keyUser1 = generateCacheKey("user-1", "Biology", "SS2", "Cells", "What is mitosis?", "qa");
  const keyUser2 = generateCacheKey("user-2", "Biology", "SS2", "Cells", "What is mitosis?", "qa");
  assert.notStrictEqual(keyUser1, keyUser2, "Cache keys for different users must NOT match");
  assert.strictEqual(typeof keyUser1, "string");
  assert.strictEqual(keyUser1.length, 64, "Expected SHA256 hex string (64 chars)");
});

runTest("P3-T03b: tutorCache supports legacy 5-parameter callers gracefully", () => {
  const key = generateCacheKey("Biology", "SS2", "Cells", "What is mitosis?", "qa");
  assert.strictEqual(typeof key, "string");
  assert.strictEqual(key.length, 64);
});

runTest("P3-T03c: generateTutorResponse passes uid to generateCacheKey", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../generateTutorResponse.js"), "utf8");
  assert(code.includes("generateCacheKey(uid,"), "generateTutorResponse does not pass uid to generateCacheKey");
});

// -------------------------------------------------------------
// Test Suite 4: Task 3.4 — Background TTS Pre-generation Updates Cache
// -------------------------------------------------------------
runTest("P3-T04: generateTutorResponse updates cache with pre-generated voiceUrl", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../generateTutorResponse.js"), "utf8");
  assert(code.includes("setCachedResponse(cacheKey, llmText, generatedVoiceUrl,"), "Missing cache update after background TTS completes");
  assert(code.includes("resStream.on('data'"), "Missing HTTP response stream handler for background TTS");
});

// -------------------------------------------------------------
// Test Suite 5: Task 3.5 — Voice Tutor Context Window & Max Tokens
// -------------------------------------------------------------
runTest("P3-T05: voiceTutorQuery increases history to 10 turns and max_tokens to 600", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../voiceTutorQuery.js"), "utf8");
  assert(code.includes("MAX_HISTORY_TURNS = 10"), "Missing MAX_HISTORY_TURNS = 10");
  assert(code.includes("max_tokens: 600"), "Missing max_tokens: 600 in LLM completion params");
  assert(!code.includes("chatHistory.slice(-4)"), "Still contains legacy slice(-4)");
});

// -------------------------------------------------------------
// Test Suite 6: Tasks 3.6 & 3.7 — TutorService Class & Cascade Deletion
// -------------------------------------------------------------
runTest("P3-T06 & P3-T07: TutorService exists with session management and cascade delete", () => {
  const servicePath = path.resolve(__dirname, "../../lib/services/tutor_service.dart");
  assert(fs.existsSync(servicePath), "Missing lib/services/tutor_service.dart");
  const code = fs.readFileSync(servicePath, "utf8");
  assert(code.includes("createSession"), "Missing createSession method");
  assert(code.includes("messagesStream"), "Missing messagesStream method");
  assert(code.includes("deleteSession"), "Missing deleteSession method");
  assert(code.includes("batch.delete"), "Missing batch deletion for sub-collection messages");
  assert(code.includes("sendTutorMessage"), "Missing sendTutorMessage method");
});

runTest("P3-T07b: ai_tutor_home uses TutorService for session deletion", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/tutoring/ai_tutor_home.dart"), "utf8");
  assert(code.includes("TutorService().deleteSession"), "ai_tutor_home does not use TutorService().deleteSession");
});

// -------------------------------------------------------------
// Test Suite 7: Task 3.8 — PPT/PPTX Clean Handling
// -------------------------------------------------------------
runTest("P3-T08: ai_tutor_note_intro restricts file picking and cleans PPT UX", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/tutoring/ai_tutor_note_intro.dart"), "utf8");
  assert(code.includes("allowedExtensions: ['pdf', 'docx', 'doc', 'txt', 'png', 'jpg', 'jpeg']"), "Missing allowedExtensions in FilePicker");
  assert(!code.includes("PPT support is coming soon; uploaded for reference"), "Still displays broken 'coming soon; uploaded for reference' message");
});

// -------------------------------------------------------------
// Test Suite 8: Task 3.9 — Gated Debug Logging
// -------------------------------------------------------------
runTest("P3-T09: Debug logging is gated by kDebugMode / NODE_ENV", () => {
  const examCode = fs.readFileSync(path.resolve(__dirname, "../../lib/screens/exam_prep/exam_question_page.dart"), "utf8");
  assert(examCode.includes("if (kDebugMode)"), "Missing kDebugMode gate in exam_question_page.dart");

  const fnCode = fs.readFileSync(path.resolve(__dirname, "../fetchExamQuestions.js"), "utf8");
  assert(fnCode.includes('process.env.NODE_ENV !== "production"'), "Missing NODE_ENV gate in fetchExamQuestions.js");
});

// -------------------------------------------------------------
// Test Suite 9: Task 3.10 — processTextForStudy Functions v2 Migration
// -------------------------------------------------------------
runTest("P3-T10: processTextForStudy uses Firebase Functions v2 onRequest", () => {
  const code = fs.readFileSync(path.resolve(__dirname, "../processTextForStudy.js"), "utf8");
  assert(code.includes("const { onRequest } = require('firebase-functions/v2/https')"), "Not using v2 onRequest");
  assert(code.includes("exports.processTextForStudy = onRequest({ cors: true"), "Missing v2 onRequest configuration");
});

console.log("\n=============================================");
console.log(`Phase 3 Validation Results: ${passed} passed, ${failed} failed.`);
console.log("=============================================");

if (failed > 0) {
  process.exit(1);
}
