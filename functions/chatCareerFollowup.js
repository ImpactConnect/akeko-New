const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

exports.chatCareerFollowup = functions.runWith({ secrets: ['OPENAI_API_KEY'] }).https.onCall(async (data, context) => {
  try {
    const { chatId, reportId, message } = data || {};
    const userId = context.auth?.uid;
    if (!userId) throw new functions.https.HttpsError('unauthenticated', 'Must be authenticated');

    const db = admin.firestore();

    // Resolve report context from new users/* path
    const reportRef = db.collection('users').doc(userId).collection('career_reports').doc(reportId);
    const reportSnap = await reportRef.get();
    const reportData = reportSnap.exists ? (reportSnap.data()?.detail_json || {}) : {};

    const chatRef = db.collection('users').doc(userId).collection('career_followup_chat').doc(chatId);
    const chatDoc = await chatRef.get();
    let history = [];
    if (chatDoc.exists) history = (chatDoc.data().messages || []).slice(-5);

    const aiConfig = await getAIConfig();
    const promptDoc = await getPromptTemplate('followup_chat_prompt');

    const variables = {
      career_summary: reportData?.careerDescription || '',
      chat_history: history,
      user_message: message
    };
    const prompt = fillTemplate(promptDoc.template, variables);
    const raw = await callLLMCareer(aiConfig, prompt);

    const reply = { role: 'assistant', content: raw, timestamp: new Date().toISOString() };
    await chatRef.set({ userId, relatedReportId: reportId, updated_at: admin.firestore.Timestamp.now() }, { merge: true });
    await chatRef.update({ messages: admin.firestore.FieldValue.arrayUnion(reply) });

    return reply;
  } catch (error) {
    if (error instanceof functions.https.HttpsError) throw error;
    await admin.firestore().collection('ai_logs').add({
      function: 'chatCareerFollowup',
      error: error.message,
      timestamp: new Date().toISOString(),
      input: data || null
    });
    throw new functions.https.HttpsError('internal', 'Chat follow-up failed');
  }
});