const test = require("node:test");
const assert = require("node:assert/strict");
const { installFirebaseMock } = require("./helpers/mockFirebaseHarness");

test("Exam Pipeline: Answer-key-free scraper JSON normalization, 5-option preservation, Theory sub-parts, and multi-question chain linking", () => {
  const {
    stripOptionPrefix,
    resolveOptionalAnswerKey,
    normalizeAndLinkQuestions,
  } = require("../utils/questionIngestNormalizer");

  // 1. Tight scraper prefix stripping ("A.sweat excretion") without mangling normal English words
  assert.equal(stripOptionPrefix("A.sweat excretion"), "sweat excretion");
  assert.equal(stripOptionPrefix("B. $2.414 \\times 10^{3}$"), "$2.414 \\times 10^{3}$");
  assert.equal(stripOptionPrefix("A plant which grows on another plant"), "A plant which grows on another plant");
  assert.equal(stripOptionPrefix("A-level physics"), "A-level physics");

  // 2. Answer key resolution: never defaults missing keys to 'A', resolves full option text accurately
  const opts = ["Lagos", "Abuja", "Kano", "Port Harcourt", "Ibadan"];
  assert.equal(resolveOptionalAnswerKey(null, opts, false), null);
  assert.equal(resolveOptionalAnswerKey("", opts, false), null);
  assert.equal(resolveOptionalAnswerKey("Abuja", opts, false), "B");
  assert.equal(resolveOptionalAnswerKey("E. Ibadan", opts, false), "E");

  // 3. Mixed paper with:
  //    - Answer-key-free 5-option MCQ without question_number
  //    - Diagram range chain (Q2 -> Q3)
  //    - Implicit backward reference chain (Q4 -> Q5 "diagram above")
  //    - Two distinct comprehension passages (must get DIFFERENT stimulus_ids!)
  //    - Cloze passage with numbered blanks ___8___ and ___9___
  //    - Scraper Theory format (`questions: [{ part: "a", text: "..." }]` without top-level question_text)
  const rawPaper = [
    {
      question: "A plant which grows on another plant without harm is",
      options: ["A.parasite", "B.epiphyte", "C.saprophyte", "D.predator", "E.symbiont"],
      year: "2024",
    },
    {
      question_number: 2,
      image_url: "https://example.com/ear-diagram.png",
      instruction: "The diagram above illustrates a mammalian ear. Use it to answer questions 2 and 3.",
      question: "Which part maintains balance?",
      options: ["A. I", "B. II", "C. III", "D. IV"],
      year: "2024",
    },
    {
      question_number: 3,
      question: "Ossicles are located in the region labelled",
      options: ["A. I", "B. II", "C. III", "D. IV"],
      year: "2024",
    },
    {
      question_number: 4,
      instruction: "| Temp (C) | 20 | 40 | 60 |\n| --- | --- | --- | --- |\n| Rate | 15 | 90 | 10 |",
      question: "At what temperature is the reaction fastest?",
      options: ["20", "40", "60", "80"],
      year: "2024",
    },
    {
      question_number: 5,
      question: "From the table above, what happens between 40C and 60C?",
      options: ["Activation", "Denaturation", "Freezing", "Equilibrium"],
      year: "2024",
    },
    {
      question_number: 6,
      passage: "Passage Alpha discusses solar radiation and greenhouse gases across tropical latitudes in West Africa.",
      question_text: "What is the main subject of Passage Alpha?",
      options: ["Solar radiation", "Ocean tides", "Plate tectonics", "Wind erosion"],
      year: "2024",
    },
    {
      question_number: 7,
      passage: "Passage Alpha discusses solar radiation and greenhouse gases across tropical latitudes in West Africa.",
      question_text: "Which region is highlighted in Passage Alpha?",
      options: ["East Asia", "West Africa", "Antarctica", "Europe"],
      year: "2024",
    },
    {
      question_number: 8,
      passage: "In a modern hospital, the ___8___ diagnoses patients before the pharmacist ___9___ medication.",
      question_text: "Choose the most suitable word for gap 8.",
      options: ["physician", "warder", "cashier", "porter"],
      year: "2024",
    },
    {
      question_number: 9,
      passage: "In a modern hospital, the ___8___ diagnoses patients before the pharmacist ___9___ medication.",
      question_text: "Choose the most suitable word for gap 9.",
      options: ["dispenses", "consumes", "discards", "conceals"],
      year: "2024",
    },
    {
      question_number: 1,
      type: "Theory",
      instruction: "Given the equilibrium: N2 + 3H2 <-> 2NH3",
      questions: [
        { part: "a", text: "Name the industrial process." },
        { part: "b", text: "State Le Chatelier's principle." },
      ],
      year: "2024",
    },
  ];

  const res = normalizeAndLinkQuestions(rawPaper, {
    examType: "WAEC",
    subject: "Biology",
  });

  assert.equal(res.valid, true, `Unexpected validation errors: ${res.errors.join("; ")}`);
  assert.equal(res.questions.length, 10);

  // Q1: 5 options preserved, answer-key-free (null), auto-numbered to 1
  const q1 = res.questions[0];
  assert.equal(q1.question_number, 1);
  assert.equal(q1.options.length, 5);
  assert.equal(q1.options[0], "parasite");
  assert.equal(q1.correct_answer, null);

  // Q2 & Q3: Linked into diagram range chain; Q3 inherits media_url & instruction
  const q2 = res.questions.find((q) => q.type === "MCQ" && q.question_number === 2);
  const q3 = res.questions.find((q) => q.type === "MCQ" && q.question_number === 3);
  assert.ok(q2.stimulus_id);
  assert.equal(q2.stimulus_id, q3.stimulus_id);
  assert.equal(q3.media_url, "https://example.com/ear-diagram.png");
  assert.deepEqual(q3.group_range, [2, 3]);
  assert.equal(q3.group_order, 2);

  // Q4 & Q5: Linked via implicit "table above" backward reference
  const q4 = res.questions.find((q) => q.type === "MCQ" && q.question_number === 4);
  const q5 = res.questions.find((q) => q.type === "MCQ" && q.question_number === 5);
  assert.ok(q4.stimulus_id);
  assert.equal(q4.stimulus_id, q5.stimulus_id);
  assert.match(q5.instruction, /Temp \(C\)/);

  // Q6-Q7 (Passage Alpha) vs Q8-Q9 (Cloze Hospital): MUST have distinct stimulus_ids and cloze type
  const q6 = res.questions.find((q) => q.type === "MCQ" && q.question_number === 6);
  const q8 = res.questions.find((q) => q.type === "MCQ" && q.question_number === 8);
  assert.ok(q6.stimulus_id);
  assert.ok(q8.stimulus_id);
  assert.notEqual(q6.stimulus_id, q8.stimulus_id);
  assert.equal(q6.stimulus_type, "passage");
  assert.equal(q8.stimulus_type, "cloze");

  // Theory Q1: Scraper `questions` converted to canonical `sub_questions`
  const qt1 = res.questions.find((q) => q.type === "Theory");
  assert.ok(qt1);
  assert.equal(qt1.sub_questions.length, 2);
  assert.equal(qt1.sub_questions[0].label, "1a");
  assert.equal(qt1.sub_questions[1].label, "1b");
});

test("Exam Pipeline: Chunked >400 WriteBatch commit, deduplication, and O(1) exam_config.subjectMeta sync", async () => {
  const harness = installFirebaseMock();
  delete require.cache[require.resolve("../utils/questionIngestNormalizer")];
  delete require.cache[require.resolve("../utils/examConfigMetadata")];
  delete require.cache[require.resolve("../getAvailableYears")];

  const {
    normalizeAndLinkQuestions,
    commitNormalizedQuestionsToFirestore,
  } = require("../utils/questionIngestNormalizer");
  const { syncSubjectMetadata } = require("../utils/examConfigMetadata");
  const { getAvailableYears } = require("../getAvailableYears");
  const admin = require("firebase-admin");

  try {
    const db = admin.firestore();
    // Generate 430 questions across 2023 and 2024 to test >400 WriteBatch re-instantiation
    const raw430 = Array.from({ length: 430 }, (_, i) => ({
      question_number: (i % 215) + 1,
      question_text: `Synthetic Physics Question #${i + 1}`,
      options: ["10 N", "20 N", "30 N", "40 N"],
      year: i < 215 ? "2023" : "2024",
      type: "MCQ",
    }));

    const norm = normalizeAndLinkQuestions(raw430, {
      examType: "JAMB",
      subject: "Physics",
    });
    assert.equal(norm.valid, true);

    const firstCommit = await commitNormalizedQuestionsToFirestore(db, {
      examType: "JAMB",
      subject: "Physics",
      questions: norm.questions,
      stimuli: norm.stimuli,
    });
    assert.equal(firstCommit.createdCount, 430);
    assert.equal(firstCommit.updatedCount, 0);

    // Re-committing identical paper deduplicates by content_hash (0 duplicates created!)
    const secondCommit = await commitNormalizedQuestionsToFirestore(db, {
      examType: "JAMB",
      subject: "Physics",
      questions: norm.questions,
      stimuli: norm.stimuli,
    });
    assert.equal(secondCommit.createdCount, 0);
    assert.equal(secondCommit.updatedCount, 430);

    // Sync metadata & verify O(1) getAvailableYears response
    const meta = await syncSubjectMetadata(db, "JAMB", "Physics");
    assert.equal(meta.totalCount, 430);
    assert.deepEqual(meta.years, ["2024", "2023"]);

    const yearsRes = await getAvailableYears.run({
      auth: { uid: "student_1" },
      data: { exam_type: "JAMB", subject: "Physics" },
    });
    assert.deepEqual(yearsRes.years, ["2024", "2023"]);
    assert.equal(yearsRes.totalCount, 430);
  } finally {
    harness.restore();
  }
});

test("Exam Pipeline: ContextPacket formatting & Multimodal Batch Evaluation groups chained questions together", async () => {
  const {
    formatQuestionContextBlock,
    buildMultimodalUserMessage,
    evaluateExamBatchWithContext,
  } = require("../utils/examContextBuilder");

  // 1. Verify Cloze + Table + Preceding Chain formatting + Multimodal image_url wrapping
  const block = formatQuestionContextBlock({
    stimulusTitle: "Cloze Passage (Questions 16-17)",
    stimulusType: "cloze",
    questionNumber: 17,
    passage: "The surgeon entered the ___16___ and sterilized the ___17___.",
    instruction: "Choose the most appropriate medical register item.",
    mediaUrl: "https://example.com/theatre.png",
    precedingChain: [
      {
        question_number: 16,
        question_text: "Gap 16",
        options: ["theatre", "kitchen", "garage", "stadium"],
      },
    ],
  });

  assert.match(block, /Focus on numbered blank\/gap #17/);
  assert.match(block, /Preceding Chained Questions/);
  assert.match(block, /Q#16/);

  const multiMsg = buildMultimodalUserMessage("Solve this diagram question", [
    "https://example.com/theatre.png",
  ]);
  assert.equal(Array.isArray(multiMsg.content), true);
  assert.equal(multiMsg.content[1].type, "image_url");
  assert.equal(multiMsg.content[1].image_url.url, "https://example.com/theatre.png");

  // 2. Verify pre-cached context-hash-verified items evaluate deterministically without extra LLM calls
  const { computeContextHash } = require("../utils/questionIngestNormalizer");
  const validHash = computeContextHash({
    question_text: "Which organelle produces ATP?",
    options: ["Nucleus", "Mitochondrion", "Ribosome", "Golgi body"],
    instruction: "",
    passage: "",
    media_url: "",
    stimulus_id: null,
    sub_questions: [],
  });

  const batchEval = await evaluateExamBatchWithContext({
    db: null,
    providerCfg: { providerId: "openai", apiKey: "unused" },
    examType: "JAMB",
    defaultSubject: "Biology",
    persistCache: false,
    items: [
      {
        id: "q_bio_1",
        subject: "Biology",
        questionNumber: 1,
        question: "Which organelle produces ATP?",
        options: ["Nucleus", "Mitochondrion", "Ribosome", "Golgi body"],
        chosenLetter: "B",
        ai_resolved_answer: "B",
        ai_explanation: "Mitochondria are the site of aerobic respiration and ATP synthesis.",
        ai_topic: "Cell Organelles",
        ai_context_hash: validHash,
      },
    ],
  });

  assert.equal(batchEval.resolvedByAiCount, 0);
  assert.equal(batchEval.results.length, 1);
  assert.equal(batchEval.results[0].correctAnswer, "B");
  assert.equal(batchEval.results[0].isCorrect, true);
  assert.equal(batchEval.results[0].topic, "Cell Organelles");
});

test("Admin Exam Bank: save/delete questions keep counts, exhibit links, duplicates, health scan and import undo consistent", async () => {
  const harness = installFirebaseMock();
  for (const mod of [
    "../utils/questionIngestNormalizer",
    "../utils/examConfigMetadata",
    "../ingestExamPdf",
  ]) {
    delete require.cache[require.resolve(mod)];
  }
  const { manageExamBankAdmin } = require("../ingestExamPdf");
  const {
    normalizeAndLinkQuestions,
    commitNormalizedQuestionsToFirestore,
  } = require("../utils/questionIngestNormalizer");
  const admin = require("firebase-admin");
  const db = admin.firestore();

  const call = (data, uid = "admin_1") =>
    manageExamBankAdmin.run({ auth: { uid }, data: { exam_type: "JAMB", subject: "Biology", ...data } });

  try {
    harness.db.seed("users/admin_1", { role: "admin" });
    harness.db.seed("users/stu_1", { role: "student" });
    harness.db.seed("past_questions/JAMB/Biology/stimuli/items/stim_1", {
      year: "2024",
      title: "Ear diagram",
      stimulus_type: "diagram",
      media_url: "https://example.com/ear.png",
      assigned_questions: [],
    });

    // Non-admin blocked
    await assert.rejects(() => call({ action: "bank_health" }, "stu_1"), /Admin privileges/);

    // Create two questions without any answer key
    const q = (n, extra = {}) => ({
      year: "2024",
      type: "MCQ",
      question_number: n,
      question_text: `Biology question ${n}`,
      options: ["A. one", "B. two", "C. three", "D. four"],
      ...extra,
    });
    const r1 = await call({ action: "save_question", question: q(1) });
    const r2 = await call({ action: "save_question", question: q(2, { topic: "Cells" }) });
    assert.equal(r1.created, true);
    assert.equal(r2.subjectMeta.totalCount, 2);
    assert.equal(harness.db.readRaw(`past_questions/JAMB/Biology/${r1.docId}`).correct_answer, null);
    assert.deepEqual(harness.db.readRaw(`past_questions/JAMB/Biology/${r1.docId}`).options, ["one", "two", "three", "four"]);

    // Duplicate number rejected unless explicitly allowed; unknown year rejected
    await assert.rejects(() => call({ action: "save_question", question: q(1) }), /already exists/);
    await assert.rejects(
      () => call({ action: "save_question", question: q(9, { year: "" }) }),
      /year is required/i
    );

    // Link to a shared exhibit, then unlink
    const r3 = await call({ action: "save_question", question: q(3, { stimulus_id: "stim_1" }) });
    let stim = harness.db.readRaw("past_questions/JAMB/Biology/stimuli/items/stim_1");
    assert.deepEqual(stim.assigned_questions, [3]);
    const linked = harness.db.readRaw(`past_questions/JAMB/Biology/${r3.docId}`);
    assert.equal(linked.stimulus_id, "stim_1");
    assert.equal(linked.media_url, "https://example.com/ear.png");

    await call({ action: "save_question", doc_id: r3.docId, question: q(3, { stimulus_id: null }) });
    stim = harness.db.readRaw("past_questions/JAMB/Biology/stimuli/items/stim_1");
    assert.deepEqual(stim.assigned_questions, []);
    assert.equal(harness.db.readRaw(`past_questions/JAMB/Biology/${r3.docId}`).stimulus_id, undefined);

    // Bank health: missing topics on Q1 & Q3, number gap none (1..3 contiguous), orphan exhibit
    const health = await call({ action: "bank_health" });
    assert.equal(health.totals.total, 3);
    assert.equal(health.issueCounts.missing_topic, 2);
    assert.equal(health.issueCounts.orphan_exhibit, 1);
    assert.equal(health.perYear["2024"].total, 3);

    // Bulk move year then delete
    const moved = await call({ action: "bulk_update_questions", doc_ids: [r1.docId], patch: { year: "2023", topic: "Ecology" } });
    assert.equal(moved.updatedCount, 1);
    assert.deepEqual(moved.subjectMeta.years, ["2024", "2023"]);

    const del = await call({ action: "delete_questions", doc_ids: [r1.docId, r2.docId] });
    assert.equal(del.deletedCount, 2);
    assert.equal(del.subjectMeta.totalCount, 1);
    assert.deepEqual(del.subjectMeta.years, ["2024"]);

    // Import batch undo only removes docs created by that batch
    const norm = normalizeAndLinkQuestions(
      [
        { question_number: 10, question: "Imported one", options: ["a", "b"], year: "2022" },
        { question_number: 11, question: "Imported two", options: ["a", "b"], year: "2022" },
      ],
      { examType: "JAMB", subject: "Biology" }
    );
    const batchRef = db.collection("exam_import_batches").doc("batch_1");
    const stats = await commitNormalizedQuestionsToFirestore(db, {
      examType: "JAMB",
      subject: "Biology",
      questions: norm.questions,
      stimuli: norm.stimuli,
      importBatchId: "batch_1",
    });
    assert.equal(stats.createdDocIds.length, 2);
    await batchRef.set({
      examType: "JAMB",
      subject: "Biology",
      createdDocIds: stats.createdDocIds,
      stimulusIds: [],
      status: "active",
    });
    const undone = await call({ action: "undo_import_batch", batch_id: "batch_1" });
    assert.equal(undone.deletedCount, 2);
    assert.equal(undone.subjectMeta.totalCount, 1);
    await assert.rejects(() => call({ action: "undo_import_batch", batch_id: "batch_1" }), /already undone/);
  } finally {
    harness.restore();
  }
});
