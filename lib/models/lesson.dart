import 'package:cloud_firestore/cloud_firestore.dart';

class Lesson {
  final String id;
  final String moduleId;
  final String pathId;
  final String title;
  final String content; // Markdown formatted content
  final String type; // video, reading, exercise, quiz
  final int order;
  final List<String> resourceIds; // Attached resources
  final int durationMinutes;
  final DateTime createdAt;
  final DateTime updatedAt;

  Lesson({
    required this.id,
    required this.moduleId,
    required this.pathId,
    required this.title,
    required this.content,
    this.type = 'reading',
    required this.order,
    this.resourceIds = const [],
    this.durationMinutes = 0,
    required this.createdAt,
    required this.updatedAt,
  });

  // Firestore conversion
  Map<String, dynamic> toFirestore() {
    return {
      'moduleId': moduleId,
      'pathId': pathId,
      'title': title,
      'content': content,
      'type': type,
      'order': order,
      'resourceIds': resourceIds,
      'durationMinutes': durationMinutes,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory Lesson.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return Lesson(
      id: doc.id,
      moduleId: data['moduleId'] ?? '',
      pathId: data['pathId'] ?? '',
      title: data['title'] ?? '',
      content: data['content'] ?? '',
      type: data['type'] ?? 'reading',
      order: data['order'] ?? 0,
      resourceIds: List<String>.from(data['resourceIds'] ?? []),
      durationMinutes: data['durationMinutes'] ?? 0,
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: (data['updatedAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  // Helper methods
  String get lessonNumber => 'Lesson ${order + 1}';
  
  String get typeIcon {
    switch (type.toLowerCase()) {
      case 'video':
        return '🎥';
      case 'reading':
        return '📖';
      case 'exercise':
        return '💻';
      case 'quiz':
        return '✅';
      default:
        return '📄';
    }
  }

  String get durationText {
    if (durationMinutes < 60) return '$durationMinutes mins';
    final hours = durationMinutes ~/ 60;
    final mins = durationMinutes % 60;
    return mins > 0 ? '${hours}h ${mins}m' : '${hours}h';
  }
}
