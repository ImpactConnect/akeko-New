import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:async';
import '../../routes/app_routes.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _checkAuthAndRoute();
  }

  Future<void> _checkAuthAndRoute() async {
    // Show splash for at least 2 seconds
    await Future.delayed(const Duration(seconds: 2));

    if (!mounted) return;

    // Check if user has seen onboarding
    final prefs = await SharedPreferences.getInstance();
    final hasSeenOnboarding = prefs.getBool('hasSeenOnboarding') ?? false;

    if (!mounted) return;

    if (!hasSeenOnboarding) {
      // First time user -> Show onboarding slides
      Navigator.pushReplacementNamed(context, AppRoutes.onboarding);
      return;
    }

    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      // User is already signed in
      Navigator.pushReplacementNamed(context, AppRoutes.home);
    } else {
      // User not signed in -> Welcome Screen
      Navigator.pushReplacementNamed(context, AppRoutes.welcome);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor:
          Colors.white, // Ensure white background as per requested design
      body: Center(
        child: ClipRRect(
          borderRadius: BorderRadius.circular(30), // Curve edge border radius
          child: Image.asset(
            'assets/images/native_launcher_icon.png',
            width: 150,
            height: 150,
            fit: BoxFit.cover,
          ),
        ),
      ),
    );
  }
}
