# Admin Post Deletion - Firestore Security Rules Update

## Issue
Admin users cannot delete community posts from the admin panel because the current Firestore security rules only allow post authors to delete their own posts.

## Solution
Update the Firestore security rules to allow admins to delete posts from both the general `posts` collection and hub-specific posts.

## Updated Rules

### 1. General Posts Collection (posts/{postId})

**Current Rule (Line 23-42):**
```javascript
// Posts collection
match /posts/{postId} {
  // Anyone can read posts
  allow read: if true;

  // Authors can create their own posts
  allow create: if isSignedIn() && request.resource.data.authorId == request.auth.uid;

  // Authors can fully update/delete their own posts
  allow update, delete: if isPostOwner(resource.data);

  // Non-owners can update engagement-only fields (likes, comments count, reposts, poll votes)
  allow update: if isSignedIn() &&
    request.resource.data.diff(resource.data).changedKeys().hasOnly([
      'likeCount', 'likedBy', 'commentCount', 'repostCount', 'userVotes', 'pollOptions'
    ]);
  
  // ... subcollections ...
}
```

**Updated Rule:**
```javascript
// Posts collection
match /posts/{postId} {
  // Anyone can read posts
  allow read: if true;

  // Authors can create their own posts
  allow create: if isSignedIn() && request.resource.data.authorId == request.auth.uid;

  // Authors OR ADMINS can fully update/delete posts
  allow update, delete: if isPostOwner(resource.data) || isAdmin();

  // Non-owners can update engagement-only fields (likes, comments count, reposts, poll votes)
  allow update: if isSignedIn() &&
    request.resource.data.diff(resource.data).changedKeys().hasOnly([
      'likeCount', 'likedBy', 'commentCount', 'repostCount', 'userVotes', 'pollOptions'
    ]);
  
  // ... subcollections ...
}
```

**Change Summary:**
- Line 32: Changed from `allow update, delete: if isPostOwner(resource.data);`
- To: `allow update, delete: if isPostOwner(resource.data) || isAdmin();`

### 2. Hub Posts (Already Correct)

The hub posts already have admin delete permissions (line 766-789):

```javascript
match /posts/{postId} {
  // ... read rules ...
  
  allow create: if isSignedIn() && 
    (request.resource.data.authorId == request.auth.uid || isAdmin());
    
  allow update, delete: if isSignedIn() && 
    (resource.data.authorId == request.auth.uid || isAdmin() || 
     // Hub Creator/Admin can delete any post in their hub
     exists(/databases/$(database)/documents/communityHubs/$(hubId)/members/$(request.auth.uid)) && 
     get(/databases/$(database)/documents/communityHubs/$(hubId)/members/$(request.auth.uid)).data.role in ['admin', 'mentor']
    );
  
  // ... engagement rules ...
}
```

This already allows:
- Post author to delete
- Global admins to delete
- Hub admins/mentors to delete posts in their hub

## Implementation Steps

1. **Open Firebase Console**
   - Go to https://console.firebase.google.com
   - Select your project

2. **Navigate to Firestore Rules**
   - Click "Firestore Database" in the left sidebar
   - Click the "Rules" tab

3. **Update the Rules**
   - Find the `match /posts/{postId}` section (around line 23)
   - Change line 32 from:
     ```javascript
     allow update, delete: if isPostOwner(resource.data);
     ```
   - To:
     ```javascript
     allow update, delete: if isPostOwner(resource.data) || isAdmin();
     ```

4. **Publish the Rules**
   - Click "Publish" button
   - Wait for confirmation

5. **Test the Changes**
   - Log in to the admin panel
   - Navigate to Community → Posts tab
   - Try deleting a user post
   - Should now succeed without permission errors

## Alternative: Update Local Rules File

If you're managing rules via the Firebase CLI:

1. **Edit `firestore.rules` file**
   - Open the file in your project root
   - Make the change described above

2. **Deploy the rules**
   ```bash
   firebase deploy --only firestore:rules
   ```

## Security Considerations

✅ **Safe**: This change only grants delete permissions to users with admin role
✅ **Verified**: Admin status is checked via the `isAdmin()` function which validates:
   - User has `role: 'admin'` or `role: 'Admin'` in their user document, OR
   - User exists in the `admins` collection

⚠️ **Important**: Ensure only trusted users have admin role in your system

## Testing Checklist

After deploying the rules:

- [ ] Admin can view posts in admin panel
- [ ] Admin can delete general community posts
- [ ] Admin can delete hub-specific posts
- [ ] Regular users can still delete their own posts
- [ ] Regular users CANNOT delete other users' posts
- [ ] Post engagement (likes, comments) still works for all users

## Rollback Plan

If issues occur, revert to the original rule:

```javascript
allow update, delete: if isPostOwner(resource.data);
```

Then redeploy the rules.

---

**Date Created**: March 27, 2026  
**Related Files**: 
- `firestore.rules` (line 32)
- `lib/screens/admin/admin_posts_management_view.dart`
