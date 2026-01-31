## Akeko+ AI Tutor Module - Development Description

### Overview

The AI Tutor module enables students to interact with an intelligent tutor capable of explaining academic concepts through text, voice, or image input. The tutor explains in simple, step-by-step terms using relatable examples suitable for the student’s level. Each conversation is tied to a selected **Subject** and **Level** (e.g., Primary, Junior Secondary, Senior Secondary, Undergraduate). Subsequent messages in the same session maintain this context.

---

### 1. Tutor Home Screen (Landing Screen)

#### Purpose

Acts as the entry point for the AI Tutor feature, displaying introduction, quick guidance, and previous tutoring sessions.

#### UI Layout

* **AppBar:** Title “AI Tutor” (global theme blue/white) with profile icon on the right.
* **Body:**

  * **Intro Card:**

    * Title: “Meet Your Personal AI Tutor”
    * Subtitle: “Ask any academic question, get step-by-step help and examples.”
    * Illustration or animation of a student learning.
  * **Previous Sessions Section:**

    * Header: “Your Tutor Sessions”
    * List of cards showing past sessions:

      * Subject (e.g., Biology)
      * Level (e.g., Senior Secondary)
      * Timestamp
      * Tap to reopen previous chat.
  * **Floating Action Button:** “Start a Session with Your Tutor” → opens dialog for new session setup.

#### Firestore Collection

```
users/{userId}/tutor_sessions/{sessionId}
  - subject: string
  - level: string
  - created_at: timestamp
  - last_updated: timestamp
  - messages: [array of { sender, message, type, time }]
```

---

### 2. New Session Setup Dialog

#### Purpose

Allows the student to select **Subject** and **Level** before starting a new session.

#### UI Layout

* Dialog box with two dropdowns:

  1. **Select Subject:** Dropdown list of subjects (e.g., English, Math, Biology, Chemistry, Physics, Government, Economics, Agriculture, Literature, etc, then others to enable user enter option not in the selectable field)
  2. **Select Level:** Dropdown with levels: Primary, Junior Secondary, Senior Secondary, Undergraduate, Postgraduate, Other.
* **Start Button:** Enabled only when both fields are selected.

#### Logic

* On selection, save subject and level locally and in Firestore under a new session document.
* Navigate to Chat Page passing `sessionId`, `subject`, and `level` as parameters.

#### Firestore Entry Example

```json
{
  "subject": "Biology",
  "level": "Senior Secondary",
  "created_at": "2025-11-13T12:00:00Z",
  "last_updated": "2025-11-13T12:00:00Z",
  "messages": []
}
```

---

### 3. Chat Page (Tutor Session)

#### Purpose

The main interaction interface for student and AI Tutor.

#### UI Layout

* **AppBar:**

  * Displays Subject and Level
  * Back button to return to Tutor Home

* **Chat Body:**

  * Scrollable column showing chat bubbles:

    * **Student messages:** Right-aligned, light blue background.
    * **Tutor responses:** Left-aligned, white background with tutor avatar icon.

* **Input Section (Bottom of Page):**

  * Multiline text input field with placeholder: “Ask a question or type a topic…”
  * Below text field:

    * Icons (row layout):

      * 📎 Upload image (to pick from gallery)
      * 📷 Take photo (to capture question)
      * 🎙️ Voice input (speech-to-text)
  * Send button (paper plane icon) on right.

#### UI Logic

1. When user sends a message:

   * Check session context (subject + level).
   * If image → run OCR to extract text.
   * Construct API payload:

     ```json
     {
       "sessionId": "abc123",
       "subject": "Biology",
       "level": "Senior Secondary",
       "question": "What is reproduction?",
       "input_type": "text"
     }
     ```
   * Call Firebase Cloud Function (`generateTutorResponse`).
2. Backend fetches system prompt from `/prompts/ai_tutor`, inserts subject and level, and calls AI API.
3. Response returned → displayed as a structured explanation (Definition, Step-by-step, Example, Tip).
4. Save message pair (question, response) to Firestore under this session.

---

### 4. System Prompt Structure

```text
You are Akeko+, an academic tutor for Nigerian students.
The user is learning [{{subject}}] at the [{{level}}] level.
Explain all answers in a clear, structured, and encouraging way.
Always break explanations into:
1. Definition / Concept
2. Step-by-step Explanation
3. Real-life Analogy or Example
4. Quick Practice Tip
Do not answer any non-academic or unrelated questions.
If unsure, ask for clarification politely.
```

---

### 5. Firestore Structure Summary

```
/prompts/ai_tutor
  - system_prompt: string
  - model: string
  - temperature: number
  - max_tokens: number
  - last_updated: timestamp

/users/{userId}/tutor_sessions/{sessionId}
  - subject: string
  - level: string
  - created_at: timestamp
  - last_updated: timestamp
  - messages: array
    - sender: 'user' | 'ai'
    - type: 'text' | 'image' | 'voice'
    - message: string
    - response: string
    - timestamp: timestamp
```

---

### 6. Frontend Logic Flow

1. **Tutor Home →** shows intro + session list.
2. **Start Session →** opens dialog for subject & level.
3. **Select & Confirm →** create new session in Firestore.
4. **Chat Page:** handle all user interactions.
5. **Send Message →** trigger AI Cloud Function.
6. **Response Received →** show in chat & save in Firestore.
7. **Session End →** automatically cached; visible in Tutor Home for reuse.

---

### 7. UI Enhancements

* Pull-to-refresh for past sessions.
* Long-press on message → copy text.
* Floating button → "New Topic" starts fresh chat with same subject.
* Dark mode compatibility.

---

### 8. Example Interaction

**User:** “What is reproduction?”
**(Subject: Biology, Level: Senior Secondary)**
**AI Tutor:** “In Biology, reproduction means producing new offspring of living organisms. There are two main types: asexual and sexual reproduction...”

---

### 9. Future Add-ons

* Text-to-speech playback of responses.
* Quiz or practice questions after explanations.
* “Summarize this chat” button.
* Rating feedback for tutor responses.
