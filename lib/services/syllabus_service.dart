import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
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

  /// Streams list of all syllabuses for a user
  Stream<List<Syllabus>> streamUserSyllabuses(String userId) {
    return _userSyllabusesRef(userId)
        .where('status', isNotEqualTo: SyllabusStatus.archived.value)
        .snapshots()
        .map((snapshot) {
      return snapshot.docs
          .map((doc) => Syllabus.fromMap(doc.data(), id: doc.id))
          .toList()
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    });
  }

  /// Gets list of all syllabuses for a user with offline cache fallback
  Future<List<Syllabus>> getUserSyllabuses(String userId) async {
    QuerySnapshot<Map<String, dynamic>> snapshot;
    try {
      snapshot = await _userSyllabusesRef(userId)
          .where('status', isNotEqualTo: SyllabusStatus.archived.value)
          .get();
    } catch (e) {
      debugPrint('[SyllabusService] Network fetch failed, falling back to offline cache: $e');
      try {
        snapshot = await _userSyllabusesRef(userId)
            .where('status', isNotEqualTo: SyllabusStatus.archived.value)
            .get(const GetOptions(source: Source.cache));
      } catch (cacheErr) {
        debugPrint('[SyllabusService] Cache fetch error: $cacheErr');
        return [];
      }
    }

    return snapshot.docs
        .map((doc) => Syllabus.fromMap(doc.data(), id: doc.id))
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
    QuerySnapshot<Map<String, dynamic>> snapshot;
    try {
      snapshot = await _userSyllabusesRef(userId)
          .where('status', isEqualTo: SyllabusStatus.active.value)
          .limit(1)
          .get();
    } catch (e) {
      debugPrint('[SyllabusService] Network get failed, falling back to offline cache: $e');
      try {
        snapshot = await _userSyllabusesRef(userId)
            .where('status', isEqualTo: SyllabusStatus.active.value)
            .limit(1)
            .get(const GetOptions(source: Source.cache));
      } catch (cacheErr) {
        return null;
      }
    }

    if (snapshot.docs.isNotEmpty) {
      return Syllabus.fromMap(snapshot.docs.first.data(), id: snapshot.docs.first.id);
    }
    return null;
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
}
