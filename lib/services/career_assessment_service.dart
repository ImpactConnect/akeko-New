import 'package:cloud_firestore/cloud_firestore.dart';

class CareerAssessmentService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> _userAssessments(String uid) =>
      _db.collection('users').doc(uid).collection('career_assessments');

  Future<String> createAssessment({required String uid}) async {
    final ref = _userAssessments(uid).doc();
    await ref.set({
      'uid': uid,
      'status': 'in_progress',
      'updatedAt': FieldValue.serverTimestamp(),
    });
    return ref.id;
  }

  Future<void> saveSection({
    required String uid,
    required String assessmentId,
    required Map<String, dynamic> data,
  }) async {
    await _userAssessments(uid).doc(assessmentId).set({
      ...data,
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  Future<void> submit({
    required String uid,
    required String assessmentId,
  }) async {
    await _userAssessments(uid).doc(assessmentId).set({
      'status': 'submitted',
      'submittedAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  Future<Map<String, dynamic>?> getAssessment({
    required String uid,
    required String assessmentId,
  }) async {
    final snap = await _userAssessments(uid).doc(assessmentId).get();
    return snap.data();
  }

  Future<void> resetAssessment({
    required String uid,
    required String assessmentId,
    required Map<String, dynamic> data,
  }) async {
    // Overwrite the document to clear previous data from other stages
    await _userAssessments(uid).doc(assessmentId).set({
      ...data,
      'status': 'in_progress',
      'updatedAt': FieldValue.serverTimestamp(),
    }); // No merge: true, so it replaces the document content
  }
}
