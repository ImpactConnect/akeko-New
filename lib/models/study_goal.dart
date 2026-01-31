import 'package:cloud_firestore/cloud_firestore.dart';

/// Represents a study goal with objectives and deadline
class StudyGoal {
  final String id;
  final String userId;
  final String title;
  final List<String> objectives;
  final String examType; // "WAEC", "JAMB", "NECO", "custom"
  final String? customExamName;
  final DateTime deadline;
  final String status; // "active", "completed", "paused"
  final DateTime createdAt;
  final DateTime? updatedAt;
  
  // Progress tracking
  final int completedTasksCount;
  final int totalTasksCount;
  
  // Streak tracking
  final int currentStreak;
  final int longestStreak;
  final DateTime? lastStudyDate;
  
  // AI insights
  final List<String> aiInsights;

  StudyGoal({
    required this.id,
    required this.userId,
    required this.title,
    required this.objectives,
    required this.examType,
    this.customExamName,
    required this.deadline,
    this.status = 'active',
    required this.createdAt,
    this.updatedAt,
    this.completedTasksCount = 0,
    this.totalTasksCount = 0,
    this.currentStreak = 0,
    this.longestStreak = 0,
    this.lastStudyDate,
    this.aiInsights = const [],
  });

  factory StudyGoal.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return StudyGoal(
      id: doc.id,
      userId: data['userId'] ?? '',
      title: data['title'] ?? '',
      objectives: data['objectives'] is List
          ? List<String>.from(data['objectives'])
          : [],
      examType: data['examType'] ?? 'custom',
      customExamName: data['customExamName'],
      deadline: (data['deadline'] as Timestamp).toDate(),
      status: data['status'] ?? 'active',
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: data['updatedAt'] != null
          ? (data['updatedAt'] as Timestamp).toDate()
          : null,
      completedTasksCount: data['completedTasksCount'] ?? 0,
      totalTasksCount: data['totalTasksCount'] ?? 0,
      currentStreak: data['currentStreak'] ?? 0,
      longestStreak: data['longestStreak'] ?? 0,
      lastStudyDate: data['lastStudyDate'] != null
          ? (data['lastStudyDate'] as Timestamp).toDate()
          : null,
      aiInsights: data['aiInsights'] is List
          ? List<String>.from(data['aiInsights'])
          : [],
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'userId': userId,
      'title': title,
      'objectives': objectives,
      'examType': examType,
      'customExamName': customExamName,
      'deadline': Timestamp.fromDate(deadline),
      'status': status,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': updatedAt != null ? Timestamp.fromDate(updatedAt!) : null,
      'completedTasksCount': completedTasksCount,
      'totalTasksCount': totalTasksCount,
      'currentStreak': currentStreak,
      'longestStreak': longestStreak,
      'lastStudyDate': lastStudyDate != null
          ? Timestamp.fromDate(lastStudyDate!)
          : null,
      'aiInsights': aiInsights,
    };
  }

  StudyGoal copyWith({
    String? id,
    String? userId,
    String? title,
    List<String>? objectives,
    String? examType,
    String? customExamName,
    DateTime? deadline,
    String? status,
    DateTime? createdAt,
    DateTime? updatedAt,
    int? completedTasksCount,
    int? totalTasksCount,
    int? currentStreak,
    int? longestStreak,
    DateTime? lastStudyDate,
    List<String>? aiInsights,
  }) {
    return StudyGoal(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      title: title ?? this.title,
      objectives: objectives ?? this.objectives,
      examType: examType ?? this.examType,
      customExamName: customExamName ?? this.customExamName,
      deadline: deadline ?? this.deadline,
      status: status ?? this.status,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      completedTasksCount: completedTasksCount ?? this.completedTasksCount,
      totalTasksCount: totalTasksCount ?? this.totalTasksCount,
      currentStreak: currentStreak ?? this.currentStreak,
      longestStreak: longestStreak ?? this.longestStreak,
      lastStudyDate: lastStudyDate ?? this.lastStudyDate,
      aiInsights: aiInsights ?? this.aiInsights,
    );
  }

  /// Calculate progress percentage
  double get progressPercentage {
    if (totalTasksCount == 0) return 0;
    return (completedTasksCount / totalTasksCount) * 100;
  }

  /// Days remaining until deadline
  int get daysRemaining {
    return deadline.difference(DateTime.now()).inDays;
  }

  /// Check if goal is overdue
  bool get isOverdue => DateTime.now().isAfter(deadline);

  /// Get display name for exam type
  String get examDisplayName {
    if (examType == 'custom' && customExamName != null) {
      return customExamName!;
    }
    return examType;
  }
}
