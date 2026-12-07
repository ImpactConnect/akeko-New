import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import '../models/study_goal.dart';
import '../models/goal_task.dart';

/// Service for managing Study Goals and their tasks
class StudyGoalsService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  // ==================== CACHE FOR HOMEPAGE PERFORMANCE ====================
  // Static cache shared across all instances
  static List<StudyGoal>? _cachedGoals;
  static List<GoalTask>? _cachedUpcomingTasks;
  static String? _cachedUserId;
  static DateTime? _cacheTime;
  static const _cacheDuration = Duration(minutes: 2);

  /// Check if cache is still valid
  bool _isCacheValid(String userId) {
    if (_cachedUserId != userId) return false;
    if (_cacheTime == null) return false;
    return DateTime.now().difference(_cacheTime!) < _cacheDuration;
  }

  /// Invalidate cache (call after mutations)
  static void invalidateCache() {
    _cachedGoals = null;
    _cachedUpcomingTasks = null;
    _cacheTime = null;
    debugPrint('[StudyGoalsService] Cache invalidated');
  }

  // ==================== GOALS ====================

  /// Get all active goals for a user (with caching)
  Future<List<StudyGoal>> getActiveGoals(
    String userId, {
    bool forceRefresh = false,
  }) async {
    // Return cached data if valid
    if (!forceRefresh && _isCacheValid(userId) && _cachedGoals != null) {
      debugPrint('[StudyGoalsService] Returning cached goals');
      return _cachedGoals!;
    }

    final snapshot = await _db
        .collection('studyGoals')
        .where('userId', isEqualTo: userId)
        .where('status', isEqualTo: 'active')
        .orderBy('deadline')
        .get();

    final goals = snapshot.docs
        .map((doc) => StudyGoal.fromFirestore(doc))
        .toList();

    // Update cache
    _cachedGoals = goals;
    _cachedUserId = userId;
    _cacheTime = DateTime.now();

    return goals;
  }

  /// Get all goals for a user (including completed/paused)
  Future<List<StudyGoal>> getAllGoals(String userId) async {
    final snapshot = await _db
        .collection('studyGoals')
        .where('userId', isEqualTo: userId)
        .orderBy('createdAt', descending: true)
        .get();

    return snapshot.docs.map((doc) => StudyGoal.fromFirestore(doc)).toList();
  }

  /// Get a single goal by ID
  Future<StudyGoal?> getGoalById(String goalId) async {
    final doc = await _db.collection('studyGoals').doc(goalId).get();
    if (!doc.exists) return null;
    return StudyGoal.fromFirestore(doc);
  }

  /// Stream a single goal for real-time updates
  Stream<StudyGoal?> streamGoal(String goalId) {
    return _db.collection('studyGoals').doc(goalId).snapshots().map((doc) {
      if (!doc.exists) return null;
      return StudyGoal.fromFirestore(doc);
    });
  }

  /// Create a new study goal
  Future<String> createGoal({
    required String userId,
    required String title,
    required List<String> objectives,
    required String examType,
    String? customExamName,
    required DateTime deadline,
  }) async {
    final docRef = _db.collection('studyGoals').doc();

    final goal = StudyGoal(
      id: docRef.id,
      userId: userId,
      title: title,
      objectives: objectives,
      examType: examType,
      customExamName: customExamName,
      deadline: deadline,
      createdAt: DateTime.now(),
    );

    await docRef.set(goal.toFirestore());
    debugPrint('Created goal: ${docRef.id}');

    return docRef.id;
  }

  /// Update goal status
  Future<void> updateGoalStatus(String goalId, String status) async {
    await _db.collection('studyGoals').doc(goalId).update({
      'status': status,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Update goal AI insights
  Future<void> updateGoalInsights(String goalId, List<String> insights) async {
    await _db.collection('studyGoals').doc(goalId).update({
      'aiInsights': insights,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Delete a goal and all its tasks
  Future<void> deleteGoal(String goalId) async {
    // Delete all tasks first
    final tasksSnapshot = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .get();

    for (final doc in tasksSnapshot.docs) {
      await doc.reference.delete();
    }

    // Delete the goal
    await _db.collection('studyGoals').doc(goalId).delete();
    debugPrint('Deleted goal and ${tasksSnapshot.docs.length} tasks');
  }

  // ==================== TASKS ====================

  /// Get all tasks for a goal
  Future<List<GoalTask>> getTasksForGoal(String goalId) async {
    final snapshot = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .orderBy('date')
        .orderBy('scheduledTime')
        .get();

    return snapshot.docs.map((doc) => GoalTask.fromFirestore(doc)).toList();
  }

  /// Get today's tasks across all goals for a user
  Future<List<GoalTask>> getTodaysTasks(String userId) async {
    final now = DateTime.now();
    final todayStart = DateTime(now.year, now.month, now.day);
    final todayEnd = todayStart.add(const Duration(days: 1));

    // Get all active goals
    final goals = await getActiveGoals(userId);

    final allTasks = <GoalTask>[];
    for (final goal in goals) {
      final snapshot = await _db
          .collection('studyGoals')
          .doc(goal.id)
          .collection('tasks')
          .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(todayStart))
          .where('date', isLessThan: Timestamp.fromDate(todayEnd))
          .orderBy('date')
          .orderBy('scheduledTime')
          .get();

      allTasks.addAll(snapshot.docs.map((doc) => GoalTask.fromFirestore(doc)));
    }

    // Sort by time
    allTasks.sort((a, b) => a.scheduledTime.compareTo(b.scheduledTime));
    return allTasks;
  }

  /// Get upcoming tasks for a goal (next 7 days)
  Future<List<GoalTask>> getUpcomingTasks(String goalId, {int days = 7}) async {
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day);
    final end = start.add(Duration(days: days));

    final snapshot = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
        .where('date', isLessThan: Timestamp.fromDate(end))
        .where('status', isEqualTo: 'pending')
        .orderBy('date')
        .orderBy('scheduledTime')
        .get();

    return snapshot.docs.map((doc) => GoalTask.fromFirestore(doc)).toList();
  }

  /// Get upcoming tasks across ALL active goals for a user (with caching)
  Future<List<GoalTask>> getUpcomingTasksForUser(
    String userId, {
    int limit = 5,
    bool forceRefresh = false,
  }) async {
    // Return cached data if valid
    if (!forceRefresh &&
        _isCacheValid(userId) &&
        _cachedUpcomingTasks != null) {
      debugPrint('[StudyGoalsService] Returning cached upcoming tasks');
      return _cachedUpcomingTasks!.take(limit).toList();
    }

    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day);
    final end = start.add(const Duration(days: 7));

    // Get all active goals (will use cache if valid)
    final goals = await getActiveGoals(userId, forceRefresh: forceRefresh);

    final allTasks = <GoalTask>[];
    for (final goal in goals) {
      final snapshot = await _db
          .collection('studyGoals')
          .doc(goal.id)
          .collection('tasks')
          .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
          .where('date', isLessThan: Timestamp.fromDate(end))
          .where('status', isEqualTo: 'pending')
          .orderBy('date')
          .orderBy('scheduledTime')
          .limit(10) // Fetch more for cache, then limit on return
          .get();

      allTasks.addAll(snapshot.docs.map((doc) => GoalTask.fromFirestore(doc)));
    }

    // Sort by date then time
    allTasks.sort((a, b) {
      final dateCompare = a.date.compareTo(b.date);
      if (dateCompare != 0) return dateCompare;
      return a.scheduledTime.compareTo(b.scheduledTime);
    });

    // Cache the results
    _cachedUpcomingTasks = allTasks;

    return allTasks.take(limit).toList();
  }

  /// Add a task to a goal
  Future<String> addTask({
    required String goalId,
    required String userId,
    required DateTime date,
    required String scheduledTime,
    required GoalActivityType activityType,
    required String subject,
    List<String> topics = const [],
    List<String>? weaknessAreas,
    String? year,
    int durationMinutes = 30,
  }) async {
    final docRef = _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .doc();

    final task = GoalTask(
      id: docRef.id,
      goalId: goalId,
      userId: userId,
      date: date,
      scheduledTime: scheduledTime,
      activityType: activityType,
      subject: subject,
      topics: topics,
      weaknessAreas: weaknessAreas,
      year: year,
      durationMinutes: durationMinutes,
    );

    await docRef.set(task.toFirestore());

    // Update goal task count
    await _db.collection('studyGoals').doc(goalId).update({
      'totalTasksCount': FieldValue.increment(1),
    });

    invalidateCache(); // Refresh homepage widget
    return docRef.id;
  }

  /// Add multiple tasks at once (for batch creation)
  Future<void> addTasks(String goalId, List<GoalTask> tasks) async {
    final batch = _db.batch();

    for (final task in tasks) {
      final docRef = _db
          .collection('studyGoals')
          .doc(goalId)
          .collection('tasks')
          .doc();

      batch.set(docRef, task.copyWith(id: docRef.id).toFirestore());
    }

    // Update goal task count
    batch.update(_db.collection('studyGoals').doc(goalId), {
      'totalTasksCount': FieldValue.increment(tasks.length),
    });

    await batch.commit();
    invalidateCache(); // Refresh homepage widget
    debugPrint('Added ${tasks.length} tasks to goal $goalId');
  }

  /// Mark a task as completed
  Future<void> completeTask(String goalId, String taskId) async {
    final now = DateTime.now();

    final taskRef = _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .doc(taskId);
    final taskSnap = await taskRef.get();
    final taskData = taskSnap.data();
    final alreadyCompleted = taskData?['status'] == 'completed';

    await taskRef.update({
      'status': 'completed',
      'completedAt': Timestamp.fromDate(now),
    });

    if (alreadyCompleted) {
      invalidateCache();
      return;
    }

    // Update goal progress and streak
    final goalDoc = await _db.collection('studyGoals').doc(goalId).get();
    final goalData = goalDoc.data() ?? <String, dynamic>{};

    final lastStudyDate = goalData['lastStudyDate'] != null
        ? (goalData['lastStudyDate'] as Timestamp).toDate()
        : null;

    int currentStreak = goalData['currentStreak'] ?? 0;
    int longestStreak = goalData['longestStreak'] ?? 0;

    // Check if this continues the streak (studied yesterday or first time)
    final today = DateTime(now.year, now.month, now.day);
    if (lastStudyDate != null) {
      final lastDate = DateTime(
        lastStudyDate.year,
        lastStudyDate.month,
        lastStudyDate.day,
      );
      final daysDiff = today.difference(lastDate).inDays;

      if (daysDiff == 1) {
        // Consecutive day - increase streak
        currentStreak++;
      } else if (daysDiff > 1) {
        // Streak broken - reset
        currentStreak = 1;
      }
      // daysDiff == 0 means same day, don't change streak
    } else {
      // First study - start streak
      currentStreak = 1;
    }

    if (currentStreak > longestStreak) {
      longestStreak = currentStreak;
    }

    await _db.collection('studyGoals').doc(goalId).update({
      'completedTasksCount': FieldValue.increment(1),
      'currentStreak': currentStreak,
      'longestStreak': longestStreak,
      'lastStudyDate': Timestamp.fromDate(now),
      'updatedAt': FieldValue.serverTimestamp(),
    });

    // Mirror verified completion to root `study_tasks` so Web Dashboard 14-week Heatmap,
    // Streak, Parent Digest & School Radar stay 100% unified across Mobile & Web.
    try {
      final uid = (taskData?['userId'] ?? goalData['userId'] ?? '').toString();
      if (uid.isNotEmpty) {
        final subject = (taskData?['subject'] ?? goalData['subject'] ?? 'General')
            .toString();
        final topics = (taskData?['topics'] is List)
            ? (taskData!['topics'] as List).map((e) => e.toString()).toList()
            : <String>[];
        final title = (taskData?['title'] ??
                (topics.isNotEmpty ? topics.join(', ') : subject))
            .toString();
        final durationMinutes =
            (taskData?['durationMinutes'] as num?)?.toInt() ?? 30;
        final activityType =
            (taskData?['activityType'] ?? 'topicStudy').toString();

        await _db.collection('study_tasks').add({
          'userId': uid,
          'goalId': goalId,
          'goalTaskId': taskId,
          'title': title,
          'subject': subject,
          'taskType': activityType,
          'duration': durationMinutes,
          'durationMinutes': durationMinutes,
          'status': 'completed',
          'source': 'mobile_study_goals',
          'completedAt': Timestamp.fromDate(now),
          'createdAt': FieldValue.serverTimestamp(),
        });
      }
    } catch (e) {
      debugPrint('Non-fatal: failed to mirror task to study_tasks: $e');
    }

    invalidateCache(); // Refresh homepage widget
  }

  /// Mark a task as missed
  Future<void> markTaskMissed(String goalId, String taskId) async {
    // Check if it was previously completed
    final taskDoc = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .doc(taskId)
        .get();

    if (!taskDoc.exists) return;
    final wasCompleted = taskDoc.data()?['status'] == 'completed';

    await taskDoc.reference.update({
      'status': 'missed',
      'updatedAt': FieldValue.serverTimestamp(),
    });

    // Decrement completion count if it was previously completed
    if (wasCompleted) {
      await _db.collection('studyGoals').doc(goalId).update({
        'completedTasksCount': FieldValue.increment(-1),
      });
    }

    invalidateCache(); // Refresh homepage widget
  }

  /// Skip a task
  Future<void> skipTask(String goalId, String taskId) async {
    // Check if it was previously completed
    final taskDoc = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .doc(taskId)
        .get();

    if (!taskDoc.exists) return;
    final wasCompleted = taskDoc.data()?['status'] == 'completed';

    await taskDoc.reference.update({
      'status': 'skipped',
      'updatedAt': FieldValue.serverTimestamp(),
    });

    // Decrement completion count if it was previously completed
    if (wasCompleted) {
      await _db.collection('studyGoals').doc(goalId).update({
        'completedTasksCount': FieldValue.increment(-1),
      });
    }

    invalidateCache(); // Refresh homepage widget
  }

  /// Delete a task
  Future<void> deleteTask(String goalId, String taskId) async {
    // Get task first to check status
    final taskDoc = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .doc(taskId)
        .get();

    if (!taskDoc.exists) return;
    final taskData = taskDoc.data()!;
    final wasCompleted = taskData['status'] == 'completed';

    await taskDoc.reference.delete();

    // Update counts
    final updates = <String, dynamic>{
      'totalTasksCount': FieldValue.increment(-1),
    };

    if (wasCompleted) {
      updates['completedTasksCount'] = FieldValue.increment(-1);
    }

    await _db.collection('studyGoals').doc(goalId).update(updates);

    invalidateCache(); // Refresh homepage widget
  }

  // ==================== STATS ====================

  /// Get progress stats for a goal
  Future<Map<String, dynamic>> getGoalStats(String goalId) async {
    final tasks = await getTasksForGoal(goalId);

    final completed = tasks.where((t) => t.status == 'completed').length;
    final missed = tasks.where((t) => t.status == 'missed').length;
    final pending = tasks.where((t) => t.status == 'pending').length;
    final total = tasks.length;

    return {
      'completed': completed,
      'missed': missed,
      'pending': pending,
      'total': total,
      'completionRate': total > 0 ? (completed / total * 100) : 0,
    };
  }

  /// Get weekly stats for a goal
  Future<Map<String, dynamic>> getWeeklyStats(String goalId) async {
    final now = DateTime.now();
    final weekStart = now.subtract(Duration(days: now.weekday - 1));
    final weekEnd = weekStart.add(const Duration(days: 7));

    final snapshot = await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(weekStart))
        .where('date', isLessThan: Timestamp.fromDate(weekEnd))
        .get();

    final tasks = snapshot.docs
        .map((doc) => GoalTask.fromFirestore(doc))
        .toList();

    final completed = tasks.where((t) => t.status == 'completed').length;
    final missed = tasks.where((t) => t.status == 'missed').length;
    final pending = tasks.where((t) => t.status == 'pending').length;

    // Group by day for chart data
    final dailyData = <String, int>{};
    for (final task in tasks.where((t) => t.status == 'completed')) {
      final dayKey = '${task.date.month}/${task.date.day}';
      dailyData[dayKey] = (dailyData[dayKey] ?? 0) + 1;
    }

    return {
      'completed': completed,
      'missed': missed,
      'pending': pending,
      'total': tasks.length,
      'dailyData': dailyData,
    };
  }

  /// Reschedule a task to a new date and time
  Future<void> rescheduleTask({
    required String goalId,
    required String taskId,
    required DateTime newDate,
    required String newTime,
  }) async {
    await _db
        .collection('studyGoals')
        .doc(goalId)
        .collection('tasks')
        .doc(taskId)
        .update({
          'date': Timestamp.fromDate(newDate),
          'scheduledTime': newTime,
          'remindersSent': {}, // Reset reminder flags for new schedule
          'rescheduledAt': FieldValue.serverTimestamp(),
          'rescheduledCount': FieldValue.increment(1),
        });

    debugPrint('Task $taskId rescheduled to $newDate at $newTime');
  }
}
