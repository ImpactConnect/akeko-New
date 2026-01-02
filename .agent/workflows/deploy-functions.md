---
description: How to safely deploy Firebase Functions without breaking stable functions
---

# Safe Firebase Functions Deployment

## Stable Functions (DO NOT MODIFY without explicit instruction)

The following functions have been fixed and are working correctly. Do NOT modify these unless explicitly instructed by the user:

### Career Functions (Fixed 2026-01-02)
- `generateShortlist` - Gen 2 with fallback auth
- `generateCareerDetail` - Gen 2 with fallback auth
- `chatCareerFollowup` - Gen 2 with fallback auth + userId param
- `exportCareerReportPdf` - Gen 2

### Resume Functions
- `generateResume`
- `resumeChat`
- `calculateAtsScore`
- `exportResume`
- `rewriteResumeText`
- `optimizeResumeOnSubmit`
- `optimizeResumeSection`
- `applyOptimization`
- `analyzeKeywords`
- `generateCoverLetter`
- `optimizeExistingResume`
- `analyzeResumeVsJob`

### Exam Functions
- `examHint`
- `examEvaluate`
- `examGenerateQuestions`
- `examGenerateFocusAreas`
- `fetchExamQuestions`
- `getAvailableYears`
- `detectQuestionTopic`
- `generateTutorResponse`
- `ingestExamPdf`

---

## Deployment Commands

### Deploy a SINGLE function (RECOMMENDED)
```bash
// turbo
firebase deploy --only functions:functionName
```

### Deploy MULTIPLE specific functions
```bash
firebase deploy --only functions:func1,functions:func2
```

### Deploy ALL functions (USE WITH CAUTION)
```bash
firebase deploy --only functions
```

---

## Before Modifying Stable Functions

1. **ALWAYS ask the user** before modifying any stable function
2. Check if the function is in the stable list above
3. If modifying is necessary, document the change
4. Deploy only the specific function being changed

---

## Rollback Procedure

If a function breaks after deployment, restore it from git:

```bash
git checkout HEAD~1 -- functions/functionName.js
firebase deploy --only functions:functionName
```
