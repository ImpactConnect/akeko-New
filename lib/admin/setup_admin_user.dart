import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// One-time setup script to create admin user in Firebase
///
/// USAGE:
/// 1. Run this from a button in the admin app
/// 2. Or use Firebase Console to manually create the user
///
/// This creates:
/// - Firebase Auth user with email/password
/// - Firestore user document with role: 'admin'

class AdminUserSetup {
  static Future<void> createAdminUser({
    required String email,
    required String password,
  }) async {
    try {
      // Create Firebase Auth user
      final userCredential = await FirebaseAuth.instance
          .createUserWithEmailAndPassword(email: email, password: password);

      final uid = userCredential.user!.uid;

      // Create Firestore user document with admin role
      await FirebaseFirestore.instance.collection('users').doc(uid).set({
        'email': email,
        'role': 'admin',
        'fullName': 'System Administrator',
        'createdAt': FieldValue.serverTimestamp(),
        'verified': true,
      });

      print('✅ Admin user created successfully!');
      print('Email: $email');
      print('UID: $uid');
    } on FirebaseAuthException catch (e) {
      if (e.code == 'email-already-in-use') {
        debugPrint(
          '⚠️ Email already exists. Attempting to login and update role to admin...',
        );

        try {
          // Sign in to get the UID
          final cred = await FirebaseAuth.instance.signInWithEmailAndPassword(
            email: email,
            password: password,
          );

          // Update role
          await FirebaseFirestore.instance
              .collection('users')
              .doc(cred.user!.uid)
              .set({'role': 'admin'}, SetOptions(merge: true));

          debugPrint('✅ User role updated to admin!');
        } on FirebaseAuthException catch (se) {
          debugPrint(
            '❌ Sign-in failed during setup: [${se.code}] ${se.message}',
          );
          if (se.code == 'invalid-credential') {
            debugPrint(
              '💡 TIP: On Android debug builds, this often means the SHA-1 fingerprint or App Check debug token is not registered in Firebase Console.',
            );
          }
          rethrow;
        }
      } else {
        debugPrint('❌ Error creating admin user: [${e.code}] ${e.message}');
        rethrow;
      }
    } catch (e) {
      debugPrint('❌ Unexpected error: $e');
      rethrow;
    }
  }

  /// Call this from a temporary button in admin_dashboard.dart
  /// Example:
  /// ```dart
  /// ElevatedButton(
  ///   onPressed: () async {
  ///     await AdminUserSetup.setupDefaultAdmin();
  ///   },
  ///   child: const Text('Setup Admin'),
  /// ),
  /// ```
  static Future<void> setupDefaultAdmin() async {
    await createAdminUser(
      email: 'omotayo.kehinde191@gmail.com',
      password: '07032196863Ty#',
    );
  }
}
