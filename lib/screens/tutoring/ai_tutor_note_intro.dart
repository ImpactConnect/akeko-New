import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:path/path.dart' as p;
import '../../routes/app_routes.dart';
import '../../utils/constants.dart';

class AITutorNoteIntroPage extends StatefulWidget {
  const AITutorNoteIntroPage({super.key});

  @override
  State<AITutorNoteIntroPage> createState() => _AITutorNoteIntroPageState();
}

class _AITutorNoteIntroPageState extends State<AITutorNoteIntroPage> {
  final _db = FirebaseFirestore.instance;
  final _storage = FirebaseStorage.instance;
  final _imagePicker = ImagePicker();
  String? _sessionId;
  bool _creatingSession = true;
  bool _processing = false;
  final List<_Attachment> _attachments = [];

  @override
  void initState() {
    super.initState();
    _ensureSession();
  }

  Future<void> _ensureSession() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      setState(() => _creatingSession = false);
      return;
    }
    final doc = _db
        .collection('users')
        .doc(user.uid)
        .collection('tutor_sessions')
        .doc();
    try {
      await doc.set({
        'subject': 'Note Study',
        'level': 'General',
        'topic': '',
        'mode': 'note',
        'created_at': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
      });
      setState(() {
        _sessionId = doc.id;
        _creatingSession = false;
      });
    } catch (e) {
      setState(() => _creatingSession = false);
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Could not start session: $e')));
    }
  }

  Future<void> _pickAndUploadFile() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || _sessionId == null) return;
    try {
      final result = await FilePicker.platform.pickFiles(allowMultiple: true);
      if (result == null || result.files.isEmpty) return;
      for (final file in result.files) {
        final path = file.path;
        if (path == null) continue;
        final size = file.size;
        if (size > 10 * 1024 * 1024) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('${file.name}: exceeds 10MB limit')),
          );
          continue;
        }
        final ext = (file.extension ?? '').toLowerCase();
        final name = '${DateTime.now().millisecondsSinceEpoch}_${file.name}';
        final uploadRef = _storage.ref().child(
          'users/${user.uid}/tutor_sessions/${_sessionId}/attachments/$name',
        );
        await uploadRef.putFile(File(path));
        final url = await uploadRef.getDownloadURL();
        setState(() {
          _attachments.add(
            _Attachment(type: 'file', label: file.name, url: url, ext: ext),
          );
        });
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(_sessionId)
            .collection('messages')
            .add({
              'role': 'user',
              'type': 'file',
              'content': file.name,
              'url': url,
              'extra': {'size': size, 'extension': ext},
              'createdAt': FieldValue.serverTimestamp(),
            });
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(_sessionId)
            .update({'last_updated': FieldValue.serverTimestamp()});
        // Notify backend for document processing (pdf/docx/txt supported)
        if (['pdf', 'docx', 'txt'].contains(ext)) {
          unawaited(_notifyDocumentProcessor(user.uid, url, ext));
        } else if (['ppt', 'pptx'].contains(ext)) {
          // Preview support only; will be ignored by processor
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'PPT support is coming soon; uploaded for reference',
              ),
            ),
          );
        }
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to attach file(s): $e')));
    }
  }

  Future<void> _captureImage() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || _sessionId == null) return;
    try {
      final xFile = await _imagePicker.pickImage(
        source: ImageSource.camera,
        imageQuality: 80,
      );
      if (xFile == null) return;
      final name = '${DateTime.now().millisecondsSinceEpoch}.jpg';
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${_sessionId}/images/$name',
      );
      await uploadRef.putFile(File(xFile.path));
      final url = await uploadRef.getDownloadURL();
      setState(() {
        _attachments.add(
          _Attachment(type: 'image', label: 'Image', url: url, ext: 'jpg'),
        );
      });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .collection('messages')
          .add({
            'role': 'user',
            'type': 'image',
            'content': 'Image',
            'url': url,
            'createdAt': FieldValue.serverTimestamp(),
          });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});
      unawaited(_notifyImageOcr(user.uid, url));
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to capture image: $e')));
    }
  }

  Future<void> _pickImageFromGallery() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || _sessionId == null) return;
    try {
      final xFile = await _imagePicker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 80,
      );
      if (xFile == null) return;
      final name = '${DateTime.now().millisecondsSinceEpoch}.jpg';
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${_sessionId}/images/$name',
      );
      await uploadRef.putFile(File(xFile.path));
      final url = await uploadRef.getDownloadURL();
      setState(() {
        _attachments.add(
          _Attachment(type: 'image', label: 'Image', url: url, ext: 'jpg'),
        );
      });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .collection('messages')
          .add({
            'role': 'user',
            'type': 'image',
            'content': 'Image',
            'url': url,
            'createdAt': FieldValue.serverTimestamp(),
          });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});
      unawaited(_notifyImageOcr(user.uid, url));
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to pick image: $e')));
    }
  }

  Future<void> _notifyDocumentProcessor(
    String uid,
    String url,
    String ext,
  ) async {
    try {
      final appCheck = FirebaseAppCheck.instance;
      final token = await appCheck.getToken();
      final appCheckToken = token ?? '';

      final endpoint =
          '${Constants.functionsBaseUrl}${Constants.processDocumentForStudyEndpoint}';
      final payload = jsonEncode({
        'uid': uid,
        'sessionId': _sessionId,
        'file_url': url,
        'file_type': ext,
      });
      final Map<String, String> headers = {
        'Content-Type': 'application/json',
        'X-Firebase-AppCheck': appCheckToken,
      };

      debugPrint(
        '[TutorNoteIntro][Doc] POST init: ' +
            jsonEncode({
              'endpoint': endpoint,
              'sessionId': _sessionId,
              'file_url': url,
              'file_type': ext,
              'appCheckTokenLen': appCheckToken.length,
            }),
      );

      final resp = await http
          .post(Uri.parse(endpoint), headers: headers, body: payload)
          .timeout(const Duration(seconds: 15));

      debugPrint(
        '[TutorNoteIntro][Doc] Response: ' +
            jsonEncode({
              'status': resp.statusCode,
              'ok': resp.statusCode >= 200 && resp.statusCode < 300,
              'bodyPreview': resp.body.substring(
                0,
                resp.body.length > 300 ? 300 : resp.body.length,
              ),
            }),
      );
    } catch (e) {
      debugPrint(
        '[TutorNoteIntro][Doc] Error: ' + jsonEncode({'err': e.toString()}),
      );
    }
  }

  Future<void> _notifyImageOcr(String uid, String url) async {
    try {
      final appCheck = FirebaseAppCheck.instance;
      final token = await appCheck.getToken();
      final appCheckToken = token ?? '';

      final endpoint =
          '${Constants.functionsBaseUrl}${Constants.processImageForOcrEndpoint}';
      final payload = jsonEncode({
        'uid': uid,
        'sessionId': _sessionId,
        'image_url': url,
      });
      final Map<String, String> headers = {
        'Content-Type': 'application/json',
        'X-Firebase-AppCheck': appCheckToken,
      };

      debugPrint(
        '[TutorNoteIntro][OCR] POST init: ' +
            jsonEncode({
              'endpoint': endpoint,
              'sessionId': _sessionId,
              'image_url': url,
              'appCheckTokenLen': appCheckToken.length,
            }),
      );

      final resp = await http
          .post(Uri.parse(endpoint), headers: headers, body: payload)
          .timeout(const Duration(seconds: 15));

      debugPrint(
        '[TutorNoteIntro][OCR] Response: ' +
            jsonEncode({
              'status': resp.statusCode,
              'ok': resp.statusCode >= 200 && resp.statusCode < 300,
              'bodyPreview': resp.body.substring(
                0,
                resp.body.length > 300 ? 300 : resp.body.length,
              ),
            }),
      );
    } catch (e) {
      debugPrint(
        '[TutorNoteIntro][OCR] Error: ' + jsonEncode({'err': e.toString()}),
      );
    }
  }

  void _continueToChat() {
    if (_sessionId == null) return;
    Navigator.pushNamed(
      context,
      AppRoutes.aiTutorChat,
      arguments: {
        'sessionId': _sessionId,
        'subject': 'Note Study',
        'level': 'General',
        'topic': '',
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Study from your note')),
      body: _creatingSession
          ? const Center(child: CircularProgressIndicator())
          : Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Intro card
                  Card(
                    elevation: 3,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Padding(
                            padding: EdgeInsets.only(right: 12, top: 2),
                            child: Icon(Icons.info_outline),
                          ),
                          Expanded(
                            child: Text(
                              // Rephrased guidance per request
                              'Upload an image or file of what you\'re working on. I\'ll break it down with clear, step-by-step guidance to help you learn the concepts in your note and figure out how to get the answer.',
                              style: theme.textTheme.bodyMedium,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  // Upload options card with a single row of icon buttons
                  Card(
                    elevation: 3,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Upload options',
                            style: theme.textTheme.titleSmall,
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: ElevatedButton.icon(
                                  onPressed: _processing
                                      ? null
                                      : _pickAndUploadFile,
                                  icon: const Icon(Icons.upload_file_outlined),
                                  label: const Text('Document'),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: OutlinedButton.icon(
                                  onPressed: _processing ? null : _captureImage,
                                  icon: const Icon(Icons.camera_alt_outlined),
                                  label: const Text('Camera'),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: OutlinedButton.icon(
                                  onPressed: _processing
                                      ? null
                                      : _pickImageFromGallery,
                                  icon: const Icon(
                                    Icons.photo_library_outlined,
                                  ),
                                  label: const Text('Gallery'),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  // Attachments card
                  Expanded(
                    child: Card(
                      elevation: 2,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(8),
                        child: _attachments.isEmpty
                            ? const Center(
                                child: Text('No uploads yet. Add your notes.'),
                              )
                            : ListView.separated(
                                itemCount: _attachments.length,
                                separatorBuilder: (_, __) =>
                                    const SizedBox(height: 8),
                                itemBuilder: (_, i) {
                                  final a = _attachments[i];
                                  return Card(
                                    elevation: 0,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      side: BorderSide(
                                        color: theme.colorScheme.outlineVariant,
                                      ),
                                    ),
                                    child: ListTile(
                                      leading: CircleAvatar(
                                        backgroundColor:
                                            theme.colorScheme.primaryContainer,
                                        child: Icon(
                                          a.type == 'image'
                                              ? Icons.image_outlined
                                              : Icons
                                                    .insert_drive_file_outlined,
                                        ),
                                      ),
                                      title: Text(
                                        a.label,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      subtitle: Text(
                                        a.type == 'image'
                                            ? 'Image'
                                            : (a.ext?.toUpperCase() ?? 'File'),
                                      ),
                                      trailing: const Icon(
                                        Icons.check_circle,
                                        color: Colors.green,
                                      ),
                                    ),
                                  );
                                },
                              ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: _attachments.isEmpty ? null : _continueToChat,
                      icon: const Icon(Icons.arrow_forward),
                      label: const Text('Continue to Tutor Chat'),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}

class _Attachment {
  final String type; // image | file
  final String label;
  final String url;
  final String? ext;
  _Attachment({
    required this.type,
    required this.label,
    required this.url,
    this.ext,
  });
}
