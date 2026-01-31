import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../models/monthly_review.dart';
import '../../services/mentorship_goals_service.dart';

class MonthlyReviewScreen extends StatefulWidget {
  final String mentorshipId;
  final String mentorId;
  final String studentId;
  final bool isMentor;

  const MonthlyReviewScreen({
    Key? key,
    required this.mentorshipId,
    required this.mentorId,
    required this.studentId,
    required this.isMentor,
  }) : super(key: key);

  @override
  State<MonthlyReviewScreen> createState() => _MonthlyReviewScreenState();
}

class _MonthlyReviewScreenState extends State<MonthlyReviewScreen> {
  final _goalsService = MentorshipGoalsService();
  final _studentReflectionController = TextEditingController();
  final _mentorFeedbackController = TextEditingController();
  final List<TextEditingController> _achievementControllers = [TextEditingController()];
  final List<TextEditingController> _challengeControllers = [TextEditingController()];
  final List<TextEditingController> _focusControllers = [TextEditingController()];

  DateTime _selectedMonth = DateTime.now();
  int? _progressRating;
  int? _engagementRating;

  @override
  void dispose() {
    _studentReflectionController.dispose();
    _mentorFeedbackController.dispose();
    for (var controller in _achievementControllers) {
      controller.dispose();
    }
    for (var controller in _challengeControllers) {
      controller.dispose();
    }
    for (var controller in _focusControllers) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Monthly Review'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
      ),
      body: StreamBuilder<QuerySnapshot>(
        stream: FirebaseFirestore.instance
            .collection('monthlyReviews')
            .where('mentorshipId', isEqualTo: widget.mentorshipId)
            .orderBy('reviewDate', descending: true)
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          final reviews = snapshot.hasData
              ? snapshot.data!.docs.map((doc) => MonthlyReview.fromFirestore(doc)).toList()
              : <MonthlyReview>[];

          return SingleChildScrollView(
            child: Column(
              children: [
                // Create Review Button
                Container(
                  padding: const EdgeInsets.all(16),
                  color: Colors.deepPurple.shade50,
                  child: FilledButton.icon(
                    onPressed: () => _showCreateReviewDialog(context),
                    icon: const Icon(Icons.add),
                    label: const Text('Create New Review'),
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.deepPurple,
                      minimumSize: const Size(double.infinity, 48),
                    ),
                  ),
                ),

                // Reviews List
                if (reviews.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(48),
                    child: Column(
                      children: [
                        Icon(Icons.rate_review_outlined, size: 64, color: Colors.grey[400]),
                        const SizedBox(height: 16),
                        Text(
                          'No monthly reviews yet',
                          style: TextStyle(fontSize: 16, color: Colors.grey[600]),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Create your first monthly review to track progress',
                          style: TextStyle(fontSize: 13, color: Colors.grey[500]),
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  )
                else
                  ListView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    itemCount: reviews.length,
                    itemBuilder: (context, index) {
                      return _buildReviewCard(reviews[index]);
                    },
                  ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildReviewCard(MonthlyReview review) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: ExpansionTile(
        leading: CircleAvatar(
          backgroundColor: Colors.deepPurple,
          child: Text(
            review.month.substring(0, 3),
            style: const TextStyle(color: Colors.white, fontSize: 12),
          ),
        ),
        title: Text(
          review.month,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        subtitle: Text(
          DateFormat('MMM d, yyyy').format(review.reviewDate),
          style: const TextStyle(fontSize: 12),
        ),
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Student Reflection
                if (review.studentReflection.isNotEmpty) ...[
                  _buildSectionHeader('Student Reflection', Icons.person),
                  const SizedBox(height: 8),
                  Text(review.studentReflection),
                  const SizedBox(height: 16),
                ],

                // Achievements
                if (review.achievements.isNotEmpty) ...[
                  _buildSectionHeader('Achievements', Icons.emoji_events),
                  const SizedBox(height: 8),
                  ...review.achievements.map((achievement) => Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('• ', style: TextStyle(color: Colors.green)),
                            Expanded(child: Text(achievement)),
                          ],
                        ),
                      )),
                  const SizedBox(height: 16),
                ],

                // Challenges
                if (review.challenges.isNotEmpty) ...[
                  _buildSectionHeader('Challenges', Icons.warning_amber),
                  const SizedBox(height: 8),
                  ...review.challenges.map((challenge) => Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('• ', style: TextStyle(color: Colors.orange)),
                            Expanded(child: Text(challenge)),
                          ],
                        ),
                      )),
                  const SizedBox(height: 16),
                ],

                // Mentor Feedback
                if (review.mentorFeedback.isNotEmpty) ...[
                  _buildSectionHeader('Mentor Feedback', Icons.school),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.blue.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(review.mentorFeedback),
                  ),
                  const SizedBox(height: 16),
                ],

                // Next Month Focus
                if (review.nextMonthFocus.isNotEmpty) ...[
                  _buildSectionHeader('Next Month Focus', Icons.flag),
                  const SizedBox(height: 8),
                  ...review.nextMonthFocus.map((focus) => Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('• ', style: TextStyle(color: Colors.blue)),
                            Expanded(child: Text(focus)),
                          ],
                        ),
                      )),
                  const SizedBox(height: 16),
                ],

                // Ratings
                if (review.progressRating != null || review.engagementRating != null) ...[
                  Row(
                    children: [
                      if (review.progressRating != null) ...[
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Progress', style: TextStyle(fontSize: 12, color: Colors.grey)),
                              Row(
                                children: List.generate(5, (index) {
                                  return Icon(
                                    index < review.progressRating! ? Icons.star : Icons.star_border,
                                    color: Colors.amber,
                                    size: 20,
                                  );
                                }),
                              ),
                            ],
                          ),
                        ),
                      ],
                      if (review.engagementRating != null) ...[
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Engagement', style: TextStyle(fontSize: 12, color: Colors.grey)),
                              Row(
                                children: List.generate(5, (index) {
                                  return Icon(
                                    index < review.engagementRating! ? Icons.star : Icons.star_border,
                                    color: Colors.amber,
                                    size: 20,
                                  );
                                }),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 18, color: Colors.deepPurple),
        const SizedBox(width: 8),
        Text(
          title,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Colors.deepPurple),
        ),
      ],
    );
  }

  void _showCreateReviewDialog(BuildContext context) {
    // Reset controllers
    _studentReflectionController.clear();
    _mentorFeedbackController.clear();
    _achievementControllers.clear();
    _challengeControllers.clear();
    _focusControllers.clear();
    _achievementControllers.add(TextEditingController());
    _challengeControllers.add(TextEditingController());
    _focusControllers.add(TextEditingController());
    _progressRating = null;
    _engagementRating = null;
    _selectedMonth = DateTime.now();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) => DraggableScrollableSheet(
          initialChildSize: 0.9,
          minChildSize: 0.5,
          maxChildSize: 0.95,
          expand: false,
          builder: (context, scrollController) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom,
              ),
              child: Column(
                children: [
                  // Header
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.deepPurple,
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
                    ),
                    child: Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'Create Monthly Review',
                            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.white),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, color: Colors.white),
                          onPressed: () => Navigator.pop(context),
                        ),
                      ],
                    ),
                  ),

                  // Form
                  Expanded(
                    child: ListView(
                      controller: scrollController,
                      padding: const EdgeInsets.all(16),
                      children: [
                        // Month Selector
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.calendar_month),
                          title: const Text('Review Month'),
                          subtitle: Text(MonthlyReview.formatMonth(_selectedMonth)),
                          onTap: () => _selectMonth(context, setState),
                        ),
                        const Divider(),
                        const SizedBox(height: 16),

                        // Student Reflection
                        const Text('Student Reflection', style: TextStyle(fontWeight: FontWeight.bold)),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _studentReflectionController,
                          decoration: const InputDecoration(
                            hintText: 'Reflect on this month\'s progress...',
                            border: OutlineInputBorder(),
                          ),
                          maxLines: 4,
                          maxLength: 500,
                        ),
                        const SizedBox(height: 24),

                        // Achievements
                        _buildListSection(
                          'Top Achievements',
                          Icons.emoji_events,
                          _achievementControllers,
                          setState,
                        ),
                        const SizedBox(height: 24),

                        // Challenges
                        _buildListSection(
                          'Challenges Faced',
                          Icons.warning_amber,
                          _challengeControllers,
                          setState,
                        ),
                        const SizedBox(height: 24),

                        // Mentor Feedback (only for mentors)
                        if (widget.isMentor) ...[
                          const Text('Mentor Feedback', style: TextStyle(fontWeight: FontWeight.bold)),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _mentorFeedbackController,
                            decoration: const InputDecoration(
                              hintText: 'Provide feedback and guidance...',
                              border: OutlineInputBorder(),
                            ),
                            maxLines: 4,
                            maxLength: 500,
                          ),
                          const SizedBox(height: 24),
                        ],

                        // Next Month Focus
                        _buildListSection(
                          'Next Month Focus',
                          Icons.flag,
                          _focusControllers,
                          setState,
                        ),
                        const SizedBox(height: 24),

                        // Ratings (only for mentors)
                        if (widget.isMentor) ...[
                          const Text('Ratings', style: TextStyle(fontWeight: FontWeight.bold)),
                          const SizedBox(height: 12),
                          _buildRatingRow('Progress', _progressRating, (rating) {
                            setState(() => _progressRating = rating);
                          }),
                          const SizedBox(height: 12),
                          _buildRatingRow('Engagement', _engagementRating, (rating) {
                            setState(() => _engagementRating = rating);
                          }),
                          const SizedBox(height: 24),
                        ],

                        // Submit Button
                        FilledButton(
                          onPressed: () => _submitReview(context),
                          style: FilledButton.styleFrom(
                            backgroundColor: Colors.deepPurple,
                            minimumSize: const Size(double.infinity, 48),
                          ),
                          child: const Text('Submit Review'),
                        ),
                        const SizedBox(height: 16),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildListSection(
    String title,
    IconData icon,
    List<TextEditingController> controllers,
    StateSetter setState,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, size: 18),
            const SizedBox(width: 8),
            Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
          ],
        ),
        const SizedBox(height: 8),
        ...List.generate(controllers.length, (index) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: controllers[index],
                    decoration: InputDecoration(
                      hintText: '${title.split(' ')[0]} ${index + 1}',
                      border: const OutlineInputBorder(),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                    maxLength: 100,
                  ),
                ),
                if (controllers.length > 1)
                  IconButton(
                    icon: const Icon(Icons.remove_circle, color: Colors.red),
                    onPressed: () {
                      setState(() {
                        controllers[index].dispose();
                        controllers.removeAt(index);
                      });
                    },
                  ),
              ],
            ),
          );
        }),
        if (controllers.length < 5)
          TextButton.icon(
            onPressed: () {
              setState(() => controllers.add(TextEditingController()));
            },
            icon: const Icon(Icons.add),
            label: const Text('Add Another'),
          ),
      ],
    );
  }

  Widget _buildRatingRow(String label, int? rating, Function(int) onRate) {
    return Row(
      children: [
        SizedBox(
          width: 100,
          child: Text(label, style: const TextStyle(fontSize: 14)),
        ),
        ...List.generate(5, (index) {
          return IconButton(
            onPressed: () => onRate(index + 1),
            icon: Icon(
              index < (rating ?? 0) ? Icons.star : Icons.star_border,
              color: Colors.amber,
            ),
          );
        }),
      ],
    );
  }

  Future<void> _selectMonth(BuildContext context, StateSetter setState) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedMonth,
      firstDate: DateTime(2020),
      lastDate: DateTime.now(),
    );
    if (picked != null) {
      setState(() => _selectedMonth = picked);
    }
  }

  Future<void> _submitReview(BuildContext parentContext) async {
    if (_studentReflectionController.text.trim().isEmpty) {
      ScaffoldMessenger.of(parentContext).showSnackBar(
        const SnackBar(content: Text('Please add a reflection')),
      );
      return;
    }

    try {
      final achievements = _achievementControllers
          .map((c) => c.text.trim())
          .where((t) => t.isNotEmpty)
          .toList();
      final challenges = _challengeControllers
          .map((c) => c.text.trim())
          .where((t) => t.isNotEmpty)
          .toList();
      final focus = _focusControllers
          .map((c) => c.text.trim())
          .where((t) => t.isNotEmpty)
          .toList();

      await _goalsService.createMonthlyReview(
        mentorshipId: widget.mentorshipId,
        studentId: widget.studentId,
        mentorId: widget.mentorId,
        month: MonthlyReview.formatMonth(_selectedMonth),
        studentReflection: _studentReflectionController.text.trim(),
        mentorFeedback: _mentorFeedbackController.text.trim(),
        achievements: achievements,
        challenges: challenges,
        nextMonthFocus: focus,
        progressRating: _progressRating,
        engagementRating: _engagementRating,
      );

      Navigator.pop(parentContext);
      ScaffoldMessenger.of(parentContext).showSnackBar(
        const SnackBar(
          content: Text('Monthly review created successfully!'),
          backgroundColor: Colors.green,
        ),
      );
    } catch (e) {
      ScaffoldMessenger.of(parentContext).showSnackBar(
        SnackBar(content: Text('Error: $e')),
      );
    }
  }
}
