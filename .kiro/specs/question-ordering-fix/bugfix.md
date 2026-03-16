# Bugfix Requirements Document

## Introduction

This document specifies the requirements for fixing the question ordering bug in the exam prep module. When administrators upload past questions via JSON file in the admin panel, questions are being scattered (not maintaining their original order) and potentially truncated. This breaks sequential question sets like "use the passage to answer questions 1-10" where maintaining order is critical for exam functionality.

The bug has high severity as it makes past papers unusable for practice and confuses students with out-of-order questions, particularly affecting comprehension passages with multiple related questions.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN questions are uploaded via JSON file THEN the system stores them without preserving the question_number field from the source data

1.2 WHEN questions are queried from Firestore in the admin panel THEN the system returns them in arbitrary order without any orderBy clause

1.3 WHEN questions are displayed in the admin view THEN the system shows them scattered rather than in their original sequential order

1.4 WHEN sequential question sets (e.g., passage-based questions 1-10) are uploaded THEN the system separates the passage from its related questions

1.5 WHEN questions are fetched for user practice mode THEN the system may return them in inconsistent order across different sessions

1.6 WHEN JSON data is uploaded THEN the system does not validate for required fields (question_text, options, correct_answer) allowing incomplete or truncated data to be saved

### Expected Behavior (Correct)

2.1 WHEN questions are uploaded via JSON file THEN the system SHALL preserve and store the question_number field from the source data

2.2 WHEN questions are queried from Firestore in the admin panel THEN the system SHALL order them by question_number in ascending order

2.3 WHEN questions are displayed in the admin view THEN the system SHALL show them in sequential order (1, 2, 3, etc.) matching the original JSON file

2.4 WHEN sequential question sets (e.g., passage-based questions 1-10) are uploaded THEN the system SHALL keep the passage and related questions together in correct order

2.5 WHEN questions are fetched for user practice mode THEN the system SHALL return them in consistent sequential order based on question_number

2.6 WHEN JSON data is uploaded THEN the system SHALL validate that all required fields are present and reject incomplete data before saving to Firestore

### Unchanged Behavior (Regression Prevention)

3.1 WHEN questions are uploaded with valid data THEN the system SHALL CONTINUE TO save them to the correct Firestore collection path (past_questions/{examType}/{subject})

3.2 WHEN questions include metadata fields (year, type, created_at) THEN the system SHALL CONTINUE TO preserve and store these fields correctly

3.3 WHEN questions contain images, sub-questions, or passages THEN the system SHALL CONTINUE TO store these complex data structures without modification

3.4 WHEN the admin applies filters (year, subject, exam type) THEN the system SHALL CONTINUE TO filter questions correctly

3.5 WHEN questions are deleted or edited individually THEN the system SHALL CONTINUE TO perform these operations without affecting other questions

3.6 WHEN the limit of 100 questions per query is applied THEN the system SHALL CONTINUE TO respect this limit while maintaining order

3.7 WHEN both MCQ and Theory question types are uploaded THEN the system SHALL CONTINUE TO handle both types correctly
