# Exam Prep AI – Firestore Structure + Prompt Templates

Below is the full Firestore structure for the Exam Prep AI module. This is structured under a parent collection **exam_prep** with subcollections for configuration, providers, prompts, and usage logs.

This doc also includes sample JSON documents and system prompt templates for all major Exam Prep AI functions.

---

# 1. Root Collection Structure

```
exam_prep (collection)
   └── config (document)
   └── ai_providers (collection)
   └── ai_settings (collection)
   └── system_prompts (collection)
   └── past_questions (collection)
   └── custom_notes (collection)
   └── sessions (collection)
   └── user_history (collection)
```

Each section is explained below.

---

# 2. exam_prep/config Document

```
exam_prep
 └── config
      {
        "active_provider": "gemini",
        "default_max_tokens": 2048,
        "default_temperature": 0.4,
        "enable_rag_for_exam_mode": true,
        "enable_custom_mode": true
      }
```

---

# 3. exam_prep/ai_providers Collection

Each provider has its own document.

## Example Documents

### gemini

```
exam_prep / ai_providers / gemini
{
  "name": "gemini",
  "provider": "google",
  "api_key": "ENV_VAR_REFERENCE",
  "model": "gemini-2.0-pro",
  "max_tokens": 3000,
  "temperature": 0.35,
  "is_active": true
}
```

### deepseek

```
exam_prep / ai_providers / deepseek
{
  "name": "deepseek",
  "provider": "deepseek",
  "api_key": "ENV_VAR_REFERENCE",
  "model": "deepseek-chat",
  "max_tokens": 3000,
  "temperature": 0.4,
  "is_active": false
}
```

### openai

```
exam_prep / ai_providers / openai
{
  "name": "openai",
  "provider": "openai",
  "api_key": "ENV_VAR_REFERENCE",
  "model": "gpt-4.1",
  "max_tokens": 3000,
  "temperature": 0.45,
  "is_active": false
}
```

---

# 4. exam_prep/ai_settings

```
exam_prep / ai_settings / exam_modes
{
  "practice_mode": {
      "temperature": 0.2,
      "max_tokens": 1500
  },
  "exam_simulation": {
      "temperature": 0.1,
      "max_tokens": 1200
  },
  "custom_topic_mode": {
      "temperature": 0.3,
      "max_tokens": 2000
  }
}
```

```
exam_prep / ai_settings / toggles
{
  "enable_explain_like_10": true,
  "enable_teach_me": true,
  "allow_file_upload": true
}
```

---

# 5. exam_prep/system_prompts Collection

This holds the template prompts for:

* Past Questions Mode (RAG)
* Custom Mode (LLM only)
* Note-based Question Generation
* Explain Like I’m 10
* Teach Me This Topic
* Answer Evaluation
* Adaptive Learning Mode

Each field uses placeholders that Cloud Functions will replace dynamically.

---

## 5.1 Prompt: Past Questions (RAG)

```
exam_prep / system_prompts / rag_question_generation
{
  "template": "You are an exam preparation tutor. Use ONLY the provided past questions dataset for the subject {{subject}} and exam type {{exam_type}}. Generate the next question based on difficulty level {{difficulty}}. Format:

Question:
Options:
A.
B.
C.
D.
Correct Answer:
Explanation:",
  "description": "Used for WAEC, JAMB, NECO mode."
}
```

---

## 5.2 Prompt: Evaluate Answer

```
exam_prep / system_prompts / answer_evaluation
{
 "template": "Evaluate the student's answer.
Exam: {{exam_type}}
Subject: {{subject}}
Question: {{question}}
Correct Answer: {{correct_answer}}
Student Answer: {{student_answer}}

Respond with:
1. IsCorrect: yes/no
2. Score: 0-1
3. Short Explanation
4. Correction
5. One Tip to Remember",
 "description": "Used after each answer submission."
}
```

---

## 5.3 Prompt: LLM Topic-Based Question Generation

```
exam_prep / system_prompts / topic_question_generation
{
  "template": "Create a {{difficulty}} exam-standard question for the subject {{subject}} from the following topics:
{{topics_list}}

Question format must be:
- One clear question
- Options (A, B, C, D)
- Correct Answer
- Explanation",
  "description": "Used for Custom Exam Prep → Subject/Topic mode."
}
```

---

## 5.4 Prompt: Custom Note-Based Question Generation

```
exam_prep / system_prompts / note_based_questions
{
  "template": "Using ONLY the following study material, create {{question_count}} high-quality exam questions.

STUDY MATERIAL:
{{note_text}}

For each question, provide:
1. Question
2. Options A-D
3. Correct Answer
4. Explanation",
  "description": "Used when student uploads PDF/DOCX notes."
}
```

---

## 5.5 Prompt: Explain Like I’m 10

```
exam_prep / system_prompts / explain_like_10
{
 "template": "Explain this to a 10-year-old student in very simple terms with real-life examples:
{{original_explanation}}",
 "description": "ELI10 mode triggered when user clicks the button."
}
```

---

## 5.6 Prompt: Teach Me This Topic

```
exam_prep / system_prompts / teach_topic
{
  "template": "Teach the student the topic '{{topic}}' in a clear, structured, and friendly way. Include:
- Simple explanation
- Real examples
- A short practice question
- One memory tip",
  "description": "For instant mini-lessons."
}
```

---

## 5.7 Prompt: Adaptive Learning Mode

```
exam_prep / system_prompts / adaptive_learning
{
  "template": "Based on the student's performance history:
{{performance_summary}}

Create the next best question to challenge them without frustrating them. Include:
- One question
- Options A-D
- Correct Answer
- Explanation
- Difficulty Category",
  "description": "Used in adaptive mode."
}
```

---

# 6. exam_prep/past_questions Collection

Structure:

```
past_questions
   └── waec_math_2020
   └── waec_math_2021
   └── jamb_biology_2019
```

Example Document:

```
exam_prep / past_questions / jamb_biology_2020_q1
{
  "exam_type": "JAMB",
  "subject": "Biology",
  "year": 2020,
  "question": "Which organelle is responsible for energy production?",
  "options": {
      "A": "Nucleus",
      "B": "Mitochondria",
      "C": "Ribosome",
      "D": "Chloroplast"
  },
  "correct_answer": "B",
  "topic": "Cell Biology"
}
```

---

# 7. exam_prep/custom_notes

Stored after text extraction from PDF/DOCX.

```
custom_notes / {userId_noteId}
{
  "user_id": "uid123",
  "note_text": "Extracted note content...",
  "upload_time": 1738427331
}
```

---

# 8. exam_prep/sessions

Each exam session is saved here.

```
sessions / {sessionId}
{
  "user_id": "uid123",
  "mode": "WAEC",
  "subject": "Biology",
  "difficulty": "Exam-Level",
  "questions": [...],
  "score": 28,
  "created_at": 1738427110
}
```

---

# 9. exam_prep/user_history

Stores summary for adaptive learning.

```
user_history / {userId}
{
  "weak_topics": ["Algebra", "Cell Biology"],
  "strong_topics": ["Geometry"],
  "recent_scores": [8, 6, 7],
  "overall_accuracy": 0.72
}
```

---

# 10. Summary

This Firestore structure fully supports:

* Standard exam prep using past questions (RAG-ready)
* Custom topic exams
* Note-based exam generation
* Explanation modes (ELI10, Teach Me)
* Adaptive mode
* Multiple AI providers
* Admin-managed system prompts
* Session history and tracking

This is ready for integration with Flutter, Cloud Functions, and Google AI services.
