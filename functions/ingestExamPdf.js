const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const pdf = require("pdf-parse");
const fetch = require("node-fetch");
const { callLLMGeneric, fillTemplateLoose } = require("./utils/aiHandler");
const { loadDomainAiConfig, getDomainPrompt } = require("./utils/unifiedAiRouter");
const { tryParseJsonFromText } = require("./utils/examHelpers");
const {
    isSafePublicHttpUrl,
    stripOptionPrefix,
    resolveOptionalAnswerKey,
    normalizeAndLinkQuestions,
    previewDuplicateStats,
    serializeExamPackV2,
    computeContextHash,
    computeContentHash,
    rehostExternalImages,
    commitNormalizedQuestionsToFirestore,
} = require("./utils/questionIngestNormalizer");
const { evaluateExamBatchWithContext } = require("./utils/examContextBuilder");
const {
    syncSubjectMetadata,
    applySubjectMetaDelta,
} = require("./utils/examConfigMetadata");

const db = admin.firestore();
const openaiApiKey = defineSecret("OPENAI_API_KEY");
const geminiApiKey = defineSecret("GEMINI_API_KEY");

const MAX_CHARS_PER_CHUNK = 55000;

/**
 * Splits extracted PDF text on numbered question boundaries (`\n12. ` / `\n12) `)
 * or double-newline paragraphs so passages and multi-part questions are not cut mid-sentence.
 */
function splitExamTextIntoChunks(text, maxChars = MAX_CHARS_PER_CHUNK) {
    const clean = String(text || "").trim();
    if (!clean) return [];
    if (clean.length <= maxChars) return [clean];

    const chunks = [];
    let currentIndex = 0;

    while (currentIndex < clean.length) {
        let endIndex = Math.min(currentIndex + maxChars, clean.length);

        if (endIndex < clean.length) {
            const windowSlice = clean.slice(currentIndex, endIndex);
            // Prefer splitting right before a numbered question line in the second half of the chunk
            const halfOffset = Math.floor(maxChars * 0.5);
            const tailSlice = windowSlice.slice(halfOffset);
            const qBoundaryMatches = [...tailSlice.matchAll(/\n(?=(?:QUESTION\s+)?\d{1,3}\s*[.)]\s+)/gi)];

            if (qBoundaryMatches.length > 0) {
                const lastMatch = qBoundaryMatches[qBoundaryMatches.length - 1];
                endIndex = currentIndex + halfOffset + lastMatch.index;
            } else {
                const paragraphBreak = clean.lastIndexOf("\n\n", endIndex);
                if (paragraphBreak > currentIndex + halfOffset) {
                    endIndex = paragraphBreak;
                } else {
                    const sentenceBreak = clean.lastIndexOf(". ", endIndex);
                    if (sentenceBreak > currentIndex + halfOffset) {
                        endIndex = sentenceBreak + 1;
                    }
                }
            }
        }

        const piece = clean.slice(currentIndex, endIndex).trim();
        if (piece) chunks.push(piece);
        currentIndex = Math.max(endIndex, currentIndex + 1);
    }

    return chunks;
}

async function verifyAdminCaller(request) {
    if (!request.auth || !request.auth.uid) {
        throw new HttpsError("unauthenticated", "Authentication required");
    }

    const callerUid = request.auth.uid;
    const [userSnap, adminSnap] = await Promise.all([
        db.collection("users").doc(callerUid).get(),
        db.collection("admins").doc(callerUid).get(),
    ]);
    const role = String(userSnap.exists ? userSnap.data()?.role || "" : "");
    const isAdminUser =
        adminSnap.exists ||
        ["admin", "Admin", "super_admin", "superadmin", "owner"].includes(role);
    if (!isAdminUser) {
        throw new HttpsError("permission-denied", "Admin privileges required to ingest exam banks.");
    }
    return callerUid;
}

exports.ingestExamPdf = onCall(
    {
        timeoutSeconds: 540,
        memory: "1GiB",
        secrets: [openaiApiKey, geminiApiKey],
    },
    async (request) => {
        const callerUid = await verifyAdminCaller(request);
        console.log("[IngestExam] Function invoked by admin:", callerUid);

        const {
            file_url,
            raw_questions,
            raw_stimuli,
            raw_pack,
            exam_type,
            subject,
            year,
            question_type,
            preview_only = false,
            rehost_images = true,
        } = request.data || {};

        const packQuestions =
            raw_pack && typeof raw_pack === "object" && Array.isArray(raw_pack.questions)
                ? raw_pack.questions
                : null;
        const packStimuli =
            raw_pack && typeof raw_pack === "object" && Array.isArray(raw_pack.stimuli)
                ? raw_pack.stimuli
                : null;
        const directQuestions = Array.isArray(raw_questions) ? raw_questions : packQuestions;
        const hasDirectArray = Array.isArray(directQuestions);
        if ((!file_url && !hasDirectArray) || !exam_type || !subject) {
            throw new HttpsError(
                "invalid-argument",
                "Missing required fields: file_url (or raw_questions / raw_pack), exam_type, subject"
            );
        }

        if (file_url) {
            let parsedUrl;
            try {
                parsedUrl = new URL(String(file_url));
            } catch (_) {
                throw new HttpsError("invalid-argument", "Invalid file_url.");
            }
            if (!isSafePublicHttpUrl(parsedUrl.toString())) {
                throw new HttpsError("invalid-argument", "Blocked unsafe file_url target.");
            }
        }

        const qType = question_type || null;
        const qYear = year ? String(year).trim() : null;
        const pipelineWarnings = [];

        try {
            let extractedRawQuestions = [];
            let extractedRawStimuli = Array.isArray(raw_stimuli)
                ? raw_stimuli
                : Array.isArray(packStimuli)
                  ? packStimuli
                  : [];

            if (hasDirectArray) {
                extractedRawQuestions = directQuestions;
            } else {
                console.log("[IngestExam] Downloading file:", file_url);
                const response = await fetch(file_url);
                if (!response.ok) {
                    throw new Error(`Failed to fetch file: ${response.statusText}`);
                }

                const cleanPath = String(file_url).split("?")[0].toLowerCase();
                const isJson =
                    cleanPath.endsWith(".json") ||
                    (response.headers.get("content-type") || "").includes("json");

                const buffer = await response.buffer();

                if (isJson) {
                    const jsonText = buffer.toString("utf-8");
                    const rawData = JSON.parse(jsonText);
                    if (Array.isArray(rawData)) {
                        extractedRawQuestions = rawData;
                    } else if (rawData && Array.isArray(rawData.questions)) {
                        extractedRawQuestions = rawData.questions;
                        if (Array.isArray(rawData.stimuli)) {
                            extractedRawStimuli = rawData.stimuli;
                        }
                    } else {
                        throw new Error("JSON must be an array of question objects (or { stimuli: [...], questions: [...] }).");
                    }
                } else {
                    const pdfData = await pdf(buffer);
                    const text = String(pdfData.text || "").trim();
                    if (text.length < 30) {
                        throw new Error(
                            "Could not extract readable text from this PDF (it may be a scanned image PDF). Run OCR or upload structured JSON."
                        );
                    }

                    const chunks = splitExamTextIntoChunks(text);
                    const examCfg = await loadDomainAiConfig("exam_prep", true);
                    const customTemplate = await getDomainPrompt("exam_prep", "pdf_question_extractor");

                    for (let i = 0; i < chunks.length; i++) {
                        const chunk = chunks[i];
                        const baseRules = fillTemplateLoose(customTemplate, {
                            examType: exam_type,
                            subject,
                            yearContext: qYear || "Unknown (extract from paper header if present)",
                            questionType: qType || "MCQ or Theory as written",
                        });

                        const prompt = `${baseRules}

CRITICAL CONTEXT-PRESERVATION RULES (NO INITIAL ANSWER KEY REQUIRED):
1. Do NOT invent or guess "correct_answer" if it is not explicitly printed in the paper — set "correct_answer": null. Akeko+ AI Examiner evaluates answers dynamically in context.
2. Preserve ALL preceding context faithfully:
   - Put shared comprehension/cloze/literary passages in "passage".
   - Put tables (formatted as clean GFM Markdown tables), chemical equations, experimental setups, and range directives (e.g. "Use the diagram/table above to answer questions 11-14") in "instruction".
   - For Theory questions with parts (a, b, c, i, ii), extract them into "sub_questions": [{"label": "a", "text": "..."}].
   - If a diagram/graph/circuit is referenced, set "has_diagram": true and describe what is referenced in "diagram_description".
3. Strip leading "A. "/"B. " labels from MCQ "options" items (keep 4 or 5 options as printed). Use KaTeX ($...$) for math/chemical formulas.

Each object in the returned JSON array should include:
- question_number (integer)
- type ("MCQ" or "Theory")
- question_text (string)
- instruction (string or null)
- passage (string or null)
- options (array of clean option strings for MCQ, [] for Theory)
- sub_questions (array of {label, text} for multi-part Theory, [] for MCQ)
- correct_answer (letter "A"-"E" ONLY if explicitly marked in source, otherwise null)
- year (${qYear ? `'${qYear}'` : "extracted year string or 'Unknown'"})
- topic (concise curriculum topic name)
- has_diagram (boolean)
- diagram_description (string or null)

Input Exam Paper Text (Part ${i + 1} of ${chunks.length}):
${chunk}`;

                        try {
                            const responseText = await callLLMGeneric(
                                {
                                    providerId: examCfg.pdfExtractionProvider || examCfg.providerId,
                                    apiKey: examCfg.pdfExtractionApiKey || examCfg.apiKey,
                                    apiBase: examCfg.pdfExtractionApiBase || examCfg.apiBase,
                                    model: examCfg.pdfExtractionModel || examCfg.model || "gemini-2.5-flash",
                                    temperature: 0.2,
                                    maxTokens: 12000,
                                },
                                [
                                    {
                                        role: "system",
                                        content:
                                            "You are an academic exam JSON extractor. Output strictly a valid JSON array only.",
                                    },
                                    { role: "user", content: prompt },
                                ]
                            );

                            const parsedChunk = tryParseJsonFromText(responseText, null);
                            const chunkList = Array.isArray(parsedChunk)
                                ? parsedChunk
                                : parsedChunk && Array.isArray(parsedChunk.questions)
                                  ? parsedChunk.questions
                                  : null;

                            if (Array.isArray(chunkList) && chunkList.length > 0) {
                                extractedRawQuestions.push(...chunkList);
                            } else {
                                pipelineWarnings.push(
                                    `PDF chunk ${i + 1}/${chunks.length} did not return valid JSON questions and was skipped.`
                                );
                            }
                        } catch (chunkErr) {
                            console.error(`[IngestExam] Chunk ${i + 1} failed: ${chunkErr.message}`);
                            pipelineWarnings.push(
                                `PDF chunk ${i + 1}/${chunks.length} extraction error: ${chunkErr.message}`
                            );
                        }
                    }
                }
            }

            if (extractedRawQuestions.length === 0) {
                throw new Error("No questions could be extracted from the provided input.");
            }

            const normResult = normalizeAndLinkQuestions(extractedRawQuestions, {
                examType: exam_type,
                subject,
                year: qYear,
                questionType: qType,
                stimuli: extractedRawStimuli,
            });

            pipelineWarnings.push(...normResult.warnings);

            if (!normResult.valid) {
                throw new HttpsError(
                    "invalid-argument",
                    `Validation failed:\n${normResult.errors.slice(0, 15).join("\n")}`,
                    { errors: normResult.errors, warnings: pipelineWarnings }
                );
            }

            if (!preview_only && rehost_images !== false) {
                await rehostExternalImages(
                    normResult.questions,
                    normResult.stimuli,
                    { examType: exam_type, subject },
                    pipelineWarnings
                );
            }

            const unknownYearCount = normResult.questions.filter(
                (q) => !q.year || q.year === "Unknown"
            ).length;
            if (unknownYearCount > 0) {
                if (!preview_only && !request.data?.allow_unknown_year) {
                    throw new HttpsError(
                        "invalid-argument",
                        `${unknownYearCount} question(s) have no year. Enter the exam year before publishing.`
                    );
                }
                pipelineWarnings.push(
                    `${unknownYearCount} question(s) have no year. A year is required to publish.`
                );
            }

            if (preview_only) {
                const dup = await previewDuplicateStats(db, {
                    examType: exam_type,
                    subject,
                    questions: normResult.questions,
                }).catch(() => ({ existingCount: 0, newCount: normResult.questions.length }));
                return {
                    success: true,
                    preview: true,
                    count: normResult.questions.length,
                    newCount: dup.newCount,
                    existingCount: dup.existingCount,
                    stimuliCount: normResult.stimuli.length,
                    chainedQuestionCount: normResult.questions.filter((q) => Boolean(q.stimulus_id)).length,
                    diagramQuestionCount: normResult.questions.filter((q) => Boolean(q.media_url || q.has_diagram)).length,
                    questions: normResult.questions,
                    stimuli: normResult.stimuli,
                    warnings: pipelineWarnings,
                };
            }

            const batchRef = db.collection("exam_import_batches").doc();
            const commitStats = await commitNormalizedQuestionsToFirestore(db, {
                examType: exam_type,
                subject,
                questions: normResult.questions,
                stimuli: normResult.stimuli,
                importBatchId: batchRef.id,
            });

            const batchYears = Array.from(
                new Set(normResult.questions.map((q) => String(q.year || "Unknown")))
            );
            await batchRef.set({
                examType: exam_type,
                subject,
                years: batchYears,
                sourceLabel: String(request.data?.source_label || "").slice(0, 200) || null,
                createdBy: callerUid,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                totalWritten: commitStats.totalWritten,
                createdCount: commitStats.createdCount,
                updatedCount: commitStats.updatedCount,
                createdDocIds: commitStats.createdDocIds.slice(0, 5000),
                stimulusIds: normResult.stimuli.map((s) => s.id).slice(0, 500),
                status: "active",
            });

            const subjectMeta = await syncSubjectMetadata(db, exam_type, subject, {
                ensureSubjectListed: true,
            });

            return {
                success: true,
                importBatchId: batchRef.id,
                count: commitStats.totalWritten,
                createdCount: commitStats.createdCount,
                updatedCount: commitStats.updatedCount,
                stimuliCount: commitStats.stimuliCount,
                warnings: pipelineWarnings,
                subjectMeta,
            };
        } catch (error) {
            console.error("[IngestExam] ERROR:", error);
            if (error instanceof HttpsError) throw error;
            throw new HttpsError("internal", `Ingestion failed: ${error.message}`);
        }
    }
);

/**
 * Admin maintenance & moderation callable for Exam Prep:
 * - `sync_all_metadata`: Rebuilds `exam_config/{examType}.subjectMeta` across all configured exams
 * - `backfill_subject_chains`: Auto-links multi-question chains/stimuli on existing questions in a subject
 * - `review_submission`: Approves (normalizes + publishes) or rejects a `question_submissions/{id}` pack
 * - `delete_subject_clean`: Cascade-deletes all questions, passages, and stimuli for a subject + updates `exam_config`
 * - `delete_year_clean`: Cascade-deletes all questions, passages, and stimuli for `(examType, subject, year)` + syncs metadata
 */
exports.manageExamBankAdmin = onCall(
    {
        timeoutSeconds: 300,
        memory: "512MiB",
        secrets: [openaiApiKey, geminiApiKey],
    },
    async (request) => {
        const callerUid = await verifyAdminCaller(request);
        const data = request.data || {};
        const action = String(data.action || "").trim();

        const deleteCollectionDocsInBatches = async (colRef, filterFn = null) => {
            const snap = await colRef.get();
            let batch = db.batch();
            let ops = 0;
            let deleted = 0;
            for (const doc of snap.docs) {
                if (filterFn && !filterFn(doc)) continue;
                batch.delete(doc.reference);
                ops += 1;
                deleted += 1;
                if (ops >= 400) {
                    await batch.commit();
                    batch = db.batch();
                    ops = 0;
                }
            }
            if (ops > 0) await batch.commit();
            return deleted;
        };

        if (action === "sync_all_metadata") {
            const targetExam = data.exam_type ? String(data.exam_type).trim() : null;
            const cfgSnap = await db.collection("exam_config").get();
            const summary = [];

            for (const doc of cfgSnap.docs) {
                if (targetExam && doc.id !== targetExam) continue;
                const subs = Array.isArray(doc.data()?.subjects) ? doc.data().subjects : [];
                for (const sub of subs) {
                    const meta = await syncSubjectMetadata(db, doc.id, String(sub), {
                        ensureSubjectListed: true,
                    });
                    summary.push({ examType: doc.id, subject: sub, ...meta });
                }
            }
            return { ok: true, syncedCount: summary.length, summary };
        }

        if (action === "backfill_subject_chains") {
            const examType = String(data.exam_type || "").trim();
            const subject = String(data.subject || "").trim();
            const yearFilter = data.year ? String(data.year).trim() : null;
            if (!examType || !subject) {
                throw new HttpsError("invalid-argument", "exam_type and subject are required.");
            }

            const colRef = db.collection("past_questions").doc(examType).collection(subject);
            const snap = yearFilter
                ? await colRef.where("year", "==", yearFilter).get()
                : await colRef.get();

            const existingDocs = snap.docs.filter(
                (d) => d.id !== "passages" && d.id !== "stimuli" && !d.id.startsWith("_")
            );
            if (existingDocs.length === 0) {
                return { ok: true, updatedCount: 0, stimuliCount: 0 };
            }

            const rawItems = existingDocs.map((d) => ({ _docId: d.id, ...d.data() }));
            const norm = normalizeAndLinkQuestions(rawItems, { examType, subject });

            let batch = db.batch();
            let ops = 0;
            const flush = async (force = false) => {
                if (ops >= 400 || (force && ops > 0)) {
                    await batch.commit();
                    batch = db.batch();
                    ops = 0;
                }
            };

            for (const st of norm.stimuli) {
                const stRef = colRef.doc("stimuli").collection("items").doc(st.id);
                batch.set(
                    stRef,
                    {
                        ...st,
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                        created_at: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    { merge: true }
                );
                ops += 1;
                await flush(false);
            }

            // Update existing docs in place by their ORIGINAL doc id (never by array index —
            // invalid items are skipped during normalization and would shift positions)
            for (const nq of norm.questions) {
                if (!nq._doc_id) continue;
                const origRef = colRef.doc(nq._doc_id);
                batch.set(
                    origRef,
                    {
                        question_number: nq.question_number,
                        question_text: nq.question_text,
                        question: nq.question,
                        instruction: nq.instruction,
                        passage: nq.passage,
                        options: nq.options,
                        sub_questions: nq.sub_questions,
                        media_url: nq.media_url,
                        stimulus_id: nq.stimulus_id,
                        stimulus_type: nq.stimulus_type,
                        stimulus_title: nq.stimulus_title,
                        group_order: nq.group_order,
                        group_range: nq.group_range,
                        content_hash: nq.content_hash,
                        context_hash: nq.context_hash,
                        updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    { merge: true }
                );
                ops += 1;
                await flush(false);
            }
            await flush(true);

            const meta = await syncSubjectMetadata(db, examType, subject);
            return {
                ok: true,
                updatedCount: norm.questions.length,
                stimuliCount: norm.stimuli.length,
                chainedCount: norm.questions.filter((q) => Boolean(q.stimulus_id)).length,
                subjectMeta: meta,
            };
        }

        if (action === "review_submission") {
            const submissionId = String(data.submission_id || "").trim();
            const decision = String(data.decision || "").trim().toLowerCase(); // 'approve' | 'reject'
            const reviewNote = String(data.review_note || "").trim();
            if (!submissionId || !["approve", "reject"].includes(decision)) {
                throw new HttpsError("invalid-argument", "submission_id and decision ('approve'|'reject') required.");
            }

            const subRef = db.collection("question_submissions").doc(submissionId);
            const subSnap = await subRef.get();
            if (!subSnap.exists) {
                throw new HttpsError("not-found", "Submission not found.");
            }

            const subData = subSnap.data() || {};
            const notifySubmitter = async (statusLabel, extraMsg) => {
                const subUid = String(subData.submitterUid || "").trim();
                if (!subUid) return;
                try {
                    await db.collection("users").doc(subUid).collection("notifications").add({
                        title: statusLabel === "approved"
                            ? "Question Pack Approved"
                            : "Question Pack Needs Revision",
                        body: extraMsg,
                        type: "question_submission_review",
                        submissionId,
                        status: statusLabel,
                        read: false,
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                } catch (_) {}
            };

            if (decision === "reject") {
                await subRef.update({
                    status: "rejected",
                    reviewedBy: callerUid,
                    reviewNote: reviewNote || null,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                await notifySubmitter(
                    "rejected",
                    `Your submission "${subData.title || subData.subject || "Question Pack"}" was declined.${reviewNote ? ` Note: ${reviewNote}` : ""}`
                );
                return { ok: true, status: "rejected" };
            }

            const examType = String(subData.examType || "").trim();
            const subject = String(subData.subject || "").trim();
            const year = String(subData.year || "Unknown").trim();
            const rawQuestions =
                Array.isArray(data.questions) && data.questions.length > 0
                    ? data.questions
                    : Array.isArray(subData.questions)
                      ? subData.questions
                      : [];

            const norm = normalizeAndLinkQuestions(rawQuestions, { examType, subject, year });
            if (!norm.valid) {
                throw new HttpsError(
                    "invalid-argument",
                    `Submission failed validation: ${norm.errors.join("; ")}`
                );
            }

            // Merge any explicit stimuli submitted alongside the pack
            const mergedStimuli = [...norm.stimuli];
            if (Array.isArray(subData.stimuli)) {
                for (const st of subData.stimuli) {
                    if (!st || !st.id) continue;
                    if (!mergedStimuli.some((m) => m.id === st.id)) {
                        mergedStimuli.push({
                            id: String(st.id),
                            year,
                            stimulus_type: st.stimulusType || st.stimulus_type || "passage",
                            title: st.title || "Reference Exhibit",
                            instruction: st.instruction || null,
                            content_markdown: st.passage || st.content_markdown || null,
                            passage: st.passage || null,
                            media_url: st.mediaUrl || st.media_url || null,
                            assigned_questions: [],
                        });
                    }
                }
            }

            const stats = await commitNormalizedQuestionsToFirestore(db, {
                examType,
                subject,
                questions: norm.questions,
                stimuli: mergedStimuli,
            });
            await syncSubjectMetadata(db, examType, subject, { ensureSubjectListed: true });

            await subRef.update({
                status: "approved",
                reviewedBy: callerUid,
                reviewNote: reviewNote || null,
                publishedCount: stats.totalWritten,
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            await notifySubmitter(
                "approved",
                `Your "${subData.title || subject}" pack (${stats.totalWritten} questions) was published to ${examType} · ${subject}.`
            );

            return { ok: true, status: "approved", publishedCount: stats.totalWritten };
        }

        if (action === "rename_subject") {
            const examType = String(data.exam_type || "").trim();
            const oldSubject = String(data.old_subject || "").trim();
            const newSubject = String(data.new_subject || "").trim();
            if (!examType || !oldSubject || !newSubject) {
                throw new HttpsError("invalid-argument", "exam_type, old_subject, and new_subject are required.");
            }
            if (oldSubject === newSubject) {
                return { ok: true, movedQuestions: 0 };
            }

            const oldCol = db.collection("past_questions").doc(examType).collection(oldSubject);
            const newCol = db.collection("past_questions").doc(examType).collection(newSubject);

            const copySubcollection = async (srcCol, dstCol, patchSubject = false) => {
                const snap = await srcCol.get();
                let batch = db.batch();
                let ops = 0;
                let moved = 0;
                for (const doc of snap.docs) {
                    if (patchSubject && isReservedId(doc.id)) continue;
                    const payload = { ...doc.data() };
                    if (patchSubject) payload.subject = newSubject;
                    batch.set(dstCol.doc(doc.id), payload, { merge: true });
                    ops += 1;
                    moved += 1;
                    if (ops >= 400) {
                        await batch.commit();
                        batch = db.batch();
                        ops = 0;
                    }
                }
                if (ops > 0) await batch.commit();
                return moved;
            };

            await copySubcollection(oldCol.doc("stimuli").collection("items"), newCol.doc("stimuli").collection("items"), false);
            await copySubcollection(oldCol.doc("passages").collection("all_passages"), newCol.doc("passages").collection("all_passages"), false);
            const movedQuestions = await copySubcollection(oldCol, newCol, true);

            await deleteCollectionDocsInBatches(oldCol.doc("stimuli").collection("items"));
            await deleteCollectionDocsInBatches(oldCol.doc("passages").collection("all_passages"));
            await deleteCollectionDocsInBatches(oldCol);

            await syncSubjectMetadata(db, examType, oldSubject, {
                forceRemoveSubject: true,
                removeSubjectIfEmpty: true,
            });
            const meta = await syncSubjectMetadata(db, examType, newSubject, {
                ensureSubjectListed: true,
            });
            return { ok: true, movedQuestions, subjectMeta: meta };
        }

        if (action === "delete_year_clean") {
            const examType = String(data.exam_type || "").trim();
            const subject = String(data.subject || "").trim();
            const year = String(data.year || "").trim();
            if (!examType || !subject || !year) {
                throw new HttpsError("invalid-argument", "exam_type, subject, and year are required.");
            }
            const baseCol = db.collection("past_questions").doc(examType).collection(subject);
            const deletedQuestions = await deleteCollectionDocsInBatches(
                baseCol,
                (d) =>
                    d.id !== "passages" &&
                    d.id !== "stimuli" &&
                    String(d.data()?.year || "") === year
            );
            await deleteCollectionDocsInBatches(
                baseCol.doc("passages").collection("all_passages"),
                (d) => String(d.data()?.year || "") === year
            );
            await deleteCollectionDocsInBatches(
                baseCol.doc("stimuli").collection("items"),
                (d) => String(d.data()?.year || "") === year
            );
            const meta = await syncSubjectMetadata(db, examType, subject, {
                ensureSubjectListed: false,
            });
            return { ok: true, deletedQuestions, subjectMeta: meta };
        }

        if (action === "delete_subject_clean") {
            const examType = String(data.exam_type || "").trim();
            const subject = String(data.subject || "").trim();
            if (!examType || !subject) {
                throw new HttpsError("invalid-argument", "exam_type and subject are required.");
            }
            const baseCol = db.collection("past_questions").doc(examType).collection(subject);
            await deleteCollectionDocsInBatches(baseCol.doc("passages").collection("all_passages"));
            await deleteCollectionDocsInBatches(baseCol.doc("stimuli").collection("items"));
            const deletedQuestions = await deleteCollectionDocsInBatches(baseCol);

            await syncSubjectMetadata(db, examType, subject, {
                forceRemoveSubject: true,
                removeSubjectIfEmpty: true,
            });
            return { ok: true, deletedQuestions };
        }

        // ======================= SINGLE-QUESTION & BULK MANAGEMENT =======================
        const isReservedId = (id) => id === "passages" || id === "stimuli" || String(id).startsWith("_");
        const docIsTheory = (d) => {
            const t = String(d.type || "").trim().toLowerCase();
            const opts = Array.isArray(d.options) ? d.options : [];
            return t === "theory" || t === "essay" || (t !== "mcq" && opts.length === 0);
        };
        const docDelta = (d, sign) => ({
            year: d.year,
            isTheory: docIsTheory(d),
            chained: Boolean(d.stimulus_id || d.passage_id),
            diagram: Boolean(d.media_url || d.image_url || d.imageUrl),
            sign,
        });
        const requireScope = () => {
            const examType = String(data.exam_type || "").trim();
            const subject = String(data.subject || "").trim();
            if (!examType || !subject) {
                throw new HttpsError("invalid-argument", "exam_type and subject are required.");
            }
            return {
                examType,
                subject,
                colRef: db.collection("past_questions").doc(examType).collection(subject),
            };
        };
        const chunk = (arr, n) => {
            const out = [];
            for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
            return out;
        };

        if (action === "save_question") {
            const { examType, subject, colRef } = requireScope();
            const docId = data.doc_id ? String(data.doc_id).trim() : null;
            const q = data.question && typeof data.question === "object" ? data.question : {};

            const year = String(q.year || "").trim();
            if (!year || year.toLowerCase() === "unknown") {
                throw new HttpsError("invalid-argument", "A valid exam year is required.");
            }
            const type = String(q.type || "MCQ").trim().toLowerCase() === "theory" ? "Theory" : "MCQ";
            const qNum = parseInt(String(q.question_number ?? "").replace(/[^\d]/g, ""), 10);
            if (!Number.isFinite(qNum) || qNum <= 0) {
                throw new HttpsError("invalid-argument", "Question number must be a positive integer.");
            }
            const options =
                type === "MCQ"
                    ? (Array.isArray(q.options) ? q.options : [])
                          .map((o) => stripOptionPrefix(o))
                          .filter((o) => o.length > 0)
                          .slice(0, 5)
                    : [];
            const subQuestions = type === "Theory" && Array.isArray(q.sub_questions) ? q.sub_questions : [];
            const questionText = String(q.question_text || q.question || "").trim();
            if (!questionText && subQuestions.length === 0) {
                throw new HttpsError("invalid-argument", "Question text (or theory sub-questions) is required.");
            }
            if (type === "MCQ" && options.length < 2) {
                throw new HttpsError("invalid-argument", "MCQ questions need at least 2 options.");
            }

            // Duplicate (year, type, number) guard
            const sameYear = await colRef.where("year", "==", year).get();
            const clash = sameYear.docs.find((d) => {
                if (isReservedId(d.id) || d.id === docId) return false;
                const dd = d.data() || {};
                return (
                    Number(dd.question_number) === qNum &&
                    (docIsTheory(dd) ? "Theory" : "MCQ") === type
                );
            });
            if (clash && !data.allow_duplicate_number) {
                throw new HttpsError(
                    "already-exists",
                    `Question #${qNum} (${type}) already exists in ${year}. Change the number or confirm to allow a duplicate.`
                );
            }

            const docRef = docId ? colRef.doc(docId) : colRef.doc();
            const prevSnap = docId ? await docRef.get() : null;
            const prev = prevSnap && prevSnap.exists ? prevSnap.data() || {} : null;
            if (docId && !prev) {
                throw new HttpsError("not-found", "Question to edit was not found.");
            }

            const FV = admin.firestore.FieldValue;
            const stimId = q.stimulus_id ? String(q.stimulus_id).trim() : null;
            let stim = null;
            if (stimId) {
                const stimSnap = await colRef.doc("stimuli").collection("items").doc(stimId).get();
                if (!stimSnap.exists) {
                    throw new HttpsError("not-found", `Shared exhibit ${stimId} does not exist.`);
                }
                stim = stimSnap.data() || {};
            }

            const optionalAnswer = resolveOptionalAnswerKey(
                q.correct_answer,
                options,
                type === "Theory"
            );
            const instruction = String(q.instruction || "").trim() || (stim && stim.instruction) || null;
            const passage = String(q.passage || "").trim() || (stim && (stim.passage || stim.content_markdown)) || null;
            const mediaUrl = String(q.media_url || "").trim() || (stim && stim.media_url) || null;
            const mediaAlt = String(q.media_alt || "").trim() || (stim && stim.media_alt) || null;
            const dependsOn = Array.isArray(q.depends_on_questions)
                ? q.depends_on_questions
                    .map((n) => parseInt(String(n), 10))
                    .filter((n) => Number.isFinite(n) && n > 0)
                : [];
            const topic = String(q.topic || "").trim() || null;
            const rawDiff = String(q.difficulty || "").trim().toLowerCase();

            const core = {
                year,
                type,
                question_number: qNum,
                question_text: questionText,
                instruction,
                passage,
                options,
                sub_questions: subQuestions,
                media_url: mediaUrl,
                media_alt: mediaAlt,
                stimulus_id: stimId,
                depends_on_questions: dependsOn,
            };
            const payload = {
                exam_type: examType,
                subject,
                year,
                type,
                question_number: qNum,
                question_text: questionText,
                question: questionText,
                instruction,
                passage,
                section_text: passage,
                options,
                sub_questions: subQuestions,
                media_url: mediaUrl,
                media_alt: mediaAlt,
                diagram_description: mediaAlt,
                has_diagram: Boolean(mediaUrl),
                depends_on_questions: dependsOn,
                correct_answer: optionalAnswer,
                explanation: String(q.explanation || "").trim() || null,
                topic,
                difficulty: ["easy", "medium", "hard"].includes(rawDiff) ? rawDiff : null,
                content_hash: computeContentHash(examType, subject, core),
                context_hash: computeContextHash(core),
                ai_resolved_answer: FV.delete(),
                ai_explanation: FV.delete(),
                ai_context_hash: FV.delete(),
                updated_at: FV.serverTimestamp(),
                updated_by: callerUid,
                ...(prev ? {} : { created_at: FV.serverTimestamp(), createdAt: FV.serverTimestamp() }),
            };
            if (stimId) {
                payload.stimulus_id = stimId;
                payload.passage_id = stimId;
                payload.stimulus_type = stim.stimulus_type || "passage";
                payload.stimulus_title = stim.title || "Reference Exhibit";
                payload.group_range = Array.isArray(stim.group_range) ? stim.group_range : null;
            } else if (prev && (prev.stimulus_id || prev.passage_id)) {
                payload.stimulus_id = FV.delete();
                payload.passage_id = FV.delete();
                payload.stimulus_type = FV.delete();
                payload.stimulus_title = FV.delete();
                payload.group_order = FV.delete();
                payload.group_range = FV.delete();
            } else {
                delete payload.stimulus_id;
            }

            const batch = db.batch();
            batch.set(docRef, payload, { merge: true });

            // Maintain shared-exhibit membership lists
            const prevStimId = prev ? prev.stimulus_id || prev.passage_id || null : null;
            const prevNum = prev ? Number(prev.question_number) : null;
            const stimItems = colRef.doc("stimuli").collection("items");
            if (prevStimId && (prevStimId !== stimId || prevNum !== qNum)) {
                const prevStimSnap = await stimItems.doc(String(prevStimId)).get();
                if (prevStimSnap.exists) {
                    batch.update(stimItems.doc(String(prevStimId)), {
                        assigned_questions: FV.arrayRemove(prevNum),
                    });
                }
            }
            if (stimId) {
                batch.update(stimItems.doc(stimId), {
                    assigned_questions: FV.arrayUnion(qNum),
                    updated_at: FV.serverTimestamp(),
                });
            }
            await batch.commit();

            const deltas = [];
            if (prev) deltas.push(docDelta(prev, -1));
            deltas.push(docDelta({ ...core, stimulus_id: stimId, media_url: mediaUrl }, 1));
            const meta = await applySubjectMetaDelta(db, examType, subject, deltas);
            return { ok: true, docId: docRef.id, created: !prev, subjectMeta: meta };
        }

        if (action === "delete_questions") {
            const { examType, subject, colRef } = requireScope();
            const ids = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 1000);
            if (ids.length === 0) {
                throw new HttpsError("invalid-argument", "doc_ids is required.");
            }
            const FV = admin.firestore.FieldValue;
            const stimRemovals = new Map();
            const deltas = [];
            let deleted = 0;

            for (const part of chunk(ids, 300)) {
                const snaps = await Promise.all(part.map((id) => colRef.doc(id).get()));
                const batch = db.batch();
                for (const s of snaps) {
                    if (!s.exists) continue;
                    const d = s.data() || {};
                    deltas.push(docDelta(d, -1));
                    const sid = d.stimulus_id || d.passage_id;
                    if (sid) {
                        if (!stimRemovals.has(sid)) stimRemovals.set(sid, new Set());
                        stimRemovals.get(sid).add(Number(d.question_number));
                    }
                    batch.delete(s.ref);
                    deleted += 1;
                }
                await batch.commit();
            }

            for (const [sid, nums] of stimRemovals.entries()) {
                const ref = colRef.doc("stimuli").collection("items").doc(String(sid));
                const snap = await ref.get();
                if (snap.exists) {
                    await ref.update({ assigned_questions: FV.arrayRemove(...Array.from(nums)) });
                }
            }

            const meta = await applySubjectMetaDelta(db, examType, subject, deltas);
            return { ok: true, deletedCount: deleted, subjectMeta: meta };
        }

        if (action === "bulk_update_questions") {
            const { examType, subject, colRef } = requireScope();
            const ids = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 1000);
            const patch = data.patch && typeof data.patch === "object" ? data.patch : {};
            if (ids.length === 0) {
                throw new HttpsError("invalid-argument", "doc_ids is required.");
            }
            const FV = admin.firestore.FieldValue;
            const update = {};
            let newYear = null;
            if (patch.year !== undefined) {
                newYear = String(patch.year || "").trim();
                if (!newYear || newYear.toLowerCase() === "unknown") {
                    throw new HttpsError("invalid-argument", "A valid year is required.");
                }
                update.year = newYear;
            }
            if (patch.topic !== undefined) update.topic = String(patch.topic || "").trim() || null;
            if (patch.difficulty !== undefined) {
                const df = String(patch.difficulty || "").trim().toLowerCase();
                update.difficulty = ["easy", "medium", "hard"].includes(df) ? df : null;
            }
            if (Object.keys(update).length === 0) {
                throw new HttpsError("invalid-argument", "patch has no supported fields (year, topic, difficulty).");
            }

            let updated = 0;
            for (const part of chunk(ids, 300)) {
                const snaps = await Promise.all(part.map((id) => colRef.doc(id).get()));
                const batch = db.batch();
                for (const s of snaps) {
                    if (!s.exists) continue;
                    const d = s.data() || {};
                    const patchDoc = { ...update, updated_at: FV.serverTimestamp(), updated_by: callerUid };
                    if (newYear) {
                        patchDoc.content_hash = computeContentHash(examType, subject, {
                            year: newYear,
                            type: docIsTheory(d) ? "Theory" : "MCQ",
                            question_number: d.question_number,
                            question_text: d.question_text || d.question || "",
                        });
                    }
                    batch.set(s.ref, patchDoc, { merge: true });
                    updated += 1;
                }
                await batch.commit();
            }
            const meta = await syncSubjectMetadata(db, examType, subject);
            return { ok: true, updatedCount: updated, subjectMeta: meta };
        }

        if (action === "bank_health") {
            const { colRef } = requireScope();
            const [qSnap, stimSnap] = await Promise.all([
                colRef.get(),
                colRef.doc("stimuli").collection("items").get(),
            ]);
            const stimIds = new Set(stimSnap.docs.map((d) => d.id));
            const referencedStims = new Set();
            const perYear = {};
            const issues = [];
            const issueCounts = {};
            const addIssue = (code, doc, d, message) => {
                issueCounts[code] = (issueCounts[code] || 0) + 1;
                if (issues.length < 300) {
                    issues.push({
                        code,
                        docId: doc.id,
                        year: d.year || "Unknown",
                        questionNumber: d.question_number ?? null,
                        message,
                    });
                }
            };
            const seenNumber = new Map();
            const seenText = new Map();
            const numbersByBucket = new Map();
            let total = 0;
            let aiResolved = 0;
            let pinned = 0;

            for (const doc of qSnap.docs) {
                if (isReservedId(doc.id)) continue;
                const d = doc.data() || {};
                total += 1;
                const year = String(d.year || "Unknown");
                const theory = docIsTheory(d);
                const y = (perYear[year] = perYear[year] || {
                    total: 0, mcq: 0, theory: 0, chained: 0, diagram: 0, aiResolved: 0, pinned: 0,
                });
                y.total += 1;
                if (theory) y.theory += 1; else y.mcq += 1;
                if (d.stimulus_id || d.passage_id) y.chained += 1;
                if (d.media_url || d.image_url || d.imageUrl) y.diagram += 1;
                if (d.ai_resolved_answer) { y.aiResolved += 1; aiResolved += 1; }
                if (d.correct_answer) { y.pinned += 1; pinned += 1; }

                const text = String(d.question_text || d.question || "").trim();
                const opts = Array.isArray(d.options) ? d.options : [];
                if (year === "Unknown") addIssue("unknown_year", doc, d, "Question has no year.");
                if (!text && !(Array.isArray(d.sub_questions) && d.sub_questions.length)) {
                    addIssue("empty_text", doc, d, "Question text is empty.");
                }
                if (!theory && opts.length < 2) addIssue("few_options", doc, d, "MCQ has fewer than 2 options.");
                if (!d.topic) addIssue("missing_topic", doc, d, "No topic set.");
                if (d.has_diagram && !(d.media_url || d.image_url || d.imageUrl)) {
                    addIssue("diagram_missing", doc, d, "Flagged as having a diagram but no image is attached.");
                }
                const sid = d.stimulus_id || d.passage_id;
                if (sid) {
                    referencedStims.add(String(sid));
                    if (!stimIds.has(String(sid))) {
                        addIssue("broken_chain", doc, d, `Linked exhibit ${sid} no longer exists.`);
                    }
                }

                const numKey = `${year}|${theory ? "T" : "M"}|${d.question_number}`;
                if (seenNumber.has(numKey)) {
                    addIssue("duplicate_number", doc, d, `Same year/type/number as ${seenNumber.get(numKey)}.`);
                } else {
                    seenNumber.set(numKey, doc.id);
                }
                const textKey = `${year}|${text.toLowerCase().replace(/\s+/g, " ")}`;
                if (text && seenText.has(textKey) && seenText.get(textKey) !== doc.id) {
                    addIssue("duplicate_text", doc, d, `Identical text to ${seenText.get(textKey)} in the same year.`);
                } else if (text) {
                    seenText.set(textKey, doc.id);
                }

                const n = Number(d.question_number);
                if (Number.isFinite(n) && n > 0) {
                    const bk = `${year}|${theory ? "Theory" : "MCQ"}`;
                    if (!numbersByBucket.has(bk)) numbersByBucket.set(bk, new Set());
                    numbersByBucket.get(bk).add(n);
                }
            }

            for (const sdoc of stimSnap.docs) {
                if (!referencedStims.has(sdoc.id)) {
                    const sd = sdoc.data() || {};
                    issueCounts.orphan_exhibit = (issueCounts.orphan_exhibit || 0) + 1;
                    if (issues.length < 300) {
                        issues.push({
                            code: "orphan_exhibit",
                            docId: sdoc.id,
                            year: sd.year || "Unknown",
                            questionNumber: null,
                            message: `Shared exhibit "${sd.title || sdoc.id}" is not used by any question.`,
                        });
                    }
                }
            }

            const gaps = [];
            for (const [bk, nums] of numbersByBucket.entries()) {
                const max = Math.max(...nums);
                if (max > 400) continue;
                const missing = [];
                for (let i = 1; i <= max && missing.length < 25; i++) if (!nums.has(i)) missing.push(i);
                if (missing.length > 0) {
                    const [year, type] = bk.split("|");
                    gaps.push({ year, type, missing });
                    issueCounts.number_gap = (issueCounts.number_gap || 0) + 1;
                }
            }

            return {
                ok: true,
                totals: {
                    total,
                    aiResolved,
                    pinned,
                    exhibits: stimSnap.size,
                    years: Object.keys(perYear).length,
                },
                perYear,
                gaps,
                issueCounts,
                issues,
            };
        }

        if (action === "undo_import_batch") {
            const batchId = String(data.batch_id || "").trim();
            if (!batchId) throw new HttpsError("invalid-argument", "batch_id is required.");
            const batchRef = db.collection("exam_import_batches").doc(batchId);
            const batchSnap = await batchRef.get();
            if (!batchSnap.exists) throw new HttpsError("not-found", "Import batch not found.");
            const b = batchSnap.data() || {};
            if (b.status === "undone") {
                throw new HttpsError("failed-precondition", "This import was already undone.");
            }
            const examType = String(b.examType || "");
            const subject = String(b.subject || "");
            const colRef = db.collection("past_questions").doc(examType).collection(subject);
            const ids = Array.isArray(b.createdDocIds) ? b.createdDocIds : [];

            let deleted = 0;
            for (const part of chunk(ids, 400)) {
                const batch = db.batch();
                for (const id of part) {
                    if (isReservedId(id)) continue;
                    batch.delete(colRef.doc(String(id)));
                    deleted += 1;
                }
                await batch.commit();
            }

            // Remove exhibits created by this import that no remaining question uses
            let removedExhibits = 0;
            for (const sid of Array.isArray(b.stimulusIds) ? b.stimulusIds : []) {
                const stillUsed = await colRef.where("stimulus_id", "==", sid).limit(1).get();
                if (stillUsed.empty) {
                    await colRef.doc("stimuli").collection("items").doc(String(sid)).delete();
                    removedExhibits += 1;
                }
            }

            await batchRef.update({
                status: "undone",
                undoneBy: callerUid,
                undoneAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            const meta = await syncSubjectMetadata(db, examType, subject, { ensureSubjectListed: false });
            return { ok: true, deletedCount: deleted, removedExhibits, subjectMeta: meta };
        }

        // ==================== CHAIN MANAGEMENT & POWER ACTIONS (v2.0) ====================

        if (action === "link_chain") {
            const { examType, subject, colRef } = requireScope();
            const docIds = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 100);
            if (docIds.length === 0) {
                throw new HttpsError("invalid-argument", "Select at least 1 question to link.");
            }
            const FV = admin.firestore.FieldValue;
            const snaps = await Promise.all(docIds.map((id) => colRef.doc(id).get()));
            const validDocs = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, ref: s.ref, data: s.data() || {} }));
            if (validDocs.length === 0) {
                throw new HttpsError("not-found", "None of the selected questions exist.");
            }
            validDocs.sort((a, b) => (Number(a.data.question_number) || 0) - (Number(b.data.question_number) || 0));

            const stimItems = colRef.doc("stimuli").collection("items");
            let stimId = String(data.stimulus_id || "").trim();
            let stimData = null;

            if (stimId) {
                const stSnap = await stimItems.doc(stimId).get();
                if (!stSnap.exists) {
                    throw new HttpsError("not-found", `Shared exhibit ${stimId} not found.`);
                }
                stimData = stSnap.data() || {};
            } else {
                const sIn = data.stimulus && typeof data.stimulus === "object" ? data.stimulus : {};
                const yr = String(sIn.year || validDocs[0].data.year || "Unknown").trim();
                const stimType = String(sIn.stimulus_type || "passage").trim().toLowerCase();
                const chainMode = String(sIn.chain_mode || (stimType === "cloze" ? "cloze_blanks" : "shared_exhibit")).trim().toLowerCase();
                const qNums = validDocs.map((d) => Number(d.data.question_number) || 0).filter((n) => n > 0);
                const rangeArr = qNums.length > 0 ? [Math.min(...qNums), Math.max(...qNums)] : null;
                const title = String(sIn.title || "").trim() ||
                    (rangeArr ? `${stimType.toUpperCase()} Exhibit (Questions ${rangeArr[0]}–${rangeArr[1]})` : `${stimType.toUpperCase()} Exhibit (${yr})`);
                const passageText = String(sIn.content_markdown || sIn.passage || "").trim() || null;
                const instructionText = String(sIn.instruction || "").trim() || null;
                const mediaUrl = String(sIn.media_url || "").trim() || null;
                const mediaAlt = String(sIn.media_alt || "").trim() || null;

                const newRef = stimItems.doc();
                stimId = newRef.id;
                stimData = {
                    year: yr,
                    stimulus_type: stimType,
                    chain_mode: chainMode,
                    title,
                    instruction: instructionText,
                    content_markdown: passageText,
                    passage: passageText,
                    media_url: mediaUrl,
                    media_alt: mediaAlt,
                    assigned_questions: qNums,
                    group_range: rangeArr,
                    created_at: FV.serverTimestamp(),
                    updated_at: FV.serverTimestamp(),
                    created_by: callerUid,
                };
                await newRef.set(stimData);
            }

            // Merge assigned_questions with existing members of this stimulus
            const existingLinkedSnap = await colRef.where("stimulus_id", "==", stimId).get();
            const allMembersMap = new Map();
            for (const d of existingLinkedSnap.docs) {
                if (!isReservedId(d.id)) allMembersMap.set(d.id, { id: d.id, ref: d.ref, data: d.data() || {} });
            }
            for (const d of validDocs) {
                allMembersMap.set(d.id, d);
            }
            const orderedMembers = Array.from(allMembersMap.values()).sort(
                (a, b) => (Number(a.data.question_number) || 0) - (Number(b.data.question_number) || 0)
            );
            const allQNums = orderedMembers.map((m) => Number(m.data.question_number) || 0).filter((n) => n > 0);
            const rangeArr = allQNums.length > 0 ? [Math.min(...allQNums), Math.max(...allQNums)] : null;

            const stPassage = String(stimData.content_markdown || stimData.passage || stimData.text || "").trim() || null;
            const stInstruction = String(stimData.instruction || "").trim() || null;
            const stMedia = String(stimData.media_url || stimData.image_url || "").trim() || null;
            const stMediaAlt = String(stimData.media_alt || "").trim() || null;
            const stTitle = String(stimData.title || "Shared Exhibit").trim();
            const stType = String(stimData.stimulus_type || "passage").trim();
            const stChainMode = String(stimData.chain_mode || "shared_exhibit").trim();

            const batch = db.batch();
            batch.set(
                stimItems.doc(stimId),
                {
                    assigned_questions: allQNums,
                    group_range: rangeArr,
                    updated_at: FV.serverTimestamp(),
                },
                { merge: true }
            );

            orderedMembers.forEach((m, idx) => {
                const nextContextHash = computeContextHash({
                    question_text: m.data.question_text || m.data.question || "",
                    options: m.data.options || [],
                    instruction: stInstruction || m.data.instruction || "",
                    passage: stPassage || m.data.passage || "",
                    media_url: stMedia || m.data.media_url || "",
                    media_alt: stMediaAlt || m.data.media_alt || "",
                    stimulus_id: stimId,
                    depends_on_questions: m.data.depends_on_questions || [],
                    sub_questions: m.data.sub_questions || [],
                });
                batch.set(
                    m.ref,
                    {
                        stimulus_id: stimId,
                        passage_id: stimId,
                        stimulus_type: stType,
                        stimulus_title: stTitle,
                        chain_mode: stChainMode,
                        group_order: idx + 1,
                        group_range: rangeArr,
                        ...(stPassage ? { passage: stPassage, section_text: stPassage } : {}),
                        ...(stInstruction && !m.data.instruction ? { instruction: stInstruction } : {}),
                        ...(stMedia && !m.data.media_url ? { media_url: stMedia, has_diagram: true } : {}),
                        ...(stMediaAlt && !m.data.media_alt ? { media_alt: stMediaAlt } : {}),
                        context_hash: nextContextHash,
                        ai_resolved_answer: FV.delete(),
                        ai_explanation: FV.delete(),
                        updated_at: FV.serverTimestamp(),
                        updated_by: callerUid,
                    },
                    { merge: true }
                );
            });
            await batch.commit();
            const meta = await syncSubjectMetadata(db, examType, subject);
            return {
                ok: true,
                stimulusId: stimId,
                linkedCount: orderedMembers.length,
                subjectMeta: meta,
            };
        }

        if (action === "unlink_chain") {
            const { examType, subject, colRef } = requireScope();
            const docIds = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 200);
            if (docIds.length === 0) {
                throw new HttpsError("invalid-argument", "doc_ids is required.");
            }
            const FV = admin.firestore.FieldValue;
            const snaps = await Promise.all(docIds.map((id) => colRef.doc(id).get()));
            const affectedStimIds = new Set();
            const batch = db.batch();
            let unlinked = 0;

            for (const s of snaps) {
                if (!s.exists) continue;
                const d = s.data() || {};
                const sid = String(d.stimulus_id || d.passage_id || "").trim();
                if (sid) affectedStimIds.add(sid);
                const nextContextHash = computeContextHash({
                    question_text: d.question_text || d.question || "",
                    options: d.options || [],
                    instruction: d.instruction || "",
                    passage: "",
                    media_url: d.media_url || "",
                    stimulus_id: "",
                    sub_questions: d.sub_questions || [],
                });
                batch.set(
                    s.ref,
                    {
                        stimulus_id: FV.delete(),
                        passage_id: FV.delete(),
                        stimulus_title: FV.delete(),
                        stimulus_type: FV.delete(),
                        chain_mode: FV.delete(),
                        group_order: FV.delete(),
                        group_range: FV.delete(),
                        depends_on_questions: [],
                        context_hash: nextContextHash,
                        ai_resolved_answer: FV.delete(),
                        ai_explanation: FV.delete(),
                        updated_at: FV.serverTimestamp(),
                        updated_by: callerUid,
                    },
                    { merge: true }
                );
                unlinked += 1;
            }
            await batch.commit();

            // Refresh assigned_questions on affected stimuli
            const stimItems = colRef.doc("stimuli").collection("items");
            for (const sid of affectedStimIds) {
                const remSnap = await colRef.where("stimulus_id", "==", sid).get();
                const remNums = remSnap.docs
                    .filter((d) => !isReservedId(d.id))
                    .map((d) => Number(d.data()?.question_number) || 0)
                    .filter((n) => n > 0)
                    .sort((a, b) => a - b);
                await stimItems.doc(sid).set(
                    {
                        assigned_questions: remNums,
                        group_range: remNums.length > 0 ? [remNums[0], remNums[remNums.length - 1]] : null,
                        updated_at: FV.serverTimestamp(),
                    },
                    { merge: true }
                ).catch(() => {});
            }

            const meta = await syncSubjectMetadata(db, examType, subject);
            return { ok: true, unlinkedCount: unlinked, subjectMeta: meta };
        }

        if (action === "reorder_chain") {
            const { colRef } = requireScope();
            const stimId = String(data.stimulus_id || "").trim();
            const orderedIds = (Array.isArray(data.ordered_doc_ids) ? data.ordered_doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x));
            if (!stimId || orderedIds.length === 0) {
                throw new HttpsError("invalid-argument", "stimulus_id and ordered_doc_ids are required.");
            }
            const FV = admin.firestore.FieldValue;
            const snaps = await Promise.all(orderedIds.map((id) => colRef.doc(id).get()));
            const qNums = [];
            const batch = db.batch();
            snaps.forEach((s, idx) => {
                if (!s.exists) return;
                const qn = Number(s.data()?.question_number) || 0;
                if (qn > 0) qNums.push(qn);
                batch.set(
                    s.ref,
                    {
                        group_order: idx + 1,
                        updated_at: FV.serverTimestamp(),
                        updated_by: callerUid,
                    },
                    { merge: true }
                );
            });
            batch.set(
                colRef.doc("stimuli").collection("items").doc(stimId),
                {
                    assigned_questions: qNums,
                    group_range: qNums.length > 0 ? [Math.min(...qNums), Math.max(...qNums)] : null,
                    updated_at: FV.serverTimestamp(),
                },
                { merge: true }
            );
            await batch.commit();
            return { ok: true, reorderedCount: snaps.filter((s) => s.exists).length };
        }

        if (action === "renumber_questions") {
            const { examType, subject, colRef } = requireScope();
            const year = String(data.year || "").trim();
            const qType = String(data.question_type || "MCQ").trim();
            const mode = String(data.mode || "compact").trim().toLowerCase(); // 'compact' | 'shift'
            const delta = parseInt(String(data.delta || 0), 10) || 0;
            const targetDocIds = Array.isArray(data.doc_ids)
                ? new Set(data.doc_ids.map((x) => String(x || "").trim()).filter(Boolean))
                : null;

            if (!year) {
                throw new HttpsError("invalid-argument", "year is required for safe renumbering.");
            }

            const snap = await colRef.where("year", "==", year).get();
            const isTargetTheory = qType.toLowerCase() === "theory";
            const docs = snap.docs
                .filter((d) => !isReservedId(d.id))
                .filter((d) => docIsTheory(d.data() || {}) === isTargetTheory)
                .filter((d) => !targetDocIds || targetDocIds.size === 0 || targetDocIds.has(d.id));

            docs.sort((a, b) => {
                const na = Number(a.data()?.question_number) || 0;
                const nb = Number(b.data()?.question_number) || 0;
                if (na !== nb) return na - nb;
                return a.id.localeCompare(b.id);
            });

            const FV = admin.firestore.FieldValue;
            const affectedStimIds = new Set();
            let updated = 0;
            let batch = db.batch();
            let ops = 0;

            for (let i = 0; i < docs.length; i++) {
                const doc = docs[i];
                const d = doc.data() || {};
                const oldNum = Number(d.question_number) || i + 1;
                const newNum = mode === "shift" ? Math.max(1, oldNum + delta) : i + 1;
                if (newNum === oldNum) continue;
                const sid = String(d.stimulus_id || d.passage_id || "").trim();
                if (sid) affectedStimIds.add(sid);

                const newHash = computeContentHash(examType, subject, {
                    year,
                    type: isTargetTheory ? "Theory" : "MCQ",
                    question_number: newNum,
                    question_text: d.question_text || d.question || "",
                });
                batch.set(
                    doc.ref,
                    {
                        question_number: newNum,
                        content_hash: newHash,
                        updated_at: FV.serverTimestamp(),
                        updated_by: callerUid,
                    },
                    { merge: true }
                );
                updated += 1;
                ops += 1;
                if (ops >= 380) {
                    await batch.commit();
                    batch = db.batch();
                    ops = 0;
                }
            }
            if (ops > 0) await batch.commit();

            // Re-sync assigned_questions & group_range on affected stimuli
            const stimItems = colRef.doc("stimuli").collection("items");
            for (const sid of affectedStimIds) {
                const linkedSnap = await colRef.where("stimulus_id", "==", sid).get();
                const nums = linkedSnap.docs
                    .filter((d) => !isReservedId(d.id))
                    .map((d) => Number(d.data()?.question_number) || 0)
                    .filter((n) => n > 0)
                    .sort((a, b) => a - b);
                const rangeArr = nums.length > 0 ? [nums[0], nums[nums.length - 1]] : null;
                await stimItems.doc(sid).set(
                    {
                        assigned_questions: nums,
                        group_range: rangeArr,
                        updated_at: FV.serverTimestamp(),
                    },
                    { merge: true }
                ).catch(() => {});
            }

            const meta = await syncSubjectMetadata(db, examType, subject);
            return { ok: true, updatedCount: updated, subjectMeta: meta };
        }

        if (action === "move_questions_subject") {
            const { examType, subject, colRef } = requireScope();
            const targetExam = String(data.target_exam_type || examType).trim();
            const targetSubject = String(data.target_subject || "").trim();
            const docIds = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 300);
            if (!targetExam || !targetSubject || docIds.length === 0) {
                throw new HttpsError("invalid-argument", "target_exam_type, target_subject, and doc_ids are required.");
            }
            if (targetExam === examType && targetSubject === subject) {
                throw new HttpsError("invalid-argument", "Target board/subject must differ from source.");
            }

            const targetCol = db.collection("past_questions").doc(targetExam).collection(targetSubject);
            const snaps = await Promise.all(docIds.map((id) => colRef.doc(id).get()));
            const referencedStims = new Set();
            const FV = admin.firestore.FieldValue;

            let moved = 0;
            let batch = db.batch();
            let ops = 0;

            for (const s of snaps) {
                if (!s.exists) continue;
                const d = s.data() || {};
                const sid = String(d.stimulus_id || d.passage_id || "").trim();
                if (sid) referencedStims.add(sid);
                const newHash = computeContentHash(targetExam, targetSubject, {
                    year: d.year || "Unknown",
                    type: docIsTheory(d) ? "Theory" : "MCQ",
                    question_number: d.question_number || 0,
                    question_text: d.question_text || d.question || "",
                });
                batch.set(targetCol.doc(s.id), {
                    ...d,
                    exam_type: targetExam,
                    subject: targetSubject,
                    content_hash: newHash,
                    updated_at: FV.serverTimestamp(),
                    updated_by: callerUid,
                });
                batch.delete(s.ref);
                moved += 1;
                ops += 2;
                if (ops >= 380) {
                    await batch.commit();
                    batch = db.batch();
                    ops = 0;
                }
            }
            if (ops > 0) await batch.commit();

            // Copy referenced stimuli to destination subject
            for (const sid of referencedStims) {
                const stSnap = await colRef.doc("stimuli").collection("items").doc(sid).get();
                if (stSnap.exists) {
                    await targetCol.doc("stimuli").collection("items").doc(sid).set(
                        { ...stSnap.data(), updated_at: FV.serverTimestamp() },
                        { merge: true }
                    );
                }
            }

            const [srcMeta, dstMeta] = await Promise.all([
                syncSubjectMetadata(db, examType, subject),
                syncSubjectMetadata(db, targetExam, targetSubject, { ensureSubjectListed: true }),
            ]);
            return { ok: true, movedCount: moved, sourceMeta: srcMeta, targetMeta: dstMeta };
        }

        if (action === "batch_ai_verify") {
            const { examType, subject, colRef } = requireScope();
            const docIds = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 25);
            const forceRefresh = Boolean(data.force_refresh);
            if (docIds.length === 0) {
                throw new HttpsError("invalid-argument", "Select 1 to 25 MCQ questions for AI verification.");
            }

            const examCfg = await loadDomainAiConfig("exam_prep");
            const providerCfg = {
                providerId: examCfg.providerId,
                apiKey: examCfg.apiKey,
                apiBase: examCfg.apiBase,
                model: examCfg.model || "gemini-2.5-flash",
                temperature: 0.2,
                maxTokens: examCfg.maxTokens ?? 2800,
                extraHeaders: examCfg.extraHeaders,
            };

            const snaps = await Promise.all(docIds.map((id) => colRef.doc(id).get()));
            const stimCache = new Map();
            const loadStim = async (sid) => {
                if (!sid) return null;
                if (stimCache.has(sid)) return stimCache.get(sid);
                const stSnap = await colRef.doc("stimuli").collection("items").doc(sid).get().catch(() => null);
                const val = stSnap && stSnap.exists ? stSnap.data() || {} : null;
                stimCache.set(sid, val);
                return val;
            };

            const items = [];
            for (const s of snaps) {
                if (!s.exists) continue;
                const d = s.data() || {};
                if (docIsTheory(d)) continue;
                const opts = Array.isArray(d.options) ? d.options : [];
                if (opts.length < 2) continue;

                const sid = String(d.stimulus_id || d.passage_id || "").trim() || null;
                const st = await loadStim(sid);
                items.push({
                    id: s.id,
                    firestoreDocId: s.id,
                    examType,
                    subject,
                    questionNumber: Number(d.question_number) || 0,
                    question: d.question_text || d.question || "",
                    options: opts,
                    instruction: d.instruction || st?.instruction || "",
                    passage: d.passage || st?.content_markdown || st?.passage || "",
                    mediaUrl: d.media_url || d.image_url || st?.media_url || "",
                    mediaAlt: d.media_alt || st?.media_alt || "",
                    stimulusId: sid,
                    stimulusType: d.stimulus_type || st?.stimulus_type || null,
                    stimulusTitle: d.stimulus_title || st?.title || null,
                    chainMode: d.chain_mode || st?.chain_mode || null,
                    groupOrder: d.group_order || d.question_number || 0,
                    dependsOnQuestions: Array.isArray(d.depends_on_questions) ? d.depends_on_questions : [],
                    correctAnswer: forceRefresh ? "" : d.correct_answer || "",
                    ai_resolved_answer: forceRefresh ? "" : d.ai_resolved_answer || "",
                    ai_context_hash: forceRefresh ? "" : d.ai_context_hash || "",
                });
            }

            if (items.length === 0) {
                throw new HttpsError("invalid-argument", "No eligible MCQ questions found in selection.");
            }

            const batchRes = await evaluateExamBatchWithContext({
                db,
                providerCfg,
                examType,
                defaultSubject: subject,
                items,
                persistCache: true,
            });

            return {
                ok: true,
                verifiedCount: batchRes.results.length,
                resolvedByAiCount: batchRes.resolvedByAiCount,
                results: batchRes.results.map((r) => ({
                    docId: r.id,
                    questionNumber: r.questionNumber,
                    correctAnswer: r.correctAnswer,
                    explanation: r.explanation,
                    topic: r.topic,
                })),
            };
        }

        if (action === "clear_ai_cache") {
            const { colRef } = requireScope();
            const docIds = (Array.isArray(data.doc_ids) ? data.doc_ids : [])
                .map((x) => String(x || "").trim())
                .filter((x) => x && !isReservedId(x))
                .slice(0, 500);
            if (docIds.length === 0) {
                throw new HttpsError("invalid-argument", "doc_ids is required.");
            }
            const FV = admin.firestore.FieldValue;
            const clearPinned = Boolean(data.clear_pinned);
            let cleared = 0;
            for (const part of chunk(docIds, 350)) {
                const batch = db.batch();
                for (const id of part) {
                    batch.set(
                        colRef.doc(id),
                        {
                            ai_resolved_answer: FV.delete(),
                            ai_explanation: FV.delete(),
                            ai_context_hash: FV.delete(),
                            ...(clearPinned ? { correct_answer: FV.delete() } : {}),
                            updated_at: FV.serverTimestamp(),
                            updated_by: callerUid,
                        },
                        { merge: true }
                    );
                    cleared += 1;
                }
                await batch.commit();
            }
            return { ok: true, clearedCount: cleared };
        }

        if (action === "export_pack_v2") {
            const { examType, subject, colRef } = requireScope();
            const year = data.year ? String(data.year).trim() : null;
            const docIds = Array.isArray(data.doc_ids)
                ? data.doc_ids.map((x) => String(x || "").trim()).filter((x) => x && !isReservedId(x))
                : [];

            let questions = [];
            if (docIds.length > 0) {
                const snaps = await Promise.all(docIds.slice(0, 500).map((id) => colRef.doc(id).get()));
                questions = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
            } else {
                let q = colRef;
                if (year) q = q.where("year", "==", year);
                const snap = await q.limit(1000).get();
                questions = snap.docs
                    .filter((d) => !isReservedId(d.id))
                    .map((d) => ({ id: d.id, ...d.data() }));
            }

            const neededStimIds = new Set(
                questions.map((q) => String(q.stimulus_id || q.passage_id || "").trim()).filter(Boolean)
            );
            const stimuli = [];
            if (neededStimIds.size > 0) {
                const stSnap = await colRef.doc("stimuli").collection("items").get();
                for (const d of stSnap.docs) {
                    if (neededStimIds.has(d.id)) {
                        stimuli.push({ id: d.id, ...d.data() });
                    }
                }
            }

            const pack = serializeExamPackV2({
                examType,
                subject,
                year,
                questions,
                stimuli,
            });
            return { ok: true, pack };
        }

        throw new HttpsError("invalid-argument", `Unsupported admin action: ${action}`);
    }
);
