import 'package:cloud_firestore/cloud_firestore.dart';

class MentorshipGoal {
  final String id;
  final String mentorshipId;
  final String studentId;
  final String mentorId;
  
  final String title;
  final String description;
  final String category; // 'career', 'academic', 'skill', 'personal'
  final String status; // 'active', 'completed', 'archived'
  
  final DateTime targetDate;
  final int totalMilestones;
  final int completedMilestones;
  final double progressPercentage;
  
  final String createdBy; // 'mentor' or 'student'
  final DateTime createdAt;
  final DateTime? completedAt;
  final DateTime updatedAt;

  MentorshipGoal({
    required this.id,
    required this.mentorshipId,
    required this.studentId,
    required this.mentorId,
    required this.title,
    required this.description,
    required this.category,
    required this.status,
    required this.targetDate,
    this.totalMilestones = 0,
    this.completedMilestones = 0,
    this.progressPercentage = 0.0,
    required this.createdBy,
    required this.createdAt,
    this.completedAt,
    required this.updatedAt,
  });

  // Firestore serialization
  Map<String, dynamic> toFirestore() {
    return {
      'mentorshipId': mentorshipId,
      'studentId': studentId,
      'mentorId': mentorId,
      'title': title,
      'description': description,
      'category': category,
      'status': status,
      'targetDate': Timestamp.fromDate(targetDate),
      'totalMilestones': totalMilestones,
      'completedMilestones': completedMilestones,
      'progressPercentage': progressPercentage,
      'createdBy': createdBy,
      'createdAt': Timestamp.fromDate(createdAt),
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory MentorshipGoal.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return MentorshipGoal(
      id: doc.id,
      mentorshipId: data['mentorshipId'] ?? '',
      studentId: data['studentId'] ?? '',
      mentorId: data['mentorId'] ?? '',
      title: data['title'] ?? '',
      description: data['description'] ?? '',
      category: data['category'] ?? 'personal',
      status: data['status'] ?? 'active',
      targetDate: (data['targetDate'] as Timestamp).toDate(),
      totalMilestones: data['totalMilestones'] ?? 0,
      completedMilestones: data['completedMilestones'] ?? 0,
      progressPercentage: (data['progressPercentage'] ?? 0.0).toDouble(),
      createdBy: data['createdBy'] ?? 'student',
      createdAt: (data['createdAt'] as Timestamp).toDate(),
      completedAt: data['completedAt'] != null ? (data['completedAt'] as Timestamp).toDate() : null,
      updatedAt: (data['updatedAt'] as Timestamp).toDate(),
    );
  }

  // Helper method to update progress
  MentorshipGoal copyWith({
    String? title,
    String? description,
    String? category,
    String? status,
    DateTime? targetDate,
    int? totalMilestones,
    int? completedMilestones,
    double? progressPercentage,
    DateTime? completedAt,
  }) {
    return MentorshipGoal(
      id: id,
      mentorshipId: mentorshipId,
      studentId: studentId,
      mentorId: mentorId,
      title: title ?? this.title,
      description: description ?? this.description,
      category: category ?? this.category,
      status: status ?? this.status,
      targetDate: targetDate ?? this.targetDate,
      totalMilestones: totalMilestones ?? this.totalMilestones,
      completedMilestones: completedMilestones ?? this.completedMilestones,
      progressPercentage: progressPercentage ?? this.progressPercentage,
      createdBy: createdBy,
      createdAt: createdAt,
      completedAt: completedAt ?? this.completedAt,
      updatedAt: DateTime.now(),
    );
  }
}
