# Firestore Security Rules for Admin Panel

## Issue

Getting `[cloud_firestore/permission-denied] Missing or insufficient permissions` when trying to access questions in the cleanup tool.

## Solution

Update your Firestore security rules to allow admin users to read and delete questions.

## Firestore Rules

Add these rules to your Firestore security rules (Firebase Console → Firestore Database → Rules):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // Helper function to check if user is admin
    function isAdmin() {
      return request.auth != null && 
             get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    
    // Exam configuration - admins can read and write
    match /exam_config/{examType} {
      allow read: if isAdmin();
      allow write: if isAdmin();
    }
    
    // Past questions - admins can read, write, and delete
    match /past_questions/{examType}/{subject}/{questionId} {
      allow read: if isAdmin();
      allow write: if isAdmin();
      allow delete: if isAdmin();
    }
    
    // Allow listing subcollections for admins
    match /past_questions/{examType}/{subject=**} {
      allow read: if isAdmin();
      allow write: if isAdmin();
      allow delete: if isAdmin();
    }
    
    // Users collection - for role checking
    match /users/{userId} {
      allow read: if request.auth.uid == userId || isAdmin();
      allow write: if request.auth.uid == userId || isAdmin();
    }
    
    // Default deny all other access
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

## Step-by-Step Setup

1. **Go to Firebase Console**
   - Navigate to your project
   - Go to Firestore Database
   - Click on "Rules" tab

2. **Replace the existing rules** with the rules above

3. **Publish the rules**
   - Click "Publish" button
   - Wait for deployment (usually 1-2 minutes)

4. **Verify admin role**
   - Make sure your user has `role: 'admin'` in the `users/{userId}` document
   - Check: Firebase Console → Firestore → users collection → your user document

5. **Test the cleanup tool**
   - Go back to the app
   - Click "Cleanup Orphans" button
   - Click "Scan for Orphans"
   - It should now work without permission errors

## User Document Structure

Your user document should look like:

```json
{
  "uid": "user-id-here",
  "email": "admin@example.com",
  "role": "admin",
  "name": "Admin Name",
  "createdAt": "2024-01-01T00:00:00Z"
}
```

## Troubleshooting

### Still getting permission denied?

1. **Check user role**
   - Go to Firestore → users collection
   - Find your user document
   - Verify `role` field is exactly `"admin"` (case-sensitive)

2. **Check authentication**
   - Make sure you're logged in
   - Check browser console for auth errors
   - Try logging out and back in

3. **Check rules deployment**
   - Go to Firestore Rules tab
   - Verify your rules are published (green checkmark)
   - Wait a few minutes for rules to propagate

4. **Check collection paths**
   - Verify your questions are stored at: `past_questions/{examType}/{subject}/{questionId}`
   - If stored elsewhere, update the rules accordingly

## Security Considerations

- These rules only allow admins to access questions
- Regular users cannot read or modify questions
- The `isAdmin()` function checks the user's role in the users collection
- All other collections are denied by default

## Alternative: Development Rules (Testing Only)

If you're testing and want to allow all authenticated users temporarily:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

⚠️ **WARNING**: Only use this for development/testing. Always use proper security rules in production.

## Related Files

- `lib/admin/exam_prep/cleanup_orphaned_questions.dart` - Cleanup tool
- `lib/services/exam_prep_service.dart` - Exam prep service
- `lib/admin/exam_prep/exam_prep_dashboard.dart` - Admin dashboard
