class ForumModel {
  final String id;
  final String title;
  final String description;
  final String category;
  final String createdBy;
  final String creatorRole;
  final String? coverImage;
  final int membersCount;
  final DateTime createdAt;

  ForumModel({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.createdBy,
    required this.creatorRole,
    this.coverImage,
    required this.membersCount,
    required this.createdAt,
  });
}
