const test = require("node:test");
const assert = require("node:assert/strict");
const { installFirebaseMock } = require("./helpers/mockFirebaseHarness");

test("VisualModelRouter: routes strictly to Admin-selected provider & model (Google Gemini, Google Imagen, OpenAI, OpenRouter) with failover", async () => {
  const calls = [];
  const samplePng = Buffer.from("fake-png-data").toString("base64");

  const harness = installFirebaseMock({
    fetchImpl: async (url, opts) => {
      calls.push({ url: String(url), body: opts?.body ? JSON.parse(opts.body) : null });

      if (String(url).includes("imagen-4.0-custom:predict")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ predictions: [{ bytesBase64Encoded: samplePng }] }),
        };
      }
      if (String(url).includes("gemini-2.5-flash-image-custom:generateContent")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              { content: { parts: [{ inlineData: { data: samplePng, mimeType: "image/png" } }] } },
            ],
          }),
        };
      }
      if (String(url).includes("api.openai.com/v1/images/generations")) {
        const reqBody = opts?.body ? JSON.parse(opts.body) : {};
        assert.equal(reqBody.response_format, undefined, "Never send deprecated response_format to OpenAI Images API");
        if (reqBody.model === "gpt-image-1-unverified") {
          return {
            ok: false,
            status: 400,
            text: async () =>
              JSON.stringify({
                error: {
                  message: "The model 'gpt-image-1-unverified' does not exist.",
                  code: "invalid_value",
                },
              }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [{ b64_json: samplePng }] }),
        };
      }
      if (String(url).includes("openrouter.ai/api/v1/chat/completions")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  images: [{ image_url: { url: `data:image/png;base64,${samplePng}` } }],
                },
              },
            ],
          }),
        };
      }
      return { ok: false, status: 500, text: async () => "simulated failure" };
    },
  });

  process.env.GEMINI_API_KEY = "AIza-mock-google";
  process.env.OPENAI_API_KEY = "sk-mock-openai";
  process.env.OPENROUTER_API_KEY = "sk-or-mock";

  delete require.cache[require.resolve("../utils/unifiedAiRouter")];
  delete require.cache[require.resolve("../utils/visualModelRouter")];
  const router = require("../utils/visualModelRouter");

  try {
    // 1. Admin selects Google Imagen custom model
    const r1 = await router.generateEducationalImageBuffer("Set D Venn diagram", {
      provider: "google",
      model: "imagen-4.0-custom",
      fallbackProvider: "none",
      fallbackModel: "",
      autoFailover: false,
    });
    assert.equal(r1.providerUsed, "google:imagen-4.0-custom");

    // 2. Admin selects Google Gemini native image custom model
    const r2 = await router.generateEducationalImageBuffer("Plant cell diagram", {
      provider: "google",
      model: "gemini-2.5-flash-image-custom",
      fallbackProvider: "none",
      fallbackModel: "",
      autoFailover: false,
    });
    assert.equal(r2.providerUsed, "google:gemini-2.5-flash-image-custom");

    // 3. Admin selects OpenAI custom model
    const r3 = await router.generateEducationalImageBuffer("Circuit diagram", {
      provider: "openai",
      model: "gpt-image-1.5-custom",
      fallbackProvider: "none",
      fallbackModel: "",
      autoFailover: false,
    });
    assert.equal(r3.providerUsed, "openai:gpt-image-1.5-custom");

    // 4. Admin selects OpenRouter custom model
    const r4 = await router.generateEducationalImageBuffer("Titration apparatus", {
      provider: "openrouter",
      model: "google/gemini-2.5-flash-image-preview",
      fallbackProvider: "none",
      fallbackModel: "",
      autoFailover: false,
    });
    assert.equal(r4.providerUsed, "openrouter:google/gemini-2.5-flash-image-preview");

    // 5. Primary fails -> automatically fails over to Admin-configured fallback provider & model
    const r5 = await router.generateEducationalImageBuffer("Failover diagram", {
      provider: "google",
      model: "failing-primary-model",
      fallbackProvider: "openai",
      fallbackModel: "gpt-image-1",
      autoFailover: true,
    });
    assert.equal(r5.providerUsed, "openai:gpt-image-1");

    // 5b. OpenAI retired/unverified model automatically falls back without sending response_format
    const r5b = await router.generateEducationalImageBuffer("Ohm's law resistor circuit diagram", {
      provider: "openai",
      model: "gpt-image-1-unverified",
      fallbackProvider: "none",
      fallbackModel: "",
      autoFailover: false,
    });
    assert.equal(r5b.providerUsed, "openai:gpt-image-2.5-flare");

    // 6. Prompt directive honors visual_model_first (forbids raw SVG)
    const directive = router.buildVisualPromptDirective({
      enabled: true,
      diagramStrategy: "visual_model_first",
    });
    assert.match(directive, /(?:DO NOT|NEVER) write raw `<svg>`/);
    assert.match(directive, /AKEKO_VISUAL/);

    // 7. Marker extractor strips marker cleanly and slugifies conceptKey
    const extracted = router.extractSuggestedVisual(
      'Lesson text here.\n<!--AKEKO_VISUAL:{"conceptKey":"Elements of a Set","title":"Elements of Set D","prompt":"Venn diagram of Set D"}-->',
      "Mathematics"
    );
    assert.equal(extracted.cleanReply, "Lesson text here.");
    assert.equal(extracted.suggestedVisual.conceptKey, "mathematics_elements_of_a_set");
    assert.equal(extracted.suggestedVisual.title, "Elements of Set D");
  } finally {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    harness.restore();
  }
});

test("VisualModelRouter: recovers from OpenAI safety_violations false positives via Open-Access Atlas and Vector-to-PNG fallback", async () => {
  const fakeAtlasPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(6000, 0x41),
  ]);

  const harness = installFirebaseMock({
    fetchImpl: async (url, opts) => {
      const sUrl = String(url);
      if (sUrl.includes("api.openai.com/v1/images/generations")) {
        return {
          ok: false,
          status: 400,
          text: async () =>
            JSON.stringify({
              error: {
                message:
                  "Your request was rejected by the safety system. safety_violations=[sexual].",
                type: "image_generation_user_error",
              },
            }),
        };
      }
      if (sUrl.includes("wikimedia.org")) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => "image/png" },
          buffer: async () => fakeAtlasPng,
        };
      }
      if (sUrl.includes("api.openai.com/v1/chat/completions")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content:
                    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 720" width="1000" height="720"><rect width="1000" height="720" fill="#ffffff"/><ellipse cx="320" cy="360" rx="180" ry="110" fill="#e0f2fe" stroke="#0369a1" stroke-width="3"/><text x="720" y="200" font-family="KaTeX_SansSerif" font-size="18" fill="#0f172a">Placenta</text><line x1="705" y1="194" x2="460" y2="310" stroke="#334155" stroke-width="2"/></svg>',
                },
              },
            ],
          }),
        };
      }
      return { ok: false, status: 500, text: async () => "unexpected url: " + sUrl };
    },
  });

  process.env.OPENAI_API_KEY = "sk-mock-openai";
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;

  delete require.cache[require.resolve("../utils/unifiedAiRouter")];
  delete require.cache[require.resolve("../utils/openAccessDiagramAtlas")];
  delete require.cache[require.resolve("../utils/visualModelRouter")];
  const atlas = require("../utils/openAccessDiagramAtlas");
  const router = require("../utils/visualModelRouter");

  try {
    // 1. Male reproductive prompt blocked by OpenAI safety -> recovers via Open-Access Atlas
    const maleRes = await router.generateEducationalImageBuffer(
      "create a label diagram of a human male reproductive organ",
      {
        provider: "openai",
        model: "gpt-image-2.5-flare",
        fallbackProvider: "none",
        fallbackModel: "",
        autoFailover: false,
      }
    );
    assert.equal(maleRes.providerUsed, "open_access_atlas:male_reproductive_system");
    assert.equal(maleRes.mimeType, "image/png");
    assert.ok(maleRes.buffer.length > 4096);

    // 2. Female reproductive prompt -> matches female atlas entry (not male)
    const femaleRes = await router.generateEducationalImageBuffer(
      "Labeled diagram of the human female reproductive system showing uterus and ovaries",
      {
        provider: "openai",
        model: "gpt-image-2.5-flare",
        fallbackProvider: "none",
        fallbackModel: "",
        autoFailover: false,
      }
    );
    assert.equal(femaleRes.providerUsed, "open_access_atlas:female_reproductive_system");

    // 3. Plant reproduction must NOT match human anatomy atlas
    assert.equal(
      atlas.matchOpenAccessAtlasEntry("Labeled diagram of flowering plant male reproductive organ stamen and anther"),
      null
    );

    // 4. Non-atlas safety-blocked prompt -> falls back cleanly to flagship LLM vector -> real PNG
    const vecRes = await router.generateEducationalImageBuffer(
      "Cross-section of human placenta and umbilical cord circulation",
      {
        provider: "openai",
        model: "gpt-image-2.5-flare",
        fallbackProvider: "none",
        fallbackModel: "",
        autoFailover: false,
      }
    );
    assert.equal(vecRes.providerUsed, "vector_schematic:openai:gpt-4o");
    assert.equal(vecRes.mimeType, "image/png");
    // Verify real PNG magic header 89 50 4e 47
    assert.equal(vecRes.buffer.subarray(0, 4).toString("hex"), "89504e47");
    assert.ok(vecRes.buffer.length > 2000);

    // 5. Server-side visual enforcement strips disobedient stick-figure SVGs and broken Markdown images
    //    and automatically synthesizes suggestedVisual so the Visual Model card always appears
    const visCfg = { enabled: true, diagramStrategy: "visual_model_first" };
    const enforcedSvg = router.enforceVisualModelOutput(
      'Here is a diagram:\n```diagram\n<svg viewBox="0 0 400 200"><rect x="10" y="10" width="50" height="50"/></svg>\n```\nKey Structures:',
      {
        visCfg,
        subject: "Biology",
        topic: "Reproduction",
        subTopicTitle: "Female Reproductive System",
        userMessage: "create a label diagram of a human female reproductive organ",
      }
    );
    assert.ok(!enforcedSvg.cleanReply.includes("<svg"));
    assert.ok(!enforcedSvg.cleanReply.includes("```diagram"));
    assert.ok(enforcedSvg.suggestedVisual);
    assert.equal(enforcedSvg.suggestedVisual.title, "Female Reproductive System");

    const enforcedFakeImg = router.enforceVisualModelOutput(
      'Here is a labeled diagram:\n![Female Reproductive System](https://example.com/fake.png)\n**Key Structures:**',
      {
        visCfg,
        subject: "Biology",
        topic: "Reproduction",
        subTopicTitle: "Female Reproductive System",
        userMessage: "create a label diagram of a human female reproductive organ",
      }
    );
    assert.ok(!enforcedFakeImg.cleanReply.includes("!["));
    assert.ok(enforcedFakeImg.suggestedVisual);
    assert.equal(enforcedFakeImg.suggestedVisual.title, "Female Reproductive System");

    // 6. Historical raw SVG stripping prevents few-shot imitation in existing sessions
    const strippedHist = router.stripHistoricalRawDiagrams(
      'Old turn:\n```diagram\n<svg></svg>\n```\nDone.',
      visCfg
    );
    assert.ok(!strippedHist.includes("<svg"));
    assert.match(strippedHist, /Previous diagram rendered separately/);

    // 7. Inline visual placement computes mobile-safe afterBlockIndex without injecting raw tokens into Markdown
    const inlineLesson =
      '### Female Reproductive System\n\nThe female reproductive system produces ova and supports fetal development.\n\n<!--AKEKO_VISUAL:{"conceptKey":"female_repro","title":"Female Reproductive System","prompt":"Labeled diagram of female reproductive system"}-->\n\n**Key Structures:**\n- Ovaries\n- Uterus\n\n**Common Exam Traps:**\n- Fertilization happens in the fallopian tube.';
    const placed = router.enforceVisualModelOutput(inlineLesson, {
      visCfg,
      subject: "Biology",
      topic: "Reproduction",
      subTopicTitle: "Female Reproductive System",
      diagramMode: "expand_on_view",
      action: "study_subtopic",
    });
    assert.ok(!placed.cleanReply.includes("AKEKO_VISUAL"));
    assert.ok(!placed.cleanReply.includes("[["));
    assert.equal(placed.visualPlacement.afterBlockIndex, 1);
    assert.equal(placed.suggestedVisual.title, "Female Reproductive System");

    // 8. Proactive visual synthesis on visually essential teaching turns when LLM forgets marker
    const autoVisual = router.enforceVisualModelOutput(
      "### 3b. Female Reproductive System\n\nThe ovaries produce eggs and hormones.\n\n**Common Exam Traps:**\n- Do not confuse uterus with fallopian tube.",
      {
        visCfg,
        subject: "Biology",
        topic: "Reproduction",
        subTopicTitle: "Female Reproductive System",
        diagramMode: "expand_on_view",
        action: "study_subtopic",
      }
    );
    assert.ok(autoVisual.suggestedVisual);
    assert.equal(autoVisual.suggestedVisual.title, "Female Reproductive System");
    assert.equal(autoVisual.visualPlacement.afterBlockIndex, 1);

    // 9. diagramMode === "off" suppresses diagrams completely
    const disabledVisual = router.enforceVisualModelOutput(inlineLesson, {
      visCfg,
      subject: "Biology",
      topic: "Reproduction",
      subTopicTitle: "Female Reproductive System",
      diagramMode: "off",
      action: "study_subtopic",
    });
    assert.equal(disabledVisual.suggestedVisual, null);
    assert.equal(disabledVisual.suggestedVisuals.length, 0);
    assert.equal(disabledVisual.visualPlacement, null);

    // 10. Multiple diagrams per response (up to 3) each keep exact inline block anchors
    const multiLesson =
      '### Comparing Male and Female Systems\n\nFirst, look at the male reproductive structures.\n\n<!--AKEKO_VISUAL:{"conceptKey":"male_repro","title":"Male Reproductive System","prompt":"Labeled male reproductive system"}-->\n\nNow compare with the female reproductive structures.\n\n<!--AKEKO_VISUAL:{"conceptKey":"female_repro","title":"Female Reproductive System","prompt":"Labeled female reproductive system"}-->\n\n**Common Exam Traps:**\n- Remember pathway differences.';
    const multiRes = router.enforceVisualModelOutput(multiLesson, {
      visCfg,
      subject: "Biology",
      topic: "Human Reproduction",
      diagramMode: "auto_expand",
      action: "study_subtopic",
    });
    assert.equal(multiRes.suggestedVisuals.length, 2);
    assert.equal(multiRes.suggestedVisuals[0].title, "Male Reproductive System");
    assert.equal(multiRes.suggestedVisuals[1].title, "Female Reproductive System");
    assert.equal(multiRes.suggestedVisuals[0].visualPlacement.afterBlockIndex, 1);
    assert.equal(multiRes.suggestedVisuals[1].visualPlacement.afterBlockIndex, 2);

    // 11. Admin-controlled per-plan & free-tier daily image limits (zero hardcoding):
    //     - Free tier uses Admin-configured `free_daily_hd_image_cap` from app_config/monetization_settings
    //     - Paid plan uses live `subscription_plans/{planId}.quotas.daily_hd_image_cap` (including 0 = Unlimited)
    //     - Exceeding daily limit throws clear upgrade-or-wait-until-tomorrow message
    delete require.cache[require.resolve("../utils/monetizationConfig")];
    delete require.cache[require.resolve("../utils/entitlementEngine")];
    const { consumeMeteredFeature } = require("../utils/entitlementEngine");
    const todayKey = new Date().toISOString().slice(0, 10);

    // 11a. Admin sets free_daily_hd_image_cap = 4 -> student with credits can generate 4th, blocked on 5th
    harness.db.seed("app_config/monetization_settings", {
      free_daily_hd_image_cap: 4,
      unlimited_daily_hd_image_cap: 10,
    });
    harness.db.seed("users/credit_student", { ai_credits: 43, role: "student" });
    harness.db.seed(`users/credit_student/usage_counters/day_${todayKey}`, {
      hdImages: 3,
      date: todayKey,
    });

    const fourthRes = await consumeMeteredFeature("credit_student", {
      db: harness.db,
      meterType: "hd_image",
      featureKey: "hd_visual_illustrations",
      creditFallbackCost: 3,
      description: "AI Illustration: Female Reproductive System",
    });
    assert.equal(fourthRes.ok, true);
    assert.equal(fourthRes.chargeMode, "personal_credits");
    assert.equal(fourthRes.creditsCharged, 3);
    assert.equal(fourthRes.dailyLimit, 4);

    // 5th generation exceeds Admin free cap (4) -> asks user to upgrade plan or wait until tomorrow
    await assert.rejects(
      () =>
        consumeMeteredFeature("credit_student", {
          db: harness.db,
          meterType: "hd_image",
          featureKey: "hd_visual_illustrations",
          creditFallbackCost: 3,
          description: "AI Illustration: 5th Diagram",
        }),
      /QUOTA_EXCEEDED:.*daily limit of 4 image generations.*upgrade your plan.*wait until tomorrow/i
    );

    // 11b. Admin raises subscription_plans/plan_pro daily_hd_image_cap to 0 (Unlimited) -> live override works immediately
    harness.db.seed("subscription_plans/plan_pro", {
      name: "Pro Scholar",
      tier_level: 2,
      quotas: {
        monthly_hd_images: 100,
        daily_hd_image_cap: 0,
      },
    });
    harness.db.seed("users/pro_student", {
      ai_credits: 0,
      role: "student",
      activeSubscription: {
        status: "active",
        planId: "plan_pro",
        planSnapshot: {
          id: "plan_pro",
          name: "Pro Scholar",
          tier_level: 2,
          quotas: { monthly_hd_images: 50, daily_hd_image_cap: 2 },
        },
      },
    });
    harness.db.seed(`users/pro_student/usage_counters/day_${todayKey}`, {
      hdImages: 15,
      date: todayKey,
    });
    const unlimitedRes = await consumeMeteredFeature("pro_student", {
      db: harness.db,
      meterType: "hd_image",
      featureKey: "hd_visual_illustrations",
      creditFallbackCost: 3,
      description: "AI Illustration: 16th Pro Diagram",
    });
    assert.equal(unlimitedRes.ok, true);
    assert.equal(unlimitedRes.chargeMode, "plan_quota");
    assert.equal(unlimitedRes.dailyLimit, 0);
  } finally {
    delete process.env.OPENAI_API_KEY;
    harness.restore();
  }
});
