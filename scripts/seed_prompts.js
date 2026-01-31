const admin = require('firebase-admin');
const path = require('path');
const serviceAccount = require('../serviceAccount.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function seed() {
  console.log('Seeding Firestore: ai_settings, prompts, system_templates');

  // ai_settings
  await db.collection('ai_settings').doc('openai').set({
    provider: 'openai',
    apiKey: 'sk-xxxxxx',
    model: 'gpt-4o-mini',
    temperature: 0.6,
    maxTokens: 2500,
    topP: 1,
    frequencyPenalty: 0,
    presencePenalty: 0,
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  await db.collection('ai_settings').doc('deepseek').set({
    provider: 'deepseek',
    apiKey: 'ds-xxxxxx',
    model: 'deepseek-chat',
    temperature: 0.6,
    maxTokens: 2500,
    topP: 1,
    frequencyPenalty: 0,
    presencePenalty: 0,
    enabled: false,
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  // Additional providers
  await db.collection('ai_settings').doc('gemini').set({
    provider: 'gemini',
    apiKey: 'gai-xxxxxx',
    // Use Google AI Studio / Vertex model identifiers accordingly
    model: 'gemini-1.5-pro',
    temperature: 0.6,
    maxTokens: 2500,
    topP: 1,
    frequencyPenalty: 0,
    presencePenalty: 0,
    enabled: false,
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  await db.collection('ai_settings').doc('anthropic').set({
    provider: 'anthropic',
    apiKey: 'sk-ant-xxxxxx',
    model: 'claude-3-5-sonnet-20241022',
    temperature: 0.6,
    maxTokens: 2500,
    topP: 1,
    frequencyPenalty: 0,
    presencePenalty: 0,
    enabled: false,
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  await db.collection('ai_settings').doc('openrouter').set({
    provider: 'openrouter',
    apiKey: 'sk-or-xxxxxx',
    // Example default via OpenRouter; can be switched per prompt
    model: 'anthropic/claude-3.5-sonnet',
    temperature: 0.6,
    maxTokens: 2500,
    topP: 1,
    frequencyPenalty: 0,
    presencePenalty: 0,
    enabled: false,
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  // system_templates
  await db.collection('system_templates').doc('career_detail_structure').set({
    templateId: 'career_detail_structure',
    description: 'Schema for AI career detail responses',
    structure: {
      careerDescription: 'string',
      recommendedCourses: [],
      universitiesLocal: [],
      universitiesAbroad: [],
      skillsRequired: [],
      salaryRange: {},
      jobOutlook: 'string',
      alternativeCareers: [],
      motivationalInsight: 'string',
      industryTrends: 'string',
      emergingTechnologies: [],
      internshipOpportunities: [],
      relatedCertifications: [],
      professionalAssociations: [],
      commonTools: [],
      entrepreneurshipPaths: [],
      careerChallenges: [],
      globalDemand: 'string',
      localDemand: 'string',
      requiredExperience: 'string',
      careerProgressionPath: [],
      workEnvironment: 'string',
      notableCompanies: [],
      onlineCourses: [],
      softSkills: [],
      futureScope: 'string',
      relatedFields: [],
      industryDemandScore: 0,
      genderRepresentation: 'string',
      notes: 'string'
    },
    createdAt: new Date()
  }, { merge: true });

  // prompts
  await db.collection('prompts').doc('career_shortlist').set({
    type: 'career_shortlist',
    title: 'AI Career Shortlist Generator',
    template: "You are Akeko+, an intelligent career advisor for students in Nigeria and beyond. Based on the following user assessment data:\n\n{{assessment_json}}\n\nAnalyze their interests, field of study, performance level, and strengths. Recommend 3–5 potential career paths that best fit this user.\n\nFor each career, provide:\n1. Title\n2. Short summary (why it suits the user)\n3. Match score (0–100)\n\nReturn the response strictly in this JSON structure:\n{\n  \"careers\": [\n    {\"title\": \"string\", \"summary\": \"string\", \"score\": number}\n  ]\n}\n\nDo not include explanations outside the JSON object.",
    variables: ['assessment_json'],
    temperature: 0.6,
    maxTokens: 1500,
    version: 'v2',
    enabled: true,
    createdBy: 'admin',
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  await db.collection('prompts').doc('career_detail').set({
    type: 'career_detail',
    title: 'AI Career Detailed Report Generator',
    template: "You are Akeko+, an AI career advisor helping students understand their career paths.\n\nUser Profile:\n{{assessment_json}}\n\nCareer of Interest: {{career_title}}\n\nGenerate a detailed report about this career in JSON format following the 'career_detail_structure' from system_templates. Each field should have clear, factual, and practical information. If a field cannot be determined, leave it blank and add a note in the 'notes' field.\n\nReturn strictly in JSON format.",
    variables: ['assessment_json', 'career_title'],
    temperature: 0.7,
    maxTokens: 2500,
    version: 'v3',
    enabled: true,
    createdBy: 'admin',
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  await db.collection('prompts').doc('chat_followup').set({
    type: 'chat_followup',
    title: 'AI Career Chat Mentor',
    template: "You are Akeko+, an empathetic AI career mentor. You help users ask follow-up questions about their career reports.\n\nHere is the summarized report context:\n{{career_summary}}\n\nRecent chat messages:\n{{chat_history}}\n\nUser question:\n{{user_message}}\n\nProvide a concise and conversational answer, avoiding repetition. Keep tone friendly, encouraging, and insightful. Limit to 150 words max.",
    variables: ['career_summary', 'chat_history', 'user_message'],
    temperature: 0.5,
    maxTokens: 600,
    version: 'v1',
    enabled: true,
    createdBy: 'admin',
    createdAt: new Date(),
    updatedAt: new Date()
  }, { merge: true });

  // prompt_versions examples
  await db.collection('prompt_versions').doc('career_detail_v1').set({
    promptType: 'career_detail',
    template: 'Previous version text...',
    version: 'v1',
    createdAt: new Date(),
    createdBy: 'admin'
  }, { merge: true });

  await db.collection('prompt_versions').doc('chat_followup_v1').set({
    promptType: 'chat_followup',
    template: 'Initial chat follow-up version',
    version: 'v1',
    createdAt: new Date(),
    createdBy: 'admin'
  }, { merge: true });

  console.log('Seeding complete.');
}

seed().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});