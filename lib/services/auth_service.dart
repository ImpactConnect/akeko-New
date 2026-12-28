import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../routes/app_routes.dart';

/// User-facing error surfaced when Google or Firebase authentication fails.
class GoogleAuthException implements Exception {
  final String message;
  final String? code;

  const GoogleAuthException(this.message, {this.code});

  @override
  String toString() => message;
}

class AuthService {
  static const String _webServerClientId =
      '989002226977-sm8deeu6q5io1qmnt40creht8vjhgr9a.apps.googleusercontent.com';

  static Future<void>? _initFuture;

  final FirebaseAuth _auth = FirebaseAuth.instance;
  final GoogleSignIn _googleSignIn = GoogleSignIn.instance;

  Future<void> _ensureInitialized() async {
    final existing = _initFuture;
    if (existing != null) {
      await existing;
      return;
    }

    final future = _googleSignIn.initialize(
      serverClientId: _webServerClientId,
    );
    _initFuture = future;
    try {
      await future;
    } catch (_) {
      // Allow re-initialization if a transient init error occurred.
      if (identical(_initFuture, future)) {
        _initFuture = null;
      }
      rethrow;
    }
  }

  /// Signs in with Google and returns the Firebase [UserCredential], or `null`
  /// if the user cancelled the prompt. Throws [GoogleAuthException] on failure.
  Future<UserCredential?> signInWithGoogle() async {
    try {
      await _ensureInitialized();

      GoogleSignInAccount googleUser;
      try {
        googleUser = await _googleSignIn.authenticate(
          scopeHint: const ['email'],
        );
      } on GoogleSignInException catch (e) {
        if (e.code == GoogleSignInExceptionCode.canceled) {
          return null;
        }
        if (e.code == GoogleSignInExceptionCode.clientConfigurationError ||
            e.code == GoogleSignInExceptionCode.providerConfigurationError) {
          debugPrint(
            '[AuthService] Google configuration error: code=${e.code}, desc=${e.description}, details=${e.details}',
          );
          throw GoogleAuthException(
            'Google Sign-In is not configured properly for this build (${e.description ?? e.code.name}).',
            code: e.code.name,
          );
        }

        debugPrint(
          '[AuthService] Google authenticate failed: code=${e.code}, desc=${e.description}, details=${e.details}. Attempting signOut+retry...',
        );
        // Workaround for transient Credential Manager account reauth failures on Android 14+.
        try {
          await _googleSignIn.signOut();
          googleUser = await _googleSignIn.authenticate(
            scopeHint: const ['email'],
          );
        } on GoogleSignInException catch (retryError) {
          if (retryError.code == GoogleSignInExceptionCode.canceled) {
            return null;
          }
          throw GoogleAuthException(
            _friendlyGoogleError(retryError),
            code: retryError.code.name,
          );
        }
      }

      // Store display name (and email) for pre-filling profile completion forms.
      try {
        final prefs = await SharedPreferences.getInstance();
        if (googleUser.displayName != null &&
            googleUser.displayName!.isNotEmpty) {
          await prefs.setString('prefill_full_name', googleUser.displayName!);
        }
        if (googleUser.email.isNotEmpty) {
          await prefs.setString('prefill_email', googleUser.email);
        }
      } catch (e) {
        debugPrint('[AuthService] Failed to store prefill details: $e');
      }

      final googleAuth = googleUser.authentication;
      if (googleAuth.idToken == null || googleAuth.idToken!.isEmpty) {
        debugPrint(
          '[AuthService] idToken is null from GoogleSignInAuthentication. Ensure Android SHA-1/SHA-256 in Firebase and correct serverClientId.',
        );
        throw const GoogleAuthException(
          'Google Sign-In did not return an identity token. Verify SHA-1/SHA-256 and OAuth client config.',
          code: 'missing-id-token',
        );
      }

      final credential = GoogleAuthProvider.credential(
        idToken: googleAuth.idToken,
      );

      return await _auth.signInWithCredential(credential);
    } on GoogleAuthException {
      rethrow;
    } on FirebaseAuthException catch (e) {
      debugPrint(
        '[AuthService] FirebaseAuthException during Google sign-in: code=${e.code}, message=${e.message}',
      );
      throw GoogleAuthException(
        _friendlyFirebaseAuthError(e),
        code: e.code,
      );
    } catch (e) {
      debugPrint('[AuthService] Unexpected error during Google sign-in: $e');
      throw GoogleAuthException(
        'Google sign-in failed: $e',
      );
    }
  }

  /// Resolves the next route after a successful Google sign-in or sign-up.
  static Future<String> resolvePostAuthRoute(UserCredential cred) async {
    final isNewUser = cred.additionalUserInfo?.isNewUser ?? false;
    if (isNewUser) {
      return AppRoutes.roleSelection;
    }

    final user = cred.user;
    if (user == null) {
      return AppRoutes.welcome;
    }

    if (user.emailVerified == false) {
      return AppRoutes.emailVerification;
    }

    final userDoc = await FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .get();
    final userData = userDoc.data();
    final role = userData?['role'];
    final hasRole = role is String && role.isNotEmpty;

    return hasRole ? AppRoutes.home : AppRoutes.roleSelection;
  }

  static String _friendlyGoogleError(GoogleSignInException e) {
    switch (e.code) {
      case GoogleSignInExceptionCode.canceled:
        return 'Google sign-in was cancelled.';
      case GoogleSignInExceptionCode.interrupted:
        return 'Google sign-in was interrupted. Please try again.';
      case GoogleSignInExceptionCode.uiUnavailable:
        return 'Google sign-in UI is unavailable on this device.';
      case GoogleSignInExceptionCode.clientConfigurationError:
      case GoogleSignInExceptionCode.providerConfigurationError:
        return 'Google Sign-In configuration error (${e.description ?? e.code.name}).';
      case GoogleSignInExceptionCode.userMismatch:
        return 'Selected Google account does not match the active session.';
      case GoogleSignInExceptionCode.unknownError:
        return e.description?.isNotEmpty == true
            ? e.description!
            : 'Unable to sign in with Google. Check Google Play Services and network connectivity.';
    }
  }

  static String _friendlyFirebaseAuthError(FirebaseAuthException e) {
    switch (e.code) {
      case 'network-request-failed':
        return 'Network error while connecting to Firebase. Check your internet connection.';
      case 'user-disabled':
        return 'This account has been disabled. Contact support.';
      case 'account-exists-with-different-credential':
        return 'An account already exists with this email using a different sign-in method.';
      case 'invalid-credential':
        return 'Google credentials could not be verified. Please try again.';
      default:
        return e.message?.isNotEmpty == true
            ? e.message!
            : 'Firebase authentication failed (${e.code}).';
    }
  }
}
