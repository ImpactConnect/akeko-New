const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const {
    isReservedPastQuestionDocId,
} = require("./utils/examConfigMetadata");
const {
    detectBackwardContextReference,
    detectClozePassage,
    detectMarkdownTable,
} = require("./utils/questionIngestNormalizer");

const db = admin.firestore();

/**
 * Shuffles an array in place (Fisher-Yates) for balanced "All Years" sampling
 * while preserving intact stimulus/chain blocks after grouping.
 */
function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

exports.fetchExamQuestions = onCall({ timeoutSeconds: 60 }, async (request) => {
    const { exam_type, subject, year, limit = 20, startAfter } = request.data || {};

    if (!exam_type || !subject) {
        throw new HttpsError("invalid-argument", "Missing required fields: exam_type, subject");
    }

    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 20));
    const isAllYears = !year || year === "all" || year === null;

    try {
        const colRef = db.collection("past_questions").doc(exam_type).collection(subject);
        let query = colRef;

        if (!isAllYears) {
            query = query.where("year", "==", String(year).trim());
        }

        const rawRequestedType = String(request.data.question_type || request.data.type || "").trim();
        const requestedType =
            rawRequestedType.toLowerCase() === "mcq"
                ? "MCQ"
                : rawRequestedType.toLowerCase() === "theory"
                    ? "Theory"
                    : rawRequestedType;
        const baseQuery = query;
        if (requestedType && requestedType !== "all") {
            query = query.where("type", "==", requestedType);
        }

        if (startAfter) {
            try {
                const cursorDoc = await colRef.doc(String(startAfter)).get();
                if (cursorDoc.exists) {
                    query = query.startAfter(cursorDoc);
                }
            } catch (cursorErr) {
                console.warn("[FetchQuestions] Cursor retrieval failed:", cursorErr.message);
            }
        }

        let questions = [];

        if (isAllYears && !startAfter) {
            // Balanced cross-year sampling: fetch a broader pool without sorting exclusively by Q#1
            // so students practicing "All Years" don't receive twenty Question #1s!
            const poolCap = Math.min(250, Math.max(safeLimit * 3, 90));
            const snap = await query.limit(poolCap).get();
            const rawDocs = snap.docs
                .filter((d) => !isReservedPastQuestionDocId(d.id))
                .map((d) => ({ id: d.id, ...d.data() }))
                .filter(
                    (q) =>
                        Boolean(q.question_text || q.question) ||
                        (Array.isArray(q.sub_questions) && q.sub_questions.length > 0)
                );

            // Group by (year, stimulus_id/passage_id or standalone) before shuffling so chains stay together
            const blocksByKey = new Map();
            const sortedByYearAndNum = [...rawDocs].sort((a, b) => {
                const ya = String(a.year || "");
                const yb = String(b.year || "");
                if (ya !== yb) return yb.localeCompare(ya);
                return (parseInt(a.question_number, 10) || 0) - (parseInt(b.question_number, 10) || 0);
            });

            for (const q of sortedByYearAndNum) {
                const sid = q.stimulus_id || q.passage_id || null;
                const bKey = sid ? `stim::${q.year}::${sid}` : `single::${q.id}`;
                if (!blocksByKey.has(bKey)) blocksByKey.set(bKey, []);
                blocksByKey.get(bKey).push(q);
            }

            const blocks = shuffleInPlace(Array.from(blocksByKey.values()));
            for (const blk of blocks) {
                if (questions.length >= safeLimit) break;
                if (questions.length > 0 && blk.length > 1 && questions.length + blk.length > safeLimit + 3) {
                    continue;
                }
                questions.push(...blk);
            }
        } else {
            // Specific year (or paginated cursor): preserve strict sequential paper order (Q1, Q2, Q3...)
            try {
                const indexedQuery = query.orderBy("question_number", "asc").limit(safeLimit);
                const snapshot = await indexedQuery.get();
                questions = snapshot.docs
                    .filter((d) => !isReservedPastQuestionDocId(d.id))
                    .map((doc) => ({
                        id: doc.id,
                        ...doc.data(),
                    }));
            } catch (idxError) {
                console.warn("[FetchQuestions] Indexed query fallback:", idxError.message);
                const fetchCap = Math.max(safeLimit * 3, 120);
                const snapshot = await query.limit(fetchCap).get();
                questions = snapshot.docs
                    .filter((d) => !isReservedPastQuestionDocId(d.id))
                    .map((doc) => ({
                        id: doc.id,
                        ...doc.data(),
                    }));

                questions.sort((a, b) => {
                    const numA = parseInt(a.question_number, 10) || 0;
                    const numB = parseInt(b.question_number, 10) || 0;
                    return numA - numB;
                });

                questions = questions.slice(0, safeLimit);
            }
        }

        // Graceful fallback if `type` field was omitted or stored in different casing on legacy docs
        if (questions.length === 0 && requestedType && requestedType !== "all") {
            const fallbackCap = Math.max(safeLimit * 3, 100);
            const fallbackSnap = await baseQuery.limit(fallbackCap).get();
            questions = fallbackSnap.docs
                .filter((d) => !isReservedPastQuestionDocId(d.id))
                .map((d) => ({ id: d.id, ...d.data() }))
                .filter((q) => {
                    const opts = Array.isArray(q.options) ? q.options : [];
                    const isMcq = opts.length >= 2 || String(q.type || "").toLowerCase() === "mcq";
                    return requestedType === "MCQ" ? isMcq : !isMcq;
                });
            questions.sort(
                (a, b) => (parseInt(a.question_number, 10) || 0) - (parseInt(b.question_number, 10) || 0)
            );
            questions = questions.slice(0, safeLimit);
        }

        // ==================== GROUP-AWARE STIMULUS & CHAIN HYDRATION ====================
        const stimulusMetaCache = new Map();

        const loadStimulusDoc = async (sid) => {
            if (!sid) return null;
            if (stimulusMetaCache.has(sid)) return stimulusMetaCache.get(sid);
            try {
                const [stimSnap, legacySnap] = await Promise.all([
                    colRef.doc("stimuli").collection("items").doc(sid).get().catch(() => null),
                    colRef.doc("passages").collection("all_passages").doc(sid).get().catch(() => null),
                ]);
                let meta = null;
                if (stimSnap && stimSnap.exists) {
                    const d = stimSnap.data() || {};
                    const pText = d.content_markdown || d.passage || d.text || null;
                    meta = {
                        stimulus_id: sid,
                        stimulus_type:
                            d.stimulus_type ||
                            (pText && detectClozePassage(pText)
                                ? "cloze"
                                : d.media_url
                                  ? "diagram"
                                  : detectMarkdownTable(d.instruction)
                                    ? "table"
                                    : "passage"),
                        title: d.title || null,
                        instruction: d.instruction || null,
                        passage: pText,
                        media_url: d.media_url || d.image_url || null,
                    };
                } else if (legacySnap && legacySnap.exists) {
                    const d = legacySnap.data() || {};
                    const pText = d.text || d.passage || d.content || null;
                    meta = {
                        stimulus_id: sid,
                        stimulus_type:
                            pText && detectClozePassage(pText)
                                ? "cloze"
                                : d.media_url
                                  ? "diagram"
                                  : "passage",
                        title: d.title || null,
                        instruction: d.instruction || null,
                        passage: pText,
                        media_url: d.media_url || d.image_url || null,
                    };
                }
                stimulusMetaCache.set(sid, meta);
                return meta;
            } catch (_) {
                stimulusMetaCache.set(sid, null);
                return null;
            }
        };

        const finalQuestions = [];
        const includedIds = new Set();
        const handledStimuli = new Set();

        for (const q of questions) {
            if (includedIds.has(q.id)) continue;
            const sid = q.stimulus_id || q.passage_id || null;

            if (sid && !handledStimuli.has(sid)) {
                handledStimuli.add(sid);
                let siblings = questions.filter((item) => (item.stimulus_id || item.passage_id) === sid);

                // Pull any missing siblings from Firestore so the passage/diagram/table chain is 100% intact
                try {
                    const fieldName = q.stimulus_id ? "stimulus_id" : "passage_id";
                    const sibSnap = await colRef.where(fieldName, "==", sid).limit(15).get();
                    if (!sibSnap.empty) {
                        const mapById = new Map();
                        siblings.forEach((s) => mapById.set(s.id, s));
                        sibSnap.docs.forEach((d) => {
                            if (!isReservedPastQuestionDocId(d.id)) {
                                mapById.set(d.id, { id: d.id, ...d.data() });
                            }
                        });
                        siblings = Array.from(mapById.values());
                    }
                } catch (_) {}

                siblings.sort((a, b) => {
                    const ga = parseInt(a.group_order ?? a.question_number ?? 0, 10) || 0;
                    const gb = parseInt(b.group_order ?? b.question_number ?? 0, 10) || 0;
                    return ga - gb;
                });

                const stimMeta = await loadStimulusDoc(sid);

                if (finalQuestions.length > 0 && finalQuestions.length + siblings.length > safeLimit + 4) {
                    continue;
                }

                const anchorMedia =
                    stimMeta?.media_url ||
                    siblings.find((s) => s.media_url || s.image_url || s.imageUrl)?.media_url ||
                    siblings.find((s) => s.image_url || s.imageUrl)?.image_url ||
                    null;
                const anchorPassage =
                    stimMeta?.passage ||
                    siblings.find((s) => s.passage || s.passage_text)?.passage ||
                    siblings.find((s) => s.passage_text)?.passage_text ||
                    null;
                const anchorInstruction =
                    stimMeta?.instruction ||
                    siblings.find((s) => s.instruction)?.instruction ||
                    null;

                siblings.forEach((s, idx) => {
                    if (includedIds.has(s.id)) return;
                    includedIds.add(s.id);
                    const precedingChain = siblings.slice(0, idx).map((prev) => ({
                        question_number: prev.question_number,
                        question_text: prev.question_text || prev.question || "",
                        instruction: prev.instruction || null,
                        options: Array.isArray(prev.options) ? prev.options : [],
                    }));

                    finalQuestions.push({
                        ...s,
                        stimulus_id: sid,
                        stimulus_type:
                            s.stimulus_type ||
                            stimMeta?.stimulus_type ||
                            (anchorPassage && detectClozePassage(anchorPassage)
                                ? "cloze"
                                : anchorMedia
                                  ? "diagram"
                                  : detectMarkdownTable(anchorInstruction)
                                    ? "table"
                                    : "passage"),
                        stimulus_title:
                            s.stimulus_title ||
                            stimMeta?.title ||
                            `Linked Exhibit (Questions ${siblings[0].question_number || 1}–${siblings[siblings.length - 1].question_number || siblings.length})`,
                        instruction: s.instruction || anchorInstruction || null,
                        passage: s.passage || s.passage_text || anchorPassage || null,
                        media_url: s.media_url || s.image_url || s.imageUrl || anchorMedia || null,
                        group_index: idx + 1,
                        group_size: siblings.length,
                        preceding_chain: precedingChain,
                    });
                });
            } else if (!sid) {
                if (finalQuestions.length >= safeLimit) break;
                includedIds.add(q.id);
                finalQuestions.push({
                    ...q,
                    media_url: q.media_url || q.image_url || q.imageUrl || null,
                    passage: q.passage || q.passage_text || null,
                });
            }
        }

        // Read-time fallback chaining for legacy unlinked docs:
        // 1) Consecutive questions sharing identical passage or media_url
        // 2) Question N referencing "the diagram/table/equation above" right after Question N-1
        const inlineGroups = new Map();
        finalQuestions.forEach((q, idx) => {
            if (q.stimulus_id) return;
            const key = q.passage
                ? `p:${q.year}:${String(q.passage).slice(0, 120)}`
                : q.media_url
                  ? `m:${q.year}:${String(q.media_url)}`
                  : null;
            if (key) {
                if (!inlineGroups.has(key)) inlineGroups.set(key, []);
                inlineGroups.get(key).push(idx);
                return;
            }
            // Check implicit backward reference to previous item in same year
            if (idx > 0) {
                const prev = finalQuestions[idx - 1];
                const sameYear = String(prev.year || "") === String(q.year || "");
                const backRef = detectBackwardContextReference(
                    q.question_text || q.question,
                    q.instruction
                );
                if (
                    sameYear &&
                    backRef &&
                    (prev.media_url || prev.passage || prev.instruction || prev.stimulus_id)
                ) {
                    const inheritedSid =
                        prev.stimulus_id || `chain_${prev.year || "yr"}_q${prev.question_number || idx}`;
                    prev.stimulus_id = inheritedSid;
                    q.stimulus_id = inheritedSid;
                    if (!q.media_url && prev.media_url) q.media_url = prev.media_url;
                    if (!q.passage && prev.passage) q.passage = prev.passage;
                    if (!q.instruction && prev.instruction) q.instruction = prev.instruction;
                    q.preceding_chain = [
                        ...(Array.isArray(prev.preceding_chain) ? prev.preceding_chain : []),
                        {
                            question_number: prev.question_number,
                            question_text: prev.question_text || prev.question || "",
                            instruction: prev.instruction || null,
                            options: Array.isArray(prev.options) ? prev.options : [],
                        },
                    ];
                }
            }
        });

        inlineGroups.forEach((indices, key) => {
            if (indices.length < 2) return;
            const synthId = `grp_${Math.abs(
                key.split("").reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0)
            )}`;
            indices.forEach((qIdx, pos) => {
                const preceding = indices.slice(0, pos).map((pIdx) => ({
                    question_number: finalQuestions[pIdx].question_number,
                    question_text: finalQuestions[pIdx].question_text || finalQuestions[pIdx].question || "",
                    instruction: finalQuestions[pIdx].instruction || null,
                    options: Array.isArray(finalQuestions[pIdx].options) ? finalQuestions[pIdx].options : [],
                }));
                finalQuestions[qIdx] = {
                    ...finalQuestions[qIdx],
                    stimulus_id: synthId,
                    stimulus_type: key.startsWith("m:") ? "diagram" : "passage",
                    group_index: pos + 1,
                    group_size: indices.length,
                    preceding_chain: preceding,
                };
            });
        });

        // Expose cached AI-resolved answer transparently if no manual correct_answer exists
        const hydratedQuestions = (finalQuestions.length > 0 ? finalQuestions : questions).map((q) => ({
            ...q,
            correct_answer: q.correct_answer || q.ai_resolved_answer || null,
            explanation: q.explanation || q.ai_explanation || null,
            topic:
                q.topic && String(q.topic).toLowerCase() !== "general"
                    ? q.topic
                    : q.ai_topic || q.topic || null,
        }));

        return {
            questions: hydratedQuestions,
            count: hydratedQuestions.length,
            lastDocId:
                hydratedQuestions.length > 0
                    ? hydratedQuestions[hydratedQuestions.length - 1].id
                    : null,
        };
    } catch (error) {
        console.error("[FetchQuestions] ERROR:", error.message);
        throw new HttpsError("internal", `Fetch failed: ${error.message}`);
    }
});
