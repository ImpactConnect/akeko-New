/**
 * ExamConstants
 * Centralized constants and helpers for Exam Prep in Akeko+
 */

class ExamConstants {
  static const List<String> standardExams = [
    'WAEC',
    'JAMB',
    'NECO',
    'GCE',
    'NABTEB',
    'BECE',
  ];

  /// Recommended question count per exam type for realistic practice
  static const Map<String, int> recommendedQuestionCount = {
    'WAEC': 60,
    'JAMB': 40,
    'NECO': 60,
    'GCE': 60,
    'NABTEB': 40,
    'BECE': 40,
  };

  /// Default durations in minutes for full simulation exams
  static const Map<String, int> defaultDurationMinutes = {
    'WAEC': 120,
    'JAMB': 120,
    'NECO': 120,
    'GCE': 120,
    'NABTEB': 120,
    'BECE': 90,
  };

  /// Check if an exam name matches a standard national exam
  static bool isStandardExam(String? exam) {
    if (exam == null || exam.isEmpty) return false;
    final upper = exam.toUpperCase();
    return standardExams.any((e) => upper.contains(e));
  }

  /// Get recommended question count for a given exam name (fallback 20)
  static int getRecommendedCount(String? exam) {
    if (exam == null) return 20;
    final upper = exam.toUpperCase();
    for (final entry in recommendedQuestionCount.entries) {
      if (upper.contains(entry.key)) return entry.value;
    }
    return 20;
  }
}
