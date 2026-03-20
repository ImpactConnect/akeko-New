# Bulk Upload JSON Format Guide

## Overview

This guide explains the correct JSON format for bulk uploading exam questions through the admin panel. Following this format ensures questions are uploaded correctly and maintain their sequential order.

## Required Fields

Every question must include these fields:

- `question_text` (string, required): The main question text
- `correct_answer` (string, required): The correct answer
- `options` (array, required for MCQ): Array of answer options (minimum 2 items)

## Optional but Recommended Fields

- `question_number` (integer, optional): Sequential number for the question
  - If provided, the system will preserve this number
  - If omitted, the system will auto-assign sequential numbers (1, 2, 3...)
  - Recommended for maintaining specific question order

## Additional Optional Fields

- `year` (string): Exam year (e.g., "2014", "2015")
- `type` (string): Question type ("MCQ" or "Theory")
- `passage` (string): Reading passage for passage-based questions
- `image_url` (string): URL to question image
- `instruction` (string): **NEW** - Instructional text that appears between the image and question (e.g., "The diagram above is an illustration of some parts of a mammalian ear. Study it and answer this question.")
- `context` (string): Alternative field name for instruction text
- `explanation` (string): Explanation of the correct answer
- `sub_questions` (array): Array of sub-questions for multi-part questions
- `difficulty` (string): Difficulty level ("Easy", "Medium", "Hard")
- `topic` (string): Topic or chapter name

## Validation Rules

The system validates the following before upload:

1. `question_text` must not be empty
2. `correct_answer` must not be empty
3. For MCQ questions, `options` array must have at least 2 items
4. All items in the JSON array must be valid objects

If validation fails, you'll see a detailed error dialog listing all issues.

## Example: Basic MCQ Questions

```json
[
  {
    "question_number": 1,
    "question_text": "What is the capital of Nigeria?",
    "options": ["Lagos", "Abuja", "Kano", "Port Harcourt"],
    "correct_answer": "Abuja",
    "type": "MCQ",
    "year": "2014"
  },
  {
    "question_number": 2,
    "question_text": "Which of the following is a prime number?",
    "options": ["4", "6", "7", "8"],
    "correct_answer": "7",
    "type": "MCQ",
    "year": "2014"
  }
]
```

## Example: Questions Without question_number (Auto-Assignment)

```json
[
  {
    "question_text": "Define photosynthesis.",
    "correct_answer": "The process by which plants convert light energy into chemical energy",
    "type": "Theory",
    "year": "2015"
  },
  {
    "question_text": "Explain Newton's first law of motion.",
    "correct_answer": "An object at rest stays at rest and an object in motion stays in motion unless acted upon by an external force",
    "type": "Theory",
    "year": "2015"
  }
]
```

The system will automatically assign question_number as 1 and 2.

## Example: Passage-Based Questions

```json
[
  {
    "question_number": 1,
    "passage": "The Industrial Revolution began in Britain in the late 18th century. It marked a major turning point in history, transforming economies from agrarian to industrial.",
    "question_text": "When did the Industrial Revolution begin?",
    "options": ["Early 17th century", "Late 18th century", "Early 19th century", "Late 19th century"],
    "correct_answer": "Late 18th century",
    "type": "MCQ",
    "year": "2016"
  },
  {
    "question_number": 2,
    "passage": "The Industrial Revolution began in Britain in the late 18th century. It marked a major turning point in history, transforming economies from agrarian to industrial.",
    "question_text": "What type of economy existed before the Industrial Revolution?",
    "options": ["Industrial", "Agrarian", "Service-based", "Digital"],
    "correct_answer": "Agrarian",
    "type": "MCQ",
    "year": "2016"
  }
]
```

## Example: Questions with Images

```json
[
  {
    "question_number": 1,
    "question_text": "Identify the structure labeled X in the diagram.",
    "image_url": "https://example.com/biology-diagram.png",
    "options": ["Nucleus", "Mitochondria", "Cell membrane", "Ribosome"],
    "correct_answer": "Mitochondria",
    "type": "MCQ",
    "year": "2017"
  }
]
```

## Example: Questions with Images and Instructions

```json
[
  {
    "question_number": 1,
    "image_url": "https://example.com/mammalian-ear-diagram.png",
    "instruction": "The diagram above is an illustration of some parts of a mammalian ear. Study it and answer this question.",
    "question_text": "Which part is responsible for balance?",
    "options": ["I", "II", "III", "IV"],
    "correct_answer": "III",
    "type": "MCQ",
    "year": "2020",
    "explanation": "The semicircular canals (part III) are responsible for maintaining balance."
  },
  {
    "question_number": 2,
    "image_url": "https://example.com/plant-cell-diagram.png",
    "instruction": "Study the diagram of a plant cell above carefully.",
    "question_text": "What is the function of the structure labeled Y?",
    "options": ["Photosynthesis", "Respiration", "Protein synthesis", "Cell division"],
    "correct_answer": "Photosynthesis",
    "type": "MCQ",
    "year": "2020"
  }
]
```

**Note**: The `instruction` field is optional and only displays when present. It appears in a highlighted box between the image and the question text. This is useful for diagram-based questions that need context.

## Example: Multi-Part Questions

```json
[
  {
    "question_number": 1,
    "question_text": "Answer the following questions about the water cycle:",
    "sub_questions": [
      {
        "text": "What is evaporation?",
        "answer": "The process of water changing from liquid to gas"
      },
      {
        "text": "What is condensation?",
        "answer": "The process of water vapor changing to liquid"
      }
    ],
    "type": "Theory",
    "year": "2018"
  }
]
```

## Best Practices

1. **Always include question_number for sequential questions**: This ensures passage-based questions (e.g., "Use the passage to answer questions 1-10") stay together in order.

2. **Use consistent formatting**: Keep your JSON properly formatted and indented for readability.

3. **Validate before upload**: Use a JSON validator to check for syntax errors before uploading.

4. **Test with small batches first**: Upload 5-10 questions first to verify the format works correctly.

5. **Keep backups**: Save your JSON files before uploading in case you need to make corrections.

6. **Group related questions**: For passage-based or multi-part questions, keep them together in the JSON array with sequential question_numbers.

## Common Errors and Solutions

### Error: "Missing question_text"
**Solution**: Ensure every question has a non-empty `question_text` field.

### Error: "MCQ must have at least 2 options"
**Solution**: Add at least 2 items to the `options` array for MCQ questions.

### Error: "Missing correct_answer"
**Solution**: Ensure every question has a non-empty `correct_answer` field.

### Error: "Item X is not a valid object"
**Solution**: Check that your JSON is properly formatted with curly braces `{}` for each question.

## Upload Process

1. Navigate to the "Manage Questions" tab in the admin panel
2. Click "Bulk Upload (JSON)" button
3. Paste your JSON array into the text field
4. Click "Upload"
5. If validation passes, questions will be uploaded
6. If validation fails, review the error messages and fix your JSON

## After Upload

- Questions will appear in the admin view in sequential order (by question_number)
- You can filter by year or type while maintaining the order
- Questions will be available to users in the same sequential order
- Use the "Migrate Question Numbers" button if you need to fix ordering for existing questions

## Comprehensive Example

For a complete example showing all question types (simple MCQ, MCQ with images, MCQ with instructions, passage-based, theory, multi-part theory), see:
- `docs/admin/examples/comprehensive-sample-questions.json`

This file demonstrates:
- Questions without any special fields (simple MCQ)
- Questions with images and instruction text
- Questions with passages (comprehension)
- Theory questions with sub-questions
- Questions using different instruction field names (instruction, context, instruction_text)

## Field Name Normalization

The system automatically normalizes instruction field names during bulk upload:
- `context` → converted to `instruction`
- `instruction_text` → converted to `instruction`
- `instruction` → kept as is

This means you can use any of these field names in your JSON, and they will all be stored as `instruction` in the database.

## Need Help?

If you encounter issues with bulk upload:
1. Check this guide for the correct format
2. Validate your JSON syntax using an online JSON validator
3. Test with a small sample (2-3 questions) first
4. Review the comprehensive example file for reference
5. Contact technical support if problems persist
