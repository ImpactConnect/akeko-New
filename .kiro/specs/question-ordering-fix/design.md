# Bugfix Design Document

## Overview

This document provides the technical design for fixing the question ordering bug in the exam prep module. The fix ensures questions maintain their original sequential order from JSON uploads and prevents data truncation.

## Root Cause Analysis

### Primary Issues

**Issue 1: Missing orderBy Clause in Firestore Queries**
- Location: `lib/admin/exam_prep/manage_questions_view.dart` lines 461-470
- Current code queries without ordering:
```dart
Query query = FirebaseFirestore.instance
    .collection('past_questions')
    .doc(examType)
    .collection(subject)
    .limit(100);
```
- Firestore returns documents in arbitrary order without explicit `.orderBy()`
- Impact: Questions appear scattered in admin view and user app

**Issue 2: question_number Field Not Preserved**
- Location: `lib/admin/exam_prep/manage_questions_view.dart` lines 175-195
- Bulk upload doesn't ensure `question_number` exists or is sequential
- Current code only sets default fields:
```dart
final data = Map<String, dynamic>.from(item);
data['created_at'] = FieldValue.serverTimestamp();
data['year'] = data['year'] ?? _selectedYear ?? 'Unknown';
data['type'] = data['type'] ?? _selectedQuestionType ?? 'MCQ';
```
- Missing: Validation and auto-assignment of question_number

**Issue 3: No Data Validation**
- No validation for required fields before upload
- Risk of incomplete/truncated questions being saved
- No feedback to admin about data quality issues

**Issue 4: Cloud Function May Not Order Results**
- Location: `lib/services/exam_prep_service.dart` lines 337-351
- `fetchExamQuestions` cloud function may not order results
- User app depends on cloud function for question fetching

## Solution Design

### Component 1: Bulk Upload Enhancement

**File:** `lib/admin/exam_prep/manage_questions_view.dart`

**Changes to `_showBulkUploadDialog` method:**

1. Add validation before upload
2. Auto-assign question_number if missing
3. Preserve question_number from JSON if present
4. Validate required fields
5. Show detailed error messages

**Implementation:**
```dart
void _showBulkUploadDialog(BuildContext context) {
  // ... existing validation ...
  
  final controller = TextEditingController();
  showDialog(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Bulk Upload JSON'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Paste JSON array of questions here.'),
          const SizedBox(height: 8),
          const Text(
            'Required fields: question_text, options (for MCQ), correct_answer',
            style: TextStyle(fontSize: 12, color: Colors.grey),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: controller,
            maxLines: 10,
            decoration: const InputDecoration(border: OutlineInputBorder()),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () async {
            try {
              final List<dynamic> jsonList = jsonDecode(controller.text);
              
              // VALIDATION PHASE
              final List<String> errors = [];
              for (int i = 0; i < jsonList.length; i++) {
                final item = jsonList[i];
                if (item is! Map) {
                  errors.add('Item $i is not a valid object');
                  continue;
                }
                
                // Check required fields
                if (item['question_text'] == null || item['question_text'].toString().trim().isEmpty) {
                  errors.add('Question ${i + 1}: Missing question_text');
                }
                
                // For MCQ, validate options
                if ((_selectedQuestionType == 'MCQ' || item['type'] == 'MCQ')) {
                  if (item['options'] == null || item['options'] is! List || (item['options'] as List).length < 2) {
                    errors.add('Question ${i + 1}: MCQ must have at least 2 options');
                  }
                }
                
                if (item['correct_answer'] == null || item['correct_answer'].toString().trim().isEmpty) {
                  errors.add('Question ${i + 1}: Missing correct_answer');
                }
              }
              
              // Show errors if any
              if (errors.isNotEmpty) {
                if (context.mounted) {
                  showDialog(
                    context: context,
                    builder: (ctx) => AlertDialog(
                      title: const Text('Validation Errors'),
                      content: SingleChildScrollView(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: errors.map((e) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Text('• $e', style: const TextStyle(fontSize: 13)),
                          )).toList(),
                        ),
                      ),
                      actions: [
                        TextButton(
                          onPressed: () => Navigator.pop(ctx),
                          child: const Text('OK'),
                        ),
                      ],
                    ),
                  );
                }
                return;
              }
              
              // UPLOAD PHASE
              int count = 0;
              final batch = FirebaseFirestore.instance.batch();

              for (int i = 0; i < jsonList.length; i++) {
                final item = jsonList[i];
                final docRef = FirebaseFirestore.instance
                    .collection('past_questions')
                    .doc(_selectedExamType)
                    .collection(_selectedSubject!)
                    .doc();

                // Preserve all fields from JSON
                final data = Map<String, dynamic>.from(item);
                
                // Add/override system fields
                data['created_at'] = FieldValue.serverTimestamp();
                data['year'] = data['year'] ?? _selectedYear ?? 'Unknown';
                data['type'] = data['type'] ?? _selectedQuestionType ?? 'MCQ';
                
                // CRITICAL: Ensure question_number exists
                // Use from JSON if present, otherwise auto-assign based on position
                if (data['question_number'] == null) {
                  data['question_number'] = i + 1;
                } else {
                  // Ensure it's an integer
                  if (data['question_number'] is String) {
                    data['question_number'] = int.tryParse(data['question_number']) ?? (i + 1);
                  }
                }

                batch.set(docRef, data);
                count++;
                if (count % 400 == 0) {
                  await batch.commit();
                }
              }
              if (count > 0) await batch.commit();

              if (mounted) {
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text('✅ Uploaded $count questions successfully'),
                    backgroundColor: Colors.green,
                  ),
                );
              }
            } catch (e) {
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text('Error: $e'),
                    backgroundColor: Colors.red,
                  ),
                );
              }
            }
          },
          child: const Text('Upload'),
        ),
      ],
    ),
  );
}
```

### Component 2: Admin Query Ordering

**File:** `lib/admin/exam_prep/manage_questions_view.dart`

**Changes to `_QuestionsList` widget:**

Add `.orderBy('question_number')` to the query:

```dart
@override
Widget build(BuildContext context) {
  Query query = FirebaseFirestore.instance
      .collection('past_questions')
      .doc(examType)
      .collection(subject)
      .orderBy('question_number')  // ADD THIS LINE
      .limit(100);

  // Apply filters
  if (year != null && year!.isNotEmpty) {
    query = query.where('year', isEqualTo: year);
  }

  if (questionType != null && questionType!.isNotEmpty) {
    query = query.where('type', isEqualTo: questionType);
  }

  return StreamBuilder<QuerySnapshot>(
    // ... rest of the code
  );
}
```

**Note:** This requires a Firestore composite index for queries with both `.where()` and `.orderBy()`.

### Component 3: Cloud Function Update

**File:** Backend cloud function `fetchExamQuestions`

**Required Changes:**
- Add `.orderBy('question_number')` to Firestore query
- Ensure results are sorted before returning
- Handle cases where question_number might be missing

**Pseudo-code:**
```javascript
exports.fetchExamQuestions = functions.https.onCall(async (data, context) => {
  const { exam_type, subject, year, type, limit } = data;
  
  let query = admin.firestore()
    .collection('past_questions')
    .doc(exam_type)
    .collection(subject)
    .orderBy('question_number')  // ADD THIS
    .limit(limit || 20);
  
  if (year) {
    query = query.where('year', '==', year);
  }
  
  if (type) {
    query = query.where('type', '==', type);
  }
  
  const snapshot = await query.get();
  const questions = snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
  
  // Sort again in memory as backup (in case index isn't ready)
  questions.sort((a, b) => (a.question_number || 0) - (b.question_number || 0));
  
  return { questions };
});
```

### Component 4: Firestore Index Creation

**Required Composite Indexes:**

1. For admin queries with year filter:
   - Collection: `past_questions/{examType}/{subject}`
   - Fields: `year` (Ascending), `question_number` (Ascending)

2. For admin queries with type filter:
   - Collection: `past_questions/{examType}/{subject}`
   - Fields: `type` (Ascending), `question_number` (Ascending)

3. For admin queries with both filters:
   - Collection: `past_questions/{examType}/{subject}`
   - Fields: `year` (Ascending), `type` (Ascending), `question_number` (Ascending)

**Index Creation Methods:**
- Automatic: Run the query in the app, Firebase will show an error with a link to create the index
- Manual: Add to `firestore.indexes.json`:
```json
{
  "indexes": [
    {
      "collectionGroup": "past_questions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "year", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "past_questions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "type", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "past_questions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "year", "order": "ASCENDING" },
        { "fieldPath": "type", "order": "ASCENDING" },
        { "fieldPath": "question_number", "order": "ASCENDING" }
      ]
    }
  ]
}
```

## Data Migration Strategy

### Existing Questions Without question_number

**Problem:** Existing questions in Firestore may not have `question_number` field.

**Solution:** Create a migration script or admin tool to:

1. Query all questions without `question_number`
2. Group by exam_type, subject, and year
3. Sort by `created_at` timestamp (best guess at original order)
4. Assign sequential question_number values
5. Update documents in batches

**Migration Script (Admin Tool):**
```dart
Future<void> migrateQuestionNumbers() async {
  final examTypes = await _service.getExamTypes();
  
  for (final examType in examTypes) {
    final subjects = await _service.getSubjectsForExam(examType);
    
    for (final subject in subjects) {
      // Get all questions for this subject
      final snapshot = await FirebaseFirestore.instance
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .get();
      
      // Group by year
      final Map<String, List<QueryDocumentSnapshot>> byYear = {};
      for (final doc in snapshot.docs) {
        final year = doc.data()['year']?.toString() ?? 'Unknown';
        byYear.putIfAbsent(year, () => []).add(doc);
      }
      
      // Process each year
      for (final entry in byYear.entries) {
        final year = entry.key;
        final docs = entry.value;
        
        // Sort by created_at or existing question_number
        docs.sort((a, b) {
          final aNum = a.data()['question_number'];
          final bNum = b.data()['question_number'];
          
          if (aNum != null && bNum != null) {
            return (aNum as num).compareTo(bNum as num);
          }
          
          final aTime = a.data()['created_at'] as Timestamp?;
          final bTime = b.data()['created_at'] as Timestamp?;
          
          if (aTime != null && bTime != null) {
            return aTime.compareTo(bTime);
          }
          
          return 0;
        });
        
        // Assign sequential numbers
        final batch = FirebaseFirestore.instance.batch();
        for (int i = 0; i < docs.length; i++) {
          final doc = docs[i];
          if (doc.data()['question_number'] == null) {
            batch.update(doc.reference, {'question_number': i + 1});
          }
        }
        
        await batch.commit();
        print('Migrated ${docs.length} questions for $examType/$subject/$year');
      }
    }
  }
}
```

## Testing Strategy

### Unit Tests

1. **Validation Tests:**
   - Test with valid JSON → should succeed
   - Test with missing question_text → should show error
   - Test with MCQ missing options → should show error
   - Test with missing correct_answer → should show error

2. **question_number Assignment Tests:**
   - Test JSON with question_number → should preserve
   - Test JSON without question_number → should auto-assign
   - Test mixed (some with, some without) → should handle correctly

### Integration Tests

1. **Upload and Query Test:**
   - Upload 50 questions in order (1-50)
   - Query from admin view
   - Verify order is 1-50

2. **Passage-Based Questions Test:**
   - Upload passage + questions 1-10
   - Verify passage and questions stay together
   - Verify order is maintained

3. **Filter with Ordering Test:**
   - Upload questions for multiple years
   - Filter by year
   - Verify filtered results are still ordered

4. **User App Test:**
   - Upload questions via admin
   - Fetch via user app practice mode
   - Verify order matches upload order

### Manual Testing Checklist

- [ ] Upload JSON with 20 questions numbered 1-20
- [ ] Verify admin view shows questions 1-20 in order
- [ ] Filter by year, verify order maintained
- [ ] Filter by type, verify order maintained
- [ ] Upload passage-based questions (Q1-10 with passage)
- [ ] Verify passage and questions stay together
- [ ] Test user practice mode, verify order
- [ ] Upload JSON without question_number field
- [ ] Verify auto-assignment works (1, 2, 3...)
- [ ] Upload JSON with invalid data
- [ ] Verify validation errors are shown
- [ ] Test with MCQ and Theory questions
- [ ] Test with questions containing images
- [ ] Test with questions containing sub-questions

## Rollout Plan

### Phase 1: Backend Preparation
1. Update cloud function with orderBy
2. Create Firestore indexes
3. Test in development environment

### Phase 2: Data Migration
1. Run migration script on existing data
2. Verify all questions have question_number
3. Backup database before migration

### Phase 3: Frontend Updates
1. Update bulk upload with validation
2. Update admin queries with orderBy
3. Test thoroughly in staging

### Phase 4: Deployment
1. Deploy cloud function updates
2. Deploy Flutter app updates
3. Monitor for errors
4. Verify question ordering in production

### Phase 5: Verification
1. Test with real past papers
2. Get admin feedback
3. Monitor user reports
4. Fix any edge cases

## Success Criteria

1. ✅ Questions maintain original order from JSON upload
2. ✅ Sequential question sets stay together
3. ✅ Passage-based questions display correctly
4. ✅ No data truncation occurs
5. ✅ Validation prevents incomplete uploads
6. ✅ Admin view shows questions in correct order
7. ✅ User practice mode shows questions in correct order
8. ✅ Existing functionality remains unchanged (no regressions)

## Risks and Mitigation

**Risk 1: Firestore Index Creation Delay**
- Mitigation: Create indexes before deployment, allow 24-48 hours for propagation

**Risk 2: Existing Data Without question_number**
- Mitigation: Run migration script, use created_at as fallback ordering

**Risk 3: Performance Impact of orderBy**
- Mitigation: Maintain limit(100), monitor query performance

**Risk 4: Breaking Changes to Cloud Function**
- Mitigation: Deploy with backward compatibility, test thoroughly

**Risk 5: Validation Too Strict**
- Mitigation: Make validation configurable, allow admin override if needed
