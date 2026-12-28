# Bulk Upload JSON Format Guide (Answer-Key-Free, Context-First Standard)

## Overview

Akeko+ uses a **Context-First, Answer-Key-Free** exam ingestion architecture:
- **No `correct_answer` is required when uploading questions.** The Akeko+ Multimodal AI Examiner dynamically determines the right answer and grades student selections using the full question context (diagrams, tables, equations, passages, cloze gaps, and preceding chained questions).
- Both **Tab 2 (`Bulk Upload PDF / JSON`)** and **Tab 3 (`Manage Questions -> Bulk Upload JSON`)** pass through the same unified normalizer and automatic chain linker.

## Required Fields

- **For Objective (`MCQ`) questions:**
  - `question_text` (or `question`): The question stem.
  - `options`: Array of 2 to 5 option strings (`A`–`D` or `A`–`E`). Leading `"A. "` prefixes are automatically stripped during upload.
- **For `Theory` questions:**
  - `question_text` (or `instruction` + `sub_questions` / `questions`): Main stem and/or structured sub-parts (`1a`, `1b`, etc.).

## Context & Chain Fields (Preserved for Student UI & AI Examiner)

- `question_number` (integer, recommended): Sequential number in the paper (`1, 2, 3...`). Auto-assigned sequentially if omitted.
- `year` (string): Exam year (e.g., `"2024"`).
- `type` (string): `"MCQ"` or `"Theory"`.
- `media_url` (or `image_url`): Diagram, graph, circuit, or figure URL. External URLs are automatically re-hosted into Akeko+ Firebase Storage (`past_questions_media/`) during ingestion so diagrams never break.
- `instruction` (or `context` / `section_text`): Instructional text, GFM Markdown tables, chemical equations, or range directives (e.g., `"Use the diagram above to answer questions 11 to 13."`).
- `passage`: Shared comprehension passage, literary extract, or numbered cloze passage (e.g., containing `___16___` to `___25___`).
- `sub_questions` (or scraper `questions: [{ "part": "a", "text": "..." }]`): Array of structured Theory sub-questions (`{ "label": "1a", "text": "...", "media_url": null, "max_marks": 5 }`).
- `topic` (string, optional): Specific curriculum topic (auto-detected by AI if omitted).
- `correct_answer` & `explanation` (optional): Never required on upload; leave blank/omit for the AI Examiner, or provide an optional letter (`"A"`–`"E"`) / marking guide override.

## Automatic Multi-Question Chain Linking

During upload, the normalizer automatically links dependent questions under a shared `stimulus_id` (`stimuli/items/{stimulusId}`) whenever:
1. An instruction or passage specifies a range such as `"Use the diagram/table/passage above to answer questions 11 - 14"`.
2. Multiple questions in the same year share an identical `passage` or `media_url`.
3. Question `N` references `"the diagram above"`, `"the table above"`, `"the reaction above"`, or `"in question N-1"` immediately after a context-bearing question.

All chained siblings stay grouped together during student sessions and are evaluated together in the AI Examiner's context window.

## Example 1: Answer-Key-Free MCQ & Chained Diagram Questions

```json
[
  {
    "question_number": 1,
    "question_text": "Multiply $3.4 \\times 10^{-5}$ by $7.1 \\times 10^{8}$ and leave the answer in standard form.",
    "options": [
      "$2.414 \\times 10^{2}$",
      "$2.414 \\times 10^{3}$",
      "$2.414 \\times 10^{4}$",
      "$2.414 \\times 10^{5}$"
    ],
    "type": "MCQ",
    "year": "2024"
  },
  {
    "question_number": 2,
    "image_url": "https://firebasestorage.googleapis.com/.../mammalian-ear.png",
    "instruction": "The diagram above illustrates parts of a mammalian ear. Use it to answer questions 2 and 3.",
    "question_text": "Which labelled part is responsible for maintaining balance?",
    "options": ["I", "II", "III", "IV"],
    "type": "MCQ",
    "year": "2024"
  },
  {
    "question_number": 3,
    "question_text": "Ossicles are found in the region labelled",
    "options": ["I", "II", "III", "IV"],
    "type": "MCQ",
    "year": "2024"
  }
]
```

## Example 2: Data Table Chain (Physics / Chemistry / Economics)

```json
[
  {
    "question_number": 10,
    "instruction": "Use the experimental data table below to answer questions 10 and 11.\n\n| Temperature (°C) | 10 | 20 | 30 | 40 | 50 | 60 |\n| :--- | :---: | :---: | :---: | :---: | :---: | :---: |\n| Enzyme Activity (%) | 20 | 45 | 80 | 95 | 70 | 15 |",
    "question_text": "At what temperature is enzyme activity optimal?",
    "options": ["20°C", "30°C", "40°C", "50°C"],
    "type": "MCQ",
    "year": "2023"
  },
  {
    "question_number": 11,
    "question_text": "The sharp drop in enzyme activity between 40°C and 60°C is caused by",
    "options": ["activation", "denaturation", "competitive inhibition", "hydrolysis"],
    "type": "MCQ",
    "year": "2023"
  }
]
```

## Example 3: Multi-Part Theory Question

```json
[
  {
    "question_number": 1,
    "instruction": "Consider the reversible reaction: $N_{2(g)} + 3H_{2(g)} \\rightleftharpoons 2NH_{3(g)} \\quad \\Delta H = -92\\text{ kJ mol}^{-1}$",
    "question_text": "Answer the following questions on chemical equilibrium:",
    "sub_questions": [
      { "label": "1a", "text": "Name the industrial process represented by the equation above.", "max_marks": 2 },
      { "label": "1b", "text": "State two conditions that favour a high yield of ammonia in the reaction above.", "max_marks": 4 },
      { "label": "1c", "text": "Calculate the volume of ammonia produced from $15\\text{ dm}^3$ of nitrogen at s.t.p.", "max_marks": 4 }
    ],
    "type": "Theory",
    "year": "2024"
  }
]
```
