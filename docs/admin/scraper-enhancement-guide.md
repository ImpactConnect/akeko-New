# Web Scraper Enhancement Guide

## Overview

The enhanced scraper now properly extracts and separates instruction fields from question text, matching the structure required by the Akeko+ exam prep system.

## Key Enhancements

### 1. Instruction Field Detection

The scraper uses pattern matching to identify and separate instruction text from the actual question:

**Instruction Indicators:**
- "The diagram above..."
- "The figure below..."
- "The graph shows..."
- "The table contains..."
- "Study the diagram..."
- "Use the information..."
- "Given the equation..."
- "The experimental setup..."
- "Refer to the diagram..."

**Ending Phrases:**
- "...study it and answer this question"
- "...answer the question below"
- "...use it to answer"

### 2. Output Format

The scraper now produces JSON that matches your app's expected structure:

**MCQ with Instruction:**
```json
{
  "question_number": 2,
  "question_text": "Which part is responsible for balance?",
  "instruction": "The diagram above is an illustration of some parts of a mammalian ear. Study it and answer this question.",
  "options": ["A. I", "B. II", "C. III", "D. IV"],
  "image_url": "https://example.com/image.png",
  "type": "MCQ",
  "year": "2020"
}
```

**Simple MCQ (No Instruction):**
```json
{
  "question_number": 1,
  "question_text": "What is the capital of Nigeria?",
  "options": ["A. Lagos", "B. Abuja", "C. Kano", "D. Port Harcourt"],
  "type": "MCQ",
  "year": "2020"
}
```

### 3. How It Works

#### Step 1: Extract Full Text
The scraper first extracts the complete text from the paragraph element containing the question.

#### Step 2: Pattern Matching
It applies regex patterns to identify instruction text:
- Checks for common instruction starters
- Checks for instruction ending phrases
- Separates instruction from question if pattern matches

#### Step 3: Build JSON Object
Creates a question object with:
- Required fields: `question_number`, `question_text`, `options`, `type`, `year`
- Optional fields: `instruction` (only if detected), `image_url` (only if image exists)

#### Step 4: Backward Compatibility
Questions without instruction text work perfectly - the `instruction` field is simply omitted.

## Usage

### MCQ Scraper

```bash
python scrapper_enhanced.py
```

The script will prompt you for:
- **Subject**: e.g., `biology`, `english-language`, `mathematics`, `physics`
- **Exam Type**: `jamb`, `waec`, or `neco`
- **Exam Year**: e.g., `2020`, `2021`, `2022`
- **Question Type**: `obj` (for MCQ)
- **Max Pages**: Number of pages to scrape (e.g., `10`)

Example interaction:
```
Enter scraping parameters:
------------------------------------------------------------
Subject (e.g., biology, english-language, mathematics): biology
Exam Type (jamb, waec, neco): jamb
Exam Year (e.g., 2020, 2021, 2022): 2020
Question Type (obj for MCQ, theory for Theory): obj
Maximum pages to scrape (e.g., 10): 5
```

Output: `biology_jamb_2020_obj.json`

### Theory Scraper

```bash
python scrapper_theory_enhanced.py
```

The script will prompt you for:
- **Subject**: e.g., `chemistry`, `biology`, `physics`
- **Exam Type**: `waec` or `neco` (theory questions are typically WAEC/NECO)
- **Exam Year**: e.g., `2020`, `2021`, `2022`
- **Max Pages**: Number of pages to scrape (e.g., `3`)

Example interaction:
```
Enter scraping parameters:
------------------------------------------------------------
Subject (e.g., chemistry, biology, physics): chemistry
Exam Type (waec, neco): waec
Exam Year (e.g., 2020, 2021, 2022): 2020
Maximum pages to scrape (e.g., 3): 3
```

Output: `chemistry_waec_2020_theory.json`

## Customization

### Subject Names

Common subject names on myschool.ng:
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
- `accounts-principles-of-accounts`
- `christian-religious-knowledge-crk`
- `islamic-religious-knowledge-irk`
- `agricultural-science`

### Exam Types

- `jamb` - Joint Admissions and Matriculation Board
- `waec` - West African Examinations Council
- `neco` - National Examinations Council

### Question Types

- `obj` - Objective (Multiple Choice Questions)
- `theory` - Theory/Essay questions

### Determining Max Pages

To find how many pages exist:
1. Visit the URL manually: `https://myschool.ng/classroom/{subject}?exam_type={type}&exam_year={year}&type={question_type}`
2. Check the pagination at the bottom
3. Use that number as your max pages input

## Pattern Recognition Examples

### Example 1: Diagram-Based Question

**Raw HTML Text:**
```
The diagram above is an illustration of some parts of a mammalian ear. Study it and answer this question. Which part is responsible for balance?
```

**Extracted:**
- `instruction`: "The diagram above is an illustration of some parts of a mammalian ear. Study it and answer this question."
- `question_text`: "Which part is responsible for balance?"

### Example 2: Equation-Based Question

**Raw HTML Text:**
```
Given the equation: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ (Under sunlight & Chlorophyll). The process represented by the above equation is?
```

**Extracted:**
- `instruction`: "Given the equation: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ (Under sunlight & Chlorophyll)."
- `question_text`: "The process represented by the above equation is?"

### Example 3: Simple Question (No Instruction)

**Raw HTML Text:**
```
What is the capital of Nigeria?
```

**Extracted:**
- `instruction`: None (field omitted from JSON)
- `question_text`: "What is the capital of Nigeria?"

## Error Handling

The enhanced scraper includes:
- Try-catch blocks for network errors
- Validation checks for required elements
- Graceful skipping of malformed questions
- Timeout handling (15 seconds per request)
- Rate limiting (0.8 second delay between pages)

## Output Validation

After scraping, verify the output:

1. Check that questions with diagrams have `instruction` field
2. Check that simple questions don't have `instruction` field
3. Verify `image_url` is present when images exist
4. Ensure all questions have required fields: `question_number`, `question_text`, `options`, `type`, `year`

## Integration with Akeko+

The scraped JSON files can be directly uploaded to your admin panel using the bulk upload feature:

1. Run the scraper to generate JSON files
2. Open Akeko+ admin panel
3. Navigate to Exam Prep → Manage Questions
4. Click "Bulk Upload Questions"
5. Select the generated JSON file
6. System will automatically handle instruction fields

## Troubleshooting

### Issue: No instruction detected for diagram questions

**Solution:** Add more patterns to `extract_instruction_and_question()` function based on the specific phrasing used on the website.

### Issue: Instruction and question not separated correctly

**Solution:** Review the regex patterns and adjust the splitting logic. You may need to add more specific patterns for your subject area.

### Issue: Images not downloading

**Solution:** Check the `urljoin()` logic and ensure the base URL is correct. Some images may use relative paths.

## Future Enhancements

Potential improvements:
- Add support for passage-based questions
- Extract correct answers (requires clicking "View Answer" links)
- Handle multi-part theory questions better
- Add image downloading capability
- Support for more exam types (NECO, GCE, etc.)
