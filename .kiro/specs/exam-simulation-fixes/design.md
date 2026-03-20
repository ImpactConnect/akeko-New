# Exam Simulation Fixes Bugfix Design

## Overview

This bugfix addresses three critical defects in the exam simulation mode that create inconsistency with practice mode behavior. The issues stem from: (1) session status not being properly updated when users manually finish exams before timer expiration, (2) answer review functionality being incorrectly gated by exam mode checks, and (3) score calculation logic failing to properly identify correct answers. The fix will ensure exam sessions are marked as "completed" when finished, enable detailed AI feedback for all completed sessions regardless of mode, and correct the score calculation to accurately count correct answers.

## Glossary

- **Bug_Condition (C)**: The conditions that trigger the three bugs - manual exam finish, exam mode summary view, and answer selection during exam sessions
- **Property (P)**: The desired behaviors - correct session status, visible answer review, and accurate score calculation
- **Preservation**: Existing timer-based completion, practice mode functionality, and navigation behavior that must remain unchanged
- **completeSession**: The method in `ExamPrepService` that updates session status to "completed" in Firestore
- **isExamMode**: Boolean flag derived from `_mode.toLowerCase() == 'exam'` that determines UI behavior
- **Detailed Answer Review**: The ExpansionTile section in `exam_summary_page.dart` that displays AI feedback for each answer
- **student_answer**: The field in answer objects that stores the user's selected response
- **correct_option**: The field in answer objects that stores the correct answer for comparison
- **isCorrect**: Boolean flag in answer objects that explicitly marks whether an answer is correct

## Bug Details

### Bug Condition 1: Session Status Not Updated on Manual Finish

The bug manifests when a user completes all questions in an exam session and clicks the "Finish" button before the timer expires. The `completeSession` method is called correctly, but the session status in the recent sessions list displays "in progress" instead of "completed".

**Formal Specification:**
```
FUNCTION isBugCondition1(input)
  INPUT: input of type UserAction
  OUTPUT: boolean
  
  RETURN input.action == 'click_finish_button'
         AND input.mode == 'exam'
         AND input.currentQuestionIndex >= input.totalQuestions - 1
         AND input.timerRemaining > 0
         AND sessionStatusInList(input.sessionId) == 'in_progress'
END FUNCTION
```

### Bug Condition 2: Answer Review Hidden in Exam Mode

The bug manifests when a user views the exam simulation summary screen after completing a session. The "Detailed Answer Review" section with AI feedback is not displayed because the code checks `isExamMode` and conditionally hides this section.

**Formal Specification:**
```
FUNCTION isBugCondition2(input)
  INPUT: input of type SummaryPageView
  OUTPUT: boolean
  
  RETURN input.mode.toLowerCase() == 'exam'
         AND input.sessionCompleted == true
         AND input.answers.any((a) => a['ai_feedback'] != null)
         AND NOT detailedReviewSectionVisible()
END FUNCTION
```

### Bug Condition 3: Score Calculation Incorrect

The bug manifests when a user selects correct answers during an exam session. The system does not properly identify or count these correct answers, resulting in scores showing 0/5 even when correct answers were selected.

**Formal Specification:**
```
FUNCTION isBugCondition3(input)
  INPUT: input of type AnswerSubmission
  OUTPUT: boolean
  
  RETURN input.mode == 'exam'
         AND input.student_answer != null
         AND input.correct_option != null
         AND input.student_answer.toLowerCase() == input.correct_option.toLowerCase()
         AND (input.isCorrect != true OR displayedScore == 0)
END FUNCTION
```

### Examples

**Bug 1 Examples:**
- User completes 5/5 questions in exam mode with 10 minutes remaining, clicks "Finish" → Recent sessions list shows "in progress" instead of "completed"
- User completes 10/10 questions in exam mode with 2 minutes remaining, clicks "Finish" → Session status remains "in progress"

**Bug 2 Examples:**
- User completes exam session, views summary → "Detailed Answer Review" section is missing even though AI feedback exists
- User completes practice session, views summary → "Detailed Answer Review" section displays correctly with AI feedback

**Bug 3 Examples:**
- User selects option "A" for question where correct answer is "A" → Score shows 0/5 instead of 1/5
- User selects correct answers for all 5 questions → Score shows 0/5 instead of 5/5
- User completes exam with correct answers → Summary displays "0/5" even though answers match correct options

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Timer-based session completion must continue to work exactly as before (when timer expires naturally)
- Practice mode summary screen must continue to display "Detailed Answer Review" section as it currently does
- Practice mode score calculation must continue to work correctly
- Navigation through exam questions without finishing must continue to preserve progress
- Recent sessions list for practice mode must continue to display correct statuses

**Scope:**
All inputs that do NOT involve the three specific bug conditions should be completely unaffected by this fix. This includes:
- Sessions completed by timer expiration (not manual finish)
- Practice mode sessions (all functionality)
- Incomplete sessions (in-progress navigation and resumption)
- Other exam prep features (question display, timer, navigation)

## Hypothesized Root Cause

Based on the bug description and code analysis, the most likely issues are:

### Bug 1: Session Status Display Issue

1. **Caching Problem**: The `completeSession` method updates Firestore correctly, but the recent sessions list may be reading from a stale cache or not refreshing after the update
   - The service uses local caching (`_saveCache`, `_loadCache`) which may not be synchronized
   - The `fetchRecentSessions` method reads from Firestore but may be called before the update propagates

2. **Race Condition**: The navigation to summary page happens immediately after calling `completeSession`, potentially before the Firestore write completes
   - The async `completeSession` call may not be properly awaited
   - The summary page may be reading session data before the status update is committed

3. **Status Field Mapping**: The `_mapSessionDoc` method in `ExamPrepService` may have logic that overrides the status field based on other conditions

### Bug 2: Conditional UI Logic

1. **Incorrect Gating Logic**: The "Detailed Answer Review" section is likely wrapped in a condition like `if (!isExamMode)` which prevents it from showing in exam mode
   - Line 1095 in `exam_summary_page.dart` shows: `if (_answers.any((a) => a['ai_feedback'] != null))`
   - This condition should be sufficient, but there may be an additional `isExamMode` check

2. **Missing Evaluation Trigger**: Exam mode may not be triggering the AI evaluation that generates the feedback
   - The `_evaluateBatchAnswers` method may not be called for exam mode
   - The auto-trigger logic for Standard Theory may not apply to regular exam mode

### Bug 3: Score Calculation Logic

1. **Missing isCorrect Flag**: When answers are submitted in exam mode, the `isCorrect` flag may not be set on the answer objects
   - The code in `exam_question_page.dart` may skip setting this flag in exam mode
   - The summary page relies on this flag for score calculation (line 518: `if (a['isCorrect'] == true) return true`)

2. **Field Name Mismatch**: The answer objects may use different field names for student answers or correct options
   - The summary page checks multiple field names: `student_answer`, `selected`, `selectedAnswer`, `value`
   - The exam question page may be using a different field name when saving answers

3. **Case Sensitivity**: The comparison logic converts to lowercase, but the values may not be properly trimmed or normalized
   - Extra whitespace or formatting differences could cause mismatches

## Correctness Properties

Property 1: Bug Condition 1 - Session Status Marked as Completed

_For any_ exam session where the user clicks "Finish" after completing all questions before the timer expires, the fixed code SHALL mark the session status as "completed" in the recent sessions list, ensuring consistency with the actual session state in Firestore.

**Validates: Requirements 2.1**

Property 2: Bug Condition 2 - Answer Review Displayed in Exam Mode

_For any_ completed exam session where AI feedback exists for answers, the fixed summary page SHALL display the "Detailed Answer Review" section with AI feedback and explanations, matching the practice mode behavior and providing users with learning insights.

**Validates: Requirements 2.2**

Property 3: Bug Condition 3 - Accurate Score Calculation

_For any_ exam session where the user selects correct answers, the fixed code SHALL properly identify and count these correct answers by setting the isCorrect flag and displaying an accurate score that reflects the number of correct responses.

**Validates: Requirements 2.3**

Property 4: Preservation - Timer-Based Completion

_For any_ exam session that completes by timer expiration (not manual finish), the fixed code SHALL produce exactly the same behavior as the original code, preserving the existing timer-based completion logic and status updates.

**Validates: Requirements 3.1**

Property 5: Preservation - Practice Mode Functionality

_For any_ practice mode session (summary display, score calculation, answer review), the fixed code SHALL produce exactly the same behavior as the original code, preserving all existing practice mode functionality without any changes.

**Validates: Requirements 3.2, 3.3, 3.5**

Property 6: Preservation - Navigation and Progress

_For any_ user navigation through exam questions without finishing or resuming incomplete sessions, the fixed code SHALL produce exactly the same behavior as the original code, preserving progress tracking and resumption capabilities.

**Validates: Requirements 3.4**

## Fix Implementation

### Changes Required

Assuming our root cause analysis is correct:

**File**: `lib/services/exam_prep_service.dart`

**Function**: `completeSession`

**Specific Changes**:
1. **Add Cache Update**: After updating Firestore, immediately update the local cache to ensure consistency
   - The method already attempts to update cache, but may need to ensure it completes before returning
   - Add explicit cache invalidation or refresh logic

2. **Ensure Atomic Update**: Make sure the status update is committed before the method returns
   - The current implementation uses `await` correctly, but verify no race conditions exist

**File**: `lib/screens/exam_prep/exam_question_page.dart`

**Function**: Answer submission logic (around line 1261)

**Specific Changes**:
1. **Set isCorrect Flag**: When recording answers in exam mode, explicitly set the `isCorrect` flag by comparing student answer to correct option
   - Add logic: `answer['isCorrect'] = (studentAnswer.toLowerCase().trim() == correctOption.toLowerCase().trim())`
   - Ensure this happens for both MCQ and Theory questions

2. **Normalize Field Names**: Ensure consistent field naming for `student_answer` and `correct_option` across all answer objects
   - Standardize on `student_answer` for user responses
   - Standardize on `correct_option` for correct answers

**File**: `lib/screens/exam_prep/note_question_page.dart`

**Function**: Answer submission logic (around line 708)

**Specific Changes**:
1. **Set isCorrect Flag**: Same as exam_question_page.dart - explicitly set the `isCorrect` flag when recording answers
2. **Normalize Field Names**: Ensure consistent field naming for answer objects

**File**: `lib/screens/exam_prep/exam_summary_page.dart`

**Function**: `build` method (around line 1095)

**Specific Changes**:
1. **Remove isExamMode Gate**: Remove any conditional logic that prevents "Detailed Answer Review" from showing in exam mode
   - The condition should only check: `if (_answers.any((a) => a['ai_feedback'] != null))`
   - Remove any `&& !isExamMode` or similar conditions

2. **Verify Score Calculation**: Ensure the score calculation logic properly checks the `isCorrect` flag first before falling back to string comparison
   - The current logic at line 518 already does this correctly
   - May need to add debug logging to identify why isCorrect is not set

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that demonstrate the bugs on unfixed code, then verify the fixes work correctly and preserve existing behavior.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bugs BEFORE implementing the fix. Confirm or refute the root cause analysis. If we refute, we will need to re-hypothesize.

**Test Plan**: Write tests that simulate completing exam sessions, viewing summaries, and checking scores. Run these tests on the UNFIXED code to observe failures and understand the root causes.

**Test Cases**:
1. **Manual Finish Status Test**: Complete 5 questions in exam mode, click "Finish" with timer remaining, check recent sessions list (will fail on unfixed code - status shows "in progress")
2. **Answer Review Display Test**: Complete exam session with AI feedback, view summary page, check for "Detailed Answer Review" section (will fail on unfixed code - section is hidden)
3. **Score Calculation Test**: Select correct answers in exam mode, complete session, check displayed score (will fail on unfixed code - score shows 0/5)
4. **Timer Expiration Test**: Let exam timer expire naturally, check session status (should pass on unfixed code - this works correctly)

**Expected Counterexamples**:
- Session status remains "in_progress" after manual finish
- "Detailed Answer Review" section is not rendered in exam mode summaries
- Score displays 0 even when correct answers are selected
- Possible causes: missing cache update, conditional UI logic, missing isCorrect flag

### Fix Checking

**Goal**: Verify that for all inputs where the bug conditions hold, the fixed code produces the expected behavior.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition1(input) DO
  result := completeSession_fixed(input)
  ASSERT sessionStatusInList(input.sessionId) == 'completed'
END FOR

FOR ALL input WHERE isBugCondition2(input) DO
  result := buildSummaryPage_fixed(input)
  ASSERT detailedReviewSectionVisible() == true
END FOR

FOR ALL input WHERE isBugCondition3(input) DO
  result := calculateScore_fixed(input)
  ASSERT result.score > 0 AND result.isCorrect == true
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug conditions do NOT hold, the fixed code produces the same result as the original code.

**Pseudocode:**
```
FOR ALL input WHERE NOT (isBugCondition1(input) OR isBugCondition2(input) OR isBugCondition3(input)) DO
  ASSERT originalBehavior(input) = fixedBehavior(input)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: Observe behavior on UNFIXED code first for timer-based completion, practice mode, and navigation, then write property-based tests capturing that behavior.

**Test Cases**:
1. **Timer Expiration Preservation**: Observe that timer-based completion works correctly on unfixed code, then write test to verify this continues after fix
2. **Practice Mode Preservation**: Observe that practice mode summary, score, and answer review work correctly on unfixed code, then write test to verify this continues after fix
3. **Navigation Preservation**: Observe that question navigation and progress saving work correctly on unfixed code, then write test to verify this continues after fix
4. **Recent Sessions Preservation**: Observe that practice mode sessions display correct statuses on unfixed code, then write test to verify this continues after fix

### Unit Tests

- Test `completeSession` method updates both Firestore and cache correctly
- Test answer submission logic sets `isCorrect` flag for matching answers
- Test summary page displays "Detailed Answer Review" when AI feedback exists
- Test score calculation logic counts correct answers accurately
- Test edge cases (empty answers, missing fields, null values)

### Property-Based Tests

- Generate random exam sessions with various completion methods (manual finish, timer expiration) and verify correct status
- Generate random answer sets with correct/incorrect responses and verify accurate score calculation
- Generate random session modes (exam, practice) and verify answer review displays correctly
- Test that all non-exam-mode functionality continues to work across many scenarios

### Integration Tests

- Test full exam flow: start session → answer questions → click finish → verify status in recent sessions list
- Test full summary flow: complete exam → view summary → verify answer review section displays → verify score is accurate
- Test practice mode flow: complete practice session → verify all existing functionality unchanged
- Test timer expiration flow: start exam → let timer expire → verify status and behavior unchanged
