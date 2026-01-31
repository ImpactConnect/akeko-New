import 'package:cloud_firestore/cloud_firestore.dart';

/// Represents a weekly study plan for a student
class StudyPlan {
  final String id;
  final String userId;
  final DateTime weekStart;
  final DateTime weekEnd;
  final String examType; // JAMB, WAEC, NECO, etc.
  final DateTime? examDate;
  final List<String> subjects;
  final List<String> prioritySubjects;
  final Map<String, int> availableDays; // day -> hours (e.g., 'Monday' -> 2)
  final String preferredTime; // morning, afternoon, evening
  final String status; // draft, active, completed
  final DateTime createdAt;
  final DateTime? updatedAt;

  StudyPlan({
    required this.id,
    required this.userId,
    required this.weekStart,
    required this.weekEnd,
    required this.examType,
    this.examDate,
    required this.subjects,
    this.prioritySubjects = const [],
    required this.availableDays,
    this.preferredTime = 'afternoon',
    this.status = 'active',
    required this.createdAt,
    this.updatedAt,
  });

  factory StudyPlan.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return StudyPlan(
      id: doc.id,
      userId: data['userId'] ?? '',
      weekStart: (data['weekStart'] as Timestamp).toDate(),
      weekEnd: (data['weekEnd'] as Timestamp).toDate(),
      examType: data['examType'] ?? '',
      examDate: data['examDate'] != null 
          ? (data['examDate'] as Timestamp).toDate() 
          : null,
      subjects: List<String>.from(data['subjects'] ?? []),
      prioritySubjects: List<String>.from(data['prioritySubjects'] ?? []),
      availableDays: Map<String, int>.from(data['availableDays'] ?? {}),
      preferredTime: data['preferredTime'] ?? 'afternoon',
      status: data['status'] ?? 'active',
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: data['updatedAt'] != null 
          ? (data['updatedAt'] as Timestamp).toDate() 
          : null,
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'userId': userId,
      'weekStart': Timestamp.fromDate(weekStart),
      'weekEnd': Timestamp.fromDate(weekEnd),
      'examType': examType,
      'examDate': examDate != null ? Timestamp.fromDate(examDate!) : null,
      'subjects': subjects,
      'prioritySubjects': prioritySubjects,
      'availableDays': availableDays,
      'preferredTime': preferredTime,
      'status': status,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': updatedAt != null ? Timestamp.fromDate(updatedAt!) : null,
    };
  }

  StudyPlan copyWith({
    String? id,
    String? userId,
    DateTime? weekStart,
    DateTime? weekEnd,
    String? examType,
    DateTime? examDate,
    List<String>? subjects,
    List<String>? prioritySubjects,
    Map<String, int>? availableDays,
    String? preferredTime,
    String? status,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) {
    return StudyPlan(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      weekStart: weekStart ?? this.weekStart,
      weekEnd: weekEnd ?? this.weekEnd,
      examType: examType ?? this.examType,
      examDate: examDate ?? this.examDate,
      subjects: subjects ?? this.subjects,
      prioritySubjects: prioritySubjects ?? this.prioritySubjects,
      availableDays: availableDays ?? this.availableDays,
      preferredTime: preferredTime ?? this.preferredTime,
      status: status ?? this.status,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  /// Calculate days until exam
  int? get daysUntilExam {
    if (examDate == null) return null;
    return examDate!.difference(DateTime.now()).inDays;
  }

  /// Check if plan is for current week
  bool get isCurrentWeek {
    final now = DateTime.now();
    return now.isAfter(weekStart) && now.isBefore(weekEnd);
  }
}
