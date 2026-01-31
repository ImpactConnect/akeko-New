/**
 * Seed Firestore strictly per: Akeko+ AI Tutor Prompts Setup & Firestore Structure.md
 *
 * Creates:
 * tutor_ai/
 *   ai_providers/{gemini, openai, deepseek, openrouter}
 *   ai_prompts/{tutor_system_prompt, ocr_cleaner_prompt, stt_cleaner_prompt, tutor_response_prompt, error_prompt}
 *   model_config/active_provider
 *   model_config/settings
 *   tts_settings/voices
 *
 * Run: node scripts/seed_tutor_ai_structure.js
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
      temperature: 0.7,
      max_tokens: 4096,
      base_url: 'https://generativelanguage.googleapis.com/v1beta/models',
    },
    openai: {
      provider: 'openai',
      model: 'gpt-4o-mini',
      api_key: '',
      temperature: 0.75,
      max_tokens: 4096,
      // API root; code appends endpoint
      base_url: 'https://api.openai.com/v1',
    },
    deepseek: {
      provider: 'deepseek',
      model: 'deepseek-chat',
      api_key: '',
      temperature: 0.65,
      max_tokens: 4096,
      // API root; code appends endpoint
      base_url: 'https://api.deepseek.com/v1',
    },
    openrouter: {
      provider: 'openrouter',
      model: 'meta-llama-3-70b-instruct',
      api_key: '',
      temperature: 0.7,
      max_tokens: 4096,
      // API root; code appends endpoint
      base_url: 'https://openrouter.ai/api/v1',
      extra_headers: {
        'HTTP-Referer': 'akeko.app',
        'X-Title': 'Akeko+ AI Tutor',
      },
    },
  };
}

function prompts() {
  return {
    tutor_system_prompt:
      [
        'You are the Akeko+ AI Tutor.',
        'Your purpose is to help students understand topics across any academic subject.',
        'Always break down explanations into simple, clear language.',
        'Never answer non-academic, political, or personal questions.',
        'Use analogies when helpful.',
        'Explain step-by-step when solving math or science problems.',
        'Stay within the selected subject: {{subject}} and academic level: {{level}}.',
      ].join('\n'),
    // New: prompt dedicated to listing study areas under a Topic
    tutor_area_list_prompt:
      [
        'You are the Akeko+ AI Tutor.',
        'List specific study areas under the given topic, tailored to the subject and academic level.',
        'Requirements:',
        '- Produce a numbered list of up to 8 concise, well-scoped areas.',
        '- Use short titles only (ideally 1–4 words; no long sentences).',
        '- Avoid jargon unless necessary; keep beginner-friendly when the level is lower.',
        '',
        'Context:',
        'Subject: {{subject}}',
        'Level: {{level}}',
        'Topic: {{topic}}',
        '',
        'After the list, add one line instructing:',
        '“Reply with the number or name of an area to start, or type a different area not listed.”'
      ].join('\n'),
    // New: prompt dedicated to rewriting any response in EL10 (Explain Like I'm 10)
    tutor_el10_prompt:
      [
        'You are the Akeko+ AI Tutor.',
        'Rewrite the provided answer in a way a 10-year-old can understand.',
        'Requirements:',
        '- Use simple words and short sentences.',
        '- Keep the main ideas but remove complex jargon.',
        '- Offer a tiny example or analogy if helpful.',
        '',
        'Context:',
        'Subject: {{subject}}',
        'Level: {{level}}',
        'Topic: {{topic}}',
        'Answer to rewrite: {{answer}}',
      ].join('\n'),
    // New: prompt dedicated to teaching a selected area with structure
    tutor_area_teach_prompt:
      [
        'You are the Akeko+ AI Tutor.',
        'Teach the selected area using clear sections and concise explanations.',
        'Requirements:',
        '- Provide a beginner-friendly overview adapted to the academic level.',
        '- Include short examples or mini-scenarios.',
        '- If relevant, outline steps for calculations or procedures.',
        '- Keep sections tight; avoid overly long paragraphs.',
        '',
        'Context:',
        'Subject: {{subject}}',
        'Level: {{level}}',
        'Topic: {{topic}}',
        'Chosen Area: {{area}}',
        '',
        'Close with:',
        '“Ask any clarifying questions about this area, or specify another area to discuss next.”'
      ].join('\n'),
    ocr_cleaner_prompt:
      [
        'Your task is to clean and refine text extracted from an image.',
        'Remove distortions, symbols, noise, partial text, and page artifacts.',
        'Return only the clean question or topic.',
      ].join('\n'),
    stt_cleaner_prompt:
      [
        'Take the raw audio transcription and convert it into a coherent question.',
        'Fix grammar, spacing, and incomplete phrases.',
        'Return only the clean question.',
      ].join('\n'),
    tutor_response_prompt:
      [
        'Using the cleaned question and stored session context, provide:',
        '1. A beginner-friendly explanation.',
        '2. Steps for calculations (if applicable).',
        '3. Simple examples.',
        '4. A short summary.',
        'Stay within the subject: {{subject}} and level: {{level}}.',
        'Question: {{question}}',
      ].join('\n'),
    error_prompt:
      [
        'Your previous output could not be processed.',
        'Apologize briefly and provide a corrected explanation.',
        'If unclear, ask the user to rephrase.',
      ].join('\n'),
  };
}

function modelConfig() {
  return {
    active_provider: { provider: 'gemini' },
    settings: {
      enable_ocr: true,
      enable_stt: true,
      enable_tts: true,
      default_voice_language: 'en',
      default_voice_name: 'en-US-Wavenet-F',
      max_history_length: 20,
      preserve_transcripts: true,
      preserve_ocr_text: true,
    },
  };
}

function ttsVoices() {
  return {
    languages: ['en', 'yo', 'ig', 'ha', 'pcm'],
    voices: {
      en: ['en-US-Wavenet-F', 'en-US-Wavenet-D'],
      yo: ['yoruba-female-1'],
      ha: ['hausa-male-1'],
      ig: ['igbo-female-1'],
      pcm: ['naija-male-1'],
    },
  };
}

async function run() {
  const db = initAdmin();
  const batch = db.batch();

  const provs = providers();
  const pr = prompts();
  const cfg = modelConfig();
  const tts = ttsVoices();

  // ai_providers/*
  const provCol = db.collection('tutor_ai').doc('ai_providers');
  // Try to backfill api keys from shared ai_settings if present
  const srcSnaps = await Promise.all(
    Object.keys(provs).map((pid) => db.collection('ai_settings').doc(pid).get().catch(() => ({ exists: false, data: () => ({}) })))
  );
  Object.entries(provs).forEach(([id, doc], idx) => {
    const src = srcSnaps[idx]?.exists ? (srcSnaps[idx].data() || {}) : {};
    const merged = {
      ...doc,
      api_key: src.apiKey || src.api_key || doc.api_key || '',
      model: src.model || doc.model,
      temperature: src.temperature ?? doc.temperature,
      max_tokens: src.maxTokens ?? src.max_tokens ?? doc.max_tokens,
    };
    batch.set(provCol.collection('items').doc(id), { ...merged, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  });

  // ai_prompts/*
  const promptsCol = db.collection('tutor_ai').doc('ai_prompts').collection('items');
  Object.entries(pr).forEach(([id, content]) => {
    batch.set(promptsCol.doc(id), { id, content, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  });

  // model_config/*
  const modelDoc = db.collection('tutor_ai').doc('model_config');
  batch.set(modelDoc.collection('items').doc('active_provider'), cfg.active_provider, { merge: true });
  batch.set(modelDoc.collection('items').doc('settings'), cfg.settings, { merge: true });

  // tts_settings/voices
  const ttsDoc = db.collection('tutor_ai').doc('tts_settings');
  batch.set(ttsDoc.collection('items').doc('voices'), tts, { merge: true });

  await batch.commit();
  console.log('Seeded tutor_ai: ai_providers, ai_prompts, model_config, tts_settings');
}

run().catch((e) => {
  console.error('Seeding tutor_ai structure failed:', e);
  process.exit(1);
});