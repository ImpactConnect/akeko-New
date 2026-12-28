import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../routes/app_routes.dart';

/// Multi-persona Role Selection aligned with Akeko+ Web App:
/// Student · Parent / Guardian · School / Institution · Sponsor · Mentor
class RoleSelectionScreen extends StatelessWidget {
  const RoleSelectionScreen({super.key});

  Future<void> _select(BuildContext context, String role) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('user_role', role);
    if (!context.mounted) return;
    switch (role) {
      case 'mentor':
        Navigator.pushReplacementNamed(context, AppRoutes.profileMentor);
        break;
      case 'parent':
      case 'institution_admin':
      case 'sponsor':
      case 'student':
      default:
        Navigator.pushReplacementNamed(context, AppRoutes.profileStudent);
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    final roles = [
      (
        'student',
        Icons.school_outlined,
        'Student / Learner',
        'Exam CBT mocks, 5-language AI Tutor, study planner & career tools',
      ),
      (
        'parent',
        Icons.family_restroom_outlined,
        'Parent / Guardian',
        'Monitor child progress, set credit allowances & guardrails',
      ),
      (
        'institution_admin',
        Icons.account_balance_outlined,
        'School / Institution',
        'Manage classes, enroll students, assign syllabuses & CBT mocks',
      ),
      (
        'sponsor',
        Icons.volunteer_activism_outlined,
        'Scholarship Sponsor',
        'Sponsor cohorts, issue seat codes & track learner impact',
      ),
      (
        'mentor',
        Icons.badge_outlined,
        'Verified Mentor',
        'Guide learners 1-on-1 on exams, careers & scholarships',
      ),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('Choose Your Account Role')),
      body: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: roles.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (context, idx) {
          final item = roles[idx];
          return Material(
            color: colors.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: colors.outlineVariant),
            ),
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              leading: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: colors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(item.$2, color: colors.primary),
              ),
              title: Text(item.$3, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(item.$4, style: theme.textTheme.bodySmall),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () => _select(context, item.$1),
            ),
          );
        },
      ),
    );
  }
}
