import 'package:cloud_firestore/cloud_firestore.dart';

/// Represents an audit log entry for tracking admin actions
class AuditLogEntry {
  final String id;
  final String userId;
  final String userEmail;
  final String action; // 'create', 'update', 'delete', 'bulk_delete', etc.
  final String resourceType; // 'question', 'template', 'subject', 'exam_type'
  final String resourceId;
  final String? examType;
  final String? subject;
  final Map<String, dynamic>? changedFields;
  final Map<String, dynamic>? metadata;
  final DateTime timestamp;
  final String? ipAddress;
  final String? userAgent;

  AuditLogEntry({
    required this.id,
    required this.userId,
    required this.userEmail,
    required this.action,
    required this.resourceType,
    required this.resourceId,
    this.examType,
    this.subject,
    this.changedFields,
    this.metadata,
    required this.timestamp,
    this.ipAddress,
    this.userAgent,
  });

  /// Create from Firestore document
  factory AuditLogEntry.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return AuditLogEntry(
      id: doc.id,
      userId: data['user_id'] ?? '',
      userEmail: data['user_email'] ?? '',
      action: data['action'] ?? '',
      resourceType: data['resource_type'] ?? '',
      resourceId: data['resource_id'] ?? '',
      examType: data['exam_type'],
      subject: data['subject'],
      changedFields: data['changed_fields'] as Map<String, dynamic>?,
      metadata: data['metadata'] as Map<String, dynamic>?,
      timestamp: (data['timestamp'] as Timestamp).toDate(),
      ipAddress: data['ip_address'],
      userAgent: data['user_agent'],
    );
  }

  /// Convert to Firestore document
  Map<String, dynamic> toFirestore() {
    return {
      'user_id': userId,
      'user_email': userEmail,
      'action': action,
      'resource_type': resourceType,
      'resource_id': resourceId,
      if (examType != null) 'exam_type': examType,
      if (subject != null) 'subject': subject,
      if (changedFields != null) 'changed_fields': changedFields,
      if (metadata != null) 'metadata': metadata,
      'timestamp': Timestamp.fromDate(timestamp),
      if (ipAddress != null) 'ip_address': ipAddress,
      if (userAgent != null) 'user_agent': userAgent,
    };
  }

  /// Generate human-readable description of the action
  String getHumanReadableDescription() {
    final resourceName = _getResourceName();
    
    switch (action) {
      case 'create':
        return 'Created $resourceName';
      case 'update':
        if (changedFields != null && changedFields!.isNotEmpty) {
          final fields = changedFields!.keys.join(', ');
          return 'Updated $resourceName (changed: $fields)';
        }
        return 'Updated $resourceName';
      case 'delete':
        return 'Deleted $resourceName';
      case 'bulk_delete':
        final count = metadata?['count'] ?? 'multiple';
        return 'Bulk deleted $count ${resourceType}s';
      case 'bulk_update':
        final count = metadata?['count'] ?? 'multiple';
        return 'Bulk updated $count ${resourceType}s';
      case 'bulk_move':
        final count = metadata?['count'] ?? 'multiple';
        return 'Bulk moved $count ${resourceType}s';
      case 'publish':
        return 'Published $resourceName';
      case 'unpublish':
        return 'Unpublished $resourceName';
      case 'login':
        return 'Logged in';
      case 'logout':
        return 'Logged out';
      default:
        return 'Performed $action on $resourceName';
    }
  }

  String _getResourceName() {
    if (examType != null && subject != null) {
      return '$resourceType ($examType - $subject)';
    } else if (examType != null) {
      return '$resourceType ($examType)';
    }
    return resourceType;
  }
}
