import 'package:cloud_firestore/cloud_firestore.dart';

enum AnnouncementActionType { link, route, store, none }

enum AnnouncementPriority { info, critical }

class AnnouncementModel {
  final String id;
  final String title;
  final String content; // Markdown enabled
  final String? imageUrl;
  final String? videoUrl;
  final String? actionText;
  final String? actionUrl;
  final AnnouncementActionType actionType;
  final String? minAppVersion;
  final String? maxAppVersion;
  final DateTime validFrom;
  final DateTime validTo;
  final AnnouncementPriority priority;

  AnnouncementModel({
    required this.id,
    required this.title,
    required this.content,
    this.imageUrl,
    this.videoUrl,
    this.actionText,
    this.actionUrl,
    this.actionType = AnnouncementActionType.none,
    this.minAppVersion,
    this.maxAppVersion,
    required this.validFrom,
    required this.validTo,
    this.priority = AnnouncementPriority.info,
  });

  factory AnnouncementModel.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return AnnouncementModel(
      id: doc.id,
      title: data['title'] ?? '',
      content: data['content'] ?? '',
      imageUrl: data['imageUrl'],
      videoUrl: data['videoUrl'],
      actionText: data['actionText'],
      actionUrl: data['actionUrl'],
      actionType: _parseActionType(data['actionType']),
      minAppVersion: data['minAppVersion'],
      maxAppVersion: data['maxAppVersion'],
      validFrom: (data['validFrom'] as Timestamp).toDate(),
      validTo: (data['validTo'] as Timestamp).toDate(),
      priority: _parsePriority(data['priority']),
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'title': title,
      'content': content,
      'imageUrl': imageUrl,
      'videoUrl': videoUrl,
      'actionText': actionText,
      'actionUrl': actionUrl,
      'actionType': actionType.name,
      'minAppVersion': minAppVersion,
      'maxAppVersion': maxAppVersion,
      'validFrom': Timestamp.fromDate(validFrom),
      'validTo': Timestamp.fromDate(validTo),
      'priority': priority.name,
    };
  }

  static AnnouncementActionType _parseActionType(String? val) {
    return AnnouncementActionType.values.firstWhere(
      (e) => e.name == val,
      orElse: () => AnnouncementActionType.none,
    );
  }

  static AnnouncementPriority _parsePriority(String? val) {
    return AnnouncementPriority.values.firstWhere(
      (e) => e.name == val,
      orElse: () => AnnouncementPriority.info,
    );
  }
}
