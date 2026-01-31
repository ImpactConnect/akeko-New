class MessageModel {
  final String id;
  final String senderId;
  final String receiverId;
  final String text;
  final String? mediaUrl;
  final DateTime timestamp;

  MessageModel({
    required this.id,
    required this.senderId,
    required this.receiverId,
    required this.text,
    this.mediaUrl,
    required this.timestamp,
  });
}
