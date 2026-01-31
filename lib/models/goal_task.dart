import 'package:cloud_firestore/cloud_firestore.dart';

/// Activity types for study tasks
enum GoalActivityType {
  topicStudy,      // Study a topic with AI Tutor
  pastQuestions,   // Practice past questions
  weaknessFocus,   // Focus on weak areas
  notePractice,    // Practice from uploaded notes
}

extension GoalActivityTypeExtension on GoalActivityType {
  String get displayName {
    switch (this) {
      case GoalActivityType.topicStudy:
        return 'Topic Study';
      case GoalActivityType.pastQuestions:
        return 'Past Questions';
      case GoalActivityType.weaknessFocus:
        return 'Weakness Focus';
      case GoalActivityType.notePractice:
        return 'Note Practice';
    }
  }

  String get description {
    switch (this) {
      case GoalActivityType.topicStudy:
        return 'Study a topic with AI Tutor';
      case GoalActivityType.pastQuestions:
        return 'Practice past exam questions';
      case GoalActivityType.weaknessFocus:
        return 'Focus on identified weak areas';
      case GoalActivityType.notePractice:
        return 'Practice questions from your notes';
    }
  }

  String get iconName {
    switch (this) {
      case GoalActivityType.topicStudy:
        return 'school';
      case GoalActivityType.pastQuestions:
        return 'history_edu';
      case GoalActivityType.weaknessFocus:
        return 'track_changes';
      case GoalActivityType.notePractice:
        return 'note_alt';
    }
  }
}

/// Represents a single task within a study goal
class GoalTask {
  final String id;
  final String goalId;
  final String userId;
  final DateTime date;
  final String scheduledTime; // "09:00" format
  final GoalActivityType activityType;
  final String subject;
  final List<String> topics;
  final List<String>? weaknessAreas; // For weakness focus
  final String? year; // For past questions (exam year)
  final String status; // "pending", "completed", "missed", "skipped"
  final DateTime? completedAt;
  final String? sessionId; // Reference to created session
  final int durationMinutes;
  final Map<String, dynamic>? metadata;

  GoalTask({
    required this.id,
    required this.goalId,
    required this.userId,
    required this.date,
    required this.scheduledTime,
    required this.activityType,
    required this.subject,
    this.topics = const [],
    this.weaknessAreas,
    this.year,
    this.status = 'pending',
    this.completedAt,
    this.sessionId,
    this.durationMinutes = 30,
    this.metadata,
  });

  factory GoalTask.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return GoalTask(
      id: doc.id,
      goalId: data['goalId'] ?? '',
      userId: data['userId'] ?? '',
      date: (data['date'] as Timestamp).toDate(),
      scheduledTime: data['scheduledTime'] ?? '09:00',
      activityType: GoalActivityType.values.firstWhere(
        (e) => e.name == data['activityType'],
        orElse: () => GoalActivityType.topicStudy,
      ),
      subject: data['subject'] ?? '',
      topics: List<String>.from(data['topics'] ?? []),
      weaknessAreas: data['weaknessAreas'] != null
          ? List<String>.from(data['weaknessAreas'])
          : null,
      year: data['year'],
      status: data['status'] ?? 'pending',
      completedAt: data['completedAt'] != null
          ? (data['completedAt'] as Timestamp).toDate()
          : null,
      sessionId: data['sessionId'],
      durationMinutes: data['durationMinutes'] ?? 30,
      metadata: data['metadata'],
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'goalId': goalId,
      'userId': userId,
      'date': Timestamp.fromDate(date),
      'scheduledTime': scheduledTime,
      'activityType': activityType.name,
      'subject': subject,
      'topics': topics,
      'weaknessAreas': weaknessAreas,
      'year': year,
      'status': status,
      'completedAt': completedAt != null
          ? Timestamp.fromDate(completedAt!)
          : null,
      'sessionId': sessionId,
      'durationMinutes': durationMinutes,
      'metadata': metadata,
    };
  }

  GoalTask copyWith({
    String? id,
    String? goalId,
    String? userId,
    DateTime? date,
    String? scheduledTime,
    GoalActivityType? activityType,
    String? subject,
    List<String>? topics,
    List<String>? weaknessAreas,
    String? year,
    String? status,
    DateTime? completedAt,
    String? sessionId,
    int? durationMinutes,
    Map<String, dynamic>? metadata,
  }) {
    return GoalTask(
      id: id ?? this.id,
      goalId: goalId ?? this.goalId,
      userId: userId ?? this.userId,
      date: date ?? this.date,
      scheduledTime: scheduledTime ?? this.scheduledTime,
      activityType: activityType ?? this.activityType,
      subject: subject ?? this.subject,
      topics: topics ?? this.topics,
      weaknessAreas: weaknessAreas ?? this.weaknessAreas,
      year: year ?? this.year,
      status: status ?? this.status,
      completedAt: completedAt ?? this.completedAt,
      sessionId: sessionId ?? this.sessionId,
      durationMinutes: durationMinutes ?? this.durationMinutes,
      metadata: metadata ?? this.metadata,
    );
  }

  /// Check if task is for today
  bool get isToday {
    final now = DateTime.now();
    return date.year == now.year &&
        date.month == now.month &&
        date.day == now.day;
  }

  /// Check if task is overdue
  bool get isOverdue {
    if (status != 'pending') return false;
    final now = DateTime.now();
    final taskDateTime = DateTime(
      date.year, date.month, date.day,
      int.parse(scheduledTime.split(':')[0]),
      int.parse(scheduledTime.split(':')[1]),
    );
    return now.isAfter(taskDateTime);
  }

  /// Get formatted display time
  String get displayTime {
    final parts = scheduledTime.split(':');
    final hour = int.parse(parts[0]);
    final minute = parts[1];
    final period = hour >= 12 ? 'PM' : 'AM';
    final displayHour = hour > 12 ? hour - 12 : (hour == 0 ? 12 : hour);
    return '$displayHour:$minute $period';
  }
}
