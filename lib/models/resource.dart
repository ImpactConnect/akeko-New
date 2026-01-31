import 'package:cloud_firestore/cloud_firestore.dart';

class Resource {
  final String id;
  final String title;
  final String description;
  final String type; // video, article, book, tool, code
  final String url;
  final String? thumbnailUrl;
  final String category;
  final List<String> tags;
  final String addedBy; // userId
  final bool isPublic;
  final DateTime createdAt;

  Resource({
    required this.id,
    required this.title,
    required this.description,
    required this.type,
    required this.url,
    this.thumbnailUrl,
    this.category = 'General',
    this.tags = const [],
    required this.addedBy,
    this.isPublic = true,
    required this.createdAt,
  });

  // Firestore conversion
  Map<String, dynamic> toFirestore() {
    return {
      'title': title,
      'description': description,
      'type': type,
      'url': url,
      'thumbnailUrl': thumbnailUrl,
      'category': category,
      'tags': tags,
      'addedBy': addedBy,
      'isPublic': isPublic,
      'createdAt': Timestamp.fromDate(createdAt),
    };
  }

  factory Resource.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return Resource(
      id: doc.id,
      title: data['title'] ?? '',
      description: data['description'] ?? '',
      type: data['type'] ?? 'article',
      url: data['url'] ?? '',
      thumbnailUrl: data['thumbnailUrl'],
      category: data['category'] ?? 'General',
      tags: List<String>.from(data['tags'] ?? []),
      addedBy: data['addedBy'] ?? '',
      isPublic: data['isPublic'] ?? true,
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  // Helper methods
  String get typeIcon {
    switch (type.toLowerCase()) {
      case 'video':
        return '🎥';
      case 'article':
        return '📰';
      case 'book':
        return '📚';
      case 'tool':
        return '🔧';
      case 'code':
        return '💻';
      default:
        return '📄';
    }
  }

  String get typeColor {
    switch (type.toLowerCase()) {
      case 'video':
        return 'red';
      case 'article':
        return 'blue';
      case 'book':
        return 'green';
      case 'tool':
        return 'orange';
      case 'code':
        return 'purple';
      default:
        return 'grey';
    }
  }
}
