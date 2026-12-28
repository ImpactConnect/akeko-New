import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

/// Editorial Akeko+ 2.0 Dashboard Hero with embedded AI Progress Coach remark
/// (matching Web App's integrated coach remark design).
class WelcomeHeader extends StatefulWidget {
  const WelcomeHeader({super.key});

  @override
  State<WelcomeHeader> createState() => _WelcomeHeaderState();
}

class _WelcomeHeaderState extends State<WelcomeHeader> {
  String? _coachRemark;
  bool _loadingCoach = false;
  bool _fetchedOnce = false;

  String _getGreeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  }

  @override
  void initState() {
    super.initState();
    _loadCoachRemark();
  }

  Future<void> _loadCoachRemark() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _fetchedOnce) return;
    _fetchedOnce = true;
    if (mounted) setState(() => _loadingCoach = true);
    try {
      final callable = FirebaseFunctions.instance.httpsCallable(
        'generateTutorProgressCoach',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 25)),
      );
      final res = await callable.call({'forceRefresh': false});
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final remark = (data['summary'] ?? data['remark'] ?? data['message'] ?? '')
          .toString()
          .trim();
      if (mounted) {
        setState(() {
          _coachRemark = remark.isNotEmpty ? remark : null;
          _loadingCoach = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingCoach = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return StreamBuilder<DocumentSnapshot>(
      stream: user != null
          ? FirebaseFirestore.instance
              .collection('users')
              .doc(user.uid)
              .snapshots()
          : null,
      builder: (context, snapshot) {
        final userData = snapshot.data?.data() as Map<String, dynamic>?;

        String firstName = 'Scholar';
        if (userData != null) {
          if ((userData['firstName'] ?? '').toString().isNotEmpty) {
            firstName = userData['firstName'].toString();
          } else if ((userData['fullName'] ?? '').toString().isNotEmpty) {
            firstName = userData['fullName'].toString().trim().split(' ').first;
          } else if ((userData['name'] ?? '').toString().isNotEmpty) {
            firstName = userData['name'].toString().trim().split(' ').first;
          }
        }

        final stageLabel = [
          userData?['currentClass'] ?? userData?['currentLevel'] ?? userData?['educationLevel'],
          userData?['academicStream'] ?? userData?['discipline'],
        ]
            .where((v) => v != null && v.toString().trim().isNotEmpty)
            .map((v) => v.toString().trim())
            .join(' · ');

        return Container(
          margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: colors.outlineVariant),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (stageLabel.isNotEmpty)
                Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: colors.primary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    stageLabel,
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      color: colors.primary,
                    ),
                  ),
                ),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  '${_getGreeting()}, $firstName',
                  style: theme.textTheme.headlineMedium,
                ),
              ),
              const SizedBox(height: 8),
              // Integrated AI Progress Coach Remark inside the Hero (matching Web)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: colors.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.auto_awesome_outlined,
                      size: 18,
                      color: colors.primary,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _loadingCoach
                          ? Text(
                              'Preparing your personalized study coach remark...',
                              style: theme.textTheme.bodySmall,
                            )
                          : Text(
                              _coachRemark ??
                                  'Stay steady today — one focused 20-minute CBT drill or syllabus topic moves your exam readiness forward.',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: colors.onSurface,
                                height: 1.4,
                              ),
                            ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  FilledButton.icon(
                    onPressed: () =>
                        Navigator.pushNamed(context, AppRoutes.aiTutorHome),
                    icon: const Icon(Icons.smart_toy_outlined, size: 17),
                    label: const Text('Ask AI Tutor'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () =>
                        Navigator.pushNamed(context, AppRoutes.examPrepIntro),
                    icon: const Icon(Icons.quiz_outlined, size: 17),
                    label: const Text('Start CBT Drill'),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}
