import 'package:cloud_firestore/cloud_firestore.dart';
import 'syllabus_module.dart';
import 'syllabus_topic.dart';

enum SyllabusStatus {
  active,
  completed,
  archived;

  String get value {
    switch (this) {
      case SyllabusStatus.completed:
        return 'completed';
      case SyllabusStatus.archived:
        return 'archived';
      case SyllabusStatus.active:
        return 'active';
    }
  }

  static SyllabusStatus fromString(String? str) {
    switch (str?.toLowerCase()) {
      case 'completed':
        return SyllabusStatus.completed;
      case 'archived':
        return SyllabusStatus.archived;
      case 'active':
      default:
        return SyllabusStatus.active;
    }
  }
}

enum PacingStatus {
  onTrack,
  behindSchedule,
  aheadOfSchedule,
  critical,
}

class PacingRecommendation {
  final PacingStatus status;
  final int remainingTopics;
  final int remainingDays;
  final int recommendedTopicsPerWeek;
  final String message;
  final String actionText;

  const PacingRecommendation({
    required this.status,
    required this.remainingTopics,
    required this.remainingDays,
    required this.recommendedTopicsPerWeek,
    required this.message,
    required this.actionText,
  });
}

class Syllabus {
  final String id;
  final String userId;
  final String examType;
  final String level;
  final String subject;
  final String? term;
  final String? sourceType;
  final String? assignedByName;
  final String? courseCode;
  final int? creditUnits;
  final bool strictSequential;
  final String? currentModuleId;
  final String? currentTopicId;
  final String? overview;
  final DateTime? targetExamDate;
  final int? weeklyHours;
  final int estimatedTotalHours;
  final int totalTopics;
  final int masteredTopics;
  final SyllabusStatus status;
  final DateTime createdAt;
  final DateTime? updatedAt;
  final List<SyllabusModule> modules;

  const Syllabus({
    required this.id,
    required this.userId,
    required this.examType,
    required this.level,
    required this.subject,
    this.term,
    this.sourceType,
    this.assignedByName,
    this.courseCode,
    this.creditUnits,
    this.strictSequential = false,
    this.currentModuleId,
    this.currentTopicId,
    this.overview,
    this.targetExamDate,
    this.weeklyHours,
    this.estimatedTotalHours = 36,
    this.totalTopics = 0,
    this.masteredTopics = 0,
    this.status = SyllabusStatus.active,
    required this.createdAt,
    this.updatedAt,
    this.modules = const [],
  });

  String get sourceLabel {
    switch (sourceType) {
      case 'school_term':
        return 'School Term';
      case 'parent_plan':
        return 'Parent Plan';
      case 'official_template':
        return 'Official';
      case 'student_course':
        return 'My Course';
      default:
        return 'My Syllabus';
    }
  }

  /// Overall completion ratio 0.0 to 1.0
  double get overallProgress {
    if (totalTopics == 0) return 0.0;
    return (masteredTopics / totalTopics).clamp(0.0, 1.0);
  }

  /// Percentage 0 to 100
  int get progressPercentage => (overallProgress * 100).round();

  /// Days remaining until the target exam date
  int? get remainingDaysToExam {
    if (targetExamDate == null) return null;
    final now = DateTime.now();
    final difference = targetExamDate!.difference(DateTime(now.year, now.month, now.day));
    return difference.inDays;
  }

  /// Count of high-yield topics in the syllabus
  int get highYieldTopicsCount {
    int count = 0;
    for (final mod in modules) {
      count += mod.topics.where((t) => t.isHighYield).length;
    }
    return count;
  }

  /// Total remaining unmastered topics
  int get remainingTopics => (totalTopics - masteredTopics).clamp(0, totalTopics);

  /// Topics currently flagged as needing revision
  List<SyllabusTopic> get needsRevisionTopics {
    final list = <SyllabusTopic>[];
    for (final mod in modules) {
      list.addAll(mod.topics.where((t) => t.status == TopicStatus.needsRevision));
    }
    return list;
  }

  /// Returns the current active topic student should study next
  SyllabusTopic? get currentActiveTopic {
    for (final mod in modules) {
      for (final topic in mod.topics) {
        if (topic.status == TopicStatus.inProgress ||
            topic.status == TopicStatus.ready ||
            topic.status == TopicStatus.needsRevision) {
          return topic;
        }
      }
    }
    // If all unlocked are mastered, return first locked if any
    for (final mod in modules) {
      for (final topic in mod.topics) {
        if (topic.status != TopicStatus.mastered) {
          return topic;
        }
      }
    }
    return null;
  }

  /// Returns the module containing the current active topic
  SyllabusModule? get currentActiveModule {
    final activeTopic = currentActiveTopic;
    if (activeTopic == null) return modules.isNotEmpty ? modules.first : null;
    for (final mod in modules) {
      if (mod.topics.any((t) => t.id == activeTopic.id)) {
        return mod;
      }
    }
    return null;
  }

  /// Dynamic pacing recommendation based on exam countdown & completed topics
  PacingRecommendation? get pacingRecommendation {
    if (totalTopics == 0 || overallProgress >= 1.0) return null;
    final days = remainingDaysToExam;
    if (days == null) return null;

    final remaining = (totalTopics - masteredTopics).clamp(0, totalTopics);
    if (remaining <= 0) return null;

    if (days <= 0) {
      return PacingRecommendation(
        status: PacingStatus.critical,
        remainingTopics: remaining,
        remainingDays: days,
        recommendedTopicsPerWeek: remaining,
        message: 'Exam date has arrived! Focus on quick revision of high-yield topics today.',
        actionText: 'Quick Revision',
      );
    }

    final totalPlanDays = targetExamDate!.difference(createdAt).inDays;
    final effectiveTotalDays = totalPlanDays > 0 ? totalPlanDays : days;
    final elapsedDays = (effectiveTotalDays - days).clamp(0, effectiveTotalDays);
    final expectedFraction = effectiveTotalDays > 0 ? (elapsedDays / effectiveTotalDays) : 0.0;
    final expectedMastered = (totalTopics * expectedFraction).floor();

    final remainingWeeks = (days / 7.0).clamp(0.14, 100.0);
    final neededPerWeek = (remaining / remainingWeeks).ceil();

    if (days <= 7) {
      return PacingRecommendation(
        status: PacingStatus.critical,
        remainingTopics: remaining,
        remainingDays: days,
        recommendedTopicsPerWeek: neededPerWeek,
        message: 'Pacing alert: Only $days days left! Complete $remaining ${remaining == 1 ? "topic" : "topics"} to finish on target.',
        actionText: 'Accelerate',
      );
    }

    // If student is behind expected progress or needs to cover more than 2 topics/week
    if (masteredTopics < expectedMastered || neededPerWeek > 2) {
      return PacingRecommendation(
        status: PacingStatus.behindSchedule,
        remainingTopics: remaining,
        remainingDays: days,
        recommendedTopicsPerWeek: neededPerWeek,
        message: 'Pacing alert: Complete $neededPerWeek ${neededPerWeek == 1 ? "topic" : "topics"} this week to stay on target for your exam date.',
        actionText: 'Catch Up',
      );
    }

    if (masteredTopics > expectedMastered + 1) {
      return PacingRecommendation(
        status: PacingStatus.aheadOfSchedule,
        remainingTopics: remaining,
        remainingDays: days,
        recommendedTopicsPerWeek: neededPerWeek,
        message: 'Great momentum! You are ahead of schedule. Keep it up!',
        actionText: 'Keep Going',
      );
    }

    return PacingRecommendation(
      status: PacingStatus.onTrack,
      remainingTopics: remaining,
      remainingDays: days,
      recommendedTopicsPerWeek: neededPerWeek,
      message: 'You are on track! Aim for $neededPerWeek ${neededPerWeek == 1 ? "topic" : "topics"} this week.',
      actionText: 'Study Now',
    );
  }

  Syllabus copyWith({
    String? id,
    String? userId,
    String? examType,
    String? level,
    String? subject,
    String? term,
    String? sourceType,
    String? assignedByName,
    String? courseCode,
    int? creditUnits,
    bool? strictSequential,
    String? currentModuleId,
    String? currentTopicId,
    String? overview,
    DateTime? targetExamDate,
    int? weeklyHours,
    int? estimatedTotalHours,
    int? totalTopics,
    int? masteredTopics,
    SyllabusStatus? status,
    DateTime? createdAt,
    DateTime? updatedAt,
    List<SyllabusModule>? modules,
  }) {
    return Syllabus(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      examType: examType ?? this.examType,
      level: level ?? this.level,
      subject: subject ?? this.subject,
      term: term ?? this.term,
      sourceType: sourceType ?? this.sourceType,
      assignedByName: assignedByName ?? this.assignedByName,
      courseCode: courseCode ?? this.courseCode,
      creditUnits: creditUnits ?? this.creditUnits,
      strictSequential: strictSequential ?? this.strictSequential,
      currentModuleId: currentModuleId ?? this.currentModuleId,
      currentTopicId: currentTopicId ?? this.currentTopicId,
      overview: overview ?? this.overview,
      targetExamDate: targetExamDate ?? this.targetExamDate,
      weeklyHours: weeklyHours ?? this.weeklyHours,
      estimatedTotalHours: estimatedTotalHours ?? this.estimatedTotalHours,
      totalTopics: totalTopics ?? this.totalTopics,
      masteredTopics: masteredTopics ?? this.masteredTopics,
      status: status ?? this.status,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      modules: modules ?? this.modules,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'userId': userId,
      'examType': examType,
      'level': level,
      'subject': subject,
      if (term != null) 'term': term,
      if (sourceType != null) 'sourceType': sourceType,
      if (assignedByName != null) 'assignedByName': assignedByName,
      if (courseCode != null) 'courseCode': courseCode,
      if (creditUnits != null) 'creditUnits': creditUnits,
      'strictSequential': strictSequential,
      if (currentModuleId != null) 'currentModuleId': currentModuleId,
      if (currentTopicId != null) 'currentTopicId': currentTopicId,
      if (overview != null) 'overview': overview,
      if (targetExamDate != null) 'targetExamDate': Timestamp.fromDate(targetExamDate!),
      if (weeklyHours != null) 'weeklyHours': weeklyHours,
      'estimatedTotalHours': estimatedTotalHours,
      'totalTopics': totalTopics,
      'masteredTopics': masteredTopics,
      'overallMasteryPercent': progressPercentage,
      'status': status.value,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': FieldValue.serverTimestamp(),
      'modules': modules.map((m) => m.toMap()).toList(),
    };
  }

  factory Syllabus.fromMap(Map<String, dynamic> map, {String? id}) {
    DateTime? parsedTarget;
    final ted = map['targetExamDate'];
    if (ted is Timestamp) {
      parsedTarget = ted.toDate();
    } else if (ted is String) {
      parsedTarget = DateTime.tryParse(ted);
    }

    DateTime parsedCreated = DateTime.now();
    final ca = map['createdAt'];
    if (ca is Timestamp) {
      parsedCreated = ca.toDate();
    } else if (ca is String) {
      parsedCreated = DateTime.tryParse(ca) ?? DateTime.now();
    }

    DateTime? parsedUpdated;
    final ua = map['updatedAt'];
    if (ua is Timestamp) {
      parsedUpdated = ua.toDate();
    } else if (ua is String) {
      parsedUpdated = DateTime.tryParse(ua);
    }

    final rawModules = map['modules'];
    List<SyllabusModule> parsedModules = [];
    if (rawModules is List) {
      parsedModules = rawModules
          .map((m) => SyllabusModule.fromMap(m as Map<String, dynamic>))
          .toList();
    }

    // Compute topics count if not directly in map
    int compTotal = (map['totalTopics'] as num?)?.toInt() ?? 0;
    int compMastered = (map['masteredTopics'] as num?)?.toInt() ?? 0;
    if (compTotal == 0 && parsedModules.isNotEmpty) {
      for (final m in parsedModules) {
        compTotal += m.totalTopics;
        compMastered += m.masteredTopics;
      }
    }

    return Syllabus(
      id: id ?? map['id']?.toString() ?? '',
      userId: map['userId']?.toString() ?? '',
      examType: map['examType']?.toString() ?? 'JAMB',
      level: map['level']?.toString() ?? 'Senior Secondary',
      subject: map['subject']?.toString() ?? '',
      term: map['term']?.toString(),
      sourceType: map['sourceType']?.toString(),
      assignedByName: map['assignedByName']?.toString(),
      courseCode: map['courseCode']?.toString(),
      creditUnits: (map['creditUnits'] as num?)?.toInt(),
      strictSequential: map['strictSequential'] == true,
      currentModuleId: map['currentModuleId']?.toString(),
      currentTopicId: map['currentTopicId']?.toString(),
      overview: map['overview']?.toString(),
      targetExamDate: parsedTarget,
      weeklyHours: (map['weeklyHours'] as num?)?.toInt(),
      estimatedTotalHours: (map['estimatedTotalHours'] as num?)?.toInt() ?? 36,
      totalTopics: compTotal,
      masteredTopics: compMastered,
      status: SyllabusStatus.fromString(map['status']?.toString()),
      createdAt: parsedCreated,
      updatedAt: parsedUpdated,
      modules: parsedModules,
    );
  }
}
