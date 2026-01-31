import 'package:cloud_firestore/cloud_firestore.dart';

class PathModule {
  final String id;
  final String pathId;
  final String title;
  final String description;
  final int order; // Sequence number
  final int lessonCount;
  final int estimatedHours;
  final DateTime createdAt;
  final DateTime updatedAt;

  PathModule({
    required this.id,
    required this.pathId,
    required this.title,
    required this.description,
    required this.order,
    this.lessonCount = 0,
    this.estimatedHours = 0,
    required this.createdAt,
    required this.updatedAt,
  });

  // Firestore conversion
  Map<String, dynamic> toFirestore() {
    return {
      'pathId': pathId,
      'title': title,
      'description': description,
      'order': order,
      'lessonCount': lessonCount,
      'estimatedHours': estimatedHours,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory PathModule.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return PathModule(
      id: doc.id,
      pathId: data['pathId'] ?? '',
      title: data['title'] ?? '',
      description: data['description'] ?? '',
      order: data['order'] ?? 0,
      lessonCount: data['lessonCount'] ?? 0,
      estimatedHours: data['estimatedHours'] ?? 0,
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: (data['updatedAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  // Helper methods
  String get moduleNumber => 'Module ${order + 1}';
  
  String get durationText {
    if (estimatedHours < 1) return '${(estimatedHours * 60).round()} mins';
    return '$estimatedHours hours';
  }
}
