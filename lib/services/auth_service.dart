import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AuthService {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  final GoogleSignIn _googleSignIn = GoogleSignIn.instance;

  Future<UserCredential?> signInWithGoogle() async {
    try {
      await _googleSignIn.initialize(
        serverClientId:
            '989002226977-sm8deeu6q5io1qmnt40creht8vjhgr9a.apps.googleusercontent.com',
      );
      GoogleSignInAccount googleUser;
      try {
        googleUser = await _googleSignIn.authenticate(
          scopeHint: const ['email'],
        );
      } on GoogleSignInException catch (e) {
        debugPrint(
          '[AuthService] Google authenticate failed: code=${e.code}, desc=${e.description}, details=${e.details}. Attempting signOut+retry...',
        );
        // Workaround for Account reauth failures observed on Android 14 (Credential Manager).
        await _googleSignIn.signOut();
        googleUser = await _googleSignIn.authenticate(
          scopeHint: const ['email'],
        );
      }
      // authenticate() throws on failure; no null account when it succeeds.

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
      if (googleAuth.idToken == null) {
        debugPrint(
          '[AuthService] idToken is null from GoogleSignInAuthentication. Ensure Android SHA-1/SHA-256 in Firebase and correct serverClientId.',
        );
      }
      final credential = GoogleAuthProvider.credential(
        idToken: googleAuth.idToken,
      );

      return await _auth.signInWithCredential(credential);
    } on FirebaseAuthException catch (e) {
      debugPrint(
        '[AuthService] FirebaseAuthException during Google sign-in: code=${e.code}, message=${e.message}',
      );
      return null;
    } catch (e) {
      debugPrint('[AuthService] Unexpected error during Google sign-in: $e');
      return null;
    }
  }
}
