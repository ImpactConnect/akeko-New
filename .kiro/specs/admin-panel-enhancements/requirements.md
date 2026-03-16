# Requirements Document

## Introduction

This document specifies requirements for enhancing the Akeko exam prep admin panel. The system manages exam questions for multiple subjects, years, and exam types (JAMB, WAEC, NECO, etc.) using Firebase/Firestore backend and Flutter frontend. These enhancements focus on improving admin productivity, data quality, accountability, and insights through features like question preview, audit logging, bulk operations, analytics, and versioning.

## Glossary

- **Admin_Panel**: The Flutter-based administrative interface for managing exam questions
- **Question**: An exam question entity with text, options, correct answer, metadata (year, subject, type)
- **Question_Preview_System**: Feature allowing admins to test questions before publishing
- **Audit_Logger**: System component that records all admin actions with timestamps and user IDs
- **Bulk_Operations_Manager**: Component handling multi-question operations (edit, delete, move)
- **Validation_Engine**: Component that validates question data and provides error messages
- **Analytics_Dashboard**: Interface displaying question usage statistics and performance metrics
- **Pagination_System**: Component managing efficient loading of large question datasets
- **Version_Control_System**: Component tracking question changes over time
- **Template_Manager**: Component managing reusable question templates
- **Duplicate_Detector**: Component identifying duplicate questions
- **Export_Manager**: Component handling data export to CSV and JSON formats
- **Firestore**: Cloud NoSQL database storing question data
- **Published_Status**: Boolean flag indicating if a question is live for students
- **Draft_Status**: Status indicating a question is not yet published
- **Admin_User**: User with administrative privileges to manage questions
- **Super_Admin**: User with elevated privileges including audit log access
- **Student**: End user who accesses published questions for practice

## Requirements

### Requirement 1: Question Preview and Testing

**User Story:** As an admin, I want to preview and test questions before publishing, so that I can catch errors and ensure quality before students see them.

#### Acceptance Criteria

1. WHEN an admin creates or edits a question, THE Admin_Panel SHALL provide a preview mode option
2. WHEN preview mode is activated, THE Question_Preview_System SHALL render the question exactly as students will see it
3. WHEN in preview mode, THE Question_Preview_System SHALL allow the admin to select answers and see immediate feedback
4. THE Admin_Panel SHALL maintain a draft status for unpublished questions
5. WHEN a question has draft status, THE Admin_Panel SHALL prevent students from accessing it
6. WHEN an admin is satisfied with a question, THE Admin_Panel SHALL provide a publish action to change status from draft to published
7. WHEN a question is published, THE Admin_Panel SHALL update the published_status field to true with a timestamp
8. THE Question_Preview_System SHALL display all question components including text, images, options, and explanations

### Requirement 2: Comprehensive Audit Logging

**User Story:** As a super admin, I want to see who made changes and when, so that I can ensure accountability and track system usage.

#### Acceptance Criteria

1. WHEN any admin performs a create, update, or delete operation on a question, THE Audit_Logger SHALL record the action
2. THE Audit_Logger SHALL capture user ID, action type, timestamp, affected question ID, and changed fields
3. WHEN an admin performs a bulk operation, THE Audit_Logger SHALL record each individual question change
4. THE Audit_Logger SHALL store audit logs in a dedicated Firestore collection with appropriate indexes
5. WHEN a super admin requests audit logs, THE Admin_Panel SHALL display logs with filtering by date, user, and action type
6. THE Admin_Panel SHALL provide an audit log viewer interface accessible only to super admins
7. WHEN displaying audit logs, THE Admin_Panel SHALL show human-readable descriptions of changes
8. THE Audit_Logger SHALL record login and logout events for admin users
9. IF an audit log write fails, THEN THE Admin_Panel SHALL log the error but allow the operation to proceed

### Requirement 3: Bulk Operations for Questions

**User Story:** As an admin, I want to bulk edit, delete, or move multiple questions at once, so that I can manage large datasets efficiently.

#### Acceptance Criteria

1. THE Admin_Panel SHALL provide checkboxes for selecting multiple questions in the question list
2. WHEN questions are selected, THE Admin_Panel SHALL display a bulk actions toolbar
3. THE Bulk_Operations_Manager SHALL support bulk delete with confirmation dialog showing count of selected questions
4. THE Bulk_Operations_Manager SHALL support bulk edit for common fields (year, topic, status)
5. WHEN bulk editing, THE Admin_Panel SHALL show a form with fields that will be applied to all selected questions
6. THE Bulk_Operations_Manager SHALL support moving questions between subjects or exam types
7. WHEN performing bulk operations, THE Bulk_Operations_Manager SHALL use Firestore batch writes for atomicity
8. WHEN a bulk operation completes, THE Admin_Panel SHALL display a success message with the count of affected questions
9. IF a bulk operation fails partially, THEN THE Admin_Panel SHALL report which questions succeeded and which failed
10. THE Bulk_Operations_Manager SHALL limit bulk operations to 500 questions per batch for performance

### Requirement 4: Enhanced Validation and Error Messages

**User Story:** As an admin, I want clear error messages and validation, so that I know exactly what went wrong and how to fix it.

#### Acceptance Criteria

1. WHEN an admin submits a question form, THE Validation_Engine SHALL validate all required fields before submission
2. THE Validation_Engine SHALL check that MCQ questions have at least 2 options and at most 6 options
3. THE Validation_Engine SHALL verify that the correct_answer field matches one of the provided options for MCQ questions
4. WHEN validation fails, THE Admin_Panel SHALL display specific error messages next to the problematic fields
5. THE Validation_Engine SHALL validate that question_number is a positive integer
6. THE Validation_Engine SHALL check for duplicate question_numbers within the same subject and year
7. WHEN an image URL is provided, THE Validation_Engine SHALL verify the URL is accessible
8. THE Admin_Panel SHALL display validation errors in a clear, actionable format with suggestions for fixes
9. WHEN bulk uploading JSON, THE Validation_Engine SHALL validate all questions before any are saved
10. IF bulk upload validation fails, THEN THE Admin_Panel SHALL display a detailed error report listing all validation issues by question number

### Requirement 5: Question Analytics Dashboard

**User Story:** As a super admin, I want analytics on question usage and performance, so that I can improve content quality and identify problem areas.

#### Acceptance Criteria

1. THE Analytics_Dashboard SHALL display total question count by exam type, subject, and year
2. THE Analytics_Dashboard SHALL show question usage statistics including view count and attempt count per question
3. WHEN a student views or attempts a question, THE Admin_Panel SHALL increment the appropriate counter
4. THE Analytics_Dashboard SHALL calculate and display average difficulty based on student success rates
5. THE Analytics_Dashboard SHALL identify questions with unusually low success rates (below 30%)
6. THE Analytics_Dashboard SHALL identify questions with unusually high success rates (above 95%)
7. THE Analytics_Dashboard SHALL provide filtering by date range, exam type, and subject
8. THE Analytics_Dashboard SHALL display trend charts showing question additions over time
9. THE Analytics_Dashboard SHALL show top-performing and worst-performing questions by success rate
10. THE Analytics_Dashboard SHALL export analytics data to CSV format

### Requirement 6: Pagination for Large Datasets

**User Story:** As an admin, I want pagination when viewing thousands of questions, so that the app remains fast and responsive.

#### Acceptance Criteria

1. WHEN displaying question lists, THE Pagination_System SHALL load questions in pages of 50 items
2. THE Admin_Panel SHALL display pagination controls showing current page, total pages, and navigation buttons
3. THE Pagination_System SHALL use Firestore query cursors for efficient pagination
4. WHEN an admin navigates to a new page, THE Pagination_System SHALL load only the questions for that page
5. THE Admin_Panel SHALL display a loading indicator while fetching paginated data
6. THE Pagination_System SHALL maintain filter and sort settings across page navigation
7. THE Admin_Panel SHALL provide a "jump to page" input for quick navigation
8. THE Pagination_System SHALL cache recently viewed pages for faster back navigation
9. WHEN the total question count changes, THE Pagination_System SHALL update the page count accordingly
10. THE Admin_Panel SHALL display the total count of questions matching current filters

### Requirement 7: Question Versioning and History

**User Story:** As an admin, I want to track question changes over time, so that I can revert mistakes and understand question evolution.

#### Acceptance Criteria

1. WHEN a question is updated, THE Version_Control_System SHALL create a version snapshot before applying changes
2. THE Version_Control_System SHALL store version snapshots in a dedicated Firestore subcollection under each question
3. THE Version_Control_System SHALL record version number, timestamp, user ID, and complete question data for each version
4. THE Admin_Panel SHALL provide a version history viewer showing all versions of a question
5. WHEN viewing version history, THE Admin_Panel SHALL display a diff view highlighting changes between versions
6. THE Admin_Panel SHALL provide a revert action to restore a previous version
7. WHEN reverting to a previous version, THE Version_Control_System SHALL create a new version entry (not delete current)
8. THE Version_Control_System SHALL limit version history to the most recent 20 versions per question
9. WHEN a question is deleted, THE Version_Control_System SHALL retain version history for 90 days
10. THE Admin_Panel SHALL display the last modified timestamp and user on the question card

### Requirement 8: Question Templates

**User Story:** As an admin, I want reusable templates for common question types, so that I can create similar questions faster.

#### Acceptance Criteria

1. THE Template_Manager SHALL allow admins to save a question as a template
2. WHEN saving a template, THE Admin_Panel SHALL prompt for a template name and description
3. THE Template_Manager SHALL store templates in a dedicated Firestore collection
4. THE Admin_Panel SHALL provide a template library interface showing all available templates
5. WHEN creating a new question, THE Admin_Panel SHALL offer an option to start from a template
6. WHEN a template is selected, THE Admin_Panel SHALL pre-fill the question form with template data
7. THE Template_Manager SHALL support templates for MCQ and Theory question types
8. THE Admin_Panel SHALL allow editing and deleting templates
9. THE Template_Manager SHALL associate templates with specific exam types and subjects
10. WHEN displaying templates, THE Admin_Panel SHALL show preview of template content

### Requirement 9: Duplicate Detection

**User Story:** As an admin, I want to detect duplicate questions, so that I don't accidentally upload the same question twice.

#### Acceptance Criteria

1. WHEN an admin creates or uploads a question, THE Duplicate_Detector SHALL check for potential duplicates
2. THE Duplicate_Detector SHALL compare question text using fuzzy matching with 85% similarity threshold
3. WHEN a potential duplicate is found, THE Admin_Panel SHALL display a warning with the similar question
4. THE Admin_Panel SHALL allow the admin to proceed with saving, cancel, or view the duplicate question
5. THE Duplicate_Detector SHALL check duplicates within the same subject and exam type only
6. WHEN bulk uploading, THE Duplicate_Detector SHALL check each question and report all duplicates before saving
7. THE Duplicate_Detector SHALL ignore differences in whitespace and punctuation when comparing
8. THE Admin_Panel SHALL provide a duplicate finder tool to scan existing questions
9. WHEN running duplicate finder, THE Admin_Panel SHALL display groups of similar questions for review
10. THE Duplicate_Detector SHALL use Firestore full-text search or Algolia for efficient duplicate detection

### Requirement 10: Data Export Functionality

**User Story:** As an admin, I want to export questions to CSV or JSON, so that I can backup data or share it externally.

#### Acceptance Criteria

1. THE Admin_Panel SHALL provide an export button in the question management interface
2. WHEN export is triggered, THE Admin_Panel SHALL prompt for format selection (CSV or JSON)
3. THE Export_Manager SHALL support exporting filtered question sets based on current filters
4. WHEN exporting to CSV, THE Export_Manager SHALL include columns for all question fields
5. WHEN exporting to JSON, THE Export_Manager SHALL use the same format as bulk upload for round-trip compatibility
6. THE Export_Manager SHALL handle large exports by streaming data to avoid memory issues
7. WHEN export completes, THE Admin_Panel SHALL trigger a file download with appropriate filename
8. THE Export_Manager SHALL include metadata in exports (export date, filter criteria, total count)
9. THE Admin_Panel SHALL provide an option to export all questions or only selected questions
10. THE Export_Manager SHALL log export operations in the audit log with user ID and timestamp
