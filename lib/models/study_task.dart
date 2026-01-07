import 'package:cloud_firestore/cloud_firestore.dart';

/// Task types for study activities
enum StudyTaskType {
  study,    // Learn new content with AI Tutor
  practice, // Practice questions with Exam Prep
  review,   // Review past mistakes
  mock,     // Full mock test
}

/// Represents a single study task within a plan
class StudyTask {
  final String id;
  final String planId;
  final String userId;
  final DateTime date;
  final String subject;
  final String? topic;
  final StudyTaskType taskType;
  final int durationMinutes;
  final String status; // pending, completed, skipped
  final DateTime? completedAt;
  final int? score; // Score if task was a practice/mock
  final int? totalQuestions;
  final String? sessionId; // Link to exam prep session if applicable
  final int order; // Order of task for the day

  StudyTask({
    required this.id,
    required this.planId,
    required this.userId,
    required this.date,
    required this.subject,
    this.topic,
    required this.taskType,
    this.durationMinutes = 30,
    this.status = 'pending',
    this.completedAt,
    this.score,
    this.totalQuestions,
    this.sessionId,
    this.order = 0,
  });

  factory StudyTask.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return StudyTask(
      id: doc.id,
      planId: data['planId'] ?? '',
      userId: data['userId'] ?? '',
      date: (data['date'] as Timestamp).toDate(),
      subject: data['subject'] ?? '',
      topic: data['topic'],
      taskType: StudyTaskType.values.firstWhere(
        (e) => e.name == data['taskType'],
        orElse: () => StudyTaskType.study,
      ),
      durationMinutes: data['durationMinutes'] ?? 30,
      status: data['status'] ?? 'pending',
      completedAt: data['completedAt'] != null
          ? (data['completedAt'] as Timestamp).toDate()
          : null,
      score: data['score'],
      totalQuestions: data['totalQuestions'],
      sessionId: data['sessionId'],
      order: data['order'] ?? 0,
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'planId': planId,
      'userId': userId,
      'date': Timestamp.fromDate(date),
      'subject': subject,
      'topic': topic,
      'taskType': taskType.name,
      'durationMinutes': durationMinutes,
      'status': status,
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
      'score': score,
      'totalQuestions': totalQuestions,
      'sessionId': sessionId,
      'order': order,
    };
  }

  StudyTask copyWith({
    String? id,
    String? planId,
    String? userId,
    DateTime? date,
    String? subject,
    String? topic,
    StudyTaskType? taskType,
    int? durationMinutes,
    String? status,
    DateTime? completedAt,
    int? score,
    int? totalQuestions,
    String? sessionId,
    int? order,
  }) {
    return StudyTask(
      id: id ?? this.id,
      planId: planId ?? this.planId,
      userId: userId ?? this.userId,
      date: date ?? this.date,
      subject: subject ?? this.subject,
      topic: topic ?? this.topic,
      taskType: taskType ?? this.taskType,
      durationMinutes: durationMinutes ?? this.durationMinutes,
      status: status ?? this.status,
      completedAt: completedAt ?? this.completedAt,
      score: score ?? this.score,
      totalQuestions: totalQuestions ?? this.totalQuestions,
      sessionId: sessionId ?? this.sessionId,
      order: order ?? this.order,
    );
  }

  /// Get display name for task type
  String get taskTypeDisplay {
    switch (taskType) {
      case StudyTaskType.study:
        return 'Study';
      case StudyTaskType.practice:
        return 'Practice';
      case StudyTaskType.review:
        return 'Review';
      case StudyTaskType.mock:
        return 'Mock Test';
    }
  }

  /// Get icon name for task type
  String get taskTypeIcon {
    switch (taskType) {
      case StudyTaskType.study:
        return 'school';
      case StudyTaskType.practice:
        return 'quiz';
      case StudyTaskType.review:
        return 'history';
      case StudyTaskType.mock:
        return 'assignment';
    }
  }

  /// Check if task is completed
  bool get isCompleted => status == 'completed';
  
  /// Check if task is for today
  bool get isToday {
    final now = DateTime.now();
    return date.year == now.year && 
           date.month == now.month && 
           date.day == now.day;
  }

  /// Get score percentage if available
  double? get scorePercentage {
    if (score == null || totalQuestions == null || totalQuestions == 0) {
      return null;
    }
    return (score! / totalQuestions!) * 100;
  }
}
