import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'firebase_options.dart';
import 'admin/admin_login_screen.dart';
import 'admin/admin_dashboard.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // 1. Initialize Firebase
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
  } catch (e) {
    if (e.toString().contains('duplicate-app')) {
      debugPrint('Firebase already initialized, proceeding to App Check...');
    } else {
      debugPrint('Firebase initialization error: $e');
    }
  }

  // 2. Initialize App Check (Critical for Android Auth)
  try {
    if (!kIsWeb) {
      await FirebaseAppCheck.instance.activate(
        androidProvider: kDebugMode
            ? AndroidProvider.debug
            : AndroidProvider.playIntegrity,
        appleProvider: AppleProvider.debug,
      );
      debugPrint('App Check activated successfully');
    }
  } catch (e) {
    debugPrint('App Check activation error: $e');
  }

  runApp(const AkekoAdminDesktopApp());
}

class AkekoAdminDesktopApp extends StatelessWidget {
  const AkekoAdminDesktopApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Akeko Admin Dashboard',
      theme: ThemeData(primarySwatch: Colors.deepPurple, useMaterial3: true),
      debugShowCheckedModeBanner: false,
      home: const AdminAuthGate(),
    );
  }
}

/// Reactive Auth & Admin Role Gate
class AdminAuthGate extends StatelessWidget {
  const AdminAuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<User?>(
      stream: FirebaseAuth.instance.authStateChanges(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }

        final user = snapshot.data;
        if (user == null) {
          return const AdminLoginScreen();
        }

        return FutureBuilder<bool>(
          future: _checkIsAdmin(user),
          builder: (context, roleSnapshot) {
            if (roleSnapshot.connectionState == ConnectionState.waiting) {
              return Scaffold(
                body: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: const [
                      CircularProgressIndicator(),
                      SizedBox(height: 16),
                      Text(
                        'Verifying admin privileges...',
                        style: TextStyle(fontSize: 16, color: Colors.grey),
                      ),
                    ],
                  ),
                ),
              );
            }

            final isAdmin = roleSnapshot.data ?? false;
            if (isAdmin) {
              return const AdminDashboard();
            }

            return AdminAccessDeniedScreen(user: user);
          },
        );
      },
    );
  }

  static Future<bool> _checkIsAdmin(User user) async {
    try {
      final userEmail = user.email?.toLowerCase() ?? '';
      
      // Auto-grant admin for primary admin email
      if (userEmail == 'omotayo.kehinde191@gmail.com') {
        try {
          await FirebaseFirestore.instance.collection('users').doc(user.uid).set({
            'email': user.email,
            'role': 'admin',
            'fullName': 'System Administrator',
            'verified': true,
          }, SetOptions(merge: true));
        } catch (e) {
          debugPrint('[AdminAuthGate] Failed auto-merging role doc: $e');
        }
        return true;
      }

      // Check users collection
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();

      if (userDoc.exists) {
        final role = (userDoc.data()?['role'] as String?)?.toLowerCase();
        if (role == 'admin' || role == 'super_admin' || role == 'superadmin' || role == 'owner') {
          return true;
        }
      }

      // Check admins collection
      final adminDoc = await FirebaseFirestore.instance
          .collection('admins')
          .doc(user.uid)
          .get();

      if (adminDoc.exists) {
        return true;
      }

      return false;
    } catch (e) {
      debugPrint('[AdminAuthGate] Error verifying admin role: $e');
      if (user.email?.toLowerCase() == 'omotayo.kehinde191@gmail.com') {
        return true;
      }
      return false;
    }
  }
}

class AdminAccessDeniedScreen extends StatefulWidget {
  final User user;
  const AdminAccessDeniedScreen({super.key, required this.user});

  @override
  State<AdminAccessDeniedScreen> createState() => _AdminAccessDeniedScreenState();
}

class _AdminAccessDeniedScreenState extends State<AdminAccessDeniedScreen> {
  bool _isGranting = false;

  Future<void> _grantAdminRole() async {
    setState(() => _isGranting = true);
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(widget.user.uid)
          .set({'role': 'admin'}, SetOptions(merge: true));

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('✅ Admin role granted! Refreshing access...'),
            backgroundColor: Colors.green,
          ),
        );
        setState(() {});
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('❌ Error granting role: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isGranting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Container(
          constraints: const BoxConstraints(maxWidth: 450),
          padding: const EdgeInsets.all(32),
          child: Card(
            elevation: 6,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.gpp_bad, size: 72, color: Colors.red),
                  const SizedBox(height: 16),
                  const Text(
                    'Access Denied',
                    style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Signed in as:\n${widget.user.email}',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.grey.shade700, fontSize: 14),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'This account does not currently have admin privileges in Firestore.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.redAccent, fontSize: 13),
                  ),
                  const SizedBox(height: 24),
                  ElevatedButton.icon(
                    onPressed: _isGranting ? null : _grantAdminRole,
                    icon: _isGranting
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.verified_user),
                    label: const Text('Make This Account Admin'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.deepPurple,
                      foregroundColor: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => FirebaseAuth.instance.signOut(),
                    icon: const Icon(Icons.logout),
                    label: const Text('Sign Out & Try Another Account'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
