import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

class ScholarshipService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  DocumentReference<Map<String, dynamic>> _oppRef(String id) =>
      _db.collection('opportunities').doc(id);

  DocumentReference<Map<String, dynamic>> _likeRef({
    required String opportunityId,
    required String uid,
  }) => _oppRef(opportunityId).collection('likes').doc(uid);

  Future<void> incrementView({required String opportunityId}) async {
    try {
      await _oppRef(
        opportunityId,
      ).update({'viewCount': FieldValue.increment(1)});
    } catch (_) {
      // ignore; view increment is best-effort
    }
  }

  Future<bool> isLiked({
    required String opportunityId,
    required String uid,
  }) async {
    final snap = await _likeRef(opportunityId: opportunityId, uid: uid).get();
    return snap.exists;
  }

  Future<void> toggleLike({required String opportunityId}) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      throw Exception('Sign in required');
    }
    final likeDoc = _likeRef(opportunityId: opportunityId, uid: uid);
    final exists = (await likeDoc.get()).exists;
    if (exists) {
      await likeDoc.delete();
    } else {
      await likeDoc.set({'uid': uid, 'likedAt': FieldValue.serverTimestamp()});
    }
  }

  Future<void> saveOpportunity({
    required String opportunityId,
    required Map<String, dynamic> data,
  }) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      throw Exception('Sign in required');
    }
    final ref = _db
        .collection('users')
        .doc(uid)
        .collection('saved_opportunities')
        .doc(opportunityId);
    await ref.set({
      'opportunityId': opportunityId,
      'savedAt': FieldValue.serverTimestamp(),
      'title': data['title'],
      'organization': data['organization'] ?? data['institution'],
      'deadline': data['deadline'],
      'applicationLink': data['applicationLink'],
      'thumbnailUrl': data['thumbnailUrl'],
    });
  }

  Future<void> repostToTimeline({
    required String opportunityId,
    required Map<String, dynamic> data,
  }) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      throw Exception('Sign in required');
    }
    String role = 'student';
    try {
      final userSnap = await _db.collection('users').doc(uid).get();
      role = userSnap.data()?['role'] ?? role;
    } catch (_) {}
    await _db.collection('posts').add({
      'authorId': uid,
      'authorName': FirebaseAuth.instance.currentUser?.displayName ?? 'User',
      'authorRole': role,
      'type': 'opportunity',
      'text': data['title'] ?? '',
      'imageUrl': data['thumbnailUrl'],
      'link': data['applicationLink'] ?? '',
      'createdAt': FieldValue.serverTimestamp(),
      'likeCount': 0,
      'commentCount': 0,
      'repostCount': 0,
      'visibility': 'public',
      'opportunityId': opportunityId,
      'opportunityOrg': data['organization'] ?? data['institution'],
    });
  }
}
