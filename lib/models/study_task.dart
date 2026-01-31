import 'package:cloud_firestore/cloud_firestore.dart';

/// Task types for study activities
enum StudyTaskType {
  topicStudy,      // Study a topic with AI Tutor
  pastQuestions,   // Practice past questions (Exam Prep)
  revision,        // Review/revise a subject
  weaknessFocus,   // Focus on weak areas from assessments
  mockExam,        // Full mock test
  notePractice,    // Practice from uploaded notes
}

/// Extension to provide metadata for each task type
extension StudyTaskTypeExtension on StudyTaskType {
  String get displayName {
    switch (this) {
      case StudyTaskType.topicStudy:
        return 'Topic Study';
      case StudyTaskType.pastQuestions:
        return 'Past Questions';
      case StudyTaskType.revision:
        return 'Revision';
      case StudyTaskType.weaknessFocus:
        return 'Weakness Focus';
      case StudyTaskType.mockExam:
        return 'Mock Exam';
      case StudyTaskType.notePractice:
        return 'Note Practice';
    }
  }

  String get description {
    switch (this) {
      case StudyTaskType.topicStudy:
        return 'Learn a topic with AI Tutor';
      case StudyTaskType.pastQuestions:
        return 'Solve past exam questions';
      case StudyTaskType.revision:
        return 'Review and revise content';
      case StudyTaskType.weaknessFocus:
        return 'Focus on weak areas';
      case StudyTaskType.mockExam:
        return 'Take a full mock test';
      case StudyTaskType.notePractice:
        return 'Practice from your notes';
    }
  }

  String get iconName {
    switch (this) {
      case StudyTaskType.topicStudy:
        return 'school';
      case StudyTaskType.pastQuestions:
        return 'history_edu';
      case StudyTaskType.revision:
        return 'replay';
      case StudyTaskType.weaknessFocus:
        return 'track_changes';
      case StudyTaskType.mockExam:
        return 'assignment';
      case StudyTaskType.notePractice:
        return 'note_alt';
    }
  }

  /// Route to navigate for this task type
  String get route {
    switch (this) {
      case StudyTaskType.topicStudy:
        return '/tutor/home';
      case StudyTaskType.pastQuestions:
        return '/exam_prep/intro';
      case StudyTaskType.revision:
        return '/tutor/home';
      case StudyTaskType.weaknessFocus:
        return '/exam_prep/focus_practice';
      case StudyTaskType.mockExam:
        return '/exam_prep/intro';
      case StudyTaskType.notePractice:
        return '/exam_prep/upload_notes';
    }
  }

  /// Duration in minutes (default)
  int get defaultDuration {
    switch (this) {
      case StudyTaskType.topicStudy:
        return 45;
      case StudyTaskType.pastQuestions:
        return 30;
      case StudyTaskType.revision:
        return 30;
      case StudyTaskType.weaknessFocus:
        return 30;
      case StudyTaskType.mockExam:
        return 90;
      case StudyTaskType.notePractice:
        return 30;
    }
  }
}

/// Represents a single study task within a plan
class StudyTask {
  final String id;
  final String planId;
  final String userId;
  final DateTime date;
  final String? scheduledTime; // Time in HH:mm format (e.g., '14:30')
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
  final Map<String, dynamic>? metadata;

  StudyTask({
    required this.id,
    required this.planId,
    required this.userId,
    required this.date,
    this.scheduledTime,
    required this.subject,
    this.topic,
    required this.taskType,
    required this.durationMinutes,
    required this.status,
    this.completedAt,
    this.score,
    this.totalQuestions,
    this.sessionId,
    required this.order,
    this.metadata,
  });

  factory StudyTask.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return StudyTask(
      id: doc.id,
      planId: data['planId'] ?? '',
      userId: data['userId'] ?? '',
      date: (data['date'] as Timestamp).toDate(),
      scheduledTime: data['scheduledTime'],
      subject: data['subject'] ?? '',
      topic: data['topic'],
      taskType: StudyTaskType.values.firstWhere(
        (e) => e.name == data['taskType'],
        orElse: () => StudyTaskType.topicStudy,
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
      metadata: data['metadata'],
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'planId': planId,
      'userId': userId,
      'date': Timestamp.fromDate(date),
      'scheduledTime': scheduledTime,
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
    String? scheduledTime,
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
      scheduledTime: scheduledTime ?? this.scheduledTime,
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
  String get taskTypeDisplay => taskType.displayName;

  /// Get icon name for task type
  String get taskTypeIcon => taskType.iconName;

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
