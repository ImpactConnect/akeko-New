/**
 * Phase 1 Validation Test Suite
 * Verifies all 10 tasks implemented in Phase 1
 */

const assert = require('assert');

console.log('--- Running Phase 1 Validation Test Suite ---');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`❌ FAIL: ${name}`, err.message);
    failed++;
  }
}

// P1-T01: Check processDocumentForStudy sets both content and text
test('P1-T01: processDocumentForStudy saves content and text', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../processDocumentForStudy.js', 'utf8');
  assert(code.includes('content: aiResponse'), 'Must contain content: aiResponse');
  assert(code.includes('text: aiResponse'), 'Must contain text: aiResponse');
});

// P1-T02: Check processTextForStudy sets both content and text
test('P1-T02: processTextForStudy saves content and text', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../processTextForStudy.js', 'utf8');
  assert(code.includes('content: aiResponse'), 'Must contain content: aiResponse');
  assert(code.includes('text: aiResponse'), 'Must contain text: aiResponse');
});

// P1-T03: Check fallback provider uses messagesForLLM || finalPrompt
test('P1-T03: generateTutorResponse fallback passes message array', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../generateTutorResponse.js', 'utf8');
  assert(code.includes('callLLMProvider(altModelCfg, messagesForLLM || finalPrompt)'), 
    'Fallback must pass messagesForLLM || finalPrompt');
});

// P1-T04: Check Pidgin language mapping in generateTTS
test('P1-T04: generateTTS supports pcm and pidgin', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../generateTTS.js', 'utf8');
  assert(code.includes("'pcm': 'Nigerian Pidgin'"), "targetMap must map 'pcm'");
  assert(code.includes("'pidgin': 'Nigerian Pidgin'"), "targetMap must map 'pidgin'");
  assert(code.includes("isPidgin"), "must handle isPidgin translation flag");
});

// P1-T05: Check Exam Simulation mode card in Flutter exam_session_setup_page
test('P1-T05: Exam Simulation card exists in mode selector', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../../lib/screens/exam_prep/exam_session_setup_page.dart', 'utf8');
  assert(code.includes("value: 'Exam'"), "Must have value: 'Exam' in _buildModeSelector");
  assert(code.includes("title: 'Exam Simulation'"), "Must have title: 'Exam Simulation'");
});

// P1-T06a: Check fetchExamQuestions accepts question_type as well as type
test('P1-T06a: fetchExamQuestions supports question_type', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../fetchExamQuestions.js', 'utf8');
  assert(code.includes('request.data.question_type || request.data.type'), 
    'Must read request.data.question_type || request.data.type');
});

// P1-T06b: Check generateExamAnswerEvaluation validation for theory questions
test('P1-T06b: generateExamAnswerEvaluation allows empty options for theory', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../generateExamAnswerEvaluation.js', 'utf8');
  assert(!code.includes('if (!question || !options || !student_answer)'), 
    'Must not block when options is empty/null');
  assert(code.includes('if (!question || !student_answer)'), 
    'Must validate question and student_answer');
});

// P1-T07: Check options.join("\n") newline fix
test('P1-T07: examAIHelpers joins options with actual newline', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../examAIHelpers.js', 'utf8');
  assert(!code.includes('options?.join("\\\\n")'), 'Must not join with double backslash newline');
  assert(code.includes('options?.join("\\n")'), 'Must join with actual newline string');
});

// P1-T08: Check dead if (false) removed from exam summary
test('P1-T08: Dead if (false) removed from exam_summary_page.dart', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../../lib/screens/exam_prep/exam_summary_page.dart', 'utf8');
  assert(!code.includes('if (false)'), 'Must not contain if (false)');
  assert(!code.includes('Copy Q&A JSON'), 'Must not contain dead Copy Q&A JSON');
});

// P1-T09: Check security restrictions on public AI endpoints
test('P1-T09a: evaluateTheoryExamHttp requires Bearer token', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../evaluateTheoryExam.js', 'utf8');
  assert(code.includes('verifyIdToken'), 'evaluateTheoryExamHttp must verify ID token');
  assert(code.includes('decodedUid !== uid'), 'evaluateTheoryExamHttp must check uid match');
});

test('P1-T09b: examHint & examEvaluate require request.auth', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../examAIHelpers.js', 'utf8');
  assert(code.includes('if (!request.auth)'), 'Must require request.auth');
  assert(!code.includes('invoker: "public"'), 'invoker: "public" must be removed from examAIHelpers');
});

test('P1-T09c: processImageForOCR requires and verifies Bearer token', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../processImageForOCR.js', 'utf8');
  assert(code.includes('verifyIdToken'), 'processImageForOCR must verify ID token');
  assert(code.includes('decodedUid !== uid'), 'processImageForOCR must check uid match');
});

// P1-T10: Check CORS headers on all 5 HTTP exam functions
test('P1-T10: All 5 HTTP exam functions have CORS middleware', () => {
  const fs = require('fs');
  const files = [
    'generateExamExplainQuestion.js',
    'generateExamAnalyzeResults.js',
    'generateExamAnswerEvaluation.js',
    'generateExamTeachTopic.js',
    'generateExamExplainLike10.js',
  ];
  for (const file of files) {
    const code = fs.readFileSync(__dirname + '/../' + file, 'utf8');
    assert(code.includes("cors(req, res"), `${file} must be wrapped with cors`);
  }
});

// P1-T11: Check dynamic cloud function hostname in generateTutorResponse
test('P1-T11: generateTutorResponse uses dynamic project and region', () => {
  const fs = require('fs');
  const code = fs.readFileSync(__dirname + '/../generateTutorResponse.js', 'utf8');
  assert(!code.includes("hostname: 'us-central1-akeko-b7b96.cloudfunctions.net'"), 
    'Must not hardcode us-central1-akeko-b7b96');
  assert(code.includes('${region}-${projectId}.cloudfunctions.net'), 
    'Must use dynamic region and project ID');
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
