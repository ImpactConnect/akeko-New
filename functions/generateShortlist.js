const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

exports.generateShortlist = functions.https.onCall(async (data, context) => {
  try {
    const { userId, force = false } = data || {};
    if (!context.auth || context.auth.uid !== userId) {
      throw new functions.https.HttpsError('unauthenticated', 'Must be authenticated as the owner');
    }

    const db = admin.firestore();
    const assessDoc = await db.collection('users').doc(userId).collection('career_assessment').doc('profile').get();
    if (!assessDoc.exists) throw new functions.https.HttpsError('not-found', 'Assessment profile not found');

    const aiConfig = await getAIConfig();
    const promptDoc = await getPromptTemplate('shortlist_prompt');

    const cacheRef = db.collection('users').doc(userId).collection('career_recommendations').doc('shortlist');
    const cacheDoc = await cacheRef.get();
    if (cacheDoc.exists && !force) {
      return cacheDoc.data();
    }

    const variables = { assessment_profile_json: assessDoc.data() };
    const prompt = fillTemplate(promptDoc.template, variables);
    const raw = await callLLMCareer(aiConfig, prompt);

    // Attempt to parse structured careers array from the LLM output
    let careers = [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        careers = parsed.map((c) => ({
          title: c.title || c.name || c.career || '',
          shortSummary: c.shortSummary || c.summary || c.description || '',
          score: typeof c.score === 'number' ? c.score : (typeof c.matchScore === 'number' ? c.matchScore : null),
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

    const payload = {
      generated_at: admin.firestore.Timestamp.now(),
      prompt_version: promptDoc.version,
      source_model: aiConfig.model,
      careers,
      // keep raw for diagnostics but UI will use careers
      shortlist_text: raw,
    };
    await cacheRef.set(payload, { merge: true });
    return payload;
  } catch (error) {
    if (error instanceof functions.https.HttpsError) throw error;
    await admin.firestore().collection('ai_logs').add({
      function: 'generateShortlist',
      error: error.message,
      timestamp: new Date().toISOString(),
      input: data || null
    });
    throw new functions.https.HttpsError('internal', 'Shortlist generation failed');
  }
});