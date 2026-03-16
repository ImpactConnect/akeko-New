import 'package:cloud_firestore/cloud_firestore.dart';

/// Represents a reusable question template
class QuestionTemplate {
  final String id;
  final String name;
  final String description;
  final String examType;
  final String subject;
  final String questionType; // 'MCQ' or 'Theory'
  final Map<String, dynamic> templateData;
  final String createdBy;
  final String createdByEmail;
  final DateTime createdAt;
  final DateTime updatedAt;
  final int usageCount;

  QuestionTemplate({
    required this.id,
    required this.name,
    required this.description,
    required this.examType,
    required this.subject,
    required this.questionType,
    required this.templateData,
    required this.createdBy,
    required this.createdByEmail,
    required this.createdAt,
    required this.updatedAt,
    this.usageCount = 0,
  });

  /// Create from Firestore document
  factory QuestionTemplate.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return QuestionTemplate(
      id: doc.id,
      name: data['name'] ?? '',
      description: data['description'] ?? '',
      examType: data['exam_type'] ?? '',
      subject: data['subject'] ?? '',
      questionType: data['question_type'] ?? 'MCQ',
      templateData: data['template_data'] as Map<String, dynamic>,
      createdBy: data['created_by'] ?? '',
      createdByEmail: data['created_by_email'] ?? '',
      createdAt: (data['created_at'] as Timestamp).toDate(),
      updatedAt: (data['updated_at'] as Timestamp).toDate(),
      usageCount: data['usage_count'] ?? 0,
    );
  }

  /// Convert to Firestore document
  Map<String, dynamic> toFirestore() {
    return {
      'name': name,
      'description': description,
      'exam_type': examType,
      'subject': subject,
      'question_type': questionType,
      'template_data': templateData,
      'created_by': createdBy,
      'created_by_email': createdByEmail,
      'created_at': Timestamp.fromDate(createdAt),
      'updated_at': Timestamp.fromDate(updatedAt),
      'usage_count': usageCount,
    };
  }

  /// Create a copy with updated fields
  QuestionTemplate copyWith({
    String? name,
    String? description,
    Map<String, dynamic>? templateData,
    DateTime? updatedAt,
    int? usageCount,
  }) {
    return QuestionTemplate(
      id: id,
      name: name ?? this.name,
      description: description ?? this.description,
      examType: examType,
      subject: subject,
      questionType: questionType,
      templateData: templateData ?? this.templateData,
      createdBy: createdBy,
      createdByEmail: createdByEmail,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      usageCount: usageCount ?? this.usageCount,
    );
  }
}
