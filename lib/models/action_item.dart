import 'package:cloud_firestore/cloud_firestore.dart';

class ActionItem {
  final String id;
  final String sessionId;
  final String title;
  final String description;
  final DateTime? dueDate;
  final bool isCompleted;
  final String assignedTo; // 'student' or 'mentor'
  final String createdBy; // userId
  final DateTime createdAt;
  final DateTime? completedAt;

  ActionItem({
    required this.id,
    required this.sessionId,
    required this.title,
    this.description = '',
    this.dueDate,
    this.isCompleted = false,
    required this.assignedTo,
    required this.createdBy,
    DateTime? createdAt,
    this.completedAt,
  }) : createdAt = createdAt ?? DateTime.now();

  // From Firestore
  factory ActionItem.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return ActionItem(
      id: doc.id,
      sessionId: data['sessionId'] ?? '',
      title: data['title'] ?? '',
      description: data['description'] ?? '',
      dueDate: data['dueDate'] != null 
          ? (data['dueDate'] as Timestamp).toDate() 
          : null,
      isCompleted: data['isCompleted'] ?? false,
      assignedTo: data['assignedTo'] ?? 'student',
      createdBy: data['createdBy'] ?? '',
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      completedAt: data['completedAt'] != null 
          ? (data['completedAt'] as Timestamp).toDate() 
          : null,
    );
  }

  // To Firestore
  Map<String, dynamic> toFirestore() {
    return {
      'sessionId': sessionId,
      'title': title,
      'description': description,
      'dueDate': dueDate != null ? Timestamp.fromDate(dueDate!) : null,
      'isCompleted': isCompleted,
      'assignedTo': assignedTo,
      'createdBy': createdBy,
      'createdAt': Timestamp.fromDate(createdAt),
      'completedAt': completedAt != null ? Timestamp.fromDate(completedAt!) : null,
    };
  }

  // Copy with
  ActionItem copyWith({
    String? id,
    String? sessionId,
    String? title,
    String? description,
    DateTime? dueDate,
    bool? isCompleted,
    String? assignedTo,
    String? createdBy,
    DateTime? completedAt,
  }) {
    return ActionItem(
      id: id ?? this.id,
      sessionId: sessionId ?? this.sessionId,
      title: title ?? this.title,
      description: description ?? this.description,
      dueDate: dueDate ?? this.dueDate,
      isCompleted: isCompleted ?? this.isCompleted,
      assignedTo: assignedTo ?? this.assignedTo,
      createdBy: createdBy ?? this.createdBy,
      createdAt: createdAt,
      completedAt: completedAt ?? this.completedAt,
    );
  }

  // Helper methods
  bool get isOverdue {
    if (dueDate == null || isCompleted) return false;
    return DateTime.now().isAfter(dueDate!);
  }

  int get daysUntilDue {
    if (dueDate == null) return 0;
    return dueDate!.difference(DateTime.now()).inDays;
  }
}
