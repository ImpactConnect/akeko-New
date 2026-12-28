import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../models/user_feedback.dart';
import '../../services/feedback_service.dart';

/// Admin screen to view and manage user feedback
class AdminFeedbackScreen extends StatefulWidget {
  const AdminFeedbackScreen({super.key});

  @override
  State<AdminFeedbackScreen> createState() => _AdminFeedbackScreenState();
}

class _AdminFeedbackScreenState extends State<AdminFeedbackScreen> {
  final FeedbackService _feedbackService = FeedbackService();
  String _selectedFeature = '';

  final List<String> _features = [
    '',
    'general',
    'exam_prep',
    'tutor',
    'mentorship',
    'resume',
    'career',
    'community',
    'smart_learning',
    'syllabus',
    'opportunities',
  ];

  String _getFeatureLabel(String feature) {
    switch (feature) {
      case '':
        return 'All Features';
      case 'general':
        return 'General / App';
      case 'exam_prep':
        return 'Exam Prep';
      case 'tutor':
        return 'AI Tutor';
      case 'mentorship':
        return 'Mentorship';
      case 'resume':
        return 'Resume Builder';
      case 'career':
        return 'Career Advisor';
      case 'community':
        return 'Community';
      case 'smart_learning':
        return 'Smart Learning';
      case 'syllabus':
        return 'Syllabus';
      case 'opportunities':
        return 'Opportunities';
      default:
        return feature;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('User Feedback'),
        automaticallyImplyLeading: false,
        actions: [
          // Feature filter dropdown
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: DropdownButton<String>(
              value: _selectedFeature,
              underline: const SizedBox(),
              items: _features.map((f) {
                return DropdownMenuItem(
                  value: f,
                  child: Text(_getFeatureLabel(f)),
                );
              }).toList(),
              onChanged: (value) {
                if (value != null) {
                  setState(() => _selectedFeature = value);
                }
              },
            ),
          ),
        ],
      ),
      body: StreamBuilder<List<UserFeedback>>(
        stream: _feedbackService.getFeedbackStream(
          featureFilter: _selectedFeature.isEmpty ? null : _selectedFeature,
        ),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          if (snapshot.hasError) {
            final error = snapshot.error.toString();
            if (error.contains('permission-denied')) {
              return Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Icon(
                      Icons.lock_person,
                      size: 64,
                      color: Color(0xFF005A9C),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Permission Denied',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'You do not have permission to view feedback. Ask a system administrator to verify your admin role.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              );
            }
            if (error.contains('failed-precondition')) {
              return const Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.build, size: 64, color: Colors.blue),
                    SizedBox(height: 16),
                    Text(
                      'Missing Index',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    SizedBox(height: 8),
                    Padding(
                      padding: EdgeInsets.symmetric(horizontal: 32),
                      child: Text(
                        'This query requires an index. Check the debug console for the link to create it.',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ],
                ),
              );
            }
            return Center(child: Text('Error: ${snapshot.error}'));
          }

          final feedbackList = snapshot.data ?? [];

          if (feedbackList.isEmpty) {
            return Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    Icons.inbox_outlined,
                    size: 64,
                    color: Colors.grey.shade400,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'No feedback yet',
                    style: TextStyle(fontSize: 18, color: Colors.grey.shade600),
                  ),
                ],
              ),
            );
          }

          final rated = feedbackList.where((f) => f.rating > 0).toList();
          final avgRating = rated.isEmpty
              ? 0.0
              : rated.fold<int>(0, (s, f) => s + f.rating) / rated.length;
          final bugCount = feedbackList.where((f) => f.rating == 0).length;

          return Column(
            children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                color: Theme.of(context).colorScheme.surfaceContainerLowest,
                child: Wrap(
                  spacing: 16,
                  runSpacing: 8,
                  children: [
                    Chip(
                      avatar: const Icon(Icons.inbox_outlined, size: 16),
                      label: Text('${feedbackList.length} entries'),
                    ),
                    Chip(
                      avatar: const Icon(Icons.star_outline, size: 16, color: Color(0xFF005A9C)),
                      label: Text('Avg rating: ${avgRating.toStringAsFixed(1)} / 5 (${rated.length})'),
                    ),
                    Chip(
                      avatar: const Icon(Icons.bug_report_outlined, size: 16, color: Colors.orange),
                      label: Text('$bugCount bug report(s)'),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: feedbackList.length,
                  itemBuilder: (context, index) {
                    final feedback = feedbackList[index];
                    return _FeedbackCard(feedback: feedback);
                  },
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _FeedbackCard extends StatelessWidget {
  final UserFeedback feedback;

  const _FeedbackCard({required this.feedback});

  @override
  Widget build(BuildContext context) {
    final dateStr = DateFormat(
      'MMM d, yyyy • h:mm a',
    ).format(feedback.timestamp);

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Header row: User info + rating
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // User avatar
                CircleAvatar(
                  backgroundColor: Colors.deepPurple.shade100,
                  child: Text(
                    (feedback.userName?.isNotEmpty == true)
                        ? feedback.userName![0].toUpperCase()
                        : '?',
                    style: TextStyle(
                      color: Colors.deepPurple.shade700,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                const SizedBox(width: 12),

                // User details
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        feedback.userName ?? 'Anonymous',
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 15,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        feedback.userEmail ?? 'No email',
                        style: TextStyle(
                          color: Colors.grey.shade600,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                ),

                // Rating stars or Bug Report badge
                if (feedback.rating <= 0)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: Colors.orange.shade100,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.bug_report, size: 14, color: Colors.orange.shade900),
                        const SizedBox(width: 4),
                        Text(
                          'BUG REPORT',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: Colors.orange.shade900,
                          ),
                        ),
                      ],
                    ),
                  )
                else
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: List.generate(5, (i) {
                      return Icon(
                        i < feedback.rating ? Icons.star : Icons.star_border,
                        color: const Color(0xFF005A9C),
                        size: 20,
                      );
                    }),
                  ),
                const SizedBox(width: 8),
                PopupMenuButton<String>(
                  tooltip: 'Triage feedback',
                  onSelected: (action) async {
                    final ref = FirebaseFirestore.instance
                        .collection('feedback')
                        .doc(feedback.id);
                    try {
                      if (action == 'delete') {
                        await ref.delete();
                      } else {
                        await ref.update({
                          'triageStatus': action,
                          'triagedAt': FieldValue.serverTimestamp(),
                        });
                      }
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              action == 'delete'
                                  ? 'Feedback deleted'
                                  : 'Marked as ${action.toUpperCase()}',
                            ),
                          ),
                        );
                      }
                    } catch (e) {
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Failed: $e'), backgroundColor: Colors.red),
                        );
                      }
                    }
                  },
                  itemBuilder: (_) => const [
                    PopupMenuItem(value: 'triaged', child: Text('Mark Triaged')),
                    PopupMenuItem(value: 'resolved', child: Text('Mark Resolved')),
                    PopupMenuItem(
                      value: 'delete',
                      child: Text('Delete Spam', style: TextStyle(color: Colors.red)),
                    ),
                  ],
                ),
              ],
            ),

            const SizedBox(height: 12),

            // Feature badge + timestamp
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.deepPurple.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    _featureLabel(feedback.feature),
                    style: TextStyle(
                      color: Colors.deepPurple.shade700,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
                Text(
                  dateStr,
                  style: TextStyle(color: Colors.grey.shade500, fontSize: 12),
                ),
              ],
            ),

            // Comment (if any)
            if (feedback.comment != null && feedback.comment!.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Text(
                  feedback.comment!,
                  style: const TextStyle(fontSize: 14),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  String _featureLabel(String feature) {
    switch (feature) {
      case 'exam_prep':
        return 'Exam Prep';
      case 'mentorship':
        return 'Mentorship';
      case 'resume':
        return 'Resume Builder';
      case 'community':
        return 'Community';
      case 'smart_learning':
        return 'Smart Learning';
      default:
        return feature;
    }
  }
}
