# Question Ordering Fix - Deployment Guide

## Overview

This guide walks you through deploying the question ordering fix to production. Follow these steps in order to ensure a smooth deployment.

## Prerequisites

- Firebase CLI installed and configured
- Admin access to Firebase Console
- Backup of production database (recommended)
- Access to deploy cloud functions

## Phase 1: Deploy Firestore Indexes (Do This First)

### Step 1: Deploy Indexes

The `firestore.indexes.json` file has been created with the necessary composite indexes.

**Option A: Deploy via Firebase CLI**
```bash
firebase deploy --only firestore:indexes
```

**Option B: Create Manually in Firebase Console**
1. Go to Firebase Console → Firestore Database → Indexes
2. Click "Create Index"
3. Create these three indexes:

**Index 1: year + question_number**
- Collection: `past_questions` (Collection group)
- Fields:
  - `year` (Ascending)
  - `question_number` (Ascending)

**Index 2: type + question_number**
- Collection: `past_questions` (Collection group)
- Fields:
  - `type` (Ascending)
  - `question_number` (Ascending)

**Index 3: year + type + question_number**
- Collection: `past_questions` (Collection group)
- Fields:
  - `year` (Ascending)
  - `type` (Ascending)
  - `question_number` (Ascending)

### Step 2: Wait for Index Creation

- Index creation can take 24-48 hours for large databases
- Check status in Firebase Console → Firestore → Indexes
- Wait until all indexes show "Enabled" status before proceeding

## Phase 2: Deploy Cloud Function

### Step 1: Test Locally (Optional but Recommended)

```bash
cd functions
npm install
firebase emulators:start --only functions
```

Test the function with sample data to ensure it works correctly.

### Step 2: Deploy to Production

```bash
firebase deploy --only functions:fetchExamQuestions
```

### Step 3: Verify Deployment

1. Check Firebase Console → Functions
2. Verify `fetchExamQuestions` shows as deployed
3. Check function logs for any errors:
```bash
firebase functions:log --only fetchExamQuestions
```

## Phase 3: Deploy Flutter App Updates

### Step 1: Test in Development

1. Run the admin app locally
2. Test bulk upload with sample JSON
3. Verify questions display in correct order
4. Test the migration tool

### Step 2: Build and Deploy Admin App

**For Web:**
```bash
flutter build web --target lib/main_admin.dart
firebase deploy --only hosting
```

**For Android:**
```bash
flutter build apk --target lib/main_admin.dart --release
# Upload to Play Store or distribute APK
```

## Phase 4: Run Data Migration

### Important: Backup First!

Before running migration, backup your Firestore database:
1. Go to Firebase Console → Firestore
2. Export data to Cloud Storage
3. Wait for export to complete

### Step 1: Run Migration Tool

1. Open the admin panel
2. Click "Migrate Question Numbers" button
3. Choose migration option:
   - "Migrate All Questions" - for all subjects
   - "Migrate Specific Subject" - for one subject at a time

### Step 2: Monitor Migration Progress

- Watch the progress dialog
- Check for any error messages
- Verify completion message

### Step 3: Verify Migration Results

1. Go to "Manage Questions" tab
2. Select a subject
3. Verify questions display in sequential order (1, 2, 3...)
4. Check multiple subjects to ensure all were migrated

## Phase 5: Testing and Verification

### Admin Panel Testing

- [ ] Upload JSON with 20 questions numbered 1-20
- [ ] Verify questions display in order 1-20
- [ ] Filter by year, verify order maintained
- [ ] Filter by type, verify order maintained
- [ ] Upload passage-based questions (Q1-10)
- [ ] Verify passage questions stay together
- [ ] Upload JSON without question_number
- [ ] Verify auto-assignment works (1, 2, 3...)
- [ ] Upload invalid JSON
- [ ] Verify validation errors display correctly

### User App Testing

- [ ] Open user app practice mode
- [ ] Select a subject
- [ ] Verify questions appear in correct order
- [ ] Test with different years
- [ ] Test with different question types
- [ ] Verify no data truncation

### Cloud Function Testing

Monitor cloud function logs:
```bash
firebase functions:log --only fetchExamQuestions --limit 50
```

Look for:
- Successful query execution
- Correct ordering in logs
- No errors or timeouts

## Phase 6: Monitoring (First 48 Hours)

### Day 1-2 Monitoring Checklist

- [ ] Check Firebase Console → Functions → Logs every 4 hours
- [ ] Monitor error rates in Firebase Console
- [ ] Check Firestore index status (should be "Enabled")
- [ ] Collect admin feedback on question ordering
- [ ] Monitor user reports for any issues
- [ ] Check app crash reports

### What to Look For

**Good Signs:**
- Questions display in sequential order
- No increase in error rates
- Admins report improved experience
- Users report correct question order

**Warning Signs:**
- Firestore index errors in logs
- Questions still appearing out of order
- Increased error rates
- User complaints about missing questions

## Rollback Plan (If Needed)

If critical issues occur, you can rollback:

### Rollback Cloud Function
```bash
# List previous versions
firebase functions:list

# Rollback to previous version
firebase functions:rollback fetchExamQuestions
```

### Rollback Flutter App
- Redeploy previous version from version control
- Or use Firebase Hosting rollback feature

### Restore Database (Last Resort)
- Use the backup created before migration
- Import from Cloud Storage

## Post-Deployment Tasks

### Update Documentation
- [ ] Mark deployment as complete in project docs
- [ ] Update admin user guide with new features
- [ ] Document any issues encountered

### Communicate with Stakeholders
- [ ] Notify admins of new validation features
- [ ] Share bulk upload format guide
- [ ] Provide training on migration tool if needed

### Mark Bug as Resolved
- [ ] Verify all acceptance criteria met
- [ ] Close related bug tickets
- [ ] Update project status

## Troubleshooting

### Issue: "Index not found" errors

**Solution:**
- Wait for indexes to finish building (24-48 hours)
- Check Firebase Console → Firestore → Indexes
- Verify indexes show "Enabled" status

### Issue: Questions still out of order

**Solution:**
- Run migration tool again
- Check if question_number field exists in Firestore
- Verify cloud function deployed correctly

### Issue: Validation too strict

**Solution:**
- Review validation rules in `manage_questions_view.dart`
- Adjust if needed based on admin feedback
- Redeploy admin app

### Issue: Cloud function timeout

**Solution:**
- Check function logs for specific errors
- Verify Firestore indexes are enabled
- Consider increasing function timeout if needed

## Success Criteria

Deployment is successful when:

✅ All Firestore indexes show "Enabled" status
✅ Cloud function deploys without errors
✅ Admin app deploys successfully
✅ Migration completes for all subjects
✅ Questions display in sequential order in admin view
✅ Questions display in sequential order in user app
✅ Validation catches invalid JSON uploads
✅ No increase in error rates
✅ Positive feedback from admins and users

## Support

If you encounter issues during deployment:
1. Check this guide for troubleshooting steps
2. Review Firebase Console logs
3. Check the design document for technical details
4. Contact technical support if issues persist

## Deployment Checklist Summary

- [ ] Phase 1: Deploy Firestore indexes (wait 24-48 hours)
- [ ] Phase 2: Deploy cloud function
- [ ] Phase 3: Deploy Flutter app updates
- [ ] Phase 4: Backup database and run migration
- [ ] Phase 5: Complete testing checklist
- [ ] Phase 6: Monitor for 48 hours
- [ ] Post-deployment: Update docs and communicate

---

**Last Updated:** [Current Date]
**Version:** 1.0
**Status:** Ready for Production Deployment
