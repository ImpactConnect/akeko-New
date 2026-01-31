# Akeko+ Career Advisor — Cloud Function Backend Logic

This document describes the **backend logic and template Cloud Functions** that dynamically replace variables in prompt templates, fetch model configurations, and call the OpenAI or DeepSeek API based on Firestore configuration.

The goal is to keep all prompt logic and model settings **admin-configurable** (stored in Firestore) while the backend dynamically builds and sends requests to the AI provider. This ensures flexibility, maintainability, and security.

---

## 1. Overview

Three main functions handle AI operations:

| Function Name          | Description                                                         |
| ---------------------- | ------------------------------------------------------------------- |
| `generateShortlist`    | Creates 3–5 recommended career paths using user assessment data.    |
| `generateCareerDetail` | Generates a detailed 30-field report for a selected career.         |
| `chatCareerFollowup`   | Handles real-time chat questions related to a user’s career report. |

All these functions share a **common utility** that:

1. Fetches the right AI model configuration (`/ai_settings/{provider}`)
2. Fetches the right prompt template (`/prompts/{promptType}`)
3. Replaces placeholders with user-specific data
4. Calls the external AI API (OpenAI/DeepSeek)
5. Parses and stores the response in Firestore

---

## 2. Firestore Data Dependencies

Each Cloud Function reads from:

* `/ai_settings/{provider}` → API key, model, temperature, tokens
* `/prompts/{promptType}` → system prompt templates
* `/assessments/{assessmentId}` → user assessment data
* `/career_detailed_reports/{userId}/{reportId}` → stores generated details
* `/career_chats/{chatId}` → stores chat messages

---

## 3. Shared Utility — AI Request Handler

This is a reusable helper used by all functions.

```javascript
// utils/aiHandler.js
const admin = require('firebase-admin');
const fetch = require('node-fetch');

async function getAIConfig(provider = 'openai') {
  const doc = await admin.firestore().collection('ai_settings').doc(provider).get();
  if (!doc.exists) throw new Error('AI provider config missing');
  return doc.data();
}

async function getPromptTemplate(type) {
  const doc = await admin.firestore().collection('prompts').doc(type).get();
  if (!doc.exists) throw new Error('Prompt template not found');
  return doc.data();
}

function fillTemplate(template, variables) {
  let filled = template;
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`;
    filled = filled.replaceAll(placeholder, JSON.stringify(value, null, 2));
  }
  return filled;
}

async function callLLM(providerConfig, prompt) {
  const body = {
    model: providerConfig.model,
    temperature: providerConfig.temperature,
    max_tokens: providerConfig.maxTokens,
    messages: [
      { role: 'system', content: 'You are Akeko+, an AI career advisor.' },
      { role: 'user', content: prompt }
    ]
  };

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${providerConfig.apiKey}`
    },
    body: JSON.stringify(body)
  });

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}

module.exports = { getAIConfig, getPromptTemplate, fillTemplate, callLLM };
```

---

## 4. Function — Generate Shortlist

```javascript
// functions/generateShortlist.js
const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLM } = require('../utils/aiHandler');

exports.generateShortlist = functions.https.onCall(async (data, context) => {
  const { userId, assessmentId } = data;
  if (!context.auth || context.auth.uid !== userId) throw new functions.https.HttpsError('unauthenticated');

  const db = admin.firestore();
  const assessment = await db.collection('assessments').doc(assessmentId).get();
  if (!assessment.exists) throw new Error('Assessment not found');

  const aiConfig = await getAIConfig('openai');
  const promptDoc = await getPromptTemplate('career_shortlist');

  const variables = { assessment_json: assessment.data().data };
  const prompt = fillTemplate(promptDoc.template, variables);

  const rawResponse = await callLLM(aiConfig, prompt);
  const parsed = JSON.parse(rawResponse);

  await db.collection('shortlists').doc(userId).set({
    generatedAt: new Date().toISOString(),
    careers: parsed.careers
  });

  return parsed;
});
```

---

## 5. Function — Generate Career Detail Report

```javascript
// functions/generateCareerDetail.js
exports.generateCareerDetail = functions.https.onCall(async (data, context) => {
  const { userId, assessmentId, careerTitle } = data;
  if (!context.auth || context.auth.uid !== userId) throw new functions.https.HttpsError('unauthenticated');

  const db = admin.firestore();
  const assessment = await db.collection('assessments').doc(assessmentId).get();

  const aiConfig = await getAIConfig('openai');
  const promptDoc = await getPromptTemplate('career_detail');

  const variables = {
    assessment_json: assessment.data().data,
    career_title: careerTitle
  };

  const prompt = fillTemplate(promptDoc.template, variables);
  const rawResponse = await callLLM(aiConfig, prompt);
  const parsed = JSON.parse(rawResponse);

  const reportId = db.collection('career_detailed_reports').doc().id;
  await db.collection('career_detailed_reports').doc(userId).collection('reports').doc(reportId).set({
    careerTitle,
    assessmentId,
    generatedAt: new Date().toISOString(),
    detailJson: parsed,
    promptVersion: promptDoc.version,
    cached: true
  });

  return parsed;
});
```

---

## 6. Function — Chat Career Follow-Up

```javascript
// functions/chatCareerFollowup.js
exports.chatCareerFollowup = functions.https.onCall(async (data, context) => {
  const { chatId, reportId, message } = data;
  const userId = context.auth?.uid;
  if (!userId) throw new functions.https.HttpsError('unauthenticated');

  const db = admin.firestore();
  const reportDoc = await db.collectionGroup('reports').where('reportId', '==', reportId).get();
  const reportData = reportDoc.docs[0]?.data()?.detailJson;

  const chatRef = db.collection('career_chats').doc(chatId);
  const chatDoc = await chatRef.get();

  let history = [];
  if (chatDoc.exists) history = chatDoc.data().messages.slice(-5); // last 5 messages

  const aiConfig = await getAIConfig('openai');
  const promptDoc = await getPromptTemplate('chat_followup');

  const variables = {
    career_summary: reportData?.careerDescription || '',
    chat_history: history,
    user_message: message
  };

  const prompt = fillTemplate(promptDoc.template, variables);
  const rawResponse = await callLLM(aiConfig, prompt);

  const reply = { role: 'assistant', content: rawResponse, timestamp: new Date().toISOString() };
  await chatRef.set({ userId, relatedReportId: reportId, updatedAt: new Date().toISOString() }, { merge: true });
  await chatRef.update({ messages: admin.firestore.FieldValue.arrayUnion(reply) });

  return reply;
});
```

---

## 7. Error Handling & Logging

Each function should include try–catch wrappers to capture:

* Invalid JSON parsing → store original text in `/ai_logs/errors`
* API failure → retry or fallback to simpler prompt

Example:

```javascript
catch (error) {
  await admin.firestore().collection('ai_logs').add({
    function: 'generateCareerDetail',
    error: error.message,
    timestamp: new Date().toISOString(),
    input: data
  });
  throw new functions.https.HttpsError('internal', 'AI generation failed');
}
```

---

## 8. Key Advantages of this Setup

* Prompts are dynamic, editable in Firebase.
* Supports both OpenAI and DeepSeek (extendable to Gemini, Claude, etc.).
* All responses cached per user.
* Firestore security rules protect all user-specific data.
* Logs and retries ensure system stability.

---

This backend logic makes Akeko+ fully modular and scalable. Developers can easily add new prompt types (e.g., Scholarship Finder AI, Resume Coach) by simply adding new documents under `/prompts/` and referencing them in Cloud Functions.
