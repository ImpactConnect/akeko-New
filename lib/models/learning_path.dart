import 'package:cloud_firestore/cloud_firestore.dart';

class LearningPath {
  final String id;
  final String title;
  final String description;
  final String category; // Programming, Career, Academic, Design, etc.
  final String difficulty; // Beginner, Intermediate, Advanced
  final int estimatedHours;
  final String createdBy; // Mentor userId
  final bool isPublic; // Public vs mentorship-specific
  final int enrollmentCount;
  final int moduleCount;
  final List<String> tags;
  final DateTime createdAt;
  final DateTime updatedAt;

  LearningPath({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.difficulty,
    required this.estimatedHours,
    required this.createdBy,
    this.isPublic = true,
    this.enrollmentCount = 0,
    this.moduleCount = 0,
    this.tags = const [],
    required this.createdAt,
    required this.updatedAt,
  });

  // Firestore conversion
  Map<String, dynamic> toFirestore() {
    return {
      'title': title,
      'description': description,
      'category': category,
      'difficulty': difficulty,
      'estimatedHours': estimatedHours,
      'createdBy': createdBy,
      'isPublic': isPublic,
      'enrollmentCount': enrollmentCount,
      'moduleCount': moduleCount,
      'tags': tags,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory LearningPath.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return LearningPath(
      id: doc.id,
      title: data['title'] ?? '',
      description: data['description'] ?? '',
      category: data['category'] ?? 'General',
      difficulty: data['difficulty'] ?? 'Beginner',
      estimatedHours: data['estimatedHours'] ?? 0,
      createdBy: data['createdBy'] ?? '',
      isPublic: data['isPublic'] ?? true,
      enrollmentCount: data['enrollmentCount'] ?? 0,
      moduleCount: data['moduleCount'] ?? 0,
      tags: List<String>.from(data['tags'] ?? []),
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: (data['updatedAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  // Helper methods
  String get difficultyBadgeColor {
    switch (difficulty.toLowerCase()) {
      case 'beginner':
        return 'green';
      case 'intermediate':
        return 'orange';
      case 'advanced':
        return 'red';
      default:
        return 'grey';
    }
  }

  String get durationText {
    if (estimatedHours < 1) return '${(estimatedHours * 60).round()} mins';
    if (estimatedHours == 1) return '1 hour';
    return '$estimatedHours hours';
  }
}
