import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../routes/app_routes.dart';

/// Banner widget that shows when user profile is incomplete
class ProfileIncompleteBanner extends StatefulWidget {
  const ProfileIncompleteBanner({super.key});

  @override
  State<ProfileIncompleteBanner> createState() =>
      _ProfileIncompleteBannerState();
}

class _ProfileIncompleteBannerState extends State<ProfileIncompleteBanner> {
  bool _showBanner = false;
  bool _dismissed = false;
  String? _userRole;

  @override
  void initState() {
    super.initState();
    _checkProfileStatus();
  }

  Future<void> _checkProfileStatus() async {
    final prefs = await SharedPreferences.getInstance();
    final skipped = prefs.getBool('profile_skipped') ?? false;
    final completed = prefs.getBool('profile_completed') ?? false;

    // Also check Firestore for missing role (for Google sign-in users)
    bool hasRole = true;
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      try {
        final userDoc = await FirebaseFirestore.instance
            .collection('users')
            .doc(user.uid)
            .get();
        final userData = userDoc.data();
        if (userData == null ||
            userData['role'] == null ||
            (userData['role'] as String).isEmpty) {
          hasRole = false;
        } else {
          _userRole = userData['role'] as String?;
        }
      } catch (e) {
        debugPrint('[ProfileIncompleteBanner] Error checking profile: $e');
      }
    }

    if (mounted) {
      setState(() {
        // Show banner if: (skipped and not completed) OR (no role in Firestore)
        _showBanner = ((skipped && !completed) || !hasRole) && !_dismissed;
      });
    }
  }

  void _navigateToProfile() {
    // Navigate based on role, defaulting to student profile
    final route = switch (_userRole) {
      'mentor' => AppRoutes.profileMentor,
      'tutor' => AppRoutes.profileTutor,
      _ => AppRoutes.profileStudent,
    };
    Navigator.pushNamed(context, route);
  }

  @override
  Widget build(BuildContext context) {
    if (!_showBanner) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    // Theme-aware colors
    final bgColor = isDark
        ? const Color(0xFF1A237E).withOpacity(
            0.3,
          ) // Dark blue with transparency
        : Colors.blue.shade50;
    final iconColor = isDark ? Colors.blue.shade300 : Colors.blue.shade700;
    final textColor = isDark ? Colors.white : Colors.black87;
    final buttonBg = isDark ? Colors.blue.shade600 : Colors.blue.shade700;
    final laterColor = isDark ? Colors.blue.shade200 : Colors.blue.shade700;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isDark
              ? Colors.blue.shade700.withOpacity(0.5)
              : Colors.blue.shade100,
          width: 1,
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: iconColor.withOpacity(0.15),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              Icons.account_circle_outlined,
              color: iconColor,
              size: 28,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Complete Your Profile',
                  style: TextStyle(
                    color: textColor,
                    fontWeight: FontWeight.bold,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Unlock all features and connect with mentors!',
                  style: TextStyle(
                    color: textColor.withOpacity(0.7),
                    fontSize: 13,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ElevatedButton(
                onPressed: _navigateToProfile,
                style: ElevatedButton.styleFrom(
                  backgroundColor: buttonBg,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 8,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(20),
                  ),
                ),
                child: const Text('Complete'),
              ),
              TextButton(
                onPressed: () {
                  setState(() {
                    _dismissed = true;
                    _showBanner = false;
                  });
                },
                style: TextButton.styleFrom(
                  foregroundColor: laterColor,
                  padding: EdgeInsets.zero,
                  minimumSize: const Size(50, 30),
                ),
                child: const Text('Later', style: TextStyle(fontSize: 12)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
