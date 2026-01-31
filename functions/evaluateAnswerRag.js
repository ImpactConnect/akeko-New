const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Callable function: LLM determines correctness + explanation
exports.evaluateAnswerRag = functions.https.onCall(async (data, context) => {
  const { question, userAnswer, subject } = data || {};
  if (!question || !userAnswer || !subject) {
    throw new functions.https.HttpsError('invalid-argument', 'question, userAnswer, subject are required');
  }

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!GEMINI_API_KEY) throw new functions.https.HttpsError('failed-precondition', 'Missing GEMINI_API_KEY');

  const systemPrompt = [
    'You are an exam evaluator. Judge correctness based ONLY on accurate academic knowledge.',
    'Provide:',
    '1. Correctness (Correct / Partially Correct / Wrong)',
    '2. Correct answer',
    '3. Explanation',
    '4. Hint for student.'
  ].join('\n');

  try {
    const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
    const response = await model.generateContent({
      contents: [{
        role: 'user',
        parts: [{
          text: `${systemPrompt}\nSubject: ${subject}\n\nQuestion: ${question}\nStudent Answer: ${userAnswer}`,
        }],
      }],
    });
    const text = response?.response?.text?.() || response?.response?.text || '';
    return { text };
  } catch (e) {
    await admin.firestore().collection('ai_logs').add({ function: 'evaluateAnswerRag', error: e.message, timestamp: new Date().toISOString() });
    throw new functions.https.HttpsError('internal', e.message || 'LLM evaluation failed');
  }
});