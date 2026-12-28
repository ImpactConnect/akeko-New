import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import '../utils/constants.dart';
import '../utils/app_logger.dart';
import 'authenticated_http.dart';

class ResumeService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  Future<void> updateBasics(
    String resumeId, {
    required String title,
    required List<String> targetRoles,
  }) async {
    await _db.collection('resumes').doc(resumeId).update({
      'title': title,
      'targetRoles': targetRoles,
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<Map<String, dynamic>?> generateResume(String resumeId) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.generateResumeEndpoint,
    );
    final res = await AuthenticatedHttp.postJson(url, {'resumeId': resumeId});
    if (res.statusCode == 200) {
      return jsonDecode(res.body) as Map<String, dynamic>;
    }
    return null;
  }

  Future<bool> exportResume(String resumeId, {String format = 'docx'}) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.exportResumeEndpoint,
    );
    final res = await AuthenticatedHttp.postJson(
      url,
      {'resumeId': resumeId, 'format': format},
    );
    return res.statusCode == 200;
  }

  Future<num?> calculateAtsScore(String resumeId) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.calculateAtsScoreEndpoint,
    );
    final res = await AuthenticatedHttp.postJson(url, {'resumeId': resumeId});
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      return data['score'] as num?;
    }
    return null;
  }

  Future<String?> optimizeResume({
    required String existingText,
    required Map<String, dynamic> target,
    String template = 'ATS',
  }) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.optimizeExistingResumeEndpoint,
    );
    try {
      final res = await AuthenticatedHttp.postJson(
        url,
        {
          'existingText': existingText,
          'target': target,
          'template': template,
        },
        timeout: const Duration(seconds: 30),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map && data.containsKey('text')) {
          return data['text'] as String?;
        } else if (data is Map && data.containsKey('rewritten')) {
          return data['rewritten'] as String?;
        }
        return data.toString();
      }
    } catch (e) {
      AppLogger.e('Optimize error: $e', tag: 'Resume');
    }
    return null;
  }

  Future<Map<String, dynamic>?> optimizeResumeOnSubmit({
    required Map<String, dynamic> resumeData,
    required Map<String, dynamic> targetJob,
  }) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.optimizeResumeOnSubmitEndpoint,
    );
    try {
      final res = await AuthenticatedHttp.postJson(
        url,
        {
          'resumeData': resumeData,
          'targetJob': targetJob,
        },
        timeout: const Duration(seconds: 60),
      );
      if (res.statusCode == 200) {
        return jsonDecode(res.body) as Map<String, dynamic>;
      } else {
        AppLogger.e('Error: Server returned ${res.statusCode}', tag: 'Resume');
      }
    } catch (e) {
      AppLogger.e('Optimize on submit error: $e', tag: 'Resume');
    }
    return null;
  }

  Future<void> sendChatMessage(String resumeId, String message) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.resumeChatEndpoint,
    );
    await AuthenticatedHttp.postJson(
      url,
      {'resumeId': resumeId, 'message': message},
    );
  }

  Future<void> initializeResumeChat(String resumeId) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.resumeChatEndpoint,
    );
    await AuthenticatedHttp.postJson(
      url,
      {'resumeId': resumeId, 'message': '__init__'},
    );
  }

  // ===== Resume Studio V2 (2nd Gen Callables — full parity with Web App) =====

  Future<Map<String, dynamic>> generateAiResumeFromScratch({
    required String targetRole,
    required String experienceLevel,
    String industry = '',
    String skillsSummary = '',
    String educationSummary = '',
    String jobDescription = '',
  }) async {
    final fn = FirebaseFunctions.instance.httpsCallable(
      'generateAiResumeFromScratch',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await fn.call({
      'targetRole': targetRole,
      'experienceLevel': experienceLevel,
      'industry': industry,
      'skillsSummary': skillsSummary,
      'educationSummary': educationSummary,
      'jobDescription': jobDescription,
    });
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  Future<Map<String, dynamic>> parseAndOptimizeUploadedResume({
    required String rawResumeText,
    String targetRole = '',
    String jobDescription = '',
  }) async {
    final fn = FirebaseFunctions.instance.httpsCallable(
      'parseAndOptimizeUploadedResume',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await fn.call({
      'rawResumeText': rawResumeText,
      'targetRole': targetRole,
      'jobDescription': jobDescription,
    });
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  Future<Map<String, dynamic>> generateCandidatePositioningKit({
    required Map<String, dynamic> resumeData,
    required String targetRole,
    String jobDescription = '',
  }) async {
    final fn = FirebaseFunctions.instance.httpsCallable(
      'generateCandidatePositioningKit',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await fn.call({
      'resumeData': resumeData,
      'targetRole': targetRole,
      'jobDescription': jobDescription,
    });
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  Future<Map<String, dynamic>> finetuneEntireResumeDraft({
    required Map<String, dynamic> resumeData,
    required String instruction,
    String targetRole = '',
  }) async {
    final fn = FirebaseFunctions.instance.httpsCallable(
      'finetuneEntireResumeDraft',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await fn.call({
      'resumeData': resumeData,
      'instruction': instruction,
      'targetRole': targetRole,
    });
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  Future<Map<String, dynamic>> chatResumeCoachV2({
    required Map<String, dynamic> resumeData,
    required String message,
    List<Map<String, dynamic>> history = const [],
    String targetRole = '',
  }) async {
    final fn = FirebaseFunctions.instance.httpsCallable(
      'chatResumeCoachV2',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
    );
    final res = await fn.call({
      'resumeData': resumeData,
      'message': message,
      'history': history,
      'targetRole': targetRole,
    });
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> messagesStream(String resumeId) {
    return _db
        .collection('resumes')
        .doc(resumeId)
        .collection('chat')
        .orderBy('createdAt', descending: false)
        .snapshots();
  }
}
