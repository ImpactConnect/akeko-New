import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/study_plan.dart';
import '../models/study_task.dart';

/// Service for managing Smart Learning Plans
class SmartLearningService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  // Collection references
  CollectionReference get _plansCollection => _db.collection('study_plans');
  CollectionReference get _tasksCollection => _db.collection('study_tasks');

  /// Get the active study plan for a user
  Future<StudyPlan?> getActivePlan(String userId) async {
    final query = await _plansCollection
        .where('userId', isEqualTo: userId)
        .where('status', isEqualTo: 'active')
        .orderBy('createdAt', descending: true)
        .limit(1)
        .get();

    if (query.docs.isEmpty) return null;
    return StudyPlan.fromFirestore(query.docs.first);
  }

  /// Get all plans for a user
  Future<List<StudyPlan>> getUserPlans(String userId) async {
    final query = await _plansCollection
        .where('userId', isEqualTo: userId)
        .orderBy('createdAt', descending: true)
        .get();

    return query.docs.map((doc) => StudyPlan.fromFirestore(doc)).toList();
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
  }) async {
    // Calculate week boundaries
    final now = DateTime.now();
    final weekStart = now.subtract(Duration(days: now.weekday - 1));
    final weekEnd = weekStart.add(const Duration(days: 6));

    // Deactivate any existing active plans
    await _deactivateExistingPlans(userId);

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

    // Generate tasks for this week
    await _generateWeeklyTasks(plan);

    return plan;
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

  /// Generate weekly tasks based on plan settings
  Future<void> _generateWeeklyTasks(StudyPlan plan) async {
    final batch = _db.batch();
    final tasks = <StudyTask>[];

    // Days of the week
    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    
    // Calculate days until exam for intensity adjustment
    final daysUntilExam = plan.daysUntilExam ?? 30;
    final isExamSoon = daysUntilExam <= 14;

    for (int dayIndex = 0; dayIndex < 7; dayIndex++) {
      final dayName = dayNames[dayIndex];
      final hoursAvailable = plan.availableDays[dayName] ?? 0;
      
      if (hoursAvailable == 0) continue; // Rest day

      final taskDate = plan.weekStart.add(Duration(days: dayIndex));
      final minutesAvailable = hoursAvailable * 60;
      
      // Determine subjects for this day
      final subjectsForDay = _getSubjectsForDay(
        dayIndex, 
        plan.subjects, 
        plan.prioritySubjects,
      );

      int taskOrder = 0;
      int remainingMinutes = minutesAvailable;

      for (final subject in subjectsForDay) {
        if (remainingMinutes <= 0) break;

        // Determine task type based on day and exam proximity
        final taskType = _getTaskTypeForDay(dayIndex, isExamSoon, taskOrder);
        final duration = _getTaskDuration(taskType, remainingMinutes);

        final taskRef = _tasksCollection.doc();
        final task = StudyTask(
          id: taskRef.id,
          planId: plan.id,
          userId: plan.userId,
          date: taskDate,
          subject: subject,
          topic: null, // Can be filled based on weakness analysis later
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
  StudyTaskType _getTaskTypeForDay(int dayIndex, bool isExamSoon, int taskOrder) {
    // Saturday is always mock test day
    if (dayIndex == 5) return StudyTaskType.mock;
    
    // Sunday is review day
    if (dayIndex == 6) return StudyTaskType.review;
    
    // If exam is soon, more practice
    if (isExamSoon) {
      return taskOrder == 0 ? StudyTaskType.practice : StudyTaskType.review;
    }
    
    // Normal schedule: alternate between study and practice
    return taskOrder == 0 ? StudyTaskType.study : StudyTaskType.practice;
  }

  /// Get appropriate duration for task type
  int _getTaskDuration(StudyTaskType type, int maxMinutes) {
    switch (type) {
      case StudyTaskType.study:
        return maxMinutes.clamp(20, 45);
      case StudyTaskType.practice:
        return maxMinutes.clamp(20, 30);
      case StudyTaskType.review:
        return maxMinutes.clamp(15, 30);
      case StudyTaskType.mock:
        return maxMinutes.clamp(60, 120);
    }
  }

  /// Get today's tasks for a user
  Future<List<StudyTask>> getTodaysTasks(String userId) async {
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

    return query.docs.map((doc) => StudyTask.fromFirestore(doc)).toList();
  }

  /// Get tasks for a specific date range
  Future<List<StudyTask>> getTasksForDateRange(
    String userId, 
    DateTime start, 
    DateTime end,
  ) async {
    final query = await _tasksCollection
        .where('userId', isEqualTo: userId)
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
        .where('date', isLessThanOrEqualTo: Timestamp.fromDate(end))
        .orderBy('date')
        .orderBy('order')
        .get();

    return query.docs.map((doc) => StudyTask.fromFirestore(doc)).toList();
  }

  /// Mark a task as completed
  Future<void> markTaskComplete({
    required String taskId,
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
  }

  /// Skip a task
  Future<void> skipTask(String taskId) async {
    await _tasksCollection.doc(taskId).update({
      'status': 'skipped',
    });
  }

  /// Get weekly summary statistics
  Future<Map<String, dynamic>> getWeeklySummary(String userId) async {
    final plan = await getActivePlan(userId);
    if (plan == null) {
      return {
        'hasActivePlan': false,
      };
    }

    final tasks = await getTasksForDateRange(userId, plan.weekStart, plan.weekEnd);
    
    final totalTasks = tasks.length;
    final completedTasks = tasks.where((t) => t.status == 'completed').length;
    final skippedTasks = tasks.where((t) => t.status == 'skipped').length;
    final pendingTasks = tasks.where((t) => t.status == 'pending').length;
    
    // Calculate average score from practice/mock tasks
    final scoredTasks = tasks.where((t) => t.score != null && t.totalQuestions != null);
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
      subjectStats.putIfAbsent(task.subject, () => {'completed': 0, 'total': 0});
      subjectStats[task.subject]!['total'] = (subjectStats[task.subject]!['total'] ?? 0) + 1;
      if (task.status == 'completed') {
        subjectStats[task.subject]!['completed'] = (subjectStats[task.subject]!['completed'] ?? 0) + 1;
      }
    }

    return {
      'hasActivePlan': true,
      'planId': plan.id,
      'examType': plan.examType,
      'daysUntilExam': plan.daysUntilExam,
      'totalTasks': totalTasks,
      'completedTasks': completedTasks,
      'skippedTasks': skippedTasks,
      'pendingTasks': pendingTasks,
      'completionRate': totalTasks > 0 ? (completedTasks / totalTasks * 100) : 0,
      'averageScore': averageScore,
      'totalStudyMinutes': totalMinutes,
      'subjectStats': subjectStats,
    };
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
    final completedToday = todaysTasks.where((t) => t.status == 'completed').length;
    final totalToday = todaysTasks.length;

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
      message = 'Next up: ${pendingTask.taskTypeDisplay} - ${pendingTask.subject}';
    }

    return {
      'hasActivePlan': true,
      'message': message,
      'completedToday': completedToday,
      'totalToday': totalToday,
      'nextTaskSubject': nextTaskSubject,
      'nextTaskType': nextTaskType?.name,
      'daysUntilExam': plan.daysUntilExam,
      'examType': plan.examType,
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

    final tasks = await getTasksForDateRange(userId, plan.weekStart, plan.weekEnd);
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
      
      final dayTasks = tasks.where((t) => 
        t.date.year == dayDate.year &&
        t.date.month == dayDate.month &&
        t.date.day == dayDate.day
      ).toList();
      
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
      subjectPerformance.putIfAbsent(task.subject, () => {
        'totalScore': 0,
        'totalQuestions': 0,
        'sessions': 0,
      });
      subjectPerformance[task.subject]!['totalScore'] += task.score!;
      subjectPerformance[task.subject]!['totalQuestions'] += task.totalQuestions!;
      subjectPerformance[task.subject]!['sessions']++;
    }

    // Calculate average per subject
    final subjectAverages = <String, double>{};
    for (final entry in subjectPerformance.entries) {
      final totalQ = entry.value['totalQuestions'] as int;
      if (totalQ > 0) {
        subjectAverages[entry.key] = (entry.value['totalScore'] as int) / totalQ * 100;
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
  Future<List<Map<String, String>>> getStudyRecommendations(String userId) async {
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
        'description': 'You missed $daysMissed day${daysMissed > 1 ? 's' : ''}. Consider extra study this weekend.',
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
        'description': 'Every expert was once a beginner. Let\'s build a new streak!',
      });
    }

    // Weakness-based recommendations
    if (weakestSubjects.isNotEmpty) {
      recommendations.add({
        'icon': '🎯',
        'title': 'Focus Area',
        'description': 'Extra practice recommended: ${weakestSubjects.take(2).join(", ")}',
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
}
