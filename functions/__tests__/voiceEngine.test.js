const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { generateTTSCacheKey } = require('../ttsCache');
const {
  normalizeLanguage,
  toBCP47,
  getDefaultGreeting,
  resolveSpitchVoice,
  resolve9jaLingoVoice,
  resolveAudioExtension,
  isWhisperHallucination,
  normalizeTextForSpeech,
  needsYorubaDiacritics,
  maskSecret,
  verifyVoiceRequestAuth,
  buildVoiceSystemPrompt,
  DEFAULT_VOICE_PROMPT,
} = require('../utils/voiceEngineUtils');

test('normalizeLanguage & toBCP47 support all 5 Nigerian platform languages', () => {
  assert.equal(normalizeLanguage('yo-NG'), 'yo');
  assert.equal(normalizeLanguage('Yoruba'), 'yo');
  assert.equal(normalizeLanguage('ig_NG'), 'ig');
  assert.equal(normalizeLanguage('Hausa'), 'ha');
  assert.equal(normalizeLanguage('pcm-NG'), 'pidgin');
  assert.equal(normalizeLanguage('Nigerian Pidgin'), 'pidgin');
  assert.equal(normalizeLanguage(undefined), 'en');

  assert.equal(toBCP47('yo'), 'yo-NG');
  assert.equal(toBCP47('ig'), 'ig-NG');
  assert.equal(toBCP47('ha'), 'ha-NG');
  assert.equal(toBCP47('pidgin'), 'pcm-NG');
  assert.equal(toBCP47('en'), 'en-NG');
});

test('getDefaultGreeting returns localized greeting including Pidgin', () => {
  const pidginGreeting = getDefaultGreeting('pcm', { subject: 'Physics', level: 'SS3', topic: 'Waves' });
  assert.match(pidginGreeting, /How far/i);
  assert.match(pidginGreeting, /Physics/);
  assert.match(pidginGreeting, /Waves/);

  const yoGreeting = getDefaultGreeting('yo-NG', { subject: 'Biology', level: 'SS2', topic: 'Osmosis' });
  assert.match(yoGreeting, /Ẹ káabọ̀/);
});

test('normalizeTextForSpeech converts academic notation & strips Markdown while keeping Yoruba/Igbo diacritics', () => {
  const input = '**Osmosis** moves `H₂O` across a membrane when $x^2 >= 4$ and `\\frac{a}{b}` is 50%. Ẹ káabọ̀, Ọlọ́run ṣeun, ị dị mma!';
  const out = normalizeTextForSpeech(input);
  assert.ok(!out.includes('**'));
  assert.ok(!out.includes('`'));
  assert.match(out, /H two O/);
  assert.match(out, /x squared/);
  assert.match(out, /greater than or equal to/);
  assert.match(out, /a over b/);
  assert.match(out, /50 percent/);
  assert.match(out, /Ẹ káabọ̀/);
  assert.match(out, /Ọlọ́run/);
  assert.match(out, /ị dị mma/);
});

test('needsYorubaDiacritics only triggers for unmarked Yoruba text (saves API cost)', () => {
  assert.equal(needsYorubaDiacritics('E kaabo si ile eko wa loni', 'yo'), true);
  assert.equal(needsYorubaDiacritics('Ẹ káabọ̀ sí ilé ẹ̀kọ́ wa lónìí', 'yo'), false);
  assert.equal(needsYorubaDiacritics('This is plain English text', 'en'), false);
  assert.equal(needsYorubaDiacritics('Bawo ni', 'yo'), false); // < 3 words
});

test('resolveAudioExtension maps browser webm/ogg/mp4 and mobile wav accurately', () => {
  assert.deepEqual(resolveAudioExtension('audio/webm;codecs=opus'), { ext: 'webm', cleanMime: 'audio/webm' });
  assert.deepEqual(resolveAudioExtension('audio/ogg;codecs=opus'), { ext: 'ogg', cleanMime: 'audio/ogg' });
  assert.deepEqual(resolveAudioExtension('audio/mp4'), { ext: 'm4a', cleanMime: 'audio/mp4' });
  assert.deepEqual(resolveAudioExtension('audio/wav'), { ext: 'wav', cleanMime: 'audio/wav' });
  assert.deepEqual(resolveAudioExtension('audio/mpeg'), { ext: 'mp3', cleanMime: 'audio/mpeg' });
});

test('isWhisperHallucination catches silent-clip artifacts without blocking real questions', () => {
  assert.equal(isWhisperHallucination('Thank you for watching.'), true);
  assert.equal(isWhisperHallucination('Subtitles by Amara.org'), true);
  assert.equal(isWhisperHallucination('   '), true);
  assert.equal(isWhisperHallucination('Explain Newton second law'), false);
  assert.equal(isWhisperHallucination('Ṣàlàyé osmosis fún mi'), false);
});

test('generateTTSCacheKey isolates across provider, voice, speed, and language', () => {
  const kSpitch = generateTTSCacheKey('Ẹ káabọ̀!', 'yo', { provider: 'spitch', voice: 'sade', speed: 1.0 });
  const kJalingo = generateTTSCacheKey('Ẹ káabọ̀!', 'yo', { provider: '9jalingo', voice: 'Funke', speed: 1.0 });
  const kSpitchMale = generateTTSCacheKey('Ẹ káabọ̀!', 'yo', { provider: 'spitch', voice: 'segun', speed: 1.0 });
  const kSpitchFast = generateTTSCacheKey('Ẹ káabọ̀!', 'yo', { provider: 'spitch', voice: 'sade', speed: 1.15 });
  const kSpitchSame = generateTTSCacheKey('  Ẹ káabọ̀!  ', 'yo', { provider: 'spitch', voice: 'sade', speed: 1 });

  assert.notEqual(kSpitch, kJalingo);
  assert.notEqual(kSpitch, kSpitchMale);
  assert.notEqual(kSpitch, kSpitchFast);
  assert.equal(kSpitch, kSpitchSame);
});

test('Spitch and 9jaLingo voice resolvers map female/male personas per Nigerian language', () => {
  assert.equal(resolveSpitchVoice('yo', 'female_01'), 'sade');
  assert.equal(resolveSpitchVoice('yo', 'male_01'), 'segun');
  assert.equal(resolveSpitchVoice('ig', 'female_01'), 'ngozi');
  assert.equal(resolveSpitchVoice('ha', 'male_01'), 'hasan');
  assert.equal(resolveSpitchVoice('en', 'femi'), 'femi');

  assert.equal(resolve9jaLingoVoice('yo', 'female_01'), 'Funke');
  assert.equal(resolve9jaLingoVoice('yo', 'male_01'), 'Tunde');
  assert.equal(resolve9jaLingoVoice('ig', 'male_01'), 'Emeka');
  assert.equal(resolve9jaLingoVoice('pidgin', 'female_01'), 'Blessing');
});

test('maskSecret masks keys safely and verifyVoiceRequestAuth rejects unauthenticated requests', async () => {
  assert.equal(maskSecret('sk-proj-1234567890abcd'), 'sk-••••abcd');
  assert.equal(maskSecret('ENV_VAR_REFERENCE'), '');
  assert.equal(maskSecret(''), '');

  await assert.rejects(
    () => verifyVoiceRequestAuth({ headers: {} }, 'spoofed-uid'),
    (err) => err.status === 401
  );
});

test('buildVoiceSystemPrompt fills all template variables cleanly', () => {
  const prompt = buildVoiceSystemPrompt(DEFAULT_VOICE_PROMPT, {
    subject: 'Chemistry',
    level: 'SS3',
    topic: 'Electrolysis',
    language: 'yo',
    chatSummary: 'Student reviewed cathode vs anode.',
  });
  assert.match(prompt, /Chemistry/);
  assert.match(prompt, /SS3/);
  assert.match(prompt, /Electrolysis/);
  assert.match(prompt, /Yoruba/);
  assert.match(prompt, /cathode vs anode/);
});

test('Security & Export integrity: firestore.rules locks tutor_ai + tutor_ai_secrets and index.js exports voice functions', () => {
  const rules = fs.readFileSync(path.join(__dirname, '../../firebase/firestore.rules'), 'utf8');
  assert.match(rules, /match \/tutor_ai\/public_voice_status/);
  assert.match(rules, /match \/tutor_ai\/\{document=\*\*\}\s*\{\s*allow read, write: if isAdmin\(\);/m);
  assert.match(rules, /match \/tutor_ai_secrets\/\{docId\}\s*\{\s*allow read, write: if false;/m);

  const indexJs = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const mainBlock = indexJs.slice(indexJs.indexOf('// AI Tutor functions'));
  assert.match(mainBlock, /exports\.voiceTutorQuery\s*=/);
  assert.match(mainBlock, /exports\.manageVoiceEngineConfig\s*=/);
  assert.match(mainBlock, /exports\.createVoiceSession\s*=/);
  assert.match(mainBlock, /exports\.generateTTS\s*=/);
  assert.ok(!mainBlock.includes('exports.processAudioForSTT'), 'Legacy processAudioForSTT must be retired');
});
