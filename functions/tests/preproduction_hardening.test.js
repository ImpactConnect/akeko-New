const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { installFirebaseMock } = require("./helpers/mockFirebaseHarness");

const REPO_ROOT = path.resolve(__dirname, "../..");

test("Rules Parity & Security Guards: firestore.rules and firebase/firestore.rules are byte-identical and enforce P0 locks", () => {
  const rootRules = fs.readFileSync(path.join(REPO_ROOT, "firestore.rules"), "utf8");
  const fbRules = fs.readFileSync(path.join(REPO_ROOT, "firebase/firestore.rules"), "utf8");
  assert.equal(rootRules, fbRules, "firestore.rules and firebase/firestore.rules must stay byte-identical");

  assert.match(rootRules, /'assignedSponsorCodes'/, "users/{uid} must block self-modifying assignedSponsorCodes");
  assert.match(rootRules, /'isSponsor'/, "users/{uid} must block self-modifying isSponsor");
  assert.match(rootRules, /'unlimitedExpiresAt'/, "users/{uid} must block self-modifying unlimitedExpiresAt");
  assert.match(rootRules, /match \/question_error_reports\/\{reportId\}/, "question_error_reports must have explicit admin-only rule");
  assert.match(rootRules, /allow read: if resource\.data\.get\('isPrivate', false\) == false \|\|/, "Private communityHubs must require membership");
  assert.match(rootRules, /resource\.data\.status == 'active'/, "Parent child-link updates must require active link status");
});

test("Storage Rules: institution_stimuli, avatars, and private community hubs are access-controlled", () => {
  const storageRules = fs.readFileSync(path.join(REPO_ROOT, "firebase/storage.rules"), "utf8");
  assert.match(storageRules, /match \/institution_stimuli\/\{institutionId\}\/\{allPaths=\*\*\}/);
  assert.match(storageRules, /institution_admin', 'teacher', 'counselor'/);
  assert.match(storageRules, /fileName\.matches\('\^resume_' \+ request\.auth\.uid \+ '_/);
  assert.match(storageRules, /fileName\.matches\('\^avatar_' \+ request\.auth\.uid \+ '_/);
  assert.match(storageRules, /isHubMember\(hubId\)/);
});

test("Voice Auth Guard: rejects App Check-only bodyUid impersonation without Bearer ID token", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../utils/voiceEngineUtils")];
  const { verifyVoiceRequestAuth } = require("../utils/voiceEngineUtils");

  try {
    const fakeReq = {
      headers: { "x-firebase-appcheck": "valid-appcheck" },
      body: { uid: "victim_uid" },
    };
    await assert.rejects(
      () => verifyVoiceRequestAuth(fakeReq, "victim_uid"),
      (err) => err && err.status === 401
    );
  } finally {
    harness.restore();
  }
});

test("ACID Subscription Reconciliation: expires overdue doc without clobbering early renewal", async () => {
  const pastMs = Date.now() - 24 * 60 * 60 * 1000;
  const futureMs = Date.now() + 30 * 24 * 60 * 60 * 1000;

  const harness = installFirebaseMock();
  await harness.db.doc("subscriptions/old_sub_renewed").set({
    ownerUid: "u_renewed",
    ownerType: "user",
    audience: "student",
    status: "active",
    expiresAt: { _ms: pastMs },
  });
  await harness.db.doc("users/u_renewed").set({
    is_unlimited: true,
    ai_unlimited: true,
    activeSubscription: {
      subscriptionId: "new_sub_active",
      status: "active",
      expiresAt: { _ms: futureMs },
    },
  });
  await harness.db.doc("subscriptions/old_sub_lapsed").set({
    ownerUid: "u_lapsed",
    ownerType: "user",
    audience: "student",
    status: "active",
    expiresAt: { _ms: pastMs },
  });
  await harness.db.doc("users/u_lapsed").set({
    is_unlimited: true,
    ai_unlimited: true,
    activeSubscription: {
      subscriptionId: "old_sub_lapsed",
      status: "active",
      expiresAt: { _ms: pastMs },
    },
  });

  delete require.cache[require.resolve("../credits/subscriptionLifecycle")];
  const { _reconcileExpiredSubscriptionsRun } = require("../credits/subscriptionLifecycle");

  try {
    const res = await _reconcileExpiredSubscriptionsRun(harness.db);
    assert.equal(res.totalExpired, 2);

    const renewedUser = (await harness.db.doc("users/u_renewed").get()).data();
    assert.equal(renewedUser.is_unlimited, true, "Early-renewed user must keep is_unlimited=true");
    assert.equal(renewedUser.activeSubscription.status, "active", "Early-renewed user must keep active status");

    const lapsedUser = (await harness.db.doc("users/u_lapsed").get()).data();
    assert.equal(lapsedUser.is_unlimited, false, "Truly lapsed user must have is_unlimited cleared");
    assert.equal(lapsedUser.activeSubscription.status, "expired", "Truly lapsed user must be marked expired");
  } finally {
    harness.restore();
  }
});

test("ACID Credit Refunds: restores org_credits, rolls back weekly counter, and never mints for unlimited seats", async () => {
  const futureMs = Date.now() + 15 * 24 * 60 * 60 * 1000;
  const harness = installFirebaseMock();

  delete require.cache[require.resolve("../utils/creditHandler")];
  const { refundCredits } = require("../utils/creditHandler");
  const { toIsoWeekKey } = require("../utils/entitlementEngine");
  const weekKey = toIsoWeekKey(new Date());

  await harness.db.doc("users/u_sponsored").set({
    ai_credits: 10,
    org_credits: 40,
    is_unlimited: false,
  });
  await harness.db.doc(`users/u_sponsored/usage_counters/week_${weekKey}`).set({ creditsSpent: 15 });
  await harness.db.doc("users/u_unlimited").set({
    ai_credits: 50,
    is_unlimited: false,
    activeSubscription: {
      status: "active",
      expiresAt: { _ms: futureMs },
      planSnapshot: { fair_use_unlimited_text: true },
    },
  });

  try {
    const refundedOrg = await refundCredits("u_sponsored", 5, "AI failure", { source: "org_credits" });
    assert.equal(refundedOrg, true);
    const sponsoredAfter = (await harness.db.doc("users/u_sponsored").get()).data();
    assert.equal(sponsoredAfter.org_credits, 45);
    assert.equal(sponsoredAfter.ai_credits, 10);
    const weekAfter = (await harness.db.doc(`users/u_sponsored/usage_counters/week_${weekKey}`).get()).data();
    assert.equal(weekAfter.creditsSpent, 10);

    const refundedUnlimited = await refundCredits("u_unlimited", 5, "Should skip");
    assert.equal(refundedUnlimited, false);
    const unlimAfter = (await harness.db.doc("users/u_unlimited").get()).data();
    assert.equal(unlimAfter.ai_credits, 50, "Must never mint credits for unlimited seats");
  } finally {
    harness.restore();
  }
});

test("VisualModelRouter: auto-failover engages fallbackProvider even when fallbackModel is blank and primary model is set", async () => {
  const samplePng = Buffer.from("fake-png").toString("base64");
  const harness = installFirebaseMock({
    fetchImpl: async (url) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        return { ok: false, status: 500, text: async () => "simulated primary failure" };
      }
      if (String(url).includes("api.openai.com/v1/images/generations")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [{ b64_json: samplePng }] }),
        };
      }
      return { ok: false, status: 404, text: async () => "not found" };
    },
  });
  process.env.GEMINI_API_KEY = "AIza-mock";
  process.env.OPENAI_API_KEY = "sk-mock";

  delete require.cache[require.resolve("../utils/unifiedAiRouter")];
  delete require.cache[require.resolve("../utils/visualModelRouter")];
  const router = require("../utils/visualModelRouter");

  try {
    const out = await router.generateEducationalImageBuffer("Plant cell diagram", {
      provider: "google",
      model: "gemini-2.5-flash-image",
      fallbackProvider: "openai",
      fallbackModel: "",
      autoFailover: true,
    });
    assert.equal(out.providerUsed, "openai:gpt-image-2.5-flare");
  } finally {
    harness.restore();
  }
});

test("Static Safety Checks: unauthenticated seeders unexported, OCR crashes eliminated, and indexes present", () => {
  const indexSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/index.js"), "utf8");
  for (const seeder of [
    "exports.seedResumePrompts",
    "exports.seedResumeProviders",
    "exports.seedCarouselData",
    "exports.seedSmartLearningPrompts",
    "exports.seedAppPrompts",
    "exports.seedCareerPromptsHttp",
  ]) {
    assert.equal(indexSrc.includes(seeder), false, `${seeder} must not be publicly exported`);
  }

  const tutorSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/tutorSessionEngine.js"), "utf8");
  assert.equal(tutorSrc.includes("resolveVisualProviderKeys"), false, "Undefined resolveVisualProviderKeys must be gone");
  assert.equal(tutorSrc.includes("resolveVisionKey"), false, "Undefined resolveVisionKey must be gone");
  assert.equal(tutorSrc.includes("fetch(fileUrl)"), false, "Arbitrary fetch(fileUrl) SSRF fallback must be gone");

  const indexes = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "firestore.indexes.json"), "utf8"));
  const hasSubIdx = indexes.indexes.some(
    (idx) => idx.collectionGroup === "subscriptions" && idx.fields.some((f) => f.fieldPath === "expiresAt")
  );
  const hasSyllOverride = (indexes.fieldOverrides || []).some(
    (fo) => fo.collectionGroup === "syllabuses" && fo.fieldPath === "templateId"
  );
  assert.equal(hasSubIdx, true, "subscriptions [status, expiresAt] index must exist");
  assert.equal(hasSyllOverride, true, "syllabuses.templateId COLLECTION_GROUP override must exist");
});
