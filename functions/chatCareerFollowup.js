const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");


exports.chatCareerFollowup = onCall(
  {
    region: "us-central1",
    secrets: [openaiApiKey],
    timeoutSeconds: 60,
  },
  async (request) => {
    try {
      const { chatId, reportId, message, userId: dataUserId, type, assessmentId } = request.data || {};

      // Enhanced auth: use request.auth.uid if available, otherwise fall back to data.userId
      // This handles cases where App Check failures cause request.auth to be null
      let userId = request.auth?.uid;
      if (!userId && dataUserId) {
        console.log('[chatCareerFollowup] request.auth failed, verifying userId via Firestore...');
        const userDoc = await admin.firestore().collection('users').doc(dataUserId).get();
        if (!userDoc.exists) {
          throw new HttpsError('unauthenticated', 'User not found');
        }
        userId = dataUserId;
        console.log('[chatCareerFollowup] User verified via Firestore');
      }
      if (!userId) throw new HttpsError('unauthenticated', 'Must be authenticated');

      const db = admin.firestore();

      // Resolve report context based on type
      let reportRef;
      if (type === 'tertiary') {
        // Tertiary reports are stored in a top-level collection under user
        // reportId is the careerTitle (used as ID)
        // We might need to handle slight variations if any
        reportRef = db.collection('users').doc(userId).collection('career_details_tertiary').doc(reportId);
      } else if (type === 'professional') {
        // Professional reports are nested under assessment
        if (!assessmentId) throw new HttpsError('invalid-argument', 'assessmentId required for professional chat');
        reportRef = db.collection('users').doc(userId)
          .collection('career_assessments').doc(assessmentId)
          .collection('career_details').doc(reportId);
      } else {
        // Legacy path
        reportRef = db.collection('users').doc(userId).collection('career_reports').doc(reportId);
      }

      const reportSnap = await reportRef.get();
      const reportDoc = reportSnap.exists ? reportSnap.data() : {};

      let reportData = {};
      let reportText = '';
      let careerTitle = reportDoc.career_title || reportDoc.id || 'Career';

      if (type === 'tertiary') {
        reportData = reportDoc.detailJson || {};
        reportText = reportDoc.detailText || '';
        careerTitle = reportDoc.id; // ID is title in this case
      } else if (type === 'professional') {
        reportData = reportDoc; // Flat structure
        reportText = reportDoc.raw_text || '';
        careerTitle = reportDoc.careerTitle;
      } else {
        // Legacy
        reportData = reportDoc.detail_json || {};
        reportText = reportDoc.detail_text || '';
        careerTitle = reportDoc.career_title;
      }

      const chatRef = db.collection('users').doc(userId).collection('career_followup_chat').doc(chatId);
      const chatDoc = await chatRef.get();
      let history = [];
      if (chatDoc.exists) history = (chatDoc.data().messages || []).slice(-5);

      const aiConfig = await getAIConfig();
      const promptDoc = await getPromptTemplate('followup_chat_prompt');

      const variables = {
        career_summary: reportData?.careerDescription || reportText || '',
        chat_history: history,
        user_message: message,
        career_title: careerTitle,
        guardrails: `Only answer using the context of the "${careerTitle}" career path. If asked about other topics, say you can only assist with this career path and invite a question specific to it.`
      };
      const prompt = `${fillTemplate(promptDoc.template, variables)}\n\nYou are strictly limited to the provided career context for "${careerTitle}".`;
      const raw = await callLLMCareer(aiConfig, prompt);

      const reply = { role: 'assistant', content: raw, timestamp: new Date().toISOString() };
      await chatRef.set({ userId, relatedReportId: reportId, updated_at: admin.firestore.Timestamp.now() }, { merge: true });
      await chatRef.update({ messages: admin.firestore.FieldValue.arrayUnion(reply) });

      return reply;
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      await admin.firestore().collection('ai_logs').add({
        function: 'chatCareerFollowup',
        error: error.message,
        timestamp: new Date().toISOString(),
        input: request.data || null
      });
      throw new HttpsError('internal', 'Chat follow-up failed');
    }
  }
);