/**
 * DEPRECATED — Retired during Firestore Native Vector Search Migration.
 *
 * Vertex AI Vector Search (`@google-cloud/aiplatform`) has been replaced by
 * Firestore Native Vector Search (`FieldValue.vector` + `findNearest`) via:
 *   - `functions/utils/vectorStore.js`
 *   - `functions/syncQuestionVectors.js` (real-time trigger on `past_questions`)
 *   - `functions/embedDocument.js` (direct native vector writes for `docs_to_embed`)
 *   - `functions/backfillQuestionVectors.js` (historical backfill & queue drain)
 *
 * After deploying, remove any lingering Cloud Scheduler trigger via:
 *   firebase functions:delete indexVectors --force
 */

module.exports = {};
