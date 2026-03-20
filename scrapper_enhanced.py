import requests
from bs4 import BeautifulSoup
import json
import time
from urllib.parse import urljoin
import re

HEADERS = {
    "User-Agent": "Mozilla/5.0"
}


def extract_instruction_and_question(full_text):
    """
    Separate instruction text from the actual question.
    
    Instruction patterns:
    - "The diagram above..."
    - "The figure below..."
    - "Study the diagram..."
    - "Use the information..."
    - "Given the equation..."
    - Text ending with phrases like "Study it and answer this question"
    
    Returns: (instruction, question) tuple
    """
    # Common instruction indicators
    instruction_patterns = [
        r'^(The diagram above[^.?!]+[.?!])\s*(.+)$',
        r'^(The figure below[^.?!]+[.?!])\s*(.+)$',
        r'^(The graph [^.?!]+[.?!])\s*(.+)$',
        r'^(The table [^.?!]+[.?!])\s*(.+)$',
        r'^(The chart [^.?!]+[.?!])\s*(.+)$',
        r'^(Study the [^.?!]+[.?!])\s*(.+)$',
        r'^(Use the [^.?!]+[.?!])\s*(.+)$',
        r'^(Given the [^.?!]+[.?!])\s*(.+)$',
        r'^(The equation [^.?!]+[.?!])\s*(.+)$',
        r'^(The experimental setup [^.?!]+[.?!])\s*(.+)$',
        r'^(The passage [^.?!]+[.?!])\s*(.+)$',
        r'^(Refer to [^.?!]+[.?!])\s*(.+)$',
        r'^(In the [^.?!]+[.?!])\s*(.+)$',
    ]
    
    # Try each pattern
    for pattern in instruction_patterns:
        match = re.match(pattern, full_text, re.IGNORECASE | re.DOTALL)
        if match:
            instruction = match.group(1).strip()
            question = match.group(2).strip()
            return instruction, question
    
    # Check for instruction ending with common phrases
    ending_patterns = [
        r'^(.+(?:study it and answer (?:this|the) question|answer (?:this|the) question below|use it to answer)[^.?!]*[.?!])\s*(.+)$',
    ]
    
    for pattern in ending_patterns:
        match = re.match(pattern, full_text, re.IGNORECASE | re.DOTALL)
        if match:
            instruction = match.group(1).strip()
            question = match.group(2).strip()
            return instruction, question
    
    # No instruction found - return None for instruction
    return None, full_text


def scrape_questions(subject, exam_type, exam_year, question_type, max_pages):
    """
    Scrape questions from myschool.ng
    
    Args:
        subject: Subject name (e.g., 'biology', 'english-language', 'mathematics')
        exam_type: Exam type (e.g., 'jamb', 'waec', 'neco')
        exam_year: Year (e.g., 2020, 2021, 2022)
        question_type: Question type ('obj' for MCQ, 'theory' for Theory)
        max_pages: Maximum number of pages to scrape
    """
    questions = []
    base_url = f"https://myschool.ng/classroom/{subject}"

    for page in range(1, max_pages + 1):
        url = f"{base_url}?exam_type={exam_type}&exam_year={exam_year}&type={question_type}&page={page}"
        print(f"Scraping page {page}/{max_pages}: {url}")

        try:
            res = requests.get(url, headers=HEADERS, timeout=15)
            soup = BeautifulSoup(res.text, "html.parser")

            for block in soup.select("div.media"):
                badge = block.select_one("span.badge")
                body = block.select_one("div.media-body")
                options_ul = body.select_one("ul") if body else None

                if not badge or not body or not options_ul:
                    continue

                # Extract question number
                q_number = badge.get_text(strip=True)

                # Extract full question text
                q_p = body.find("p")
                if not q_p:
                    continue

                full_question_text = q_p.get_text(strip=True)

                # Separate instruction from question
                instruction, question_text = extract_instruction_and_question(full_question_text)

                # Extract options
                options = []
                for li in options_ul.select("li"):
                    options.append(li.get_text(strip=True))

                # Extract image (optional)
                img = body.find("img")
                image_url = None
                if img and img.get("src"):
                    image_url = urljoin(url, img["src"])

                # Build question object matching your app's format
                question_obj = {
                    "question_number": int(q_number) if q_number.isdigit() else len(questions) + 1,
                    "question_text": question_text,
                    "options": options,
                    "type": "MCQ",
                    "year": str(exam_year)
                }

                # Add optional fields only if they exist
                if instruction:
                    question_obj["instruction"] = instruction
                
                if image_url:
                    question_obj["image_url"] = image_url

                questions.append(question_obj)

            time.sleep(0.8)

        except Exception as e:
            print(f"Error scraping page {page}: {e}")
            continue

    return questions


if __name__ == "__main__":
    print("="*60)
    print("MYSCHOOL.NG QUESTION SCRAPER")
    print("="*60)
    
    # Get user input
    print("\nEnter scraping parameters:")
    print("-" * 60)
    
    subject = input("Subject (e.g., biology, english-language, mathematics): ").strip()
    exam_type = input("Exam Type (jamb, waec, neco): ").strip().lower()
    exam_year = input("Exam Year (e.g., 2020, 2021, 2022): ").strip()
    question_type = input("Question Type (obj for MCQ, theory for Theory): ").strip().lower()
    max_pages = input("Maximum pages to scrape (e.g., 10): ").strip()
    
    # Validate inputs
    if not all([subject, exam_type, exam_year, question_type, max_pages]):
        print("\n❌ Error: All fields are required!")
        exit(1)
    
    try:
        exam_year = int(exam_year)
        max_pages = int(max_pages)
    except ValueError:
        print("\n❌ Error: Year and max pages must be numbers!")
        exit(1)
    
    print("\n" + "="*60)
    print(f"Starting scrape:")
    print(f"  Subject: {subject}")
    print(f"  Exam Type: {exam_type.upper()}")
    print(f"  Year: {exam_year}")
    print(f"  Type: {question_type.upper()}")
    print(f"  Max Pages: {max_pages}")
    print("="*60 + "\n")
    
    # Scrape questions
    data = scrape_questions(subject, exam_type, exam_year, question_type, max_pages)

    if not data:
        print(f"\n❌ No questions found!")
        exit(1)

    # Generate filename
    filename = f"{subject}_{exam_type}_{exam_year}_{question_type}.json"
    
    with open(filename, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"\n{'='*60}")
    print(f"✓ SUCCESS: Saved {len(data)} questions → {filename}")
    print(f"{'='*60}")
    
    # Show sample of first question
    if data:
        print(f"\nSample question:")
        print(json.dumps(data[0], indent=2, ensure_ascii=False))
