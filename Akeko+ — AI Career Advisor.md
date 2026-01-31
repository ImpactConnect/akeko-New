# Akeko+ Career Advisor — Frontend Development Logic & UI Documentation

## 1. Overview

This document explains the **frontend design, logic, and data flow** for the AI Career Advisor module in Akeko+. It guides Flutter developers on how to build the screens, integrate with Firebase, interact with model APIs (OpenAI/DeepSeek), manage prompts, and store AI responses efficiently for caching and cost control.

---

## 2. Screen Flow Summary

```
Assessment Screen → Shortlist Screen → Career Detail Screen → Ask AI Chat
```

### **1. Assessment Screen**

* From the assessment page, users answer questions (interests, field of study, class level, performance, etc.).
* Upon submission (when user click Submit for AI analysis), the data is stored under `/assessments/{assessmentId}`.
* The a dialog screen comes up with the caption "Your Assessment have been submit for Recommendations, Wait a few seconds" This action will **“Generate Career Recommendation”** and triggers the Cloud Function to process AI output.

### **2. Career Shortlist Screen**

* Fetches the shortlist results (3–5 careers) either from cache or Cloud Function (`generateShortlist`).
* Displays cards for each suggested career with a match score and summary.
* Clicking **“View Details”** loads the detailed report (30+ fields) from Firebase or triggers another Cloud Function (`generateCareerDetail`).

### **3. Career Detail Screen**

* Displays a collapsible view (accordion) of the 30+ fields.
* Shows options to **Save**, **Export PDF**, or **Ask AI** (chat follow-up).
* The screen checks Firestore for a saved report first; if not found, it fetches new data from the model API and stores it.

### **4. Ask AI Chat Screen**

* Allows users to ask follow-up questions about the selected career.
* Displays context from the detailed report.
* Saves chat history in Firestore for reuse without new token usage.

---

## 3. Firebase Models

### `/assessments/{assessmentId}`

```json
{
  "userId": "uid123",
  "data": {
    "interests": ["Science", "Technology"],
    "field": "Science",
    "performance": 8,
    "strengths": ["Problem Solving", "Creativity"]
  },
  "createdAt": "timestamp"
}
```

### `/ai_settings/{provider}`

```json
{
  "provider": "openai", // or "deepseek"
  "apiKey": "sk-xxxx",
  "model": "gpt-4o-mini",
  "temperature": 0.6,
  "maxTokens": 2000,
  "enabled": true,
  "createdAt": "timestamp",
  "updatedAt": "timestamp"
}
```

### `/prompts/{promptType}`

```json
{
  "type": "career_detail", // or "shortlist", "chat_followup"
  "template": "You are Akeko+, a career advisor. Given the following assessment data...",
  "version": 2,
  "temperature": 0.6,
  "maxTokens": 2500,
  "enabled": true
}
```

### `/shortlists/{userId}`

```json
{
  "generatedAt": "timestamp",
  "careers": [
    {
      "title": "Software Engineer",
      "score": 91,
      "shortSummary": "Designs and builds software systems.",
      "cachedDetailId": null
    }
  ]
}
```

### `/career_detailed_reports/{userId}/{reportId}`

```json
{
  "careerTitle": "Software Engineer",
  "assessmentId": "abc123",
  "generatedAt": "timestamp",
  "detailJson": { ... 30+ fields ... },
  "pdfUrl": null,
  "saved": true,
  "cached": true
}
```

### `/career_chats/{chatId}`

```json
{
  "userId": "uid123",
  "relatedReportId": "report123",
  "createdAt": "timestamp",
  "messages": [
    {"role": "user", "content": "Can I study this abroad?", "timestamp": "..."},
    {"role": "assistant", "content": "Yes, you can pursue it abroad...", "timestamp": "..."}
  ]
}
```

---

## 4. Frontend Logic Flow

### **A. Generating Career Shortlist**

1. Fetch AI model configuration and prompt template from Firestore.
2. Build payload with user assessment.
3. Send to backend endpoint `/generateShortlist`.
4. Backend merges prompt + user data → calls AI → returns shortlist.
5. Store response in `/shortlists/{userId}`.
6. Display on the **Career Shortlist Screen**.

### **B. Generating Career Detail (30+ fields)**

1. On **“View Details”**, check Firestore.
2. If found, load from cache.
3. Else, fetch model and prompt.
4. Combine user assessment + prompt → send to backend `/generateCareerDetail`.
5. Store full JSON result under `/career_detailed_reports/{userId}/{reportId}`.
6. Display results in an accordion UI.

---

## 5. Frontend UI Design

### **Shortlist Screen**

* **AppBar:** “Career Suggestions”
* **Cards:** Career title, score badge, short summary.
* **Buttons:** View Details, Save.
* **Logic:** Pulls from Firestore or triggers new generation.

### **Career Detail Screen**

* **Top Card:** Career title, score, last updated.
* **Accordion:** Each of the 30 fields as collapsible panels.
* **Actions:** Save | Export PDF | Ask AI.
* **Logic:** Prefetch cached data, generate if not cached, save report for reuse.

### **Ask AI Chat**

* **UI:** Chat bubbles, text input field, send button.
* **Logic:**

  * Store user message in `/career_chats/{chatId}`.
  * Cloud Function fetches relevant report data and chat history.
  * Sends prompt to AI provider using `/prompts/chat_followup`.
  * Returns and stores AI response in Firestore.
  * Display in chat view instantly.

---

## 6. Saving AI Responses to Avoid Token Reuse

* When a user requests a career detail or sends a chat message, the system:

  * Checks Firestore for existing report/chat response.
  * If found → displays it immediately without API call.
  * If not found → makes new API call → stores full response JSON.
* Cached reports can be reused anytime.
* Chats persist fully; reloading chat fetches conversation.

---

## 7. Cloud Function APIs Expected

| Function               | Input                                   | Output              |
| ---------------------- | --------------------------------------- | ------------------- |
| `generateShortlist`    | `userId`, `assessmentId`                | JSON of 3–5 careers |
| `generateCareerDetail` | `userId`, `assessmentId`, `careerTitle` | 30+ fields JSON     |
| `chatCareerFollowup`   | `chatId`, `reportId`, `message`         | AI message response |

---

## 8. Error & Retry Logic

| Issue             | Handling                                         |
| ----------------- | ------------------------------------------------ |
| API timeout       | Retry 2 times; show snackbar “Please try again.” |
| JSON parse error  | Retry once; log error to Firestore.              |
| Model not enabled | Default to OpenAI fallback config.               |

---

## 9. Security Rules

```js
match /career_detailed_reports/{userId}/{reportId} {
  allow read, write: if request.auth.uid == userId;
}
match /career_chats/{chatId} {
  allow read, write: if resource.data.userId == request.auth.uid;
}
match /ai_settings/{docId} {
  allow read: if request.auth.token.admin == true;
}
match /prompts/{docId} {
  allow read: if resource.data.enabled == true;
}
```

---

## 10. Developer Checklist

* [ ] Build Assessment submission + save logic.
* [ ] Implement Shortlist screen with Firestore + Cloud Function.
* [ ] Build Career Detail screen with cached report logic.
* [ ] Create Accordion UI for 30+ fields.
* [ ] Integrate “Ask AI” chat screen.
* [ ] Handle caching and offline states.
* [ ] Implement PDF export.
* [ ] Configure error handling and retries.

---

**This document defines the full front-end structure, logic, UI flow, and Firebase model for the AI Career Advisor module, including dynamic model configuration, prompt management, chat follow-up, and caching for cost optimization.**
