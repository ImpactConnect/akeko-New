// Seed Firestore strictly per: Akeko Exam Prep AI – Firestore Structure + Prompt Templates.md
// Run: node scripts/seed_exam_prep_structure.js

const admin = require('firebase-admin');
const path = require('path');

function initAdmin() {
  try {
    const sa = require(path.join(process.cwd(), 'serviceAccount.json'));
    admin.initializeApp({ credential: admin.credential.cert(sa) });
    console.log('Initialized with local serviceAccount.json');
  } catch (e) {
    if (!admin.apps.length) admin.initializeApp();
    console.log('Initialized with applicationDefault credentials');
  }
  return admin.firestore();
}

function examPrepConfig() {
  return {
    active_provider: 'gemini',
    default_max_tokens: 2048,
    default_temperature: 0.4,
    enable_rag_for_exam_mode: true,
    enable_custom_mode: true,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

function providers() {
  return {
    gemini: {
      name: 'gemini',
      provider: 'google',
      api_key: 'ENV_VAR_REFERENCE',
      model: 'gemini-2.0-pro',
      max_tokens: 3000,
      temperature: 0.35,
      is_active: true,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    deepseek: {
      name: 'deepseek',
      provider: 'deepseek',
      api_key: 'ENV_VAR_REFERENCE',
      model: 'deepseek-chat',
      max_tokens: 3000,
      temperature: 0.4,
      is_active: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    openai: {
      name: 'openai',
      provider: 'openai',
      api_key: 'ENV_VAR_REFERENCE',
      model: 'gpt-4.1',
      max_tokens: 3000,
      temperature: 0.45,
      is_active: false,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
  };
}

function aiSettings() {
  return {
    exam_modes: {
      practice_mode: { temperature: 0.2, max_tokens: 1500 },
      exam_simulation: { temperature: 0.1, max_tokens: 1200 },
      custom_topic_mode: { temperature: 0.3, max_tokens: 2000 },
    },
    toggles: {
      enable_explain_like_10: true,
      enable_teach_me: true,
      allow_file_upload: true,
    },
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
}

function systemPrompts() {
  return {
    rag_question_generation: {
      template:
        'You are an exam preparation tutor. Use ONLY the provided past questions dataset for the subject {{subject}} and exam type {{exam_type}}. Generate the next question based on difficulty level {{difficulty}}. Format:\n\nQuestion:\nOptions:\nA.\nB.\nC.\nD.\nCorrect Answer:\nExplanation:',
      description: 'Used for WAEC, JAMB, NECO mode.',
    },
    answer_evaluation: {
      template:
        'Evaluate the student\'s answer.\nExam: {{exam_type}}\nSubject: {{subject}}\nQuestion: {{question}}\nCorrect Answer: {{correct_answer}}\nStudent Answer: {{student_answer}}\n\nRespond with:\n1. IsCorrect: yes/no\n2. Score: 0-1\n3. Short Explanation\n4. Correction\n5. One Tip to Remember',
      description: 'Used after each answer submission.',
    },
    topic_question_generation: {
      template:
        'Create a {{difficulty}} exam-standard question for the subject {{subject}} from the following topics:\n{{topics_list}}\n\nQuestion format must be:\n- One clear question\n- Options (A, B, C, D)\n- Correct Answer\n- Explanation',
      description: 'Used for Custom Exam Prep → Subject/Topic mode.',
    },
    note_based_questions: {
      template:
        'Using ONLY the following study material, create {{question_count}} high-quality exam questions.\n\nSTUDY MATERIAL:\n{{note_text}}\n\nFor each question, provide:\n1. Question\n2. Options A-D\n3. Correct Answer\n4. Explanation',
      description: 'Used when student uploads PDF/DOCX notes.',
    },
    explain_like_10: {
      template:
        "Explain this to a 10-year-old student in very simple terms with real-life examples:\n{{original_explanation}}",
      description: 'ELI10 mode triggered when user clicks the button.',
    },
    teach_topic: {
      template:
        "Teach the student the topic '{{topic}}' in a clear, structured, and friendly way. Include:\n- Simple explanation\n- Real examples\n- A short practice question\n- One memory tip",
      description: 'For instant mini-lessons.',
    },
    adaptive_learning: {
      template:
        'Based on the student\'s performance history:\n{{performance_summary}}\n\nCreate the next best question to challenge them without frustrating them. Include:\n- One question\n- Options A-D\n- Correct Answer\n- Explanation\n- Difficulty Category',
      description: 'Used in adaptive mode.',
    },
  };
}

function sampleDocs() {
  return {
    past_question: {
      exam_type: 'JAMB',
      subject: 'Biology',
      year: 2020,
      question: 'Which organelle is responsible for energy production?',
      options: { A: 'Nucleus', B: 'Mitochondria', C: 'Ribosome', D: 'Chloroplast' },
      correct_answer: 'B',
      topic: 'Cell Biology',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    custom_note: {
      user_id: 'uid123',
      note_text: 'Extracted note content...',
      upload_time: Math.floor(Date.now() / 1000),
    },
    session: {
      user_id: 'uid123',
      mode: 'WAEC',
      subject: 'Biology',
      difficulty: 'Exam-Level',
      questions: [],
      score: 28,
      created_at: Math.floor(Date.now() / 1000),
    },
    user_history: {
      weak_topics: ['Algebra', 'Cell Biology'],
      strong_topics: ['Geometry'],
      recent_scores: [8, 6, 7],
      overall_accuracy: 0.72,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
  };
}

async function run() {
  const db = initAdmin();

  // Root config
  await db.collection('exam_prep').doc('config').set(examPrepConfig(), { merge: true });

  // Providers
  const p = providers();
  for (const key of Object.keys(p)) {
    await db.collection('exam_prep').doc('ai_providers').collection('items').doc(key).set(p[key], { merge: true });
  }

  // Settings
  const settings = aiSettings();
  await db.collection('exam_prep').doc('ai_settings').set({
    exam_modes: settings.exam_modes,
    toggles: settings.toggles,
    updatedAt: settings.updatedAt,
  }, { merge: true });

  // System prompts
  const prompts = systemPrompts();
  for (const key of Object.keys(prompts)) {
    await db.collection('exam_prep').doc('system_prompts').collection('items').doc(key).set(prompts[key], { merge: true });
  }

  // Sample collections
  const samples = sampleDocs();
  await db.collection('exam_prep').doc('past_questions').collection('items').doc('jamb_biology_2020_q1').set(samples.past_question, { merge: true });
  await db.collection('exam_prep').doc('custom_notes').collection('items').doc('uid123_noteId').set(samples.custom_note, { merge: true });
  await db.collection('exam_prep').doc('sessions').collection('items').doc('sample_session').set(samples.session, { merge: true });
  await db.collection('exam_prep').doc('user_history').collection('items').doc('uid123').set(samples.user_history, { merge: true });

  console.log('Exam Prep AI structure and prompts seeded successfully.');
}

run().then(() => process.exit(0)).catch((e) => {
  console.error('Seeding failed:', e);
  process.exit(1);
});