import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';
import 'package:intl/intl.dart';
import 'dart:convert';
import 'dart:io';
import 'package:path_provider/path_provider.dart';

class ExamPrepService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> get _sessionsCol =>
      _db.collection('exam_prep').doc('sessions').collection('items');

  Map<String, String> _mapSessionDoc(Map<String, dynamic> s) {
    final mode = s['mode']?.toString() ?? 'Exam';

    // Use focus_areas for a more descriptive subject name if available
    String subject = s['subject']?.toString() ?? 'Unknown Subject';
    final focusAreas = s['focus_areas'];
    if (focusAreas is List && focusAreas.isNotEmpty) {
      // Use first focus area as topic, truncate if too long
      final topic = focusAreas.first.toString();
      subject = topic.length > 30 ? '${topic.substring(0, 27)}...' : topic;
    }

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
    if (s['status']?.toString() == 'completed') {
      progress = '100%';
    } else if (pct is num) {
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
      'exam': s['exam_type']?.toString() ?? s['examType']?.toString() ?? mode,
      'subject': subject,
      'progress': progress,
      'date': dateStr,
      'mode': mode,
      'questionType':
          s['question_type']?.toString() ?? s['questionType']?.toString() ?? '',
      'year': s['year']?.toString() ?? '',
    };
  }

  // --- Offline cache helpers ---
  Future<Directory> _cacheDir() async {
    final base = await getApplicationDocumentsDirectory();
    final dir = Directory(
      '${base.path}${Platform.pathSeparator}exam_prep_cache',
    );
    if (!(await dir.exists())) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  Future<void> _saveCache(String sessionId, Map<String, dynamic> data) async {
    try {
      final dir = await _cacheDir();
      final file = File('${dir.path}${Platform.pathSeparator}$sessionId.json');
      await file.writeAsString(jsonEncode(data), flush: true);
    } catch (_) {}
  }

  Future<Map<String, dynamic>?> _loadCache(String sessionId) async {
    try {
      final dir = await _cacheDir();
      final file = File('${dir.path}${Platform.pathSeparator}$sessionId.json');
      if (await file.exists()) {
        final txt = await file.readAsString();
        final obj = jsonDecode(txt);
        if (obj is Map<String, dynamic>) return obj;
      }
    } catch (_) {}
    return null;
  }

  Future<void> _deleteCache(String sessionId) async {
    try {
      final dir = await _cacheDir();
      final file = File('${dir.path}${Platform.pathSeparator}$sessionId.json');
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {}
  }

  Future<String> startSession({
    required String uid,
    required String exam,
    required String subject,
    required int questionCount,
    String mode = 'Practice',
    String? year,
    String questionType = 'MCQ', // MCQ or Theory
  }) async {
    final doc = _sessionsCol.doc();
    final payload = {
      'user_id': uid,
      'created_at': FieldValue.serverTimestamp(),
      'last_updated': FieldValue.serverTimestamp(),
      'mode': mode, // Practice or Exam mode
      'exam_type': exam, // WAEC, JAMB, NECO, etc.
      'subject': subject,
      'question_count': questionCount,
      'question_type': questionType,
      'status': 'in_progress',
      'progress_percent': 0,
      'current_index': 0,
      if (year != null) 'year': year,
    };
    await doc.set(payload);
    // Save initial cache copy (with sessionId for convenience)
    await _saveCache(doc.id, {...payload, 'sessionId': doc.id});
    return doc.id;
  }

  Future<void> completeSession({
    required String sessionId,
    required String uid,
    required int correct,
    required int total,
  }) async {
    // Progress should reflect completion, not score. Mark as 100% on completion.
    final pct = 100;
    final payload = {
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      'status': 'completed',
      'score': correct,
      'total': total,
      'progress_percent': pct,
    };
    await _sessionsCol.doc(sessionId).update(payload);
    // Update local cache
    try {
      final snap = await _sessionsCol.doc(sessionId).get();
      final data = snap.data();
      if (data != null) {
        await _saveCache(sessionId, {...data, 'sessionId': sessionId});
      }
    } catch (_) {}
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
    final payload = {
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      'status': 'in_progress',
      'current_index': currentIndex,
      'question_count': questionCount,
      'progress_percent': pct,
    };
    await _sessionsCol.doc(sessionId).update(payload);
    // Update cache
    try {
      final snap = await _sessionsCol.doc(sessionId).get();
      final data = snap.data();
      if (data != null) {
        await _saveCache(sessionId, {...data, 'sessionId': sessionId});
      }
    } catch (_) {}
  }

  Future<void> saveSessionData({
    required String sessionId,
    required String uid,
    List<String>? focusAreas,
    List<Map<String, dynamic>>? questions,
    List<Map<String, dynamic>>? answers,
    Map<String, dynamic>? extra,
  }) async {
    final payload = {
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      if (focusAreas != null) 'focus_areas': focusAreas,
      if (questions != null) 'questions': questions,
      if (answers != null) 'answers': answers,
      if (extra != null) ...extra,
    };
    await _sessionsCol.doc(sessionId).set(payload, SetOptions(merge: true));
    // Merge into cache
    try {
      final snap = await _sessionsCol.doc(sessionId).get();
      final data = snap.data();
      if (data != null) {
        await _saveCache(sessionId, {...data, 'sessionId': sessionId});
      }
    } catch (_) {}
  }

  Future<void> saveAnalysisRequest({
    required String sessionId,
    required String uid,
    required List<Map<String, dynamic>> questionsJson,
    String? prompt,
  }) async {
    final payload = {
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      'analysis_requested_at': FieldValue.serverTimestamp(),
      'analysis_payload': questionsJson,
      if (prompt != null) 'analysis_prompt': prompt,
    };
    await _sessionsCol.doc(sessionId).set(payload, SetOptions(merge: true));
    // Update cache
    try {
      final snap = await _sessionsCol.doc(sessionId).get();
      final data = snap.data();
      if (data != null) {
        await _saveCache(sessionId, {...data, 'sessionId': sessionId});
      }
    } catch (_) {}
  }

  Future<int> getSavedIndex({required String sessionId}) async {
    final doc = await _sessionsCol.doc(sessionId).get();
    final data = doc.data();
    if (data == null) return 0;
    final idx = data['current_index'];
    if (idx is num) return idx.round();
    return 0;
  }

  Future<Map<String, dynamic>?> getSession({required String sessionId}) async {
    // Local-first: try cache, then cloud
    final cached = await _loadCache(sessionId);
    if (cached != null) return cached;
    try {
      final doc = await _sessionsCol.doc(sessionId).get();
      final data = doc.data();
      if (data != null) {
        await _saveCache(sessionId, {...data, 'sessionId': sessionId});
      }
      return data;
    } catch (_) {
      return null;
    }
  }

  Future<Map<String, dynamic>?> getLatestSessionForUser({
    required String uid,
    String? subject,
  }) async {
    try {
      // Fetch a few recent sessions, and optionally pick the first matching subject
      final qs = await _sessionsCol
          .where('user_id', isEqualTo: uid)
          .orderBy('last_updated', descending: true)
          .limit(5)
          .get();
      if (qs.docs.isEmpty) return null;
      if (subject != null && subject.isNotEmpty) {
        for (final d in qs.docs) {
          final data = d.data();
          if (data['subject']?.toString() == subject) {
            return {...data, 'sessionId': d.id};
          }
        }
      }
      final d = qs.docs.first;
      final data = d.data();
      return {...data, 'sessionId': d.id};
    } catch (_) {
      return null;
    }
  }

  Future<void> saveAnalysisResult({
    required String sessionId,
    required String uid,
    required Map<String, dynamic> analysis,
  }) async {
    await _sessionsCol.doc(sessionId).set({
      'user_id': uid,
      'last_updated': FieldValue.serverTimestamp(),
      'analysis_result': analysis,
    }, SetOptions(merge: true));
    // Update cache
    try {
      final snap = await _sessionsCol.doc(sessionId).get();
      final data = snap.data();
      if (data != null) {
        await _saveCache(sessionId, {...data, 'sessionId': sessionId});
      }
    } catch (_) {}
  }

  Future<Map<String, dynamic>?> getAnalysisResult({
    required String sessionId,
  }) async {
    try {
      final doc = await _sessionsCol.doc(sessionId).get();
      final data = doc.data();
      if (data == null) return null;
      final res = data['analysis_result'];
      return res is Map<String, dynamic> ? res : null;
    } catch (_) {
      return null;
    }
  }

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
      return qs.docs.map((d) {
        final data = d.data();
        final mapped = _mapSessionDoc(data);
        return {
          ...mapped,
          'status': data['status']?.toString() ?? 'in_progress',
          'sessionId': d.id,
        };
      }).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> deleteSession({required String sessionId}) async {
    await _sessionsCol.doc(sessionId).delete();
    await _deleteCache(sessionId);
  }

  Future<Map<String, dynamic>> fetchExamQuestions({
    required String examType,
    required String subject,
    String? year,
    String? questionType, // 'MCQ' or 'Theory'
    int limit = 20,
  }) async {
    try {
      final func = FirebaseFunctions.instance.httpsCallable(
        'fetchExamQuestions',
      );
      final result = await func.call({
        'exam_type': examType,
        'subject': subject,
        'year': year,
        'type': questionType, // Pass to Cloud Function
        'limit': limit,
      });
      return Map<String, dynamic>.from(result.data);
    } catch (e) {
      throw Exception('Failed to fetch questions: $e');
    }
  }

  // ============= Subject & Exam Config Management =============

  /// Get all configured exam types (e.g., JAMB, WAEC, NECO)
  Future<List<String>> getExamTypes() async {
    try {
      final snapshot = await _db.collection('exam_config').get();
      final types = snapshot.docs.map((doc) => doc.id).toList()..sort();
      debugPrint(
        '[ExamPrepService] Fetched ${types.length} exam types: $types',
      );
      return types;
    } catch (e) {
      debugPrint('[ExamPrepService] Error fetching exam types: $e');
      // Return defaults if no config exists yet
      return ['JAMB', 'WAEC', 'NECO', 'POST-UTME'];
    }
  }

  /// Get subjects for a specific exam type
  Future<List<String>> getSubjectsForExam(String examType) async {
    try {
      final doc = await _db.collection('exam_config').doc(examType).get();
      if (!doc.exists) return [];
      final data = doc.data();
      if (data == null || data['subjects'] == null) return [];
      final subjects = data['subjects'];
      if (subjects is List) {
        return subjects.map((s) => s.toString()).toList()..sort();
      }
      return [];
    } catch (e) {
      return [];
    }
  }

  /// Add a new subject for an exam type
  Future<void> addSubject(String examType, String subject) async {
    final docRef = _db.collection('exam_config').doc(examType);
    final doc = await docRef.get();

    List<String> subjects = [];
    if (doc.exists && doc.data() != null) {
      final existing = doc.data()!['subjects'];
      if (existing is List) {
        subjects = existing.map((s) => s.toString()).toList();
      }
    }

    // Add if not already exists
    if (!subjects.contains(subject)) {
      subjects.add(subject);
      subjects.sort();
    }

    await docRef.set({
      'subjects': subjects,
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  /// Delete a subject from an exam type
  Future<void> deleteSubject(String examType, String subject) async {
    final docRef = _db.collection('exam_config').doc(examType);
    final doc = await docRef.get();

    if (!doc.exists || doc.data() == null) return;

    final existing = doc.data()!['subjects'];
    if (existing is! List) return;

    final subjects = existing.map((s) => s.toString()).toList();
    subjects.remove(subject);

    // CASCADE DELETE: Delete all questions for this subject
    try {
      final questionsSnapshot = await _db
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .get();

      // Delete all question documents in batches
      final batch = _db.batch();
      int count = 0;
      for (final doc in questionsSnapshot.docs) {
        batch.delete(doc.reference);
        count++;
        
        // Firestore batch limit is 500 operations
        if (count >= 500) {
          await batch.commit();
          count = 0;
        }
      }
      
      // Commit remaining deletions
      if (count > 0) {
        await batch.commit();
      }

      debugPrint('[ExamPrepService] Deleted ${questionsSnapshot.docs.length} questions for $examType/$subject');
    } catch (e) {
      debugPrint('[ExamPrepService] Error deleting questions: $e');
      // Continue with subject deletion even if question deletion fails
    }

    await docRef.update({
      'subjects': subjects,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Create a new exam type
  Future<void> createExamType(String examType) async {
    final docRef = _db.collection('exam_config').doc(examType);
    final doc = await docRef.get();
    if (doc.exists) return; // Already exists

    await docRef.set({
      'subjects': [],
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Get available years for a subject/exam type
  Future<List<String>> getAvailableYears(
    String examType,
    String subject,
  ) async {
    try {
      final func = FirebaseFunctions.instance.httpsCallable(
        'getAvailableYears',
      );
      final result = await func.call({
        'exam_type': examType,
        'subject': subject,
      });

      final data = result.data;
      if (data is Map && data['years'] is List) {
        return (data['years'] as List).map((e) => e.toString()).toList();
      }
      return [];
    } catch (e) {
      print('Error fetching years: $e');
      // Fallback to recent years if fetch fails
      final currentYear = DateTime.now().year;
      return List.generate(5, (i) => (currentYear - i).toString());
    }
  }
}
