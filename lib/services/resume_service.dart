import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;
import '../utils/constants.dart';
import '../utils/app_logger.dart';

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
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'resumeId': resumeId}),
    );
    if (res.statusCode == 200) {
      return jsonDecode(res.body) as Map<String, dynamic>;
    }
    return null;
  }

  Future<bool> exportResume(String resumeId, {String format = 'docx'}) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.exportResumeEndpoint,
    );
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'resumeId': resumeId, 'format': format}),
    );
    return res.statusCode == 200;
  }

  Future<num?> calculateAtsScore(String resumeId) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.calculateAtsScoreEndpoint,
    );
    final res = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'resumeId': resumeId}),
    );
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
      final res = await http
          .post(
            url,
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'existingText': existingText,
              'target': target,
              'template': template,
            }),
          )
          .timeout(const Duration(seconds: 30));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        // The backend returns { text: "..." } or structured JSON.
        // For simple rewrite, we expect 'text' or 'rewritten' or just the body if it's a string.
        if (data is Map && data.containsKey('text')) {
          return data['text'] as String?;
        } else if (data is Map && data.containsKey('rewritten')) {
          return data['rewritten'] as String?;
        }
        // Fallback: try to stringify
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
      AppLogger.d('Calling optimizeResumeOnSubmit: $url', tag: 'Resume');
      final res = await http
          .post(
            url,
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'resumeData': resumeData,
              'targetJob': targetJob,
            }),
          )
          .timeout(
            const Duration(seconds: 60),
          ); // Longer timeout for full optimization

      AppLogger.d('Response status: ${res.statusCode}', tag: 'Resume');
      AppLogger.d('Response body: ${res.body}', tag: 'Resume');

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
    AppLogger.d('Sending to: $url', tag: 'Resume');
    AppLogger.d('Payload: resumeId=$resumeId, message=$message', tag: 'Resume');

    // Optimistic local write could be added here if needed
    final response = await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'resumeId': resumeId, 'message': message}),
    );

    AppLogger.d('Response status: ${response.statusCode}', tag: 'Resume');
    AppLogger.d('Response body: ${response.body}', tag: 'Resume');
  }

  Future<void> initializeResumeChat(String resumeId) async {
    final url = Uri.parse(
      Constants.functionsBaseUrl + Constants.resumeChatEndpoint,
    );
    await http.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'resumeId': resumeId, 'message': '__init__'}),
    );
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
