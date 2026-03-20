# import requests
# from bs4 import BeautifulSoup
# import json
# import time
# from urllib.parse import urljoin
#
# HEADERS = {
#     "User-Agent": "Mozilla/5.0"
# }
#
# def scrape_questions(start_url):
#     questions = []
#     current_url = start_url
#
#     while current_url:
#         print("Scraping:", current_url)
#         res = requests.get(current_url, headers=HEADERS, timeout=15)
#         soup = BeautifulSoup(res.text, "html.parser")
#
#         for block in soup.select("div.media"):
#             badge = block.select_one("span.badge")
#             body = block.select_one("div.media-body")
#             options_ul = body.select_one("ul") if body else None
#
#             if not badge or not body or not options_ul:
#                 continue
#
#             # question text
#             q_p = body.find("p")
#             if not q_p:
#                 continue
#
#             question_text = q_p.get_text(strip=True)
#
#             # options
#             options = []
#             for li in options_ul.select("li"):
#                 options.append(li.get_text(strip=True))
#
#             # image (optional)
#             img = body.find("img")
#             media_url = None
#             if img and img.get("src"):
#                 media_url = urljoin(current_url, img["src"])
#
#             questions.append({
#                 "question": question_text,
#                 "options": options,
#                 "media_url": media_url
#             })
#
#         # pagination
#         active = soup.select_one("ul.pagination li.active")
#         if active:
#             next_li = active.find_next_sibling("li")
#             if next_li and next_li.find("a", href=True):
#                 current_url = urljoin(current_url, next_li.find("a")["href"])
#                 time.sleep(1)
#                 continue
#
#         break
#
#     return questions
#
#
# if __name__ == "__main__":
#     start_url = "https://myschool.ng/classroom/islamic-religious-knowledge-irk?exam_type=waec&exam_year=2020&type=obj&page=1"
#     data = scrape_questions(start_url)
#
#     with open("Irs-2020.json", "w", encoding="utf-8") as f:
#         json.dump(data, f, indent=2, ensure_ascii=False)
# print("Saved", len(data), "questions")
#

# MULTIPLE CHOICE CODEBASE

import requests
from bs4 import BeautifulSoup
import json
import time
from urllib.parse import urljoin
import re

HEADERS = {
    "User-Agent": "Mozilla/5.0"
}

BASE_URL = "https://myschool.ng/classroom/english-language"
YEARS = range(2025, 2013, -1)   # 2025 → 2014
PAGES = range(1, 12)            # page 1 → 11


def extract_instruction_and_question(full_text):
    """
    Separate instruction text from the actual question.
    Returns: (instruction, question) tuple
    """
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
        r'^(Refer to [^.?!]+[.?!])\s*(.+)$',
        r'^(.+(?:study it and answer (?:this|the) question|answer (?:this|the) question below|use it to answer)[^.?!]*[.?!])\s*(.+)$',
    ]
    
    for pattern in instruction_patterns:
        match = re.match(pattern, full_text, re.IGNORECASE | re.DOTALL)
        if match:
            return match.group(1).strip(), match.group(2).strip()
    
    return None, full_text


def scrape_questions(year):
    questions = []
    skipped_count = 0

    for page in PAGES:
        url = f"{BASE_URL}?exam_type=jamb&exam_year={year}&type=obj&page={page}"
        print("Scraping:", url)
        # exam_type = waec & exam_year = 2024 & type = obj & page = 2
        res = requests.get(url, headers=HEADERS, timeout=15)
        soup = BeautifulSoup(res.text, "html.parser")

        blocks = soup.select("div.media")
        print(f"  Found {len(blocks)} question blocks on page {page}")

        for block in blocks:
            badge = block.select_one("span.badge")
            body = block.select_one("div.media-body")
            
            if not badge or not body:
                skipped_count += 1
                continue

            # Extract question number
            q_number = badge.get_text(strip=True)

            # Get question text
            q_p = body.find("p")
            if not q_p:
                skipped_count += 1
                continue

            # Get full text and separate instruction from question
            full_text = q_p.get_text(strip=True)
            instruction, question_text = extract_instruction_and_question(full_text)

            # Extract options - try multiple selectors
            options = []
            options_ul = body.select_one("ul")
            
            if options_ul:
                for li in options_ul.select("li"):
                    options.append(li.get_text(strip=True))
            else:
                # Try alternative: look for all list items directly
                for li in body.select("li"):
                    options.append(li.get_text(strip=True))
            
            # Skip if no options found
            if not options:
                skipped_count += 1
                continue

            # Extract image
            img = body.find("img")
            media_url = None
            if img and img.get("src"):
                media_url = urljoin(url, img["src"])

            # Build question object
            question_obj = {
                "question_number": int(q_number) if q_number.isdigit() else len(questions) + 1,
                "question_text": question_text,
                "options": options,
                "type": "MCQ",
                "year": str(year)
            }
            
            # Add optional fields only if they exist
            if instruction:
                question_obj["instruction"] = instruction
            
            if media_url:
                question_obj["image_url"] = media_url
            
            questions.append(question_obj)

        time.sleep(0.8)

    if skipped_count > 0:
        print(f"  ⚠ Skipped {skipped_count} questions (missing required elements)")

    return questions


if __name__ == "__main__":

    for year in YEARS:
        print(f"\n=== SCRAPING YEAR {year} ===")

        data = scrape_questions(year)

        if not data:
            print(f"No questions found for {year}")
            continue

        filename = f"eng_jamb_{year}.json"
        with open(filename, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

        print(f"Saved {len(data)} questions → {filename}")
        
        # Show stats
        with_instruction = sum(1 for q in data if "instruction" in q)
        with_image = sum(1 for q in data if "image_url" in q)
        print(f"  - Questions with instruction: {with_instruction}")
        print(f"  - Questions with images: {with_image}")

#THEORY

import requests
from bs4 import BeautifulSoup
import json
import time
import re

HEADERS = {
    "User-Agent": "Mozilla/5.0"
}

BASE_URL = "https://myschool.ng/classroom/chemistry"
YEARS = range(2024, 2014, -1)
PAGES = range(1, 4)


def extract_instruction_from_passage(passage_text):
    """
    Extract instruction from passage if it exists.
    Returns: (instruction, remaining_passage) tuple
    """
    instruction_patterns = [
        r'^((?:The diagram|The figure|The graph|The table|The chart|Study the|Use the|Given the|The equation|The experimental setup|Refer to)[^.?!]+[.?!])\s*(.+)$',
    ]
    
    for pattern in instruction_patterns:
        match = re.match(pattern, passage_text, re.IGNORECASE | re.DOTALL)
        if match:
            return match.group(1).strip(), match.group(2).strip()
    
    return None, passage_text


def scrape_theory_questions(year):
    collected = []

    for page in PAGES:
        url = f"{BASE_URL}?exam_type=waec&exam_year={year}&type=theory&page={page}"
        print("Scraping:", url)

        res = requests.get(url, headers=HEADERS, timeout=15)
        soup = BeautifulSoup(res.text, "html.parser")

        main = soup.select_one("section#page_content_container")
        if not main:
            continue

        text = main.get_text("\n", strip=True)

        # split by question numbers
        blocks = re.split(r"\n(?=\d+\n)", text)

        for block in blocks:
            lines = [l.strip() for l in block.split("\n") if l.strip()]
            if not lines:
                continue

            # first line must be question number
            if not lines[0].isdigit():
                continue

            q_no = int(lines[0])

            full_text = " ".join(lines[1:])

            # must contain parts
            if "(a)" not in full_text.lower():
                continue

            # passage = text before (a)
            passage = full_text.split("(a)")[0].strip()
            
            # Try to extract instruction from passage
            instruction, remaining_passage = extract_instruction_from_passage(passage)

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
                "year": str(year),
                "questions": parts
            }
            
            # Add optional fields
            if instruction:
                question_obj["instruction"] = instruction
            
            if remaining_passage:
                question_obj["passage"] = remaining_passage
            elif passage and not instruction:
                question_obj["passage"] = passage
            
            question_obj["media_url"] = None

            collected.append(question_obj)

        time.sleep(0.8)

    return collected


if __name__ == "__main__":

    for year in YEARS:
        print(f"\n=== SCRAPING THEORY QUESTIONS {year} ===")

        data = scrape_theory_questions(year)

        if not data:
            print(f"No theory questions for {year}")
            continue

        filename = f"chem_theory_{year}.json"
        with open(filename, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

        print(f"Saved {len(data)} questions → {filename}")
