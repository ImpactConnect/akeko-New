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

  static List<String> inferTargetSegmentsForBoard(String examType) {
    final up = examType.trim().toUpperCase();
    const jss = ['BECE', 'JSCE', 'JUNIOR'];
    const higher = [
      'UNIVERSITY',
      'POSTGRADUATE',
      'IELTS',
      'GRE',
      'GMAT',
      'ICAN',
      'PROFESSIONAL',
    ];
    const ss = ['JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'NABTEB', 'IJMB', 'JUPEB'];
    if (jss.any((b) => up == b || up.contains(b))) return ['jss'];
    if (higher.any((b) => up == b || up.contains(b))) return ['higher_ed'];
    if (ss.any((b) => up == b || up.contains(b))) return ['ss'];
    return ['jss', 'ss', 'higher_ed'];
  }

  /// Fetch raw `exam_config` document map including `subjects`, `subjectMeta`, `targetSegments`, and `isActive`
  Future<Map<String, Map<String, dynamic>>> getExamConfigDetails() async {
    try {
      final snapshot = await _db.collection('exam_config').get();
      final result = <String, Map<String, dynamic>>{};
      for (final doc in snapshot.docs) {
        result[doc.id] = doc.data();
      }
      return result;
    } catch (e) {
      debugPrint('[ExamPrepService] Error fetching exam_config details: $e');
      return {};
    }
  }

  /// Get all configured exam types (e.g., JAMB, WAEC, NECO)
  Future<List<String>> getExamTypes({String? forSegment, bool onlyActiveWithQuestions = false}) async {
    try {
      final snapshot = await _db.collection('exam_config').get();
      final types = <String>[];
      for (final doc in snapshot.docs) {
        final data = doc.data();
        if (onlyActiveWithQuestions && data['isActive'] == false) continue;

        if (forSegment != null && forSegment.isNotEmpty) {
          final rawSegs = data['targetSegments'];
          final segs = rawSegs is List && rawSegs.isNotEmpty
              ? rawSegs.map((s) => s.toString().toLowerCase()).toList()
              : inferTargetSegmentsForBoard(doc.id);
          if (!segs.contains('all') && !segs.contains(forSegment.toLowerCase())) {
            continue;
          }
        }

        if (onlyActiveWithQuestions) {
          final subs = (data['subjects'] is List)
              ? (data['subjects'] as List).map((e) => e.toString()).toList()
              : <String>[];
          if (subs.isEmpty) continue;
        }

        types.add(doc.id);
      }
      types.sort();
      return types;
    } catch (e) {
      debugPrint('[ExamPrepService] Error fetching exam types: $e');
      return ['JAMB', 'WAEC', 'NECO', 'POST-UTME'];
    }
  }

  /// Get per-subject metadata map (`subjectMeta`) for an exam type
  Future<Map<String, Map<String, dynamic>>> getSubjectMetadataForExam(String examType) async {
    try {
      final doc = await _db.collection('exam_config').doc(examType).get();
      if (!doc.exists) return {};
      final rawMeta = doc.data()?['subjectMeta'];
      if (rawMeta is! Map) return {};
      final out = <String, Map<String, dynamic>>{};
      rawMeta.forEach((key, value) {
        if (value is Map) {
          out[key.toString()] = Map<String, dynamic>.from(value);
        }
      });
      return out;
    } catch (_) {
      return {};
    }
  }

  /// Get subjects for a specific exam type.
  /// When [hideEmptyForStudents] is true, subjects explicitly recorded in `subjectMeta` with `totalCount == 0` are hidden.
  Future<List<String>> getSubjectsForExam(
    String examType, {
    bool hideEmptyForStudents = false,
  }) async {
    try {
      final doc = await _db.collection('exam_config').doc(examType).get();
      if (!doc.exists) return [];
      final data = doc.data();
      if (data == null || data['subjects'] == null) return [];
      final subjects = data['subjects'];
      if (subjects is! List) return [];

      final rawMeta = data['subjectMeta'] is Map
          ? Map<String, dynamic>.from(data['subjectMeta'] as Map)
          : <String, dynamic>{};

      final list = subjects
          .map((s) => s.toString().trim())
          .where((s) => s.isNotEmpty)
          .where((s) {
            if (!hideEmptyForStudents) return true;
            final m = rawMeta[s];
            if (m is Map && m.containsKey('totalCount')) {
              final total = (m['totalCount'] as num?)?.toInt() ?? 0;
              return total > 0;
            }
            // If subjectMeta hasn't been synced yet for this subject, keep visible for backward compatibility
            return true;
          })
          .toList()
        ..sort();
      return list;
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

  /// Delete a subject from an exam type (cleanly removes questions, passages, stimuli, and subjectMeta)
  Future<void> deleteSubject(String examType, String subject) async {
    // 1. Prefer server-side cascade deletion via manageExamBankAdmin
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('manageExamBankAdmin');
      await callable.call({
        'action': 'delete_subject_clean',
        'exam_type': examType,
        'subject': subject,
      });
      return;
    } catch (e) {
      debugPrint('[ExamPrepService] Server cascade delete fallback to client batch: $e');
    }

    // 2. Resilient client fallback with properly re-instantiated WriteBatches
    final docRef = _db.collection('exam_config').doc(examType);
    final doc = await docRef.get();
    if (!doc.exists || doc.data() == null) return;

    final data = doc.data()!;
    final existing = data['subjects'];
    final subjects = existing is List
        ? existing.map((s) => s.toString()).toList()
        : <String>[];
    subjects.remove(subject);

    Future<void> deleteColInBatches(CollectionReference<Map<String, dynamic>> col) async {
      final snap = await col.get();
      var batch = _db.batch();
      int ops = 0;
      for (final d in snap.docs) {
        batch.delete(d.reference);
        ops++;
        if (ops >= 400) {
          await batch.commit();
          batch = _db.batch();
          ops = 0;
        }
      }
      if (ops > 0) {
        await batch.commit();
      }
    }

    try {
      final subjectCol = _db.collection('past_questions').doc(examType).collection(subject);
      await deleteColInBatches(subjectCol.doc('passages').collection('all_passages'));
      await deleteColInBatches(subjectCol.doc('stimuli').collection('items'));
      await deleteColInBatches(subjectCol);
    } catch (e) {
      debugPrint('[ExamPrepService] Error deleting subject subcollections: $e');
    }

    final nextMeta = data['subjectMeta'] is Map
        ? Map<String, dynamic>.from(data['subjectMeta'] as Map)
        : <String, dynamic>{};
    nextMeta.remove(subject);

    await docRef.update({
      'subjects': subjects,
      'subjectMeta': nextMeta,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Create a new exam type with optional segment targeting (`['jss']`, `['ss']`, `['higher_ed']`)
  Future<void> createExamType(String examType, {List<String>? targetSegments}) async {
    final docRef = _db.collection('exam_config').doc(examType);
    final doc = await docRef.get();
    final segments = (targetSegments != null && targetSegments.isNotEmpty)
        ? targetSegments
        : inferTargetSegmentsForBoard(examType);
    if (doc.exists) {
      await docRef.set({
        'targetSegments': segments,
        'isActive': true,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      return;
    }

    await docRef.set({
      'subjects': [],
      'subjectMeta': {},
      'targetSegments': segments,
      'isActive': true,
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Update an exam board's target student stages and visibility (`isActive`).
  Future<void> updateExamBoardSettings(
    String examType, {
    required List<String> targetSegments,
    required bool isActive,
  }) async {
    await _db.collection('exam_config').doc(examType).set({
      'targetSegments': targetSegments,
      'isActive': isActive,
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  /// Delete an entire exam board from exam_config (and all its subjects/questions via manageExamBankAdmin).
  Future<void> deleteExamBoard(String examType) async {
    final subjects = await getSubjectsForExam(examType);
    for (final sub in subjects) {
      await deleteSubject(examType, sub);
    }
    await _db.collection('exam_config').doc(examType).delete();
  }

  /// Rename a subject (migrates questions, stimuli, passages, and exam_config metadata).
  Future<int> renameSubject(
    String examType,
    String oldSubject,
    String newSubject,
  ) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable(
          'manageExamBankAdmin',
          options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
        )
        .call({
      'action': 'rename_subject',
      'exam_type': examType,
      'old_subject': oldSubject,
      'new_subject': newSubject,
    });
    return ((res.data as Map?)?['movedQuestions'] as num?)?.toInt() ?? 0;
  }

  /// Save or update a single question on the server (computes hashes, maintains stimuli & subjectMeta).
  Future<Map<String, dynamic>> saveQuestionViaServer({
    required String examType,
    required String subject,
    String? docId,
    required Map<String, dynamic> question,
    bool allowDuplicateNumber = false,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'save_question',
      'exam_type': examType,
      'subject': subject,
      if (docId != null) 'doc_id': docId,
      'question': question,
      'allow_duplicate_number': allowDuplicateNumber,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Delete one or more questions on the server (maintains stimuli links & subjectMeta).
  Future<int> deleteQuestionsViaServer({
    required String examType,
    required String subject,
    required List<String> docIds,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'delete_questions',
      'exam_type': examType,
      'subject': subject,
      'doc_ids': docIds,
    });
    return ((res.data as Map?)?['deletedCount'] as num?)?.toInt() ?? 0;
  }

  /// Bulk update year, topic, or difficulty on selected questions via server.
  Future<int> bulkUpdateQuestionsViaServer({
    required String examType,
    required String subject,
    required List<String> docIds,
    required Map<String, dynamic> patch,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'bulk_update_questions',
      'exam_type': examType,
      'subject': subject,
      'doc_ids': docIds,
      'patch': patch,
    });
    return ((res.data as Map?)?['updatedCount'] as num?)?.toInt() ?? 0;
  }

  /// Link selected questions into an existing or newly created Shared Exhibit chain.
  Future<Map<String, dynamic>> linkChainViaServer({
    required String examType,
    required String subject,
    required List<String> docIds,
    String? stimulusId,
    Map<String, dynamic>? newStimulus,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'link_chain',
      'exam_type': examType,
      'subject': subject,
      'doc_ids': docIds,
      if (stimulusId != null && stimulusId.isNotEmpty) 'stimulus_id': stimulusId,
      if (newStimulus != null) 'stimulus': newStimulus,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Unlink selected questions from their Shared Exhibit chain.
  Future<int> unlinkChainViaServer({
    required String examType,
    required String subject,
    required List<String> docIds,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'unlink_chain',
      'exam_type': examType,
      'subject': subject,
      'doc_ids': docIds,
    });
    return ((res.data as Map?)?['unlinkedCount'] as num?)?.toInt() ?? 0;
  }

  /// Reorder questions within a Shared Exhibit chain.
  Future<int> reorderChainViaServer({
    required String examType,
    required String subject,
    required String stimulusId,
    required List<String> orderedDocIds,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'reorder_chain',
      'exam_type': examType,
      'subject': subject,
      'stimulus_id': stimulusId,
      'ordered_doc_ids': orderedDocIds,
    });
    return ((res.data as Map?)?['reorderedCount'] as num?)?.toInt() ?? 0;
  }

  /// Compact (1..N) or shift (+/- delta) question numbers for a year/type while keeping stimuli synced.
  Future<int> renumberQuestionsViaServer({
    required String examType,
    required String subject,
    required String year,
    required String questionType,
    String mode = 'compact',
    int delta = 0,
    List<String>? docIds,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'renumber_questions',
      'exam_type': examType,
      'subject': subject,
      'year': year,
      'question_type': questionType,
      'mode': mode,
      'delta': delta,
      if (docIds != null && docIds.isNotEmpty) 'doc_ids': docIds,
    });
    return ((res.data as Map?)?['updatedCount'] as num?)?.toInt() ?? 0;
  }

  /// Move selected questions (and referenced stimuli) to another Exam Board / Subject.
  Future<int> moveQuestionsSubjectViaServer({
    required String examType,
    required String subject,
    required String targetExamType,
    required String targetSubject,
    required List<String> docIds,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable(
          'manageExamBankAdmin',
          options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
        )
        .call({
      'action': 'move_questions_subject',
      'exam_type': examType,
      'subject': subject,
      'target_exam_type': targetExamType,
      'target_subject': targetSubject,
      'doc_ids': docIds,
    });
    return ((res.data as Map?)?['movedCount'] as num?)?.toInt() ?? 0;
  }

  /// Batch AI Pre-Resolve & Verify up to 25 selected MCQs with full chain/diagram context.
  Future<Map<String, dynamic>> batchAiVerifyViaServer({
    required String examType,
    required String subject,
    required List<String> docIds,
    bool forceRefresh = false,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable(
          'manageExamBankAdmin',
          options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
        )
        .call({
      'action': 'batch_ai_verify',
      'exam_type': examType,
      'subject': subject,
      'doc_ids': docIds,
      'force_refresh': forceRefresh,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Clear cached AI answers (and optionally pinned answers) on selected questions.
  Future<int> clearAiCacheViaServer({
    required String examType,
    required String subject,
    required List<String> docIds,
    bool clearPinned = false,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'clear_ai_cache',
      'exam_type': examType,
      'subject': subject,
      'doc_ids': docIds,
      'clear_pinned': clearPinned,
    });
    return ((res.data as Map?)?['clearedCount'] as num?)?.toInt() ?? 0;
  }

  /// Export questions & referenced stimuli as canonical Akeko+ Exam Pack JSON v2.0.
  Future<Map<String, dynamic>> exportPackV2ViaServer({
    required String examType,
    required String subject,
    String? year,
    List<String>? docIds,
  }) async {
    final res = await FirebaseFunctions.instance
        .httpsCallable('manageExamBankAdmin')
        .call({
      'action': 'export_pack_v2',
      'exam_type': examType,
      'subject': subject,
      if (year != null && year.isNotEmpty) 'year': year,
      if (docIds != null && docIds.isNotEmpty) 'doc_ids': docIds,
    });
    return Map<String, dynamic>.from((res.data as Map)['pack'] as Map);
  }

  /// Get available years for a subject/exam type in O(1) via exam_config.subjectMeta or getAvailableYears CF
  Future<List<String>> getAvailableYears(
    String examType,
    String subject,
  ) async {
    try {
      final cfgDoc = await _db.collection('exam_config').doc(examType).get();
      if (cfgDoc.exists) {
        final meta = cfgDoc.data()?['subjectMeta'];
        if (meta is Map && meta[subject] is Map) {
          final yearsRaw = (meta[subject] as Map)['years'];
          if (yearsRaw is List) {
            return yearsRaw.map((e) => e.toString()).toList();
          }
        }
      }
    } catch (_) {}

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
      debugPrint('Error fetching years: $e');
      return [];
    }
  }
}
