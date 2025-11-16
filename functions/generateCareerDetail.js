const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

exports.generateCareerDetail = functions.runWith({ secrets: ['OPENAI_API_KEY'] }).https.onCall(async (data, context) => {
  try {
    const { userId, careerTitle, assessmentId } = data || {};
    if (!context.auth || context.auth.uid !== userId) {
      throw new functions.https.HttpsError('unauthenticated', 'Must be authenticated as the owner');
    }

    const db = admin.firestore();
    // Read assessment from new path: users/{uid}/career_assessments/{assessmentId} or latest submitted
    let assessData = null;
    let assessDocId = assessmentId || null;
    if (assessmentId) {
      const doc = await db.collection('users').doc(userId).collection('career_assessments').doc(assessmentId).get();
      if (doc.exists) assessData = doc.data();
    }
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
    if (!assessData) throw new functions.https.HttpsError('not-found', 'Assessment profile not found');

    const aiConfig = await getAIConfig();
    const promptDoc = await getPromptTemplate('career_detail_prompt');

    const variables = {
      assessment_profile_json: assessData,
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
      prompt_version: promptDoc.version ?? 1,
      source_model: aiConfig.model,
    };

    await db.collection('users')
      .doc(userId)
      .collection('career_reports')
      .doc(reportId)
      .set(reportPayload);

    // Also record this generation as a separate session under the assessment
    if (assessDocId) {
      await db
        .collection('users')
        .doc(userId)
        .collection('career_assessments')
        .doc(assessDocId)
        .collection('detail_sessions')
        .doc(reportId)
        .set({ ...reportPayload, assessmentId: assessDocId });
    }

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