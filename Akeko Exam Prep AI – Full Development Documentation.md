# **Exam Prep AI – Full Development Documentation**

A unified technical documentation for building the Exam Prep AI Module.

---

# **1. Overview**

The Exam Prep AI module gives students an AI-powered environment to prepare for exams through:

* Standard Exam Mode (WAEC / JAMB / NECO / IELTS / GRE etc.)
* Custom Exam Prep (Subject + Topic + Level)
* Upload Notes Prep (PDF / DOCX / Text)
* Adaptive Learning Mode
* Exam Simulation Mode (Timer + Scoring)
* AI Feedback, Explanations & Weak-Topic Analysis
* "Explain Like I'm 10" Mode
* "Teach Me This Topic" Button
* Question-by-question analysis
* Full session saving for later review.

This document covers UI/UX flow, logic flows, Firebase structure, prompts, and developer implementation notes.

---

# **2. Main Feature Breakdown**

The Exam Prep AI system consists of the following modes:

### **A. Standard Exam Type Mode (RAG-enabled)**

Works with past questions (JAMB, WAEC, NECO, GRE, IELTS).

* RAG supplies questions.
* Students answer.
* AI scores and explains.
* Practice or Exam Simulation mode.

### **B. Custom Exam Prep Mode**

Two pathways:

1. **Select Subject + Topics + Difficulty** (LLM-generated questions)
2. **Upload Notes (PDF/DOCX/Text)** → Extract → Summarize → Generate questions from the note.

### **C. Adaptive Learning Mode**

AI adjusts difficulty based on performance:

* Weak topic reinforcement
* Questions get harder or easier dynamically.

### **D. Additional Student Tools**

* **Explain Like I’m 10** for every question.
* **Teach Me This Topic** to get full topic breakdown.
* Session history saved.

---

# **3. UI/UX Flow**

Below is the full UI flow from entry to results.

---

## **3.1 Entry Screen - Exam Prep Intro Page**

**Elements:**

* Short explanation of the Exam Prep AI.
* “Get Started” button.
* Light illustrations.

**Actions:**

* Tap → Exam Selection Page.

---

## **3.2 Exam Selection Page**

Shows two main sections:

### **Section 1: Standard Exams (RAG Mode)**

* WAEC
* NECO
* JAMB
* GCE
* GRE
* IELTS
* include other national exams for country like Ghana, Kenya, Uganda etc.

### **Section 2: Custom Exam Prep**

* Custom (Select Subject + Topics)
* Upload Notes

Tap → Continue to respective flow.

---

# **4. STANDARD EXAM MODE FLOW (RAG)**

This mode uses indexed past questions.

## **4.1 Subject Selection Modal**

When user selects an exam type:

* Show subject list.
* Search bar.
* Continue.

---

## **4.2 Session Setup Page**

Show:

* Selected Exam
* Selected Subject
* Choose number of questions
* Mode:

  * **Practice Mode** → Feedback after every question.
  * **Exam Simulation Mode** → Timer, no feedback until end.

Button: **Start Exam**.

---

## **4.3 Question Screen (Standard Exam Mode)**

**Elements:**

* Question Card (MCQ or Theory)
* Options (if MCQ)
* Textbox (if Theory)
* Buttons:

  * Submit Answer
  * Explain Like I'm 10
  * Teach Me This Topic
  * Next

**Logic:**

* Fetch question from RAG index.
* Submit → AI evaluates answer.
* Provide explanation.

---

## **4.4 Summary Page**

Shows:

* Total Score
* Weak Topics
* Strengths
* AI Suggestions
* Button: **Practice These Topics in Custom Mode**

---

# **5. CUSTOM EXAM PREP FLOW (NO RAG)**

Two pathways.

---

## **5.1 Method Selection Page**

Two large buttons:

* **Upload Notes**
* **Select Subject & Topics**

---

## **5.2 Custom → Subject Selection**

Identical to standard mode.

---

## **5.3 Custom → Topic Selection**

User typed in topics in a text input box field (comma-separated).

---

## **5.4 Custom → Difficulty + Quick AI Suggestions**

Shows:

* Topics selected
* Difficulty selection
* AI-generated quick pointers:

  * Core areas to focus
  * Why important
  * Challenges students face

Button: **Start Questions**.

---

## **5.5 Custom → Question Session**

LLM generates questions based on topics.

**Elements:**

* Question Card
* Submit
* Explain Like I'm 10
* Teach Me This Topic

**Logic:**

* Track performance.
* Auto-adjust difficulty (Adaptive Learning Mode).

---

# **6. UPLOAD NOTES FLOW**

---

## **6.1 Upload Page**

Elements:

* Upload PDF/DOCX/Text
* Show uploaded file name
* Process Notes button

**Logic:**

* Send file to backend
* Extract text (OCR if needed)
* Embed & store in temp vector DB (optional phase)
* Generate summary

---

## **6.2 Note Summary Page**

Shows:

* Summary
* 5-10 key points
* Likely exam areas
* Common pitfalls

Button: **Start Practice**.

---

## **6.3 Question Session (Note-Based)**

Questions generated only from user’s note.

---

## **6.4 Summary Page**

Same as others, plus:

* Reference sections from note.

---

# **7. Extra Features Implementation**

## **7.1 Adaptive Learning Mode**

Logic:

* If student gets 70%+ in 3 questions → increase difficulty.
* If student misses 3 in a row → reduce difficulty.
* AI tracks weak subtopics.
* AI reinforces weak topics.

---

## **7.2 Exam Simulation Mode**

Features:

* Timer
* Strict non-feedback mode
* Auto submit when time expires
* Score after completion.

---

## **7.3 Explain Like I'm 10**

Every question has an **ELI10** button.
This sends the question and answer choice to an LLM with a simplified prompt.

---

## **7.4 Teach Me This Topic**

This gives:

* Definitions
* Examples
* Visual explanations (text-based)
* Key formulas
* Mnemonics

---

#

---

# **9. PROMPT SETUP**

### **A. Question Generation Prompt**

* Uses subject, topics, difficulty.

### **B. Answer Evaluation Prompt**

* Compares student answer.

### **C. ELI10 Prompt**

* Simplifies explanation.

### **D. Teach Prompt**

* Provides full teaching mode output.

---

# **10. LOGIC FLOW (DETAILED)**

## **Flow Example: Custom Prep → Subject + Topics**

1. Student selects subject.
2. Student selects topics.
3. App calls AI with QUICK SUGGESTION PROMPT.
4. Student taps Start.
5. App requests 10 questions using QUESTION GEN PROMPT.
6. Student answers.
7. For each answer:

   * Send question + student answer → EVALUATION PROMPT.
   * Display explanation.
8. Final summary is generated.
9. Save session in Firestore.

---

## **Flow Example: Upload Notes**

1. User uploads PDF.
2. Cloud function extracts text.
3. AI summarizes.
4. App shows summary.
5. Student taps Start.
6. App requests questions based on extracted text.
7. Normal Q&A flow begins.

---

# **11. DEVELOPER NOTES**

* All prompts stored in Firestore for dynamic updates.
* Model configuration stored in Firestore to switch providers.
* Sessions saved to reduce token usage.
* App retrieves existing sessions for history.
* Image uploads processed via OCR (Google Vision).

---

# **12. Conclusion**

This documentation gives the full structure for developers to implement the Exam Prep AI module end-to-end, covering:

* UI + UX
* Full logic
* Adaptive learning
* Note-upload path
* Standard exam path
* Prompts
* Database models
* All extra features

This is ready for frontend, backend, and AI engineers to begin implementation.
