class PostModel {
  final String id;
  final String userId;
  final String authorName;
  final String authorRole;
  final String text;
  final String? imageUrl;
  final int likesCount;
  final int commentsCount;
  final DateTime createdAt;

  PostModel({
    required this.id,
    required this.userId,
    required this.authorName,
    required this.authorRole,
    required this.text,
    this.imageUrl,
    required this.likesCount,
    required this.commentsCount,
    required this.createdAt,
  });
}
