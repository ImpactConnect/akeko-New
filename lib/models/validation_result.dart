/// Represents the result of a validation operation
class ValidationResult {
  final bool isValid;
  final List<ValidationError> errors;
  final List<ValidationWarning> warnings;

  ValidationResult({
    required this.isValid,
    this.errors = const [],
    this.warnings = const [],
  });

  /// Create a successful validation result
  factory ValidationResult.success({List<ValidationWarning> warnings = const []}) {
    return ValidationResult(
      isValid: true,
      errors: [],
      warnings: warnings,
    );
  }

  /// Create a failed validation result
  factory ValidationResult.failure(List<ValidationError> errors, {List<ValidationWarning> warnings = const []}) {
    return ValidationResult(
      isValid: false,
      errors: errors,
      warnings: warnings,
    );
  }

  /// Check if there are any errors
  bool get hasErrors => errors.isNotEmpty;

  /// Check if there are any warnings
  bool get hasWarnings => warnings.isNotEmpty;
}

/// Represents a validation error
class ValidationError {
  final String field;
  final String message;
  final String? suggestion;

  ValidationError({
    required this.field,
    required this.message,
    this.suggestion,
  });

  @override
  String toString() {
    if (suggestion != null) {
      return '$field: $message\nSuggestion: $suggestion';
    }
    return '$field: $message';
  }
}

/// Represents a validation warning (non-blocking)
class ValidationWarning {
  final String field;
  final String message;

  ValidationWarning({
    required this.field,
    required this.message,
  });

  @override
  String toString() => '$field: $message';
}
