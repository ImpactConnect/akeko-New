import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/career_assessment_provider.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';

class AssessmentIntroPage extends StatefulWidget {
  const AssessmentIntroPage({super.key});

  @override
  State<AssessmentIntroPage> createState() => _AssessmentIntroPageState();
}

class _AssessmentIntroPageState extends State<AssessmentIntroPage> {
  bool _privacyAccepted = false;

  Future<void> _start() async {
    if (!_privacyAccepted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: Colors.white),
              SizedBox(width: 8),
              Expanded(
                child: Text('Please accept the privacy policy to continue'),
              ),
            ],
          ),
          backgroundColor: Colors.orange[700],
          behavior: SnackBarBehavior.floating,
          action: SnackBarAction(
            label: 'Read Policy',
            textColor: Colors.white,
            onPressed: _showPrivacyDialog,
          ),
        ),
      );
      return;
    }

    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please sign in to start the assessment.'),
        ),
      );
      return;
    }

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => const AlertDialog(
        content: Row(
          children: [
            SizedBox(width: 16),
            CircularProgressIndicator(),
            SizedBox(width: 24),
            Expanded(child: Text('Starting your AI assessment...')),
          ],
        ),
      ),
    );

    String id;
    final navigator = Navigator.of(context, rootNavigator: true);
    try {
      id = await CareerAssessmentService()
          .createAssessment(uid: uid)
          .timeout(const Duration(seconds: 3));
    } catch (e) {
      id = DateTime.now().millisecondsSinceEpoch.toString();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Starting in offline mode; syncing will resume later.'),
        ),
      );
    } finally {
      if (navigator.canPop()) navigator.pop();
    }

    try {
      context.read<CareerAssessmentProvider>().setAssessmentId(id);
    } catch (_) {}

    if (mounted) {
      Navigator.pushNamed(
        context,
        AppRoutes.careerAssessmentStage,
        arguments: {'assessmentId': id},
      );
    }
  }

  void _showPrivacyDialog() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: Row(
          children: [
            Icon(
              Icons.privacy_tip_outlined,
              color: Theme.of(context).colorScheme.primary,
            ),
            const SizedBox(width: 8),
            const Text('Privacy Policy'),
          ],
        ),
        content: const SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'How We Use Your Information',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
              ),
              SizedBox(height: 12),
              Text(
                'Your assessment responses are processed using AI to generate personalized career guidance.',
              ),
              SizedBox(height: 12),
              _PolicyItem(
                icon: Icons.send_outlined,
                title: 'Data Collected',
                description:
                    'Basic info, strengths, interests, personality, and aspirations.',
              ),
              SizedBox(height: 8),
              _PolicyItem(
                icon: Icons.auto_awesome,
                title: 'AI Processing',
                description:
                    'Your inputs are sent to trusted AI providers for analysis.',
              ),
              SizedBox(height: 8),
              _PolicyItem(
                icon: Icons.storage_outlined,
                title: 'Storage',
                description:
                    'Results are stored securely so you can revisit anytime.',
              ),
              SizedBox(height: 8),
              _PolicyItem(
                icon: Icons.security_outlined,
                title: 'Privacy',
                description:
                    'We do not sell your data. Access is limited to you and authorized services.',
              ),
              SizedBox(height: 8),
              _PolicyItem(
                icon: Icons.delete_outline,
                title: 'Control',
                description:
                    'You can request deletion of your data via settings or support.',
              ),
              SizedBox(height: 16),
              Text(
                'By proceeding, you agree to our terms of service.',
                style: TextStyle(fontSize: 12, color: Colors.grey),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> _deleteAssessment(String docId) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Delete Assessment?'),
        content: const Text('This will permanently remove this assessment.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('career_assessments')
          .doc(docId)
          .delete();
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Assessment deleted')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final uid = FirebaseAuth.instance.currentUser?.uid;

    return Scaffold(
      backgroundColor: isDark
          ? const Color(0xFF0D0D15)
          : const Color(0xFFF8F9FC),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: const Text('Career Assessment'),
        centerTitle: true,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => Navigator.of(
            context,
          ).pushNamedAndRemoveUntil(AppRoutes.home, (route) => false),
        ),
      ),
      body: Column(
        children: [
          // Compact Hero Header
          Container(
            margin: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [Colors.indigo, Colors.blue.shade600],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(20),
              boxShadow: [
                BoxShadow(
                  color: Colors.indigo.withAlpha(60),
                  blurRadius: 16,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(30),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.auto_awesome,
                    color: Colors.white,
                    size: 28,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'AI Career Assistant',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Answer brief questions to discover personalized career paths',
                        style: TextStyle(
                          color: Colors.white.withAlpha(200),
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          // Recent Assessments Title
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                Icon(Icons.history, size: 18, color: colors.primary),
                const SizedBox(width: 8),
                Text(
                  'Recent Assessments',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),

          // Scrollable History Container
          Expanded(
            child: Container(
              margin: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: isDark
                      ? Colors.white.withAlpha(10)
                      : Colors.grey.withAlpha(30),
                ),
              ),
              child: uid == null
                  ? const Center(
                      child: Text('Sign in to see recent assessments.'),
                    )
                  : StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                      stream: FirebaseFirestore.instance
                          .collection('users')
                          .doc(uid)
                          .collection('career_assessments')
                          .orderBy('updatedAt', descending: true)
                          .limit(20)
                          .snapshots(),
                      builder: (context, snap) {
                        if (snap.connectionState == ConnectionState.waiting) {
                          return const Center(
                            child: CircularProgressIndicator(),
                          );
                        }
                        if (!snap.hasData || snap.data!.docs.isEmpty) {
                          return Center(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  Icons.assessment_outlined,
                                  size: 48,
                                  color: Colors.grey[400],
                                ),
                                const SizedBox(height: 12),
                                Text(
                                  'No assessments yet',
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w600,
                                    color: Colors.grey[600],
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Start your first career assessment',
                                  style: TextStyle(
                                    fontSize: 13,
                                    color: Colors.grey[500],
                                  ),
                                ),
                              ],
                            ),
                          );
                        }

                        final docs = snap.data!.docs;
                        return ListView.separated(
                          padding: const EdgeInsets.all(12),
                          itemCount: docs.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 8),
                          itemBuilder: (context, i) {
                            final d = docs[i];
                            final data = d.data();
                            final status = (data['status'] ?? 'in_progress')
                                .toString();
                            final isSubmitted = status == 'submitted';
                            final submittedTs = data['submittedAt'];
                            String? submittedDate;
                            if (submittedTs is Timestamp) {
                              final dt = submittedTs.toDate();
                              submittedDate =
                                  '${dt.day}/${dt.month}/${dt.year}';
                            }

                            return _AssessmentCard(
                              id: d.id,
                              isSubmitted: isSubmitted,
                              date: submittedDate,
                              lifeStage: data['life_stage'] as String?,
                              isDark: isDark,
                              colors: colors,
                              onTap: () {
                                if (isSubmitted) {
                                  Navigator.pushNamed(
                                    context,
                                    AppRoutes.careerShortlist,
                                    arguments: {'assessmentId': d.id},
                                  );
                                } else {
                                  String route;
                                  if (data['life_stage'] == 'secondary') {
                                    route = AppRoutes.careerAssessmentBasic;
                                  } else if (data['life_stage'] == 'tertiary') {
                                    route = AppRoutes.careerAssessmentTertiary;
                                  } else if (data['life_stage'] ==
                                      'professional') {
                                    route =
                                        AppRoutes.careerAssessmentProfessional;
                                  } else {
                                    route = AppRoutes.careerAssessmentStage;
                                  }
                                  Navigator.pushNamed(
                                    context,
                                    route,
                                    arguments: {'assessmentId': d.id},
                                  );
                                }
                              },
                              onDelete: () => _deleteAssessment(d.id),
                            );
                          },
                        );
                      },
                    ),
            ),
          ),
          const SizedBox(height: 12),

          // Bottom Section - Privacy & Start Button
          Container(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(20),
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withAlpha(isDark ? 30 : 10),
                  blurRadius: 10,
                  offset: const Offset(0, -4),
                ),
              ],
            ),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Privacy intro
                  Row(
                    children: [
                      Icon(
                        Icons.shield_outlined,
                        size: 18,
                        color: colors.primary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Your responses are processed by AI to generate career suggestions',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: isDark ? Colors.grey[400] : Colors.grey[600],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  // Privacy Checkbox
                  InkWell(
                    onTap: () =>
                        setState(() => _privacyAccepted = !_privacyAccepted),
                    borderRadius: BorderRadius.circular(8),
                    child: Row(
                      children: [
                        SizedBox(
                          width: 24,
                          height: 24,
                          child: Checkbox(
                            value: _privacyAccepted,
                            onChanged: (v) =>
                                setState(() => _privacyAccepted = v ?? false),
                            activeColor: Colors.green,
                            materialTapTargetSize:
                                MaterialTapTargetSize.shrinkWrap,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: RichText(
                            text: TextSpan(
                              style: TextStyle(
                                fontSize: 12,
                                color: isDark
                                    ? Colors.grey[300]
                                    : Colors.grey[700],
                              ),
                              children: [
                                const TextSpan(text: 'I accept the '),
                                WidgetSpan(
                                  child: GestureDetector(
                                    onTap: _showPrivacyDialog,
                                    child: Text(
                                      'privacy policy',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: colors.primary,
                                        fontWeight: FontWeight.w600,
                                        decoration: TextDecoration.underline,
                                      ),
                                    ),
                                  ),
                                ),
                                const TextSpan(text: ' for AI data processing'),
                              ],
                            ),
                          ),
                        ),
                        IconButton(
                          icon: Icon(
                            Icons.info_outline,
                            size: 18,
                            color: Colors.grey[500],
                          ),
                          onPressed: _showPrivacyDialog,
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  // Start Button
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: _start,
                      icon: const Icon(Icons.play_arrow_rounded),
                      label: const Text('Start Assessment'),
                      style: ElevatedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        backgroundColor: _privacyAccepted
                            ? Colors.indigo
                            : Colors.grey,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        elevation: _privacyAccepted ? 2 : 0,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PolicyItem extends StatelessWidget {
  final IconData icon;
  final String title;
  final String description;

  const _PolicyItem({
    required this.icon,
    required this.title,
    required this.description,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: Theme.of(context).colorScheme.primary),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                description,
                style: TextStyle(fontSize: 12, color: Colors.grey[600]),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _AssessmentCard extends StatelessWidget {
  final String id;
  final bool isSubmitted;
  final String? date;
  final String? lifeStage;
  final bool isDark;
  final ColorScheme colors;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  const _AssessmentCard({
    required this.id,
    required this.isSubmitted,
    this.date,
    this.lifeStage,
    required this.isDark,
    required this.colors,
    required this.onTap,
    required this.onDelete,
  });

  String _stageLabel(String? stage) {
    switch (stage) {
      case 'secondary':
        return 'Career Path Discovery';
      case 'tertiary':
        return 'Specialization Finder';
      case 'professional':
        return 'Career Switch Planner';
      default:
        return 'Career Assessment';
    }
  }

  @override
  Widget build(BuildContext context) {
    final statusColor = isSubmitted ? Colors.green : Colors.orange;
    final statusText = isSubmitted ? 'SUBMITTED' : 'IN PROGRESS';

    return Material(
      color: isDark ? const Color(0xFF252540) : const Color(0xFFF8F9FC),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: (isSubmitted ? Colors.green : colors.primary)
                      .withAlpha(20),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  isSubmitted
                      ? Icons.check_circle_outline
                      : Icons.edit_outlined,
                  color: isSubmitted ? Colors.green : colors.primary,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _stageLabel(lifeStage),
                      style: const TextStyle(
                        fontWeight: FontWeight.w600,
                        fontSize: 14,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: statusColor.withAlpha(25),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            statusText,
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.bold,
                              color: statusColor,
                            ),
                          ),
                        ),
                        if (date != null) ...[
                          const SizedBox(width: 8),
                          Text(
                            date!,
                            style: TextStyle(
                              fontSize: 10,
                              color: Colors.grey[500],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(
                  Icons.delete_outline,
                  color: Colors.red[400],
                  size: 20,
                ),
                onPressed: onDelete,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
              ),
              const SizedBox(width: 8),
              Icon(Icons.chevron_right, color: Colors.grey[400], size: 20),
            ],
          ),
        ),
      ),
    );
  }
}
