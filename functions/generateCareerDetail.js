const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

exports.generateCareerDetail = functions.https.onCall(async (data, context) => {
  try {
    const { userId, careerTitle } = data || {};
    if (!context.auth || context.auth.uid !== userId) {
      throw new functions.https.HttpsError('unauthenticated', 'Must be authenticated as the owner');
    }

    const db = admin.firestore();
    const assessDoc = await db.collection('users').doc(userId).collection('career_assessment').doc('profile').get();
    if (!assessDoc.exists) throw new functions.https.HttpsError('not-found', 'Assessment profile not found');

    const aiConfig = await getAIConfig();
    const promptDoc = await getPromptTemplate('career_detail_prompt');

    const variables = {
      assessment_profile_json: assessDoc.data(),
      career_title: careerTitle
    };
    const prompt = fillTemplate(promptDoc.template, variables);
    const raw = await callLLMCareer(aiConfig, prompt);

    let detailJson = null;
    try { detailJson = JSON.parse(raw); } catch (_) {}

    const reportId = db.collection('users').doc(userId).collection('career_reports').doc().id;
    const reportPayload = {
      report_id: reportId,
      career_title: careerTitle,
      generated_at: admin.firestore.Timestamp.now(),
      detail_json: detailJson,
      detail_text: detailJson ? undefined : raw,
      prompt_version: promptDoc.version,
      source_model: aiConfig.model,
    };

    await db.collection('users')
      .doc(userId)
      .collection('career_reports')
      .doc(reportId)
      .set(reportPayload);

    return reportPayload;
  } catch (error) {
    if (error instanceof functions.https.HttpsError) throw error;
    await admin.firestore().collection('ai_logs').add({
      function: 'generateCareerDetail',
      error: error.message,
      timestamp: new Date().toISOString(),
      input: data || null
    });
    throw new functions.https.HttpsError('internal', 'Career detail generation failed');
  }
});