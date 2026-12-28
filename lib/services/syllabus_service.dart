import 'dart:convert';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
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

  /// Fetches real-time sanitized syllabus configuration from Firestore
  Future<SyllabusConfig> getAdminConfig() async {
    try {
      final pubDoc = await _db.doc('syllabus_ai/public_status').get();
      if (pubDoc.exists && pubDoc.data() != null) {
        return SyllabusConfig.fromMap(pubDoc.data()!);
      }
      final doc = await _db.doc('syllabus_ai/config').get();
      if (doc.exists) {
        final data = doc.data() ?? {};
        final general = (data['general'] as Map<String, dynamic>?) ?? data;
        return SyllabusConfig.fromMap(general);
      }
    } catch (e) {
      debugPrint('[SyllabusService] Using default syllabus config fallback: $e');
      try {
        final cachedDoc = await _db.doc('syllabus_ai/public_status').get(const GetOptions(source: Source.cache));
        if (cachedDoc.exists && cachedDoc.data() != null) {
          return SyllabusConfig.fromMap(cachedDoc.data()!);
        }
      } catch (_) {}
    }
    return SyllabusConfig.defaultConfig();
  }

  /// Streams sanitized syllabus configuration live updates
  Stream<SyllabusConfig> streamAdminConfig() {
    return _db.doc('syllabus_ai/public_status').snapshots().map((snapshot) {
      if (!snapshot.exists) return SyllabusConfig.defaultConfig();
      return SyllabusConfig.fromMap(snapshot.data() ?? {});
    }).handleError((err) {
      debugPrint('[SyllabusService] Stream fallback to default config: $err');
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

    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    final response = await _client.post(
      Uri.parse(endpoint),
      headers: {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      },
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
    final data = await callSyllabusTopicTutorFull(
      subject: subject,
      examType: examType,
      level: level,
      moduleTitle: moduleTitle,
      topicTitle: topicTitle,
      objectives: objectives,
      language: language,
      action: action,
      history: history,
      userMessage: userMessage,
      missedConcepts: missedConcepts,
    );
    return data['reply']?.toString() ?? '';
  }

  /// Rich version of `syllabusTopicTutor` returning `reply`, `masteryCheck`,
  /// `suggestedVisual`, `suggestedVisuals`, and `visualPlacement`.
  Future<Map<String, dynamic>> callSyllabusTopicTutorFull({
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
    String diagramMode = 'auto_inline',
    List<String>? subtopics,
    List<Map<String, dynamic>>? learningSteps,
    List<String>? examFocusNotes,
    int? activeStepIndex,
    String? focusedSubtopic,
    List<String>? coveredSubtopics,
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
      'diagramMode': diagramMode,
      if (subtopics != null && subtopics.isNotEmpty) 'subtopics': subtopics,
      if (learningSteps != null && learningSteps.isNotEmpty)
        'learningSteps': learningSteps,
      if (examFocusNotes != null && examFocusNotes.isNotEmpty)
        'examFocusNotes': examFocusNotes,
      if (activeStepIndex != null) 'activeStepIndex': activeStepIndex,
      if (focusedSubtopic != null && focusedSubtopic.isNotEmpty)
        'focusedSubtopic': focusedSubtopic,
      if (coveredSubtopics != null && coveredSubtopics.isNotEmpty)
        'coveredSubtopics': coveredSubtopics,
      if (userMessage != null && userMessage.isNotEmpty)
        'userMessage': userMessage,
      if (missedConcepts != null && missedConcepts.isNotEmpty)
        'missedConcepts': missedConcepts,
    });
    return Map<String, dynamic>.from(res.data as Map);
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

  /// Syncs up to 60 uncompleted syllabus topics into `users/{uid}/study_tasks`
  /// as dated study planner items (matching Web's `syncSyllabusToStudyPlanner`).
  Future<int> syncSyllabusToStudyPlanner({
    required String userId,
    required Syllabus syllabus,
  }) async {
    final batch = _db.batch();
    var count = 0;
    final now = DateTime.now();

    for (final mod in syllabus.modules) {
      for (final top in mod.topics) {
        if (top.isMastered || count >= 60) continue;
        final taskId = 'syl_${syllabus.id}_${top.id}'
            .replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
        final dueDate = now.add(Duration(days: count * 2 + 1));
        final ref = _db
            .collection('users')
            .doc(userId)
            .collection('study_tasks')
            .doc(taskId);
        batch.set(ref, {
          'title': '${syllabus.subject}: ${top.title}',
          'subject': syllabus.subject,
          'topic': top.title,
          'moduleTitle': mod.title,
          'syllabusId': syllabus.id,
          'topicId': top.id,
          'completed': false,
          'status': 'pending',
          'source': 'syllabus_sync',
          'dueDate': Timestamp.fromDate(dueDate),
          'estimatedMinutes': (top.estimatedHours * 60).clamp(30, 180),
          'updatedAt': FieldValue.serverTimestamp(),
          'createdAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
        count++;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
    return count;
  }

  /// Saves an edited/reviewed syllabus draft directly into `users/{uid}/syllabuses`.
  Future<String> saveReviewedSyllabusDraft({
    required String userId,
    required Map<String, dynamic> syllabusData,
  }) async {
    final ref = await _userSyllabusesRef(userId).add({
      ...syllabusData,
      'sourceType': syllabusData['sourceType'] ?? 'student_custom',
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
    return ref.id;
  }

  /// Updates an existing personal syllabus's title, term, strictSequential, or modules.
  Future<void> updatePersonalSyllabus({
    required String userId,
    required String syllabusId,
    required Map<String, dynamic> updates,
  }) async {
    await _userSyllabusesRef(userId).doc(syllabusId).set({
      ...updates,
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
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
    String diagramMode = 'auto_inline',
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
      'diagramMode': diagramMode,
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
    String? diagramMode,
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
      if (diagramMode != null && diagramMode.isNotEmpty) 'diagramMode': diagramMode,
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
    String source = 'tutor',
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'generateTutorVisualIllustration',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
    );
    final res = await callable.call({
      'source': source,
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

  /// Fetches dynamic visual pricing, Pro daily quota usage, and user credit balance.
  Future<Map<String, dynamic>> fetchVisualPricingAndUsage(String userId) async {
    final now = DateTime.now();
    final dayKey =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';

    var enabled = true;
    var creditCost = 3;
    var proDailyLimit = 8;
    var usedToday = 0;
    var isUnlimited = false;
    var spendableCredits = 0;

    try {
      final results = await Future.wait([
        _db.doc('app_config/credit_costs').get().catchError((_) => null as dynamic),
        _db
            .doc('tutor_ai/model_config/items/visual_engine')
            .get()
            .catchError((_) => null as dynamic),
        _db
            .collection('users')
            .doc(userId)
            .collection('visual_usage')
            .doc(dayKey)
            .get()
            .catchError((_) => null as dynamic),
        _db.collection('users').doc(userId).get().catchError((_) => null as dynamic),
      ]);

      final costsSnap = results[0] as DocumentSnapshot<Map<String, dynamic>>?;
      final visSnap = results[1] as DocumentSnapshot<Map<String, dynamic>>?;
      final usageSnap = results[2] as DocumentSnapshot<Map<String, dynamic>>?;
      final userSnap = results[3] as DocumentSnapshot<Map<String, dynamic>>?;

      final costs = costsSnap?.data() ?? const <String, dynamic>{};
      final vis = visSnap?.data() ?? const <String, dynamic>{};
      final usage = usageSnap?.data() ?? const <String, dynamic>{};
      final user = userSnap?.data() ?? const <String, dynamic>{};

      enabled = vis['enabled'] != false;
      final rawCost = vis['creditCost'] ??
          vis['credit_cost'] ??
          costs['tutor_visual_illustration'] ??
          3;
      if (rawCost is num && rawCost >= 0) creditCost = rawCost.round();

      final rawLimit = vis['proDailyLimit'] ?? vis['pro_daily_limit'] ?? 8;
      if (rawLimit is num && rawLimit >= 1) proDailyLimit = rawLimit.round();

      final rawUsed = usage['count'];
      if (rawUsed is num && rawUsed >= 0) usedToday = rawUsed.round();

      isUnlimited = user['is_unlimited'] == true || user['ai_unlimited'] == true;
      final aiCredits = (user['ai_credits'] as num?)?.toInt() ?? 0;
      final orgCredits = (user['org_credits'] as num?)?.toInt() ?? 0;
      spendableCredits = aiCredits + orgCredits;
    } catch (e) {
      debugPrint('[SyllabusService] fetchVisualPricingAndUsage fallback: $e');
    }

    return {
      'enabled': enabled,
      'creditCost': creditCost,
      'proDailyLimit': proDailyLimit,
      'usedToday': usedToday,
      'isUnlimited': isUnlimited,
      'spendableCredits': spendableCredits,
    };
  }

  /// Persists the user's preferred diagram mode (`auto_expand` | `off`).
  Future<void> saveDiagramModePreference(String userId, String mode) async {
    try {
      await _db.collection('users').doc(userId).set({
        'tutorPreferences': {
          'diagramMode': mode,
          'updatedAt': FieldValue.serverTimestamp(),
        },
      }, SetOptions(merge: true));
    } catch (_) {}
  }

  /// Persists the user's preferred tutor language (`en` | `yo` | `ig` | `ha` | `pidgin`).
  Future<void> savePreferredLanguage(String userId, String language) async {
    try {
      await _db.collection('users').doc(userId).set({
        'preferredLanguage': language,
        'preferred_voice_language': language,
      }, SetOptions(merge: true));
    } catch (_) {}
  }

  /// Records an inline Check Your Understanding result into `weakness_progress`.
  Future<void> recordInlineMasteryCheckResult({
    required String userId,
    required String subject,
    required String topic,
    required String conceptTag,
    required bool isCorrect,
  }) async {
    try {
      final docId = '${subject}_$conceptTag'
          .toLowerCase()
          .replaceAll(RegExp(r'[^a-z0-9]+'), '_')
          .replaceAll(RegExp(r'^_+|_+$'), '');
      final safeId = docId.length > 75
          ? docId.substring(0, 75)
          : (docId.isNotEmpty ? docId : 'check_${DateTime.now().millisecondsSinceEpoch}');

      await _db
          .collection('users')
          .doc(userId)
          .collection('weakness_progress')
          .doc(safeId)
          .set({
        'subject': subject,
        'topic': topic,
        'focusLabel': conceptTag,
        'scorePercent': isCorrect ? 100 : 0,
        'passed': isCorrect,
        'status': isCorrect ? 'mastered' : 'needs_boost',
        'source': 'tutor_inline_mastery_check',
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    } catch (e) {
      debugPrint('[SyllabusService] recordInlineMasteryCheckResult error: $e');
    }
  }

  /// Promotes a Guided Tutor outline into a persistent Student Syllabus (matches Web).
  Future<String> promoteOutlineToSyllabus({
    required String userId,
    required String subject,
    required String topic,
    required String level,
    required String mode,
    String? noteSummary,
    required List<Map<String, dynamic>> outline,
  }) async {
    final sections = outline.isNotEmpty
        ? outline
        : [
            {
              'id': 'sec_1',
              'title': topic,
              'summary': 'Core study concepts',
              'completed': false,
            },
          ];

    final topics = sections.asMap().entries.map((entry) {
      final idx = entry.key;
      final sec = entry.value;
      final completed = sec['completed'] == true;
      final title = sec['title']?.toString() ?? 'Section ${idx + 1}';
      final summary = sec['summary']?.toString() ?? 'Master $title';
      return {
        'id': 'top_1_${idx + 1}',
        'title': title,
        'order': idx + 1,
        'weekNumber': idx + 1,
        'isHighYield': idx == 0,
        'estimatedHours': 2,
        'objectives': [summary],
        'status': completed ? 'mastered' : (idx == 0 ? 'ready' : 'not_started'),
        'completed': completed,
        'masteryScore': completed ? 100 : null,
        'mockScore': completed ? 100 : null,
        'attemptsCount': 0,
      };
    }).toList();

    final masteredCount = topics.where((t) => t['completed'] == true).length;
    final pct = topics.isNotEmpty
        ? ((masteredCount / topics.length) * 100).round()
        : 0;
    final firstIncomplete = topics.firstWhere(
      (t) => t['completed'] != true,
      orElse: () => topics.first,
    );

    final ref = await _userSyllabusesRef(userId).add({
      'subject': subject,
      'examType':
          mode == 'upload_note' ? 'Uploaded Note Path' : 'Guided Study Path',
      'term': topic,
      'level': level,
      'overview':
          (noteSummary != null && noteSummary.isNotEmpty)
              ? noteSummary
              : 'Converted from AI Tutor session: $topic',
      'estimatedTotalHours': topics.length * 2,
      'totalTopics': topics.length,
      'masteredTopics': masteredCount,
      'overallMasteryPercent': pct,
      'strictSequential': false,
      'sourceType': 'student_custom',
      'currentModuleId': 'mod_1',
      'currentTopicId': firstIncomplete['id'],
      'modules': [
        {
          'id': 'mod_1',
          'title': topic,
          'order': 1,
          'estimatedHours': topics.length * 2,
          'topics': topics,
        },
      ],
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
    return ref.id;
  }

  /// Generates TTS audio URL for an AI Tutor message via `/generateTTS`.
  Future<String> generateTutorTtsUrl({
    required String uid,
    required String sessionId,
    required String text,
    String language = 'en',
  }) async {
    final cleaned = text
        .replaceAll(RegExp(r'\$\$[\s\S]*?\$\$'), ' formula ')
        .replaceAll(RegExp(r'[*#`_~>]'), ' ')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
    final clipped =
        cleaned.length > 1200 ? cleaned.substring(0, 1200) : cleaned;
    if (clipped.isEmpty) throw Exception('Nothing to read aloud.');

    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    final resp = await _client
        .post(
          Uri.parse(
            '${Constants.functionsBaseUrl}${Constants.generateTutorTtsEndpoint}',
          ),
          headers: {
            'Content-Type': 'application/json',
            if (token != null) 'Authorization': 'Bearer $token',
          },
          body: jsonEncode({
            'uid': uid,
            'sessionId': sessionId,
            'text': clipped,
            'language': language,
          }),
        )
        .timeout(const Duration(seconds: 45));

    if (resp.statusCode != 200) {
      throw Exception('Audio generation failed (HTTP ${resp.statusCode}).');
    }
    final body = jsonDecode(resp.body) as Map<String, dynamic>;
    final url = (body['voice_url'] ?? '').toString();
    if (url.isEmpty) throw Exception('No audio URL returned.');
    return url;
  }

  /// Uploads a recorded voice note and transcribes it via `/processAudioForSTT`.
  Future<String> transcribeVoiceNote({
    required String uid,
    required String sessionId,
    required String localFilePath,
    String language = 'en-US',
  }) async {
    final file = File(localFilePath);
    if (!await file.exists()) throw Exception('Recorded audio file not found.');

    final storagePath =
        'users/$uid/tutor_sessions/$sessionId/stt_${DateTime.now().millisecondsSinceEpoch}.m4a';
    final ref = FirebaseStorage.instance.ref(storagePath);
    await ref.putFile(file);
    final audioUrl = await ref.getDownloadURL();

    final token = await FirebaseAuth.instance.currentUser?.getIdToken();
    final resp = await _client
        .post(
          Uri.parse(
            '${Constants.functionsBaseUrl}${Constants.processAudioForSttEndpoint}',
          ),
          headers: {
            'Content-Type': 'application/json',
            if (token != null) 'Authorization': 'Bearer $token',
          },
          body: jsonEncode({
            'uid': uid,
            'sessionId': sessionId,
            'audio_url': audioUrl,
            'language': language,
          }),
        )
        .timeout(const Duration(seconds: 45));

    if (resp.statusCode != 200) {
      throw Exception('Speech transcription failed (HTTP ${resp.statusCode}).');
    }
    final body = jsonDecode(resp.body) as Map<String, dynamic>;
    return (body['transcript'] ?? '').toString().trim();
  }

  /// Loads rich syllabus topic chat messages (including diagrams & mastery checks).
  Future<List<Map<String, dynamic>>> fetchRichTopicChatHistory({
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
          .map((m) => Map<String, dynamic>.from(m))
          .where((m) => (m['content']?.toString().isNotEmpty ?? false))
          .toList();
    } catch (_) {
      return [];
    }
  }

  /// Saves rich syllabus topic chat messages (including diagrams & mastery checks).
  Future<void> saveRichTopicChatHistory({
    required String userId,
    required String syllabusId,
    required String topicId,
    required List<Map<String, dynamic>> messages,
  }) async {
    final safeId = topicId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
    try {
      final trimmed =
          messages.length > 40 ? messages.sublist(messages.length - 40) : messages;
      await _userSyllabusesRef(userId)
          .doc(syllabusId)
          .collection('topic_chats')
          .doc(safeId)
          .set({
        'topicId': topicId,
        'messages': trimmed,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    } catch (_) {}
  }
}
