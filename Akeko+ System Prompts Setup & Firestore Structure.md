# Akeko+ System Prompts Setup & Firestore Structure for career advisor.

This document defines the **system prompts and Firestore structure** used for the AI-driven Career Advisor features of Akeko+. It covers how prompts, configurations, and templates are stored, managed, and dynamically fetched by the backend.

---

## 1. Firestore Collection Structure

### Collections Overview

```
/ai_settings/{provider}
/prompts/{promptType}
/prompt_versions/{promptVersion}
/system_templates/{templateId}
/settings/general
```

### A. /ai_settings/{provider}

Stores model configurations for AI providers such as OpenAI or DeepSeek.

```json
{
  "provider": "openai",
  "apiKey": "sk-xxxxxx",
  "model": "gpt-4o-mini",
  "temperature": 0.6,
  "maxTokens": 2500,
  "topP": 1,
  "frequencyPenalty": 0,
  "presencePenalty": 0,
  "enabled": true,
  "createdAt": "timestamp",
  "updatedAt": "timestamp"
}
```

Example documents:

```
/ai_settings/openai
/ai_settings/deepseek
```

---

### B. /prompts/{promptType}

Stores the base system prompts for different AI features.

```json
{
  "type": "career_shortlist",
  "title": "Career Shortlist Prompt",
  "template": "Prompt text here...",
  "variables": ["assessment_json"],
  "temperature": 0.6,
  "maxTokens": 2000,
  "version": "v2",
  "enabled": true,
  "createdBy": "adminId",
  "createdAt": "timestamp",
  "updatedAt": "timestamp"
}
```

Other examples:

```
/prompts/career_detail
/prompts/chat_followup
```

---

### C. /prompt_versions/{promptVersion}

Maintains version history for each prompt, allowing rollback or auditing.

```json
{
  "promptType": "career_detail",
  "template": "Previous version text...",
  "version": "v1",
  "createdAt": "timestamp",
  "createdBy": "adminId"
}
```

---

### D. /system_templates/{templateId}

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

## 2. System Prompts

### Prompt 1 — Career Shortlist

**Path:** `/prompts/career_shortlist`

```json
{
  "type": "career_shortlist",
  "title": "AI Career Shortlist Generator",
  "template": "You are Akeko+, an intelligent career advisor for students in Nigeria and beyond. Based on the following user assessment data:\n\n{{assessment_json}}\n\nAnalyze their interests, field of study, performance level, and strengths. Recommend 3–5 potential career paths that best fit this user.\n\nFor each career, provide:\n1. Title\n2. Short summary (why it suits the user)\n3. Match score (0–100)\n\nReturn the response strictly in this JSON structure:\n{\n  \"careers\": [\n    {\"title\": \"string\", \"summary\": \"string\", \"score\": number}\n  ]\n}\n\nDo not include explanations outside the JSON object.",
  "temperature": 0.6,
  "maxTokens": 1500,
  "enabled": true,
  "version": "v2"
}
```

### Prompt 2 — Career Path Detailed Report

**Path:** `/prompts/career_detail`

```json
{
  "type": "career_detail",
  "title": "AI Career Detailed Report Generator",
  "template": "You are Akeko+, an AI career advisor helping students understand their career paths.\n\nUser Profile:\n{{assessment_json}}\n\nCareer of Interest: {{career_title}}\n\nGenerate a detailed report about this career in JSON format following the 'career_detail_structure' from system_templates. Each field should have clear, factual, and practical information. If a field cannot be determined, leave it blank and add a note in the 'notes' field.\n\nReturn strictly in JSON format.",
  "temperature": 0.7,
  "maxTokens": 2500,
  "enabled": true,
  "version": "v3"
}
```

### Prompt 3 — Chat Follow-Up (Ask AI)

**Path:** `/prompts/chat_followup`

```json
{
  "type": "chat_followup",
  "title": "AI Career Chat Mentor",
  "template": "You are Akeko+, an empathetic AI career mentor. You help users ask follow-up questions about their career reports.\n\nHere is the summarized report context:\n{{career_summary}}\n\nRecent chat messages:\n{{chat_history}}\n\nUser question:\n{{user_message}}\n\nProvide a concise and conversational answer, avoiding repetition. Keep tone friendly, encouraging, and insightful. Limit to 150 words max.",
  "temperature": 0.5,
  "maxTokens": 600,
  "enabled": true,
  "version": "v1"
}
```

---

## 3. Variable Placeholders

Each prompt supports dynamic variable insertion:

* `{{assessment_json}}` → full user assessment data
* `{{career_title}}` → selected career name
* `{{career_summary}}` → summary text of selected career
* `{{chat_history}}` → previous user/AI chat messages
* `{{user_message}}` → current user question

---

## 4. Admin Panel Integration

* Admins can edit or create prompts directly from the dashboard.
* Backend and Flutter app always fetch live prompt data from Firestore.
* Admin changes take effect instantly, no redeployment required.

---

## 5. Firestore Hierarchy Summary

```
ai_settings/
 ├── openai
 └── deepseek

prompts/
 ├── career_shortlist
 ├── career_detail
 └── chat_followup

prompt_versions/
 ├── career_detail_v1
 ├── career_detail_v2
 └── chat_followup_v1

system_templates/
 └── career_detail_structure
```

---

This configuration makes all AI behavior editable via Firebase, supporting dynamic prompt updates, version control, and future expansion for new AI features like Resume Builder or Scholarship Finder.
