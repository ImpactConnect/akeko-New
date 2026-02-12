import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../models/study_plan.dart';
import '../models/study_task.dart';
import '../utils/app_logger.dart';

/// Service for managing Smart Learning Plans
class SmartLearningService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  // Cache storage
  final Map<String, List<StudyPlan>> _cachedPlans = {};
  final Map<String, DateTime> _cachedPlansTime = {};
  final Map<String, List<StudyTask>> _cachedTasks = {};
  final Map<String, DateTime> _cachedTasksTime = {};

  // Cache duration
  static const Duration _cacheDuration = Duration(minutes: 5);

  CollectionReference get _plansCollection => _db.collection('study_plans');
  CollectionReference get _tasksCollection => _db.collection('study_tasks');

  /// Get the active study plan for a user
  Future<StudyPlan?> getActivePlan(String userId) async {
    // Check cache first for plans
    if (_cachedPlans.containsKey(userId)) {
      final plans = _cachedPlans[userId]!;
      try {
        return plans.firstWhere((p) => p.status == 'active');
      } catch (_) {
        return null;
      }
    }

    final query = await _plansCollection
        .where('userId', isEqualTo: userId)
        .where('status', isEqualTo: 'active')
        .orderBy('createdAt', descending: true)
        .limit(1)
        .get();

    if (query.docs.isEmpty) return null;
    return StudyPlan.fromFirestore(query.docs.first);
  }

  /// Get all plans for a user with caching
  Future<List<StudyPlan>> getUserPlans(
    String userId, {
    bool forceRefresh = false,
  }) async {
    // Use cache if available and fresh
    if (!forceRefresh &&
        _cachedPlans.containsKey(userId) &&
        _cachedPlansTime[userId] != null &&
        DateTime.now().difference(_cachedPlansTime[userId]!) < _cacheDuration) {
      return _cachedPlans[userId]!;
    }

    final query = await _plansCollection
        .where('userId', isEqualTo: userId)
        .get();

    final plans = query.docs
        .map((doc) => StudyPlan.fromFirestore(doc))
        .toList();
    // Sort client-side
    plans.sort((a, b) => b.createdAt.compareTo(a.createdAt));

    // Update cache
    _cachedPlans[userId] = plans;
    _cachedPlansTime[userId] = DateTime.now();

    return plans;
  }

  /// Invalidate cache (call this when modifying plans/tasks)
  void invalidateCache(String userId) {
    _cachedPlans.remove(userId);
    _cachedPlansTime.remove(userId);
    _cachedTasks.remove(userId);
    _cachedTasksTime.remove(userId);
  }

  /// Get a specific plan by ID
  Future<StudyPlan?> getPlanById(String planId) async {
    final doc = await _plansCollection.doc(planId).get();
    if (!doc.exists) return null;
    return StudyPlan.fromFirestore(doc);
  }

  /// Create a new study plan and generate tasks
  Future<StudyPlan> createPlan({
    required String userId,
    required String examType,
    required DateTime examDate,
    required List<String> subjects,
    required List<String> prioritySubjects,
    required Map<String, int> availableDays,
    String preferredTime = 'afternoon',
    Map<String, List<StudyTaskType>>? dailyActivities,
    Map<String, Map<String, dynamic>>? activityConfigs,
  }) async {
    // Calculate week boundaries - Start from TODAY to allow "Rolling" weekly plan
    final now = DateTime.now();
    final weekStart = DateTime(now.year, now.month, now.day);
    final weekEnd = weekStart.add(const Duration(days: 6));

    // Note: We no longer deactivate existing plans automatically
    // Users can have multiple active goals running

    // Create plan document
    final planRef = _plansCollection.doc();
    final plan = StudyPlan(
      id: planRef.id,
      userId: userId,
      weekStart: DateTime(weekStart.year, weekStart.month, weekStart.day),
      weekEnd: DateTime(weekEnd.year, weekEnd.month, weekEnd.day, 23, 59, 59),
      examType: examType,
      examDate: examDate,
      subjects: subjects,
      prioritySubjects: prioritySubjects,
      availableDays: availableDays,
      preferredTime: preferredTime,
      status: 'active',
      createdAt: now,
    );

    await planRef.set(plan.toFirestore());

    // Generate tasks for this week using user-selected activities
    await _generateWeeklyTasks(
      plan,
      dailyActivities: dailyActivities,
      activityConfigs: activityConfigs,
    );

    return plan;
  }

  /// Update an existing study plan
  Future<void> updatePlan({
    required String planId,
    required String userId,
    required String examType,
    required DateTime examDate,
    required List<String> subjects,
    required List<String> prioritySubjects,
    required Map<String, int> availableDays,
    required String preferredTime,
    Map<String, List<StudyTaskType>>? dailyActivities,
    Map<String, Map<String, dynamic>>? activityConfigs,
  }) async {
    final now = DateTime.now();
    final planRef = _plansCollection.doc(planId);

    // Update plan document
    await planRef.update({
      'examType': examType,
      'examDate': Timestamp.fromDate(examDate),
      'subjects': subjects,
      'prioritySubjects': prioritySubjects,
      'availableDays': availableDays,
      'preferredTime': preferredTime,
    });

    // Delete PENDING tasks for this plan
    // SECURITY NOTE: Must include userId in query to satisfy security rules
    final pendingTasks = await _tasksCollection
        .where('planId', isEqualTo: planId)
        .where('userId', isEqualTo: userId)
        .where('status', isEqualTo: 'pending')
        .get();

    final batch = _db.batch();
    for (final doc in pendingTasks.docs) {
      batch.delete(doc.reference);
    }
    await batch.commit();

    // Fetch updated plan to get correct dates
    final doc = await planRef.get();
    final plan = StudyPlan.fromFirestore(doc);

    // Generate new tasks for remaining days
    await _generateWeeklyTasks(
      plan,
      dailyActivities: dailyActivities,
      activityConfigs: activityConfigs,
      regenerate: true,
    );
  }

  /// Deactivate existing active plans for user
  Future<void> _deactivateExistingPlans(String userId) async {
    final activePlans = await _plansCollection
        .where('userId', isEqualTo: userId)
        .where('status', isEqualTo: 'active')
        .get();

    final batch = _db.batch();
    for (final doc in activePlans.docs) {
      batch.update(doc.reference, {'status': 'completed'});
    }
    await batch.commit();
  }

  /// Generate weekly tasks based on plan settings and user-selected activities
  Future<void> _generateWeeklyTasks(
    StudyPlan plan, {
    Map<String, List<StudyTaskType>>? dailyActivities,
    Map<String, Map<String, dynamic>>? activityConfigs,
    bool regenerate = false,
  }) async {
    final batch = _db.batch();
    final tasks = <StudyTask>[];
    final now = DateTime.now();
    final todayStart = DateTime(now.year, now.month, now.day);

    // Days of the week - used for fallback
    const dayNames = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];

    // Calculate days until exam for intensity adjustment
    final daysUntilExam = plan.daysUntilExam ?? 30;
    final isExamSoon = daysUntilExam <= 14;

    for (int dayIndex = 0; dayIndex < 7; dayIndex++) {
      final taskDate = plan.weekStart.add(Duration(days: dayIndex));
      final dateKey = DateFormat('yyyy-MM-dd').format(taskDate);
      final dayName = dayNames[taskDate.weekday - 1]; // weekday is 1-7

      // Check for specific date availability first, then fallback to generic day name
      final hoursAvailable =
          plan.availableDays[dateKey] ?? plan.availableDays[dayName] ?? 0;

      if (hoursAvailable == 0) continue; // Rest day

      // If regenerating (updating plan), only create tasks for today and future
      // We don't want to create pending tasks in the past
      if (regenerate && taskDate.isBefore(todayStart)) {
        continue;
      }

      final minutesAvailable = hoursAvailable * 60;

      // Get activities for this day - check date specific then generic
      final activitiesForDay =
          dailyActivities?[dateKey] ?? dailyActivities?[dayName] ?? [];

      // Determine subjects for this day
      final subjectsForDay = _getSubjectsForDay(
        dayIndex,
        plan.subjects,
        plan.prioritySubjects,
      );

      int taskOrder = 0;
      int remainingMinutes = minutesAvailable;

      // If user selected activities, use those
      if (activitiesForDay.isNotEmpty) {
        for (final taskType in activitiesForDay) {
          if (remainingMinutes <= 0) break;

          final subject = subjectsForDay[taskOrder % subjectsForDay.length];
          final duration = _getTaskDuration(taskType, remainingMinutes);

          // Get config and metadata
          final configKey = '${dayName}_${taskType.name}';
          final config = activityConfigs?[configKey];
          final topic = config?['topic'] as String?;

          final taskRef = _tasksCollection.doc();
          final task = StudyTask(
            id: taskRef.id,
            planId: plan.id,
            userId: plan.userId,
            date: taskDate,
            subject: subject,
            topic: topic,
            taskType: taskType,
            durationMinutes: duration,
            status: 'pending',
            order: taskOrder,
            metadata: config,
          );

          batch.set(taskRef, task.toFirestore());
          tasks.add(task);

          remainingMinutes -= duration;
          taskOrder++;
        }
      } else {
        // Fallback: auto-generate based on day and exam proximity
        for (final subject in subjectsForDay) {
          if (remainingMinutes <= 0) break;

          final taskType = _getTaskTypeForDay(dayIndex, isExamSoon, taskOrder);
          final duration = _getTaskDuration(taskType, remainingMinutes);

          final taskRef = _tasksCollection.doc();
          final task = StudyTask(
            id: taskRef.id,
            planId: plan.id,
            userId: plan.userId,
            date: taskDate,
            subject: subject,
            topic: null,
            taskType: taskType,
            durationMinutes: duration,
            status: 'pending',
            order: taskOrder,
          );

          batch.set(taskRef, task.toFirestore());
          tasks.add(task);

          remainingMinutes -= duration;
          taskOrder++;
        }
      }
    }

    await batch.commit();
  }

  /// Get subjects to study for a specific day
  List<String> _getSubjectsForDay(
    int dayIndex,
    List<String> allSubjects,
    List<String> prioritySubjects,
  ) {
    if (allSubjects.isEmpty) return [];

    // Rotate through subjects, prioritizing priority subjects
    final subjects = <String>[];

    // Add a priority subject if available
    if (prioritySubjects.isNotEmpty) {
      final priorityIndex = dayIndex % prioritySubjects.length;
      subjects.add(prioritySubjects[priorityIndex]);
    }

    // Add a regular subject
    final regularIndex = dayIndex % allSubjects.length;
    final regularSubject = allSubjects[regularIndex];
    if (!subjects.contains(regularSubject)) {
      subjects.add(regularSubject);
    }

    return subjects;
  }

  /// Determine task type based on day and exam proximity
  StudyTaskType _getTaskTypeForDay(
    int dayIndex,
    bool isExamSoon,
    int taskOrder,
  ) {
    // Saturday is always mock test day
    if (dayIndex == 5) return StudyTaskType.mockExam;

    // Sunday is review day
    if (dayIndex == 6) return StudyTaskType.revision;

    // If exam is soon, more practice
    if (isExamSoon) {
      return taskOrder == 0
          ? StudyTaskType.pastQuestions
          : StudyTaskType.revision;
    }

    // Normal schedule: alternate between topic study and past questions
    return taskOrder == 0
        ? StudyTaskType.topicStudy
        : StudyTaskType.pastQuestions;
  }

  /// Get appropriate duration for task type
  int _getTaskDuration(StudyTaskType type, int maxMinutes) {
    return maxMinutes.clamp(15, type.defaultDuration);
  }

  /// Get today's tasks for a user
  Future<List<StudyTask>> getTodaysTasks(
    String userId, {
    bool forceRefresh = false,
  }) async {
    // Check cache
    if (!forceRefresh &&
        _cachedTasks.containsKey(userId) &&
        _cachedTasksTime[userId] != null &&
        DateTime.now().difference(_cachedTasksTime[userId]!) < _cacheDuration) {
      return _cachedTasks[userId]!;
    }

    final now = DateTime.now();
    final todayStart = DateTime(now.year, now.month, now.day);
    final todayEnd = todayStart.add(const Duration(days: 1));

    final query = await _tasksCollection
        .where('userId', isEqualTo: userId)
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(todayStart))
        .where('date', isLessThan: Timestamp.fromDate(todayEnd))
        .orderBy('date')
        .orderBy('order')
        .get();

    final tasks = query.docs
        .map((doc) => StudyTask.fromFirestore(doc))
        .toList();

    // Update cache
    _cachedTasks[userId] = tasks;
    _cachedTasksTime[userId] = DateTime.now();

    return tasks;
  }

  /// Get tasks for a specific date range, optionally filtered by planId
  Future<List<StudyTask>> getTasksForDateRange(
    String userId,
    DateTime start,
    DateTime end, {
    String? planId,
  }) async {
    var query = _tasksCollection
        .where('userId', isEqualTo: userId)
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
        .where('date', isLessThanOrEqualTo: Timestamp.fromDate(end));

    // Filter by planId if provided - ensures only tasks for this plan are shown
    if (planId != null) {
      query = query.where('planId', isEqualTo: planId);
    }

    final result = await query.orderBy('date').orderBy('order').get();
    return result.docs.map((doc) => StudyTask.fromFirestore(doc)).toList();
  }

  /// Mark a task as completed
  Future<void> markTaskComplete({
    required String taskId,
    String? userId, // Add userId for cache invalidation
    int? score,
    int? totalQuestions,
    String? sessionId,
  }) async {
    await _tasksCollection.doc(taskId).update({
      'status': 'completed',
      'completedAt': Timestamp.now(),
      if (score != null) 'score': score,
      if (totalQuestions != null) 'totalQuestions': totalQuestions,
      if (sessionId != null) 'sessionId': sessionId,
    });

    if (userId != null) invalidateCache(userId);
  }

  /// Skip a task
  Future<void> skipTask(String taskId, {String? userId}) async {
    await _tasksCollection.doc(taskId).update({'status': 'skipped'});
    if (userId != null) invalidateCache(userId);
  }

  // Cache for weekly summary
  final Map<String, Map<String, dynamic>> _cachedSummary = {};
  final Map<String, DateTime> _cachedSummaryTime = {};

  /// Get weekly summary statistics
  Future<Map<String, dynamic>> getWeeklySummary(
    String userId, {
    bool forceRefresh = false,
  }) async {
    // Check cache
    if (!forceRefresh &&
        _cachedSummary.containsKey(userId) &&
        _cachedSummaryTime[userId] != null &&
        DateTime.now().difference(_cachedSummaryTime[userId]!) <
            _cacheDuration) {
      return _cachedSummary[userId]!;
    }

    final plan = await getActivePlan(userId);
    if (plan == null) {
      return {'hasActivePlan': false};
    }

    final tasks = await getTasksForDateRange(
      userId,
      plan.weekStart,
      plan.weekEnd,
    );

    final totalTasks = tasks.length;
    final completedTasks = tasks.where((t) => t.status == 'completed').length;
    final skippedTasks = tasks.where((t) => t.status == 'skipped').length;
    final pendingTasks = tasks.where((t) => t.status == 'pending').length;

    // Calculate average score from practice/mock tasks
    final scoredTasks = tasks.where(
      (t) => t.score != null && t.totalQuestions != null,
    );
    double averageScore = 0;
    if (scoredTasks.isNotEmpty) {
      final totalPercentage = scoredTasks.fold<double>(
        0,
        (sum, t) => sum + (t.score! / t.totalQuestions! * 100),
      );
      averageScore = totalPercentage / scoredTasks.length;
    }

    // Calculate total study time
    final totalMinutes = tasks
        .where((t) => t.status == 'completed')
        .fold<int>(0, (sum, t) => sum + t.durationMinutes);

    // Get subject breakdown
    final subjectStats = <String, Map<String, int>>{};
    for (final task in tasks) {
      subjectStats.putIfAbsent(
        task.subject,
        () => {'completed': 0, 'total': 0},
      );
      subjectStats[task.subject]!['total'] =
          (subjectStats[task.subject]!['total'] ?? 0) + 1;
      if (task.status == 'completed') {
        subjectStats[task.subject]!['completed'] =
            (subjectStats[task.subject]!['completed'] ?? 0) + 1;
      }
    }

    final result = {
      'hasActivePlan': true,
      'planId': plan.id,
      'examType': plan.examType,
      'daysUntilExam': plan.daysUntilExam,
      'totalTasks': totalTasks,
      'completedTasks': completedTasks,
      'skippedTasks': skippedTasks,
      'pendingTasks': pendingTasks,
      'completionRate': totalTasks > 0
          ? (completedTasks / totalTasks * 100)
          : 0,
      'averageScore': averageScore,
      'totalStudyMinutes': totalMinutes,
      'subjectStats': subjectStats,
    };

    // Update cache
    _cachedSummary[userId] = result;
    _cachedSummaryTime[userId] = DateTime.now();

    return result;
  }

  /// Get learning insights/notifications for homepage widget
  Future<Map<String, dynamic>> getLearningInsights(String userId) async {
    final plan = await getActivePlan(userId);
    if (plan == null) {
      return {
        'hasActivePlan': false,
        'message': 'Create a study plan to get started!',
        'actionText': 'Create Plan',
      };
    }

    final todaysTasks = await getTodaysTasks(userId);
    final completedToday = todaysTasks
        .where((t) => t.status == 'completed')
        .length;
    final totalToday = todaysTasks.length;

    // Get extended metrics for streak
    final metrics = await getExtendedMetrics(userId);
    final streak = metrics['currentStreak'] ?? 0;

    // Generate motivational message
    String message;
    String? nextTaskSubject;
    StudyTaskType? nextTaskType;

    if (totalToday == 0) {
      message = '🎉 Rest day! Take a break and recharge.';
    } else if (completedToday == totalToday) {
      message = '🌟 All done for today! Great job!';
    } else {
      final pendingTask = todaysTasks.firstWhere(
        (t) => t.status == 'pending',
        orElse: () => todaysTasks.first,
      );
      nextTaskSubject = pendingTask.subject;
      nextTaskType = pendingTask.taskType;
      message =
          'Next up: ${pendingTask.taskTypeDisplay} - ${pendingTask.subject}';
    }

    return {
      'hasActivePlan': true,
      'activePlanId': plan.id,
      'message': message,
      'completedToday': completedToday,
      'totalToday': totalToday,
      'nextTaskSubject': nextTaskSubject,
      'nextTaskType': nextTaskType?.name,
      'daysUntilExam': plan.daysUntilExam,
      'examType': plan.examType,
      'streak': streak,
    };
  }

  /// Delete a plan and all its tasks
  Future<void> deletePlan(String planId) async {
    // Delete all tasks for this plan
    final tasks = await _tasksCollection
        .where('planId', isEqualTo: planId)
        .get();

    final batch = _db.batch();
    for (final doc in tasks.docs) {
      batch.delete(doc.reference);
    }
    batch.delete(_plansCollection.doc(planId));

    await batch.commit();
  }

  /// Regenerate tasks for current week (for plan updates)
  Future<void> regenerateTasks(String planId) async {
    final planDoc = await _plansCollection.doc(planId).get();
    if (!planDoc.exists) return;

    final plan = StudyPlan.fromFirestore(planDoc);

    // Delete existing tasks for this plan
    final existingTasks = await _tasksCollection
        .where('planId', isEqualTo: planId)
        .get();

    final batch = _db.batch();
    for (final doc in existingTasks.docs) {
      batch.delete(doc.reference);
    }
    await batch.commit();

    // Generate new tasks
    await _generateWeeklyTasks(plan);
  }

  /// Get extended metrics for dashboard (includes streak, missed days)
  Future<Map<String, dynamic>> getExtendedMetrics(String userId) async {
    final plan = await getActivePlan(userId);
    if (plan == null) {
      return {'hasActivePlan': false};
    }

    final tasks = await getTasksForDateRange(
      userId,
      plan.weekStart,
      plan.weekEnd,
    );
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);

    // Calculate days studied (days with at least one completed task)
    final daysWithCompletedTasks = <int>{};
    final daysWithTasks = <int>{};
    final daysWithMissedTasks = <int>{};

    for (final task in tasks) {
      final taskDay = task.date.difference(plan.weekStart).inDays;
      daysWithTasks.add(taskDay);

      if (task.status == 'completed') {
        daysWithCompletedTasks.add(taskDay);
      } else if (task.date.isBefore(today) && task.status == 'pending') {
        daysWithMissedTasks.add(taskDay);
      }
    }

    // Calculate streak (consecutive days with all tasks completed)
    int streak = 0;
    for (int i = 6; i >= 0; i--) {
      final dayDate = plan.weekStart.add(Duration(days: i));
      if (dayDate.isAfter(today)) continue;

      final dayTasks = tasks
          .where(
            (t) =>
                t.date.year == dayDate.year &&
                t.date.month == dayDate.month &&
                t.date.day == dayDate.day,
          )
          .toList();

      if (dayTasks.isEmpty) continue;

      final allCompleted = dayTasks.every((t) => t.status == 'completed');
      if (allCompleted) {
        streak++;
      } else {
        break;
      }
    }

    // Get subject-wise performance
    final subjectPerformance = <String, Map<String, dynamic>>{};
    for (final task in tasks.where((t) => t.score != null)) {
      subjectPerformance.putIfAbsent(
        task.subject,
        () => {'totalScore': 0, 'totalQuestions': 0, 'sessions': 0},
      );
      subjectPerformance[task.subject]!['totalScore'] += task.score!;
      subjectPerformance[task.subject]!['totalQuestions'] +=
          task.totalQuestions!;
      subjectPerformance[task.subject]!['sessions']++;
    }

    // Calculate average per subject
    final subjectAverages = <String, double>{};
    for (final entry in subjectPerformance.entries) {
      final totalQ = entry.value['totalQuestions'] as int;
      if (totalQ > 0) {
        subjectAverages[entry.key] =
            (entry.value['totalScore'] as int) / totalQ * 100;
      }
    }

    // Find weakest subjects
    final weakestSubjects = subjectAverages.entries
        .where((e) => e.value < 70)
        .map((e) => e.key)
        .toList();

    return {
      'hasActivePlan': true,
      'examType': plan.examType,
      'daysUntilExam': plan.daysUntilExam,
      'daysStudied': daysWithCompletedTasks.length,
      'daysMissed': daysWithMissedTasks.length,
      'currentStreak': streak,
      'tasksCompleted': tasks.where((t) => t.status == 'completed').length,
      'totalTasks': tasks.length,
      'subjectAverages': subjectAverages,
      'weakestSubjects': weakestSubjects,
    };
  }

  /// Get AI-powered study recommendations
  Future<List<Map<String, String>>> getStudyRecommendations(
    String userId,
  ) async {
    final metrics = await getExtendedMetrics(userId);
    if (metrics['hasActivePlan'] != true) return [];

    final recommendations = <Map<String, String>>[];
    final daysUntilExam = metrics['daysUntilExam'] as int?;
    final daysMissed = metrics['daysMissed'] as int? ?? 0;
    final streak = metrics['currentStreak'] as int? ?? 0;
    final weakestSubjects = metrics['weakestSubjects'] as List<String>? ?? [];

    // Urgency-based recommendations
    if (daysUntilExam != null && daysUntilExam <= 7) {
      recommendations.add({
        'icon': '⚡',
        'title': 'Final Push Mode',
        'description': 'Focus on practice tests and review. Avoid new topics.',
      });
    }

    // Missed days recommendations
    if (daysMissed >= 2) {
      recommendations.add({
        'icon': '📅',
        'title': 'Catch Up Needed',
        'description':
            'You missed $daysMissed day${daysMissed > 1 ? 's' : ''}. Consider extra study this weekend.',
      });
    }

    // Streak motivation
    if (streak >= 3) {
      recommendations.add({
        'icon': '🔥',
        'title': '$streak Day Streak!',
        'description': 'Amazing consistency! Keep the momentum going.',
      });
    } else if (streak == 0 && daysMissed > 0) {
      recommendations.add({
        'icon': '💪',
        'title': 'Start Fresh Today',
        'description':
            'Every expert was once a beginner. Let\'s build a new streak!',
      });
    }

    // Weakness-based recommendations
    if (weakestSubjects.isNotEmpty) {
      recommendations.add({
        'icon': '🎯',
        'title': 'Focus Area',
        'description':
            'Extra practice recommended: ${weakestSubjects.take(2).join(", ")}',
      });
    }

    // Default motivation if no specific recommendations
    if (recommendations.isEmpty) {
      recommendations.add({
        'icon': '✨',
        'title': 'You\'re On Track!',
        'description': 'Keep up the great work. Consistency is key.',
      });
    }

    return recommendations;
  }

  /// Get identified weakness areas for a subject from previous exam sessions
  Future<List<String>> getWeaknessAreas(String userId, String subject) async {
    try {
      // Query recent sessions with analysis
      final query = await _db
          .collection('exam_prep')
          .doc('sessions')
          .collection('items')
          .where('user_id', isEqualTo: userId)
          .where('subject', isEqualTo: subject)
          .orderBy('last_updated', descending: true)
          .limit(5)
          .get();

      final weaknesses = <String>{};

      for (final doc in query.docs) {
        final data = doc.data();
        if (data['analysis_result'] != null) {
          final analysis = data['analysis_result'] as Map<String, dynamic>;
          // adapt based on actual analysis structure
          final areas =
              analysis['weak_areas'] ??
              analysis['weaknesses'] ??
              analysis['areas_to_improve'];

          if (areas is List) {
            weaknesses.addAll(areas.map((e) => e.toString()));
          }
        }
      }

      return weaknesses.toList();
    } catch (e) {
      AppLogger.e('Error fetching weakness areas: $e', tag: 'SmartLearning');
      return [];
    }
  }

  // ==================== AI Features ====================

  /// Get AI-generated weekly insights for a study plan
  Future<Map<String, dynamic>> getAIInsights(
    String userId, {
    String? planId,
  }) async {
    AppLogger.d(
      'getAIInsights called - userId: $userId, planId: $planId',
      tag: 'SmartLearning',
    );
    try {
      final func = FirebaseFunctions.instance.httpsCallable(
        'generateStudyInsights',
      );
      AppLogger.d(
        'Calling Cloud Function: generateStudyInsights',
        tag: 'SmartLearning',
      );
      final result = await func.call({
        'userId': userId,
        if (planId != null) 'planId': planId,
      });
      AppLogger.d(
        'generateStudyInsights returned successfully',
        tag: 'SmartLearning',
      );

      final data = result.data;
      AppLogger.d(
        'Response data type: ${data.runtimeType}',
        tag: 'SmartLearning',
      );
      if (data is Map<String, dynamic>) {
        return data;
      }
      return {
        'summary': 'Unable to generate insights.',
        'strengths': [],
        'focusAreas': [],
        'tip': 'Keep studying consistently!',
        'motivationScore': 5,
      };
    } catch (e, stackTrace) {
      AppLogger.e('ERROR in getAIInsights: $e', tag: 'SmartLearning');
      AppLogger.d('Stack trace: $stackTrace', tag: 'SmartLearning');
      return {
        'summary': 'AI insights unavailable. Check back later!',
        'strengths': [],
        'focusAreas': [],
        'tip': 'Stay consistent with your study plan.',
        'motivationScore': 5,
        'error': e.toString(),
      };
    }
  }

  /// Get cached insights from plan document (faster, no AI call)
  Future<Map<String, dynamic>?> getCachedInsights(String planId) async {
    try {
      final doc = await _plansCollection.doc(planId).get();
      if (!doc.exists) return null;

      final data = doc.data() as Map<String, dynamic>?;
      if (data != null && data['lastInsights'] != null) {
        return Map<String, dynamic>.from(data['lastInsights']);
      }
      return null;
    } catch (e) {
      AppLogger.e('Error getting cached insights: $e', tag: 'SmartLearning');
      return null;
    }
  }

  /// Get AI-generated task recommendation for what to study next
  Future<Map<String, dynamic>> getRecommendation(String userId) async {
    AppLogger.d(
      'getRecommendation called - userId: $userId',
      tag: 'SmartLearning',
    );
    try {
      final func = FirebaseFunctions.instance.httpsCallable(
        'generateTaskRecommendation',
      );
      AppLogger.d(
        'Calling Cloud Function: generateTaskRecommendation',
        tag: 'SmartLearning',
      );
      final result = await func.call({
        'userId': userId,
        'context': 'home_screen',
      });
      AppLogger.d(
        'generateTaskRecommendation returned successfully',
        tag: 'SmartLearning',
      );

      final data = result.data;
      AppLogger.d(
        'Response data type: ${data.runtimeType}',
        tag: 'SmartLearning',
      );
      if (data is Map<String, dynamic>) {
        return data;
      }
      return {
        'recommendation': 'Continue with your scheduled tasks.',
        'suggestedTask': null,
        'reason': 'Unable to generate recommendation',
        'priority': 'medium',
      };
    } catch (e, stackTrace) {
      AppLogger.e('ERROR in getRecommendation: $e', tag: 'SmartLearning');
      AppLogger.d('Stack trace: $stackTrace', tag: 'SmartLearning');
      return {
        'recommendation': 'Focus on your pending tasks for today.',
        'suggestedTask': null,
        'reason': 'AI recommendation unavailable',
        'priority': 'medium',
        'error': e.toString(),
      };
    }
  }

  /// Get cached recommendation from plan (faster, no AI call)
  Future<Map<String, dynamic>?> getCachedRecommendation(String planId) async {
    try {
      final doc = await _plansCollection.doc(planId).get();
      if (!doc.exists) return null;

      final data = doc.data() as Map<String, dynamic>?;
      if (data != null && data['lastRecommendation'] != null) {
        return Map<String, dynamic>.from(data['lastRecommendation']);
      }
      return null;
    } catch (e) {
      AppLogger.e(
        'Error getting cached recommendation: $e',
        tag: 'SmartLearning',
      );
      return null;
    }
  }

  // ==================== Smart Caching (Cache-First Pattern) ====================

  /// Cache TTL in hours - regenerate insights after this time
  static const int _insightsCacheTTLHours = 6; // 6 hours
  static const int _recommendationCacheTTLHours = 2; // 2 hours

  /// Get insights with smart caching - uses cache if fresh, otherwise regenerates
  /// Returns cached data immediately if available and fresh, else calls AI
  Future<Map<String, dynamic>> getSmartInsights(
    String userId,
    String planId,
  ) async {
    AppLogger.d(
      'getSmartInsights called - checking cache first',
      tag: 'SmartLearning',
    );

    try {
      // Check for cached insights
      final doc = await _plansCollection.doc(planId).get();
      if (doc.exists) {
        final data = doc.data() as Map<String, dynamic>?;
        final lastInsights = data?['lastInsights'];
        final lastInsightsAt = data?['lastInsightsGeneratedAt'];

        if (lastInsights != null && lastInsightsAt != null) {
          final generatedAt = (lastInsightsAt as Timestamp).toDate();
          final age = DateTime.now().difference(generatedAt);

          // If cache is fresh, return it
          if (age.inHours < _insightsCacheTTLHours) {
            AppLogger.d(
              'Using cached insights (age: ${age.inMinutes} min)',
              tag: 'SmartLearning',
            );
            return Map<String, dynamic>.from(lastInsights);
          }
          AppLogger.d(
            'Cache stale (age: ${age.inHours}h), regenerating...',
            tag: 'SmartLearning',
          );
        }
      }

      // No cache or stale - generate new insights
      return await getAIInsights(userId, planId: planId);
    } catch (e) {
      AppLogger.e('Error in getSmartInsights: $e', tag: 'SmartLearning');
      // Try to return cached even if stale on error
      final cached = await getCachedInsights(planId);
      if (cached != null) {
        AppLogger.d('Returning stale cache due to error', tag: 'SmartLearning');
        return cached;
      }
      return {
        'summary': 'Unable to load insights.',
        'strengths': [],
        'focusAreas': [],
        'tip': 'Check back later!',
        'motivationScore': 5,
      };
    }
  }

  /// Get recommendation with smart caching - uses cache if fresh
  Future<Map<String, dynamic>> getSmartRecommendation(String userId) async {
    AppLogger.d(
      'getSmartRecommendation called - checking cache first',
      tag: 'SmartLearning',
    );

    try {
      // Get active plan to check cache
      final plans = await getUserPlans(userId);
      final activePlans = plans.where((p) => p.status == 'active').toList();

      if (activePlans.isNotEmpty) {
        final activePlan = activePlans.first;
        // Load plan document to get cached recommendation
        final planDoc = await _plansCollection.doc(activePlan.id).get();
        if (planDoc.exists) {
          final data = planDoc.data() as Map<String, dynamic>?;
          final lastRecommendation = data?['lastRecommendation'];
          final lastRecommendationAt = data?['lastRecommendationAt'];

          if (lastRecommendation != null) {
            // Updated logic: Always use cached recommendation if available.
            // Changes are now pushed by backend triggers (onTaskUpdate, etc.)
            AppLogger.d(
              'Using cached recommendation (persisted)',
              tag: 'SmartLearning',
            );
            return Map<String, dynamic>.from(lastRecommendation);
          }
        }
      }

      // No recent cache - generate new recommendation
      AppLogger.d(
        'No cached recommendation found, generating new...',
        tag: 'SmartLearning',
      );
      return await getRecommendation(userId);
    } catch (e) {
      AppLogger.e('Error in getSmartRecommendation: $e', tag: 'SmartLearning');
      return {
        'recommendation': 'Continue with your scheduled tasks.',
        'suggestedTask': null,
        'reason': 'Check back later for personalized suggestions',
        'priority': 'medium',
      };
    }
  }

  /// Force refresh insights (ignores cache)
  Future<Map<String, dynamic>> refreshInsights(
    String userId,
    String planId,
  ) async {
    AppLogger.d('Force refreshing insights', tag: 'SmartLearning');
    return getAIInsights(userId, planId: planId);
  }

  /// Force refresh recommendation (ignores cache)
  Future<Map<String, dynamic>> refreshRecommendation(String userId) async {
    AppLogger.d('Force refreshing recommendation', tag: 'SmartLearning');
    return getRecommendation(userId);
  }

  /// Get study activity history for the heatmap (last 90 days)
  Future<Map<DateTime, int>> getStudyActivityHistory(String userId) async {
    final now = DateTime.now();
    final startDate = now.subtract(
      const Duration(days: 366),
    ); // Support up to 1 year
    final activityMap = <DateTime, int>{};

    try {
      // 1. Fetch completed study tasks
      final tasksQuery = await _tasksCollection
          .where('userId', isEqualTo: userId)
          .where('status', isEqualTo: 'completed')
          .where(
            'completedAt',
            isGreaterThanOrEqualTo: Timestamp.fromDate(startDate),
          )
          .get();

      for (final doc in tasksQuery.docs) {
        final data = doc.data() as Map<String, dynamic>;
        final completedAt = (data['completedAt'] as Timestamp?)?.toDate();
        if (completedAt != null) {
          final dateKey = DateTime(
            completedAt.year,
            completedAt.month,
            completedAt.day,
          );
          activityMap[dateKey] = (activityMap[dateKey] ?? 0) + 1;
        }
      }

      // 2. Fetch completed exam prep sessions
      final examsQuery = await _db
          .collection('exam_prep')
          .doc('sessions')
          .collection('items')
          .where('user_id', isEqualTo: userId)
          .where(
            'status',
            isEqualTo: 'completed',
          ) // Or check if completed_at exists
          .where(
            'last_updated',
            isGreaterThanOrEqualTo: Timestamp.fromDate(startDate),
          )
          .get();

      for (final doc in examsQuery.docs) {
        final data = doc.data();
        final completedAt = (data['last_updated'] as Timestamp?)?.toDate();
        if (completedAt != null) {
          final dateKey = DateTime(
            completedAt.year,
            completedAt.month,
            completedAt.day,
          );
          // Exams count as 2 "points" of activity!
          activityMap[dateKey] = (activityMap[dateKey] ?? 0) + 2;
        }
      }
    } catch (e) {
      AppLogger.e('Error fetching study activity: $e', tag: 'SmartLearning');
    }

    return activityMap;
  }
}
