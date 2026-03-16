# Design Document: Admin Panel Enhancements

## Overview

This design document specifies the technical implementation for enhancing the Akeko exam prep admin panel. The system currently manages exam questions across multiple exam types (JAMB, WAEC, NECO) and subjects using Firebase/Firestore backend with a Flutter web frontend.

The enhancements add 10 major feature areas:
1. Question preview/test mode with draft status
2. Comprehensive audit logging for accountability
3. Bulk operations for efficient multi-question management
4. Enhanced validation with clear error messages
5. Analytics dashboard for usage insights
6. Pagination for large datasets
7. Question versioning and history tracking
8. Reusable question templates
9. Duplicate detection to prevent redundancy
10. Data export to CSV and JSON formats

These features improve admin productivity, data quality, system accountability, and provide actionable insights while maintaining the existing question management workflow.

## Architecture

### High-Level Architecture

The system follows a three-tier architecture:

```
┌─────────────────────────────────────────────────────────┐
│                    Flutter Web UI                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │   Question   │  │   Analytics  │  │    Audit     │  │
│  │  Management  │  │   Dashboard  │  │     Logs     │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│                   Service Layer                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ ExamPrep     │  │  Analytics   │  │    Audit     │  │
│  │  Service     │  │   Service    │  │   Service    │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│              Firebase/Firestore Backend                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │past_questions│  │ audit_logs   │  │  templates   │  │
│  │  collection  │  │  collection  │  │  collection  │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
└─────────────────────────────────────────────────────────┘
```


### Component Responsibilities

**UI Layer (Flutter Widgets)**
- ManageQuestionsView: Main question management interface with filters and list
- QuestionPreviewDialog: Preview mode for testing questions before publishing
- BulkOperationsToolbar: Multi-select and bulk action controls
- AnalyticsDashboard: Statistics and insights visualization
- AuditLogViewer: Audit log display with filtering (super admin only)
- TemplateLibrary: Template management interface
- ExportDialog: Export configuration and download

**Service Layer**
- ExamPrepService: Core question CRUD operations, subject/exam management
- AuditService: Audit log creation and retrieval
- AnalyticsService: Usage statistics aggregation and calculation
- ValidationService: Question data validation and error reporting
- DuplicateDetectionService: Fuzzy matching for duplicate identification
- ExportService: CSV and JSON export generation

**Data Layer (Firestore Collections)**
- past_questions/{examType}/{subject}: Question documents
- audit_logs: Audit trail entries
- question_templates: Reusable templates
- question_versions/{questionId}/versions: Version history subcollection
- analytics_cache: Pre-aggregated statistics

## Components and Interfaces

### 1. Question Preview System

**QuestionPreviewDialog Widget**
```dart
class QuestionPreviewDialog extends StatefulWidget {
  final String examType;
  final String subject;
  final Map<String, dynamic> questionData;
  final bool isNewQuestion;
  
  // Renders question exactly as students see it
  // Allows answer selection and immediate feedback
  // Provides publish/save-as-draft actions
}
```

**Question Status Management**
- Add `published` boolean field to question documents (default: false)
- Add `published_at` timestamp field
- Add `draft_status` string field ('draft', 'published', 'archived')
- Filter student queries to only show published=true questions


### 2. Audit Logging System

**AuditService Interface**
```dart
class AuditService {
  Future<void> logAction({
    required String userId,
    required String action, // 'create', 'update', 'delete', 'bulk_delete', etc.
    required String resourceType, // 'question', 'template', 'subject'
    required String resourceId,
    Map<String, dynamic>? changedFields,
    Map<String, dynamic>? metadata,
  });
  
  Future<List<AuditLogEntry>> getAuditLogs({
    DateTime? startDate,
    DateTime? endDate,
    String? userId,
    String? action,
    int limit = 100,
  });
}
```

**AuditLogEntry Model**
```dart
class AuditLogEntry {
  final String id;
  final String userId;
  final String userEmail;
  final String action;
  final String resourceType;
  final String resourceId;
  final Map<String, dynamic>? changedFields;
  final Map<String, dynamic>? metadata;
  final DateTime timestamp;
  
  String getHumanReadableDescription();
}
```

**Integration Points**
- Wrap all question CRUD operations in audit logging
- Log bulk operations with batch metadata
- Log authentication events (login/logout)
- Non-blocking: log failures should not prevent operations

### 3. Bulk Operations Manager

**BulkOperationsToolbar Widget**
```dart
class BulkOperationsToolbar extends StatelessWidget {
  final Set<String> selectedQuestionIds;
  final VoidCallback onBulkDelete;
  final VoidCallback onBulkEdit;
  final VoidCallback onBulkMove;
  final VoidCallback onClearSelection;
}
```

**BulkOperationsService**
```dart
class BulkOperationsService {
  Future<BulkOperationResult> bulkDelete({
    required List<String> questionIds,
    required String examType,
    required String subject,
    required String userId,
  });
  
  Future<BulkOperationResult> bulkUpdate({
    required List<String> questionIds,
    required String examType,
    required String subject,
    required Map<String, dynamic> updates,
    required String userId,
  });
  
  Future<BulkOperationResult> bulkMove({
    required List<String> questionIds,
    required String sourceExamType,
    required String sourceSubject,
    required String targetExamType,
    required String targetSubject,
    required String userId,
  });
}
```

**Batch Processing Strategy**
- Use Firestore batch writes (max 500 operations per batch)
- Split large operations into multiple batches
- Track success/failure per question
- Return detailed result with succeeded and failed IDs


### 4. Enhanced Validation System

**ValidationService Interface**
```dart
class ValidationService {
  ValidationResult validateQuestion(Map<String, dynamic> questionData);
  ValidationResult validateBulkUpload(List<Map<String, dynamic>> questions);
  
  // Specific validators
  bool validateQuestionNumber(int number);
  bool validateOptions(List<String> options, String questionType);
  bool validateCorrectAnswer(String answer, List<String> options, String type);
  Future<bool> validateImageUrl(String url);
  Future<bool> checkDuplicateQuestionNumber(
    String examType, 
    String subject, 
    String year, 
    int questionNumber,
    {String? excludeDocId}
  );
}

class ValidationResult {
  final bool isValid;
  final List<ValidationError> errors;
  final List<ValidationWarning> warnings;
}

class ValidationError {
  final String field;
  final String message;
  final String? suggestion;
}
```

**Validation Rules**
- question_text: Required, non-empty, min 10 characters
- options (MCQ): 2-6 options, each non-empty
- correct_answer (MCQ): Must match one option exactly
- correct_answer (Theory): Required, non-empty
- question_number: Positive integer, unique within subject/year
- year: Valid year format (4 digits)
- media_url: Valid URL format, accessible (async check)
- type: Must be 'MCQ' or 'Theory'

**Error Message Format**
```
Field: question_text
Error: Question text is too short
Suggestion: Provide at least 10 characters for the question
```

### 5. Analytics Dashboard

**AnalyticsDashboard Widget**
```dart
class AnalyticsDashboard extends StatefulWidget {
  // Displays:
  // - Total questions by exam type, subject, year
  // - Question usage statistics (views, attempts)
  // - Success rate distribution
  // - Trend charts (questions added over time)
  // - Top/worst performing questions
  // - Filter controls (date range, exam type, subject)
}
```

**AnalyticsService Interface**
```dart
class AnalyticsService {
  Future<QuestionStats> getQuestionStats({
    String? examType,
    String? subject,
    String? year,
    DateTime? startDate,
    DateTime? endDate,
  });
  
  Future<List<QuestionPerformance>> getTopPerformingQuestions(int limit);
  Future<List<QuestionPerformance>> getWorstPerformingQuestions(int limit);
  Future<Map<String, int>> getQuestionCountByExamType();
  Future<Map<String, int>> getQuestionCountBySubject(String examType);
  Future<List<TrendDataPoint>> getQuestionAdditionTrend(DateTime start, DateTime end);
  
  // Increment counters
  Future<void> incrementViewCount(String examType, String subject, String questionId);
  Future<void> recordAttempt(String examType, String subject, String questionId, bool correct);
}
```

**Analytics Data Model**
Add to question documents:
- `view_count`: int (default 0)
- `attempt_count`: int (default 0)
- `correct_count`: int (default 0)
- `success_rate`: double (calculated: correct_count / attempt_count)

**Performance Considerations**
- Use Firestore aggregation queries where possible
- Cache aggregated statistics in `analytics_cache` collection
- Refresh cache periodically (daily) via Cloud Function
- Real-time counters use FieldValue.increment()


### 6. Pagination System

**PaginationController**
```dart
class PaginationController {
  final int pageSize;
  int currentPage;
  DocumentSnapshot? lastDocument;
  List<DocumentSnapshot?> pageStartDocuments; // Cache for back navigation
  
  Query applyPagination(Query baseQuery);
  Future<void> nextPage();
  Future<void> previousPage();
  Future<void> jumpToPage(int page);
}
```

**Implementation Strategy**
- Use Firestore query cursors (startAfterDocument)
- Page size: 50 questions per page
- Cache page start documents for efficient back navigation
- Maintain filter/sort state across pagination
- Display: "Page X of Y (Total: Z questions)"

**Firestore Query Pattern**
```dart
Query query = FirebaseFirestore.instance
  .collection('past_questions')
  .doc(examType)
  .collection(subject)
  .orderBy('question_number')
  .limit(pageSize);

// For next page
if (lastDocument != null) {
  query = query.startAfterDocument(lastDocument);
}

// For previous page
if (pageStartDocuments[currentPage - 1] != null) {
  query = query.startAtDocument(pageStartDocuments[currentPage - 1]);
}
```

### 7. Question Versioning System

**Version Control Architecture**
```
past_questions/{examType}/{subject}/{questionId}
  └── versions (subcollection)
      ├── v1 (auto-generated ID)
      ├── v2
      └── v3
```

**VersionControlService Interface**
```dart
class VersionControlService {
  Future<void> createVersion({
    required String examType,
    required String subject,
    required String questionId,
    required Map<String, dynamic> questionData,
    required String userId,
  });
  
  Future<List<QuestionVersion>> getVersionHistory(
    String examType,
    String subject,
    String questionId,
  );
  
  Future<void> revertToVersion({
    required String examType,
    required String subject,
    required String questionId,
    required String versionId,
    required String userId,
  });
  
  Future<Map<String, dynamic>> compareVersions(
    QuestionVersion v1,
    QuestionVersion v2,
  );
}
```

**QuestionVersion Model**
```dart
class QuestionVersion {
  final String id;
  final int versionNumber;
  final DateTime timestamp;
  final String userId;
  final String userEmail;
  final Map<String, dynamic> questionData;
  final String? changeDescription;
}
```

**Version Management Rules**
- Create version snapshot before every update
- Store complete question data in version document
- Limit to 20 most recent versions per question
- Auto-delete oldest versions when limit exceeded
- Retain version history for 90 days after question deletion
- Revert creates new version (doesn't delete current)


### 8. Question Templates System

**Template Data Model**
```dart
class QuestionTemplate {
  final String id;
  final String name;
  final String description;
  final String examType;
  final String subject;
  final String questionType; // 'MCQ' or 'Theory'
  final Map<String, dynamic> templateData;
  final String createdBy;
  final DateTime createdAt;
  final DateTime updatedAt;
}
```

**TemplateService Interface**
```dart
class TemplateService {
  Future<String> createTemplate({
    required String name,
    required String description,
    required String examType,
    required String subject,
    required Map<String, dynamic> questionData,
    required String userId,
  });
  
  Future<List<QuestionTemplate>> getTemplates({
    String? examType,
    String? subject,
    String? questionType,
  });
  
  Future<void> updateTemplate(String templateId, Map<String, dynamic> updates);
  Future<void> deleteTemplate(String templateId);
  Future<Map<String, dynamic>> applyTemplate(String templateId);
}
```

**Firestore Collection Structure**
```
question_templates/
  ├── {templateId1}
  │   ├── name: "Physics MCQ Template"
  │   ├── description: "Standard physics multiple choice"
  │   ├── exam_type: "JAMB"
  │   ├── subject: "Physics"
  │   ├── question_type: "MCQ"
  │   ├── template_data: { question_text: "", options: [...], ... }
  │   ├── created_by: "admin_uid"
  │   ├── created_at: timestamp
  │   └── updated_at: timestamp
```

**Template Application Flow**
1. Admin selects "Create from Template"
2. Template library dialog shows filtered templates
3. Admin selects template
4. Question form pre-fills with template data
5. Admin customizes and saves as new question

### 9. Duplicate Detection System

**DuplicateDetectionService Interface**
```dart
class DuplicateDetectionService {
  Future<List<DuplicateMatch>> findDuplicates({
    required String examType,
    required String subject,
    required String questionText,
    double similarityThreshold = 0.85,
  });
  
  Future<List<DuplicateGroup>> scanForDuplicates({
    required String examType,
    required String subject,
  });
  
  double calculateSimilarity(String text1, String text2);
}

class DuplicateMatch {
  final String questionId;
  final String questionText;
  final double similarityScore;
  final Map<String, dynamic> metadata;
}

class DuplicateGroup {
  final List<DuplicateMatch> questions;
  final double avgSimilarity;
}
```

**Similarity Algorithm**
- Use Levenshtein distance or Jaro-Winkler similarity
- Normalize text: lowercase, remove extra whitespace, remove punctuation
- Threshold: 85% similarity triggers warning
- Compare within same exam type and subject only

**Implementation Options**
1. **Client-side (Dart)**: Use string_similarity package
   - Pros: Simple, no external dependencies
   - Cons: Slow for large datasets, requires loading all questions

2. **Firestore + Cloud Function**: 
   - Store normalized question text in searchable field
   - Use Cloud Function with fuzzy matching library
   - Pros: Scalable, doesn't block UI
   - Cons: More complex setup

3. **Algolia Integration** (Recommended for production):
   - Index questions in Algolia
   - Use Algolia's typo-tolerance and fuzzy search
   - Pros: Fast, scalable, production-ready
   - Cons: Additional service cost

**For MVP**: Use client-side approach with caching


### 10. Data Export System

**ExportService Interface**
```dart
class ExportService {
  Future<Uint8List> exportToCSV({
    required String examType,
    required String subject,
    String? year,
    String? questionType,
    List<String>? selectedQuestionIds,
  });
  
  Future<String> exportToJSON({
    required String examType,
    required String subject,
    String? year,
    String? questionType,
    List<String>? selectedQuestionIds,
  });
  
  void downloadFile(Uint8List data, String filename, String mimeType);
}
```

**CSV Format**
```csv
question_number,year,type,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,topic,media_url
1,2020,MCQ,"What is...",A. Option,B. Option,C. Option,D. Option,A,"Because...",Mechanics,https://...
```

**JSON Format** (Compatible with bulk upload)
```json
[
  {
    "question_number": 1,
    "year": "2020",
    "type": "MCQ",
    "question_text": "What is...",
    "options": ["A. Option", "B. Option", "C. Option", "D. Option"],
    "correct_answer": "A",
    "explanation": "Because...",
    "topic": "Mechanics",
    "media_url": "https://..."
  }
]
```

**Export Metadata**
Include metadata header in exports:
```json
{
  "metadata": {
    "export_date": "2024-01-15T10:30:00Z",
    "exam_type": "JAMB",
    "subject": "Physics",
    "filters": {
      "year": "2020",
      "type": "MCQ"
    },
    "total_count": 50,
    "exported_by": "admin@example.com"
  },
  "questions": [...]
}
```

**Download Implementation**
```dart
import 'dart:html' as html;

void downloadFile(Uint8List data, String filename, String mimeType) {
  final blob = html.Blob([data], mimeType);
  final url = html.Url.createObjectUrlFromBlob(blob);
  final anchor = html.AnchorElement(href: url)
    ..setAttribute('download', filename)
    ..click();
  html.Url.revokeObjectUrl(url);
}
```

## Data Models

### Enhanced Question Document Schema

```dart
{
  // Existing fields
  "question_text": String,
  "options": List<String>, // For MCQ
  "correct_answer": String,
  "explanation": String?,
  "year": String,
  "type": String, // "MCQ" or "Theory"
  "question_number": int,
  "topic": String?,
  "media_url": String?,
  "section_text": String?, // Passage/context
  "sub_questions": List<Map>?, // For theory questions
  "created_at": Timestamp,
  "updated_at": Timestamp,
  
  // NEW: Preview/Publishing fields
  "published": bool, // default: false
  "published_at": Timestamp?,
  "draft_status": String, // "draft", "published", "archived"
  
  // NEW: Analytics fields
  "view_count": int, // default: 0
  "attempt_count": int, // default: 0
  "correct_count": int, // default: 0
  "success_rate": double?, // calculated field
  
  // NEW: Versioning fields
  "version": int, // current version number
  "last_modified_by": String, // user ID
  "last_modified_by_email": String,
}
```


### Audit Log Document Schema

```dart
{
  "id": String, // auto-generated
  "user_id": String,
  "user_email": String,
  "action": String, // "create", "update", "delete", "bulk_delete", "bulk_update", "login", "logout"
  "resource_type": String, // "question", "template", "subject", "exam_type"
  "resource_id": String,
  "exam_type": String?,
  "subject": String?,
  "changed_fields": Map<String, dynamic>?, // { "field": { "old": value, "new": value } }
  "metadata": Map<String, dynamic>?, // Additional context
  "timestamp": Timestamp,
  "ip_address": String?,
  "user_agent": String?,
}
```

### Question Version Document Schema

```dart
{
  "version_number": int,
  "timestamp": Timestamp,
  "user_id": String,
  "user_email": String,
  "question_data": Map<String, dynamic>, // Complete question snapshot
  "change_description": String?, // Optional description of changes
}
```

### Question Template Document Schema

```dart
{
  "name": String,
  "description": String,
  "exam_type": String,
  "subject": String,
  "question_type": String, // "MCQ" or "Theory"
  "template_data": Map<String, dynamic>, // Question structure with placeholders
  "created_by": String,
  "created_by_email": String,
  "created_at": Timestamp,
  "updated_at": Timestamp,
  "usage_count": int, // Track how often template is used
}
```

### Analytics Cache Document Schema

```dart
{
  "cache_key": String, // e.g., "stats_JAMB_Physics_2020"
  "exam_type": String?,
  "subject": String?,
  "year": String?,
  "total_questions": int,
  "total_views": int,
  "total_attempts": int,
  "avg_success_rate": double,
  "question_type_breakdown": Map<String, int>, // { "MCQ": 45, "Theory": 5 }
  "cached_at": Timestamp,
  "expires_at": Timestamp, // Cache for 24 hours
}
```

## Firestore Collection Structure

```
firestore/
├── past_questions/
│   ├── {examType}/
│   │   ├── {subject}/
│   │   │   ├── {questionId}
│   │   │   │   ├── (question fields)
│   │   │   │   └── versions/ (subcollection)
│   │   │   │       ├── {versionId1}
│   │   │   │       ├── {versionId2}
│   │   │   │       └── ...
│   │   │   └── ...
│   │   └── ...
│   └── ...
├── audit_logs/
│   ├── {logId1}
│   ├── {logId2}
│   └── ...
├── question_templates/
│   ├── {templateId1}
│   ├── {templateId2}
│   └── ...
├── analytics_cache/
│   ├── {cacheKey1}
│   ├── {cacheKey2}
│   └── ...
└── exam_config/
    ├── {examType}/
    │   └── subjects: [...]
    └── ...
```


## Firestore Indexes

Required composite indexes for efficient queries:

```json
{
  "indexes": [
    // Existing indexes
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "year", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "type", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "year", "order": "ASCENDING" },
        { "fieldPath": "type", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    },
    
    // NEW: Publishing status queries
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "published", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "draft_status", "order": "ASCENDING" },
        { "fieldPath": "updated_at", "order": "DESCENDING" }
      ]
    },
    
    // NEW: Analytics queries
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "success_rate", "order": "ASCENDING" },
        { "fieldPath": "attempt_count", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "past_questions",
      "fields": [
        { "fieldPath": "view_count", "order": "DESCENDING" },
        { "fieldPath": "updated_at", "order": "DESCENDING" }
      ]
    },
    
    // NEW: Audit log queries
    {
      "collectionGroup": "audit_logs",
      "fields": [
        { "fieldPath": "user_id", "order": "ASCENDING" },
        { "fieldPath": "timestamp", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "audit_logs",
      "fields": [
        { "fieldPath": "action", "order": "ASCENDING" },
        { "fieldPath": "timestamp", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "audit_logs",
      "fields": [
        { "fieldPath": "resource_type", "order": "ASCENDING" },
        { "fieldPath": "timestamp", "order": "DESCENDING" }
      ]
    },
    
    // NEW: Template queries
    {
      "collectionGroup": "question_templates",
      "fields": [
        { "fieldPath": "exam_type", "order": "ASCENDING" },
        { "fieldPath": "subject", "order": "ASCENDING" },
        { "fieldPath": "created_at", "order": "DESCENDING" }
      ]
    }
  ]
}
```


## Integration Points with Existing Code

### ExamPrepService Extensions

The existing `ExamPrepService` will be extended with new methods:

```dart
// Add to lib/services/exam_prep_service.dart

// Publishing methods
Future<void> publishQuestion(String examType, String subject, String questionId);
Future<void> unpublishQuestion(String examType, String subject, String questionId);

// Analytics methods
Future<void> incrementViewCount(String examType, String subject, String questionId);
Future<void> recordAttempt(String examType, String subject, String questionId, bool correct);

// Bulk operations
Future<BulkOperationResult> bulkDeleteQuestions(
  String examType, 
  String subject, 
  List<String> questionIds,
  String userId
);
Future<BulkOperationResult> bulkUpdateQuestions(
  String examType, 
  String subject, 
  List<String> questionIds,
  Map<String, dynamic> updates,
  String userId
);
```

### ManageQuestionsView Enhancements

The existing `ManageQuestionsView` widget will be enhanced:

1. Add multi-select checkboxes to question cards
2. Add bulk operations toolbar (appears when items selected)
3. Add preview button to question cards
4. Add pagination controls at bottom of list
5. Add export button to header
6. Add template selection option in add question dialog
7. Integrate duplicate detection warnings

### New Service Files

Create new service files:
- `lib/services/audit_service.dart`
- `lib/services/analytics_service.dart`
- `lib/services/validation_service.dart`
- `lib/services/duplicate_detection_service.dart`
- `lib/services/export_service.dart`
- `lib/services/version_control_service.dart`
- `lib/services/template_service.dart`

### New Widget Files

Create new widget files:
- `lib/admin/exam_prep/question_preview_dialog.dart`
- `lib/admin/exam_prep/bulk_operations_toolbar.dart`
- `lib/admin/exam_prep/analytics_dashboard.dart`
- `lib/admin/exam_prep/audit_log_viewer.dart`
- `lib/admin/exam_prep/template_library.dart`
- `lib/admin/exam_prep/export_dialog.dart`
- `lib/admin/exam_prep/version_history_viewer.dart`

## Performance Considerations

### Database Query Optimization

1. **Pagination**: Use Firestore query cursors to load only 50 questions at a time
2. **Indexes**: Create composite indexes for common query patterns (see Firestore Indexes section)
3. **Caching**: Cache analytics aggregations in `analytics_cache` collection (24-hour TTL)
4. **Batch Operations**: Use Firestore batch writes (max 500 per batch) for bulk operations

### Client-Side Optimization

1. **Lazy Loading**: Load question details only when cards are expanded
2. **Debouncing**: Debounce search/filter inputs (300ms delay)
3. **Virtual Scrolling**: Consider using virtual scrolling for very large lists
4. **Image Optimization**: Lazy load images in question cards

### Analytics Performance

1. **Counter Updates**: Use `FieldValue.increment()` for atomic counter updates
2. **Aggregation**: Pre-aggregate statistics daily via Cloud Function
3. **Query Limits**: Limit analytics queries to specific date ranges
4. **Caching**: Cache dashboard data for 5 minutes on client side

### Duplicate Detection Performance

1. **Scope Limiting**: Only compare within same exam type and subject
2. **Batch Processing**: Process duplicate checks in batches of 100 questions
3. **Indexing**: Consider Algolia for production-scale fuzzy search
4. **Async Processing**: Run duplicate scans asynchronously, don't block UI

## Security Considerations

### Authentication and Authorization

1. **Admin Role Verification**: Verify admin role on all admin operations
2. **Super Admin Check**: Restrict audit log access to super admins only
3. **Firebase Security Rules**: Update Firestore rules to enforce permissions

```javascript
// Firestore Security Rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // Helper functions
    function isAdmin() {
      return request.auth != null && 
             get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    
    function isSuperAdmin() {
      return request.auth != null && 
             get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'super_admin';
    }
    
    // Questions: Students read published only, admins full access
    match /past_questions/{examType}/{subject}/{questionId} {
      allow read: if request.auth != null && 
                     (resource.data.published == true || isAdmin());
      allow write: if isAdmin();
      
      // Version history: admin read only
      match /versions/{versionId} {
        allow read: if isAdmin();
        allow write: if false; // Versions are immutable
      }
    }
    
    // Audit logs: super admin only
    match /audit_logs/{logId} {
      allow read: if isSuperAdmin();
      allow write: if false; // Only server can write audit logs
    }
    
    // Templates: admin access
    match /question_templates/{templateId} {
      allow read, write: if isAdmin();
    }
    
    // Analytics cache: admin read, server write
    match /analytics_cache/{cacheKey} {
      allow read: if isAdmin();
      allow write: if false; // Only server can write cache
    }
  }
}
```

### Data Validation

1. **Server-Side Validation**: Validate all data on server before writing
2. **Input Sanitization**: Sanitize user inputs to prevent injection attacks
3. **File Upload Security**: Validate file types and sizes for image uploads
4. **URL Validation**: Verify image URLs are from trusted domains

### Audit Trail Security

1. **Immutable Logs**: Audit logs should be write-once, never modified
2. **Tamper Detection**: Include checksums in audit log entries
3. **Retention Policy**: Retain audit logs for minimum 1 year
4. **Access Logging**: Log all access to audit logs themselves

### Export Security

1. **Rate Limiting**: Limit export operations to prevent abuse
2. **Data Filtering**: Ensure exports respect user permissions
3. **Audit Exports**: Log all export operations with user ID
4. **Size Limits**: Limit export size to prevent resource exhaustion


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection

After analyzing all acceptance criteria, I identified the following redundancies and consolidations:

**Redundancy Analysis:**
- Properties 1.2 and 1.8 both test rendering completeness - consolidated into single property about complete rendering
- Properties 2.1 and 2.8 both test audit logging of events - consolidated into single property about all events being logged
- Properties 5.5 and 5.6 both test success rate filtering - consolidated into single property about filtering by success rate thresholds
- Properties 7.1 and 7.7 both test version creation behavior - consolidated into single property about version creation on updates
- Properties 8.1 and 8.3 both test template storage - consolidated into single property about template persistence
- Properties 9.1 and 9.6 both test duplicate checking - consolidated into single property about duplicate detection on save

**Consolidated Properties:**
After removing redundancies, we have 75 unique testable properties covering all functional requirements.

### Property 1: Preview Rendering Consistency

*For any* question data, when rendered in preview mode, the output should be identical to the student view rendering of the same question data.

**Validates: Requirements 1.2, 1.8**

### Property 2: Preview Interactivity

*For any* question with options in preview mode, selecting an answer should provide immediate feedback indicating correctness.

**Validates: Requirements 1.3**

### Property 3: Draft Status Persistence

*For any* question created without publishing, the draft_status field should be set to 'draft' and the published field should be false.

**Validates: Requirements 1.4**

### Property 4: Draft Question Filtering

*For any* student query for questions, the results should not include any questions where published equals false.

**Validates: Requirements 1.5**

### Property 5: Publish State Transition

*For any* draft question, executing the publish action should change draft_status to 'published', set published to true, and set published_at to current timestamp.

**Validates: Requirements 1.6, 1.7**

### Property 6: Audit Log Creation

*For any* CRUD operation (create, update, delete) on a question or authentication event (login, logout), an audit log entry should be created with all required fields.

**Validates: Requirements 2.1, 2.2, 2.8**

### Property 7: Bulk Operation Audit Granularity

*For any* bulk operation affecting N questions, exactly N audit log entries should be created, one for each affected question.

**Validates: Requirements 2.3**

### Property 8: Audit Log Filtering

*For any* audit log query with filter criteria (date range, user ID, action type), all returned logs should match the specified criteria.

**Validates: Requirements 2.5**

### Property 9: Audit Log Access Control

*For any* non-super-admin user, attempting to access the audit log viewer should be denied.

**Validates: Requirements 2.6**

### Property 10: Audit Log Human Readability

*For any* audit log entry, the generated description should be a non-empty human-readable string describing the action.

**Validates: Requirements 2.7**

### Property 11: Audit Logging Non-Blocking

*For any* question operation, if audit logging fails, the operation should still complete successfully.

**Validates: Requirements 2.9**

### Property 12: Bulk Actions Toolbar Visibility

*For any* question list state, when the selection count is greater than zero, the bulk actions toolbar should be visible.

**Validates: Requirements 3.2**

### Property 13: Bulk Delete Confirmation

*For any* bulk delete operation, a confirmation dialog should appear displaying the count of selected questions before deletion proceeds.

**Validates: Requirements 3.3**

### Property 14: Bulk Update Application

*For any* set of selected questions and field updates, after bulk update, all selected questions should have the updated field values.

**Validates: Requirements 3.4**

### Property 15: Bulk Move Operation

*For any* set of questions moved from source to target location, the questions should exist in the target location and not exist in the source location after the operation.

**Validates: Requirements 3.6**

### Property 16: Bulk Operation Success Reporting

*For any* completed bulk operation, the success message should display the count of successfully affected questions.

**Validates: Requirements 3.8**

### Property 17: Bulk Operation Partial Failure Reporting

*For any* bulk operation with partial failures, the error report should accurately list which question IDs succeeded and which failed.

**Validates: Requirements 3.9**

### Property 18: Form Validation Execution

*For any* question form submission, validation should execute and complete before any data is written to the database.

**Validates: Requirements 4.1**

### Property 19: MCQ Option Count Validation

*For any* MCQ question, the number of options should be between 2 and 6 inclusive, otherwise validation should fail.

**Validates: Requirements 4.2**

### Property 20: MCQ Correct Answer Validation

*For any* MCQ question, the correct_answer value should match one of the provided options, otherwise validation should fail.

**Validates: Requirements 4.3**

### Property 21: Validation Error Display

*For any* validation error on a field, an error message should be displayed adjacent to or associated with that field.

**Validates: Requirements 4.4**

### Property 22: Question Number Validation

*For any* question, the question_number field should be a positive integer greater than zero, otherwise validation should fail.

**Validates: Requirements 4.5**

### Property 23: Question Number Uniqueness

*For any* question being saved, if another question exists with the same question_number, subject, and year, validation should fail.

**Validates: Requirements 4.6**

### Property 24: Image URL Accessibility

*For any* question with a media_url field, the URL should be accessible (return HTTP 200), otherwise validation should warn.

**Validates: Requirements 4.7**

### Property 25: Validation Error Message Quality

*For any* validation error, the error message should include both a description of the problem and a suggestion for fixing it.

**Validates: Requirements 4.8**

### Property 26: Bulk Upload Validation Ordering

*For any* bulk upload operation, all questions should be validated before any questions are written to the database.

**Validates: Requirements 4.9**

### Property 27: Bulk Upload Error Reporting

*For any* bulk upload with validation failures, the error report should list all validation issues with their corresponding question numbers.

**Validates: Requirements 4.10**

### Property 28: Question Count Accuracy

*For any* set of questions grouped by exam type, subject, or year, the displayed count should equal the actual number of questions in that group.

**Validates: Requirements 5.1**

### Property 29: Usage Statistics Display Accuracy

*For any* question, the displayed view_count and attempt_count should match the stored values in the database.

**Validates: Requirements 5.2**

### Property 30: Counter Increment

*For any* view or attempt event on a question, the corresponding counter (view_count or attempt_count) should increase by exactly 1.

**Validates: Requirements 5.3**

### Property 31: Average Calculation Accuracy

*For any* set of questions with success rates, the calculated average should equal the sum of success rates divided by the count of questions.

**Validates: Requirements 5.4**

### Property 32: Success Rate Threshold Filtering

*For any* success rate threshold (low < 0.3 or high > 0.95), all questions identified should have success rates meeting that threshold.

**Validates: Requirements 5.5, 5.6**

### Property 33: Analytics Filtering

*For any* analytics query with filter criteria (date range, exam type, subject), all returned data should match the specified criteria.

**Validates: Requirements 5.7**

### Property 34: Trend Chart Accuracy

*For any* time period, the trend chart should accurately reflect the count of questions added in each time interval.

**Validates: Requirements 5.8**

### Property 35: Performance Ranking Accuracy

*For any* list of top or worst performing questions, the questions should be correctly ordered by success rate (descending for top, ascending for worst).

**Validates: Requirements 5.9**

### Property 36: Analytics Export Completeness

*For any* analytics data export to CSV, all displayed analytics data should be present in the exported file.

**Validates: Requirements 5.10**

### Property 37: Page Size Limit

*For any* page of questions, the number of questions displayed should not exceed 50.

**Validates: Requirements 6.1**

### Property 38: Page-Specific Loading

*For any* page navigation, only the questions belonging to that specific page should be loaded from the database.

**Validates: Requirements 6.4**

### Property 39: Loading Indicator Display

*For any* page load operation, a loading indicator should be visible while data is being fetched.

**Validates: Requirements 6.5**

### Property 40: Filter Persistence Across Pages

*For any* active filter or sort settings, navigating to a different page should maintain those same filter and sort settings.

**Validates: Requirements 6.6**

### Property 41: Page Count Update

*For any* change in total question count, the displayed total page count should recalculate to reflect the new total.

**Validates: Requirements 6.9**

### Property 42: Filtered Count Accuracy

*For any* set of active filters, the displayed total count should equal the actual number of questions matching those filters.

**Validates: Requirements 6.10**

### Property 43: Version Creation on Update

*For any* question update operation, a version snapshot containing the pre-update question data should be created before the update is applied.

**Validates: Requirements 7.1, 7.7**

### Property 44: Version Storage Location

*For any* question version, it should be stored in the versions subcollection under the corresponding question document.

**Validates: Requirements 7.2**

### Property 45: Version Data Completeness

*For any* version snapshot, it should contain version_number, timestamp, user_id, user_email, and complete question_data fields.

**Validates: Requirements 7.3**

### Property 46: Version History Completeness

*For any* question with versions, the version history viewer should display all versions stored in the versions subcollection.

**Validates: Requirements 7.4**

### Property 47: Version Diff Accuracy

*For any* two versions of a question, the diff view should highlight all fields that differ between the versions.

**Validates: Requirements 7.5**

### Property 48: Version Revert Restoration

*For any* previous version, reverting to it should restore the question data to match that version's question_data exactly.

**Validates: Requirements 7.6**

### Property 49: Version Limit Enforcement

*For any* question, the number of versions stored should not exceed 20.

**Validates: Requirements 7.8**

### Property 50: Deleted Question Version Retention

*For any* deleted question, its version history should remain accessible for 90 days after deletion.

**Validates: Requirements 7.9**

### Property 51: Last Modified Display

*For any* question card, it should display the last_modified_by_email and updated_at timestamp from the question data.

**Validates: Requirements 7.10**

### Property 52: Template Creation and Storage

*For any* question saved as a template, a corresponding template document should be created in the question_templates collection.

**Validates: Requirements 8.1, 8.3**

### Property 53: Template Library Completeness

*For any* set of templates, the template library should display all templates matching the current filter criteria.

**Validates: Requirements 8.4**

### Property 54: Template Form Population

*For any* selected template, the question form should be pre-filled with all data from the template's template_data field.

**Validates: Requirements 8.6**

### Property 55: Template Type Support

*For any* question type (MCQ or Theory), it should be possible to create and apply templates of that type.

**Validates: Requirements 8.7**

### Property 56: Template CRUD Operations

*For any* template, it should be possible to update its data and delete it from the system.

**Validates: Requirements 8.8**

### Property 57: Template Metadata Association

*For any* template, it should have exam_type and subject fields that associate it with specific exam types and subjects.

**Validates: Requirements 8.9**

### Property 58: Template Preview Display

*For any* template, the template library should be able to display a preview of its content.

**Validates: Requirements 8.10**

### Property 59: Duplicate Detection on Save

*For any* question being created or uploaded, a duplicate check should execute before the question is saved.

**Validates: Requirements 9.1, 9.6**

### Property 60: Similarity Threshold Detection

*For any* two questions with text similarity >= 85%, they should be flagged as potential duplicates.

**Validates: Requirements 9.2**

### Property 61: Duplicate Warning Display

*For any* detected duplicate, a warning should be displayed showing the similar question.

**Validates: Requirements 9.3**

### Property 62: Duplicate Check Scope

*For any* duplicate check, it should only compare questions within the same exam_type and subject.

**Validates: Requirements 9.5**

### Property 63: Duplicate Detection Normalization

*For any* two questions differing only in whitespace or punctuation, they should be considered duplicates.

**Validates: Requirements 9.7**

### Property 64: Duplicate Grouping

*For any* duplicate scan, questions with similarity >= 85% should be grouped together for review.

**Validates: Requirements 9.9**

### Property 65: Filtered Export Accuracy

*For any* export operation with active filters, the exported data should contain only questions matching those filters.

**Validates: Requirements 10.3**

### Property 66: CSV Export Completeness

*For any* question exported to CSV, all question fields should be present as columns in the CSV output.

**Validates: Requirements 10.4**

### Property 67: JSON Export Round-Trip Compatibility

*For any* set of questions exported to JSON, importing that JSON via bulk upload should recreate equivalent questions.

**Validates: Requirements 10.5**

### Property 68: Export Download Trigger

*For any* completed export operation, a file download should be triggered with a filename matching the format "{examType}_{subject}_{timestamp}.{extension}".

**Validates: Requirements 10.7**

### Property 69: Export Metadata Inclusion

*For any* export file, it should include metadata containing export_date, filter criteria, and total_count.

**Validates: Requirements 10.8**

### Property 70: Export Audit Logging

*For any* export operation, an audit log entry should be created with the user_id, timestamp, and export metadata.

**Validates: Requirements 10.10**


## Error Handling

### Error Categories

**1. Validation Errors**
- User-facing errors with clear messages and suggestions
- Non-blocking: prevent invalid data from being saved
- Display inline next to problematic fields
- Examples: missing required fields, invalid formats, duplicate question numbers

**2. Network Errors**
- Firestore connection failures
- Cloud Function timeouts
- Image upload failures
- Retry logic with exponential backoff
- User-friendly error messages: "Connection lost. Retrying..."

**3. Permission Errors**
- Unauthorized access attempts
- Role verification failures
- Display: "You don't have permission to perform this action"
- Log security events to audit log

**4. Data Integrity Errors**
- Concurrent modification conflicts
- Version conflicts during updates
- Batch operation partial failures
- Provide detailed error reports with affected items

**5. System Errors**
- Unexpected exceptions
- Service unavailability
- Display generic error message to user
- Log full error details for debugging
- Graceful degradation where possible

### Error Handling Strategies

**Validation Errors**
```dart
try {
  final result = validationService.validateQuestion(questionData);
  if (!result.isValid) {
    setState(() {
      _validationErrors = result.errors;
    });
    return; // Don't proceed with save
  }
  // Proceed with save
} catch (e) {
  // Log unexpected validation errors
  debugPrint('Validation error: $e');
}
```

**Network Errors with Retry**
```dart
Future<T> retryOperation<T>(Future<T> Function() operation, {int maxRetries = 3}) async {
  int attempts = 0;
  while (attempts < maxRetries) {
    try {
      return await operation();
    } catch (e) {
      attempts++;
      if (attempts >= maxRetries) rethrow;
      await Future.delayed(Duration(seconds: pow(2, attempts).toInt()));
    }
  }
  throw Exception('Max retries exceeded');
}
```

**Bulk Operation Error Handling**
```dart
class BulkOperationResult {
  final List<String> succeededIds;
  final List<BulkOperationError> failures;
  final int totalAttempted;
  
  bool get hasFailures => failures.isNotEmpty;
  bool get allSucceeded => failures.isEmpty;
  bool get allFailed => succeededIds.isEmpty;
}

class BulkOperationError {
  final String questionId;
  final String error;
  final Map<String, dynamic>? questionData;
}
```

**Audit Logging Failure Handling**
```dart
Future<void> performOperationWithAudit(
  Future<void> Function() operation,
  AuditLogEntry auditEntry,
) async {
  try {
    await operation();
  } finally {
    // Always attempt to log, but don't fail operation if logging fails
    try {
      await auditService.logAction(auditEntry);
    } catch (e) {
      debugPrint('Audit logging failed: $e');
      // Could send to error monitoring service
    }
  }
}
```

### User-Facing Error Messages

**Validation Errors**
- "Question text is required and must be at least 10 characters"
- "MCQ questions must have between 2 and 6 options"
- "Correct answer must match one of the provided options"
- "Question number 5 already exists for Physics 2020. Please use a different number."

**Network Errors**
- "Connection lost. Retrying... (Attempt 2 of 3)"
- "Unable to upload image. Please check your connection and try again."
- "Operation timed out. Please try again."

**Permission Errors**
- "You don't have permission to view audit logs. Contact a super admin."
- "You must be an admin to perform this action."

**Data Errors**
- "Failed to delete 3 of 10 questions. See details below."
- "This question was modified by another user. Please refresh and try again."

### Error Logging

All errors should be logged with context:
```dart
void logError(String operation, dynamic error, StackTrace? stackTrace, {Map<String, dynamic>? context}) {
  final errorLog = {
    'timestamp': DateTime.now().toIso8601String(),
    'operation': operation,
    'error': error.toString(),
    'stackTrace': stackTrace?.toString(),
    'context': context,
  };
  
  // Log to console in development
  debugPrint('ERROR: ${jsonEncode(errorLog)}');
  
  // Send to error monitoring service in production
  // e.g., Sentry, Firebase Crashlytics
}
```


## Testing Strategy

### Dual Testing Approach

This project requires both unit tests and property-based tests for comprehensive coverage:

**Unit Tests**: Verify specific examples, edge cases, and error conditions
- Specific scenarios with known inputs and outputs
- Integration points between components
- Edge cases and boundary conditions
- Error handling paths

**Property-Based Tests**: Verify universal properties across all inputs
- Universal properties that hold for all valid inputs
- Comprehensive input coverage through randomization
- Catch unexpected edge cases through fuzzy testing
- Validate invariants and business rules

Both approaches are complementary and necessary. Unit tests catch concrete bugs with specific examples, while property tests verify general correctness across the input space.

### Property-Based Testing Configuration

**Library Selection**: Use `test` package with custom property testing utilities or `fast_check` equivalent for Dart

**Test Configuration**:
- Minimum 100 iterations per property test (due to randomization)
- Each property test must reference its design document property
- Tag format: `@Tags(['property-test', 'feature:admin-panel-enhancements', 'property:1'])`

**Example Property Test Structure**:
```dart
import 'package:test/test.dart';

// Feature: admin-panel-enhancements, Property 4: Draft Question Filtering
@Tags(['property-test', 'feature:admin-panel-enhancements', 'property:4'])
void main() {
  test('Draft questions should not appear in student queries', () async {
    // Run 100 iterations with random data
    for (int i = 0; i < 100; i++) {
      // Generate random question with draft status
      final question = generateRandomQuestion(published: false);
      await saveQuestion(question);
      
      // Execute student query
      final studentResults = await fetchQuestionsForStudent(
        examType: question.examType,
        subject: question.subject,
      );
      
      // Verify draft question is not in results
      expect(
        studentResults.any((q) => q.id == question.id),
        isFalse,
        reason: 'Draft question should not appear in student query results',
      );
    }
  });
}
```

### Unit Testing Strategy

**Service Layer Tests**
```dart
// lib/services/validation_service_test.dart
group('ValidationService', () {
  test('should reject MCQ with less than 2 options', () {
    final result = validationService.validateQuestion({
      'type': 'MCQ',
      'question_text': 'What is 2+2?',
      'options': ['A. 4'],
      'correct_answer': 'A',
    });
    
    expect(result.isValid, isFalse);
    expect(result.errors.any((e) => e.field == 'options'), isTrue);
  });
  
  test('should accept MCQ with 4 options', () {
    final result = validationService.validateQuestion({
      'type': 'MCQ',
      'question_text': 'What is 2+2?',
      'options': ['A. 3', 'B. 4', 'C. 5', 'D. 6'],
      'correct_answer': 'B',
    });
    
    expect(result.isValid, isTrue);
  });
});
```

**Widget Tests**
```dart
// lib/admin/exam_prep/bulk_operations_toolbar_test.dart
testWidgets('Bulk operations toolbar appears when questions selected', (tester) async {
  await tester.pumpWidget(
    MaterialApp(
      home: ManageQuestionsView(),
    ),
  );
  
  // Initially toolbar should not be visible
  expect(find.byType(BulkOperationsToolbar), findsNothing);
  
  // Select a question
  await tester.tap(find.byType(Checkbox).first);
  await tester.pump();
  
  // Toolbar should now be visible
  expect(find.byType(BulkOperationsToolbar), findsOneWidget);
});
```

**Integration Tests**
```dart
// integration_test/audit_logging_test.dart
testWidgets('Question creation should create audit log', (tester) async {
  // Create a question
  final questionId = await createQuestion({
    'question_text': 'Test question',
    'type': 'MCQ',
    'options': ['A', 'B', 'C', 'D'],
    'correct_answer': 'A',
  });
  
  // Verify audit log was created
  final auditLogs = await auditService.getAuditLogs(
    resourceId: questionId,
    action: 'create',
  );
  
  expect(auditLogs.length, 1);
  expect(auditLogs.first.resourceType, 'question');
  expect(auditLogs.first.action, 'create');
});
```

### Test Data Generators

**Random Question Generator**
```dart
Map<String, dynamic> generateRandomQuestion({
  String? examType,
  String? subject,
  String? type,
  bool? published,
}) {
  final random = Random();
  final questionType = type ?? (random.nextBool() ? 'MCQ' : 'Theory');
  
  return {
    'question_text': 'Random question ${random.nextInt(10000)}',
    'type': questionType,
    'year': (2015 + random.nextInt(10)).toString(),
    'question_number': random.nextInt(50) + 1,
    'exam_type': examType ?? ['JAMB', 'WAEC', 'NECO'][random.nextInt(3)],
    'subject': subject ?? ['Physics', 'Chemistry', 'Biology'][random.nextInt(3)],
    'published': published ?? random.nextBool(),
    'draft_status': published == false ? 'draft' : 'published',
    if (questionType == 'MCQ') ...{
      'options': List.generate(4, (i) => '${String.fromCharCode(65 + i)}. Option $i'),
      'correct_answer': String.fromCharCode(65 + random.nextInt(4)),
    } else ...{
      'correct_answer': 'Theory answer',
    },
  };
}
```

### Test Coverage Goals

**Minimum Coverage Targets**:
- Service layer: 90% code coverage
- Widget layer: 70% code coverage
- Property tests: All 70 properties implemented
- Integration tests: All critical user flows

**Critical Paths to Test**:
1. Question creation → validation → save → audit log
2. Bulk delete → confirmation → batch delete → audit logs → success message
3. Question update → version creation → save → audit log
4. Export → filter → generate file → download → audit log
5. Duplicate detection → warning → user decision → save/cancel

### Continuous Integration

**CI Pipeline**:
1. Run unit tests on every commit
2. Run property tests on every PR
3. Run integration tests before merge to main
4. Generate coverage report
5. Fail build if coverage drops below threshold

**Test Commands**:
```bash
# Run all tests
flutter test

# Run only property tests
flutter test --tags property-test

# Run tests with coverage
flutter test --coverage

# Run integration tests
flutter drive --target=integration_test/app_test.dart
```

### Manual Testing Checklist

**Before Release**:
- [ ] Test question preview with MCQ and Theory questions
- [ ] Test bulk operations with 1, 10, 100, and 500 questions
- [ ] Test pagination with large datasets (1000+ questions)
- [ ] Test duplicate detection with similar questions
- [ ] Test export with various filter combinations
- [ ] Test version history and revert functionality
- [ ] Test template creation and application
- [ ] Verify audit logs for all operations
- [ ] Test analytics dashboard with real data
- [ ] Test all validation error messages
- [ ] Test permission restrictions (admin vs super admin)
- [ ] Test on different screen sizes and browsers

