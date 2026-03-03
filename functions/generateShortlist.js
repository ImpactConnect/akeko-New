const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");


exports.generateShortlist = onCall(
  {
    region: "us-central1",
    secrets: [openaiApiKey],
    timeoutSeconds: 120,
  },
  async (request) => {
    try {
      const { userId, assessmentId, force = false } = request.data || {};
      if (!request.auth || request.auth.uid !== userId) {
        throw new HttpsError('unauthenticated', 'Must be authenticated as the owner');
      }

      const db = admin.firestore();
      // Read assessment from new path: users/{uid}/career_assessments/{assessmentId}
      let assessData = null;
      let assessDocId = assessmentId || null;
      if (assessmentId) {
        const doc = await db.collection('users').doc(userId).collection('career_assessments').doc(assessmentId).get();
        if (doc.exists) assessData = doc.data();
      }
      // Fallback: latest submitted assessment
      if (!assessData) {
        const qs = await db
          .collection('users')
          .doc(userId)
          .collection('career_assessments')
          .where('status', '==', 'submitted')
          .orderBy('submittedAt', 'desc')
          .limit(1)
          .get();
        if (!qs.empty) {
          assessData = qs.docs[0].data();
          assessDocId = qs.docs[0].id;
        }
      }
      if (!assessData) throw new HttpsError('not-found', 'Assessment profile not found');

      const aiConfig = await getAIConfig();
      const promptDoc = await getPromptTemplate('shortlist_prompt');

      const cacheRef = db.collection('users').doc(userId).collection('career_recommendations').doc('shortlist');
      const cacheDoc = await cacheRef.get();
      if (cacheDoc.exists && !force) {
        // Even when using cache, persist a session record for this assessment
        const cachedPayload = { ...cacheDoc.data(), generated_at: admin.firestore.Timestamp.now() };
        if (assessDocId) {
          const sessionRef = db
            .collection('users')
            .doc(userId)
            .collection('career_assessments')
            .doc(assessDocId)
            .collection('shortlist_sessions')
            .doc();
          await sessionRef.set({ ...cachedPayload, assessmentId: assessDocId });
        }
        return cachedPayload;
      }

      const variables = { assessment_profile_json: assessData };
      const prompt = fillTemplate(promptDoc.template, variables);
      const raw = await callLLMCareer(aiConfig, prompt);

      // Attempt to parse structured careers array from the LLM output
      let careers = [];
      try {
        // Strip markdown code fences if present
        let jsonStr = raw;
        if (raw.includes('```json')) {
          jsonStr = raw.split('```json')[1].split('```')[0].trim();
        } else if (raw.includes('```')) {
          jsonStr = raw.split('```')[1].split('```')[0].trim();
        }

        const parsed = JSON.parse(jsonStr);
        if (Array.isArray(parsed)) {
          careers = parsed.map((c) => ({
            title: c.title || c.name || c.career || '',
            shortSummary: c.shortSummary || c.summary || c.description || '',
            score: typeof c.score === 'number'
              ? c.score
              : (typeof c.matchScore === 'number' ? c.matchScore : null),
            // retain any extra fields
            ...c,
          }));
        }
      } catch (_) {
        // Fallback: transform newline/text shortlist into minimal array
        const lines = raw
          .split('\n')
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && !/^\d+\.?\s*$/.test(s));
        careers = lines.map((line) => {
          const parts = line.split('—');
          const title = parts.length ? parts[0].trim() : line;
          const summary = parts.length > 1 ? parts.slice(1).join('—').trim() : '';
          return { title, shortSummary: summary, score: null };
        });
      }

      // Normalize scores to integer percentage 0..100 and ensure non-null values.
      const normalize = (val) => {
        if (typeof val !== 'number' || !isFinite(val)) return null;
        // If it's a decimal 0..1, convert to percent
        if (val <= 1 && val >= 0) return Math.round(val * 100);
        // Clamp 0..100
        return Math.max(0, Math.min(100, Math.round(val)));
      };

      careers = careers.map((c, idx) => {
        const n = normalize(c.score);
        const score = n != null ? n : Math.max(0, 100 - idx * 15); // simple fallback ranking
        return { ...c, score };
      });

      // Limit to top 5 suggestions
      careers = careers.slice(0, 5);

      const payload = {
        generated_at: admin.firestore.Timestamp.now(),
        prompt_version: promptDoc.version ?? 1,
        source_model: aiConfig.model,
        careers,
        // keep raw for diagnostics but UI will use careers
        shortlist_text: raw,
      };
      await cacheRef.set(payload, { merge: true });

      // Also record this generation as a separate session under the assessment
      if (assessDocId) {
        const sessionRef = db
          .collection('users')
          .doc(userId)
          .collection('career_assessments')
          .doc(assessDocId)
          .collection('shortlist_sessions')
          .doc();
        await sessionRef.set({ ...payload, assessmentId: assessDocId });
      }
      return payload;
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      await admin.firestore().collection('ai_logs').add({
        function: 'generateShortlist',
        error: error.message,
        timestamp: new Date().toISOString(),
        input: request.data || null
      });
      throw new HttpsError('internal', 'Shortlist generation failed');
    }
  }
);