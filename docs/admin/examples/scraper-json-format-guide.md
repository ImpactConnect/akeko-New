# Scraper JSON Format Guide

## MCQ Questions Format

### Simple MCQ (No Instruction, No Image)

```json
{
  "question_number": 1,
  "question_text": "A plant which grows on another plant without apparent harm to the host plant is called",
  "options": [
    "A. a parasite",
    "B. an epiphyte",
    "C. a saprophyte",
    "D. a predator",
    "E. a hermaphrodite"
  ],
  "type": "MCQ",
  "year": "2020"
}
```

### MCQ with Instruction (Equation-Based)

```json
{
  "question_number": 2,
  "instruction": "Given the equation: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ (Under sunlight & Chlorophyll).",
  "question_text": "The process represented by the above equation is?",
  "options": [
    "A. protein synthesis",
    "B. respiration",
    "C. photosynthesis",
    "D. transpiration",
    "E. translocation"
  ],
  "type": "MCQ",
  "year": "2020"
}
```

### MCQ with Instruction + Image (Diagram-Based)

```json
{
  "question_number": 3,
  "instruction": "The diagram above is an illustration of some parts of a mammalian ear. Study it and answer this question.",
  "question_text": "Which part is responsible for balance?",
  "image_url": "https://myschool.ng/images/ear-diagram-2020.png",
  "options": [
    "A. I",
    "B. II",
    "C. III",
    "D. IV",
    "E. V"
  ],
  "type": "MCQ",
  "year": "2020"
}
```

### MCQ with Instruction + Image (Graph-Based)

```json
{
  "question_number": 4,
  "instruction": "The graph below shows population growth over time.",
  "question_text": "What is the population in year 5?",
  "image_url": "https://myschool.ng/images/population-graph-2020.png",
  "options": [
    "A. 100",
    "B. 200",
    "C. 300",
    "D. 400",
    "E. 500"
  ],
  "type": "MCQ",
  "year": "2020"
}
```

## Theory Questions Format

### Theory with Instruction + Passage

```json
{
  "question_number": 1,
  "instruction": "The experimental setup shown above was used to investigate photosynthesis.",
  "passage": "In this experiment, a plant was placed in a sealed container with a light source. The amount of oxygen produced was measured over time.",
  "questions": [
    {
      "part": "a",
      "text": "What is the purpose of this experiment?"
    },
    {
      "part": "b",
      "text": "Why is oxygen produced during photosynthesis?"
    },
    {
      "part": "c",
      "text": "How would the results differ if the plant was placed in darkness?"
    }
  ],
  "type": "Theory",
  "year": "2020"
}
```

### Theory with Instruction + Chemical Equation

```json
{
  "question_number": 2,
  "instruction": "Study the chemical equation below carefully.",
  "passage": "2H₂ + O₂ → 2H₂O (This reaction occurs when hydrogen burns in oxygen)",
  "questions": [
    {
      "part": "a",
      "text": "Balance the chemical equation and identify the products."
    },
    {
      "part": "b",
      "text": "What type of reaction is this?"
    },
    {
      "part": "c",
      "text": "Calculate the mass of water produced if 4g of hydrogen reacts with oxygen."
    },
    {
      "part": "d",
      "text": "Explain why this reaction is exothermic."
    }
  ],
  "type": "Theory",
  "year": "2020"
}
```

### Theory Without Instruction (Just Passage)

```json
{
  "question_number": 3,
  "passage": "The human circulatory system consists of the heart, blood vessels, and blood. The heart pumps blood through arteries to all parts of the body.",
  "questions": [
    {
      "part": "a",
      "text": "Describe the structure of the heart."
    },
    {
      "part": "b",
      "text": "Explain the difference between arteries and veins."
    },
    {
      "part": "c",
      "text": "What is the function of red blood cells?"
    }
  ],
  "type": "Theory",
  "year": "2020"
}
```

### Theory with Instruction + Table Data

```json
{
  "question_number": 4,
  "instruction": "The table below shows the results of an experiment on enzyme activity at different temperatures.",
  "passage": "Temperature (°C) | Enzyme Activity (%) | 10 | 20 | 20 | 45 | 30 | 80 | 40 | 95 | 50 | 90 | 60 | 40 | 70 | 10",
  "questions": [
    {
      "part": "a",
      "text": "At what temperature is enzyme activity highest?"
    },
    {
      "part": "b",
      "text": "Explain why enzyme activity decreases at very high temperatures."
    },
    {
      "part": "c",
      "text": "What is the optimal temperature for this enzyme?"
    }
  ],
  "type": "Theory",
  "year": "2020"
}
```

## Field Definitions

### MCQ Questions

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `question_number` | Integer | Yes | Question number (1, 2, 3, etc.) |
| `question_text` | String | Yes | The actual question text |
| `instruction` | String | No | Instructional text (diagram, equation, etc.) |
| `image_url` | String | No | URL to question image |
| `options` | Array | Yes | Array of answer options (A, B, C, D, E) |
| `type` | String | Yes | Always "MCQ" for multiple choice |
| `year` | String | Yes | Exam year (e.g., "2020") |

### Theory Questions

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `question_number` | Integer | Yes | Question number (1, 2, 3, etc.) |
| `instruction` | String | No | Instructional text (diagram, equation, table, etc.) |
| `passage` | String | No | Context/passage text or experimental setup |
| `questions` | Array | Yes | Array of sub-questions (parts a, b, c, etc.) |
| `type` | String | Yes | Always "Theory" for theory questions |
| `year` | String | Yes | Exam year (e.g., "2020") |

### Sub-Question (Theory Only)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `part` | String | Yes | Part letter (a, b, c, d, e) |
| `text` | String | Yes | The sub-question text |

## Complete File Structure

### MCQ File (biology_jamb_2020_obj.json)

```json
[
  {
    "question_number": 1,
    "question_text": "Question text here",
    "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4", "E. Option 5"],
    "type": "MCQ",
    "year": "2020"
  },
  {
    "question_number": 2,
    "instruction": "Instruction text here",
    "question_text": "Question text here",
    "image_url": "https://example.com/image.png",
    "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4", "E. Option 5"],
    "type": "MCQ",
    "year": "2020"
  }
]
```

### Theory File (chemistry_waec_2020_theory.json)

```json
[
  {
    "question_number": 1,
    "instruction": "Instruction text here",
    "passage": "Passage or context text here",
    "questions": [
      {
        "part": "a",
        "text": "Sub-question a"
      },
      {
        "part": "b",
        "text": "Sub-question b"
      }
    ],
    "type": "Theory",
    "year": "2020"
  }
]
```

## Key Points

1. **Instruction Field**: Only included if detected by scraper (optional)
2. **Image URL**: Only included if image exists (optional)
3. **Passage Field**: Only included for theory questions (optional)
4. **Options**: Always array of strings for MCQ
5. **Questions**: Always array of objects with "part" and "text" for theory
6. **Type**: Always "MCQ" or "Theory"
7. **Year**: Always string format (e.g., "2020" not 2020)

## Backward Compatibility

- Questions without `instruction` field work fine
- Questions without `image_url` field work fine
- Questions without `passage` field work fine
- All optional fields are omitted if not present
