# Akeko+ AI Career Assessment Framework

This document defines the question structure, flow, and backend design for the **AI Career Advisor** feature in Akeko+. The goal is to assess students’ academic background, interests, strengths, and aspirations to provide accurate, AI-driven career recommendations.

---

## 🎯 Purpose

To help students and tertiary learners discover suitable career paths, recommended courses, and relevant study programs using AI insights based on their responses.

---

## 🧭 Assessment Flow

1. **Introduction Screen** – Explains purpose and benefits of the assessment.
2. **Questionnaire** – Multi-section question flow (Basic Info → Strengths → Interests → Personality → Aspirations → Review).
3. **AI Processing Screen** – Displays animated loader (e.g., “Analyzing your answers…”).
4. **Result Screen** – Displays AI-generated recommendations with career matches, course suggestions, and scholarships.
5. **Save or Retake** – Allows users to save or retake assessment.

---

## 🧱 Section A — Basic Information

| # | Question                                                | Type         | Options / Input                                                              |
| - | ------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------- |
| 1 | What is your current education level?                   | Dropdown     | Secondary / University / College / Graduate                                  |
| 2 | What is your current class or level?                    | Dropdown     | JSS1–SS3 / 100L–400L / Graduate                                              |
| 3 | What is your field of study or department?              | Dropdown     | Science / Art / Commercial / Engineering / Social Science / Medical / Others |
| 4 | What course are you currently studying (if applicable)? | Text         | User input                                                                   |
| 5 | What is your current performance level (1–10)?          | Slider       | 1 (Low) → 10 (Excellent)                                                     |
| 6 | Which subjects or courses do you perform best in?       | Multi-select | E.g., Mathematics, Biology, Economics                                        |
| 7 | Which subjects or courses do you find most challenging? | Multi-select | User selection                                                               |

---

## 💪 Section B — Strengths and Skills

| #  | Question                                                      | Type          | Options / Input                                                                                   |
| -- | ------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| 8  | Which of these describes you best?                            | Multi-select  | Analytical thinker / Creative / Organized / Social / Problem-solver / Persuasive / Empathetic     |
| 9  | What are your strongest skills?                               | Multi-select  | Writing / Drawing / Speaking / Programming / Leadership / Teamwork / Research / Critical Thinking |
| 10 | How do you like to solve problems?                            | Single Choice | By analyzing data / By discussing with others / By trying ideas / By following instructions       |
| 11 | Are you comfortable with technology and computers?            | Single Choice | Yes / No / A little                                                                               |
| 12 | Do you enjoy working with numbers and logic?                  | Single Choice | Yes / No / Sometimes                                                                              |
| 13 | Do you prefer creative tasks (e.g., designing, storytelling)? | Single Choice | Yes / No / Sometimes                                                                              |

---

## 💭 Section C — Interests & Preferences

| #  | Question                                         | Type          | Options / Input                                                                           |
| -- | ------------------------------------------------ | ------------- | ----------------------------------------------------------------------------------------- |
| 14 | Which activities do you enjoy most?              | Multi-select  | Solving puzzles / Teaching / Designing / Writing / Helping / Building / Selling / Leading |
| 15 | Which type of environment do you enjoy?          | Single Choice | Office / Outdoors / Lab / Stage / Workshop / Classroom                                    |
| 16 | Do you like working with people, data, or tools? | Single Choice | People / Data / Tools / All                                                               |
| 17 | What do you value most in a career?              | Single Choice | Creativity / Stability / Helping others / Earning potential / Leadership / Recognition    |
| 18 | How do you prefer to learn new things?           | Single Choice | Visual / Reading / Practicing / Listening                                                 |
| 19 | Would you like to travel or work abroad someday? | Single Choice | Yes / No / Maybe                                                                          |

---

## 🧩 Section D — Personality & Work Style

| #  | Question                                    | Type          | Options / Input                                                   |
| -- | ------------------------------------------- | ------------- | ----------------------------------------------------------------- |
| 20 | When faced with a new project, you…         | Single Choice | Plan first / Start immediately / Wait for others / Research first |
| 21 | In a group project, what’s your usual role? | Single Choice | Leader / Planner / Helper / Presenter / Researcher                |
| 22 | Do you prefer working alone or with others? | Single Choice | Alone / In a team / Depends                                       |
| 23 | How do you handle pressure or deadlines?    | Single Choice | Stay calm / Get anxious / Seek help / Work best under pressure    |
| 24 | How often do you set personal goals?        | Single Choice | Always / Sometimes / Rarely                                       |
| 25 | What’s your biggest motivation to succeed?  | Single Choice | Family / Money / Passion / Impact / Recognition                   |

---

## 🌍 Section E — Future Aspirations

| #  | Question                                               | Type          | Options / Input                                                                                           |
| -- | ------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------- |
| 26 | What kind of job do you dream of having in the future? | Text          | Free text                                                                                                 |
| 27 | What kind of impact do you want to make?               | Text          | Free text                                                                                                 |
| 28 | Which career fields do you already admire?             | Multi-select  | Technology / Medicine / Business / Law / Design / Education / Media / Agriculture / Science / Engineering |
| 29 | Do you plan to pursue higher education abroad?         | Single Choice | Yes / No / Not sure                                                                                       |
| 30 | Do you want your career to involve entrepreneurship?   | Single Choice | Yes / No / Maybe                                                                                          |

---

## 🧠 Section F — Self-Reflection & Rating

| #  | Question                                           | Type          | Options / Input                        |
| -- | -------------------------------------------------- | ------------- | -------------------------------------- |
| 31 | Rate your creativity level (1–10).                 | Slider        | 1–10                                   |
| 32 | Rate your leadership ability (1–10).               | Slider        | 1–10                                   |
| 33 | Rate your communication skills (1–10).             | Slider        | 1–10                                   |
| 34 | Rate your problem-solving ability (1–10).          | Slider        | 1–10                                   |
| 35 | How confident are you about your career direction? | Single Choice | Very Confident / Unsure / Totally Lost |

---

## 📊 Section G — Review & Submission

* Shows all entered responses for final confirmation.
* Button: **Submit for AI Analysis**.
* On submission, answers are processed by the AI model for personalized recommendations.

---

## ⚙️ Backend Data Structure

```json
career_assessment: {
  user_id: "UID123",
  education_level: "Secondary",
  field_of_study: "Science",
  performance_level: 8,
  strengths: ["Analytical", "Teamwork"],
  interests: ["Technology", "Problem Solving"],
  personality_traits: ["Planner", "Leader"],
  aspirations: ["Work in tech", "Create solutions"],
  ratings: {
    creativity: 7,
    leadership: 8,
    communication: 6,
    problem_solving: 9
  },
  submitted_at: "2025-11-03T16:00:00Z"
}
```

---

## 🧠 Extra Features

1. **AI Chat Mode** – After receiving results, users can chat with the AI advisor to ask career-related questions.
2. **Language Mode** – AI can explain career paths in Yoruba, Igbo, or Hausa.
3. **Progress Save** – Incomplete tests can be resumed later.
4. **Gamified Badges** – Users earn badges like *Career Explorer* or *Future Leader*.
5. **Result Comparison** – Allows users to compare multiple test results over time.
6. **Mentor Match Suggestion** – Suggests verified mentors in recommended fields.
7. **Scholarship Match** – Suggests scholarships aligned with AI recommendations.

---

## 🎨 UI/UX Suggestions

* Use conversational UI style with progress indicator.
* Animated icons and illustrations to keep engagement high.
* Display real-time feedback like *“You’re almost done!”* or *“Good progress!”*.
* Blue/white theme consistent with Akeko+ global color palette.

---

## ✅ Summary

This AI Career Assessment framework forms the backbone of Akeko+’s career guidance engine. It collects educational, personal, and aspirational data to generate personalized career, course, and scholarship recommendations while ensuring an interactive and enjoyable experience.
