import 'package:cloud_firestore/cloud_firestore.dart';

class ModerationReport {
  final String id;
  final String reporterId;
  final String reportedId;
  final String reportedType; // 'post', 'hub', 'user'
  final String reason;
  final String? description;
  final String status; // 'pending', 'resolved', 'dismissed'
  final DateTime createdAt;
  final Map<String, dynamic>? contentSnapshot;
  final String? resolvedBy;
  final DateTime? resolvedAt;
  final String? adminNotes;

  ModerationReport({
    required this.id,
    required this.reporterId,
    required this.reportedId,
    required this.reportedType,
    required this.reason,
    this.description,
    this.status = 'pending',
    required this.createdAt,
    this.contentSnapshot,
    this.resolvedBy,
    this.resolvedAt,
    this.adminNotes,
  });

  Map<String, dynamic> toMap() {
    return {
      'reporterId': reporterId,
      'reportedId': reportedId,
      'reportedType': reportedType,
      'reason': reason,
      'description': description,
      'status': status,
      'createdAt': Timestamp.fromDate(createdAt),
      'contentSnapshot': contentSnapshot,
      'resolvedBy': resolvedBy,
      'resolvedAt': resolvedAt != null ? Timestamp.fromDate(resolvedAt!) : null,
      'adminNotes': adminNotes,
    };
  }

  factory ModerationReport.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return ModerationReport(
      id: doc.id,
      reporterId: data['reporterId'] ?? '',
      reportedId: data['reportedId'] ?? '',
      reportedType: data['reportedType'] ?? 'unknown',
      reason: data['reason'] ?? 'Unknown',
      description: data['description'],
      status: data['status'] ?? 'pending',
      createdAt: (data['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now(),
      contentSnapshot: data['contentSnapshot'] as Map<String, dynamic>?,
      resolvedBy: data['resolvedBy'],
      resolvedAt: (data['resolvedAt'] as Timestamp?)?.toDate(),
      adminNotes: data['adminNotes'],
    );
  }

  ModerationReport copyWith({
    String? status,
    String? resolvedBy,
    DateTime? resolvedAt,
    String? adminNotes,
  }) {
    return ModerationReport(
      id: id,
      reporterId: reporterId,
      reportedId: reportedId,
      reportedType: reportedType,
      reason: reason,
      description: description,
      status: status ?? this.status,
      createdAt: createdAt,
      contentSnapshot: contentSnapshot,
      resolvedBy: resolvedBy ?? this.resolvedBy,
      resolvedAt: resolvedAt ?? this.resolvedAt,
      adminNotes: adminNotes ?? this.adminNotes,
    );
  }
}
