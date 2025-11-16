import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_functions/cloud_functions.dart';

import '../utils/constants.dart';

class AICareerService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  Future<String?> _idToken() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return null;
    try {
      return await user.getIdToken();
    } catch (_) {
      return null;
    }
  }

  // Callable Cloud Functions for Career Advisor
  HttpsCallable _callable(String name) =>
      FirebaseFunctions.instance.httpsCallable(name);

  Future<List<Map<String, dynamic>>> fetchShortlist({
    required String uid,
    required String assessmentId,
    bool force = false,
  }) async {
    // Prefer session-specific shortlist under the assessment
    final sessionsCol = _db
        .collection('users')
        .doc(uid)
        .collection('career_assessments')
        .doc(assessmentId)
        .collection('shortlist_sessions');
    bool hadSession = false;
    if (!force) {
      try {
        final qs = await sessionsCol
            .orderBy('generated_at', descending: true)
            .limit(1)
            .get();
        if (qs.docs.isNotEmpty) {
          hadSession = true;
          final data = qs.docs.first.data();
          final parsed = _parseShortlistData(data);
          if (parsed.isNotEmpty) return parsed;
        }
      } catch (_) {
        // Ignore and proceed to generate/fallback
      }
    }

    // Call Callable Function to generate shortlist (include assessmentId)
    await _callable('generateShortlist').call({
      'userId': uid,
      'assessmentId': assessmentId,
      'force': force || !hadSession,
    });

    // Read shortlist from session collection first
    try {
      final qs = await sessionsCol
          .orderBy('generated_at', descending: true)
          .limit(1)
          .get();
      if (qs.docs.isNotEmpty) {
        return _parseShortlistData(qs.docs.first.data());
      }
    } catch (_) {
      // Fall through to global cache
    }
    // Fallback to global doc (used only if session read fails or none created)
    try {
      final ref = _db
          .collection('users')
          .doc(uid)
          .collection('career_recommendations')
          .doc('shortlist');
      final snap = await ref.get();
      final data = snap.data() ?? {};
      return _parseShortlistData(data);
    } catch (_) {
      return [];
    }
  }

  Future<Map<String, dynamic>?> fetchCareerDetail({
    required String uid,
    required String assessmentId,
    required String careerTitle,
    bool force = false,
  }) async {
    // Cache check: latest report with this careerTitle (new path)
    final reports = _db
        .collection('users')
        .doc(uid)
        .collection('career_reports');
    Query<Map<String, dynamic>> q = reports
        .where('career_title', isEqualTo: careerTitle)
        .orderBy('generated_at', descending: true)
        .limit(1);
    Map<String, dynamic>? cached;
    String? cachedId;
    if (!force) {
      final qs = await q.get();
      if (qs.docs.isNotEmpty) {
        cached = qs.docs.first.data();
        cachedId = qs.docs.first.id;
      }
    }
    if (cached != null &&
        (cached['detail_json'] is Map || cached['detail_text'] is String)) {
      final out = _normalizeReport(cachedId, cached);
      return out;
    }

    // Call Callable Function to generate detail
    await _callable('generateCareerDetail').call({
      'userId': uid,
      'careerTitle': careerTitle,
      'assessmentId': assessmentId,
    });

    // Read newly generated/cached report
    final qs = await q.get();
    if (qs.docs.isEmpty) return null;
    final doc = qs.docs.first;
    return _normalizeReport(doc.id, doc.data());
  }

  Future<String?> exportCareerReportPdf({
    required String uid,
    required String reportId,
  }) async {
    try {
      final result = await _callable(
        'exportCareerReportPdf',
      ).call({'userId': uid, 'reportId': reportId});
      final data = Map<String, dynamic>.from(result.data ?? {});
      final url = data['pdfUrl'] as String?;
      // Best-effort: Also read from Firestore if callable returned no url
      if (url == null || url.isEmpty) {
        final snap = await _db
            .collection('users')
            .doc(uid)
            .collection('career_reports')
            .doc(reportId)
            .get();
        return (snap.data() ?? const {})['pdfUrl'] as String?;
      }
      return url;
    } catch (_) {
      return null;
    }
  }

  Future<void> setReportSaved({
    required String uid,
    required String reportId,
    required bool saved,
  }) async {
    await _db
        .collection('users')
        .doc(uid)
        .collection('career_reports')
        .doc(reportId)
        .update({'saved': saved});
  }

  Future<String> startChat({
    required String uid,
    required String reportId,
  }) async {
    final ref = _db
        .collection('users')
        .doc(uid)
        .collection('career_followup_chat')
        .doc();
    await ref.set({
      'userId': uid,
      'relatedReportId': reportId,
      'updated_at': FieldValue.serverTimestamp(),
    });
    return ref.id;
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>> messagesStream(
    String uid,
    String chatId,
  ) {
    return _db
        .collection('users')
        .doc(uid)
        .collection('career_followup_chat')
        .doc(chatId)
        .snapshots();
  }

  Future<void> sendChatMessage({
    required String uid,
    required String chatId,
    required String reportId,
    required String message,
  }) async {
    final chatRef = _db
        .collection('users')
        .doc(uid)
        .collection('career_followup_chat')
        .doc(chatId);
    await chatRef.update({
      'messages': FieldValue.arrayUnion([
        {
          'role': 'user',
          'content': message,
          'timestamp': DateTime.now().toIso8601String(),
        },
      ]),
      'updated_at': FieldValue.serverTimestamp(),
    });

    await _callable(
      'chatCareerFollowup',
    ).call({'chatId': chatId, 'reportId': reportId, 'message': message});
  }

  List<Map<String, dynamic>> _parseShortlistData(Map<String, dynamic> data) {
    // Prefer structured array if present
    final careersList =
        (data['careers'] as List?)
            ?.map((e) => Map<String, dynamic>.from(e as Map))
            .toList() ??
        [];
    if (careersList.isNotEmpty) {
      return careersList.take(5).map((m) {
        final raw = m['score'];
        num v = 0;
        if (raw is num) {
          v = (raw >= 0 && raw <= 1) ? raw * 100.0 : raw.toDouble();
        }
        return {...m, 'score': v.clamp(0, 100).round()};
      }).toList();
    }

    final txt = (data['shortlist_text'] as String?)?.trim() ?? '';
    if (txt.isEmpty) return [];

    // Try JSON parse fallback first
    try {
      final parsed = jsonDecode(txt);
      if (parsed is List) {
        final list = parsed
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
        return list.take(5).map((m) {
          final raw = m['score'];
          num v = 0;
          if (raw is num) {
            v = (raw >= 0 && raw <= 1) ? raw * 100.0 : raw.toDouble();
          }
          return {...m, 'score': v.clamp(0, 100).round()};
        }).toList();
      }
    } catch (_) {}

    // Fallback: split into lines and build minimal items
    final lines = txt
        .split('\n')
        .map((s) => s.trim())
        .where((s) => s.isNotEmpty)
        .toList();
    return lines.take(5).map((line) {
      // attempt to split "Title — Summary"
      final parts = line.split('—');
      final title = parts.isNotEmpty ? parts.first.trim() : line;
      final summary = parts.length > 1 ? parts.sublist(1).join('—').trim() : '';
      return {'title': title, 'shortSummary': summary, 'score': null};
    }).toList();
  }

  Map<String, dynamic> _normalizeReport(String? id, Map<String, dynamic> data) {
    final out = <String, dynamic>{
      'id': id,
      'careerTitle': data['career_title'],
      'generatedAt': data['generated_at'],
      'detailJson': data['detail_json'],
      'detailText': data['detail_text'],
      'saved': data['saved'] ?? false,
      'pdfUrl': data['pdfUrl'],
    };
    return out;
  }
}
