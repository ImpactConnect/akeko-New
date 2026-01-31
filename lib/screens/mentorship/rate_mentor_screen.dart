import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

class RateMentorScreen extends StatefulWidget {
  final String mentorId;
  final String mentorName;
  final String mentorshipId;

  const RateMentorScreen({
    Key? key,
    required this.mentorId,
    required this.mentorName,
    required this.mentorshipId,
  }) : super(key: key);

  @override
  State<RateMentorScreen> createState() => _RateMentorScreenState();
}

class _RateMentorScreenState extends State<RateMentorScreen> {
  int _rating = 0;
  final TextEditingController _reviewController = TextEditingController();
  bool _wasHelpful = true;
  bool _wouldRecommend = true;
  bool _submitting = false;

  @override
  void dispose() {
    _reviewController.dispose();
    super.dispose();
  }

  Future<void> _submitReview() async {
    if (_rating == 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select a rating')),
      );
      return;
    }

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() => _submitting = true);

    try {
      final firestore = FirebaseFirestore.instance;
      final batch = firestore.batch();

      // 1. Create review document
      final reviewRef = firestore.collection('mentor_reviews').doc();
      batch.set(reviewRef, {
        'mentorId': widget.mentorId,
        'studentId': user.uid,
        'mentorshipId': widget.mentorshipId,
        'rating': _rating,
        'review': _reviewController.text.trim(),
        'helpful': _wasHelpful,
        'wouldRecommend': _wouldRecommend,
        'createdAt': FieldValue.serverTimestamp(),
      });

      // 2. Get current mentor stats
      final mentorDoc = await firestore.collection('mentors').doc(widget.mentorId).get();
      final currentRating = mentorDoc.data()?['rating'] ?? 0.0;
      final currentReviews = mentorDoc.data()?['totalReviews'] ?? 0;

      // Calculate new average
      final newTotalReviews = currentReviews + 1;
      final newRating = ((currentRating * currentReviews) + _rating) / newTotalReviews;

      // 3. Update mentor aggregate stats
      final mentorRef = firestore.collection('mentors').doc(widget.mentorId);
      batch.update(mentorRef, {
        'rating': newRating,
        'totalReviews': newTotalReviews,
      });

      await batch.commit();

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Thank you for your review!')),
        );
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error submitting review: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryColor = Theme.of(context).colorScheme.primary;
    
    return Scaffold(
      appBar: AppBar(
        title: const Text('Rate Your Mentor'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Mentor Info
            Center(
              child: Column(
                children: [
                  CircleAvatar(
                    radius: 40,
                    backgroundColor: primaryColor.withOpacity(0.2),
                    child: Text(
                      widget.mentorName.isNotEmpty ? widget.mentorName[0].toUpperCase() : 'M',
                      style: TextStyle(
                        fontSize: 32,
                        color: primaryColor,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    widget.mentorName,
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'How was your mentorship experience?',
                    style: TextStyle(color: isDark ? Colors.grey[400] : Colors.grey[600]),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 32),

            // Star Rating
            const Text(
              'Your Rating',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            Center(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: List.generate(5, (index) {
                  return IconButton(
                    iconSize: 48,
                    icon: Icon(
                      index < _rating ? Icons.star : Icons.star_border,
                      color: Colors.amber,
                    ),
                    onPressed: () => setState(() => _rating = index + 1),
                  );
                }),
              ),
            ),
            if (_rating > 0)
              Center(
                child: Text(
                  _getRatingText(_rating),
                  style: TextStyle(
                    color: primaryColor,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),

            const SizedBox(height: 32),

            // Written Review
            const Text(
              'Your Review (Optional)',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _reviewController,
              maxLines: 5,
              maxLength: 500,
              decoration: InputDecoration(
                hintText: 'Share your experience...',
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                filled: true,
                fillColor: isDark ? const Color(0xFF2A2A40) : Colors.grey[50],
              ),
            ),

            const SizedBox(height: 24),

            // Toggles
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    SwitchListTile(
                      title: const Text('Was this mentorship helpful?'),
                      value: _wasHelpful,
                      onChanged: (value) => setState(() => _wasHelpful = value),
                      activeColor: primaryColor,
                    ),
                    const Divider(),
                    SwitchListTile(
                      title: const Text('Would you recommend this mentor?'),
                      value: _wouldRecommend,
                      onChanged: (value) => setState(() => _wouldRecommend = value),
                      activeColor: primaryColor,
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 32),

            // Submit Button
            ElevatedButton(
              onPressed: _submitting ? null : _submitReview,
              style: ElevatedButton.styleFrom(
                backgroundColor: primaryColor,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 16),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              child: _submitting
                  ? const SizedBox(
                      height: 20,
                      width: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text(
                      'Submit Review',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  String _getRatingText(int rating) {
    switch (rating) {
      case 1:
        return 'Poor';
      case 2:
        return 'Fair';
      case 3:
        return 'Good';
      case 4:
        return 'Very Good';
      case 5:
        return 'Excellent';
      default:
        return '';
    }
  }
}
