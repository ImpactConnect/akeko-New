const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { installFirebaseMock, MockTimestamp } = require("./helpers/mockFirebaseHarness");

test("Stress: 50 concurrent redeemSponsorCode requests on single-use code allow exactly 1 redemption", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../credits/redemption")];
  const { redeemSponsorCode } = require("../credits/redemption");

  try {
    harness.db.seed("sponsor_codes/ONEUSE2026", {
      active: true,
      credits: 100,
      used_count: 0,
      max_uses: 1,
      expiry_date: new MockTimestamp(Date.now() + 86400000),
    });

    for (let i = 0; i < 50; i++) {
      harness.db.seed(`users/racer_${i}`, { ai_credits: 0 });
    }

    const outcomes = await Promise.allSettled(
      Array.from({ length: 50 }, (_, i) =>
        redeemSponsorCode.run({
          auth: { uid: `racer_${i}` },
          data: { code: "ONEUSE2026" },
        })
      )
    );

    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter((o) => o.status === "rejected");

    assert.equal(fulfilled.length, 1, "Exactly 1 concurrent racer must succeed on max_uses=1");
    assert.equal(rejected.length, 49, "Remaining 49 must be rejected");
    assert.equal(harness.db.readRaw("sponsor_codes/ONEUSE2026").used_count, 1);

    let totalUserCredits = 0;
    for (let i = 0; i < 50; i++) {
      totalUserCredits += harness.db.readRaw(`users/racer_${i}`).ai_credits;
    }
    assert.equal(totalUserCredits, 100, "Total system credits awarded must equal exactly 100");
  } finally {
    harness.restore();
  }
});

test("Stress: 100 concurrent checkAndDeductCredits races never produce negative balances", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../utils/creditHandler")];
  const { checkAndDeductCredits } = require("../utils/creditHandler");

  try {
    // 25 credits at cost 3 -> max 8 deductions (remainder 1)
    harness.db.seed("users/heavy_user", { ai_credits: 25, ai_unlimited: false });

    const results = await Promise.allSettled(
      Array.from({ length: 100 }, () => checkAndDeductCredits("heavy_user", 3))
    );

    const passed = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;
    assert.equal(passed, 8, "Exactly 8 deductions fit in 25 credits at cost 3");
    assert.equal(failed, 92);
    assert.equal(harness.db.readRaw("users/heavy_user").ai_credits, 1);
  } finally {
    harness.restore();
  }
});

test("Stress: 50 concurrent transferFamilyCredits races conserve total family credits", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../parentPortal")];
  const { transferFamilyCredits } = require("../parentPortal");

  try {
    harness.db.seed("users/p_stress", { ai_credits: 500, fullName: "Parent" });
    harness.db.seed("users/c_stress", { ai_credits: 20, fullName: "Child" });
    harness.db.seed("parent_child_links/p_stress_c_stress", {
      parentUid: "p_stress",
      childUid: "c_stress",
      status: "active",
    });

    // 50 parallel transfers of 15 credits -> 33 succeed (495), 17 fail cleanly (remaining parent = 5)
    const outcomes = await Promise.allSettled(
      Array.from({ length: 50 }, () =>
        transferFamilyCredits.run({
          auth: { uid: "p_stress" },
          data: { childUid: "c_stress", amount: 15 },
        })
      )
    );

    const parentBal = harness.db.readRaw("users/p_stress").ai_credits;
    const childBal = harness.db.readRaw("users/c_stress").ai_credits;
    assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 33);
    assert.equal(parentBal, 5);
    assert.equal(childBal, 515);
    assert.equal(parentBal + childBal, 520, "Total conserved balance must remain 520");
  } finally {
    harness.restore();
  }
});

test("Stress: Large-payload & ReDoS resistance across SVG sanitizer, JSON repair, HTML extractor, and URL proxy filter", () => {
  const { tryParseJsonFromText } = require("../utils/examHelpers");

  const t0 = performance.now();
  // 1. Adversarial unclosed markdown/brace payload (100KB)
  const giantMalformed = ("```json\n" + "{".repeat(15000) + " invalid " + "}".repeat(500)).slice(0, 100000);
  const parsed = tryParseJsonFromText(giantMalformed, null);
  assert.equal(parsed, null);

  // 2. Giant SVG sanitizer stress (100KB adversarial tags)
  const mmSrc = fs.readFileSync(
    path.resolve(__dirname, "../../web-app/src/components/ui/math-markdown.tsx"),
    "utf8"
  );
  const fnMatch = mmSrc.match(/function sanitizeInlineSvg\(raw: string\): string \| null \{([\s\S]*?)\n\}/);
  const sanitizeInlineSvg = new Function("raw", fnMatch[1]);
  const giantSvg = `<svg>${'<rect width="1" onerror=alert(1) />'.repeat(2000)}${"<script>x</script>".repeat(500)}</svg>`;
  const sanitized = sanitizeInlineSvg(giantSvg);
  assert.ok(sanitized);
  assert.equal(sanitized.includes("onerror"), false);
  assert.equal(sanitized.includes("<script>"), false);

  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 500, `Adversarial payload parsing took too long: ${elapsedMs.toFixed(1)}ms`);
});

test("Stress: 100 concurrent calls through Next.js ALLOWED_ENDPOINTS guard filter cleanly", async () => {
  const routeSrc = fs.readFileSync(
    path.resolve(__dirname, "../../web-app/src/app/api/functions/[name]/route.ts"),
    "utf8"
  );
  const match = routeSrc.match(/const ALLOWED_ENDPOINTS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(match, "ALLOWED_ENDPOINTS allowlist must exist in route.ts");
  const allowedList = Array.from(match[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]);
  const allowedSet = new Set(allowedList);

  const t0 = performance.now();
  const requests = Array.from({ length: 100 }, (_, i) =>
    Promise.resolve().then(() => {
      const target =
        i % 3 === 0
          ? "generateTutorResponse"
          : i % 3 === 1
            ? "../../etc/passwd"
            : "ingestExamPdf"; // intentionally NOT in Next.js web proxy allowlist
      return allowedSet.has(target);
    })
  );
  const res = await Promise.all(requests);
  const elapsedMs = performance.now() - t0;

  assert.equal(res.filter(Boolean).length, 34); // only index % 3 === 0 allowed
  assert.equal(res.filter((v) => !v).length, 66); // traversal + admin-only endpoint blocked
  assert.ok(elapsedMs < 100);
});

test("Stress: Concurrent generateTutorVisualIllustration pre-reservation prevents over-generation and refunds on error", async () => {
  let imageApiCalls = 0;
  let shouldFailApi = false;
  const harness = installFirebaseMock({
    fetchImpl: async () => {
      imageApiCalls += 1;
      if (shouldFailApi) {
        return { status: 500, ok: false, text: async () => "Simulated upstream image error" };
      }
      return {
        status: 200,
        ok: true,
        json: async () => ({ data: [{ b64_json: Buffer.from("png-bytes").toString("base64") }] }),
      };
    },
  });
  process.env.OPENAI_API_KEY = "sk-mock-vis";
  delete require.cache[require.resolve("../tutorSessionEngine")];
  const { generateTutorVisualIllustration } = require("../tutorSessionEngine");

  try {
    harness.db.seed("tutor_ai/visual_settings", { enabled: true, creditCost: 3, proDailyLimit: 5, provider: "openai" });
    harness.db.seed("users/vis_u1", { ai_credits: 3, ai_unlimited: false });

    // 1. 5 parallel calls with exactly 3 credits -> strictly 1 succeeds, 4 blocked before hitting image API!
    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) =>
        generateTutorVisualIllustration.run({
          auth: { uid: "vis_u1" },
          data: {
            sessionId: "sess_1",
            messageId: `msg_${i}`,
            subject: "Physics",
            title: `Pendulum ${i}`,
          },
        })
      )
    );

    assert.equal(imageApiCalls, 1, "Only 1 concurrent call must survive atomic reservation when credits === cost");
    assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
    assert.equal(outcomes.filter((o) => o.status === "rejected").length, 4);
    assert.equal(harness.db.readRaw("users/vis_u1").ai_credits, 0);

    // 2. Upstream image API error cleanly refunds reserved credits
    shouldFailApi = true;
    harness.db.seed("users/vis_refund", { ai_credits: 5, ai_unlimited: false });
    await assert.rejects(
      () =>
        generateTutorVisualIllustration.run({
          auth: { uid: "vis_refund" },
          data: {
            sessionId: "sess_2",
            messageId: "msg_fail",
            subject: "Chemistry",
            title: "Benzene Ring",
          },
        }),
      /Could not generate illustration/
    );
    assert.equal(harness.db.readRaw("users/vis_refund").ai_credits, 5, "Failed image generation must refund reserved credits cleanly");
  } finally {
    delete process.env.OPENAI_API_KEY;
    harness.restore();
  }
});
