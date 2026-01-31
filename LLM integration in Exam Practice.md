On the exam practise page, Here’s how you shape the whole answering flow so it actually helps students learn, not just guess. I’ll keep it simple and human, but still structured for real development.

---

## 1. Two Ways the AI Can Mark Answers

The system can work in two clear modes:

### **A. Practice Mode (feedback after each question)**

This is the best for learning.
Flow:

1. Student selects an answer
2. App sends:

   * exam type or custom mode
   * question info
   * selected answer
   * correct option (if available) or “let LLM decide”
3. AI responds instantly with:

   * Correct or wrong
   * Short explanation
   * One example to make it easier
   * Tip on how to avoid the mistake next time

This helps the student learn faster because they see mistakes early.

### **B. Exam Mode (feedback after finishing all questions)**

This builds confidence under pressure.
Flow:

1. Student answers all questions
2. No hints, no help, no EL10, no teach me
3. At the end:

   * AI scores all answers
   * Shows detailed feedback for each question
   * Gives strength and weakness summary
   * Shows recommended topics to revise
   * Suggests "Study this in Tutor Mode"

This mode feels like a real WAEC or JAMB test.

---

## 2. How EL10 (Explain Like I’m 10) Works

This sits on the question screen and works before or after an answer.

### If clicked before answering:

AI gives a simple explanation of the topic to help the student understand before choosing.

It should explain in a calm, simple way. Example:
“Think of photosynthesis like a plant cooking its own food with sunlight.”

### If clicked after answering:

AI explains the specific question in 10-year old language.

This is helpful when the student got the answer wrong and needs a softer breakdown.

---

## 3. How “Teach Me This Topic” Works

This is deeper than EL10.
Use it when the student feels lost or wants proper teaching.

Flow:

1. Student taps “teach me this”
2. AI uses:

   * question topic
   * subject
   * level
3. AI generates:

   * Step by step teaching
   * Definitions
   * Real life examples
   * A recap
   * 3–5 mini practice questions

This makes the AI act like a real tutor.

---

## 4. Should AI Show Feedback Instantly or After Finishing All Questions?

Both are needed for different learning styles.

### When instant feedback is better:

* Student is learning new topic
* Student wants help
* Practice mode feels natural
* Helps fix mistakes early

### When end-of-session feedback is better:

* Student is practicing WAEC or JAMB style
* Student wants exam pressure
* Timer mode
* Realistic evaluation

### What I suggest:

Let the student pick:

* Practice mode → feedback each question
* Exam mode → feedback at the end only

This makes the feature flexible and user friendly.

---

## 5. How AI Knows What to Explain or Teach

Each question document should store:

* subject
* topic
* subtopic (optional)
* level
* question
* possible answers

Then when the student clicks:

* EL10 → AI gets “topic” + “question”
* Teach me this → AI gets “topic” + “subject” + “level”
* Why am I wrong → AI gets “question” + “chosen answer”

This gives the model enough context.

---

## 6. Complete Suggested Flow for a Student

Here’s the smoothest learning cycle:

### 1. Student opens a question

Sees:

* question
* options
* timer (if exam mode)

### 2. Student chooses answer

If practice mode → instant feedback:

* correct or wrong
* simple explanation
* learning point

If exam mode → store answer silently.

### 3. Student taps EL10 or Teach Me This Topic (optional)

AI explains concept or teaches deeper.

### 4. Student moves to next question

### 5. End of exam

AI gives:

* score
* breakdown per topic
* weak areas
* suggested tutor sessions
* suggested custom prep topics
* option to retry wrong ones only

This blends exam prep with learning.

---

