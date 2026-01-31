class FirebaseErrorMessages {
  static String getAuthError(String code) {
    switch (code) {
      case 'email-already-in-use':
        return 'This email is already registered. Try signing in instead.';
      case 'weak-password':
        return 'Password should be at least 6 characters with numbers and letters.';
      case 'invalid-email':
        return 'Please enter a valid email address.';
      case 'user-not-found':
        return 'No account found with this email. Sign up to create one.';
      case 'wrong-password':
        return 'Incorrect password. Try again or reset your password.';
      case 'network-request-failed':
        return 'Connection issue. Check your internet and try again.';
      case 'too-many-requests':
        return 'Too many attempts. Please wait a few minutes and try again.';
      case 'user-disabled':
        return 'This account has been disabled. Contact support for help.';
      case 'operation-not-allowed':
        return 'This sign-in method is not enabled. Contact support.';
      case 'invalid-credential':
        return 'The credentials provided are invalid. Please try again.';
      case 'account-exists-with-different-credential':
        return 'An account already exists with this email using a different sign-in method.';
      default:
        return 'Something went wrong. Please try again.';
    }
  }

  static String getFirestoreError(String code) {
    switch (code) {
      case 'permission-denied':
        return 'You don\'t have permission to perform this action.';
      case 'not-found':
        return 'The requested data was not found.';
      case 'already-exists':
        return 'This data already exists.';
      case 'resource-exhausted':
        return 'Too many requests. Please try again later.';
      case 'unauthenticated':
        return 'Please sign in to continue.';
      case 'unavailable':
        return 'Service temporarily unavailable. Please try again.';
      case 'deadline-exceeded':
        return 'Operation timed out. Check your connection and try again.';
      default:
        return 'Database error. Please try again.';
    }
  }

  static String getStorageError(String code) {
    switch (code) {
      case 'unauthorized':
        return 'You don\'t have permission to upload this file.';
      case 'canceled':
        return 'Upload was canceled.';
      case 'unknown':
        return 'An unknown error occurred during upload.';
      case 'object-not-found':
        return 'File not found.';
      case 'bucket-not-found':
        return 'Storage bucket not found.';
      case 'project-not-found':
        return 'Project not found.';
      case 'quota-exceeded':
        return 'Storage quota exceeded.';
      case 'unauthenticated':
        return 'Please sign in to upload files.';
      case 'retry-limit-exceeded':
        return 'Upload failed after multiple retries. Please try again.';
      default:
        return 'Upload failed. Please try again.';
    }
  }
}
