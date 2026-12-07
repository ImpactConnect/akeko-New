import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../models/syllabus/syllabus.dart';
import '../models/syllabus/syllabus_config.dart';
import '../models/syllabus/syllabus_module.dart';
import '../models/syllabus/syllabus_topic.dart';
import '../utils/constants.dart';

class SyllabusService {
  final FirebaseFirestore _db;
  final http.Client _client;

  SyllabusService({FirebaseFirestore? firestore, http.Client? client})
      : _db = firestore ?? FirebaseFirestore.instance,
        _client = client ?? http.Client();

  // ====================== ADMIN CONFIGURATION ======================

  /// Fetches real-time admin configuration from Firestore
  Future<SyllabusConfig> getAdminConfig() async {
    try {
      final doc = await _db.doc('syllabus_ai/config').get();
      if (doc.exists) {
        final data = doc.data() ?? {};
        final general = (data['general'] as Map<String, dynamic>?) ?? data;
        return SyllabusConfig.fromMap(general);
      }
      // Fallback check: syllabus_ai/general
      final altDoc = await _db.doc('syllabus_ai/general').get();
      if (altDoc.exists) {
        return SyllabusConfig.fromMap(altDoc.data() ?? {});
      }
    } catch (e) {
      debugPrint('[SyllabusService] Error loading admin config from server, trying cache: $e');
      try {
        final cachedDoc = await _db.doc('syllabus_ai/config').get(const GetOptions(source: Source.cache));
        if (cachedDoc.exists) {
          final data = cachedDoc.data() ?? {};
          final general = (data['general'] as Map<String, dynamic>?) ?? data;
          return SyllabusConfig.fromMap(general);
        }
      } catch (_) {}
    }
    return SyllabusConfig.defaultConfig();
  }

  /// Streams admin configuration live updates
  Stream<SyllabusConfig> streamAdminConfig() {
    return _db.doc('syllabus_ai/config').snapshots().map((snapshot) {
      if (!snapshot.exists) return SyllabusConfig.defaultConfig();
      final data = snapshot.data() ?? {};
      final general = (data['general'] as Map<String, dynamic>?) ?? data;
      return SyllabusConfig.fromMap(general);
    }).handleError((err) {
      debugPrint('[SyllabusService] Stream error: $err');
      return SyllabusConfig.defaultConfig();
    });
  }

  // ====================== AI GENERATION ======================

  /// Invokes the Cloud Function to generate a new syllabus
  Future<Syllabus> generateSyllabusFromAI({
    required String userId,
    required String examType,
    required String level,
    required String subject,
    DateTime? targetExamDate,
    int weeklyHours = 6,
    String additionalNotes = '',
    String documentText = '',
  }) async {
    final endpoint = '${Constants.functionsBaseUrl}${Constants.generateSyllabusEndpoint}';
    debugPrint('[SyllabusService] Calling AI syllabus generator at: $endpoint');

    final payload = {
      'userId': userId,
      'examType': examType,
      'level': level,
      'subject': subject,
      if (targetExamDate != null) 'targetExamDate': targetExamDate.toIso8601String(),
      'weeklyHours': weeklyHours,
      'additionalNotes': additionalNotes,
      'documentText': documentText,
    };

    final response = await _client.post(
      Uri.parse(endpoint),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(payload),
    ).timeout(const Duration(seconds: 110));

    if (response.statusCode != 200) {
      debugPrint('[SyllabusService] AI generation error: ${response.statusCode} -> ${response.body}');
      throw Exception('Failed to generate syllabus (${response.statusCode}): ${response.body}');
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    if (data['success'] != true || data['syllabus'] == null) {
      throw Exception(data['error'] ?? 'Malformed response from syllabus generator');
    }

    final rawSyllabus = data['syllabus'] as Map<String, dynamic>;
    final generatedId = _db.collection('users').doc(userId).collection('syllabuses').doc().id;

    final syllabus = Syllabus.fromMap(
      rawSyllabus,
      id: generatedId,
    ).copyWith(
      userId: userId,
      createdAt: DateTime.now(),
      targetExamDate: targetExamDate,
      weeklyHours: weeklyHours,
      status: SyllabusStatus.active,
    );

    return syllabus;
  }

  // ====================== USER SYLLABUS FIRESTORE CRUD ======================

  /// Collection reference for user syllabuses
  CollectionReference<Map<String, dynamic>> _userSyllabusesRef(String userId) {
    return _db.collection('users').doc(userId).collection('syllabuses');
  }

  /// Saves a newly generated or updated syllabus to Firestore
  Future<void> saveUserSyllabus(Syllabus syllabus) async {
    final docRef = _userSyllabusesRef(syllabus.userId).doc(syllabus.id);
    await docRef.set(syllabus.toMap(), SetOptions(merge: true));
    debugPrint('[SyllabusService] Saved syllabus ${syllabus.id} for user ${syllabus.userId}');
  }

  /// Streams list of all non-archived syllabuses for a user (including School/Parent/Web syllabuses without a status field)
  Stream<List<Syllabus>> streamUserSyllabuses(String userId) {
    return _userSyllabusesRef(userId).snapshots().map((snapshot) {
      return snapshot.docs
          .map((doc) {
            final s = Syllabus.fromMap(doc.data(), id: doc.id);
            return s.userId.isEmpty ? s.copyWith(userId: userId) : s;
          })
          .where((s) => s.status != SyllabusStatus.archived)
          .toList()
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    });
  }

  /// Gets list of all non-archived syllabuses for a user with offline cache fallback
  Future<List<Syllabus>> getUserSyllabuses(String userId) async {
    QuerySnapshot<Map<String, dynamic>> snapshot;
    try {
      snapshot = await _userSyllabusesRef(userId).get();
    } catch (e) {
      debugPrint('[SyllabusService] Network fetch failed, falling back to offline cache: $e');
      try {
        snapshot = await _userSyllabusesRef(userId).get(const GetOptions(source: Source.cache));
      } catch (cacheErr) {
        debugPrint('[SyllabusService] Cache fetch error: $cacheErr');
        return [];
      }
    }

    return snapshot.docs
        .map((doc) {
          final s = Syllabus.fromMap(doc.data(), id: doc.id);
          return s.userId.isEmpty ? s.copyWith(userId: userId) : s;
        })
        .where((s) => s.status != SyllabusStatus.archived)
        .toList()
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }

  /// Gets a specific syllabus by ID with offline cache fallback
  Future<Syllabus?> getSyllabusById(String userId, String syllabusId) async {
    DocumentSnapshot<Map<String, dynamic>> doc;
    try {
      doc = await _userSyllabusesRef(userId).doc(syllabusId).get();
    } catch (e) {
      debugPrint('[SyllabusService] Network get failed, falling back to offline cache: $e');
      try {
        doc = await _userSyllabusesRef(userId)
            .doc(syllabusId)
            .get(const GetOptions(source: Source.cache));
      } catch (cacheErr) {
        debugPrint('[SyllabusService] Cache fetch error: $cacheErr');
        return null;
      }
    }

    if (!doc.exists || doc.data() == null) return null;
    return Syllabus.fromMap(doc.data()!, id: doc.id);
  }

  /// Gets the primary active syllabus for a user with offline cache fallback
  Future<Syllabus?> getActiveSyllabus(String userId) async {
    final all = await getUserSyllabuses(userId);
    if (all.isEmpty) return null;
    return all.firstWhere(
      (s) => s.status == SyllabusStatus.active,
      orElse: () => all.first,
    );
  }

  /// Updates topic status, records mock scores, and unlocks the next sequential node
  Future<Syllabus> updateTopicStatus({
    required String userId,
    required String syllabusId,
    required String topicId,
    required TopicStatus newStatus,
    int? mockScore,
  }) async {
    final syllabus = await getSyllabusById(userId, syllabusId);
    if (syllabus == null) {
      throw Exception('Syllabus $syllabusId not found for user $userId');
    }

    bool topicFound = false;
    bool shouldUnlockNext = newStatus == TopicStatus.mastered;
    bool unlockTargetArmed = false;

    List<SyllabusModule> updatedModules = [];

    for (final module in syllabus.modules) {
      List<SyllabusTopic> updatedTopics = [];

      for (final topic in module.topics) {
        if (unlockTargetArmed) {
          // This is the sequential next topic! If it was locked, unlock to ready
          if (topic.status == TopicStatus.locked) {
            updatedTopics.add(topic.copyWith(status: TopicStatus.ready));
          } else {
            updatedTopics.add(topic);
          }
          unlockTargetArmed = false;
          continue;
        }

        if (topic.id == topicId) {
          topicFound = true;
          updatedTopics.add(topic.copyWith(
            status: newStatus,
            mockScore: mockScore ?? topic.mockScore,
            lastStudiedAt: DateTime.now(),
          ));
          if (shouldUnlockNext) {
            unlockTargetArmed = true;
          }
        } else {
          updatedTopics.add(topic);
        }
      }

      updatedModules.add(module.copyWith(topics: updatedTopics));
    }

    if (!topicFound) {
      throw Exception('Topic $topicId not found in syllabus $syllabusId');
    }

    // Recompute total and mastered counts
    int totalTopics = 0;
    int masteredTopics = 0;
    for (final mod in updatedModules) {
      totalTopics += mod.totalTopics;
      masteredTopics += mod.masteredTopics;
    }

    final isAllMastered = totalTopics > 0 && masteredTopics == totalTopics;

    final updatedSyllabus = syllabus.copyWith(
      modules: updatedModules,
      totalTopics: totalTopics,
      masteredTopics: masteredTopics,
      status: isAllMastered ? SyllabusStatus.completed : syllabus.status,
      updatedAt: DateTime.now(),
    );

    await saveUserSyllabus(updatedSyllabus);

    if (newStatus == TopicStatus.mastered) {
      try {
        final masteredTitle = syllabus.modules
            .expand((m) => m.topics)
            .firstWhere((t) => t.id == topicId, orElse: () => const SyllabusTopic(id: '', title: 'Topic', order: 1))
            .title;
        await _db.collection('users').doc(userId).collection('study_tasks').add({
          'title': 'Mastered: $masteredTitle (${syllabus.subject})',
          'subject': syllabus.subject,
          'completed': true,
          'source': 'syllabus_tutor',
          'syllabusId': syllabus.id,
          if (mockScore != null) 'scorePercent': mockScore,
          'completedAt': FieldValue.serverTimestamp(),
          'createdAt': FieldValue.serverTimestamp(),
        });
      } catch (_) {}
    }

    return updatedSyllabus;
  }

  /// Archives a syllabus
  Future<void> archiveSyllabus(String userId, String syllabusId) async {
    await _userSyllabusesRef(userId).doc(syllabusId).update({
      'status': SyllabusStatus.archived.value,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  /// Deletes a syllabus
  Future<void> deleteSyllabus(String userId, String syllabusId) async {
    await _userSyllabusesRef(userId).doc(syllabusId).delete();
  }

  // ====================== PHASE A–C CALLABLE FUNCTIONS & FLASHCARDS ======================

  /// Parses pasted Scheme of Work / University Course Outline (or generates from scratch) via `parseSchemeOfWork`
  Future<String?> parseAndCreateSyllabus({
    required String subject,
    required String examType,
    required String level,
    String? term,
    String educationLevel = 'Secondary',
    String? schemeText,
    bool strictSequential = false,
    String? courseCode,
    int? creditUnits,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'parseSchemeOfWork',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
    );
    final res = await callable.call({
      'subject': subject,
      'examType': examType,
      'level': level,
      if (term != null && term.isNotEmpty) 'term': term,
      'educationLevel': educationLevel,
      if (schemeText != null && schemeText.trim().isNotEmpty) 'schemeText': schemeText.trim(),
      'strictSequential': strictSequential,
      'saveToStudent': true,
      'saveAsTemplate': false,
      if (courseCode != null && courseCode.trim().isNotEmpty) 'courseCode': courseCode.trim(),
      if (creditUnits != null) 'creditUnits': creditUnits,
    });
    final data = Map<String, dynamic>.from(res.data as Map);
    return data['syllabusId']?.toString();
  }

  /// Fetches Official & School curriculum templates from `curriculum_templates`
  Future<List<Map<String, dynamic>>> fetchCurriculumTemplates({String? institutionId}) async {
    final results = <Map<String, dynamic>>[];
    final seen = <String>{};
    try {
      final officialSnap = await _db
          .collection('curriculum_templates')
          .where('scope', isEqualTo: 'official')
          .limit(30)
          .get();
      for (final d in officialSnap.docs) {
        seen.add(d.id);
        results.add({'id': d.id, ...d.data()});
      }
    } catch (_) {}

    if (institutionId != null && institutionId.isNotEmpty) {
      try {
        final schoolSnap = await _db
            .collection('curriculum_templates')
            .where('institutionId', isEqualTo: institutionId)
            .limit(30)
            .get();
        for (final d in schoolSnap.docs) {
          if (seen.add(d.id)) {
            results.add({'id': d.id, ...d.data()});
          }
        }
      } catch (_) {}
    }
    return results;
  }

  /// Adopts a Curriculum Template into the current student's syllabuses via `assignCurriculumToStudents`
  Future<String?> adoptCurriculumTemplate(String templateId, {bool? strictSequential}) async {
    final callable = FirebaseFunctions.instance.httpsCallable('assignCurriculumToStudents');
    final res = await callable.call({
      'templateId': templateId,
      'targetType': 'self',
      if (strictSequential != null) 'strictSequential': strictSequential,
    });
    final data = Map<String, dynamic>.from(res.data as Map);
    final ids = (data['syllabusIds'] as List<dynamic>?) ?? const [];
    return ids.isNotEmpty ? ids.first.toString() : null;
  }

  /// Calls `syllabusTopicTutor` (`teach` | `reply` | `remediate` | `prerequisite_rescue`)
  Future<String> callSyllabusTopicTutor({
    required String subject,
    required String examType,
    required String level,
    required String moduleTitle,
    required String topicTitle,
    required List<String> objectives,
    required String language,
    required String action,
    required List<Map<String, String>> history,
    String? userMessage,
    List<String>? missedConcepts,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'syllabusTopicTutor',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await callable.call({
      'subject': subject,
      'examType': examType,
      'level': level,
      'moduleTitle': moduleTitle,
      'topicTitle': topicTitle,
      'objectives': objectives,
      'language': language,
      'action': action,
      'history': history,
      if (userMessage != null && userMessage.isNotEmpty) 'userMessage': userMessage,
      if (missedConcepts != null && missedConcepts.isNotEmpty) 'missedConcepts': missedConcepts,
    });
    final data = Map<String, dynamic>.from(res.data as Map);
    return data['reply']?.toString() ?? '';
  }

  /// Calls `generateTopicMasteryQuiz` (hybrid real past exam questions + AI MCQs)
  Future<Map<String, dynamic>> generateTopicMasteryQuiz({
    required String examType,
    required String subject,
    required String level,
    required String moduleTitle,
    required String topicTitle,
    required List<String> objectives,
    int count = 5,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'generateTopicMasteryQuiz',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await callable.call({
      'examType': examType,
      'subject': subject,
      'level': level,
      'moduleTitle': moduleTitle,
      'topicTitle': topicTitle,
      'objectives': objectives,
      'count': count,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Fetches spaced-repetition flashcard decks for the student
  Stream<List<Map<String, dynamic>>> streamFlashcards(String userId) {
    return _db
        .collection('users')
        .doc(userId)
        .collection('flashcards')
        .limit(40)
        .snapshots()
        .map((snap) => snap.docs.map((d) => {'id': d.id, ...d.data()}).toList());
  }

  Future<void> saveFlashcardDeck({
    required String userId,
    required String syllabusId,
    required String subject,
    required String topicId,
    required String topicTitle,
    required List<Map<String, dynamic>> questions,
  }) async {
    final deckId = '${syllabusId}_$topicId'.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    await _db.collection('users').doc(userId).collection('flashcards').doc(deckId).set({
      'syllabusId': syllabusId,
      'subject': subject,
      'topicId': topicId,
      'topicTitle': topicTitle,
      'cards': questions.map((q) {
        final opts = (q['options'] as List<dynamic>?) ?? const [];
        final correctIdx = (q['correctIndex'] as num?)?.toInt() ?? 0;
        final correctText =
            (correctIdx >= 0 && correctIdx < opts.length) ? opts[correctIdx].toString() : '';
        return {
          'front': q['question']?.toString() ?? '',
          'back': '$correctText\n\n${q['explanation'] ?? ''}',
          'conceptTag': q['conceptTag']?.toString() ?? topicTitle,
          'intervalDays': 1,
        };
      }).toList(),
      'nextReviewAt': DateTime.now().toIso8601String(),
      'updatedAt': FieldValue.serverTimestamp(),
      'createdAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  /// Loads persisted cross-device lesson chat messages for a syllabus topic
  Future<List<Map<String, String>>> fetchTopicChatHistory({
    required String userId,
    required String syllabusId,
    required String topicId,
  }) async {
    final safeId = topicId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    try {
      final snap = await _userSyllabusesRef(userId)
          .doc(syllabusId)
          .collection('topic_chats')
          .doc(safeId)
          .get();
      if (!snap.exists || snap.data() == null) return [];
      final raw = (snap.data()!['messages'] as List<dynamic>?) ?? const [];
      return raw
          .whereType<Map>()
          .map((m) => {
                'sender': m['sender']?.toString() == 'user' ? 'user' : 'assistant',
                'content': m['content']?.toString() ?? '',
              })
          .where((m) => m['content']!.isNotEmpty)
          .toList();
    } catch (_) {
      return [];
    }
  }

  /// Persists cross-device lesson chat messages for a syllabus topic
  Future<void> saveTopicChatHistory({
    required String userId,
    required String syllabusId,
    required String topicId,
    required List<Map<String, String>> messages,
  }) async {
    final safeId = topicId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    try {
      final trimmed = messages.length > 40 ? messages.sublist(messages.length - 40) : messages;
      await _userSyllabusesRef(userId)
          .doc(syllabusId)
          .collection('topic_chats')
          .doc(safeId)
          .set({
        'topicId': topicId,
        'messages': trimmed
            .asMap()
            .entries
            .map((e) => {
                  'id': 'm_${e.key}',
                  'sender': e.value['sender'] ?? 'assistant',
                  'content': e.value['content'] ?? '',
                })
            .toList(),
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    } catch (_) {}
  }

  Future<void> updateFlashcardDeckSchedule(
    String userId,
    String deckId,
    String rating, // 'again' | 'good' | 'easy'
  ) async {
    final days = rating == 'easy' ? 7 : rating == 'good' ? 3 : 1;
    final nextReview = DateTime.now().add(Duration(days: days)).toIso8601String();
    await _db.collection('users').doc(userId).collection('flashcards').doc(deckId).update({
      'nextReviewAt': nextReview,
      'lastReviewedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> deleteFlashcardDeck(String userId, String deckId) async {
    await _db.collection('users').doc(userId).collection('flashcards').doc(deckId).delete();
  }

  /// Daily-cached AI Progress Coach & real streak/goals stats (`generateTutorProgressCoach`)
  Future<Map<String, dynamic>> fetchTutorProgressCoach({bool forceRefresh = false}) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'generateTutorProgressCoach',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
    );
    final res = await callable.call({'forceRefresh': forceRefresh});
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Launches an Outline-First Open Tutor or Note-Summary+Outline session (`startGuidedTutorSession`)
  Future<Map<String, dynamic>> startGuidedTutorSession({
    required String mode, // 'free_topic' | 'upload_note'
    required String subject,
    required String topic,
    String? level,
    String? educationLevel,
    String? studentName,
    String language = 'en',
    String? noteText,
    String? fileName,
    String? fileUrl,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'startGuidedTutorSession',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
    );
    final res = await callable.call({
      'mode': mode,
      'subject': subject,
      'topic': topic,
      if (level != null && level.isNotEmpty) 'level': level,
      if (educationLevel != null && educationLevel.isNotEmpty) 'educationLevel': educationLevel,
      if (studentName != null && studentName.isNotEmpty) 'studentName': studentName,
      'language': language,
      if (noteText != null && noteText.isNotEmpty) 'noteText': noteText,
      if (fileName != null && fileName.isNotEmpty) 'fileName': fileName,
      if (fileUrl != null && fileUrl.isNotEmpty) 'fileUrl': fileUrl,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Extracts text from uploaded PDF, DOCX, TXT, or Image up to 5 MB (`extractStudyDocumentText`)
  Future<Map<String, dynamic>> extractStudyDocumentText({
    required String fileUrl,
    required String storagePath,
    required String fileName,
    String? fileType,
    int? fileSize,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'extractStudyDocumentText',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
    );
    final res = await callable.call({
      'fileUrl': fileUrl,
      'storagePath': storagePath,
      'fileName': fileName,
      if (fileType != null && fileType.isNotEmpty) 'fileType': fileType,
      if (fileSize != null) 'fileSize': fileSize,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Runs a stateful chain-of-conversation turn, section jump, sub-topic deep dive, remediation, or wrap-up (`runTutorSessionTurn`)
  Future<Map<String, dynamic>> runTutorSessionTurn({
    required String sessionId,
    required String action, // 'chat' | 'jump_section' | 'study_subtopic' | 'summarize_remaining' | 'remediate_gaps' | 'wrap_up'
    String? userMessage,
    String? sectionId,
    String? subTopicId,
    List<Map<String, dynamic>>? missedItems,
    String? studentName,
    String language = 'en',
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'runTutorSessionTurn',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await callable.call({
      'sessionId': sessionId,
      'action': action,
      if (userMessage != null && userMessage.isNotEmpty) 'userMessage': userMessage,
      if (sectionId != null && sectionId.isNotEmpty) 'sectionId': sectionId,
      if (subTopicId != null && subTopicId.isNotEmpty) 'subTopicId': subTopicId,
      if (missedItems != null && missedItems.isNotEmpty) 'missedItems': missedItems,
      if (studentName != null && studentName.isNotEmpty) 'studentName': studentName,
      'language': language,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Contextual Exam-Style Questions (Direct + Applied + Theory Marking Scheme) for a tutor response
  Future<Map<String, dynamic>> generateResponseExamQuestions({
    required String sessionId,
    required String messageId,
    required String subject,
    required String topic,
    required String level,
    required String conceptTitle,
    required String responseExcerpt,
    String language = 'en',
    bool forceRegenerate = false,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'generateResponseExamQuestions',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await callable.call({
      'sessionId': sessionId,
      'messageId': messageId,
      'subject': subject,
      'topic': topic,
      'level': level,
      'conceptTitle': conceptTitle,
      'responseExcerpt': responseExcerpt,
      'language': language,
      'forceRegenerate': forceRegenerate,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Tier 2 On-Demand HD Educational Illustration with shared `visual_library` cache (`generateTutorVisualIllustration`)
  Future<Map<String, dynamic>> generateTutorVisualIllustration({
    required String sessionId,
    required String messageId,
    required String conceptKey,
    required String title,
    required String prompt,
    required String subject,
    required String level,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'generateTutorVisualIllustration',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
    );
    final res = await callable.call({
      'sessionId': sessionId,
      'messageId': messageId,
      'conceptKey': conceptKey,
      'title': title,
      'prompt': prompt,
      'subject': subject,
      'level': level,
    });
    return Map<String, dynamic>.from(res.data as Map);
  }
}
