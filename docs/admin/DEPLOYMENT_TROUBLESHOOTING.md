# Firebase Deployment Troubleshooting

## Current Issue
```
Error: Failed to make request to https://cloudresourcemanager.googleapis.com/v1/projects/akeko-b7b96
```

This error indicates a Firebase CLI authentication or network connectivity issue.

## Solutions to Try (in order)

### 1. Re-authenticate Firebase CLI
```bash
firebase logout
firebase login
```

Then retry:
```bash
firebase deploy --only functions:examEvaluate
```

### 2. Check Network Connectivity
```bash
# Test if you can reach Google APIs
curl -I https://cloudresourcemanager.googleapis.com

# Check Firebase project access
firebase projects:list
```

### 3. Use Service Account (if in CI/CD or headless environment)
```bash
# Set service account credentials
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account-key.json"

# Then deploy
firebase deploy --only functions:examEvaluate
```

### 4. Deploy via Firebase Console (Alternative Method)

If CLI continues to fail, you can deploy via the Firebase Console:

1. **Package the function code:**
   ```bash
   cd functions
   npm run build  # if you have a build step
   zip -r function-code.zip .
   ```

2. **Upload via Console:**
   - Go to: https://console.firebase.google.com/project/akeko-b7b96/functions
   - Find `examEvaluate` function
   - Click "Edit" → "Source" tab
   - Upload the modified `examAIHelpers.js` file
   - Click "Deploy"

### 5. Check Firebase CLI Version
```bash
# Check current version
firebase --version

# Update to latest
npm install -g firebase-tools@latest

# Retry deployment
firebase deploy --only functions:examEvaluate
```

### 6. Deploy All Functions (if single function deployment fails)
```bash
# Sometimes deploying all functions works when single function fails
firebase deploy --only functions
```

**Note:** This will deploy all functions, not just the modified one.

## Modified Files Summary

For manual deployment reference:

### File 1: `functions/examAIHelpers.js`
**Function:** `examEvaluate`
**Changes:** Added AI-determined correctness extraction for image-based questions

### File 2: `functions/generateTutorResponse.js`
**Function:** `generateTutorResponse`
**Changes:** Added vision model support for exam practice questions with images

### File 3: `lib/screens/exam_prep/exam_question_page.dart`
**Changes:** Pass imageUrl to tutor session when using "Teach Me This"

## Verification After Deployment

Once deployment succeeds, verify with:

```bash
# Check function deployment status
firebase functions:list

# View recent logs
firebase functions:log --only examEvaluate --limit 50
```

## Alternative: Direct Google Cloud Console Deployment

If Firebase CLI continues to fail:

1. Go to: https://console.cloud.google.com/functions/list?project=akeko-b7b96
2. Find `examEvaluate` function
3. Click "Edit"
4. Update the source code
5. Click "Deploy"

## Contact Support

If none of these work, you may need to:
- Check Firebase project permissions
- Verify billing is enabled
- Contact Firebase Support: https://firebase.google.com/support
