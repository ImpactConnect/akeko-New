class ClassroomModel {
  final String id;
  final String tutorId;
  final String title;
  final String description;
  final String subject;
  final String? coverImage;
  final bool isPublic;
  final int studentCount;
  final DateTime createdAt;

  ClassroomModel({
    required this.id,
    required this.tutorId,
    required this.title,
    required this.description,
    required this.subject,
    this.coverImage,
    required this.isPublic,
    required this.studentCount,
    required this.createdAt,
  });
}
