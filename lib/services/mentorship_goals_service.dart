import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/mentorship_goal.dart';
import '../models/milestone.dart';
import '../models/monthly_review.dart';

class MentorshipGoalsService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  // Collection references
  CollectionReference get _goalsCollection => _firestore.collection('mentorshipGoals');
  CollectionReference get _milestonesCollection => _firestore.collection('milestones');
  CollectionReference get _reviewsCollection => _firestore.collection('monthlyReviews');

  // ==================== GOALS ====================

  /// Create a new mentorship goal
  Future<String> createGoal({
    required String mentorshipId,
    required String studentId,
    required String mentorId,
    required String title,
    required String description,
    required DateTime targetDate,
    required String category,
    required String createdBy,
  }) async {
    try {
      final goal = MentorshipGoal(
        id: '', // Will be set by Firestore
        mentorshipId: mentorshipId,
        studentId: studentId,
        mentorId: mentorId,
        title: title,
        description: description,
        category: category,
        status: 'active',
        targetDate: targetDate,
        createdBy: createdBy,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

      final docRef = await _goalsCollection.add(goal.toFirestore());
      return docRef.id;
    } catch (e) {
      throw Exception('Failed to create goal: $e');
    }
  }

  /// Update goal
  Future<void> updateGoal(String goalId, Map<String, dynamic> updates) async {
    try {
      updates['updatedAt'] = Timestamp.fromDate(DateTime.now());
      await _goalsCollection.doc(goalId).update(updates);
    } catch (e) {
      throw Exception('Failed to update goal: $e');
    }
  }

  /// Complete a goal
  Future<void> completeGoal(String goalId, {String? notes}) async {
    try {
      await _goalsCollection.doc(goalId).update({
        'status': 'completed',
        'completedAt': Timestamp.fromDate(DateTime.now()),
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });
    } catch (e) {
      throw Exception('Failed to complete goal: $e');
    }
  }

  /// Get all goals for a mentorship
  Stream<List<MentorshipGoal>> getMentorshipGoals(String mentorshipId) {
    return _goalsCollection
        .where('mentorshipId', isEqualTo: mentorshipId)
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => MentorshipGoal.fromFirestore(doc)).toList());
  }

  /// Get active goals for a mentorship
  Stream<List<MentorshipGoal>> getActiveGoals(String mentorshipId) {
    return _goalsCollection
        .where('mentorshipId', isEqualTo: mentorshipId)
        .where('status', isEqualTo: 'active')
        .orderBy('targetDate', descending: false)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => MentorshipGoal.fromFirestore(doc)).toList());
  }

  /// Get a single goal (one-time fetch)
  Future<MentorshipGoal?> getGoal(String goalId) async {
    try {
      final doc = await _goalsCollection.doc(goalId).get();
      if (!doc.exists) return null;
      return MentorshipGoal.fromFirestore(doc);
    } catch (e) {
      throw Exception('Failed to get goal: $e');
    }
  }

  /// Get a single goal with real-time updates
  Stream<MentorshipGoal?> getGoalStream(String goalId) {
    return _goalsCollection.doc(goalId).snapshots().map((doc) {
      if (!doc.exists) return null;
      return MentorshipGoal.fromFirestore(doc);
    });
  }

  // ==================== MILESTONES ====================

  /// Create a new milestone
  Future<String> createMilestone({
    required String goalId,
    required String mentorshipId,
    required String title,
    String? description,
    DateTime? dueDate,
  }) async {
    try {
      final milestone = Milestone(
        id: '', // Will be set by Firestore
        goalId: goalId,
        mentorshipId: mentorshipId,
        title: title,
        description: description,
        dueDate: dueDate,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

      final docRef = await _milestonesCollection.add(milestone.toFirestore());

      // Update goal's total milestones count
      await _updateGoalMilestoneCount(goalId);

      return docRef.id;
    } catch (e) {
      throw Exception('Failed to create milestone: $e');
    }
  }

  /// Complete a milestone
  Future<void> completeMilestone(String milestoneId, {String? notes}) async {
    try {
      final milestone = await _milestonesCollection.doc(milestoneId).get();
      final goalId = (milestone.data() as Map<String, dynamic>)['goalId'];

      await _milestonesCollection.doc(milestoneId).update({
        'isCompleted': true,
        'completedAt': Timestamp.fromDate(DateTime.now()),
        'completionNotes': notes,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });

      // Update goal progress
      await _updateGoalProgress(goalId);
    } catch (e) {
      throw Exception('Failed to complete milestone: $e');
    }
  }

  /// Uncomplete a milestone
  Future<void> uncompleteMilestone(String milestoneId) async {
    try {
      final milestone = await _milestonesCollection.doc(milestoneId).get();
      final goalId = (milestone.data() as Map<String, dynamic>)['goalId'];

      await _milestonesCollection.doc(milestoneId).update({
        'isCompleted': false,
        'completedAt': null,
        'completionNotes': null,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });

      // Update goal progress
      await _updateGoalProgress(goalId);
    } catch (e) {
      throw Exception('Failed to uncomplete milestone: $e');
    }
  }

  /// Get milestones for a goal
  Stream<List<Milestone>> getGoalMilestones(String goalId) {
    return _milestonesCollection
        .where('goalId', isEqualTo: goalId)
        .orderBy('createdAt', descending: false)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => Milestone.fromFirestore(doc)).toList());
  }

  /// Delete milestone
  Future<void> deleteMilestone(String milestoneId) async {
    try {
      final milestone = await _milestonesCollection.doc(milestoneId).get();
      final goalId = (milestone.data() as Map<String, dynamic>)['goalId'];

      await _milestonesCollection.doc(milestoneId).delete();

      // Update goal milestone count
      await _updateGoalMilestoneCount(goalId);
    } catch (e) {
      throw Exception('Failed to delete milestone: $e');
    }
  }

  // ==================== MONTHLY REVIEWS ====================

  /// Create a monthly review
  Future<String> createMonthlyReview({
    required String mentorshipId,
    required String studentId,
    required String mentorId,
    required String month,
    required String studentReflection,
    String mentorFeedback = '',
    List<String> achievements = const [],
    List<String> challenges = const [],
    List<String> nextMonthFocus = const [],
    int? progressRating,
    int? engagementRating,
  }) async {
    try {
      final review = MonthlyReview(
        id: '', // Will be set by Firestore
        mentorshipId: mentorshipId,
        studentId: studentId,
        mentorId: mentorId,
        reviewDate: DateTime.now(),
        month: month,
        studentReflection: studentReflection,
        mentorFeedback: mentorFeedback,
        achievements: achievements,
        challenges: challenges,
        nextMonthFocus: nextMonthFocus,
        progressRating: progressRating,
        engagementRating: engagementRating,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

      final docRef = await _reviewsCollection.add(review.toFirestore());
      return docRef.id;
    } catch (e) {
      throw Exception('Failed to create monthly review: $e');
    }
  }

  /// Update monthly review
  Future<void> updateMonthlyReview(String reviewId, Map<String, dynamic> updates) async {
    try {
      updates['updatedAt'] = Timestamp.fromDate(DateTime.now());
      await _reviewsCollection.doc(reviewId).update(updates);
    } catch (e) {
      throw Exception('Failed to update review: $e');
    }
  }

  /// Get monthly reviews for a mentorship
  Stream<List<MonthlyReview>> getMonthlyReviews(String mentorshipId) {
    return _reviewsCollection
        .where('mentorshipId', isEqualTo: mentorshipId)
        .orderBy('reviewDate', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => MonthlyReview.fromFirestore(doc)).toList());
  }

  // ==================== HELPER METHODS ====================

  /// Update goal milestone count and progress
  Future<void> _updateGoalMilestoneCount(String goalId) async {
    try {
      final milestones = await _milestonesCollection
          .where('goalId', isEqualTo: goalId)
          .get();

      final total = milestones.docs.length;
      final completed = milestones.docs.where((doc) {
        final data = doc.data() as Map<String, dynamic>;
        return data['isCompleted'] == true;
      }).length;

      final progress = total > 0 ? (completed / total) * 100 : 0.0;

      await _goalsCollection.doc(goalId).update({
        'totalMilestones': total,
        'completedMilestones': completed,
        'progressPercentage': progress,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });
    } catch (e) {
      throw Exception('Failed to update goal milestone count: $e');
    }
  }

  /// Update goal progress based on milestones
  Future<void> _updateGoalProgress(String goalId) async {
    await _updateGoalMilestoneCount(goalId);
  }

  /// Get progress statistics for a mentorship
  Future<Map<String, dynamic>> getMentorshipProgress(String mentorshipId) async {
    try {
      final goalsSnapshot = await _goalsCollection
          .where('mentorshipId', isEqualTo: mentorshipId)
          .get();

      final activeGoals = goalsSnapshot.docs.where((doc) {
        final data = doc.data() as Map<String, dynamic>;
        return data['status'] == 'active';
      }).length;

      final completedGoals = goalsSnapshot.docs.where((doc) {
        final data = doc.data() as Map<String, dynamic>;
        return data['status'] == 'completed';
      }).length;

      final milestonesSnapshot = await _milestonesCollection
          .where('mentorshipId', isEqualTo: mentorshipId)
          .get();

      final totalMilestones = milestonesSnapshot.docs.length;
      final completedMilestones = milestonesSnapshot.docs.where((doc) {
        final data = doc.data() as Map<String, dynamic>;
        return data['isCompleted'] == true;
      }).length;

      final overallProgress = totalMilestones > 0
          ? (completedMilestones / totalMilestones) * 100
          : 0.0;

      return {
        'activeGoals': activeGoals,
        'completedGoals': completedGoals,
        'totalGoals': goalsSnapshot.docs.length,
        'totalMilestones': totalMilestones,
        'completedMilestones': completedMilestones,
        'overallProgress': overallProgress,
      };
    } catch (e) {
      throw Exception('Failed to get mentorship progress: $e');
    }
  }
}
