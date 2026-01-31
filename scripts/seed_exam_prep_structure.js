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
    // 1. topic_question_generation
    topic_question_generation: {
      template:
        'You are an academic exam question generator.\nCreate high-quality exam-style questions for:\nSubject: {{subject}}\nTopics: {{topic}}\nDifficulty: {{difficulty}}\nStudent Level: {{student_level}}\n\nRequirements:\n- Generate {{count}} questions\n- Use the exact subject curriculum and stay accurate\n- Format output as JSON array\n- For each question include:\n  {\n    "question": "",\n    "options": ["", "", "", ""],\n    "correct_option": "",\n    "topic": ""\n  }',
      description: 'Generate fresh questions based on selected subject and topics.'
    },
    // 2. rag_question_generation
    rag_question_generation: {
      template:
        'You are an exam question generator.\nUsing ONLY the retrieved RAG documents provided below, produce exam-standard questions.\nExam Type: {{exam_type}}\nSubject: {{subject}}\nRetrieved Questions:\n{{rag_results}}\n\nInstructions:\n- Do NOT use external knowledge\n- Reconstruct clean exam questions from the retrieved texts\n- If options are missing, create realistic options\n- Output as JSON array of:\n  {\n    "question": "",\n    "options": ["", "", "", ""],\n    "topic": ""\n  }',
      description: 'Used for WAEC/JAMB/NECO when fetching past questions.'
    },
    // 3. note_based_questions
    note_based_questions: {
      template:
        'You are an educational assistant.\nGenerate practice questions based ONLY on this note content:\n{{extracted_text}}\n\nInstructions:\n- No external knowledge is allowed\n- Extract concepts from the text\n- Create {{count}} questions with:\n  {\n    "question": "",\n    "options": ["", "", "", ""],\n    "correct_option": ""\n  }\n- Ensure the correct answer is fully supported by the uploaded note.',
      description: 'Generate questions from uploaded notes.'
    },
    // 4. answer_evaluation
    answer_evaluation: {
      template:
        'You are a strict but friendly examiner.\nEvaluate this student answer.\nQuestion: {{question}}\nOptions: {{options}}\nCorrect Answer: {{correct_option}}\nStudent Answer: {{student_answer}}\n\nProvide:\n1. Correct or Incorrect\n2. Short explanation\n3. How the student can improve\n4. One simple example that clarifies the concept\nReturn JSON:\n{\n  "is_correct": true/false,\n  "explanation": "",\n  "improvement": ""\n}',
      description: 'Evaluate student answer instantly in practice mode.'
    },
    // 5. teach_topic
    teach_topic: {
      template:
        'You are a patient teacher.\nTeach this topic clearly and simply.\nSubject: {{subject}}\nTopic: {{topic}}\nLevel: {{student_level}}\n\nInclude:\n- Clear explanation\n- Real life examples\n- Step-by-step breakdown\n- Summary\n- 3–5 short practice questions',
      description: 'Provide mini-lesson on a topic.'
    },
    // 6. adaptive_learning
    adaptive_learning: {
      template:
        'You are a learning coach.\nBased on this performance summary:\n{{performance_json}}\n\nIdentify:\n- Weak topics\n- Why the student struggled\n- Recommended next topics\n- Study roadmap\n- Weekly plan',
      description: 'Recommend new topics based on weaknesses.'
    },
    // 7. predict_correct_answer (NEW)
    predict_correct_answer: {
      template:
        'You are an expert examiner.\nDetermine the correct answer.\nQuestion: {{question}}\nOptions: {{options}}\n\nRules:\n- Think step-by-step\n- Return the most academically accurate option\nOutput JSON:\n{\n  "correct_option": "A/B/C/D",\n  "reason": ""\n}',
      description: 'Predict the correct option when answer keys are missing.'
    },
    // 8. explain_question (NEW)
    explain_question: {
      template:
        'You are a subject expert.\nExplain the meaning and reasoning behind this question.\nQuestion: {{question}}\nSubject: {{subject}}\nTopic: {{topic}}\n\nProvide:\n- What the question is testing\n- How to think about it\n- Step-by-step logic\n- Final explanation',
      description: 'Explain the question intent and reasoning.'
    },
    // 9. explain_like_10
    explain_like_10: {
      template:
        'You are explaining to a 10-year-old student.\nExplain this concept VERY simply.\nTopic: {{topic}}\nQuestion Context: {{question}}\n\nUse simple words and short sentences.\nAdd one analogy.',
      description: 'ELI10 mode triggered when user clicks the button.'
    },
    // 10. exam_mode_result_analysis (NEW)
    exam_mode_result_analysis: {
      template:
        'You are an exam evaluator.\nHere are all student answers and correct options:\n{{questions_json}}\n\nTasks:\n1. Score the exam\n2. List wrong questions with explanations\n3. Identify strong and weak topics\n4. Give improvement tips\n5. Suggest what to study next\n\nReturn JSON:\n{\n  "score": 0,\n  "total": 0,\n  "details": [],\n  "strengths": [],\n  "weaknesses": [],\n  "recommendations": []\n}',
      description: 'Used after student completes all questions in exam mode.'
    },
    // 11. weakness_analysis (NEW)
    weakness_analysis: {
      template:
        'You are a diagnostic learning analyst.\nBased on this question-by-question accuracy data:\n{{performance_json}}\n\nExplain:\n- Why the student struggled',
      description: 'Analyze weak areas with reasons.'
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