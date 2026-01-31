import 'package:cloud_firestore/cloud_firestore.dart';

class ResumeMessage {
  final String role; // 'user' | 'assistant'
  final String type; // 'text' | 'section_list' | 'section_content' | 'action_buttons'
  final String content;
  final Map<String, dynamic>? metadata;
  final DateTime createdAt;

  ResumeMessage({
    required this.role,
    required this.type,
    required this.content,
    this.metadata,
    required this.createdAt,
  });

  factory ResumeMessage.fromFirestore(Map<String, dynamic> data) {
    return ResumeMessage(
      role: data['role'] ?? 'assistant',
      type: data['type'] ?? 'text',
      content: data['content'] ?? '',
      metadata: data['metadata'] as Map<String, dynamic>?,
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'role': role,
      'type': type,
      'content': content,
      if (metadata != null) 'metadata': metadata,
      'createdAt': FieldValue.serverTimestamp(),
    };
  }
}
