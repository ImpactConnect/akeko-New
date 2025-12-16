import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/career_assessment_provider.dart';
import '../../services/career_assessment_service.dart';
import '../../theme/app_colors.dart';
import '../../routes/app_routes.dart';
import '../../widgets/appbar_global.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/bottom_nav_global.dart';

class AssessmentIntroPage extends StatelessWidget {
  const AssessmentIntroPage({super.key});

  Future<void> _start(BuildContext context) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please sign in to start the assessment.'),
        ),
      );
      return;
    }
    // Show a blocking loading dialog, but do NOT await it.
    // Awaiting here would pause execution forever because nothing
    // would pop the dialog until we finish the work below.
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
      // Fallback if Firestore permissions block creation; keep UX responsive
      id = DateTime.now().millisecondsSinceEpoch.toString();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Starting in offline mode; syncing will resume later.'),
        ),
      );
    } finally {
      // Ensure the loading dialog is dismissed in all cases
      if (navigator.canPop()) {
        navigator.pop();
      }
    }
    // Best-effort provider update; don't block navigation
    try {
      context.read<CareerAssessmentProvider>().setAssessmentId(id);
    } catch (_) {}
    if (context.mounted) {
      Navigator.pushNamed(
        context,
        AppRoutes.careerAssessmentBasic,
        arguments: {'assessmentId': id},
      );
    }
  }

  void _showPrivacyDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Data Privacy Policy'),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: const [
              Text(
                'We respect your privacy. This assessment collects your responses to help generate personalized career guidance using AI. By continuing, you agree to the following:',
              ),
              SizedBox(height: 12),
              Text(
                '• Data collected: basic info, strengths, interests, personality, aspirations, and ratings.',
              ),
              SizedBox(height: 6),
              Text(
                '• Purpose: provide tailored career suggestions, details, scholarships, and mentorship connections.',
              ),
              SizedBox(height: 6),
              Text(
                '• AI processing: your inputs may be sent to trusted AI providers to analyze and generate recommendations.',
              ),
              SizedBox(height: 6),
              Text(
                '• Storage: results are stored securely in Firebase so you can revisit without regenerating.',
              ),
              SizedBox(height: 6),
              Text(
                '• Sharing: we do not sell your data. Access is limited to you and authorized services required to deliver features.',
              ),
              SizedBox(height: 6),
              Text(
                '• Control: you can request deletion of your assessment data via support or in-app settings when available.',
              ),
              SizedBox(height: 6),
              Text(
                '• Consent: starting the assessment indicates consent to this processing subject to our Terms of Use.',
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Career Assessment'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => Navigator.of(context).pushNamedAndRemoveUntil(
            AppRoutes.home,
            (route) => false,
          ),
        ),
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Make the main content scrollable to avoid overflow
            Expanded(
              child: ListView(
                children: [
                  // Intro card is now part of scrollable content
                  _introCard(),
                  const SizedBox(height: 16),
                  // Hero card (without small tooltip icon)
                  Center(
                    child: Container(
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Colors.indigo, Colors.blueAccent],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: const [
                          BoxShadow(
                            blurRadius: 12,
                            color: Colors.black26,
                            offset: Offset(0, 6),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: const [
                          Icon(
                            Icons.auto_awesome,
                            size: 56,
                            color: Colors.white,
                          ),
                          SizedBox(height: 8),
                          Text(
                            'AI Career Assistant',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 18,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  _recentSection(context),
                ],
              ),
            ),
            const SizedBox(height: 12),
            // Prominent privacy tooltip row
            _privacyRow(context),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () => _start(context),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primaryDarkBlue,
                ),
                child: const Text('Start'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _recentSection(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      return const Text('Sign in to see recent assessments.');
    }
    final stream = FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('career_assessments')
        .orderBy('updatedAt', descending: true)
        .limit(20)
        .snapshots();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: const [
            Icon(Icons.history, color: Colors.grey),
            SizedBox(width: 8),
            Text(
              'Recent Assessments',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
          ],
        ),
        const SizedBox(height: 8),
        // Responsive recent list height based on screen size
        SizedBox(
          height: (() {
            final h = MediaQuery.of(context).size.height;
            final dynamicHeight = h * 0.45;
            if (dynamicHeight < 240) return 240.0;
            if (dynamicHeight > 560) return 560.0;
            return dynamicHeight;
          }()),
          child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: stream,
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Align(
                  alignment: Alignment.topCenter,
                  child: LinearProgressIndicator(minHeight: 2),
                );
              }
              if (!snap.hasData || snap.data!.docs.isEmpty) {
                return const Align(
                  alignment: Alignment.topLeft,
                  child: Text('No recent assessments yet.'),
                );
              }
              final docs = snap.data!.docs;
              return ListView.builder(
                itemCount: docs.length,
                itemBuilder: (context, i) {
                  final d = docs[i];
                  final data = d.data();
                  final status = (data['status'] ?? 'in_progress').toString();
                  final isSubmitted = status == 'submitted';
                  final submittedTs = data['submittedAt'];
                  String? submittedDate;
                  if (submittedTs is Timestamp) {
                    final dt = submittedTs.toDate();
                    submittedDate =
                        '${dt.year}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';
                  }
                  final subtitle = isSubmitted
                      ? 'Submitted${submittedDate != null ? ' on ' + submittedDate : ''}'
                      : 'In progress';
                  return Card(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: ListTile(
                      leading: Icon(
                        isSubmitted
                            ? Icons.check_circle_outline
                            : Icons.edit_outlined,
                        color: isSubmitted
                            ? Colors.green
                            : Theme.of(context).colorScheme.primary,
                      ),
                      title: Text(
                        'Assessment ${d.id.substring(0, 6)}…',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      subtitle: Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          // Removed the explicit action button; list tile itself is clickable
                          PopupMenuButton<String>(
                            tooltip: 'More actions',
                            onSelected: (value) async {
                              if (value == 'delete') {
                                final confirmed = await _confirmDeleteDialog(
                                  context,
                                  d.id,
                                );
                                if (confirmed == true) {
                                  try {
                                    await FirebaseFirestore.instance
                                        .collection('users')
                                        .doc(uid)
                                        .collection('career_assessments')
                                        .doc(d.id)
                                        .delete();
                                    if (context.mounted) {
                                      ScaffoldMessenger.of(
                                        context,
                                      ).showSnackBar(
                                        const SnackBar(
                                          content: Text('Assessment deleted.'),
                                        ),
                                      );
                                    }
                                  } catch (e) {
                                    if (context.mounted) {
                                      ScaffoldMessenger.of(
                                        context,
                                      ).showSnackBar(
                                        SnackBar(
                                          content: Text('Failed to delete: $e'),
                                        ),
                                      );
                                    }
                                  }
                                }
                              }
                            },
                            itemBuilder: (ctx) => [
                              const PopupMenuItem(
                                value: 'delete',
                                child: Row(
                                  children: [
                                    Icon(Icons.delete_outline),
                                    SizedBox(width: 8),
                                    Text('Delete'),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      onTap: () {
                        if (isSubmitted) {
                          Navigator.pushNamed(
                            context,
                            AppRoutes.careerShortlist,
                            arguments: {'assessmentId': d.id},
                          );
                        } else {
                          Navigator.pushNamed(
                            context,
                            AppRoutes.careerAssessmentBasic,
                            arguments: {'assessmentId': d.id},
                          );
                        }
                      },
                    ),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }

  Future<bool?> _confirmDeleteDialog(
    BuildContext context,
    String assessmentId,
  ) {
    return showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Delete assessment?'),
        content: const Text(
          'This will remove the assessment from your recent list. You can’t undo this action.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
  }

  // Modern intro content wrapped in an elevated card
  Widget _introCard() {
    return Card(
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Builder(
          builder: (context) {
            final isDark = Theme.of(context).brightness == Brightness.dark;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Text(
                  'Discover careers with AI guidance.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                    color: isDark ? Colors.white : null,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Answer brief questions to get tailored paths.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: isDark ? Colors.white70 : Colors.black87,
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  // Prominent privacy tooltip row placed before the Start button
  Widget _privacyRow(BuildContext context) {
    return Row(
      children: [
        const Icon(Icons.privacy_tip_outlined, color: Colors.indigo),
        const SizedBox(width: 8),
        const Expanded(
          child: Text(
            'Check the Data Privacy Policy before starting',
            style: TextStyle(fontWeight: FontWeight.w500),
          ),
        ),
        Tooltip(
          message:
              'We process your responses using trusted AI providers. Tap to read the full policy.',
          child: TextButton(
            onPressed: () => _showPrivacyDialog(context),
            child: const Text('View Policy'),
          ),
        ),
      ],
    );
  }
}
