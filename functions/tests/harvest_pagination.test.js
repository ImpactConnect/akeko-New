const test = require('node:test');
const assert = require('node:assert/strict');
const { _internals } = require('../harvestExamSource');
const {
  buildNextPaginatedUrl,
  createNuxtQuestionConverter,
} = require('../utils/nuxtQuestionConverter');
const { isSafePublicHttpUrl } = require('../utils/questionIngestNormalizer');

test('Acquisition: discoverNextPageUrl follows numeric pagination (myschool-style [1][2][3]...[32])', () => {
  const htmlPage1 = `
    <main>
      <div class="question">Question 1</div>
      <nav aria-label="pagination">
        <a href="/classroom/english-language?page=1" class="active">1</a>
        <a href="/classroom/english-language?page=2">2</a>
        <a href="/classroom/english-language?page=3">3</a>
        <a href="/classroom/english-language?page=32">32</a>
      </nav>
    </main>
  `;
  const next1 = _internals.discoverNextPageUrl(
    htmlPage1,
    'https://myschool.ng/classroom/english-language'
  );
  assert.equal(next1, 'https://myschool.ng/classroom/english-language?page=2');

  const next2 = _internals.discoverNextPageUrl(
    htmlPage1,
    'https://myschool.ng/classroom/english-language?page=2'
  );
  assert.equal(next2, 'https://myschool.ng/classroom/english-language?page=3');

  const next3 = _internals.discoverNextPageUrl(
    htmlPage1,
    'https://myschool.ng/classroom/english-language?page=4'
  );
  assert.equal(
    next3,
    'https://myschool.ng/classroom/english-language?page=5',
    'Falls back cleanly to page=5 when max numeric page 32 >= 5'
  );
});

test('Acquisition: discoverNextPageUrl handles href before rel="next" and /page/N', () => {
  const html = `<a href="/questions/math/page/2" rel="next">Next</a>`;
  const next = _internals.discoverNextPageUrl(html, 'https://example.org/questions/math');
  assert.equal(next, 'https://example.org/questions/math/page/2');
});

test('Acquisition: extractBestImageUrlFromTag prioritizes data-src over data: URI placeholder src', () => {
  const lazyTag = `<img src="data:image/gif;base64,R0lGODlhAQAB" data-src="/storage/questions/pulley_diagram.png" alt="Pulley setup">`;
  const url = _internals.extractBestImageUrlFromTag(lazyTag, 'https://myschool.ng/classroom/physics');
  assert.equal(url, 'https://myschool.ng/storage/questions/pulley_diagram.png');

  const nextProxyTag = `<img src="/_next/image?url=https%3A%2F%2Fcdn.example.org%2Fchem_ring.webp&w=640&q=75">`;
  const unwrapped = _internals.extractBestImageUrlFromTag(nextProxyTag, 'https://example.org/quiz');
  assert.equal(unwrapped, 'https://cdn.example.org/chem_ring.webp');

  const logoTag = `<img src="/assets/site-logo.png" alt="Site Logo">`;
  assert.equal(_internals.extractBestImageUrlFromTag(logoTag, 'https://example.org/quiz'), null);
});

test('Acquisition: htmlToStructuredAcademicText keeps image markers AND nextPageUrl before nav strip', () => {
  const html = `
    <header><img src="/images/logo.png"></header>
    <article>
      <p>Use the diagram below to answer Question 1.</p>
      <img src="data:image/svg+xml,<svg/>" data-src="https://cdn.example.org/diagram1.png" alt="Circuit">
      <p>1. Find the total resistance.</p>
    </article>
    <nav class="pagination">
      <a href="?page=2">2</a>
    </nav>
  `;
  const res = _internals.htmlToStructuredAcademicText(html, 'https://example.org/physics');
  assert.equal(res.imageCount, 1);
  assert.equal(res.nextPageUrl, 'https://example.org/physics?page=2');
  assert.match(res.markdown, /\[IMAGE: https:\/\/cdn\.example\.org\/diagram1\.png \| ALT: Circuit\]/);
});

test('Acquisition: discoverNextPageUrl handles button-based <nav aria-label="Pagination"> (Nuxt/Vue sites)', () => {
  const html = `
    <nav class="flex items-center" aria-label="Pagination">
      <button class="active">1</button>
      <button>2</button>
      <button>3</button>
      <button>21</button>
      <button>Go to</button>
    </nav>
  `;
  const next1 = _internals.discoverNextPageUrl(
    html,
    'https://myschool.ng/classroom/mathematics?exam_type=jamb&exam_year=2026&type=obj'
  );
  assert.equal(
    next1,
    'https://myschool.ng/classroom/mathematics?exam_type=jamb&exam_year=2026&type=obj&page=2'
  );

  const next21 = _internals.discoverNextPageUrl(
    html,
    'https://myschool.ng/classroom/mathematics?exam_type=jamb&exam_year=2026&type=obj&page=21'
  );
  assert.equal(next21, null, 'Stops cleanly at last page 21');
});

test('Acquisition: extractNuxtPaginatedPage hydrates __NUXT_DATA__ and strips answer keys & ad banners', () => {
  const nuxtArray = [
    { current_page: 1, last_page: 2, total: 3, per_page: 4, data: 5 },
    1,
    21,
    103,
    5,
    [6],
    { id: 7, question: 8, image: 9, options: 10, collection: 14, ref: 16, novel: 18 },
    78254,
    '<p>Find \\(\\frac{x}{2}\\) from the circuit above.</p>',
    'diagram123.png',
    [11, 12],
    { tag: 13, description: 19, is_correct: 1 },
    { tag: 20, description: 21, is_correct: 22 },
    'a',
    { exam_year: 15 },
    2026,
    { id: 17, description: 23 },
    693,
    null,
    '10 W',
    'b',
    '20 W',
    0,
    '<p>Read the passage carefully:</p><p>Sample physics context paragraph.</p>',
  ];
  const html = `
    <html><body>
      <img src="https://myschool.ng/storage/serve/ad.png" alt="JAMB CBT Software 2027 - Free Download" />
      <img src="https://myschool.ng/storage/classroom/diagram123.png" alt="" />
      <script id="__NUXT_DATA__" type="application/json">${JSON.stringify(nuxtArray)}</script>
    </body></html>
  `;

  // Ad banner must be ignored
  assert.equal(
    _internals.extractBestImageUrlFromTag(
      '<img src="https://myschool.ng/storage/serve/ad.png" alt="JAMB CBT Software 2027 - Free Download" />',
      'https://myschool.ng/classroom/physics'
    ),
    null
  );

  const page = _internals.extractNuxtPaginatedPage(html);
  assert.ok(page);
  assert.equal(page.currentPage, 1);
  assert.equal(page.lastPage, 21);
  assert.equal(page.items.length, 1);

  const converter = createNuxtQuestionConverter({
    htmlToStructuredAcademicText: _internals.htmlToStructuredAcademicText,
    extractBestImageUrlFromTag: _internals.extractBestImageUrlFromTag,
    isSafePublicHttpUrl,
  });
  const baseUrl = 'https://myschool.ng/classroom/physics?exam_type=jamb&exam_year=2026&type=obj';
  const conv = converter.convertNuxtItemsToV2(page.items, {
    baseUrl,
    resolveImage: converter.buildImageUrlResolver(html, baseUrl),
    defaultYear: '2026',
    defaultType: 'MCQ',
    refCounters: new Map(),
  });

  assert.equal(conv.questions.length, 1);
  assert.equal(conv.stimuli.length, 1);
  assert.equal(conv.questions[0].correct_answer, null, 'Must remain strictly answer-key-free');
  assert.equal(conv.questions[0].explanation, null);
  assert.equal(
    conv.questions[0].media_url,
    'https://myschool.ng/storage/classroom/diagram123.png'
  );
  assert.match(conv.questions[0].question_text, /\$\\frac\{x\}\{2\}\$/);
  assert.equal(
    buildNextPaginatedUrl(baseUrl, page.currentPage, page.lastPage, isSafePublicHttpUrl),
    'https://myschool.ng/classroom/physics?exam_type=jamb&exam_year=2026&type=obj&page=2'
  );
});
