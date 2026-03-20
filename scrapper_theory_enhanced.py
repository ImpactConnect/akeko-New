import requests
from bs4 import BeautifulSoup
import json
import time
import re

HEADERS = {
    "User-Agent": "Mozilla/5.0"
}


def extract_instruction_from_passage(passage_text):
    """
    Extract instruction from passage if it exists.
    
    Some passages start with instructional text like:
    - "The diagram above shows..."
    - "Study the following experiment..."
    - "The table below contains..."
    
    Returns: (instruction, remaining_passage) tuple
    """
    instruction_patterns = [
        r'^((?:The diagram|The figure|The graph|The table|The chart|Study the|Use the|Given the|The equation|The experimental setup|Refer to)[^.?!]+[.?!])\s*(.+)$',
    ]
    
    for pattern in instruction_patterns:
        match = re.match(pattern, passage_text, re.IGNORECASE | re.DOTALL)
        if match:
            instruction = match.group(1).strip()
            remaining = match.group(2).strip()
            return instruction, remaining
    
    return None, passage_text


def scrape_theory_questions(subject, exam_type, exam_year, max_pages):
    """
    Scrape theory questions from myschool.ng
    
    Args:
        subject: Subject name (e.g., 'chemistry', 'biology', 'physics')
        exam_type: Exam type (e.g., 'waec', 'neco')
        exam_year: Year (e.g., 2020, 2021, 2022)
        max_pages: Maximum number of pages to scrape
    """
    collected = []
    base_url = f"https://myschool.ng/classroom/{subject}"

    for page in range(1, max_pages + 1):
        url = f"{base_url}?exam_type={exam_type}&exam_year={exam_year}&type=theory&page={page}"
        print(f"Scraping page {page}/{max_pages}: {url}")

        try:
            res = requests.get(url, headers=HEADERS, timeout=15)
            soup = BeautifulSoup(res.text, "html.parser")

            main = soup.select_one("section#page_content_container")
            if not main:
                continue

            text = main.get_text("\n", strip=True)

            # Split by question numbers
            blocks = re.split(r"\n(?=\d+\n)", text)

            for block in blocks:
                lines = [l.strip() for l in block.split("\n") if l.strip()]
                if not lines:
                    continue

                # First line must be question number
                if not lines[0].isdigit():
                    continue

                q_no = int(lines[0])
                full_text = " ".join(lines[1:])

                # Must contain parts (a), (b), etc.
                if "(a)" not in full_text.lower():
                    continue

                # Extract passage (text before first part)
                passage = full_text.split("(a)")[0].strip()
                
                # Try to extract instruction from passage
                instruction, remaining_passage = extract_instruction_from_passage(passage)

                # Extract sub-questions
                parts = []
                for m in re.finditer(r"\(([a-e])\)\s*([^()]+)", full_text, re.I):
                    parts.append({
                        "part": m.group(1).lower(),
                        "text": m.group(2).strip()
                    })

                if not parts:
                    continue

                # Build question object
                question_obj = {
                    "question_number": q_no,
                    "type": "Theory",
                    "year": str(exam_year),
                    "questions": parts
                }

                # Add optional fields
                if instruction:
                    question_obj["instruction"] = instruction
                
                if remaining_passage:
                    question_obj["passage"] = remaining_passage
                elif passage and not instruction:
                    question_obj["passage"] = passage

                # Check for images (theory questions rarely have them on this site)
                # But we'll keep the field structure consistent
                question_obj["media_url"] = None

                collected.append(question_obj)

            time.sleep(0.8)

        except Exception as e:
            print(f"Error scraping page {page}: {e}")
            continue

    return collected


if __name__ == "__main__":
    print("="*60)
    print("MYSCHOOL.NG THEORY QUESTION SCRAPER")
    print("="*60)
    
    # Get user input
    print("\nEnter scraping parameters:")
    print("-" * 60)
    
    subject = input("Subject (e.g., chemistry, biology, physics): ").strip()
    exam_type = input("Exam Type (waec, neco): ").strip().lower()
    exam_year = input("Exam Year (e.g., 2020, 2021, 2022): ").strip()
    max_pages = input("Maximum pages to scrape (e.g., 3): ").strip()
    
    # Validate inputs
    if not all([subject, exam_type, exam_year, max_pages]):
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
    print(f"  Type: THEORY")
    print(f"  Max Pages: {max_pages}")
    print("="*60 + "\n")
    
    # Scrape questions
    data = scrape_theory_questions(subject, exam_type, exam_year, max_pages)

    if not data:
        print(f"\n❌ No theory questions found!")
        exit(1)

    # Generate filename
    filename = f"{subject}_{exam_type}_{exam_year}_theory.json"
    
    with open(filename, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"\n{'='*60}")
    print(f"✓ SUCCESS: Saved {len(data)} questions → {filename}")
    print(f"{'='*60}")
    
    # Show sample of first question
    if data:
        print(f"\nSample question:")
        print(json.dumps(data[0], indent=2, ensure_ascii=False))
