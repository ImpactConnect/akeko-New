import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/user_feedback.dart';

/// Service for managing in-app user feedback
class FeedbackService {
  static final FeedbackService _instance = FeedbackService._internal();
  factory FeedbackService() => _instance;
  FeedbackService._internal();

  final FirebaseFirestore _db = FirebaseFirestore.instance;

  /// Cooldown period in days before asking for feedback again
  static const int _cooldownDays = 7;

  /// Key prefix for SharedPreferences
  static const String _prefKeyPrefix = 'feedback_last_prompt_';

  /// Submit feedback to Firestore
  Future<void> submitFeedback(UserFeedback feedback) async {
    await _db.collection('feedback').doc(feedback.id).set(feedback.toMap());

    // Record that user provided feedback for this feature
    await _recordFeedbackGiven(feedback.userId, feedback.feature);
  }

  /// Check if we should request feedback from the user
  /// Returns true if cooldown has passed or user hasn't been prompted for this feature
  Future<bool> shouldRequestFeedback(String userId, String feature) async {
    final prefs = await SharedPreferences.getInstance();
    final key = '$_prefKeyPrefix${userId}_$feature';

    final lastPromptMs = prefs.getInt(key);
    if (lastPromptMs == null) {
      return true; // Never prompted before
    }

    final lastPrompt = DateTime.fromMillisecondsSinceEpoch(lastPromptMs);
    final daysSinceLastPrompt = DateTime.now().difference(lastPrompt).inDays;

    return daysSinceLastPrompt >= _cooldownDays;
  }

  /// Record that user was prompted for feedback (even if dismissed)
  Future<void> recordPromptShown(String userId, String feature) async {
    final prefs = await SharedPreferences.getInstance();
    final key = '$_prefKeyPrefix${userId}_$feature';
    await prefs.setInt(key, DateTime.now().millisecondsSinceEpoch);
  }

  /// Record that feedback was given (same as prompt, but can be extended)
  Future<void> _recordFeedbackGiven(String userId, String feature) async {
    await recordPromptShown(userId, feature);
  }

  /// Get all feedback for admin panel (with optional feature filter)
  Stream<List<UserFeedback>> getFeedbackStream({String? featureFilter}) {
    Query<Map<String, dynamic>> query = _db
        .collection('feedback')
        .orderBy('timestamp', descending: true);

    if (featureFilter != null && featureFilter.isNotEmpty) {
      query = query.where('feature', isEqualTo: featureFilter);
    }

    return query.limit(100).snapshots().map((snapshot) {
      return snapshot.docs
          .map((doc) => UserFeedback.fromFirestore(doc))
          .toList();
    });
  }

  /// Get feedback statistics for a feature
  Future<Map<String, dynamic>> getFeedbackStats(String feature) async {
    final query = await _db
        .collection('feedback')
        .where('feature', isEqualTo: feature)
        .get();

    if (query.docs.isEmpty) {
      return {
        'count': 0,
        'averageRating': 0.0,
        'ratingDistribution': {1: 0, 2: 0, 3: 0, 4: 0, 5: 0},
      };
    }

    int totalRating = 0;
    final distribution = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0};

    for (final doc in query.docs) {
      final rating = (doc.data()['rating'] as num?)?.toInt() ?? 0;
      if (rating >= 1 && rating <= 5) {
        totalRating += rating;
        distribution[rating] = (distribution[rating] ?? 0) + 1;
      }
    }

    return {
      'count': query.docs.length,
      'averageRating': totalRating / query.docs.length,
      'ratingDistribution': distribution,
    };
  }
}
