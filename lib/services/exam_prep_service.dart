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
          .orderBy('created_at', descending: true)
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
      dateStr = DateFormat('MMM d, yyyy')
          .format(DateTime.fromMillisecondsSinceEpoch((createdAt * 1000).round()));
    } else {
      dateStr = '';
    }

    // Try progress_percent first; fallback to score/questions
    String progress;
    final pct = s['progress_percent'];
    if (pct is num) {
      progress = '${pct.round()}%';
    } else {
      final score = (s['score'] is num) ? (s['score'] as num).toDouble() : 0.0;
      final questions = (s['questions'] is List) ? (s['questions'] as List) : const [];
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
}