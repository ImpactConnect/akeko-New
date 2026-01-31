# Akeko+ Career Advisor — Detailed Workflow

This document explains, step by step, how the Career Advisor feature works end-to-end. It covers the frontend actions, backend logic, prompt and model configuration retrieval, OpenAI call flow, caching, storage, and chat follow-up. Each step includes example payloads and expected responses so developers can implement the flows exactly.

---

## 1. High level overview

User completes assessment and taps "Generate Recommendation". The app asks the backend to produce a shortlist. Backend retrieves the active prompt template and model config from Firestore, combines it with the user assessment, sends a request to the LLM, validates the response, stores the shortlist, and returns it to the app. When the user taps a career for details the app requests a detailed report. Backend checks cache, and if not present uses the same prompt system to generate the 30-field JSON, stores it, and returns it. User can then open the Ask AI chat tied to that report. Chat messages are stored and each follow-up is a new LLM call but the backend passes the minimal context needed to keep costs down. Cached reports and chat messages avoid repeated full report generation and save token costs.

---

## 2. Actors

1. Frontend Flutter app
2. Firebase Firestore (data storage for assessment, prompts, ai settings, shortlist, reports, chats)
3. Cloud Functions (backend orchestrator)
4. LLM provider (OpenAI or other) called from Cloud Functions
5. Admin panel that edits prompts and ai settings in Firestore

---

## 3. Detailed step by step workflow with examples

### Step A. Assessment is saved on device and Firestore

* Trigger: user completes assessment form and taps Save
* Frontend action: save to Firestore collection `/assessments/{assessmentId}`

Example document

```json
{
  "userId": "uid_abc",
  "data": {
    "educationLevel": "Secondary",
    "classLevel": "SS2",
    "fieldOfStudy": "Science",
    "performanceLevel": 7,
    "strengths": ["Analytical", "Teamwork"],
    "interests": ["Computers", "Robotics"]
  },
  "createdAt": "2025-11-13T10:00:00Z"
}
```

This write is done by the app via Firestore SDK and triggers no LLM call yet.

---

### Step B. User taps Generate Recommendation

* UI: button labeled Generate Recommendation or Get Recommendations
* Frontend action: call Cloud Function endpoint `generateShortlist` with `userId` and `assessmentId`.

Example HTTP request from Flutter

```http
POST /generateShortlist
Content-Type: application/json
Authorization: Bearer <Firebase ID Token>

{ "userId":"uid_abc", "assessmentId":"assessment_123" }
```

Backend logic inside Cloud Function

1. Verify the Firebase auth token and that the caller owns `userId`.
2. Read the assessment from Firestore.
3. Read active prompt template `prompts/shortlist` and AI configuration `ai_settings/openai`.
4. Compose the model input by inserting the assessment into the prompt template. Example prompt snippet:

Prompt template (stored in Firestore)

```
System: You are Akeko+, a professional career advisor.
Task: Given the user's assessment data below, recommend 3 career titles with a short summary and matchScore.
User assessment: {{assessment_json}}
Return: valid JSON { "shortlist": [ {"title":..., "score":..., "summary":...}, ... ] }
```

5. Call the LLM provider using the model and parameters found in `ai_settings`.
6. Parse the LLM response, validate JSON, and store result in Firestore at `/shortlists/{userId}`.
7. Return the shortlist JSON to the client.

Example response stored in Firestore `/shortlists/uid_abc`

```json
{
  "generatedAt":"2025-11-13T10:01:05Z",
  "careers": [
    {"title":"Software Engineer", "score":89, "shortSummary":"Strong logic and problem solving"},
    {"title":"Mechatronics Engineer", "score":81, "shortSummary":"Good fit for robotics and hardware"},
    {"title":"Data Analyst", "score":78, "shortSummary":"Enjoys working with numbers and patterns"}
  ]
}
```

Frontend handling

* Display the list as cards with View Details buttons
* Save shortlist locally for quick display while offline

---

### Step C. User selects a career to view details

* UI: tap View Details on Software Engineer
* Frontend action: call Cloud Function `generateCareerDetail` with `userId`, `assessmentId`, `careerTitle`

Example request

```http
POST /generateCareerDetail
{ "userId":"uid_abc", "assessmentId":"assessment_123", "careerTitle":"Software Engineer" }
```

Backend logic

1. Auth check
2. Cache check: query `/career_detailed_reports/{userId}` for latest doc with `careerTitle == "Software Engineer"`
3. If cached doc exists and is fresh (age < 30 days) return it immediately
4. If not cached, fetch `prompts/career_detail` and `ai_settings/openai`
5. Build final prompt by embedding the assessment data and the selected career into the prompt template
6. Call LLM with configured model, temperature, max_tokens
7. Parse JSON, validate against `ak_career_detail_v1.json` schema
8. Store validated JSON to `/career_detailed_reports/{userId}/{reportId}` with metadata like generatedAt and promptVersion
9. Return the detailed JSON to the frontend

Example stored report doc

```json
{
  "careerTitle":"Software Engineer",
  "assessmentId":"assessment_123",
  "generatedAt":"2025-11-13T10:02:30Z",
  "detailJson":{ "careerDescription":"...", "skills":["Python","Git"], "universitiesLocal":["UNILAG"], ... },
  "promptVersion":"career_detail_v2",
  "cached":true
}
```

Frontend handling

* Render accordion UI using keys from `detailJson`
* Expand first three sections by default and allow user to open others
* Provide UI buttons to Save, Export PDF, and Ask AI

---

### Step D. Saving the report and exporting PDF

* Save action: mark the report's `saved` flag true and optionally set `userReports/{userId}` index
* Export PDF: frontend requests `/exportCareerReportPdf` passing `reportId`. Backend generates a PDF using the stored `detailJson`, uploads to Firebase Storage, writes `pdfUrl` to the report doc and returns the url

Example export flow

1. Frontend: POST /exportCareerReportPdf { userId, reportId }
2. Backend builds PDF, stores to Storage path `reports/uid_abc/report_789.pdf`
3. Backend updates Firestore doc with `pdfUrl`
4. Frontend receives url and shows Download button

---

### Step E. Ask AI chat follow-up

* Trigger: user taps Ask AI on the Career Detail screen
* Frontend: create or fetch chat doc under `/career_chats/{chatId}` with fields `userId`, `relatedReportId`
* Chat UI loads `/career_chats/{chatId}/messages` stream and displays messages

When user sends a message

1. Frontend adds user's message to the messages subcollection with role:user and timestamp
2. Frontend calls Cloud Function `chatCareerFollowup` with `chatId`, `reportId`, `message`

Backend logic for chat

1. Read last N messages from the chat for context (e.g. last 6 messages)
2. Fetch the related report `detailJson` and include relevant excerpts in the prompt if necessary
3. Fetch prompt template `prompts/chat_followup` and the ai settings
4. Compose a compact prompt that includes: system instruction, short report excerpt or path to refer to, the last messages, and the new user question
5. Call the LLM with conservative token settings (temp 0.2-0.6, max_tokens 300-600)
6. Save assistant reply to `/career_chats/{chatId}/messages` with role:assistant
7. Return assistant reply to frontend

Example chat message stored

```json
{ "role":"assistant", "content":"Yes, you can study Software Engineering abroad. Consider these factors: tuition, living costs, scholarships.", "timestamp":"2025-11-13T10:10:00Z" }
```

Frontend handling

* Show assistant message in chat
* Allow user to ask follow-up question which repeats the flow

---

## 4. Prompt and model configuration management

* Admin panel edits these Firestore documents:

  * `/prompts/shortlist`
  * `/prompts/career_detail`
  * `/prompts/chat_followup`
  * `/ai_settings/openai`
* Cloud Functions always read the latest enabled prompt and model settings at call time
* Prompt document fields

```json
{ "template": "...", "temperature": 0.6, "maxTokens": 2000, "version": "v2", "enabled": true }
```

* This avoids hardcoding prompts in app code and lets admins change behavior without releases

---

## 5. Caching logic and cost control

1. Shortlist responses cached under `/shortlists/{userId}` with `generatedAt`
2. Detailed reports cached under `/career_detailed_reports/{userId}/{reportId}`.
3. Cache lifetime default 30 days. Admins can change policy in Firestore `settings/cachePolicy`
4. Charge limits and quotas: Cloud Function checks user report usage and enforces free vs paid tiers
5. Chat context limited to last N messages to reduce token cost

Example cache check pseudocode

```js
const cached = await reportsRef.where('careerTitle','==', careerTitle).orderBy('generatedAt','desc').limit(1).get();
if (!cached.empty && now - cached.generatedAt < cacheTTL) return cached;
else generateNewReport();
```

---

## 6. Error handling examples

1. LLM returns invalid JSON

   * Retry once with stricter system instruction to return only JSON
   * If still invalid, save a minimal fallback report with notes and send user-friendly error to frontend
2. Model timeout

   * Retry once, then queue background job and notify user via push when ready
3. Schema validation fails

   * Log full response to admin-only collection `ai_errors` with prompt and response for debugging

---

## 7. Sample prompts

Shortlist prompt template stored in Firestore

```
You are Akeko+, a professional career advisor.
Given this user assessment json below, recommend 3 to 5 career titles that match the user's profile.
Return only valid JSON in the following shape:
{ "shortlist": [ {"title":"...","score":int,"summary":"..."} ] }
User assessment: {{assessment_json}}
```

Career detail prompt template

```
You are Akeko+, a professional career advisor.
The user profile is: {{assessment_json}}
Selected career: {{careerTitle}}
Task: Produce a JSON object named career_detail matching ak_career_detail_v1 schema. Provide concise factual answers. If a field cannot be determined from the profile, set it to an empty array or string and add an explanation in notes.
Return only the JSON object.
```

Chat follow-up prompt template

```
You are Akeko+, an empathetic career mentor. Use the provided career_detail excerpts and the recent chat messages to answer the user's question.
Keep responses short and actionable.
```

---

## 8. Appendix: Example end-to-end sequence

1. User saves assessment at 10:00
2. User clicks Generate at 10:01
3. Backend reads prompts and calls LLM at 10:01:10
4. Shortlist written to Firestore at 10:01:05
5. User views shortlist and taps Software Engineer at 10:01:30
6. Backend finds no cached report and generates detail at 10:02:00
7. Report stored at 10:02:30 and returned to frontend
8. User taps Ask AI at 10:03, asks a question, backend replies at 10:03:10

---

This workflow document is intended to be the single source of truth for developers implementing the Career Advisor flows. If you want, I can now add sequence diagrams and example Cloud Function code for `generateCareerDetail` and `chatCareerFollowup`.
