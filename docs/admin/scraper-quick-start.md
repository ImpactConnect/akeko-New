# Scraper Quick Start Guide

## Installation

Install required Python packages:

```bash
pip install requests beautifulsoup4
```

## Running the Scraper

### For MCQ Questions

```bash
python scrapper_enhanced.py
```

**You'll be prompted for:**
1. Subject (e.g., `biology`, `english-language`)
2. Exam Type (`jamb`, `waec`, `neco`)
3. Exam Year (e.g., `2020`)
4. Question Type (`obj` for MCQ)
5. Max Pages (e.g., `10`)

**Example:**
```
Subject: biology
Exam Type: jamb
Exam Year: 2020
Question Type: obj
Maximum pages: 5
```

**Output:** `biology_jamb_2020_obj.json`

### For Theory Questions

```bash
python scrapper_theory_enhanced.py
```

**You'll be prompted for:**
1. Subject (e.g., `chemistry`, `biology`)
2. Exam Type (`waec`, `neco`)
3. Exam Year (e.g., `2020`)
4. Max Pages (e.g., `3`)

**Example:**
```
Subject: chemistry
Exam Type: waec
Exam Year: 2020
Maximum pages: 3
```

**Output:** `chemistry_waec_2020_theory.json`

## What Gets Extracted

### MCQ Questions

Each question includes:
- `question_number` - Question number
- `question_text` - The actual question
- `instruction` - Instructional text (if present)
- `image_url` - Image URL (if present)
- `options` - Array of answer options
- `type` - "MCQ"
- `year` - Exam year

### Theory Questions

Each question includes:
- `question_number` - Question number
- `instruction` - Instructional text (if present)
- `passage` - Context/passage text (if present)
- `questions` - Array of sub-questions (parts a, b, c, etc.)
- `type` - "Theory"
- `year` - Exam year

## Instruction Field Detection

The scraper automatically detects instruction text using patterns like:

- "The diagram above..."
- "The figure below..."
- "Given the equation..."
- "Study the diagram..."
- "Use the information..."
- "...study it and answer this question"

If no instruction pattern is found, the field is omitted (backward compatible).

## Upload to Akeko+

After scraping:

1. Open Akeko+ Admin Panel
2. Go to Exam Prep → Manage Questions
3. Click "Bulk Upload Questions"
4. Select your generated JSON file
5. The system will automatically process instruction fields

## Common Subjects

- `biology`
- `chemistry`
- `physics`
- `mathematics`
- `english-language`
- `geography`
- `economics`
- `government`
- `literature-in-english`
- `commerce`
- `agricultural-science`
- `christian-religious-knowledge-crk`
- `islamic-religious-knowledge-irk`

## Tips

1. Start with fewer pages (e.g., 2-3) to test before scraping all pages
2. Check the sample output to verify instruction extraction is working
3. The scraper respects rate limits (0.8s delay between pages)
4. Generated filenames follow pattern: `{subject}_{exam_type}_{year}_{type}.json`
