const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { installFirebaseMock } = require("./helpers/mockFirebaseHarness");

test("Unit: creditHandler honors both ai_unlimited and is_unlimited, validates inputs, and deducts cleanly", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../utils/creditHandler")];
  const {
    checkAndDeductCredits,
    getCreditCost,
    deductActionCredits,
    DEFAULT_COSTS,
  } = require("../utils/creditHandler");

  try {
    harness.db.seed("users/u_basic", { ai_credits: 20, ai_unlimited: false });
    harness.db.seed("users/u_unlim_legacy", { ai_credits: 5, is_unlimited: true });
    harness.db.seed("users/u_unlim_modern", { ai_credits: 5, ai_unlimited: true });
    harness.db.seed("app_config/credit_costs", { tutor_chat: 2, resume_generate: 7 });

    // Input guards
    await assert.rejects(() => checkAndDeductCredits("", 1), /Valid uid is required/);
    await assert.rejects(() => checkAndDeductCredits("u_basic", -3), /Invalid credit cost/);
    await assert.rejects(() => checkAndDeductCredits("u_basic", Number.NaN), /Invalid credit cost/);
    await assert.rejects(() => checkAndDeductCredits("missing_user", 1), /User profile not found/);

    // Dynamic cost config override + fallback
    assert.equal(await getCreditCost("tutor_chat"), 2);
    assert.equal(await getCreditCost("resume_generate"), 7);
    assert.equal(await getCreditCost("exam_hint"), DEFAULT_COSTS.exam_hint);

    // Zero cost succeeds without modifying balance
    assert.equal(await checkAndDeductCredits("u_basic", 0), true);
    assert.equal(harness.db.readRaw("users/u_basic").ai_credits, 20);

    // Deduct action credits
    await deductActionCredits("u_basic", "tutor_chat");
    assert.equal(harness.db.readRaw("users/u_basic").ai_credits, 18);

    // Both is_unlimited and ai_unlimited bypass credit deductions
    await checkAndDeductCredits("u_unlim_legacy", 100);
    await checkAndDeductCredits("u_unlim_modern", 100);
    assert.equal(harness.db.readRaw("users/u_unlim_legacy").ai_credits, 5);
    assert.equal(harness.db.readRaw("users/u_unlim_modern").ai_credits, 5);

    // Insufficient credits
    await assert.rejects(() => checkAndDeductCredits("u_basic", 50), /Insufficient AI Credits/);
  } finally {
    harness.restore();
  }
});

test("Unit: examHelpers JSON repair, markdown fence stripping, and provider config normalization", () => {
  const { STANDARD_EXAMS, toProviderCfg, tryParseJsonFromText } = require("../utils/examHelpers");
  assert.ok(STANDARD_EXAMS.includes("WAEC"));
  assert.ok(STANDARD_EXAMS.includes("JAMB"));
  assert.ok(STANDARD_EXAMS.includes("NECO"));

  assert.deepEqual(
    tryParseJsonFromText('Here is your result:\n```json\n{"score": 88, "topics": ["Algebra",],}\n```'),
    { score: 88, topics: ["Algebra"] }
  );
  assert.deepEqual(tryParseJsonFromText('Response: [{"id": 1,}, {"id": 2}]'), [{ id: 1 }, { id: 2 }]);
  assert.equal(tryParseJsonFromText("not json at all", "FALLBACK"), "FALLBACK");

  const cfg = toProviderCfg({ provider: "OpenRouter", model: "openai/gpt-4o-mini", apiKey: "sk-test" });
  assert.equal(cfg.providerId, "openrouter");
  assert.equal(cfg.apiBase, "https://openrouter.ai/api/v1");
  assert.equal(cfg.temperature, 0.3);
});

test("Unit: tutorCache isolates keys per uid and preserves legacy 5-arg signature", () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../tutorCache")];
  const { generateCacheKey } = require("../tutorCache");

  try {
    const k1 = generateCacheKey("uid_1", "Physics", "SS3", "Optics", "What is Snell's law?", "qa");
    const k2 = generateCacheKey("uid_2", "Physics", "SS3", "Optics", "What is Snell's law?", "qa");
    const kLegacy = generateCacheKey("Physics", "SS3", "Optics", "What is Snell's law?", "qa");
    assert.equal(k1.length, 64);
    assert.notEqual(k1, k2);
    assert.notEqual(k1, kLegacy);

    const k1Upper = generateCacheKey("uid_1", "PHYSICS", "ss3", "Optics", "What is Snell's law?", "qa");
    assert.equal(k1, k1Upper);
  } finally {
    harness.restore();
  }
});

test("Unit: appCheckMiddleware blocks missing/invalid tokens and allows valid tokens", async () => {
  const harness = installFirebaseMock();
  const prevEnv = { ...process.env };
  delete process.env.APP_CHECK_DISABLED;
  delete process.env.FUNCTIONS_EMULATOR;
  process.env.NODE_ENV = "production";

  delete require.cache[require.resolve("../utils/appCheckMiddleware")];
  const { verifyAppCheck } = require("../utils/appCheckMiddleware");

  try {
    let statusCode = null;
    let body = null;
    const makeRes = () => ({
      status(s) {
        statusCode = s;
        return {
          json(b) {
            body = b;
            return b;
          },
        };
      },
    });

    // Missing token -> 401
    await verifyAppCheck({ headers: {} }, makeRes());
    assert.equal(statusCode, 401);
    assert.match(body.error, /Missing App Check token/);

    // Invalid token -> 401
    statusCode = null;
    await verifyAppCheck({ headers: { "x-firebase-appcheck": "bad-token" } }, makeRes());
    assert.equal(statusCode, 401);
    assert.match(body.error, /Invalid App Check token/);

    // Valid token -> calls next()
    let nextCalled = false;
    const req = { headers: { "x-firebase-appcheck": "valid-appcheck" } };
    await verifyAppCheck(req, makeRes(), () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.appCheck.appId, "test-app");
  } finally {
    process.env = prevEnv;
    harness.restore();
  }
});

test("Unit: vectorStore deterministic IDs, segment sanitization, and canonical embedding text", () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../utils/vectorStore")];
  const {
    normalizeIdSegment,
    buildVectorDocId,
    buildStudyDocVectorId,
    formatEmbeddingInput,
    EMBEDDING_DIMENSION,
  } = require("../utils/vectorStore");

  try {
    assert.equal(EMBEDDING_DIMENSION, 768);
    assert.equal(normalizeIdSegment("WAEC / Mathematics 2024"), "WAEC_Mathematics_2024");
    assert.equal(buildVectorDocId("JAMB", "Physics/Optics", "q 12"), "JAMB__Physics_Optics__q_12");
    assert.equal(buildStudyDocVectorId("doc/1"), "study_doc__doc_1");

    const text = formatEmbeddingInput({
      examType: "WAEC",
      subject: "Biology",
      topic: "Genetics",
      questionText: "What is a dominant allele?",
      options: ["A. Expressed in heterozygote", "B. Hidden"],
    });
    assert.match(text, /Exam: WAEC \| Subject: Biology/);
    assert.match(text, /Topic: Genetics/);
    assert.match(text, /Options: A\. Expressed in heterozygote \| B\. Hidden/);
  } finally {
    harness.restore();
  }
});

test("Unit: sanitizeInlineSvg blocks XSS vectors while preserving benign diagrams", () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, "../../web-app/src/components/ui/math-markdown.tsx"),
    "utf8"
  );
  // Extract exact sanitizeInlineSvg function from math-markdown.tsx
  const fnMatch = src.match(/function sanitizeInlineSvg\(raw: string\): string \| null \{([\s\S]*?)\n\}/);
  assert.ok(fnMatch, "sanitizeInlineSvg must exist in math-markdown.tsx");
  const sanitizeInlineSvg = new Function("raw", fnMatch[1]);

  // Malicious SVG payloads
  assert.equal(sanitizeInlineSvg('<svg><script>alert(1)</script><rect width="10" height="10"/></svg>').includes("script"), false);
  assert.equal(sanitizeInlineSvg('<svg/onload=alert(1)><circle r="5"/></svg>').includes("onload"), false);
  assert.equal(sanitizeInlineSvg('<svg><foreignObject><body onload=alert(1)/></foreignObject></svg>').includes("foreignObject"), false);
  assert.equal(sanitizeInlineSvg('<svg><animate onbegin="alert(1)"/></svg>').includes("animate"), false);
  assert.equal(sanitizeInlineSvg('<svg><use href="data:image/svg+xml;base64,abc"/></svg>').includes("data:"), false);
  assert.equal(sanitizeInlineSvg('<svg><style>*{background:url(https://evil)}</style></svg>').includes("<style>"), false);

  // Clean SVG diagram remains intact
  const clean = '<svg viewBox="0 0 100 100"><rect x="10" y="10" width="30" height="30" /><text x="12" y="20">Force</text></svg>';
  const out = sanitizeInlineSvg(clean);
  assert.ok(out.includes("<rect"));
  assert.ok(out.includes("<text"));
});

test("Unit: resumeStudioV2 URL SSRF validator rejects private, loopback, IPv6, and metadata targets", async () => {
  const harness = installFirebaseMock({
    fetchImpl: async () => ({ status: 404, ok: false }),
  });
  delete require.cache[require.resolve("../resumeStudioV2")];
  const { extractJobPostingFromUrl } = require("../resumeStudioV2");

  try {
    const blockedUrls = [
      "http://localhost:3000/job",
      "http://127.0.0.1/secret",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.5/internal",
      "http://192.168.1.1/router",
      "http://172.16.0.1/admin",
      "http://[::1]/loopback",
      "http://[fe80::1]/link-local",
      "http://metadata.internal/token",
      "file:///etc/passwd",
      "javascript:alert(1)",
    ];
    for (const url of blockedUrls) {
      await assert.rejects(
        () => extractJobPostingFromUrl.run({ auth: { uid: "u1" }, data: { url } }),
        /valid public http\(s\) job or scholarship link/i,
        `Should reject SSRF URL: ${url}`
      );
    }
  } finally {
    harness.restore();
  }
});
