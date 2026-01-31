import 'package:cloud_firestore/cloud_firestore.dart';

class Question {
  final String question;
  final String type; // multiple-choice, true-false, short-answer
  final List<String>? options; // For MCQ
  final String correctAnswer;
  final int points;

  Question({
    required this.question,
    required this.type,
    this.options,
    required this.correctAnswer,
    this.points = 1,
  });

  Map<String, dynamic> toMap() {
    return {
      'question': question,
      'type': type,
      'options': options,
      'correctAnswer': correctAnswer,
      'points': points,
    };
  }

  factory Question.fromMap(Map<String, dynamic> map) {
    return Question(
      question: map['question'] ?? '',
      type: map['type'] ?? 'multiple-choice',
      options: map['options'] != null ? List<String>.from(map['options']) : null,
      correctAnswer: map['correctAnswer'] ?? '',
      points: map['points'] ?? 1,
    );
  }
}

class SkillAssessment {
  final String id;
  final String lessonId;
  final String pathId;
  final String title;
  final String description;
  final List<Question> questions;
  final int passingScore; // Percentage (0-100)
  final int durationMinutes; // 0 for unlimited
  final DateTime createdAt;
  final DateTime updatedAt;

  SkillAssessment({
    required this.id,
    required this.lessonId,
    required this.pathId,
    required this.title,
    required this.description,
    required this.questions,
    this.passingScore = 70,
    this.durationMinutes = 0,
    required this.createdAt,
    required this.updatedAt,
  });

  // Firestore conversion
  Map<String, dynamic> toFirestore() {
    return {
      'lessonId': lessonId,
      'pathId': pathId,
      'title': title,
      'description': description,
      'questions': questions.map((q) => q.toMap()).toList(),
      'passingScore': passingScore,
      'durationMinutes': durationMinutes,
      'createdAt': Timestamp.fromDate(createdAt),
      'updatedAt': Timestamp.fromDate(updatedAt),
    };
  }

  factory SkillAssessment.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return SkillAssessment(
      id: doc.id,
      lessonId: data['lessonId'] ?? '',
      pathId: data['pathId'] ?? '',
      title: data['title'] ?? '',
      description: data['description'] ?? '',
      questions: (data['questions'] as List<dynamic>?)
              ?.map((q) => Question.fromMap(q as Map<String, dynamic>))
              .toList() ??
          [],
      passingScore: data['passingScore'] ?? 70,
      durationMinutes: data['durationMinutes'] ?? 0,
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      updatedAt: (data['updatedAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  // Helper methods
  int get totalPoints => questions.fold(0, (sum, q) => sum + q.points);
  
  String get questionCountText => '${questions.length} ${questions.length == 1 ? "question" : "questions"}';
  
  String get durationText {
    if (durationMinutes == 0) return 'Unlimited time';
    if (durationMinutes < 60) return '$durationMinutes mins';
    final hours = durationMinutes ~/ 60;
    final mins = durationMinutes % 60;
    return mins > 0 ? '${hours}h ${mins}m' : '${hours}h';
  }
}

class AssessmentResult {
  final String assessmentId;
  final Map<String, String> answers; // Question index -> answer
  final int score;
  final bool passed;
  final DateTime submittedAt;

  AssessmentResult({
    required this.assessmentId,
    required this.answers,
    required this.score,
    required this.passed,
    required this.submittedAt,
  });

  Map<String, dynamic> toMap() {
    return {
      'assessmentId': assessmentId,
      'answers': answers,
      'score': score,
      'passed': passed,
      'submittedAt': Timestamp.fromDate(submittedAt),
    };
  }

  factory AssessmentResult.fromMap(Map<String, dynamic> map) {
    return AssessmentResult(
      assessmentId: map['assessmentId'] ?? '',
      answers: Map<String, String>.from(map['answers'] ?? {}),
      score: map['score'] ?? 0,
      passed: map['passed'] ?? false,
      submittedAt: (map['submittedAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }
}
