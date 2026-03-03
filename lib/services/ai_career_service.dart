import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';

class AICareerService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  // Callable Cloud Functions for Career Advisor
  HttpsCallable _callable(String name) =>
      FirebaseFunctions.instance.httpsCallable(name);

  // ─── Secondary School Flow (Original) ─────────────────────
  Future<List<Map<String, dynamic>>> fetchShortlist({
    required String uid,
    required String assessmentId,
    bool force = false,
  }) async {
    return _fetchShortlistGeneric(
      uid: uid,
      assessmentId: assessmentId,
      functionName: 'generateShortlist',
      cacheDocName: 'shortlist',
      force: force,
    );
  }

  // ─── Tertiary Student Flow (New) ──────────────────────────
  Future<List<Map<String, dynamic>>> fetchTertiaryShortlist({
    required String uid,
    required String assessmentId,
    bool force = false,
  }) async {
    return _fetchShortlistGeneric(
      uid: uid,
      assessmentId: assessmentId,
      functionName: 'generateTertiaryShortlist',
      cacheDocName: 'tertiary_shortlist',
      force: force,
      type: 'tertiary',
    );
  }

  // ─── Professional Flow (New) ──────────────────────────────
  Future<List<Map<String, dynamic>>> fetchProfessionalShortlist({
    required String uid,
    required String assessmentId,
    bool force = false,
  }) async {
    return _fetchShortlistGeneric(
      uid: uid,
      assessmentId: assessmentId,
      functionName: 'generateProfessionalShortlist',
      cacheDocName: 'professional_shortlist',
      force: force,
      type: 'professional',
    );
  }

  // ─── Generic Handler ──────────────────────────────────────
  Future<List<Map<String, dynamic>>> _fetchShortlistGeneric({
    required String uid,
    required String assessmentId,
    required String functionName,
    required String cacheDocName,
    required bool force,
    String? type,
  }) async {
    debugPrint('[AICareerService] fetchShortlist ($functionName) called');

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
          // Optional: check if type matches if provided
          if (type == null || data['type'] == type) {
            final parsed = _parseShortlistData(data);
            if (parsed.isNotEmpty) return parsed;
          }
        }
      } catch (e) {
        debugPrint('[AICareerService] Error checking session: $e');
      }
    }

    try {
      await _callable(functionName).call({
        'userId': uid,
        'assessmentId': assessmentId,
        'force': force || !hadSession,
      });
    } catch (e) {
      debugPrint('[AICareerService] ERROR calling $functionName: $e');
      // If force=true and it failed, we might still want to try cache
    }

    // Read result from session (freshly created by cloud function)
    try {
      final qs = await sessionsCol
          .orderBy('generated_at', descending: true)
          .limit(1)
          .get();
      if (qs.docs.isNotEmpty) {
        return _parseShortlistData(qs.docs.first.data());
      }
    } catch (_) {}

    // Fallback to global cache (legacy support or fallback)
    try {
      final ref = _db
          .collection('users')
          .doc(uid)
          .collection('career_recommendations')
          .doc(cacheDocName);
      final snap = await ref.get();
      return _parseShortlistData(snap.data() ?? {});
    } catch (_) {
      return [];
    }
  }

  List<Map<String, dynamic>> _parseShortlistData(Map<String, dynamic> data) {
    if (!data.containsKey('careers')) return [];
    final list = data['careers'];
    if (list is! List) return [];
    return list.cast<Map<String, dynamic>>();
  }

  // ─── Career Details ───────────────────────────────────────
  Future<Map<String, dynamic>?> fetchCareerDetail({
    required String uid,
    required String assessmentId,
    required String careerTitle,
    String? type,
    bool force = false,
  }) async {
    try {
      final functionName = type == 'tertiary'
          ? 'generateTertiaryCareerDetail'
          : (type == 'professional'
                ? 'generateProfessionalCareerDetail'
                : 'generateCareerDetail');

      final result = await _callable(functionName).call({
        'userId': uid,
        'assessmentId': assessmentId,
        'careerTitle': careerTitle,
        'force': force,
      });

      // The cloud function returns the payload directly
      final data = Map<String, dynamic>.from(result.data as Map);

      debugPrint('👉 Raw Career Detail Payload from Cloud Function: $data');

      // Map raw professional/tertiary payload to detailJson so CareerDetailScreen can render it
      if (!data.containsKey('detailJson')) {
        // Exclude top-level metadata from the details accordion
        final Map<String, dynamic> generatedJson = {};
        data.forEach((key, value) {
          if (key != 'id' &&
              key != 'careerTitle' &&
              key != 'generated_at' &&
              key != 'type' &&
              key != 'detailText') {
            generatedJson[key] = value;
          }
        });
        if (generatedJson.isNotEmpty) {
          data['detailJson'] = generatedJson;
        }
      }

      // Ensure ID is present
      if (!data.containsKey('id')) {
        data['id'] = careerTitle.trim();
      }
      return data;
    } catch (e) {
      debugPrint('[AICareerService] fetchCareerDetail error: $e');
      return null;
    }
  }

  Future<void> setReportSaved({
    required String uid,
    required String reportId,
    required bool saved,
  }) async {
    // Assuming reportId matches the document ID in 'career_recommendations'
    // Note: older implementation might have been using title as ID.
    try {
      await _db
          .collection('users')
          .doc(uid)
          .collection('career_recommendations')
          .doc(reportId)
          .set({'saved': saved}, SetOptions(merge: true));
    } catch (e) {
      debugPrint('[AICareerService] setReportSaved error: $e');
      rethrow;
    }
  }

  Future<String?> exportCareerReportPdf({
    required String uid,
    required String reportId,
  }) async {
    try {
      final res = await _callable(
        'exportCareerReportPdf',
      ).call({'userId': uid, 'reportId': reportId});
      return res.data['url'] as String?;
    } catch (e) {
      debugPrint('[AICareerService] exportCareerReportPdf error: $e');
      rethrow;
    }
  }

  // ─── Chat Functionality ───────────────────────────────────
  // ─── Chat Functionality ───────────────────────────────────
  Future<String> startChat({
    required String uid,
    required String reportId,
    required String careerTitle,
  }) async {
    try {
      final collection = _db
          .collection('users')
          .doc(uid)
          .collection('career_followup_chat');

      // Check if a chat already exists for this reportId
      final existing = await collection
          .where('reportId', isEqualTo: reportId)
          .limit(1)
          .get();

      if (existing.docs.isNotEmpty) {
        return existing.docs.first.id;
      }

      // Create new chat if none exists
      final ref = collection.doc();
      await ref.set({
        'reportId': reportId,
        'createdAt': FieldValue.serverTimestamp(),
        'messages': [
          {
            'role': 'assistant',
            'content':
                'Hi, I am your career Advisor, I am here to guide you on your $careerTitle specialization, ask me any question for more clarification',
            'timestamp': DateTime.now().toIso8601String(),
          },
        ],
      });
      return ref.id;
    } catch (e) {
      debugPrint('[AICareerService] startChat error: $e');
      rethrow;
    }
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
    String? type,
    String? assessmentId,
  }) async {
    // 1. Append user message locally to Firestore so it shows immediately
    final ref = _db
        .collection('users')
        .doc(uid)
        .collection('career_followup_chat')
        .doc(chatId);

    await ref.update({
      'messages': FieldValue.arrayUnion([
        {
          'role': 'user',
          'content': message,
          'timestamp': DateTime.now().toIso8601String(),
        },
      ]),
      'updatedAt': FieldValue.serverTimestamp(),
    });

    // 2. Call cloud function to get AI response
    await _callable('chatCareerFollowup').call({
      'userId': uid,
      'chatId': chatId,
      'message': message,
      'reportId': reportId, // Ensure reportId is passed
      'type': type,
      'assessmentId': assessmentId,
    });
  }
}
