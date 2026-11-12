import 'package:cloud_firestore/cloud_firestore.dart';

enum TopicStatus {
  locked,
  ready,
  inProgress,
  mastered,
  needsRevision;

  String get value {
    switch (this) {
      case TopicStatus.locked:
        return 'locked';
      case TopicStatus.ready:
        return 'ready';
      case TopicStatus.inProgress:
        return 'in_progress';
      case TopicStatus.mastered:
        return 'mastered';
      case TopicStatus.needsRevision:
        return 'needs_revision';
    }
  }

  static TopicStatus fromString(String? str) {
    switch (str?.toLowerCase()) {
      case 'ready':
        return TopicStatus.ready;
      case 'in_progress':
      case 'inprogress':
        return TopicStatus.inProgress;
      case 'mastered':
        return TopicStatus.mastered;
      case 'needs_revision':
      case 'needsrevision':
        return TopicStatus.needsRevision;
      case 'locked':
      default:
        return TopicStatus.locked;
    }
  }
}

class SyllabusTopic {
  final String id;
  final String title;
  final int order;
  final bool isHighYield;
  final String? highYieldNote;
  final int estimatedHours;
  final List<String> objectives;
  final TopicStatus status;
  final int? mockScore;
  final DateTime? lastStudiedAt;

  const SyllabusTopic({
    required this.id,
    required this.title,
    required this.order,
    this.isHighYield = false,
    this.highYieldNote,
    this.estimatedHours = 2,
    this.objectives = const [],
    this.status = TopicStatus.locked,
    this.mockScore,
    this.lastStudiedAt,
  });

  bool get isLocked => status == TopicStatus.locked;
  bool get isReady => status == TopicStatus.ready;
  bool get isInProgress => status == TopicStatus.inProgress;
  bool get isMastered => status == TopicStatus.mastered;
  bool get needsRevision => status == TopicStatus.needsRevision;

  SyllabusTopic copyWith({
    String? id,
    String? title,
    int? order,
    bool? isHighYield,
    String? highYieldNote,
    int? estimatedHours,
    List<String>? objectives,
    TopicStatus? status,
    int? mockScore,
    DateTime? lastStudiedAt,
  }) {
    return SyllabusTopic(
      id: id ?? this.id,
      title: title ?? this.title,
      order: order ?? this.order,
      isHighYield: isHighYield ?? this.isHighYield,
      highYieldNote: highYieldNote ?? this.highYieldNote,
      estimatedHours: estimatedHours ?? this.estimatedHours,
      objectives: objectives ?? this.objectives,
      status: status ?? this.status,
      mockScore: mockScore ?? this.mockScore,
      lastStudiedAt: lastStudiedAt ?? this.lastStudiedAt,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'title': title,
      'order': order,
      'isHighYield': isHighYield,
      if (highYieldNote != null) 'highYieldNote': highYieldNote,
      'estimatedHours': estimatedHours,
      'objectives': objectives,
      'status': status.value,
      if (mockScore != null) 'mockScore': mockScore,
      if (lastStudiedAt != null) 'lastStudiedAt': Timestamp.fromDate(lastStudiedAt!),
    };
  }

  factory SyllabusTopic.fromMap(Map<String, dynamic> map) {
    DateTime? parsedLastStudied;
    final lsa = map['lastStudiedAt'];
    if (lsa is Timestamp) {
      parsedLastStudied = lsa.toDate();
    } else if (lsa is String) {
      parsedLastStudied = DateTime.tryParse(lsa);
    }

    final rawObjs = map['objectives'];
    List<String> parsedObjs = [];
    if (rawObjs is List) {
      parsedObjs = rawObjs.map((e) => e.toString()).toList();
    }

    return SyllabusTopic(
      id: map['id']?.toString() ?? '',
      title: map['title']?.toString() ?? '',
      order: (map['order'] as num?)?.toInt() ?? 1,
      isHighYield: map['isHighYield'] as bool? ?? false,
      highYieldNote: map['highYieldNote']?.toString(),
      estimatedHours: (map['estimatedHours'] as num?)?.toInt() ?? 2,
      objectives: parsedObjs,
      status: TopicStatus.fromString(map['status']?.toString()),
      mockScore: (map['mockScore'] as num?)?.toInt(),
      lastStudiedAt: parsedLastStudied,
    );
  }
}
