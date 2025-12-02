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
  final _noteTextController = TextEditingController();
  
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

  Future<void> _processPastedNote() async {
    final text = _noteTextController.text.trim();
    if (text.isEmpty) return;

    setState(() => _processing = true);

    try {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null || _sessionId == null) return;

      // Save pasted text as a note to Firestore
      await _db
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .update({
        'last_updated': FieldValue.serverTimestamp(),
        'file_name': 'Pasted Note',
        'note_text': text,
        'file_type': 'text',
      });

      // Call backend to process the pasted text
      final success = await _notifyTextProcessor(uid, text);
      
      if (!mounted) return;
      
      if (success) {
        // Navigate to chat
        Navigator.pushNamed(
          context,
          AppRoutes.aiTutorChat,
          arguments: {
            'sessionId': _sessionId,
            'subject': 'Note Study',
            'level': 'General',
            'topic': '',
            'fileName': 'Pasted Note',
          },
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Failed to process note. Please check your connection.'),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _processing = false);
    }
  }

  Future<bool> _notifyTextProcessor(String uid, String text) async {
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null) return false;

      final appCheckToken = await FirebaseAppCheck.instance.getToken();

      final res = await _httpClient
          .post(
            Uri.parse('${Constants.functionsBaseUrl}${Constants.processTextForStudyEndpoint}'),
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
              if (appCheckToken != null)
                'X-Firebase-AppCheck': appCheckToken,
            },
            body: jsonEncode({
              'uid': uid,
              'sessionId': _sessionId,
              'text': text,
            }),
          )
          .timeout(const Duration(seconds: 15));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[TutorNoteIntro] Text processor error: $e');
      return false;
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

  void _handleContinue() {
    final text = _noteTextController.text.trim();
    if (text.isNotEmpty) {
      _processPastedNote();
    } else if (_attachments.isNotEmpty) {
      _continueToChat();
    }
  }

  Widget _buildUploadOption({
    required IconData icon,
    required String label,
    required VoidCallback? onTap,
    required Color color,
  }) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          height: 100,
          decoration: BoxDecoration(
            color: onTap == null ? Colors.grey.shade100 : color.withOpacity(0.05),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: onTap == null ? Colors.grey.shade300 : color.withOpacity(0.3),
              width: 1.5,
            ),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 32,
                color: onTap == null ? Colors.grey : color,
              ),
              const SizedBox(height: 8),
              Text(
                label,
                style: TextStyle(
                  color: onTap == null ? Colors.grey : color.withOpacity(0.8),
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primaryColor = theme.primaryColor;

    return Scaffold(
      backgroundColor: Colors.grey[50], // Lighter background for premium feel
      appBar: AppBar(
        title: const Text('Study from your note'),
        elevation: 0,
        backgroundColor: Colors.transparent,
        titleTextStyle: theme.textTheme.titleLarge?.copyWith(
          fontWeight: FontWeight.bold,
          color: Colors.black87,
        ),
        iconTheme: const IconThemeData(color: Colors.black87),
      ),
      body: _creatingSession
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Header Section
                  Text(
                    'How would you like to add your note?',
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: Colors.black87,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Upload a file, take a photo, or paste text. I\'ll analyze it and help you study.',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: Colors.grey[600],
                      height: 1.5,
                    ),
                  ),
                  const SizedBox(height: 24),

                  // Upload Options Row
                  Row(
                    children: [
                      _buildUploadOption(
                        icon: Icons.upload_file_rounded,
                        label: 'Document',
                        onTap: _processing ? null : _pickAndUploadFile,
                        color: Colors.blue,
                      ),
                      const SizedBox(width: 12),
                      _buildUploadOption(
                        icon: Icons.camera_alt_rounded,
                        label: 'Camera',
                        onTap: _processing ? null : _captureImage,
                        color: Colors.purple,
                      ),
                      const SizedBox(width: 12),
                      _buildUploadOption(
                        icon: Icons.photo_library_rounded,
                        label: 'Gallery',
                        onTap: _processing ? null : _pickImageFromGallery,
                        color: Colors.orange,
                      ),
                    ],
                  ),

                  const SizedBox(height: 24),

                  // Paste Note Section
                  Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(0.05),
                          blurRadius: 10,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: Colors.green.withOpacity(0.1),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: const Icon(
                                Icons.text_snippet_rounded,
                                color: Colors.green,
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Text(
                              'Paste text directly',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        TextField(
                          controller: _noteTextController,
                          maxLines: 6,
                          minLines: 3,
                          maxLength: 10000,
                          decoration: InputDecoration(
                            hintText: 'Paste your note content here...',
                            hintStyle: TextStyle(color: Colors.grey[400]),
                            filled: true,
                            fillColor: Colors.grey[50],
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12),
                              borderSide: BorderSide.none,
                            ),
                            contentPadding: const EdgeInsets.all(16),
                          ),
                          onChanged: (_) => setState(() {}),
                        ),
                      ],
                    ),
                  ),
                  
                  const SizedBox(height: 24),
                  
                  // Recent/Attachments Section Header
                  if (_attachments.isNotEmpty) ...[
                    Text(
                      'Attached Files',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: Colors.black87,
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                  if (_attachments.isNotEmpty)
                    Card(
                      elevation: 0,
                      color: Colors.transparent,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: Colors.grey.shade200),
                      ),
                      child: _attachments.isEmpty
                          ? const SizedBox.shrink()
                          : ListView.separated(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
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
                ],
              ),
            ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: Colors.white,
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(0.05),
                blurRadius: 10,
                offset: const Offset(0, -4),
              ),
            ],
          ),
          child: SizedBox(
            width: double.infinity,
            height: 50,
            child: ElevatedButton.icon(
              onPressed: (_processing ||
                      (_attachments.isEmpty &&
                          _noteTextController.text.trim().isEmpty))
                  ? null
                  : _handleContinue,
              style: ElevatedButton.styleFrom(
                backgroundColor: primaryColor,
                foregroundColor: Colors.white,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              icon: _processing
                  ? const SizedBox.shrink()
                  : const Icon(Icons.arrow_forward),
              label: _processing
                  ? const SizedBox(
                      width: 24,
                      height: 24,
                      child: CircularProgressIndicator(
                        color: Colors.white,
                        strokeWidth: 2,
                      ),
                    )
                  : const Text(
                      'Start Studying',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
            ),
          ),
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
