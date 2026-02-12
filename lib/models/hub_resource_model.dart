import 'package:cloud_firestore/cloud_firestore.dart';

enum ResourceType { pdf, image, link, video, other }

class HubResource {
  final String id;
  final String title;
  final ResourceType type;
  final String url;
  final String? storagePath; // Path in Firebase Storage for deletion
  final String uploadedBy; // User ID
  final String? size; // Human readable size e.g. "2.5 MB"
  final DateTime createdAt;

  HubResource({
    required this.id,
    required this.title,
    required this.type,
    required this.url,
    this.storagePath,
    required this.uploadedBy,
    this.size,
    required this.createdAt,
  });

  factory HubResource.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return HubResource(
      id: doc.id,
      title: data['title'] ?? 'Untitled',
      type: _parseType(data['type']),
      url: data['url'] ?? '',
      storagePath: data['storagePath'],
      uploadedBy: data['uploadedBy'] ?? '',
      size: data['size'],
      createdAt: (data['createdAt'] as Timestamp).toDate(),
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'title': title,
      'type': type.name, // Store as string
      'url': url,
      'storagePath': storagePath,
      'uploadedBy': uploadedBy,
      'size': size,
      'createdAt': FieldValue.serverTimestamp(),
    };
  }

  static ResourceType _parseType(String? typeStr) {
    switch (typeStr) {
      case 'pdf':
        return ResourceType.pdf;
      case 'image':
        return ResourceType.image;
      case 'link':
        return ResourceType.link;
      case 'video':
        return ResourceType.video;
      default:
        return ResourceType.other;
    }
  }
}
