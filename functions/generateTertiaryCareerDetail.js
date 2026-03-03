const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");

exports.generateTertiaryCareerDetail = onCall(
  {
    region: "us-central1",
    secrets: [openaiApiKey],
    timeoutSeconds: 120,
  },
  async (request) => {
    try {
      const { userId, assessmentId, careerTitle, force = false } = request.data || {};
      if (!request.auth || request.auth.uid !== userId) {
        throw new HttpsError('unauthenticated', 'Must be authenticated as the owner');
      }

      if (!careerTitle) throw new HttpsError('invalid-argument', 'Career title is required');

      const db = admin.firestore();

      // Try cache first
      // We store details in a subcollection to avoid monolith doc issues
      const cacheRef = db.collection('users').doc(userId).collection('career_details_tertiary').doc(careerTitle.replace(/\//g, '_'));
      const cacheDoc = await cacheRef.get();
      if (cacheDoc.exists && !force) {
        return cacheDoc.data();
      }

      // Read assessment
      let assessData = null;
      if (assessmentId) {
        const doc = await db.collection('users').doc(userId).collection('career_assessments').doc(assessmentId).get();
        if (doc.exists) assessData = doc.data();
      }
      if (!assessData) throw new HttpsError('not-found', 'Assessment profile required for context');

      const aiConfig = await getAIConfig();
      const promptDoc = await getPromptTemplate('tertiary_detail_prompt');

      const join = (list) => Array.isArray(list) ? list.join(', ') : (list || 'None');

      const variables = {
        career_title: careerTitle,
        current_course: assessData.current_course || 'Unknown',
        current_level: assessData.current_level || 'Unknown',
        tools_used: join(assessData.tools_used),
        financial_ability: assessData.financial_ability || 'Unknown',
        time_availability: assessData.time_availability || 'Unknown',
        upskill_willingness: assessData.upskill_willingness || 'Unknown',
        institution_type: assessData.institution_type || 'Unknown'
      };

      const prompt = fillTemplate(promptDoc.template, variables);
      const raw = await callLLMCareer(aiConfig, prompt);

      // Parse JSON response
      let result = {};
      try {
        let jsonStr = raw;
        if (raw.includes('```json')) {
          jsonStr = raw.split('```json')[1].split('```')[0].trim();
        } else if (raw.includes('```')) {
          jsonStr = raw.split('```')[1].split('```')[0].trim();
        }
        result = JSON.parse(jsonStr);
      } catch (_) {
        console.error('JSON Parse failed for tertiary detail:', raw);
        throw new HttpsError('internal', 'AI returned invalid format');
      }

      const payload = {
        id: careerTitle,
        detailJson: result,
        detailText: raw,
        generated_at: admin.firestore.Timestamp.now(),
        type: 'tertiary'
      };

      await cacheRef.set(payload);
      return payload;

    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error('Internal Error:', error);
      throw new HttpsError('internal', 'Tertiary detail generation failed');
    }
  }
);
