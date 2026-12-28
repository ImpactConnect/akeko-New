const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  PROVIDER_DEFAULTS,
  DEFAULT_TUTOR_PROMPTS,
  DEFAULT_EXAM_PROMPTS,
  normalizeProviderId,
  maskApiKey,
} = require('../utils/unifiedAiRouter');

test('normalizeProviderId & PROVIDER_DEFAULTS standardize on gemini-2.5-flash and modern endpoints', () => {
  assert.equal(normalizeProviderId('gemini'), 'google');
  assert.equal(normalizeProviderId('GOOGLE'), 'google');
  assert.equal(normalizeProviderId('OpenAI'), 'openai');
  assert.equal(normalizeProviderId('deepseek'), 'deepseek');
  assert.equal(normalizeProviderId('openrouter'), 'openrouter');
  assert.equal(normalizeProviderId('natlas'), 'natlas');

  assert.equal(PROVIDER_DEFAULTS.google.model, 'gemini-2.5-flash');
  assert.equal(PROVIDER_DEFAULTS.openai.model, 'gpt-4o-mini');
  assert.equal(PROVIDER_DEFAULTS.deepseek.model, 'deepseek-chat');
  assert.equal(PROVIDER_DEFAULTS.natlas.model, 'n-atlas-8b-instruct');
});

test('maskApiKey never leaks raw credentials', () => {
  assert.equal(maskApiKey('AIzaSyA1234567890xyzW'), 'AIz••••xyzW');
  assert.equal(maskApiKey('ENV_VAR_REFERENCE'), '');
  assert.equal(maskApiKey('ENV'), '');
  assert.equal(maskApiKey(''), '');
});

test('All 8 Tutor AI prompts and 7 Exam Prep AI prompts have production defaults', () => {
  const requiredTutor = [
    'tutor_response_prompt',
    'tutor_area_list_prompt',
    'tutor_area_teach_prompt',
    'note_study_plan_prompt',
    'homework_ocr_prompt',
    'tutor_question_teach_prompt',
    'tutor_el10_prompt',
    'guided_turn_system_addon',
  ];
  for (const key of requiredTutor) {
    assert.ok(typeof DEFAULT_TUTOR_PROMPTS[key] === 'string' && DEFAULT_TUTOR_PROMPTS[key].length > 30, `Missing tutor prompt ${key}`);
  }

  const requiredExam = [
    'question_hint',
    'explain_like_10',
    'theory_grading',
    'session_analysis',
    'pdf_question_extractor',
    'topic_detection',
    'custom_exam_generator',
  ];
  for (const key of requiredExam) {
    assert.ok(typeof DEFAULT_EXAM_PROMPTS[key] === 'string' && DEFAULT_EXAM_PROMPTS[key].length > 30, `Missing exam prompt ${key}`);
  }
});

test('Firestore rules eliminate exam_prep wildcard session leak and lock internal AI configs to isAdmin()', () => {
  const rules = fs.readFileSync(path.join(__dirname, '../../firebase/firestore.rules'), 'utf8');

  // Ensure the dangerous wildcard match /exam_prep/{document=**} is completely removed
  assert.ok(!/match\s+\/exam_prep\/\{document=\*\*\}/.test(rules), 'Wildcard /exam_prep/{document=**} must not exist');

  // Ensure scoped admin locks exist
  assert.match(rules, /match \/exam_prep\/config\s*\{\s*allow read, write: if isAdmin\(\);/m);
  assert.match(rules, /match \/exam_prep\/ai_providers\/\{document=\*\*\}\s*\{\s*allow read, write: if isAdmin\(\);/m);
  assert.match(rules, /match \/exam_prep\/system_prompts\/\{document=\*\*\}\s*\{\s*allow read, write: if isAdmin\(\);/m);
  assert.match(rules, /match \/exam_prep\/public_status\s*\{\s*allow read: if isSignedIn\(\);/m);

  // Ensure syllabus_ai internal docs are admin-locked while public_status is readable
  assert.match(rules, /match \/syllabus_ai\/public_status\s*\{\s*allow read: if isSignedIn\(\);/m);
  assert.match(rules, /match \/syllabus_ai\/\{document=\*\*\}\s*\{\s*allow read, write: if isAdmin\(\);/m);
});

test('V2 Tutor & Exam Prep Cloud Functions declare Secret Manager bindings and export manageAiPlatformConfig', () => {
  const fnDir = path.join(__dirname, '..');
  const mustDeclareSecrets = [
    'tutorSessionEngine.js',
    'examPrepEngine.js',
    'syllabusTutor.js',
    'ingestExamPdf.js',
    'summarizeNote.js',
    'processDocumentForStudy.js',
    'processImageForOCR.js',
    'backfillQuestionVectors.js',
    'aiAdminControlEngine.js',
  ];

  for (const file of mustDeclareSecrets) {
    const src = fs.readFileSync(path.join(fnDir, file), 'utf8');
    assert.match(src, /OPENAI_API_KEY/, `${file} must declare OPENAI_API_KEY`);
    assert.match(src, /GEMINI_API_KEY/, `${file} must declare GEMINI_API_KEY`);
    assert.match(src, /secrets:\s*\[/, `${file} must bind secrets array`);
  }

  const idx = require('../index.js');
  assert.equal(typeof idx.manageAiPlatformConfig, 'function');
  assert.equal(typeof idx.manageVoiceEngineConfig, 'function');
  assert.equal(typeof idx.examPrepAssistant, 'function');
  assert.equal(typeof idx.startGuidedTutorSession, 'function');
  assert.equal(typeof idx.runTutorSessionTurn, 'function');
  assert.equal(typeof idx.ingestExamPdf, 'function');
});
