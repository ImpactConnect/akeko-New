import 'syllabus_topic.dart';

class SyllabusModule {
  final String id;
  final String title;
  final int order;
  final int estimatedHours;
  final List<SyllabusTopic> topics;

  const SyllabusModule({
    required this.id,
    required this.title,
    required this.order,
    this.estimatedHours = 6,
    this.topics = const [],
  });

  int get totalTopics => topics.length;

  int get masteredTopics =>
      topics.where((t) => t.status == TopicStatus.mastered).length;

  double get progressPercentage =>
      totalTopics == 0 ? 0.0 : (masteredTopics / totalTopics);

  bool get isCompleted => totalTopics > 0 && masteredTopics == totalTopics;

  SyllabusModule copyWith({
    String? id,
    String? title,
    int? order,
    int? estimatedHours,
    List<SyllabusTopic>? topics,
  }) {
    return SyllabusModule(
      id: id ?? this.id,
      title: title ?? this.title,
      order: order ?? this.order,
      estimatedHours: estimatedHours ?? this.estimatedHours,
      topics: topics ?? this.topics,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'title': title,
      'order': order,
      'estimatedHours': estimatedHours,
      'topics': topics.map((t) => t.toMap()).toList(),
    };
  }

  factory SyllabusModule.fromMap(Map<String, dynamic> map) {
    final rawTopics = map['topics'];
    List<SyllabusTopic> parsedTopics = [];
    if (rawTopics is List) {
      parsedTopics = rawTopics
          .map((t) => SyllabusTopic.fromMap(t as Map<String, dynamic>))
          .toList();
    }

    return SyllabusModule(
      id: map['id']?.toString() ?? '',
      title: map['title']?.toString() ?? '',
      order: (map['order'] as num?)?.toInt() ?? 1,
      estimatedHours: (map['estimatedHours'] as num?)?.toInt() ?? 6,
      topics: parsedTopics,
    );
  }
}
