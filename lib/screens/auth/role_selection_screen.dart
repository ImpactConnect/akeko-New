import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../routes/app_routes.dart';

class RoleSelectionScreen extends StatelessWidget {
  const RoleSelectionScreen({super.key});

  Future<void> _select(BuildContext context, String role) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('user_role', role);
    switch (role) {
      case 'student':
        // Redirect user to Student Profile Completion
        // After submit, they go to Profile Page
        Navigator.pushReplacementNamed(context, AppRoutes.profileStudent);
        break;
      case 'tutor':
        Navigator.pushReplacementNamed(context, AppRoutes.profileTutor);
        break;
      case 'mentor':
        Navigator.pushReplacementNamed(context, AppRoutes.profileMentor);
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Select Role')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            ListTile(
              leading: const Icon(Icons.school_outlined),
              title: const Text('Student'),
              subtitle: const Text('Guidance, courses, scholarships'),
              onTap: () => _select(context, 'student'),
            ),
            ListTile(
              leading: const Icon(Icons.school, color: Colors.grey),
              title: const Text(
                'Tutor (Coming Soon)',
                style: TextStyle(color: Colors.grey),
              ),
              subtitle: const Text(
                'Teach and manage classrooms',
                style: TextStyle(color: Colors.grey),
              ),
              onTap: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text('Tutor role not available, coming soon'),
                  ),
                );
              },
            ),
            ListTile(
              leading: const Icon(Icons.badge_outlined),
              title: const Text('Mentor'),
              subtitle: const Text('Guide students professionally'),
              onTap: () => _select(context, 'mentor'),
            ),
          ],
        ),
      ),
    );
  }
}
