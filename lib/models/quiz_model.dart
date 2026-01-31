class QuizModel {
  final String id;
  final String subject;
  final String topic;
  final String question;
  final List<String> options;
  final String correctOption;
  final String difficulty;
  final String createdBy;

  QuizModel({
    required this.id,
    required this.subject,
    required this.topic,
    required this.question,
    required this.options,
    required this.correctOption,
    required this.difficulty,
    required this.createdBy,
  });
}
