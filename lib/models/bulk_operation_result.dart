/// Represents the result of a bulk operation
class BulkOperationResult {
  final List<String> succeededIds;
  final List<BulkOperationError> failures;
  final int totalAttempted;

  BulkOperationResult({
    required this.succeededIds,
    required this.failures,
    required this.totalAttempted,
  });

  /// Check if there are any failures
  bool get hasFailures => failures.isNotEmpty;

  /// Check if all operations succeeded
  bool get allSucceeded => failures.isEmpty && succeededIds.length == totalAttempted;

  /// Check if all operations failed
  bool get allFailed => succeededIds.isEmpty && failures.length == totalAttempted;

  /// Get success count
  int get successCount => succeededIds.length;

  /// Get failure count
  int get failureCount => failures.length;

  /// Get success rate as percentage
  double get successRate => totalAttempted > 0 ? (successCount / totalAttempted) * 100 : 0;
}

/// Represents an error in a bulk operation
class BulkOperationError {
  final String questionId;
  final String error;
  final Map<String, dynamic>? questionData;

  BulkOperationError({
    required this.questionId,
    required this.error,
    this.questionData,
  });

  @override
  String toString() => 'Question $questionId: $error';
}
