import 'package:cloud_firestore/cloud_firestore.dart';

class MonthlyReview {
  final String id;
  final String mentorshipId;
  final String studentId;
  final String mentorId;
  
  final DateTime reviewDate;
  final String month; // 'January 2025'
  
  // Review content
  final String studentReflection;
  final String mentorFeedback;
  final List<String> achievements;
  final List<String> challenges;
  final List<String> nextMonthFocus;
  
  // Ratings (1-5)
  final int? progressRating;
  final int? engagementRating;
  
  final DateTime createdAt;
  final DateTime updatedAt;

  MonthlyReview({
    required this.id,
    required this.mentorshipId,
    required this.studentId,
    required this.mentorId,
    required this.reviewDate,
    required this.month,
    required this.studentReflection,
    required this.mentorFeedback,
    this.achievements = const [],
    this.challenges = const [],
    this.nextMonthFocus = const [],
    this.progressRating,
    this.engagementRating,
    required this.createdAt,
    required this.updatedAt,
  });

  // Firestore serialization
  Map<String, dynamic> toFirestore() {
    return {
      'mentorshipId': mentorshipId,
      'studentId': studentId,
      'mentorId': mentorId,
      'reviewDate': Timestamp.fromDate(reviewDate),
      'month': month,
      'studentReflection': studentReflection,
      'mentorFeedback': mentorFeedback,
      'achievements': achievements,
      'challenges': challenges,
      'nextMonthFocus': nextMonthFocus,
      'progressRating': progressRating,
      'engagementRating': engagementRating,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory MonthlyReview.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return MonthlyReview(
      id: doc.id,
      mentorshipId: data['mentorshipId'] ?? '',
      studentId: data['studentId'] ?? '',
      mentorId: data['mentorId'] ?? '',
      reviewDate: (data['reviewDate'] as Timestamp).toDate(),
      month: data['month'] ?? '',
      studentReflection: data['studentReflection'] ?? '',
      mentorFeedback: data['mentorFeedback'] ?? '',
      achievements: List<String>.from(data['achievements'] ?? []),
      challenges: List<String>.from(data['challenges'] ?? []),
      nextMonthFocus: List<String>.from(data['nextMonthFocus'] ?? []),
      progressRating: data['progressRating'],
      engagementRating: data['engagementRating'],
      createdAt: (data['createdAt'] as Timestamp).toDate(),
      updatedAt: (data['updatedAt'] as Timestamp).toDate(),
    );
  }

  // Helper method
  MonthlyReview copyWith({
    String? studentReflection,
    String? mentorFeedback,
    List<String>? achievements,
    List<String>? challenges,
    List<String>? nextMonthFocus,
    int? progressRating,
    int? engagementRating,
  }) {
    return MonthlyReview(
      id: id,
      mentorshipId: mentorshipId,
      studentId: studentId,
      mentorId: mentorId,
      reviewDate: reviewDate,
      month: month,
      studentReflection: studentReflection ?? this.studentReflection,
      mentorFeedback: mentorFeedback ?? this.mentorFeedback,
      achievements: achievements ?? this.achievements,
      challenges: challenges ?? this.challenges,
      nextMonthFocus: nextMonthFocus ?? this.nextMonthFocus,
      progressRating: progressRating ?? this.progressRating,
      engagementRating: engagementRating ?? this.engagementRating,
      createdAt: createdAt,
      updatedAt: DateTime.now(),
    );
  }

  // Format month string (static helper)
  static String formatMonth(DateTime date) {
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return '${months[date.month - 1]} ${date.year}';
  }
}
