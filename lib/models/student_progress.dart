import 'package:cloud_firestore/cloud_firestore.dart';
import 'skill_assessment.dart';

class StudentProgress {
  final String id;
  final String studentId;
  final String pathId;
  final String? currentModuleId;
  final String? currentLessonId;
  final List<String> completedLessons;
  final List<AssessmentResult> completedAssessments;
  final double overallProgress; // Percentage 0-100
  final DateTime enrolledAt;
  final DateTime? lastAccessedAt;

  StudentProgress({
    required this.id,
    required this.studentId,
    required this.pathId,
    this.currentModuleId,
    this.currentLessonId,
    this.completedLessons = const [],
    this.completedAssessments = const [],
    this.overallProgress = 0.0,
    required this.enrolledAt,
    this.lastAccessedAt,
  });

  // Firestore conversion
  Map<String, dynamic> toFirestore() {
    return {
      'studentId': studentId,
      'pathId': pathId,
      'currentModuleId': currentModuleId,
      'currentLessonId': currentLessonId,
      'completedLessons': completedLessons,
      'completedAssessments': completedAssessments.map((a) => a.toMap()).toList(),
      'overallProgress': overallProgress,
      'enrolledAt': Timestamp.fromDate(enrolledAt),
      'lastAccessedAt': lastAccessedAt != null ? Timestamp.fromDate(lastAccessedAt!) : null,
    };
  }

  factory StudentProgress.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return StudentProgress(
      id: doc.id,
      studentId: data['studentId'] ?? '',
      pathId: data['pathId'] ?? '',
      currentModuleId: data['currentModuleId'],
      currentLessonId: data['currentLessonId'],
      completedLessons: List<String>.from(data['completedLessons'] ?? []),
      completedAssessments: (data['completedAssessments'] as List<dynamic>?)
              ?.map((a) => AssessmentResult.fromMap(a as Map<String, dynamic>))
              .toList() ??
          [],
      overallProgress: (data['overallProgress'] ?? 0.0).toDouble(),
      enrolledAt: (data['enrolledAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      lastAccessedAt: (data['lastAccessedAt'] as Timestamp?)?.toDate(),
    );
  }

  // Helper methods
  bool hasCompletedLesson(String lessonId) => completedLessons.contains(lessonId);
  
  AssessmentResult? getAssessmentResult(String assessmentId) {
    try {
      return completedAssessments.firstWhere((a) => a.assessmentId == assessmentId);
    } catch (e) {
      return null;
    }
  }
  
  String get progressText => '${overallProgress.toStringAsFixed(0)}% Complete';
  
  bool get hasStarted => completedLessons.isNotEmpty || currentLessonId != null;
  
  bool get isComplete => overallProgress >= 100.0;
}
