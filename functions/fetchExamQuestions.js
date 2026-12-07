const { onCall } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

const db = admin.firestore();

exports.fetchExamQuestions = onCall({ timeoutSeconds: 60 }, async (request) => {
    console.log("[FetchQuestions] Function invoked");
    console.log("[FetchQuestions] Request data:", JSON.stringify(request.data));

    const { exam_type, subject, year, limit = 20, startAfter } = request.data;

    if (!exam_type || !subject) {
        console.error("[FetchQuestions] Missing required fields");
        throw new Error("Missing required fields: exam_type, subject");
    }

    const isAllYears = !year || year === "all" || year === null;
    console.log("[FetchQuestions] Params - exam_type:", exam_type, "subject:", subject, "year:", year, "limit:", limit, "isAllYears:", isAllYears);

    try {
        // Path: past_questions/{exam_type}/{subject}/{questionId}
        const collectionPath = `past_questions/${exam_type}/${subject}`;
        console.log("[FetchQuestions] Collection path:", collectionPath);

        let query = db.collection("past_questions")
            .doc(exam_type)
            .collection(subject);

        // Filter by year if specific year selected
        if (!isAllYears) {
            console.log("[FetchQuestions] Filtering by year:", year);
            query = query.where("year", "==", year);
        }

        // Filter by question type if specified (accepts both question_type and type, case-insensitive)
        const rawRequestedType = String(request.data.question_type || request.data.type || "").trim();
        const requestedType =
            rawRequestedType.toLowerCase() === "mcq"
                ? "MCQ"
                : rawRequestedType.toLowerCase() === "theory"
                    ? "Theory"
                    : rawRequestedType;
        const baseQuery = query;
        if (requestedType && requestedType !== "all") {
            console.log("[FetchQuestions] Filtering by type:", requestedType);
            query = query.where("type", "==", requestedType);
        }

        // Support cursor-based pagination if startAfter is supplied
        if (startAfter) {
            try {
                const cursorDoc = await db.collection("past_questions")
                    .doc(exam_type)
                    .collection(subject)
                    .doc(startAfter)
                    .get();
                if (cursorDoc.exists) {
                    query = query.startAfter(cursorDoc);
                }
            } catch (cursorErr) {
                console.warn("[FetchQuestions] Cursor retrieval failed:", cursorErr.message);
            }
        }

        let questions;
        let snapshot;

        // Try server-side indexed ordering + limit first
        try {
            const indexedQuery = query.orderBy("question_number", "asc").limit(limit);
            snapshot = await indexedQuery.get();
            console.log("[FetchQuestions] Indexed query succeeded, returned", snapshot.docs.length, "docs");

            questions = snapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            }));
        } catch (idxError) {
            console.warn("[FetchQuestions] Indexed query failed, falling back to capped fetch:", idxError.message);
            // Cap fetch to avoid loading entire collection into memory
            const fetchCap = Math.max(limit * 2, 60);
            snapshot = await query.limit(fetchCap).get();
            console.log("[FetchQuestions] Capped query returned", snapshot.docs.length, "docs");

            questions = snapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            }));

            // Sort by question_number in-memory
            questions.sort((a, b) => {
                const numA = parseInt(a.question_number, 10) || 0;
                const numB = parseInt(b.question_number, 10) || 0;
                return numA - numB;
            });

            // Limit to requested count
            questions = questions.slice(0, limit);
        }

        // Graceful fallback if `type` field was omitted or stored in different casing on legacy docs
        if (questions.length === 0 && requestedType && requestedType !== "all") {
            const fallbackCap = Math.max(limit * 3, 80);
            const fallbackSnap = await baseQuery.limit(fallbackCap).get();
            questions = fallbackSnap.docs
                .filter((d) => d.id !== "passages" && !d.id.startsWith("_"))
                .map((d) => ({ id: d.id, ...d.data() }))
                .filter((q) => {
                    const opts = Array.isArray(q.options) ? q.options : [];
                    const isMcq = opts.length >= 2 || String(q.type || "").toLowerCase() === "mcq";
                    return requestedType === "MCQ" ? isMcq : !isMcq;
                });
            questions.sort((a, b) => (parseInt(a.question_number, 10) || 0) - (parseInt(b.question_number, 10) || 0));
            questions = questions.slice(0, limit);
        }

        // ==================== GROUP-AWARE STIMULUS HYDRATION (Passages & Diagrams) ====================
        // Ensures chained reading passages & diagram question blocks are NEVER split mid-group
        // and hydrates shared stimulus text/images in one server round-trip.
        const colRef = db.collection("past_questions").doc(exam_type).collection(subject);
        const stimulusMetaCache = new Map();

        const loadStimulusDoc = async (sid) => {
            if (!sid) return null;
            if (stimulusMetaCache.has(sid)) return stimulusMetaCache.get(sid);
            try {
                // Check unified `stimuli/items/{sid}` first, then legacy `passages/all_passages/{sid}`
                const [stimSnap, legacySnap] = await Promise.all([
                    colRef.doc("stimuli").collection("items").doc(sid).get().catch(() => null),
                    colRef.doc("passages").collection("all_passages").doc(sid).get().catch(() => null),
                ]);
                let meta = null;
                if (stimSnap && stimSnap.exists) {
                    const d = stimSnap.data() || {};
                    meta = {
                        stimulus_id: sid,
                        stimulus_type: d.stimulus_type || (d.media_url ? "diagram" : "passage"),
                        title: d.title || null,
                        instruction: d.instruction || null,
                        passage: d.content_markdown || d.passage || d.text || null,
                        media_url: d.media_url || d.image_url || null,
                    };
                } else if (legacySnap && legacySnap.exists) {
                    const d = legacySnap.data() || {};
                    meta = {
                        stimulus_id: sid,
                        stimulus_type: d.media_url ? "diagram" : "passage",
                        title: d.title || null,
                        instruction: d.instruction || null,
                        passage: d.text || d.passage || d.content || null,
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

        // Group sibling questions sharing a `stimulus_id` or `passage_id` so intact blocks stay together
        const finalQuestions = [];
        const includedIds = new Set();
        const handledStimuli = new Set();

        for (const q of questions) {
            if (includedIds.has(q.id)) continue;
            const sid = q.stimulus_id || q.passage_id || null;

            if (sid && !handledStimuli.has(sid)) {
                handledStimuli.add(sid);
                let siblings = questions.filter(
                    (item) => (item.stimulus_id || item.passage_id) === sid
                );

                // Pull any missing siblings from Firestore so the passage/diagram block is complete!
                try {
                    const fieldName = q.stimulus_id ? "stimulus_id" : "passage_id";
                    const sibSnap = await colRef.where(fieldName, "==", sid).limit(12).get();
                    if (!sibSnap.empty) {
                        const mapById = new Map();
                        siblings.forEach((s) => mapById.set(s.id, s));
                        sibSnap.docs.forEach((d) => {
                            if (d.id !== "passages" && d.id !== "stimuli" && !d.id.startsWith("_")) {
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

                // Avoid cutting a passage group in half at the limit boundary (allow slight overflow up to +3 if already started)
                if (finalQuestions.length > 0 && finalQuestions.length + siblings.length > limit + 3) {
                    continue;
                }

                siblings.forEach((s, idx) => {
                    if (includedIds.has(s.id)) return;
                    includedIds.add(s.id);
                    finalQuestions.push({
                        ...s,
                        stimulus_id: sid,
                        stimulus_type: s.stimulus_type || stimMeta?.stimulus_type || (s.media_url || stimMeta?.media_url ? "diagram" : "passage"),
                        stimulus_title: s.stimulus_title || stimMeta?.title || null,
                        instruction: s.instruction || stimMeta?.instruction || null,
                        passage: s.passage || s.passage_text || stimMeta?.passage || null,
                        media_url: s.media_url || s.image_url || s.imageUrl || stimMeta?.media_url || null,
                        group_index: idx + 1,
                        group_size: siblings.length,
                    });
                });
            } else if (!sid) {
                if (finalQuestions.length >= limit) break;
                includedIds.add(q.id);
                finalQuestions.push(q);
            }
        }

        // Annotate ad-hoc consecutive questions sharing an identical passage/image without explicit stimulus_id
        const inlineGroups = new Map();
        finalQuestions.forEach((q, idx) => {
            if (q.stimulus_id) return;
            const key = q.passage
                ? `p:${String(q.passage).slice(0, 120)}`
                : q.media_url || q.image_url || q.imageUrl
                    ? `m:${String(q.media_url || q.image_url || q.imageUrl)}`
                    : null;
            if (!key) return;
            if (!inlineGroups.has(key)) inlineGroups.set(key, []);
            inlineGroups.get(key).push(idx);
        });
        inlineGroups.forEach((indices, key) => {
            if (indices.length < 2) return;
            const synthId = `grp_${Math.abs(key.split("").reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0))}`;
            indices.forEach((qIdx, pos) => {
                finalQuestions[qIdx] = {
                    ...finalQuestions[qIdx],
                    stimulus_id: synthId,
                    stimulus_type: key.startsWith("m:") ? "diagram" : "passage",
                    group_index: pos + 1,
                    group_size: indices.length,
                };
            });
        });

        questions = finalQuestions.length > 0 ? finalQuestions : questions;
        
        // DEBUG: Log all questions with their question_number (development mode only)
        if (process.env.NODE_ENV !== "production") {
            console.log("[FetchQuestions] ===== SORTED QUESTIONS DEBUG =====");
            for (let i = 0; i < questions.length; i++) {
                const q = questions[i];
                const qNum = q.question_number;
                const qText = (q.question_text || q.question || 'N/A').substring(0, 60);
                console.log(`[FetchQuestions] [${i}] question_number: ${qNum} | type: ${typeof qNum} | text: ${qText}...`);
            }
            console.log("[FetchQuestions] ===== END SORTED QUESTIONS DEBUG =====");
        }

        // Log year distribution for debugging (if all years mode)
        if (isAllYears) {
            const yearDistribution = {};
            questions.forEach(q => {
                yearDistribution[q.year] = (yearDistribution[q.year] || 0) + 1;
            });
            console.log("[FetchQuestions] Year distribution in result:", JSON.stringify(yearDistribution));
        }

        console.log("[FetchQuestions] SUCCESS! Returning", questions.length, "questions");

        return {
            questions,
            count: questions.length,
            lastDocId: questions.length > 0 ? questions[questions.length - 1].id : null,
        };

    } catch (error) {
        console.error("[FetchQuestions] ERROR:", error.message);
        console.error("[FetchQuestions] Stack:", error.stack);
        throw new Error(`Fetch failed: ${error.message}`);
    }
});

