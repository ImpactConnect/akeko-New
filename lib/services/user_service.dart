import 'package:cloud_firestore/cloud_firestore.dart';

class UserService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> get _users =>
      _db.collection('users');

  Future<void> upsertUser({
    required String uid,
    required Map<String, dynamic> data,
  }) async {
    final payload = {
      ...data,
      'uid': uid,
      'updatedAt': FieldValue.serverTimestamp(),
    };
    await _users.doc(uid).set(payload, SetOptions(merge: true));
  }

  Future<Map<String, dynamic>?> fetchUser(String uid) async {
    final doc = await _users.doc(uid).get();
    if (!doc.exists) return null;
    return doc.data();
  }
}
