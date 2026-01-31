import 'package:cloud_firestore/cloud_firestore.dart';

class Milestone {
  final String id;
  final String goalId;
  final String mentorshipId;
  
  final String title;
  final String? description;
  final DateTime? dueDate;
  final bool isCompleted;
  
  // Evidence and notes
  final String? completionNotes;
  final List<String> attachments;
  
  // Metadata
  final DateTime createdAt;
  final DateTime? completedAt;
  final DateTime updatedAt;

  Milestone({
    required this.id,
    required this.goalId,
    required this.mentorshipId,
    required this.title,
    this.description,
    this.dueDate,
    this.isCompleted = false,
    this.completionNotes,
    this.attachments = const [],
    required this.createdAt,
    this.completedAt,
    required this.updatedAt,
  });

  // Firestore serialization
  Map<String, dynamic> toFirestore() {
    return {
      'goalId': goalId,
      'mentorshipId': mentorshipId,
      'title': title,
      'description': description,
      'dueDate': dueDate != null ? Timestamp.fromDate(dueDate!) : null,
      'isCompleted': isCompleted,
      'completionNotes': completionNotes,
      'attachments': attachments,
      'createdAt': Timestamp.fromDate(createdAt),
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory Milestone.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return Milestone(
      id: doc.id,
      goalId: data['goalId'] ?? '',
      mentorshipId: data['mentorshipId'] ?? '',
      title: data['title'] ?? '',
      description: data['description'],
      dueDate: data['dueDate'] != null ? (data['dueDate'] as Timestamp).toDate() : null,
      isCompleted: data['isCompleted'] ?? false,
      completionNotes: data['completionNotes'],
      attachments: List<String>.from(data['attachments'] ?? []),
      createdAt: (data['createdAt'] as Timestamp).toDate(),
      completedAt: data['completedAt'] != null ? (data['completedAt'] as Timestamp).toDate() : null,
      updatedAt: (data['updatedAt'] as Timestamp).toDate(),
    );
  }

  // Helper method for completion
  Milestone copyWith({
    String? title,
    String? description,
    DateTime? dueDate,
    bool? isCompleted,
    String? completionNotes,
    List<String>? attachments,
    DateTime? completedAt,
  }) {
    return Milestone(
      id: id,
      goalId: goalId,
      mentorshipId: mentorshipId,
      title: title ?? this.title,
      description: description ?? this.description,
      dueDate: dueDate ?? this.dueDate,
      isCompleted: isCompleted ?? this.isCompleted,
      completionNotes: completionNotes ?? this.completionNotes,
      attachments: attachments ?? this.attachments,
      createdAt: createdAt,
      completedAt: completedAt ?? this.completedAt,
      updatedAt: DateTime.now(),
    );
  }

  // Check if overdue
  bool get isOverdue {
    if (dueDate == null || isCompleted) return false;
    return DateTime.now().isAfter(dueDate!);
  }

  // Days until due
  int? get daysUntilDue {
    if (dueDate == null) return null;
    return dueDate!.difference(DateTime.now()).inDays;
  }
}
