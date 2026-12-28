import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'firebase_options.dart';
import 'admin/admin_login_screen.dart';
import 'admin/admin_dashboard.dart';
import 'admin/shared/admin_theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // 1. Initialize Firebase
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
  } catch (e) {
    if (e.toString().contains('duplicate-app')) {
      debugPrint('Firebase already initialized, proceeding...');
    } else {
      debugPrint('Firebase initialization error: $e');
    }
  }

  // 2. Initialize App Check (non-web)
  try {
    if (!kIsWeb) {
      await FirebaseAppCheck.instance.activate(
        androidProvider: kDebugMode
            ? AndroidProvider.debug
            : AndroidProvider.playIntegrity,
        appleProvider: AppleProvider.debug,
      );
    }
  } catch (e) {
    debugPrint('App Check activation error: $e');
  }

  // 3. Load persisted light/dark preference
  await AdminThemeController.instance.load();

  runApp(const AkekoAdminDesktopApp());
}

class AkekoAdminDesktopApp extends StatelessWidget {
  const AkekoAdminDesktopApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: AdminThemeController.instance,
      builder: (context, mode, _) {
        return MaterialApp(
          title: 'Akeko+ Admin Console',
          theme: AdminTheme.light,
          darkTheme: AdminTheme.dark,
          themeMode: mode,
          debugShowCheckedModeBanner: false,
          home: const AdminAuthGate(),
        );
      },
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

        return _MemoizedAdminRoleGate(key: ValueKey(user.uid), user: user);
      },
    );
  }
}

/// Memoizes the admin role lookup per signed-in UID so theme switches or parent
/// rebuilds never trigger redundant Firestore reads.
class _MemoizedAdminRoleGate extends StatefulWidget {
  final User user;
  const _MemoizedAdminRoleGate({super.key, required this.user});

  @override
  State<_MemoizedAdminRoleGate> createState() => _MemoizedAdminRoleGateState();
}

class _MemoizedAdminRoleGateState extends State<_MemoizedAdminRoleGate> {
  late Future<bool> _isAdminFuture;

  @override
  void initState() {
    super.initState();
    _isAdminFuture = _checkIsAdmin(widget.user);
  }

  @override
  void didUpdateWidget(covariant _MemoizedAdminRoleGate oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.user.uid != widget.user.uid) {
      _isAdminFuture = _checkIsAdmin(widget.user);
    }
  }

  Future<bool> _checkIsAdmin(User user) async {
    try {
      final tokenResult = await user.getIdTokenResult();
      if (tokenResult.claims?['admin'] == true) {
        return true;
      }
    } catch (_) {}

    try {
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();

      if (userDoc.exists) {
        final data = userDoc.data();
        final role = (data?['role'] as String?)?.toLowerCase();
        if (role == 'admin' ||
            role == 'super_admin' ||
            role == 'superadmin' ||
            role == 'owner' ||
            data?['isAdmin'] == true) {
          return true;
        }
      }

      final adminDoc = await FirebaseFirestore.instance
          .collection('admins')
          .doc(user.uid)
          .get();

      return adminDoc.exists;
    } catch (e) {
      debugPrint('[AdminAuthGate] Error verifying admin role: $e');
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<bool>(
      future: _isAdminFuture,
      builder: (context, roleSnapshot) {
        if (roleSnapshot.connectionState == ConnectionState.waiting) {
          return Scaffold(
            body: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const CircularProgressIndicator(),
                  const SizedBox(height: 16),
                  Text(
                    'Verifying administrator privileges...',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                  ),
                ],
              ),
            ),
          );
        }

        if (roleSnapshot.data == true) {
          return const AdminDashboard();
        }

        return AdminAccessDeniedScreen(
          user: widget.user,
          onRetry: () => setState(() => _isAdminFuture = _checkIsAdmin(widget.user)),
        );
      },
    );
  }
}

class AdminAccessDeniedScreen extends StatelessWidget {
  final User user;
  final VoidCallback? onRetry;

  const AdminAccessDeniedScreen({
    super.key,
    required this.user,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final danger = AdminTheme.dangerColor(context);
    return Scaffold(
      body: Center(
        child: Container(
          constraints: const BoxConstraints(maxWidth: 460),
          padding: const EdgeInsets.all(24),
          child: Container(
            padding: const EdgeInsets.all(32),
            decoration: AdminTheme.cardDecoration(context, radius: 14),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 60,
                  height: 60,
                  decoration: BoxDecoration(
                    color: danger.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Icon(Icons.gpp_bad_outlined, size: 32, color: danger),
                ),
                const SizedBox(height: 18),
                Text(
                  'Administrator Access Required',
                  textAlign: TextAlign.center,
                  style: AdminTheme.headingStyle(context, fontSize: 22),
                ),
                const SizedBox(height: 10),
                Text(
                  'Signed in as ${user.email ?? user.uid}',
                  textAlign: TextAlign.center,
                  style: AdminTheme.monoStyle(
                    context,
                    fontSize: 13,
                    color: cs.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  'This account does not hold administrator privileges. Contact a system owner to provision your role via Firebase Console or Admin SDK.',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 24),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  alignment: WrapAlignment.center,
                  children: [
                    if (onRetry != null)
                      OutlinedButton.icon(
                        onPressed: onRetry,
                        icon: const Icon(Icons.refresh, size: 18),
                        label: const Text('Re-check Role'),
                      ),
                    FilledButton.icon(
                      onPressed: () => FirebaseAuth.instance.signOut(),
                      icon: const Icon(Icons.logout, size: 18),
                      label: const Text('Sign Out'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
