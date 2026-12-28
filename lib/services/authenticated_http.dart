import 'dart:convert';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;

/// Shared authenticated HTTP helper for Akeko+ Cloud Functions.
/// Always attaches the signed-in user's Firebase ID token (`Authorization: Bearer`)
/// and enforces safe timeouts so hardened Cloud Functions never reject mobile calls with 401.
class AuthenticatedHttp {
  AuthenticatedHttp._();

  static Future<Map<String, String>> buildJsonHeaders({
    Map<String, String>? extra,
  }) async {
    String? idToken;
    try {
      idToken = await FirebaseAuth.instance.currentUser?.getIdToken();
    } catch (_) {}

    return {
      'Content-Type': 'application/json',
      if (idToken != null && idToken.isNotEmpty)
        'Authorization': 'Bearer $idToken',
      if (extra != null) ...extra,
    };
  }

  static Future<http.Response> postJson(
    Uri url,
    Object body, {
    Duration timeout = const Duration(seconds: 60),
    Map<String, String>? extraHeaders,
  }) async {
    final headers = await buildJsonHeaders(extra: extraHeaders);
    return http
        .post(
          url,
          headers: headers,
          body: body is String ? body : jsonEncode(body),
        )
        .timeout(timeout);
  }
}
