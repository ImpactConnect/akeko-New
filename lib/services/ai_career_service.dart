import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';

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
    debugPrint('[AICareerService] fetchShortlist called: uid=$uid, assessmentId=$assessmentId, force=$force');
    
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
        debugPrint('[AICareerService] Checking for existing session...');
        final qs = await sessionsCol
            .orderBy('generated_at', descending: true)
            .limit(1)
            .get();
        if (qs.docs.isNotEmpty) {
          hadSession = true;
          final data = qs.docs.first.data();
          debugPrint('[AICareerService] Found existing session, parsing data...');
          final parsed = _parseShortlistData(data);
          if (parsed.isNotEmpty) {
            debugPrint('[AICareerService] Returning cached shortlist with ${parsed.length} items');
            return parsed;
          }
        }
      } catch (e) {
        debugPrint('[AICareerService] Error checking session: $e');
        // Ignore and proceed to generate/fallback
      }
    }

    // Call Callable Function to generate shortlist (include assessmentId)
    debugPrint('[AICareerService] Calling generateShortlist Cloud Function...');
    try {
      final result = await _callable('generateShortlist').call({
        'userId': uid,
        'assessmentId': assessmentId,
        'force': force || !hadSession,
      });
      debugPrint('[AICareerService] generateShortlist returned: ${result.data}');
    } catch (e, stackTrace) {
      debugPrint('[AICareerService] ERROR calling generateShortlist: $e');
      debugPrint('[AICareerService] Stack trace: $stackTrace');
      // Continue to try reading from cache even if function fails
    }

    // Read shortlist from session collection first
    try {
      debugPrint('[AICareerService] Reading from session collection...');
      final qs = await sessionsCol
          .orderBy('generated_at', descending: true)
          .limit(1)
          .get();
      if (qs.docs.isNotEmpty) {
        debugPrint('[AICareerService] Found session doc, parsing...');
        return _parseShortlistData(qs.docs.first.data());
      }
    } catch (e) {
      debugPrint('[AICareerService] Error reading session: $e');
      // Fall through to global cache
    }
    // Fallback to global doc (used only if session read fails or none created)
    try {
      debugPrint('[AICareerService] Falling back to global cache...');
      final ref = _db
          .collection('users')
          .doc(uid)
          .collection('career_recommendations')
          .doc('shortlist');
      final snap = await ref.get();
      final data = snap.data() ?? {};
      debugPrint('[AICareerService] Global cache data exists: ${snap.exists}');
      return _parseShortlistData(data);
    } catch (e) {
      debugPrint('[AICareerService] Error reading global cache: $e');
      return [];
    }
  }

  Future<Map<String, dynamic>?> fetchCareerDetail({
    required String uid,
    required String assessmentId,
    required String careerTitle,
    bool force = false,
  }) async {
    debugPrint('[AICareerService] fetchCareerDetail called: uid=$uid, careerTitle=$careerTitle, force=$force');
    
    // Cache check: latest report with this careerTitle
    final reports = _db
        .collection('users')
        .doc(uid)
        .collection('career_reports');
    Query<Map<String, dynamic>> q = reports
        .where('career_title', isEqualTo: careerTitle)
        .orderBy('generated_at', descending: true)
        .limit(1);

    // Some environments may require a composite index for where+orderBy.
    // To avoid hard failures, we fall back to a simpler query without orderBy
    // if the first attempt throws.
    Future<QuerySnapshot<Map<String, dynamic>>> _tryGet() async {
      try {
        return await q.get();
      } catch (e) {
        debugPrint('[AICareerService] Query with orderBy failed: $e, trying without...');
        return await reports
            .where('career_title', isEqualTo: careerTitle)
            .limit(1)
            .get();
      }
    }

    Map<String, dynamic>? cached;
    String? cachedId;
    if (!force) {
      try {
        debugPrint('[AICareerService] Checking cache for careerTitle: $careerTitle');
        final qs = await _tryGet();
        if (qs.docs.isNotEmpty) {
          cached = qs.docs.first.data();
          cachedId = qs.docs.first.id;
          debugPrint('[AICareerService] Found cached report: $cachedId');
        }
      } catch (e) {
        debugPrint('[AICareerService] Error reading cache: $e');
        // ignore cache read errors; proceed to generation
      }
    }
    if (cached != null &&
        (cached['detail_json'] is Map || cached['detail_text'] is String)) {
      debugPrint('[AICareerService] Returning cached report');
      final out = _normalizeReport(cachedId, cached);
      return out;
    }

    // Call Callable Function to generate detail
    debugPrint('[AICareerService] Calling generateCareerDetail Cloud Function...');
    try {
      final result = await _callable('generateCareerDetail').call({
        'userId': uid,
        'careerTitle': careerTitle,
        'assessmentId': assessmentId,
      });
      debugPrint('[AICareerService] generateCareerDetail returned: ${result.data}');
    } catch (e, stackTrace) {
      debugPrint('[AICareerService] ERROR calling generateCareerDetail: $e');
      debugPrint('[AICareerService] Stack trace: $stackTrace');
      // If generation fails (e.g., offline/AppCheck), continue to try reading any cached doc
    }

    // Read newly generated/cached report
    try {
      debugPrint('[AICareerService] Reading report after generation...');
      final qs = await _tryGet();
      if (qs.docs.isEmpty) {
        debugPrint('[AICareerService] No report found after generation');
        return null;
      }
      final doc = qs.docs.first;
      debugPrint('[AICareerService] Found report: ${doc.id}');
      return _normalizeReport(doc.id, doc.data());
    } catch (e) {
      debugPrint('[AICareerService] Error reading report: $e');
      return null;
    }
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
    final chats = _db
        .collection('users')
        .doc(uid)
        .collection('career_followup_chat');

    // Reuse existing chat session for this report if found
    try {
      final qs = await chats
          .where('relatedReportId', isEqualTo: reportId)
          .limit(1)
          .get();
      if (qs.docs.isNotEmpty) {
        return qs.docs.first.id;
      }
    } catch (_) {
      // ignore and create new
    }

    final ref = chats.doc();
    await ref.set({
      'userId': uid,
      'relatedReportId': reportId,
      'messages': [],
      'updated_at': FieldValue.serverTimestamp(),
    });

    // Seed chat with a friendly, career-specific greeting message
    try {
      final reportSnap = await _db
          .collection('users')
          .doc(uid)
          .collection('career_reports')
          .doc(reportId)
          .get();
      final title = (reportSnap.data() ?? const {})['career_title'] as String?;
      final cleanTitle = (title ?? '').trim().isNotEmpty
          ? title!.trim()
          : 'this career path';
      await ref.update({
        'messages': FieldValue.arrayUnion([
          {
            'role': 'assistant',
            'content':
                'Hi, I am here to assist you on the ${cleanTitle} Career Path. Ask me any question on this path.',
            'timestamp': DateTime.now().toIso8601String(),
          },
        ]),
      });
    } catch (_) {
      // Best-effort only; ignore greeting seed errors
    }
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
    debugPrint('[AICareerService] sendChatMessage called: uid=$uid, chatId=$chatId, reportId=$reportId');
    
    final chatRef = _db
        .collection('users')
        .doc(uid)
        .collection('career_followup_chat')
        .doc(chatId);
    
    try {
      debugPrint('[AICareerService] Updating Firestore with user message...');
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
      debugPrint('[AICareerService] Firestore updated, calling chatCareerFollowup function...');
    } catch (e) {
      debugPrint('[AICareerService] ERROR updating Firestore: $e');
      rethrow;
    }

    try {
      final result = await _callable(
        'chatCareerFollowup',
      ).call({'chatId': chatId, 'reportId': reportId, 'message': message, 'userId': uid});
      debugPrint('[AICareerService] chatCareerFollowup returned: ${result.data}');
    } catch (e, stackTrace) {
      debugPrint('[AICareerService] ERROR calling chatCareerFollowup: $e');
      debugPrint('[AICareerService] Stack trace: $stackTrace');
      rethrow;
    }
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
    // Prefer structured JSON; if absent, attempt to parse text as JSON.
    Map<String, dynamic>? jsonDetail;
    final dj = data['detail_json'];
    if (dj is Map) {
      jsonDetail = _deepParseJson(Map<String, dynamic>.from(dj));
    } else {
      final txt = data['detail_text'];
      if (txt is String && txt.trim().isNotEmpty) {
        try {
          final parsed = jsonDecode(txt);
          if (parsed is Map) {
            jsonDetail = _deepParseJson(Map<String, dynamic>.from(parsed));
          }
        } catch (_) {}
      }
    }

    final out = <String, dynamic>{
      'id': id,
      'careerTitle': data['career_title'],
      'generatedAt': data['generated_at'],
      'detailJson': jsonDetail,
      'detailText': jsonDetail == null ? data['detail_text'] : null,
      'saved': data['saved'] ?? false,
      'pdfUrl': data['pdfUrl'],
    };
    return out;
  }

  /// Recursively parse any stringified JSON within the data structure
  Map<String, dynamic> _deepParseJson(Map<String, dynamic> data) {
    final result = <String, dynamic>{};
    
    for (final entry in data.entries) {
      final key = entry.key;
      final value = entry.value;
      
      if (value is String) {
        final trimmed = value.trim();
        // Try to parse if it looks like JSON
        if ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
            (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
          try {
            final parsed = jsonDecode(trimmed);
            if (parsed is Map) {
              result[key] = _deepParseJson(Map<String, dynamic>.from(parsed));
            } else if (parsed is List) {
              result[key] = parsed.map((item) {
                if (item is Map) {
                  return _deepParseJson(Map<String, dynamic>.from(item));
                }
                return item;
              }).toList();
            } else {
              result[key] = parsed;
            }
          } catch (_) {
            // Not valid JSON, keep as string
            result[key] = value;
          }
        } else {
          result[key] = value;
        }
      } else if (value is Map) {
        result[key] = _deepParseJson(Map<String, dynamic>.from(value));
      } else if (value is List) {
        result[key] = value.map((item) {
          if (item is Map) {
            return _deepParseJson(Map<String, dynamic>.from(item));
          } else if (item is String) {
            final trimmed = item.trim();
            if ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
                (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
              try {
                final parsed = jsonDecode(trimmed);
                if (parsed is Map) {
                  return _deepParseJson(Map<String, dynamic>.from(parsed));
                }
                return parsed;
              } catch (_) {
                return item;
              }
            }
          }
          return item;
        }).toList();
      } else {
        result[key] = value;
      }
    }
    
    return result;
  }
}
