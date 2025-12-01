import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:cloud_functions/cloud_functions.dart'; // Add this import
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
  
  // OPTIMIZATION: HTTP connection pooling
  static final http.Client _httpClient = http.Client();
  
  // OPTIMIZATION: Track upload progress
  final Map<String, double> _uploadProgress = {};
  
  // HISTORY: Recent notes list
  List<Map<String, dynamic>> _recentNotes = [];
  bool _loadingHistory = true;

  @override
  void initState() {
    super.initState();
    _ensureSession();
    _fetchRecentNotes();
  }

  Future<void> _fetchRecentNotes() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    
    try {
      // Fetch last 10 note sessions
      final sessions = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .where('mode', isEqualTo: 'note')
          .orderBy('last_updated', descending: true)
          .limit(10)
          .get();

      final List<Map<String, dynamic>> notes = [];
      
      for (var doc in sessions.docs) {
        final data = doc.data();
        // Check if metadata exists on session (future optimization)
        if (data.containsKey('file_name') && data.containsKey('file_url')) {
           notes.add({
             'sessionId': doc.id,
             'fileName': data['file_name'],
             'fileUrl': data['file_url'],
             'type': data['file_type'] ?? 'file',
             'date': (data['last_updated'] as Timestamp?)?.toDate(),
           });
           continue;
        }
        
        // Fallback: Check messages for this session
        final msgs = await doc.reference
            .collection('messages')
            .where('type', whereIn: ['file', 'image'])
            .limit(1)
            .get();
            
        if (msgs.docs.isNotEmpty) {
          final m = msgs.docs.first.data();
          notes.add({
            'sessionId': doc.id,
            'fileName': m['content'] ?? 'Untitled Note',
            'fileUrl': m['url'],
            'type': m['type'],
            'date': (data['last_updated'] as Timestamp?)?.toDate(),
          });
        }
      }
      
      if (mounted) {
        setState(() {
          _recentNotes = notes;
          _loadingHistory = false;
        });
      }
    } catch (e) {
      debugPrint('Error fetching history: $e');
      if (mounted) setState(() => _loadingHistory = false);
    }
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

  // OPTIMIZATION: Parallel file upload with optimistic UI and progress tracking
  Future<void> _pickAndUploadFile() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || _sessionId == null) return;
    try {
      final result = await FilePicker.platform.pickFiles(allowMultiple: true);
      if (result == null || result.files.isEmpty) return;
      
      // OPTIMIZATION: Process all files in parallel
      final uploadFutures = result.files.map((file) => _uploadSingleFile(user.uid, file));
      await Future.wait(uploadFutures);
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to attach file(s): $e')),
      );
    }
  }
  
  // OPTIMIZATION: Extract single file upload logic for parallel processing
  Future<void> _uploadSingleFile(String uid, PlatformFile file) async {
    final path = file.path;
    if (path == null) return;
    
    final size = file.size;
    if (size > 10 * 1024 * 1024) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('${file.name}: exceeds 10MB limit')),
        );
      }
      return;
    }
    
    final ext = (file.extension ?? '').toLowerCase();
    final name = '${DateTime.now().millisecondsSinceEpoch}_${file.name}';
    
    // OPTIMIZATION: Add attachment immediately with 'uploading' status (optimistic UI)
    final attachmentId = DateTime.now().millisecondsSinceEpoch.toString();
    if (mounted) {
      setState(() {
        _attachments.add(_Attachment(
          type: 'file',
          label: file.name,
          url: attachmentId, // Temporary ID
          ext: ext,
          status: 'uploading',
          progress: 0.0,
        ));
      });
    }
    
    try {
      final uploadRef = _storage.ref().child(
        'users/$uid/tutor_sessions/$_sessionId/attachments/$name',
      );
      
      // OPTIMIZATION: Track upload progress
      final uploadTask = uploadRef.putFile(File(path));
      uploadTask.snapshotEvents.listen((snapshot) {
        final progress = snapshot.bytesTransferred / snapshot.totalBytes;
        if (mounted) {
          setState(() {
            final index = _attachments.indexWhere((a) => a.url == attachmentId);
            if (index >= 0) {
              _attachments[index] = _attachments[index].copyWith(progress: progress);
            }
          });
        }
      });
      
      await uploadTask;
      final url = await uploadRef.getDownloadURL();
      
      // Update attachment with final URL and 'processing' status
      if (mounted) {
        setState(() {
          final index = _attachments.indexWhere((a) => a.url == attachmentId);
          if (index >= 0) {
            _attachments[index] = _attachments[index].copyWith(
              url: url,
              status: 'processing',
              progress: 1.0,
            );
          }
        });
      }
      
      // Save to Firestore - ONLY update session metadata, do NOT add a user message
      await _db
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .update({
            'last_updated': FieldValue.serverTimestamp(),
            'file_name': file.name, // Save metadata for history
            'file_url': url,
            'file_type': 'file',
          });
      
      //Update status to complete temporarily (processing status will be updated by backend)
      if (mounted) {
        setState(() {
          final index = _attachments.indexWhere((a) => a.url == url);
          if (index >= 0) {
            _attachments[index] = _attachments[index].copyWith(status: 'complete');
          }
        });
      }
      
      // Notify backend for document processing
      if (['pdf', 'docx', 'txt'].contains(ext)) {
        final success = await _notifyDocumentProcessor(uid, url, ext);
        if (!success && mounted) {
           setState(() {
            final index = _attachments.indexWhere((a) => a.url == url);
            if (index >= 0) {
              _attachments[index] = _attachments[index].copyWith(
                status: 'error',
                errorMessage: 'Processing failed. Check internet.',
              );
            }
          });
        } else if (success && mounted) {
           // Navigate to chat on success
           Navigator.pushNamed(
             context,
             AppRoutes.aiTutorChat,
             arguments: {
               'sessionId': _sessionId,
               'subject': 'Note Study',
               'level': 'General',
               'topic': '',
               'fileName': file.name, // Pass filename for welcome message
             },
           );
        }
      } else if (['ppt', 'pptx'].contains(ext)) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('PPT support is coming soon; uploaded for reference'),
            ),
          );
        }
      }
    } catch (e) {
      // Update attachment with error status
      if (mounted) {
        setState(() {
          final index = _attachments.indexWhere((a) => a.url == attachmentId || a.label == file.name);
          if (index >= 0) {
            _attachments[index] = _attachments[index].copyWith(
              status: 'error',
              errorMessage: e.toString(),
            );
          }
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to upload ${file.name}: $e')),
        );
      }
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
      
      final success = await _notifyImageOcr(user.uid, url);
      if (!success && mounted) {
         setState(() {
            final index = _attachments.indexWhere((a) => a.url == url);
            if (index >= 0) {
              _attachments[index] = _attachments[index].copyWith(
                status: 'error',
                errorMessage: 'Processing failed. Check internet.',
              );
            }
          });
      }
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
          .update({
            'last_updated': FieldValue.serverTimestamp(),
            'file_name': 'Captured Image', // Save metadata for history
            'file_url': url,
            'file_type': 'image',
          });
      
      final success = await _notifyImageOcr(user.uid, url);
      if (!success && mounted) {
         setState(() {
            final index = _attachments.indexWhere((a) => a.url == url);
            if (index >= 0) {
              _attachments[index] = _attachments[index].copyWith(
                status: 'error',
                errorMessage: 'Processing failed. Check internet.',
              );
            }
          });
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to pick image: $e')));
    }
  }

  Future<bool> _notifyDocumentProcessor(
    String uid,
    String url,
    String ext,
  ) async {
    try {
      // Check connectivity first
      try {
        final result = await InternetAddress.lookup('google.com');
        if (result.isEmpty || result[0].rawAddress.isEmpty) {
          throw SocketException('No internet');
        }
      } catch (_) {
        debugPrint('[TutorNoteIntro] No internet connection');
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('No internet connection. Please check your network.')),
          );
        }
        return false;
      }

      debugPrint('[TutorNoteIntro][Doc] Calling processDocumentForStudy (HTTP)...');
      
      final endpointUrl = Uri.parse('${Constants.functionsBaseUrl}${Constants.processDocumentForStudyEndpoint}');
      final response = await http.post(
        endpointUrl,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'uid': uid,
          'sessionId': _sessionId,
          'file_url': url,
          'file_type': ext,
        }),
      );

      if (response.statusCode == 200) {
        debugPrint('[TutorNoteIntro][Doc] Success: ${response.body}');
        return true;
      } else {
        debugPrint('[TutorNoteIntro][Doc] HTTP Error: ${response.statusCode} - ${response.body}');
        if (mounted) {
           ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Processing failed: ${response.statusCode}')),
          );
        }
        return false;
      }
    } catch (e) {
      debugPrint('[TutorNoteIntro][Doc] Error: $e');
      return false;
    }
  }

  Future<bool> _notifyImageOcr(String uid, String url) async {
    try {
      debugPrint('[TutorNoteIntro][OCR] Calling processImageForOCR (Callable)...');
      
      // Force token refresh to avoid UNAUTHENTICATED errors
      await FirebaseAuth.instance.currentUser?.getIdToken(true);
      
      final callable = FirebaseFunctions.instance.httpsCallable('processImageForOCR');
      final result = await callable.call({
        'uid': uid,
        'sessionId': _sessionId,
        'image_url': url,
      });

      debugPrint('[TutorNoteIntro][OCR] Result: ${result.data}');
      return true;
    } catch (e) {
      debugPrint('[TutorNoteIntro][OCR] Error: $e');
      return false;
    }
  }

  Future<void> _reuseNote(Map<String, dynamic> note) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    
    setState(() => _processing = true);
    
    try {
      // Create NEW session
      final doc = _db.collection('users').doc(user.uid).collection('tutor_sessions').doc();
      final newSessionId = doc.id;
      
      await doc.set({
        'subject': 'Note Study',
        'level': 'General',
        'topic': note['fileName'],
        'mode': 'note',
        'file_name': note['fileName'],
        'file_url': note['fileUrl'],
        'file_type': note['type'],
        'created_at': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
      });
      
      // Add file message
      await doc.collection('messages').add({
        'role': 'user',
        'type': note['type'],
        'content': note['fileName'],
        'url': note['fileUrl'],
        'createdAt': FieldValue.serverTimestamp(),
      });
      
      setState(() {
        _sessionId = newSessionId;
      });
      
      // Trigger processing with the NEW session ID
      bool success = true;
      if (note['type'] == 'image') {
        success = await _notifyImageOcr(user.uid, note['fileUrl']);
      } else {
        String ext = 'pdf'; // Default fallback
        if (note['fileName'].toString().toLowerCase().endsWith('.docx')) ext = 'docx';
        if (note['fileName'].toString().toLowerCase().endsWith('.txt')) ext = 'txt';
        success = await _notifyDocumentProcessor(user.uid, note['fileUrl'], ext);
      }

      if (!success) {
        if (mounted) {
           ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Failed to process note. Check internet connection.')),
          );
        }
        return; // Do not navigate
      }

      // Navigate
      if (mounted) {
        Navigator.pushNamed(
          context,
          AppRoutes.aiTutorChat,
          arguments: {
            'sessionId': newSessionId,
            'subject': 'Note Study',
            'level': 'General',
            'topic': note['fileName'],
          },
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to reuse note: $e')),
      );
    } finally {
      if (mounted) setState(() => _processing = false);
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
                                  IconData iconData;
                                  Color? iconColor;
                                  Widget? trailing;
                                  
                                  // OPTIMIZATION: Status-based UI
                                  switch (a.status) {
                                    case 'uploading':
                                      iconData = Icons.cloud_upload;
                                      iconColor = Colors.blue;
                                      trailing = SizedBox(
                                        width: 60,
                                        child: Column(
                                          mainAxisAlignment: MainAxisAlignment.center,
                                          children: [
                                            LinearProgressIndicator(
                                              value: a.progress ?? 0.0,
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              '${((a.progress ?? 0.0) * 100).toInt()}%',
                                              style: const TextStyle(fontSize: 10),
                                            ),
                                          ],
                                        ),
                                      );
                                      break;
                                    case 'processing':
                                      iconData = Icons.hourglass_empty;
                                      iconColor = Colors.orange;
                                      trailing = const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(strokeWidth: 2),
                                      );
                                      break;
                                    case 'error':
                                      iconData = Icons.error_outline;
                                      iconColor = Colors.red;
                                      trailing = const Icon(Icons.error, color: Colors.red);
                                      break;
                                    default: // 'complete'
                                      iconData = a.type == 'image'
                                          ? Icons.image_outlined
                                          : Icons.insert_drive_file_outlined;
                                      trailing = const Icon(Icons.check_circle, color: Colors.green);
                                  }
                                  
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
                                        backgroundColor: theme.colorScheme.primaryContainer,
                                        child: Icon(iconData, color: iconColor),
                                      ),
                                      title: Text(
                                        a.label,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      subtitle: a.status == 'error'
                                          ? Text(
                                              'Error: ${a.errorMessage ?? "Unknown error"}',
                                              style: const TextStyle(color: Colors.red, fontSize: 12),
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                            )
                                          : Text(
                                              a.type == 'image'
                                                  ? 'Image'
                                                  : (a.ext?.toUpperCase() ?? 'File'),
                                            ),
                                      trailing: trailing,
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
  final String status; // OPTIMIZATION: 'uploading', 'processing', 'complete', 'error'
  final String? errorMessage; // OPTIMIZATION: Error details
  final double? progress; // OPTIMIZATION: Upload progress 0.0-1.0
  
  _Attachment({
    required this.type,
    required this.label,
    required this.url,
    this.ext,
    this.status = 'complete', // Default for backward compatibility
    this.errorMessage,
    this.progress,
  });
  
  // OPTIMIZATION: copyWith for immutable updates
  _Attachment copyWith({
    String? type,
    String? label,
    String? url,
    String? ext,
    String? status,
    String? errorMessage,
    double? progress,
  }) {
    return _Attachment(
      type: type ?? this.type,
      label: label ?? this.label,
      url: url ?? this.url,
      ext: ext ?? this.ext,
      status: status ?? this.status,
      errorMessage: errorMessage ?? this.errorMessage,
      progress: progress ?? this.progress,
    );
  }
}
