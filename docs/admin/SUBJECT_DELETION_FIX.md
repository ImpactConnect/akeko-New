# Subject Deletion Fix - Cascade Delete Questions

## Problem

When deleting a subject from the admin panel, the questions associated with that subject were NOT being deleted. This caused:

1. Questions to persist in Firestore even after subject deletion
2. Old questions to reappear when the subject was re-added
3. Database bloat with orphaned question data

## Root Cause

The `deleteSubject()` function in `lib/services/exam_prep_service.dart` only removed the subject from the `exam_config` collection but did NOT delete the associated questions in the `past_questions/{examType}/{subject}/` collection.

## Solution

### 1. Cascade Delete Implementation

Modified `deleteSubject()` in `lib/services/exam_prep_service.dart` to:

- Delete all questions in `past_questions/{examType}/{subject}/` collection
- Use batch operations for efficient deletion (handles 500+ questions)
- Continue with subject deletion even if question deletion fails
- Log deletion count for debugging

**Code Changes:**
```dart
// CASCADE DELETE: Delete all questions for this subject
try {
  final questionsSnapshot = await _db
      .collection('past_questions')
      .doc(examType)
      .collection(subject)
      .get();

  // Delete all question documents in batches
  final batch = _db.batch();
  int count = 0;
  for (final doc in questionsSnapshot.docs) {
    batch.delete(doc.reference);
    count++;
    
    // Firestore batch limit is 500 operations
    if (count >= 500) {
      await batch.commit();
      count = 0;
    }
  }
  
  // Commit remaining deletions
  if (count > 0) {
    await batch.commit();
  }
} catch (e) {
  debugPrint('[ExamPrepService] Error deleting questions: $e');
  // Continue with subject deletion even if question deletion fails
}
```

### 2. Updated Warning Dialog

Changed the deletion confirmation dialog in `lib/admin/exam_prep/exam_prep_dashboard.dart` to warn users:

**Before:**
```
"This will NOT delete existing questions."
```

**After:**
```
"⚠️ WARNING: This will permanently delete ALL questions associated with this subject!"
```

### 3. Cleanup Utility Tool

Created `lib/admin/exam_prep/cleanup_orphaned_questions.dart` - a utility to clean up existing orphaned questions:

**Features:**
- Scans for orphaned questions (questions whose subjects were deleted)
- Shows count of orphaned collections and questions
- Batch deletes all orphaned questions
- Accessible from "Cleanup Orphans" button in Exam Prep Dashboard

**How it works:**
1. Reads all subjects from `exam_config` collection
2. Scans `past_questions` collection for subject collections
3. Identifies collections that don't have corresponding subjects in `exam_config`
4. Allows admin to delete all orphaned questions at once

## Data Structure

```
Firestore:
├── exam_config/
│   └── {examType}/
│       └── subjects: ["Biology", "Chemistry", ...]
│
└── past_questions/
    └── {examType}/
        └── {subject}/
            └── {questionId}/
                ├── question_text
                ├── options
                ├── year
                └── ...
```

## Usage

### For New Deletions (After Fix)

1. Go to Admin Panel → Exam Prep → Manage Subjects
2. Select exam type
3. Click delete icon next to subject
4. Confirm deletion (questions will be automatically deleted)

### For Existing Orphaned Questions (Before Fix)

1. Go to Admin Panel → Exam Prep Dashboard
2. Click "Cleanup Orphans" button
3. Click "Scan for Orphans"
4. Review the list of orphaned collections
5. Click "Delete All Orphans" to remove them

## Testing

To verify the fix works:

1. Create a test subject with some questions
2. Delete the subject
3. Check Firestore - questions should be gone
4. Re-add the subject - no old questions should appear

## Files Modified

1. `lib/services/exam_prep_service.dart` - Added cascade delete logic
2. `lib/admin/exam_prep/exam_prep_dashboard.dart` - Updated warning dialog, added cleanup button
3. `lib/admin/exam_prep/cleanup_orphaned_questions.dart` - New cleanup utility (created)

## Important Notes

- Deletion is permanent and cannot be undone
- Batch operations handle large question sets efficiently
- Error handling ensures subject deletion proceeds even if question deletion fails
- Cleanup tool is safe to run multiple times
- No data migration needed - fix applies to future deletions

## Firestore Security Rules

Ensure admin users have delete permissions:

```javascript
match /past_questions/{examType}/{subject}/{questionId} {
  allow delete: if request.auth != null && 
                get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
}
```
