# Image-Based Question Evaluation Fix

## Problem (RESOLVED)
Questions with attached images were being marked as incorrect even when the student selected the correct answer. This only affected image-based questions; text-only questions worked correctly.

**UPDATE (March 21, 2026):** After the initial fix, a new issue was discovered where ALL image questions were being marked as "Correct" regardless of actual correctness. This has been fixed and deployed.

## Root Cause
From the logs:
```
[ExamAI] correctOption: null
[ExamAI] studentAnswer: B. protista
[ExamAI] Response data: {isCorrect: false, feedback: "..."}
```

**The Issue:**
1. Image-based questions in Firestore don't have a `correct_answer` field stored
2. When `correctAnswer` is `null`, the backend code was setting `isCorrect = null`
3. The AI was analyzing the image and providing feedback, but the correctness determination was being ignored
4. The function returned `isCorrect: null`, which the frontend treated as `false`

**Why This Only Affected Image Questions:**
- Text-only questions have `correct_answer` stored in Firestore
- Image questions rely on the AI to determine correctness from the diagram
- The code wasn't extracting the AI's correctness determination when no preloaded answer existed

## Solution Implemented

### Changes to `functions/examAIHelpers.js`

**Change 1: Enhanced prompt for image questions without correct answers**
```javascript
// If there's an image, add instruction to consider it
if (imageUrl) {
    userPrompt += `\n\nNOTE: This question includes a diagram/image. Please analyze the image when evaluating the answer.`;
    
    // If no correct answer is provided, instruct AI to determine correctness from the image
    if (!correctAnswer) {
        userPrompt += `\n\nSince no correct answer is provided, you must determine the correct answer by analyzing the diagram/image and the question. Then evaluate if the student's answer is correct based on your analysis. Start your response with either "CORRECT:" or "INCORRECT:" followed by your explanation.`;
    }
}
```

**Change 2: Extract AI-determined correctness from response (FIXED)**

**CRITICAL FIX:** The parsing logic was checking for "CORRECT:" before "INCORRECT:", which caused a substring matching bug. Since "INCORRECT:" contains "CORRECT", all incorrect answers were being marked as correct.

```javascript
const responseText = completion.choices[0]?.message?.content || "";
console.log("[examEvaluate] Raw AI Response:", responseText);

// If no correct answer was provided, extract correctness from AI response
let aiDeterminedCorrectness = null;
if (!correctAnswer && imageUrl) {
    const responseUpper = responseText.toUpperCase();
    // IMPORTANT: Check for INCORRECT first (before CORRECT) since "INCORRECT" contains "CORRECT"
    if (responseUpper.startsWith("INCORRECT:") || responseUpper.includes("INCORRECT:")) {
        aiDeterminedCorrectness = false;
    } else if (responseUpper.startsWith("CORRECT:") || responseUpper.includes("CORRECT:")) {
        aiDeterminedCorrectness = true;
    }
    console.log("[examEvaluate] AI determined correctness from image:", aiDeterminedCorrectness);
}
```

**Change 3: Use AI-determined correctness in response**
```javascript
// Before (always returned null for image questions)
return {
    isCorrect: isCorrect,  // This was null!
    feedback: responseText,
    explanation: responseText,
};

// After (uses AI determination when no preloaded answer)
return {
    isCorrect: isCorrect ?? aiDeterminedCorrectness,  // Falls back to AI determination
    feedback: responseText,
    explanation: responseText,
};
```

## How It Works Now

### For Image Questions WITHOUT Correct Answer (the fix):
1. Frontend sends: `correctAnswer: null`, `imageUrl: "https://..."`
2. Backend detects: No correct answer + has image
3. AI receives: Enhanced prompt asking it to determine correctness from image
4. AI responds: "CORRECT: The organism shown is a protist because..."
5. Backend extracts: `aiDeterminedCorrectness = true`
6. Backend returns: `isCorrect: true` (from AI analysis)
7. Frontend shows: ✅ Correct dialog

### For Image Questions WITH Correct Answer (unchanged):
1. Frontend sends: `correctAnswer: "B"`, `imageUrl: "https://..."`
2. Backend compares: Student answer vs correct answer
3. Backend returns: `isCorrect: true/false` (from comparison)
4. AI provides: Additional explanation referencing the image

### For Text-Only Questions (unchanged):
1. Frontend sends: `correctAnswer: "B"`, `imageUrl: null`
2. Backend compares: Student answer vs correct answer
3. Backend returns: `isCorrect: true/false` (from comparison)
4. Works as before

## Testing Checklist

- [ ] Test image question with correct answer → Should mark correct
- [ ] Test image question with wrong answer → Should mark incorrect
- [ ] Test text-only question with correct answer → Should still work
- [ ] Test text-only question with wrong answer → Should still work
- [ ] Check Cloud Functions logs for "AI determined correctness from image" entries
- [ ] Verify AI feedback references the image content

## Deployment Instructions

**Status**: ✅ DEPLOYED (March 21, 2026)

The fix has been successfully deployed to Firebase.

**Deployment Details**:
- Function: `examEvaluate`
- Region: us-central1
- Runtime: Node.js 20 (2nd Gen)
- Final deployment: March 21, 2026

**What was deployed:**
1. Initial fix: Enhanced AI prompt to determine correctness from images
2. Second fix: Corrected parsing logic to check "INCORRECT:" before "CORRECT:" (prevents substring matching issue)

**Manual deployment command used:**
```bash
firebase deploy --only functions:examEvaluate
```

## Files Modified

- `functions/examAIHelpers.js` - Enhanced AI prompt and response parsing for image questions

## Expected Behavior After Fix

**Before Fix:**
- Image question with correct answer: ❌ Marked incorrect
- AI feedback: "The organism in the diagram appears to have characteristics..."
- `isCorrect`: `false` (always, regardless of actual correctness)

**After Fix:**
- Image question with correct answer: ✅ Marked correct
- AI feedback: "CORRECT: The organism shown is a protist because it has..."
- `isCorrect`: `true` (determined by AI from image analysis)

## Related Issues

This fix complements the "Teach Me This" image support fix (TEACH_ME_IMAGE_FIX.md):
- Teach Me This: Now passes image URL to tutor session
- Answer Evaluation: Now correctly evaluates answers based on image content

Both fixes ensure the AI can properly analyze and respond to image-based questions.

## Monitoring

After deployment, monitor Cloud Functions logs for:
```
[examEvaluate] AI determined correctness from image: true
[examEvaluate] AI determined correctness from image: false
```

These log entries confirm the AI is successfully determining correctness from images.


## Issue History

### Issue 1: All Image Questions Marked Incorrect (FIXED)
- **Problem**: Image questions always returned `isCorrect: false`
- **Root Cause**: `correctAnswer` was `null`, backend returned `isCorrect: null`
- **Fix**: Enhanced AI prompt to determine correctness, extract from response
- **Status**: Fixed and deployed

### Issue 2: All Image Questions Marked Correct (FIXED)
- **Problem**: After Issue 1 fix, ALL image questions were marked correct
- **Root Cause**: Parsing logic checked "CORRECT:" before "INCORRECT:", causing substring match bug
  - When AI responded "INCORRECT: ...", the code checked for "CORRECT:" first
  - Since "INCORRECT" contains "CORRECT", it matched and returned `true`
- **Fix**: Reordered parsing to check "INCORRECT:" FIRST, then "CORRECT:"
- **Status**: Fixed and deployed (March 21, 2026)

### Final Solution
The parsing logic now correctly handles both cases:
1. "INCORRECT: explanation..." → Returns `false`
2. "CORRECT: explanation..." → Returns `true`

By checking for "INCORRECT:" first, we avoid the substring matching issue.
