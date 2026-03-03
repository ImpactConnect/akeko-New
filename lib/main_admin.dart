import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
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
      home: StreamBuilder<User?>(
        stream: FirebaseAuth.instance.authStateChanges(),
        builder: (context, snapshot) {
          // Show loading while checking auth state
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Scaffold(
              body: Center(child: CircularProgressIndicator()),
            );
          }

          // If user is signed in, show dashboard
          if (snapshot.hasData) {
            return const AdminDashboard();
          }

          // Otherwise, show login screen
          return const AdminLoginScreen();
        },
      ),
    );
  }
}
