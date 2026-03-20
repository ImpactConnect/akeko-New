# Firestore Index Build Status

## Quick Check

**Index Status URL**: https://console.firebase.google.com/project/akeko-b7b96/firestore/indexes

## What to Look For

You should see indexes for these collection groups:
- ✅ Biology
- ✅ Chemistry  
- ✅ Physics
- ✅ Mathematics
- ✅ English
- ✅ Economics
- ✅ Commerce
- ✅ Geography
- ✅ Government
- ✅ Literature
- ✅ CRK
- ✅ Agricultural Science

## Index Status Meanings

| Status | Meaning | Action |
|--------|---------|--------|
| **Building** | Index is being created | Wait 5-15 minutes |
| **Enabled** | Index is ready to use | ✅ Good to go! |
| **Error** | Index creation failed | Check error message, may need to recreate |
| **Needs repair** | Index is corrupted | Delete and recreate |

## Deployment Timeline

- **Deployed**: March 20, 2026 at ~12:20 PM
- **Expected Ready**: ~12:35 PM (15 minutes later)
- **Current Time**: Check your clock

## Testing After Index Build

Once all indexes show "Enabled":

1. **Open the app**
2. **Navigate to**: JAMB → Biology → 2025 → Practice Mode
3. **Select**: 10 questions
4. **Expected Result**: Questions display as 1, 2, 3, 4, 5, 6, 7, 8, 9, 10

## If You Get "FAILED_PRECONDITION" Error

This means the index is still building. Wait a few more minutes and try again.

The error will look like:
```
Failed to fetch questions: [firebase_functions/internal] INTERNAL
```

And in the function logs:
```
FAILED_PRECONDITION: The query requires an index
```

## Checking Index Build Progress

Run this command to see recent function logs:
```bash
firebase functions:log --only fetchExamQuestions
```

Look for:
- ❌ "FAILED_PRECONDITION" = Index still building
- ✅ "SUCCESS! Returning X questions" = Index ready!

## Force Refresh

If indexes show "Enabled" but app still fails:

1. **Clear app cache** (in Android settings)
2. **Restart the app**
3. **Try a different subject** (to verify it's not subject-specific)

## Adding More Subjects

If you need to add a new subject (e.g., "Accounting"):

1. Edit `firestore.indexes.json`
2. Copy an existing subject block
3. Change `"collectionGroup": "Biology"` to `"collectionGroup": "Accounting"`
4. Deploy: `firebase deploy --only firestore:indexes`
5. Wait 5-15 minutes

## Common Issues

### Issue: "Index still building after 30 minutes"
**Solution**: Check Firebase Console for errors. May need to delete and recreate.

### Issue: "Works for Biology but not Chemistry"
**Solution**: Chemistry index may still be building. Check console.

### Issue: "Questions still out of order"
**Solution**: 
1. Verify `question_number` is stored as integer (not string)
2. Delete old questions and re-upload
3. Check function logs for sorting confirmation

## Contact Support

If indexes fail to build after 1 hour, contact Firebase Support with:
- Project ID: akeko-b7b96
- Index collection group name
- Error message from console
