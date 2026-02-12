import 'package:cloud_firestore/cloud_firestore.dart';

class UserFeedback {
  final String id;
  final String userId;
  final String? userEmail;
  final String? userName;
  final String feature; // 'exam_prep', 'mentorship', 'resume', etc.
  final int rating; // 1-5
  final String? comment;
  final DateTime timestamp;
  final Map<String, dynamic>? metadata;

  UserFeedback({
    required this.id,
    required this.userId,
    this.userEmail,
    this.userName,
    required this.feature,
    required this.rating,
    this.comment,
    required this.timestamp,
    this.metadata,
  });

  factory UserFeedback.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return UserFeedback(
      id: doc.id,
      userId: data['userId'] ?? '',
      userEmail: data['userEmail'],
      userName: data['userName'],
      feature: data['feature'] ?? 'general',
      rating: data['rating'] ?? 0,
      comment: data['comment'],
      timestamp: (data['timestamp'] as Timestamp?)?.toDate() ?? DateTime.now(),
      metadata: data['metadata'],
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'userId': userId,
      'userEmail': userEmail,
      'userName': userName,
      'feature': feature,
      'rating': rating,
      'comment': comment,
      'timestamp': Timestamp.fromDate(timestamp),
      'metadata': metadata,
    };
  }
}
