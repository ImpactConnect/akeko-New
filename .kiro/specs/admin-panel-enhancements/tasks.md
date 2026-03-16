# Implementation Plan: Admin Panel Enhancements

## Overview

This implementation plan covers 10 major feature enhancements for the Akeko exam prep admin panel built with Flutter and Firebase/Firestore. The features are organized by priority: high-priority features (1-5) are implemented first, followed by medium-priority features (6-10). Each task builds incrementally, with checkpoints to ensure quality and integration.

The implementation follows a service-first approach: create service layer components, then build UI widgets that consume those services, and finally integrate everything into the existing admin panel.

## Tasks

### Phase 1: Foundation and Core Services

- [x] 1. Set up enhanced data models and Firestore structure
  - Add new fields to question documents: `published`, `published_at`, `draft_status`, `view_count`, `attempt_count`, `correct_count`, `success_rate`, `version`, `last_modified_by`, `last_modified_by_email`
  - Create new Firestore collections: `audit_logs`, `question_templates`, `analytics_cache`
  - Update `firestore.indexes.json` with new composite indexes for publishing status, analytics, audit logs, and templates
  - Create data model classes: `AuditLogEntry`, `QuestionVersion`, `QuestionTemplate`, `ValidationResult`, `ValidationError`, `BulkOperationResult`
  - _Requirements: All features (foundation)_

- [ ]* 1.1 Write unit tests for data models
  - Test model serialization/deserialization
  - Test field validation in model constructors
  - _Requirements: All features (foundation)_

- [ ] 2. Implement AuditService for comprehensive logging
  - Create `lib/services/audit_service.dart`
  - Implement `logAction()` method with non-blocking error handling
  - Implement `getAuditLogs()` with filtering by date, user, action type
  - Add helper method `getHumanReadableDescription()` for audit entries
  - Integrate with Firebase Auth to capture user context
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 2.9_

- [ ]* 2.1 Write property test for audit log creation
  - **Property 6: Audit Log Creation**
  - **Validates: Requirements 2.1, 2.2, 2.8**
  - Test that all CRUD operations create audit logs with required fields
  - _Requirements: 2.1, 2.2, 2.8_

- [ ]* 2.2 Write unit tests for AuditService
  - Test log filtering by various criteria
  - Test non-blocking behavior on log failures
  - Test human-readable description generation
  - _Requirements: 2.5, 2.7, 2.9_

- [ ] 3. Implement ValidationService for enhanced validation
  - Create `lib/services/validation_service.dart`
  - Implement `validateQuestion()` with all validation rules
  - Implement field-specific validators: `validateQuestionNumber()`, `validateOptions()`, `validateCorrectAnswer()`, `validateImageUrl()`
  - Implement `checkDuplicateQuestionNumber()` with Firestore query
  - Implement `validateBulkUpload()` for batch validation
  - Return detailed `ValidationResult` with errors and suggestions
  - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10_

- [ ]* 3.1 Write property tests for validation rules
  - **Property 19: MCQ Option Count Validation**
  - **Validates: Requirements 4.2**
  - **Property 20: MCQ Correct Answer Validation**
  - **Validates: Requirements 4.3**
  - **Property 22: Question Number Validation**
  - **Validates: Requirements 4.5**
  - **Property 23: Question Number Uniqueness**
  - **Validates: Requirements 4.6**
  - _Requirements: 4.2, 4.3, 4.5, 4.6_

- [ ]* 3.2 Write unit tests for ValidationService
  - Test each validation rule with valid and invalid inputs
  - Test error message quality and suggestions
  - Test bulk validation with mixed valid/invalid questions
  - _Requirements: 4.1, 4.8, 4.9, 4.10_

- [ ] 4. Checkpoint - Verify foundation services
  - Ensure all tests pass, ask the user if questions arise.

### Phase 2: High-Priority Features (Question Preview, Audit Logging, Bulk Operations)

- [ ] 5. Implement question preview and draft status system
  - [ ] 5.1 Extend ExamPrepService with publishing methods
    - Add `publishQuestion()` method to set `published=true`, `draft_status='published'`, `published_at=timestamp`
    - Add `unpublishQuestion()` method to revert to draft status
    - Update `createQuestion()` to set default `published=false`, `draft_status='draft'`
    - Update student query methods to filter `published=true` only
    - _Requirements: 1.4, 1.5, 1.6, 1.7_
  
  - [ ]* 5.2 Write property tests for draft status
    - **Property 3: Draft Status Persistence**
    - **Validates: Requirements 1.4**
    - **Property 4: Draft Question Filtering**
    - **Validates: Requirements 1.5**
    - **Property 5: Publish State Transition**
    - **Validates: Requirements 1.6, 1.7**
    - _Requirements: 1.4, 1.5, 1.6, 1.7_
  
  - [ ] 5.3 Create QuestionPreviewDialog widget
    - Create `lib/admin/exam_prep/question_preview_dialog.dart`
    - Render question exactly as students see it (reuse student question widgets)
    - Implement answer selection and immediate feedback
    - Add "Publish" and "Save as Draft" action buttons
    - Display all question components: text, images, options, explanations
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.8_
  
  - [ ]* 5.4 Write widget tests for QuestionPreviewDialog
    - Test rendering of MCQ and Theory questions
    - Test answer selection and feedback
    - Test publish/draft actions
    - _Requirements: 1.1, 1.2, 1.3, 1.6_
  
  - [ ] 5.5 Integrate preview into ManageQuestionsView
    - Add "Preview" button to question cards
    - Add "Preview before saving" option in question form
    - Update question form to support draft/published status selection
    - _Requirements: 1.1_

- [ ] 6. Implement audit logging integration
  - [ ] 6.1 Wrap ExamPrepService CRUD operations with audit logging
    - Update `createQuestion()` to log 'create' action
    - Update `updateQuestion()` to log 'update' action with changed fields
    - Update `deleteQuestion()` to log 'delete' action
    - Use `performOperationWithAudit()` pattern for non-blocking logging
    - _Requirements: 2.1, 2.2, 2.9_
  
  - [ ] 6.2 Create AuditLogViewer widget (super admin only)
    - Create `lib/admin/exam_prep/audit_log_viewer.dart`
    - Implement role-based access control (check super_admin role)
    - Display audit logs in table format with columns: timestamp, user, action, resource, description
    - Add filter controls: date range picker, user dropdown, action type dropdown
    - Implement pagination for audit logs (50 per page)
    - _Requirements: 2.5, 2.6, 2.7_
  
  - [ ]* 6.3 Write property tests for audit logging
    - **Property 7: Bulk Operation Audit Granularity**
    - **Validates: Requirements 2.3**
    - **Property 9: Audit Log Access Control**
    - **Validates: Requirements 2.6**
    - **Property 11: Audit Logging Non-Blocking**
    - **Validates: Requirements 2.9**
    - _Requirements: 2.3, 2.6, 2.9_
  
  - [ ] 6.4 Add audit log viewer to admin navigation
    - Add "Audit Logs" menu item (visible to super admins only)
    - Navigate to AuditLogViewer screen
    - _Requirements: 2.6_

- [ ] 7. Implement bulk operations system
  - [ ] 7.1 Create BulkOperationsService
    - Create `lib/services/bulk_operations_service.dart`
    - Implement `bulkDelete()` with Firestore batch writes (max 500 per batch)
    - Implement `bulkUpdate()` for common field updates
    - Implement `bulkMove()` to move questions between subjects/exam types
    - Return `BulkOperationResult` with succeeded/failed IDs
    - Integrate with AuditService to log each operation
    - _Requirements: 3.3, 3.4, 3.6, 3.7, 3.8, 3.9, 3.10_
  
  - [ ]* 7.2 Write property tests for bulk operations
    - **Property 14: Bulk Update Application**
    - **Validates: Requirements 3.4**
    - **Property 15: Bulk Move Operation**
    - **Validates: Requirements 3.6**
    - **Property 17: Bulk Operation Partial Failure Reporting**
    - **Validates: Requirements 3.9**
    - _Requirements: 3.4, 3.6, 3.9_
  
  - [ ] 7.3 Create BulkOperationsToolbar widget
    - Create `lib/admin/exam_prep/bulk_operations_toolbar.dart`
    - Display selected count and action buttons: Delete, Edit, Move, Clear Selection
    - Show confirmation dialog for bulk delete with count
    - Show bulk edit form dialog for field updates
    - Show bulk move dialog for target selection
    - Display success/failure results after operations
    - _Requirements: 3.2, 3.3, 3.4, 3.6, 3.8, 3.9_
  
  - [ ]* 7.4 Write widget tests for BulkOperationsToolbar
    - Test toolbar visibility based on selection
    - Test confirmation dialogs
    - Test result display
    - _Requirements: 3.2, 3.3, 3.8, 3.9_
  
  - [ ] 7.5 Add multi-select to ManageQuestionsView
    - Add checkbox to each question card
    - Track selected question IDs in state
    - Show BulkOperationsToolbar when selection count > 0
    - Clear selection after bulk operations
    - _Requirements: 3.1, 3.2_

- [ ] 8. Checkpoint - Verify high-priority features
  - Ensure all tests pass, ask the user if questions arise.

### Phase 3: Analytics and Pagination

- [ ] 9. Implement analytics system
  - [ ] 9.1 Create AnalyticsService
    - Create `lib/services/analytics_service.dart`
    - Implement `incrementViewCount()` using `FieldValue.increment()`
    - Implement `recordAttempt()` to update attempt_count and correct_count
    - Implement `getQuestionStats()` with filtering by exam type, subject, year, date range
    - Implement `getTopPerformingQuestions()` and `getWorstPerformingQuestions()`
    - Implement `getQuestionCountByExamType()` and `getQuestionCountBySubject()`
    - Implement `getQuestionAdditionTrend()` for time-series data
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 5.9_
  
  - [ ]* 9.2 Write property tests for analytics
    - **Property 28: Question Count Accuracy**
    - **Validates: Requirements 5.1**
    - **Property 30: Counter Increment**
    - **Validates: Requirements 5.3**
    - **Property 31: Average Calculation Accuracy**
    - **Validates: Requirements 5.4**
    - **Property 32: Success Rate Threshold Filtering**
    - **Validates: Requirements 5.5, 5.6**
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 5.6_
  
  - [ ] 9.3 Create AnalyticsDashboard widget
    - Create `lib/admin/exam_prep/analytics_dashboard.dart`
    - Display total question counts by exam type, subject, year (cards/charts)
    - Display usage statistics: total views, attempts, average success rate
    - Display top 10 and worst 10 performing questions (tables)
    - Display trend chart for question additions over time (line chart)
    - Add filter controls: date range, exam type, subject
    - Add export to CSV button
    - _Requirements: 5.1, 5.2, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10_
  
  - [ ]* 9.4 Write widget tests for AnalyticsDashboard
    - Test data display accuracy
    - Test filtering functionality
    - Test export functionality
    - _Requirements: 5.1, 5.7, 5.10_
  
  - [ ] 9.5 Add analytics dashboard to admin navigation
    - Add "Analytics" menu item
    - Navigate to AnalyticsDashboard screen
    - _Requirements: 5.1_
  
  - [ ] 9.6 Integrate analytics tracking in student app
    - Call `incrementViewCount()` when student views a question
    - Call `recordAttempt()` when student submits an answer
    - _Requirements: 5.2, 5.3_

- [ ] 10. Implement pagination system
  - [ ] 10.1 Create PaginationController class
    - Create `lib/services/pagination_controller.dart`
    - Implement page state management: currentPage, pageSize (50), lastDocument
    - Implement `applyPagination()` to add Firestore query cursors
    - Implement `nextPage()`, `previousPage()`, `jumpToPage()` methods
    - Cache page start documents for efficient back navigation
    - _Requirements: 6.1, 6.2, 6.4, 6.6, 6.7, 6.8_
  
  - [ ]* 10.2 Write property tests for pagination
    - **Property 37: Page Size Limit**
    - **Validates: Requirements 6.1**
    - **Property 38: Page-Specific Loading**
    - **Validates: Requirements 6.4**
    - **Property 40: Filter Persistence Across Pages**
    - **Validates: Requirements 6.6**
    - _Requirements: 6.1, 6.4, 6.6_
  
  - [ ] 10.3 Integrate pagination into ManageQuestionsView
    - Replace full list loading with paginated loading
    - Add pagination controls at bottom: Previous, Page X of Y, Next, Jump to Page
    - Display total count: "Showing 1-50 of 1,234 questions"
    - Show loading indicator during page transitions
    - Maintain filter/sort state across pages
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 6.10_
  
  - [ ]* 10.4 Write widget tests for pagination
    - Test page navigation
    - Test loading indicators
    - Test filter persistence
    - _Requirements: 6.4, 6.5, 6.6_

- [ ] 11. Checkpoint - Verify analytics and pagination
  - Ensure all tests pass, ask the user if questions arise.

### Phase 4: Medium-Priority Features (Versioning, Templates, Duplicate Detection, Export)

- [ ] 12. Implement question versioning system
  - [ ] 12.1 Create VersionControlService
    - Create `lib/services/version_control_service.dart`
    - Implement `createVersion()` to snapshot question data before updates
    - Implement `getVersionHistory()` to fetch all versions from subcollection
    - Implement `revertToVersion()` to restore previous version (creates new version)
    - Implement `compareVersions()` to generate diff between two versions
    - Implement version limit enforcement (max 20 versions, delete oldest)
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.6, 7.8_
  
  - [ ]* 12.2 Write property tests for versioning
    - **Property 43: Version Creation on Update**
    - **Validates: Requirements 7.1, 7.7**
    - **Property 45: Version Data Completeness**
    - **Validates: Requirements 7.3**
    - **Property 48: Version Revert Restoration**
    - **Validates: Requirements 7.6**
    - **Property 49: Version Limit Enforcement**
    - **Validates: Requirements 7.8**
    - _Requirements: 7.1, 7.3, 7.6, 7.8_
  
  - [ ] 12.3 Integrate versioning into ExamPrepService
    - Call `createVersion()` before every `updateQuestion()` operation
    - Update question document with version number and last_modified_by fields
    - _Requirements: 7.1, 7.10_
  
  - [ ] 12.4 Create VersionHistoryViewer widget
    - Create `lib/admin/exam_prep/version_history_viewer.dart`
    - Display version list with version number, timestamp, user, change description
    - Implement diff view to highlight changes between versions
    - Add "Revert to this version" button for each version
    - Show confirmation dialog before reverting
    - _Requirements: 7.4, 7.5, 7.6_
  
  - [ ]* 12.5 Write widget tests for VersionHistoryViewer
    - Test version list display
    - Test diff view accuracy
    - Test revert functionality
    - _Requirements: 7.4, 7.5, 7.6_
  
  - [ ] 12.6 Add version history access to question cards
    - Add "Version History" button to question cards in ManageQuestionsView
    - Display last_modified_by and updated_at on question cards
    - _Requirements: 7.4, 7.10_

- [ ] 13. Implement question templates system
  - [ ] 13.1 Create TemplateService
    - Create `lib/services/template_service.dart`
    - Implement `createTemplate()` to save question as template
    - Implement `getTemplates()` with filtering by exam type, subject, question type
    - Implement `updateTemplate()` and `deleteTemplate()`
    - Implement `applyTemplate()` to return template data for form population
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 8.8, 8.9_
  
  - [ ]* 13.2 Write property tests for templates
    - **Property 52: Template Creation and Storage**
    - **Validates: Requirements 8.1, 8.3**
    - **Property 54: Template Form Population**
    - **Validates: Requirements 8.6**
    - **Property 55: Template Type Support**
    - **Validates: Requirements 8.7**
    - _Requirements: 8.1, 8.3, 8.6, 8.7_
  
  - [ ] 13.3 Create TemplateLibrary widget
    - Create `lib/admin/exam_prep/template_library.dart`
    - Display template cards with name, description, exam type, subject
    - Add filter controls for exam type, subject, question type
    - Show template preview on card click
    - Add "Use Template" button to apply template to question form
    - Add "Edit" and "Delete" actions for template management
    - _Requirements: 8.4, 8.5, 8.8, 8.10_
  
  - [ ]* 13.4 Write widget tests for TemplateLibrary
    - Test template display and filtering
    - Test template preview
    - Test template CRUD operations
    - _Requirements: 8.4, 8.8, 8.10_
  
  - [ ] 13.5 Integrate templates into question form
    - Add "Create from Template" button in ManageQuestionsView
    - Add "Save as Template" button in question form
    - Pre-fill form when template is selected
    - _Requirements: 8.1, 8.5, 8.6_

- [ ] 14. Implement duplicate detection system
  - [ ] 14.1 Create DuplicateDetectionService
    - Create `lib/services/duplicate_detection_service.dart`
    - Implement `calculateSimilarity()` using Levenshtein distance or Jaro-Winkler
    - Implement text normalization: lowercase, remove whitespace, remove punctuation
    - Implement `findDuplicates()` to check single question against existing questions
    - Implement `scanForDuplicates()` to find all duplicate groups in a subject
    - Use 85% similarity threshold for duplicate detection
    - Scope checks to same exam type and subject only
    - _Requirements: 9.1, 9.2, 9.3, 9.5, 9.6, 9.7, 9.9_
  
  - [ ]* 14.2 Write property tests for duplicate detection
    - **Property 59: Duplicate Detection on Save**
    - **Validates: Requirements 9.1, 9.6**
    - **Property 60: Similarity Threshold Detection**
    - **Validates: Requirements 9.2**
    - **Property 62: Duplicate Check Scope**
    - **Validates: Requirements 9.5**
    - **Property 63: Duplicate Detection Normalization**
    - **Validates: Requirements 9.7**
    - _Requirements: 9.1, 9.2, 9.5, 9.6, 9.7_
  
  - [ ] 14.3 Integrate duplicate detection into question form
    - Call `findDuplicates()` before saving new/updated questions
    - Display warning dialog if duplicates found (show similar questions)
    - Provide options: "Save Anyway", "Cancel", "View Duplicate"
    - Check duplicates during bulk upload before saving any questions
    - _Requirements: 9.1, 9.3, 9.4, 9.6_
  
  - [ ] 14.4 Create duplicate finder tool
    - Add "Find Duplicates" button in ManageQuestionsView
    - Display duplicate groups with similarity scores
    - Allow admin to review and merge/delete duplicates
    - _Requirements: 9.8, 9.9_
  
  - [ ]* 14.5 Write integration tests for duplicate detection
    - Test duplicate warning on save
    - Test bulk upload duplicate checking
    - Test duplicate finder tool
    - _Requirements: 9.1, 9.6, 9.8_

- [ ] 15. Implement data export system
  - [ ] 15.1 Create ExportService
    - Create `lib/services/export_service.dart`
    - Implement `exportToCSV()` with all question fields as columns
    - Implement `exportToJSON()` compatible with bulk upload format
    - Include export metadata: date, filters, total count, exported_by
    - Implement `downloadFile()` using dart:html for web download
    - Handle large exports with streaming to avoid memory issues
    - _Requirements: 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_
  
  - [ ]* 15.2 Write property tests for export
    - **Property 65: Filtered Export Accuracy**
    - **Validates: Requirements 10.3**
    - **Property 66: CSV Export Completeness**
    - **Validates: Requirements 10.4**
    - **Property 67: JSON Export Round-Trip Compatibility**
    - **Validates: Requirements 10.5**
    - **Property 69: Export Metadata Inclusion**
    - **Validates: Requirements 10.8**
    - _Requirements: 10.3, 10.4, 10.5, 10.8_
  
  - [ ] 15.3 Create ExportDialog widget
    - Create `lib/admin/exam_prep/export_dialog.dart`
    - Provide format selection: CSV or JSON
    - Provide scope selection: All questions, Filtered questions, Selected questions
    - Display export preview: count, filters applied
    - Show progress indicator during export
    - Trigger download on completion
    - _Requirements: 10.1, 10.2, 10.3, 10.9_
  
  - [ ]* 15.4 Write widget tests for ExportDialog
    - Test format selection
    - Test scope selection
    - Test download trigger
    - _Requirements: 10.1, 10.2, 10.9_
  
  - [ ] 15.5 Integrate export into ManageQuestionsView
    - Add "Export" button in toolbar
    - Open ExportDialog on click
    - Log export operations in audit log
    - _Requirements: 10.1, 10.10_

- [ ] 16. Checkpoint - Verify medium-priority features
  - Ensure all tests pass, ask the user if questions arise.

### Phase 5: Integration and Polish

- [ ] 17. Update Firestore security rules
  - Update `firestore.rules` to enforce publishing status (students see published=true only)
  - Add rules for audit_logs collection (super admin read only, server write only)
  - Add rules for question_templates collection (admin read/write)
  - Add rules for analytics_cache collection (admin read, server write)
  - Add rules for versions subcollection (admin read, immutable writes)
  - _Requirements: All features (security)_

- [ ] 18. Deploy Firestore indexes
  - Deploy updated `firestore.indexes.json` to Firebase project
  - Verify all indexes are created successfully
  - Test query performance with indexes
  - _Requirements: All features (performance)_

- [ ] 19. Update existing question documents with new fields
  - Create migration script to add default values for new fields
  - Set `published=true`, `draft_status='published'` for existing questions
  - Initialize counters: `view_count=0`, `attempt_count=0`, `correct_count=0`
  - Set `version=1` for existing questions
  - _Requirements: All features (migration)_

- [ ] 20. Integration testing across all features
  - [ ]* 20.1 Test complete question lifecycle
    - Create draft → Preview → Publish → Update (version created) → View analytics → Export
    - Verify audit logs at each step
    - _Requirements: All features_
  
  - [ ]* 20.2 Test bulk operations with versioning and audit logging
    - Select multiple questions → Bulk update → Verify versions created → Check audit logs
    - _Requirements: 3.x, 7.x, 2.x_
  
  - [ ]* 20.3 Test template workflow
    - Create question → Save as template → Create new question from template → Verify pre-fill
    - _Requirements: 8.x_
  
  - [ ]* 20.4 Test duplicate detection in various scenarios
    - Create similar questions → Verify warning → Test bulk upload with duplicates
    - _Requirements: 9.x_
  
  - [ ]* 20.5 Test analytics with real data
    - Generate test data with views/attempts → Verify dashboard accuracy → Test filtering → Export
    - _Requirements: 5.x_

- [ ] 21. Performance optimization
  - Implement analytics caching (24-hour TTL in analytics_cache collection)
  - Add client-side caching for dashboard data (5-minute TTL)
  - Optimize duplicate detection for large datasets (batch processing)
  - Test pagination performance with 10,000+ questions
  - _Requirements: All features (performance)_

- [ ] 22. Error handling and user feedback
  - Implement retry logic with exponential backoff for network errors
  - Add user-friendly error messages for all error scenarios
  - Implement loading states for all async operations
  - Add success/failure toast notifications
  - _Requirements: All features (UX)_

- [ ] 23. Documentation and deployment
  - Update admin user guide with new features
  - Create video tutorials for complex features (bulk operations, versioning)
  - Document API changes for any Cloud Functions
  - Prepare deployment checklist
  - _Requirements: All features (documentation)_

- [ ] 24. Final checkpoint - Complete system verification
  - Run full test suite (unit, property, integration, widget tests)
  - Perform manual testing of all features
  - Verify performance benchmarks
  - Check accessibility compliance
  - Review security rules and permissions
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional testing tasks and can be skipped for faster MVP delivery
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation and quality
- Property tests validate universal correctness properties (100 iterations each)
- Unit tests validate specific examples and edge cases
- High-priority features (1-5) are implemented before medium-priority features (6-10)
- All services are created before UI widgets to enable parallel development
- Integration happens in phases to catch issues early
- The implementation assumes existing Flutter/Firebase infrastructure is in place
