# Implementation Tasks

## Task 1: Add Validation to Bulk Upload JSON Dialog

### Description
Enhance the bulk upload dialog in the admin panel to validate JSON data before uploading to Firestore. This prevents incomplete or malformed questions from being saved.

### Subtasks
- [ ] 1.1 Add validation logic to check for required fields (question_text, correct_answer)
- [ ] 1.2 Add MCQ-specific validation (options array with at least 2 items)
- [ ] 1.3 Collect all validation errors and display them in a dialog
- [ ] 1.4 Add helper text showing required fields in the upload dialog
- [ ] 1.5 Test validation with various invalid JSON inputs

### Files to Modify
- `lib/admin/exam_prep/manage_questions_view.dart` (lines 145-220)

### Acceptance Criteria
- Validation catches missing question_text
- Validation catches missing correct_answer
- Validation catches MCQ without options
- All errors are displayed clearly to admin
- Valid JSON passes validation and uploads successfully

---

## Task 2: Preserve and Auto-Assign question_number Field

### Description
Ensure every question has a question_number field. Preserve it from JSON if present, otherwise auto-assign based on position in the array.

### Subtasks
- [ ] 2.1 Check if question_number exists in JSON item
- [ ] 2.2 If present, preserve the value (convert string to int if needed)
- [ ] 2.3 If missing, auto-assign based on array index (i + 1)
- [ ] 2.4 Add comment explaining the logic
- [ ] 2.5 Test with JSON containing question_number
- [ ] 2.6 Test with JSON missing question_number
- [ ] 2.7 Test with mixed JSON (some with, some without)

### Files to Modify
- `lib/admin/exam_prep/manage_questions_view.dart` (lines 175-195)

### Acceptance Criteria
- Questions with question_number in JSON retain their numbers
- Questions without question_number get auto-assigned sequential numbers
- question_number is always stored as an integer
- No questions are saved without a question_number

---

## Task 3: Add orderBy to Admin Questions Query

### Description
Add `.orderBy('question_number')` to the Firestore query in the admin panel so questions display in sequential order.

### Subtasks
- [ ] 3.1 Add `.orderBy('question_number')` after collection reference
- [ ] 3.2 Test query in admin panel
- [ ] 3.3 Handle Firestore index creation error (if shown)
- [ ] 3.4 Verify questions display in correct order
- [ ] 3.5 Test with year filter applied
- [ ] 3.6 Test with type filter applied
- [ ] 3.7 Test with both filters applied

### Files to Modify
- `lib/admin/exam_prep/manage_questions_view.dart` (lines 461-470)

### Acceptance Criteria
- Questions display in order 1, 2, 3, etc. in admin view
- Order is maintained when filters are applied
- Firestore indexes are created (automatically or manually)
- No performance degradation

---

## Task 4: Create Firestore Composite Indexes

### Description
Create the necessary Firestore composite indexes to support queries with both filters and orderBy.

### Subtasks
- [ ] 4.1 Create index for (year, question_number)
- [ ] 4.2 Create index for (type, question_number)
- [ ] 4.3 Create index for (year, type, question_number)
- [ ] 4.4 Wait for index creation to complete (24-48 hours)
- [ ] 4.5 Verify indexes are active in Firebase Console
- [ ] 4.6 Test queries with each index

### Files to Create/Modify
- `firestore.indexes.json` (if using manual index definition)
- Firebase Console (for automatic index creation)

### Acceptance Criteria
- All three composite indexes are created
- Indexes show as "Enabled" in Firebase Console
- Queries with filters and orderBy work without errors
- Query performance is acceptable

---

## Task 5: Update Cloud Function fetchExamQuestions

### Description
Update the backend cloud function to order questions by question_number before returning them to the user app.

### Subtasks
- [ ] 5.1 Add `.orderBy('question_number')` to Firestore query
- [ ] 5.2 Add in-memory sort as backup (in case index isn't ready)
- [ ] 5.3 Handle cases where question_number might be null/undefined
- [ ] 5.4 Test function locally
- [ ] 5.5 Deploy to Firebase
- [ ] 5.6 Test from user app
- [ ] 5.7 Monitor cloud function logs for errors

### Files to Modify
- Backend cloud function: `functions/src/fetchExamQuestions.js` (or similar)

### Acceptance Criteria
- Cloud function returns questions in sequential order
- Function handles missing question_number gracefully
- User app receives questions in correct order
- No errors in cloud function logs

---

## Task 6: Create Data Migration Script

### Description
Create a script or admin tool to migrate existing questions that don't have a question_number field.

### Subtasks
- [ ] 6.1 Create migration function in admin panel or as standalone script
- [ ] 6.2 Query all questions without question_number
- [ ] 6.3 Group questions by exam_type, subject, and year
- [ ] 6.4 Sort by created_at timestamp (best guess at original order)
- [ ] 6.5 Assign sequential question_number values
- [ ] 6.6 Update documents in batches (400 per batch)
- [ ] 6.7 Add logging to track migration progress
- [ ] 6.8 Test on development database first
- [ ] 6.9 Backup production database before running
- [ ] 6.10 Run migration on production database

### Files to Create
- `lib/admin/exam_prep/migrate_question_numbers.dart` (new file)
- Or add as method in `lib/services/exam_prep_service.dart`

### Acceptance Criteria
- All existing questions have question_number field
- Questions are numbered sequentially within each year/subject
- No data loss during migration
- Migration can be run multiple times safely (idempotent)

---

## Task 7: Add Success Feedback to Bulk Upload

### Description
Improve user feedback after successful bulk upload to show that questions were uploaded in order.

### Subtasks
- [ ] 7.1 Change success message to include checkmark emoji
- [ ] 7.2 Change SnackBar background color to green for success
- [ ] 7.3 Show number of questions uploaded
- [ ] 7.4 Add brief delay before closing dialog (so user sees success message)

### Files to Modify
- `lib/admin/exam_prep/manage_questions_view.dart` (lines 200-210)

### Acceptance Criteria
- Success message is clear and positive
- Admin knows exactly how many questions were uploaded
- Green background indicates success visually

---

## Task 8: Integration Testing

### Description
Perform comprehensive integration testing to verify the fix works end-to-end.

### Subtasks
- [ ] 8.1 Test: Upload 50 questions numbered 1-50, verify order in admin view
- [ ] 8.2 Test: Upload passage-based questions (Q1-10), verify they stay together
- [ ] 8.3 Test: Filter by year, verify order is maintained
- [ ] 8.4 Test: Filter by type, verify order is maintained
- [ ] 8.5 Test: Upload JSON without question_number, verify auto-assignment
- [ ] 8.6 Test: Upload invalid JSON, verify validation errors
- [ ] 8.7 Test: Fetch questions in user app, verify order matches admin
- [ ] 8.8 Test: Practice mode with ordered questions
- [ ] 8.9 Test: Questions with images, sub-questions, passages
- [ ] 8.10 Test: Both MCQ and Theory questions

### Acceptance Criteria
- All test scenarios pass
- No regressions in existing functionality
- Questions maintain order throughout the system
- No data truncation or loss

---

## Task 9: Documentation Update

### Description
Update documentation to reflect the new validation requirements and question_number field.

### Subtasks
- [ ] 9.1 Document required JSON format for bulk upload
- [ ] 9.2 Document question_number field (optional but recommended)
- [ ] 9.3 Document validation rules
- [ ] 9.4 Add example JSON files
- [ ] 9.5 Update admin user guide

### Files to Create/Modify
- `docs/admin/bulk-upload-format.md` (new file)
- Or update existing admin documentation

### Acceptance Criteria
- Admins know the correct JSON format
- Validation rules are clearly documented
- Example JSON files are provided
- Documentation is easy to understand

---

## Task 10: Deployment and Monitoring

### Description
Deploy the fix to production and monitor for any issues.

### Subtasks
- [ ] 10.1 Deploy cloud function updates
- [ ] 10.2 Verify Firestore indexes are active
- [ ] 10.3 Deploy Flutter app updates (admin panel)
- [ ] 10.4 Run data migration script
- [ ] 10.5 Test with real past papers in production
- [ ] 10.6 Monitor error logs for 48 hours
- [ ] 10.7 Collect admin feedback
- [ ] 10.8 Monitor user reports
- [ ] 10.9 Fix any edge cases discovered
- [ ] 10.10 Mark bug as resolved

### Acceptance Criteria
- All components deployed successfully
- No errors in production logs
- Admins report questions are in correct order
- Users report improved exam experience
- Bug is verified as fixed
