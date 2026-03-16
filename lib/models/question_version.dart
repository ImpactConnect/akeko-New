import 'package:cloud_firestore/cloud_firestore.dart';

/// Represents a version snapshot of a question
class QuestionVersion {
  final String id;
  final int versionNumber;
  final DateTime timestamp;
  final String userId;
  final String userEmail;
  final Map<String, dynamic> questionData;
  final String? changeDescription;

  QuestionVersion({
    required this.id,
    required this.versionNumber,
    required this.timestamp,
    required this.userId,
    required this.userEmail,
    required this.questionData,
    this.changeDescription,
  });

  /// Create from Firestore document
  factory QuestionVersion.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return QuestionVersion(
      id: doc.id,
      versionNumber: data['version_number'] ?? 1,
      timestamp: (data['timestamp'] as Timestamp).toDate(),
      userId: data['user_id'] ?? '',
      userEmail: data['user_email'] ?? '',
      questionData: data['question_data'] as Map<String, dynamic>,
      changeDescription: data['change_description'],
    );
  }

  /// Convert to Firestore document
  Map<String, dynamic> toFirestore() {
    return {
      'version_number': versionNumber,
      'timestamp': Timestamp.fromDate(timestamp),
      'user_id': userId,
      'user_email': userEmail,
      'question_data': questionData,
      if (changeDescription != null) 'change_description': changeDescription,
    };
  }
}
