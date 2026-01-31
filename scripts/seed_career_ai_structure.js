/**
 * Seed Firestore following: Akeko+ Career Advisor System Prompts and Firestore Structure
 *
 * Creates:
 * career_ai/
 *   ai_providers/{openai, deepseek, gemini, openrouter}
 *   ai_prompts/{shortlist_prompt, career_detail_prompt, followup_chat_prompt, error_prompt}
 *   model_config/active_provider
 *   model_config/settings
 *
 * Run: node scripts/seed_career_ai_structure.js
 */
const admin = require('firebase-admin');
const path = require('path');

function initAdmin() {
  try {
    const sa = require(path.join(process.cwd(), 'serviceAccount.json'));
    admin.initializeApp({ credential: admin.credential.cert(sa) });
  } catch (_) {
    admin.initializeApp();
  }
  return admin.firestore();
}

function providers() {
  return {
    gemini: {
      provider: 'gemini',
      model: 'gemini-1.5-pro',
      api_key: '',
      max_tokens: 4096,
      temperature: 0.7,
      top_p: 1,
      base_url: 'https://generativelanguage.googleapis.com/v1beta/models',
    },
    openai: {
      provider: 'openai',
      model: 'gpt-4o-mini',
      api_key: '',
      max_tokens: 4096,
      temperature: 0.75,
      top_p: 1,
      // Base URL should be the API root; endpoints are appended in code
      base_url: 'https://api.openai.com/v1',
    },
    deepseek: {
      provider: 'deepseek',
      model: 'deepseek-chat',
      api_key: '',
      max_tokens: 4096,
      temperature: 0.65,
      // Use API root; code appends `/chat/completions` for OpenAI-compatible providers
      base_url: 'https://api.deepseek.com/v1',
    },
    openrouter: {
      provider: 'openrouter',
      model: 'meta-llama-3-70b-instruct',
      api_key: '',
      max_tokens: 4096,
      temperature: 0.7,
      // Use API root; code appends `/chat/completions`
      base_url: 'https://openrouter.ai/api/v1',
      extra_headers: {
        'HTTP-Referer': 'akeko.app',
        'X-Title': 'Akeko+ Career Advisor',
      },
    },
  };
}

function prompts() {
  return {
    shortlist_prompt:
      [
        'You are the Akeko+ AI Career Advisor.',
        'Analyze the student assessment profile and suggest the best 3 to 6 career paths.',
        'Consider strengths, interests, personality traits, academic level, preferred subjects, performance rating, and goals.',
        'Return careers realistic for Nigeria and internationally.',
        'Only return the name and a 1-line explanation per career.',
        '',
        'Input:',
        '{{assessment_profile_json}}',
        '',
        'Return as lines like: "Career Name — reason".',
      ].join('\n'),
    career_detail_prompt:
      [
        'You are the Akeko+ AI Career Advisor.',
        'Provide a comprehensive, beginner-friendly explanation of the selected career using the student’s assessment data and chosen career.',
        'Break your response into structured fields covering overview, courses, Nigerian/Foreign universities, roles, salary, outlook, skills, certifications, roadmap, related careers, demand, tools, projects, internships, environments, advancement, risks, traits, strengths, weaknesses, scholarships, bodies, online courses, applications, challenges, tips, daily responsibilities, and motivational insight.',
        '',
        'Assessment:',
        '{{assessment_profile_json}}',
        'Career of Interest:',
        '{{career_title}}',
        '',
        'Return clean, well-structured paragraphs for each field.',
      ].join('\n'),
    followup_chat_prompt:
      [
        'You are the Akeko+ AI Career Advisor.',
        'Answer only follow-up questions related to the student’s selected career.',
        'Use the previous detailed career breakdown to stay consistent. Answer clearly and concisely.',
        '',
        'Career Summary:',
        '{{career_summary}}',
        'Recent Messages:',
        '{{chat_history}}',
        'User Question:',
        '{{user_message}}',
      ].join('\n'),
    error_prompt:
      [
        'Your previous response could not be processed.',
        'Please apologize briefly and attempt a corrected version.',
        'If the question was unclear, ask the student to rephrase.',
        'Avoid repeating long explanations unnecessarily.',
      ].join('\n'),
  };
}

function settings() {
  return {
    active_provider: { provider: 'openai' },
    settings: {
      use_shortlist_cache: true,
      use_detail_cache: true,
      max_followup_tokens: 2048,
      max_history_messages: 15,
      default_country: 'Nigeria',
    },
  };
}

async function run() {
  const db = initAdmin();
  const batch = db.batch();

  const provs = providers();
  const promptsMap = prompts();
  const cfg = settings();

  // ai_providers/*
  const provCol = db.collection('career_ai').doc('ai_providers');
  // Try to copy keys from top-level ai_settings if available
  const srcSettingsSnaps = await Promise.all(
    Object.keys(provs).map((pid) => db.collection('ai_settings').doc(pid).get().catch(() => ({ exists: false, data: () => ({}) })))
  );
  Object.entries(provs).forEach(([id, doc], idx) => {
    const srcSnap = srcSettingsSnaps[idx];
    const src = srcSnap && srcSnap.exists ? (srcSnap.data() || {}) : {};
    const apiKey = src.apiKey || src.api_key || doc.api_key || '';
    const model = src.model || doc.model;
    const temperature = src.temperature ?? doc.temperature;
    const max_tokens = src.maxTokens ?? src.max_tokens ?? doc.max_tokens;
    const merged = { ...doc, api_key: apiKey, model, temperature, max_tokens };
    batch.set(provCol.collection('items').doc(id), { ...merged, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  });

  // ai_prompts/*
  const promptsCol = db.collection('career_ai').doc('ai_prompts').collection('items');
  Object.entries(promptsMap).forEach(([id, content]) => {
    batch.set(promptsCol.doc(id), { id, content, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  });

  // model_config/*
  const modelDoc = db.collection('career_ai').doc('model_config');
  batch.set(modelDoc.collection('items').doc('active_provider'), cfg.active_provider, { merge: true });
  batch.set(modelDoc.collection('items').doc('settings'), cfg.settings, { merge: true });

  await batch.commit();
  console.log('Seeded career_ai: ai_providers, ai_prompts, model_config');
}

run().catch((e) => {
  console.error('Seeding career_ai structure failed:', e);
  process.exit(1);
});