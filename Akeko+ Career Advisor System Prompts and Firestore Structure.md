# Akeko+ Career Advisor: System Prompts and Firestore Structure

This document outlines the full prompt architecture and Firestore structure for the AI-powered Career Advisor feature in Akeko+. All career-related AI configuration is organized under a single top-level collection called **career_ai**, with subcollections for providers, prompts, and model configurations.

---

# 1. Top-Level Firestore Structure

```
career_ai/
   ai_providers/
      gemini
      openai
      deepseek
      openrouter
   ai_prompts/
      shortlist_prompt
      career_detail_prompt
      followup_chat_prompt
      error_prompt
   model_config/
      active_provider
      settings
```

Each document or subcollection under **career_ai** controls a different part of the Career Advisor logic.

---

# 2. ai_providers Collection

Each provider document defines how the backend calls the model.

## 2.1 Document: career_ai/ai_providers/gemini

```
{
  provider: "gemini",
  model: "gemini-1.5-pro",
  api_key: "",
  max_tokens: 4096,
  temperature: 0.7,
  top_p: 1,
  base_url: "https://generativelanguage.googleapis.com/v1beta/models"
}
```

## 2.2 Document: career_ai/ai_providers/openai

```
{
  provider: "openai",
  model: "gpt-4.1",
  api_key: "",
  max_tokens: 4096,
  temperature: 0.75,
  top_p: 1,
  base_url: "https://api.openai.com/v1/chat/completions"
}
```

## 2.3 Document: career_ai/ai_providers/deepseek

```
{
  provider: "deepseek",
  model: "deepseek-chat",
  api_key: "",
  max_tokens: 4096,
  temperature: 0.65,
  base_url: "https://api.deepseek.com/v1/chat/completions"
}
```

## 2.4 Document: career_ai/ai_providers/openrouter

```
{
  provider: "openrouter",
  model: "meta-llama-3-70b-instruct",
  api_key: "",
  max_tokens: 4096,
  temperature: 0.7,
  base_url: "https://openrouter.ai/api/v1/chat/completions",
  extra_headers: {
    "HTTP-Referer": "akeko.app",
    "X-Title": "Akeko+ Career Advisor"
  }
}
```

---

# 3. model_config Collection

Controls which provider to use and general global settings.

## 3.1 Document: career_ai/model_config/active_provider

```
{
  provider: "gemini"
}
```

## 3.2 Document: career_ai/model_config/settings

```
{
  use_shortlist_cache: true,
  use_detail_cache: true,
  max_followup_tokens: 2048,
  max_history_messages: 15,
  default_country: "Nigeria"
}
```

---

# 4. ai_prompts Collection

This collection contains all system prompts for different stages.

## 4.1 Document: career_ai/ai_prompts/shortlist_prompt

This is the system prompt for generating 3–6 recommended career paths.

```
You are the Akeko+ AI Career Advisor.
Your task is to analyze a student's assessment profile and suggest the best 3 to 6 career paths.
Each recommendation must consider the student's strengths, interests, personality traits, academic level, preferred subjects, performance rating, and goals.
Return careers that match real opportunities in Nigeria and internationally.
Ensure each recommended career is realistic for the student based on their inputs.
Do not provide detailed breakdown yet; only return the name and a 1-line explanation.
```

---

## 4.2 Document: career_ai/ai_prompts/career_detail_prompt

Used to generate the 30+ point detailed career breakdown.

```
You are the Akeko+ AI Career Advisor.
Provide a comprehensive and beginner-friendly explanation of the selected career path.
Use the student’s assessment data and their chosen career.
Break your response into the following structured fields:
1. Career Overview
2. Required Courses
3. Nigerian Universities Offering This
4. Foreign Universities Offering This
5. Job Roles
6. Salary Range (NGN & USD)
7. Job Market Outlook
8. Required Soft Skills
9. Required Technical Skills
10. Recommended Certifications
11. Career Growth Roadmap
12. Related Careers
13. Countries With High Demand
14. Recommended Tools/Software
15. Beginner Friendly Projects
16. Internship Roles Available
17. Work Environments
18. Advancement Opportunities
19. Career Risk Factors
20. Required Personality Traits
21. Strength Areas
22. Weakness Areas To Improve
23. Scholarships Available
24. Professional Bodies To Join
25. Online Courses To Start With
26. Real-world Applications
27. Challenges Students Face
28. Tips For Success
29. Daily Responsibilities
30. Motivational Insight
Return everything in clean, well-structured paragraphs.
```
Defines structural templates like the 30-field schema used in detailed career reports.

```json
{
  "templateId": "career_detail_structure",
  "description": "Schema for AI career detail responses",
  "structure": {
    "careerDescription": "string",
    "recommendedCourses": "array",
    "universitiesLocal": "array",
    "universitiesAbroad": "array",
    "skillsRequired": "array",
    "salaryRange": "object",
    "jobOutlook": "string",
    "alternativeCareers": "array",
    "motivationalInsight": "string",
    "industryTrends": "string",
    "emergingTechnologies": "array",
    "internshipOpportunities": "array",
    "relatedCertifications": "array",
    "professionalAssociations": "array",
    "commonTools": "array",
    "entrepreneurshipPaths": "array",
    "careerChallenges": "array",
    "globalDemand": "string",
    "localDemand": "string",
    "requiredExperience": "string",
    "careerProgressionPath": "array",
    "workEnvironment": "string",
    "notableCompanies": "array",
    "onlineCourses": "array",
    "softSkills": "array",
    "futureScope": "string",
    "relatedFields": "array",
    "industryDemandScore": "number",
    "genderRepresentation": "string",
    "notes": "string"
  },
  "createdAt": "timestamp"
}
```
---

## 4.3 Document: career_ai/ai_prompts/followup_chat_prompt

Used for additional questions related to a selected career.

```
You are the Akeko+ AI Career Advisor.
Answer only follow-up questions related to the student's selected career.
Use the previous detailed career breakdown to stay consistent.
Answer clearly and concisely.
Do not repeat the full career breakdown unless necessary.
```

---

## 4.4 Document: career_ai/ai_prompts/error_prompt

```
Your previous response could not be processed.
Please apologize briefly and attempt a corrected version.
If the student’s question was unclear, ask them to rephrase.
Avoid repeating long explanations unnecessarily.
```

---

# 5. User Assessment Storage Structure

Each user has their assessment answers stored under:

```
users/{uid}/career_assessment/profile
```

Example:

```
{
  level: "Senior Secondary",
  field_of_study: "Science",
  strengths: ["Problem-solving", "Analytical"],
  interests: ["Technology", "Medicine"],
  personality_type: "INTP",
  performance_score: 8,
  favourite_subjects: ["Mathematics", "Biology"],
  dislikes: ["Government"],
  long_term_goals: "Become a medical researcher"
}
```

---

# 6. AI Output Storage Structure

When the user gets their shortlist:

```
users/{uid}/career_recommendations/shortlist
```

Example:

```
{
  generated_at: Timestamp,
  careers: [
    { name: "Medical Laboratory Scientist", reason: "You enjoy science and experiments" },
    { name: "Software Engineer", reason: "You like problem solving and technology" },
    { name: "Pharmacist", reason: "You prefer health-related fields" }
  ]
}
```

Detailed career breakdown stored under:

```
users/{uid}/career_recommendations/{careerId}
```

Each document contains the 30+ fields.

---

# 7. Follow-up Chats Storage Structure

```
users/{uid}/career_recommendations/{careerId}/followup_chat/{messageId}
```

Example:

```
{
  sender: "user",
  message: "Can I switch to this career from engineering?",
  time: Timestamp
}

{
  sender: "ai",
  message: "Yes, here is the conversion path...",
  time: Timestamp
}
```

---

# 8. Summary

This structure ensures:

* Clean separation of concerns
* Easy switching of AI providers
* Admin-controlled prompts
* Scalable storage for all user assessment and recommendations
* Organized follow-up chats per career path

This layout supports all current and future AI-driven career features in Akeko+.
