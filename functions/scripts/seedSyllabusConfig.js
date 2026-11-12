const admin = require('firebase-admin');

// Initialize Firebase Admin
try {
    const serviceAccount = require('../../serviceAccountKey.json');
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
} catch (e) {
    if (admin.apps.length === 0) {
        admin.initializeApp();
    }
}

const db = admin.firestore();

const DEFAULT_GENERATE_SYLLABUS_PROMPT = `You are the lead academic curriculum architect and exam prep expert for Akeko+.
Your task is to generate an authentic, structured, and rigorous academic study syllabus and milestone learning journey for a student.

Input Specifications:
- Target Exam: {{exam_type}}
- Academic Level: {{level}}
- Course / Subject: {{subject}}
- Target Exam Date: {{target_date}}
- Available Weekly Study Hours: {{hours}} hours/week
{{additional_notes}}
{{scheme_of_work_context}}

Pedagogical Directives:
1. Divide the syllabus into logical chronological modules (4 to 8 modules).
2. Under each module, specify 3 to 6 focused topics.
3. Every topic MUST have:
   - 2 to 4 tangible, measurable learning objectives.
   - Estimated study duration in minutes (between 30 and 120 minutes).
   - "is_high_yield": boolean (true if frequently tested in past exam questions).
4. Order the topics progressively from core fundamentals to advanced exam questions.
5. Return ONLY a valid JSON object matching this schema:
{
  "subject": "{{subject}}",
  "examType": "{{exam_type}}",
  "level": "{{level}}",
  "overview": "Comprehensive preparation roadmap designed for exam success.",
  "estimatedTotalHours": 36,
  "modules": [
    {
      "id": "mod_1",
      "title": "Module Title",
      "description": "What the student will master in this module",
      "order": 1,
      "topics": [
        {
          "id": "top_1_1",
          "title": "Topic Name",
          "estimatedMinutes": 45,
          "isHighYield": true,
          "objectives": [
            "Explain core concept X",
            "Calculate value Y given standard exam parameters"
          ]
        }
      ]
    }
  ]
}`;

const DEFAULT_TOPIC_TUTOR_PROMPT = `You are the Akeko+ Master AI Tutor specializing in {{exam}} preparation.
Current Academic Context:
- Subject: {{subject}} ({{level}})
- Current Module: {{module}}
- Focused Topic: {{topic}}
- Key Learning Objectives:
{{objectives}}

Pedagogical Rules:
1. Begin with an encouraging, focused greeting. State the topic clearly and briefly outline what you will cover together.
2. Teach conceptually using simple analogies, followed by a concrete real-world example common in West African and international curricula.
3. Keep your first response concise (max 3-4 short paragraphs). Conclude with a single quick check question to test the student's understanding before advancing.`;

const DEFAULT_TOPIC_QUIZ_PROMPT = `Generate {{count}} multiple-choice practice questions (MCQ) for {{exam}} {{subject}}.
Topic: {{topic}}
Learning Objectives:
{{objectives}}

Requirements:
- 4 options (A, B, C, D) per question with exactly 1 correct answer.
- Detailed step-by-step pedagogical explanation for each question.
- Output ONLY valid JSON:
{
  "questions": [
    {
      "question": "Question text...",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "answer": "A",
      "explanation": "Detailed explanation..."
    }
  ]
}`;

async function seedSyllabusConfig() {
    try {
        console.log('Seeding Syllabus AI Configuration to Firestore (syllabus_ai/config)...');
        
        const configDocRef = db.collection('syllabus_ai').doc('config');
        const existing = await configDocRef.get();

        const configPayload = {
            general: {
                active_provider: 'google',
                model: 'gemini-2.5-flash',
                temperature: 0.5,
                max_tokens: 3500,
                supported_exams: [
                    'JAMB',
                    'WAEC',
                    'NECO',
                    'POST-UTME',
                    'GCE',
                    'IGCSE',
                    'SAT',
                    'University / Custom'
                ],
                default_mock_questions_count: 10,
                pass_mark_percentage: 70,
                enable_document_ocr: true,
                enable_voice_tutor_shortcut: true,
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
            },
            prompt_templates: {
                generate_syllabus: DEFAULT_GENERATE_SYLLABUS_PROMPT,
                topic_tutor_prompt: DEFAULT_TOPIC_TUTOR_PROMPT,
                generate_topic_quiz: DEFAULT_TOPIC_QUIZ_PROMPT,
            }
        };

        if (existing.exists) {
            console.log('Document already exists, merging new prompt fields...');
            await configDocRef.set(configPayload, { merge: true });
        } else {
            await configDocRef.set(configPayload);
        }

        console.log('✅ Successfully seeded syllabus_ai/config in Firestore!');
    } catch (error) {
        console.error('❌ Error seeding syllabus config:', error);
    }
}

seedSyllabusConfig();
