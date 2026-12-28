const test = require("node:test");
const assert = require("node:assert/strict");
const { installFirebaseMock, MockTimestamp } = require("./helpers/mockFirebaseHarness");

test("Integration: Sponsor code lifecycle (redeem, duplicate block, expiry block, balance increment)", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../credits/redemption")];
  const { redeemSponsorCode } = require("../credits/redemption");

  try {
    harness.db.seed("users/stu_1", { ai_credits: 10, fullName: "Aisha" });
    harness.db.seed("sponsor_codes/SCHOLAR2026", {
      active: true,
      credits: 40,
      used_count: 0,
      max_uses: 2,
      expiry_date: new MockTimestamp(Date.now() + 86400000),
    });
    harness.db.seed("sponsor_codes/EXPIRED1", {
      active: true,
      credits: 20,
      used_count: 0,
      max_uses: 5,
      expiry_date: new MockTimestamp(Date.now() - 86400000),
    });

    // Unauthenticated call with body userId must fail
    await assert.rejects(
      () => redeemSponsorCode.run({ auth: null, data: { code: "SCHOLAR2026", userId: "stu_1" } }),
      /Authentication required/
    );

    // Valid authenticated redemption
    const res = await redeemSponsorCode.run({
      auth: { uid: "stu_1" },
      data: { code: " scholar2026 " },
    });
    assert.equal(res.success, true);
    assert.equal(res.credits_added, 40);
    assert.equal(res.new_balance, 50);
    assert.equal(harness.db.readRaw("users/stu_1").ai_credits, 50);
    assert.equal(harness.db.readRaw("sponsor_codes/SCHOLAR2026").used_count, 1);

    // Repeat redemption by same user blocked
    await assert.rejects(
      () => redeemSponsorCode.run({ auth: { uid: "stu_1" }, data: { code: "SCHOLAR2026" } }),
      /already redeemed/
    );

    // Expired code rejected
    await assert.rejects(
      () => redeemSponsorCode.run({ auth: { uid: "stu_1" }, data: { code: "EXPIRED1" } }),
      /expired/
    );
  } finally {
    harness.restore();
  }
});

test("Integration: Parent & Institution atomic credit transfers preserve exact balances and reject unauthorized callers", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../parentPortal")];
  delete require.cache[require.resolve("../institutionPortal")];
  const { transferFamilyCredits } = require("../parentPortal");
  const { transferInstitutionCredits } = require("../institutionPortal");

  try {
    harness.db.seed("users/parent_1", { ai_credits: 100, fullName: "Mrs Adekunle" });
    harness.db.seed("users/child_1", { ai_credits: 5, fullName: "Aisha" });
    harness.db.seed("users/stranger_1", { ai_credits: 20, fullName: "Stranger" });
    harness.db.seed("parent_child_links/parent_1_child_1", {
      parentUid: "parent_1",
      childUid: "child_1",
      status: "active",
    });

    // Authorized parent transfer
    const famRes = await transferFamilyCredits.run({
      auth: { uid: "parent_1" },
      data: { childUid: "child_1", amount: 35 },
    });
    assert.equal(famRes.ok, true);
    assert.equal(famRes.parentBalance, 65);
    assert.equal(famRes.childBalance, 40);

    // Unauthorized caller cannot transfer from child
    await assert.rejects(
      () => transferFamilyCredits.run({ auth: { uid: "stranger_1" }, data: { childUid: "child_1", amount: 10 } }),
      /Active parent-child link not found/
    );

    // Institution credit pool allocation
    harness.db.seed("institutions/inst_1", {
      name: "Kings College",
      adminUid: "staff_1",
      creditPool: 200,
    });
    harness.db.seed("institutions/inst_1/members/staff_1", {
      role: "institution_admin",
      status: "active",
    });
    harness.db.seed("institutions/inst_1/members/child_1", {
      role: "student",
      status: "active",
    });

    const instRes = await transferInstitutionCredits.run({
      auth: { uid: "staff_1" },
      data: { institutionId: "inst_1", studentUid: "child_1", amount: 60 },
    });
    assert.equal(instRes.ok, true);
    assert.equal(instRes.creditPool, 140);
    assert.equal(instRes.studentBalance, 100);
    assert.equal(harness.db.readRaw("users/child_1").ai_credits, 100);

    // Non-staff student blocked from allocating school pool
    await assert.rejects(
      () =>
        transferInstitutionCredits.run({
          auth: { uid: "child_1" },
          data: { institutionId: "inst_1", studentUid: "child_1", amount: 10 },
        }),
      /Permission denied|staff/i
    );
  } finally {
    harness.restore();
  }
});

test("Integration: Resume Studio V2 extracts public HTML/JSON-LD, blocks unsafe redirects & reports authwalls cleanly", async () => {
  const mockHtml = `
    <html>
      <head>
        <title>Software Engineer Intern - Paystack</title>
        <meta property="og:title" content="Software Engineer Intern" />
        <script type="application/ld+json">
          {"@type":"JobPosting","title":"Software Engineer Intern","description":"Build React and TypeScript dashboards in Lagos."}
        </script>
      </head>
      <body>
        <main>
          Join Paystack Engineering in Lagos, Nigeria as a Software Engineer Intern.
          You will collaborate with product engineers to design and ship responsive merchant dashboards,
          write clean TypeScript, Next.js, and Node.js services, integrate REST APIs, and write automated unit tests.
          Requirements: currently pursuing B.Sc. in Computer Science or related field, strong problem-solving skills, familiarity with Git and modern web architecture.
        </main>
      </body>
    </html>
  `;

  const harness = installFirebaseMock({
    fetchImpl: async (url) => {
      const target = String(url);
      if (target.includes("redirect-ssrf.example.com")) {
        return {
          status: 302,
          ok: false,
          headers: { get: (h) => (h.toLowerCase() === "location" ? "http://169.254.169.254/latest/meta-data/" : null) },
        };
      }
      if (target.includes("linkedin.com/jobs")) {
        return {
          status: 403,
          ok: false,
          headers: { get: () => "text/html" },
        };
      }
      if (target.includes("api.openai.com")) {
        return {
          status: 200,
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    jobTitle: "Software Engineer Intern",
                    company: "Paystack",
                    location: "Lagos, Nigeria",
                    opportunityType: "Internship",
                    seniority: "Intern",
                    deadline: "",
                    requiredSkills: ["TypeScript", "Next.js", "Node.js"],
                    preferredSkills: ["REST APIs"],
                    keyResponsibilities: ["Build React and TypeScript dashboards"],
                    qualifications: ["B.Sc. Computer Science in progress"],
                    cleanJobDescription: "Software Engineer Intern at Paystack Lagos using TypeScript and Next.js.",
                  }),
                },
              },
            ],
          }),
        };
      }
      return {
        status: 200,
        ok: true,
        headers: { get: () => "text/html" },
        text: async () => mockHtml,
      };
    },
  });

  delete require.cache[require.resolve("../utils/aiHandler")];
  delete require.cache[require.resolve("../utils/creditHandler")];
  delete require.cache[require.resolve("../resumeStudioV2")];
  const { extractJobPostingFromUrl } = require("../resumeStudioV2");

  try {
    harness.db.seed("users/u1", { ai_credits: 20, ai_unlimited: false });
    harness.db.seed("tutor_ai/model_config/items/active_provider", { provider: "openai" });
    harness.db.seed("tutor_ai/ai_providers/items/openai", { apiKey: "sk-mock", model: "gpt-4o-mini" });

    // 1. Redirect-based SSRF attempt must be blocked without contacting 169.254.169.254
    const redirectBlocked = await extractJobPostingFromUrl.run({
      auth: { uid: "u1" },
      data: { url: "https://redirect-ssrf.example.com/opening" },
    });
    assert.equal(redirectBlocked.ok, false);
    assert.equal(redirectBlocked.blocked, true);

    // 2. Authwalled portal returns friendly fallback (never bypasses)
    const wall = await extractJobPostingFromUrl.run({
      auth: { uid: "u1" },
      data: { url: "https://www.linkedin.com/jobs/view/123" },
    });
    assert.equal(wall.ok, false);
    assert.equal(wall.blocked, true);
    assert.match(wall.message, /Copy and paste/i);

    // 3. Valid public posting extracts cleanly via AI and deducts 1 credit
    const okExtract = await extractJobPostingFromUrl.run({
      auth: { uid: "u1" },
      data: { url: "https://paystack.com/careers/intern" },
    });
    assert.equal(okExtract.ok, true);
    assert.equal(okExtract.extracted.jobTitle, "Software Engineer Intern");
    assert.equal(okExtract.extracted.company, "Paystack");
    assert.equal(harness.db.readRaw("users/u1").ai_credits, 19);

    // 4. Test AI Resume Scratch Generator & Final Draft Fine-Tune with credit reservation
    harness.restore();
    const aiHarness = installFirebaseMock({
      fetchImpl: async () => ({
        status: 200,
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  headline: "Computer Science Undergraduate · Frontend & Cloud Intern",
                  summary: "Built React and TypeScript student tools serving 2,500+ WAEC learners.",
                  experience: [
                    { id: "exp-1", title: "Software Intern", company: "ImpactTech", period: "2025", bullets: "- Cut query latency by 38% across Firestore dashboards." },
                  ],
                  projects: [{ id: "proj-1", name: "Akeko Mock App", technologies: "Next.js, TypeScript", description: "Timed JAMB simulator." }],
                  skills: ["TypeScript", "Next.js", "Node.js"],
                  softSkills: ["Teamwork"],
                  achievements: ["Finalist, Campus Hack 2025"],
                  projectedAtsScore: 87,
                  matchedKeywords: ["TypeScript", "Next.js"],
                  aiNotes: ["Quantified measurable impact cleanly"],
                }),
              },
            },
          ],
        }),
      }),
    });
    aiHarness.db.seed("users/u1", { ai_credits: 10, ai_unlimited: false });
    aiHarness.db.seed("users/u_broke", { ai_credits: 0, ai_unlimited: false });
    aiHarness.db.seed("tutor_ai/model_config/items/active_provider", { provider: "openai" });
    aiHarness.db.seed("tutor_ai/ai_providers/items/openai", { apiKey: "sk-mock", model: "gpt-4o-mini" });
    delete require.cache[require.resolve("../utils/creditHandler")];
    delete require.cache[require.resolve("../utils/aiHandler")];
    delete require.cache[require.resolve("../resumeStudioV2")];
    const r2 = require("../resumeStudioV2");

    const scratch = await r2.generateAiResumeFromScratch.run({
      auth: { uid: "u1" },
      data: {
        targetRole: "Software Engineer Intern",
        documentMode: "internship",
        fullName: "Aisha Adekunle",
        educationSummary: "B.Sc. Computer Science, University of Lagos (2026)",
        existingSkills: ["TypeScript", "Next.js", "Node.js"],
        rawBackgroundNotes: "Built student CBT dashboard at ImpactTech reducing Firestore query latency by 38%.",
      },
    });
    assert.equal(scratch.ok, true);
    assert.ok(scratch.generated.headline);
    assert.equal(scratch.generated.experience.length, 1);
    assert.equal(aiHarness.db.readRaw("users/u1").ai_credits, 8);

    const finetuned = await r2.finetuneEntireResumeDraft.run({
      auth: { uid: "u1" },
      data: {
        resume: { fullName: "Aisha Adekunle", summary: "I wrote web apps", skills: ["TypeScript"] },
        focusPreset: "quantify_impact",
      },
    });
    assert.equal(finetuned.ok, true);
    assert.ok(finetuned.result.scoreAfter >= 55);
    assert.equal(aiHarness.db.readRaw("users/u1").ai_credits, 6);

    // Zero-credit user blocked before LLM runs
    await assert.rejects(
      () =>
        r2.finetuneEntireResumeDraft.run({
          auth: { uid: "u_broke" },
          data: { resume: { fullName: "Broke" }, focusPreset: "recruiter_polish" },
        }),
      /Insufficient AI Credits/i
    );
    aiHarness.restore();
  } finally {
    harness.restore();
  }
});

test("Integration: examPrepAssistant (hint, eli10, analyze_results) and Study Groups creation/join flow", async () => {
  const harness = installFirebaseMock({
    fetchImpl: async (_url, opts) => {
      const bodyStr = String(opts?.body || "");
      const isAnalysis = bodyStr.includes("diagnosing a student");
      return {
        status: 200,
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: isAnalysis
                  ? JSON.stringify({
                      headline: "Strong Algebra, Focus Needed in Optics",
                      summary: "You scored 75% overall. Review Snell's law refraction angles next.",
                      strengths: ["Algebra"],
                      weaknesses: ["Optics"],
                      recommendations: ["Practice 10 Optics MCQs"],
                      topWeakTopic: "Optics",
                    })
                  : "- **Key Clue:** Apply $n_1 \\sin \\theta_1 = n_2 \\sin \\theta_2$.",
              },
            },
          ],
        }),
      };
    },
  });

  delete require.cache[require.resolve("../utils/aiHandler")];
  delete require.cache[require.resolve("../utils/creditHandler")];
  delete require.cache[require.resolve("../examPrepEngine")];
  delete require.cache[require.resolve("../studyGroupsEngine")];
  const { examPrepAssistant } = require("../examPrepEngine");
  const { createStudyGroup, joinStudyGroupByCode } = require("../studyGroupsEngine");

  try {
    harness.db.seed("exam_prep/config", { active_provider: "openai" });
    harness.db.seed("exam_prep/ai_providers/items/openai", { apiKey: "sk-mock", model: "gpt-4o-mini" });
    harness.db.seed("users/mentor_1", { role: "mentor", fullName: "Dr. Bello" });
    harness.db.seed("users/stu_2", { role: "student", fullName: "Chidi", ai_credits: 20, ai_unlimited: false });

    // Unauthenticated call blocked
    await assert.rejects(
      () => examPrepAssistant.run({ auth: null, data: { action: "hint", question: "Q1" } }),
      /Please sign in/
    );

    // Socratic Hint
    const hintRes = await examPrepAssistant.run({
      auth: { uid: "stu_2" },
      data: { action: "hint", subject: "Physics", question: "What is refraction?", options: ["A. Bending", "B. Reflection"] },
    });
    assert.equal(hintRes.ok, true);
    assert.match(hintRes.text, /Key Clue/);

    // Post-exam diagnosis
    const diagRes = await examPrepAssistant.run({
      auth: { uid: "stu_2" },
      data: {
        action: "analyze_results",
        examType: "JAMB",
        subject: "Physics",
        correctCount: 3,
        totalCount: 4,
        items: [
          { topic: "Algebra", isCorrect: true },
          { topic: "Algebra", isCorrect: true },
          { topic: "Algebra", isCorrect: true },
          { topic: "Optics", isCorrect: false, question: "Light bends", chosen: "B", correct: "A" },
        ],
      },
    });
    assert.equal(diagRes.ok, true);
    assert.equal(diagRes.diagnosis.topWeakTopic, "Optics");

    // Study Group creation role enforcement: student denied, mentor allowed
    await assert.rejects(
      () => createStudyGroup.run({ auth: { uid: "stu_2" }, data: { name: "Unauthorized Group" } }),
      /permission|only/i
    );

    const grp = await createStudyGroup.run({
      auth: { uid: "mentor_1" },
      data: { name: "SS3 Physics Honors", subject: "Physics", category: "ss" },
    });
    assert.equal(grp.ok, true);
    assert.ok(grp.inviteCode);

    // Student joins with invite code
    const joined = await joinStudyGroupByCode.run({
      auth: { uid: "stu_2" },
      data: { code: grp.inviteCode },
    });
    assert.equal(joined.ok, true);
    assert.equal(joined.hubId, grp.hubId);
  } finally {
    harness.restore();
  }
});

test("Integration: verifyPaystackPayment validates amount, credits wallet, and prevents replay attacks", async () => {
  const https = require("https");
  const { EventEmitter } = require("events");
  const origRequest = https.request;
  const harness = installFirebaseMock();
  process.env.PAYSTACK_SECRET_KEY = "sk_test_mock";

  https.request = (_opts, cb) => {
    const req = new EventEmitter();
    req.end = () => {
      const res = new EventEmitter();
      cb(res);
      const isMismatch = String(_opts.path).includes("BAD_AMT");
      res.emit(
        "data",
        JSON.stringify({
          status: true,
          data: {
            status: "success",
            amount: isMismatch ? 10000 : 500000, // 5000 NGN in kobo
            customer: { email: "aisha@example.com" },
          },
        })
      );
      res.emit("end");
    };
    return req;
  };

  delete require.cache[require.resolve("../credits/payment")];
  const { verifyPaystackPayment } = require("../credits/payment");

  try {
    harness.db.seed("users/pay_u1", { ai_credits: 10, email: "aisha@example.com" });
    harness.db.seed("credit_plans/pro_500", {
      name: "Scholar 500 Pack",
      active: true,
      price: 5000,
      credits: 500,
    });

    // Reject amount mismatch without crediting wallet
    await assert.rejects(
      () => verifyPaystackPayment.run({ auth: { uid: "pay_u1" }, data: { reference: "REF_BAD_AMT", plan_id: "pro_500" } }),
      /amount mismatch/i
    );
    assert.equal(harness.db.readRaw("users/pay_u1").ai_credits, 10);

    // Valid payment credits wallet once
    const paid = await verifyPaystackPayment.run({
      auth: { uid: "pay_u1" },
      data: { reference: "REF_OK_1", plan_id: "pro_500" },
    });
    assert.equal(paid.success, true);
    assert.equal(paid.credits_added, 500);
    assert.equal(paid.new_balance, 510);
    assert.equal(harness.db.readRaw("users/pay_u1").ai_credits, 510);

    // Replay with same reference rejected
    await assert.rejects(
      () => verifyPaystackPayment.run({ auth: { uid: "pay_u1" }, data: { reference: "REF_OK_1", plan_id: "pro_500" } }),
      /already been processed/i
    );
  } finally {
    https.request = origRequest;
    delete process.env.PAYSTACK_SECRET_KEY;
    harness.restore();
  }
});

test("Integration: Hardened admin/AI exam callables enforce authentication, admin role, and URL safety", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../ingestExamPdf")];
  delete require.cache[require.resolve("../generateExamFocusQuestions")];
  delete require.cache[require.resolve("../generateExamFocusAreas")];
  delete require.cache[require.resolve("../detectQuestionTopic")];
  delete require.cache[require.resolve("../generateTaskRecommendation")];

  const { ingestExamPdf } = require("../ingestExamPdf");
  const { examGenerateQuestions } = require("../generateExamFocusQuestions");
  const { examGenerateFocusAreas } = require("../generateExamFocusAreas");
  const { detectQuestionTopic } = require("../detectQuestionTopic");
  const { generateTaskRecommendation } = require("../generateTaskRecommendation");

  try {
    harness.db.seed("users/student_1", { role: "student" });
    harness.db.seed("admins/admin_1", { role: "admin" });

    // Unauthenticated callers blocked across all hardened callables
    await assert.rejects(() => ingestExamPdf.run({ auth: null, data: {} }), /Authentication required/);
    await assert.rejects(() => examGenerateQuestions.run({ auth: null, data: {} }), /Authentication required/);
    await assert.rejects(() => examGenerateFocusAreas.run({ auth: null, data: {} }), /Authentication required/);
    await assert.rejects(() => detectQuestionTopic.run({ auth: null, data: {} }), /Authentication required/);
    await assert.rejects(() => generateTaskRecommendation.run({ auth: null, data: {} }), /Authentication required/);

    // Non-admin student blocked from exam PDF ingestion
    await assert.rejects(
      () =>
        ingestExamPdf.run({
          auth: { uid: "student_1" },
          data: { file_url: "https://example.com/paper.pdf", exam_type: "WAEC", subject: "Physics" },
        }),
      /Admin privileges required/
    );

    // Even admin blocked from passing private metadata URL into ingestExamPdf
    await assert.rejects(
      () =>
        ingestExamPdf.run({
          auth: { uid: "admin_1" },
          data: { file_url: "http://169.254.169.254/latest/meta-data", exam_type: "WAEC", subject: "Physics" },
        }),
      /Blocked unsafe file_url target/
    );

    // Cross-user task recommendation denied for non-admin
    await assert.rejects(
      () => generateTaskRecommendation.run({ auth: { uid: "student_1" }, data: { userId: "other_user" } }),
      /Cannot request recommendations/
    );
  } finally {
    harness.restore();
  }
});
