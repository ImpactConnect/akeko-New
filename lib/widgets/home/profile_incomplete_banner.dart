import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../routes/app_routes.dart';


/// Banner widget that shows when user profile is incomplete
class ProfileIncompleteBanner extends StatefulWidget {
  const ProfileIncompleteBanner({super.key});

  @override
  State<ProfileIncompleteBanner> createState() => _ProfileIncompleteBannerState();
}

class _ProfileIncompleteBannerState extends State<ProfileIncompleteBanner> {
  bool _showBanner = false;
  bool _dismissed = false;

  @override
  void initState() {
    super.initState();
    _checkProfileStatus();
  }

  Future<void> _checkProfileStatus() async {
    final prefs = await SharedPreferences.getInstance();
    final skipped = prefs.getBool('profile_skipped') ?? false;
    final completed = prefs.getBool('profile_completed') ?? false;
    
    if (mounted) {
      setState(() {
        _showBanner = skipped && !completed && !_dismissed;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_showBanner) return const SizedBox.shrink();

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      child: MaterialBanner(
        backgroundColor: Colors.blue.shade50,
        leading: Icon(
          Icons.account_circle_outlined,
          color: Colors.blue.shade700,
          size: 32,
        ),
        content: const Text(
          'Complete your profile to unlock all features and connect with mentors!',
          style: TextStyle(fontSize: 14),
        ),
        actions: [
          TextButton(
            onPressed: () {
              setState(() {
                _dismissed = true;
                _showBanner = false;
              });
            },
            child: const Text('Later'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pushNamed(context, AppRoutes.profileStudent);
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.blue.shade700,
              foregroundColor: Colors.white,
            ),
            child: const Text('Complete Now'),
          ),
        ],
      ),
    );
  }
}
