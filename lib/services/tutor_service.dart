import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;
import '../utils/constants.dart';

/**
 * TutorService
 * Centralized service layer for AI Tutor session management,
 * message streaming, cascade deletion, and AI tutor HTTP queries.
 */
class TutorService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  /// Create a new tutor session
  Future<String> createSession({
    required String uid,
    required String subject,
    required String level,
    String? topic,
    String mode = 'area_selection',
  }) async {
    final ref = _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc();

    await ref.set({
      'sessionId': ref.id,
      'subject': subject,
      'level': level,
      'topic': topic ?? '',
      'mode': mode,
      'created_at': FieldValue.serverTimestamp(),
      'last_accessed': FieldValue.serverTimestamp(),
    });
    return ref.id;
  }

  /// Stream messages for a session ordered by timestamp
  Stream<List<Map<String, dynamic>>> messagesStream(String uid, String sessionId) {
    return _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(sessionId)
        .collection('messages')
        .orderBy('timestamp', descending: false)
        .snapshots()
        .map((snap) => snap.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList());
  }

  /// Add a message to a session sub-collection
  Future<DocumentReference<Map<String, dynamic>>> addMessage(
    String uid,
    String sessionId,
    Map<String, dynamic> messageData,
  ) async {
    final messagesRef = _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(sessionId)
        .collection('messages');

    return await messagesRef.add({
      ...messageData,
      'timestamp': FieldValue.serverTimestamp(),
    });
  }

  /// Delete session + all sub-collection messages (Cascade Delete - Task 3.7)
  Future<void> deleteSession(String uid, String sessionId) async {
    final sessionRef = _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(sessionId);

    // Batch-delete messages sub-collection in chunks of 100
    bool hasMore = true;
    while (hasMore) {
      final snap = await sessionRef.collection('messages').limit(100).get();
      if (snap.docs.isEmpty) {
        hasMore = false;
        break;
      }
      final batch = _db.batch();
      for (final doc in snap.docs) {
        batch.delete(doc.reference);
      }
      await batch.commit();
    }

    // Delete parent session document
    await sessionRef.delete();
  }

  /// Fetch recent tutor sessions
  Future<List<Map<String, dynamic>>> getRecentSessions(String uid, {int limit = 20}) async {
    final snap = await _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .orderBy('last_accessed', descending: true)
        .limit(limit)
        .get();

    return snap.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList();
  }

  /// Send message to AI tutor HTTP endpoint
  Future<Map<String, dynamic>> sendTutorMessage({
    required String uid,
    required String sessionId,
    required String text,
    required String stage,
    String? subject,
    String? level,
    String? topic,
    String? language,
  }) async {
    final url = Uri.parse('${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}');
    final response = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'uid': uid,
        'sessionId': sessionId,
        'text': text,
        'stage': stage,
        'subject': subject ?? 'General',
        'level': level ?? 'SS2',
        'topic': topic ?? '',
        'language': language ?? 'en-US',
      }),
    ).timeout(const Duration(seconds: 45));

    if (response.statusCode == 200) {
      return jsonDecode(response.body) as Map<String, dynamic>;
    } else {
      throw Exception('Tutor service HTTP error: ${response.statusCode}');
    }
  }
}
