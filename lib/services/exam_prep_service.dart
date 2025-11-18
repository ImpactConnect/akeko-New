import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';

class ExamPrepService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> get _sessionsCol =>
      _db.collection('exam_prep').doc('sessions').collection('items');

  Future<List<Map<String, String>>> fetchRecentSessions({
    required String uid,
    int limit = 10,
  }) async {
    try {
      final qs = await _sessionsCol
          .where('user_id', isEqualTo: uid)
          .orderBy('last_updated', descending: true)
          .limit(limit)
          .get();
      return qs.docs.map((d) => _mapSessionDoc(d.data())).toList();
    } catch (_) {
      return [];
    }
  }

  Map<String, String> _mapSessionDoc(Map<String, dynamic> s) {
    final mode = s['mode']?.toString() ?? 'Exam';
    final subject = s['subject']?.toString() ?? 'Unknown Subject';

    final createdAt = s['created_at'];
    String dateStr;
    if (createdAt is Timestamp) {
      dateStr = DateFormat('MMM d, yyyy').format(createdAt.toDate());
    } else if (createdAt is num) {
      dateStr = DateFormat(
        'MMM d, yyyy',
      ).format(DateTime.fromMillisecondsSinceEpoch((createdAt * 1000).round()));
    } else {
      dateStr = '';
    }

    // Try progress_percent first; fallback to current_index/question_count then score/questions
    String progress;
    final pct = s['progress_percent'];
    if (pct is num) {
      progress = '${pct.round()}%';
    } else if (s['current_index'] is num && s['question_count'] is num) {
      final ci = (s['current_index'] as num).toDouble();
      final qc = (s['question_count'] as num).toDouble();
      final computed = qc > 0 ? ((ci / qc) * 100).clamp(0, 100).round() : 0;
      progress = '$computed%';
    } else {
      final score = (s['score'] is num) ? (s['score'] as num).toDouble() : 0.0;
      final questions = (s['questions'] is List)
          ? (s['questions'] as List)
          : const [];
      final total = questions.isNotEmpty ? questions.length : 1;
      final computed = ((score / total) * 100).clamp(0, 100).round();
      progress = '$computed%';
    }

    return {
      'exam': mode,
      'subject': subject,
      'progress': progress,
      'date': dateStr,
    };
  }

  Future<String> startSession({
    required String uid,
    required String exam,
    required String subject,
    required int questionCount,
    String mode = 'Practice',
  }) async {
    final doc = _sessionsCol.doc();
    await doc.set({
      'user_id': uid,
      'created_at': FieldValue.serverTimestamp(),
      'last_updated': FieldValue.serverTimestamp(),
      'mode': exam,
      'subject': subject,
      'question_count': questionCount,
      'status': 'in_progress',
      'progress_percent': 0,
      'current_index': 0,
    });
    return doc.id;
  }

  Future<void> completeSession({
    required String sessionId,
    required String uid,
    required int correct,
    required int total,
  }) async {
    final pct = total > 0 ? ((correct / total) * 100).round() : 0;
    await _sessionsCol.doc(sessionId).update({
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      'status': 'completed',
      'score': correct,
      'total': total,
      'progress_percent': pct,
    });
  }

  Future<void> updateProgress({
    required String sessionId,
    required String uid,
    required int currentIndex,
    required int questionCount,
  }) async {
    final pct = questionCount > 0
        ? ((currentIndex / questionCount) * 100).clamp(0, 100).round()
        : 0;
    await _sessionsCol.doc(sessionId).update({
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      'status': 'in_progress',
      'current_index': currentIndex,
      'question_count': questionCount,
      'progress_percent': pct,
    });
  }

  Future<void> saveSessionData({
    required String sessionId,
    required String uid,
    List<String>? focusAreas,
    List<Map<String, dynamic>>? questions,
  }) async {
    final payload = {
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      if (focusAreas != null) 'focus_areas': focusAreas,
      if (questions != null) 'questions': questions,
    };
    await _sessionsCol.doc(sessionId).set(payload, SetOptions(merge: true));
  }

  Future<int> getSavedIndex({required String sessionId}) async {
    final doc = await _sessionsCol.doc(sessionId).get();
    final data = doc.data();
    if (data == null) return 0;
    final idx = data['current_index'];
    if (idx is num) return idx.round();
    return 0;
  }
}