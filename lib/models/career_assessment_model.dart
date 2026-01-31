import 'package:cloud_firestore/cloud_firestore.dart';

class CareerAssessment {
  final String id;
  final String uid;
  final String status; // in_progress | submitted
  final Map<String, dynamic> data;
  final Timestamp? submittedAt;
  final Timestamp? updatedAt;

  CareerAssessment({
    required this.id,
    required this.uid,
    required this.status,
    required this.data,
    this.submittedAt,
    this.updatedAt,
  });

  factory CareerAssessment.fromDoc(
    String id,
    String uid,
    Map<String, dynamic> doc,
  ) {
    return CareerAssessment(
      id: id,
      uid: uid,
      status: (doc['status'] as String?) ?? 'in_progress',
      data: Map<String, dynamic>.from(doc)
        ..removeWhere(
          (k, _) => ['status', 'submittedAt', 'updatedAt', 'uid'].contains(k),
        ),
      submittedAt: doc['submittedAt'] as Timestamp?,
      updatedAt: doc['updatedAt'] as Timestamp?,
    );
  }

  Map<String, dynamic> toFirestore() {
    return {
      'uid': uid,
      'status': status,
      ...data,
      if (submittedAt != null) 'submittedAt': submittedAt,
      'updatedAt': FieldValue.serverTimestamp(),
    };
  }
}
