import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;
import '../utils/constants.dart';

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
}
