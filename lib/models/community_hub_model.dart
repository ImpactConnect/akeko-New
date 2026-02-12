import 'package:cloud_firestore/cloud_firestore.dart';

class CommunityHub {
  final String id;
  final String name;
  final String description;
  final String iconUrl;
  final String coverImageUrl;
  final int memberCount;
  final List<String> topics;
  final DateTime createdAt;
  final bool isPrivate;
  final String? creatorId;

  CommunityHub({
    required this.id,
    required this.name,
    required this.description,
    required this.iconUrl,
    required this.coverImageUrl,
    required this.memberCount,
    required this.topics,
    required this.createdAt,
    this.isPrivate = false,
    this.creatorId,
  });

  factory CommunityHub.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return CommunityHub(
      id: doc.id,
      name: data['name'] ?? '',
      description: data['description'] ?? '',
      iconUrl: data['iconUrl'] ?? '',
      coverImageUrl: data['coverImageUrl'] ?? '',
      memberCount: data['memberCount'] ?? 0,
      topics: List<String>.from(data['topics'] ?? []),
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      isPrivate: data['isPrivate'] ?? false,
      creatorId: data['creatorId'],
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'name': name,
      'description': description,
      'iconUrl': iconUrl,
      'coverImageUrl': coverImageUrl,
      'memberCount': memberCount,
      'topics': topics,
      'createdAt': Timestamp.fromDate(createdAt),
      'isPrivate': isPrivate,
      'creatorId': creatorId,
    };
  }
}
