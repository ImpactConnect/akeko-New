const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { getOrSyncSubjectMetadata } = require("./utils/examConfigMetadata");

const db = admin.firestore();

/**
 * Fetches distinct years (and lightweight question counts) available for an exam type and subject.
 * Uses O(1) `exam_config/{examType}.subjectMeta[subject]` lookup with one-time lazy backfill.
 */
exports.getAvailableYears = onCall({ timeoutSeconds: 30 }, async (request) => {
    const { exam_type, subject, force_refresh } = request.data || {};

    if (!exam_type || !subject) {
        throw new HttpsError("invalid-argument", "Missing required fields: exam_type, subject");
    }

    try {
        const { syncSubjectMetadata } = require("./utils/examConfigMetadata");
        const meta = force_refresh
            ? await syncSubjectMetadata(db, exam_type, subject, { ensureSubjectListed: false })
            : await getOrSyncSubjectMetadata(db, exam_type, subject);

        return {
            years: Array.isArray(meta.years) ? meta.years : [],
            theoryYears: Array.isArray(meta.theoryYears) ? meta.theoryYears : [],
            mcqCount: meta.mcqCount || 0,
            theoryCount: meta.theoryCount || 0,
            totalCount: meta.totalCount || 0,
        };
    } catch (error) {
        console.error("[GetAvailableYears] ERROR:", error.message);
        throw new HttpsError("internal", `Failed to fetch years: ${error.message}`);
    }
});
