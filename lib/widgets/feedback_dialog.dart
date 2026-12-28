import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../models/user_feedback.dart';
import '../services/feedback_service.dart';

/// A beautiful feedback dialog that collects user rating and optional comments
class FeedbackDialog extends StatefulWidget {
  final String feature;
  final String? title;
  final String? subtitle;
  final VoidCallback? onSubmitted;

  const FeedbackDialog({
    super.key,
    required this.feature,
    this.title,
    this.subtitle,
    this.onSubmitted,
  });

  /// Show the feedback dialog if cooldown has passed
  static Future<void> showIfEligible(
    BuildContext context, {
    required String feature,
    String? title,
    String? subtitle,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    final feedbackService = FeedbackService();
    final shouldShow = await feedbackService.shouldRequestFeedback(
      user.uid,
      feature,
    );

    if (!shouldShow) return;

    // Record that we showed the prompt
    await feedbackService.recordPromptShown(user.uid, feature);

    if (!context.mounted) return;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) =>
          FeedbackDialog(feature: feature, title: title, subtitle: subtitle),
    );
  }

  @override
  State<FeedbackDialog> createState() => _FeedbackDialogState();
}

class _FeedbackDialogState extends State<FeedbackDialog> {
  int _selectedRating = 0;
  final _commentController = TextEditingController();
  bool _isSubmitting = false;

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  String get _featureDisplayName {
    switch (widget.feature) {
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
        return 'this feature';
    }
  }

  Future<void> _submitFeedback() async {
    if (_selectedRating == 0) return;

    setState(() => _isSubmitting = true);

    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) return;

      final feedback = UserFeedback(
        id: '${user.uid}_${DateTime.now().millisecondsSinceEpoch}',
        userId: user.uid,
        userEmail: user.email,
        userName: user.displayName,
        feature: widget.feature,
        rating: _selectedRating,
        comment: _commentController.text.trim().isEmpty
            ? null
            : _commentController.text.trim(),
        timestamp: DateTime.now(),
      );

      await FeedbackService().submitFeedback(feedback);

      if (mounted) {
        Navigator.pop(context);
        widget.onSubmitted?.call();

        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Thank you for your feedback! 🙏'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to submit: $e')));
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Handle bar
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.grey.withValues(alpha: 0.3),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 24),

            // Icon
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: colors.primary.withValues(alpha: 0.1),
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.rate_review_rounded,
                size: 32,
                color: colors.primary,
              ),
            ),
            const SizedBox(height: 16),

            // Title
            Text(
              widget.title ?? 'How was your experience?',
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.bold,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),

            // Subtitle
            Text(
              widget.subtitle ?? 'Help us improve $_featureDisplayName',
              style: theme.textTheme.bodyMedium?.copyWith(color: Colors.grey),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),

            // Star Rating
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(5, (index) {
                final starNumber = index + 1;
                final isSelected = starNumber <= _selectedRating;

                return GestureDetector(
                  onTap: () => setState(() => _selectedRating = starNumber),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    padding: const EdgeInsets.all(8),
                    child: Icon(
                      isSelected
                          ? Icons.star_rounded
                          : Icons.star_outline_rounded,
                      size: 40,
                      color: isSelected ? Color(0xFF005A9C) : Colors.grey.shade400,
                    ),
                  ),
                );
              }),
            ),
            const SizedBox(height: 8),

            // Rating label
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 200),
              child: Text(
                _getRatingLabel(),
                key: ValueKey(_selectedRating),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: _selectedRating > 0 ? colors.primary : Colors.grey,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            const SizedBox(height: 24),

            // Comment field
            TextField(
              controller: _commentController,
              maxLines: 3,
              maxLength: 500,
              decoration: InputDecoration(
                hintText: 'Share your thoughts (optional)',
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                filled: true,
                fillColor: isDark
                    ? Colors.white.withValues(alpha: 0.05)
                    : Colors.grey.shade50,
              ),
            ),
            const SizedBox(height: 24),

            // Submit button
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _selectedRating > 0 && !_isSubmitting
                    ? _submitFeedback
                    : null,
                style: ElevatedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                child: _isSubmitting
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Submit Feedback'),
              ),
            ),
            const SizedBox(height: 12),

            // Skip button
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(
                'Maybe later',
                style: TextStyle(color: Colors.grey.shade600),
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _getRatingLabel() {
    switch (_selectedRating) {
      case 1:
        return 'Poor 😞';
      case 2:
        return 'Fair 😐';
      case 3:
        return 'Good 🙂';
      case 4:
        return 'Very Good 😊';
      case 5:
        return 'Excellent! 🤩';
      default:
        return 'Tap a star to rate';
    }
  }
}
