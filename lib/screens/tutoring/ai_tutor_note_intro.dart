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
import '../../widgets/common/gradient_scaffold.dart';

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

  // STUDY MODE: 'chat' or 'summary'
  String _studyMode = 'chat';

  // NEW: Upload completion and action button control
  bool _uploadComplete = false;
  String? _uploadedFileUrl;
  String? _uploadedFileName;

  // NEW: Upload progress tracking
  double? _currentUploadProgress;

  // NEW: Paste text section expansion
  bool _showPasteField = false;

  // NEW: Image analysis loading state
  bool _isAnalyzingImage = false;

  @override
  void initState() {
    super.initState();
    _creatingSession = false; // Start false, create only when needed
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

  Future<String?> _ensureSession() async {
    if (_sessionId != null) return _sessionId;

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      setState(() => _creatingSession = false);
      return null;
    }

    if (mounted) setState(() => _creatingSession = true);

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
        'study_mode': _studyMode, // Track if chat or summary
        'created_at': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
      });
      debugPrint(
        '[AITutorNoteIntro] Created session ${doc.id} with study_mode=$_studyMode',
      );

      if (mounted) {
        setState(() {
          _sessionId = doc.id;
          _creatingSession = false;
        });
      }
      return doc.id;
    } catch (e) {
      if (mounted) {
        setState(() => _creatingSession = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Could not start session: $e')));
      }
      return null;
    }
  }

  // OPTIMIZATION: Parallel file upload with optimistic UI and progress tracking
  Future<void> _pickAndUploadFile() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final result = await FilePicker.platform.pickFiles(
        allowMultiple: true,
        type: FileType.custom,
        allowedExtensions: ['pdf', 'docx', 'doc', 'txt', 'png', 'jpg', 'jpeg'],
      );
      if (result == null || result.files.isEmpty) return;

      final sid = await _ensureSession();
      if (sid == null) return;

      // OPTIMIZATION: Process all files in parallel
      final uploadFutures = result.files.map(
        (file) => _uploadSingleFile(user.uid, file),
      );
      await Future.wait(uploadFutures);
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to attach file(s): $e')));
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
          const SnackBar(
            content: Text(
              'File exceeds 10MB limit. Please select a smaller file.',
            ),
            backgroundColor: Colors.red,
            behavior: SnackBarBehavior.floating,
          ),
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
        _processing = true; // Show progress UI
        _uploadedFileName = file.name; // Set file name for progress display
        _attachments.add(
          _Attachment(
            type: 'file',
            label: file.name,
            url: attachmentId, // Temporary ID
            ext: ext,
            status: 'uploading',
            progress: 0.0,
          ),
        );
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
            _currentUploadProgress = progress; // Track progress in main state
            final index = _attachments.indexWhere((a) => a.url == attachmentId);
            if (index >= 0) {
              _attachments[index] = _attachments[index].copyWith(
                progress: progress,
              );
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
            'session_name': file.name.replaceAll(
              RegExp(r'\.[^.]+$'),
              '',
            ), // Remove extension
            'file_url': url,
            'file_type': 'file',
          });

      //Update status to complete temporarily (processing status will be updated by backend)
      if (mounted) {
        setState(() {
          final index = _attachments.indexWhere((a) => a.url == url);
          if (index >= 0) {
            _attachments[index] = _attachments[index].copyWith(
              status: 'complete',
            );
          }
        });
      }

      // Notify backend for document processing
      if (['pdf', 'docx', 'txt'].contains(ext)) {
        if (_studyMode == 'summary') {
          // Summary mode: Mark upload complete, show "Summarize Now" button
          if (mounted) {
            setState(() {
              _uploadComplete = true;
              _uploadedFileUrl = url;
              _uploadedFileName = file.name;
              _processing = false;
            });
          }
        } else {
          // Chat mode: Process document, then mark complete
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
              _processing = false;
            });
          } else if (success && mounted) {
            // Mark upload complete, show mode selection
            setState(() {
              _uploadComplete = true;
              _uploadedFileUrl = url;
              _uploadedFileName = file.name;
              _processing = false;
              _currentUploadProgress = null; // Reset progress
            });
          }
        }
      } else if (['ppt', 'pptx'].contains(ext)) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'PowerPoint (.ppt/.pptx) is not supported. Please convert your file to PDF or Word.',
              ),
              backgroundColor: Colors.orange,
            ),
          );
        }
        return;
      }
    } catch (e) {
      // Update attachment with error status
      if (mounted) {
        setState(() {
          final index = _attachments.indexWhere(
            (a) => a.url == attachmentId || a.label == file.name,
          );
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
    if (user == null) return;

    // Show loading AFTER image is captured
    // Moved snackbar after image capture success

    try {
      final xFile = await _imagePicker.pickImage(
        source: ImageSource.camera,
        imageQuality: 80,
      );
      if (xFile == null) return;

      final sid = await _ensureSession();
      if (sid == null) return;

      // Show loading after image is captured
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Uploading and analyzing image...'),
            duration: Duration(seconds: 5),
          ),
        );
      }

      final name = '${DateTime.now().millisecondsSinceEpoch}.jpg';
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${_sessionId}/images/$name',
      );
      await uploadRef.putFile(File(xFile.path));
      final url = await uploadRef.getDownloadURL();

      // Update session with image
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .update({
            'last_updated': FieldValue.serverTimestamp(),
            'file_name': 'Captured Image',
            'file_url': url,
            'file_type': 'image',
            'session_name': 'Image Explore',
          });

      // Process AI analysis
      debugPrint('[TutorNoteIntro] Analyzing image content...');
      setState(() => _isAnalyzingImage = true);
      final extractedText = await _processImageOcrAndGetText(user.uid, url);

      if (extractedText != null && extractedText.isNotEmpty) {
        // Navigate to chat with extracted text
        if (mounted) {
          Navigator.pushReplacementNamed(
            context,
            AppRoutes.aiTutorChat,
            arguments: {
              'sessionId': _sessionId,
              'imageUrl': url,
              'extractedText': extractedText,
              'mode': 'image_analysis',
            },
          );
        }
      } else {
        setState(() => _isAnalyzingImage = false);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Could not analyze image content. Please try again.',
              ),
              backgroundColor: Colors.red,
            ),
          );
        }
      }
    } catch (e) {
      setState(() => _isAnalyzingImage = false);
      debugPrint('[TutorNoteIntro] Camera capture error: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to capture image: $e')));
      }
    }
  }

  Future<void> _pickImageFromGallery() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    // Snackbar moved to after image selection

    try {
      final xFile = await _imagePicker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 80,
      );
      if (xFile == null) return;

      final sid = await _ensureSession();
      if (sid == null) return;

      // Show loading after image is picked
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Uploading and analyzing image...'),
            duration: Duration(seconds: 5),
          ),
        );
      }

      final name = '${DateTime.now().millisecondsSinceEpoch}.jpg';
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${_sessionId}/images/$name',
      );
      await uploadRef.putFile(File(xFile.path));
      final url = await uploadRef.getDownloadURL();

      // Update session with image
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(_sessionId)
          .update({
            'last_updated': FieldValue.serverTimestamp(),
            'file_name': 'Gallery Image',
            'file_url': url,
            'file_type': 'image',
            'session_name': 'Image Explore',
          });

      // Process AI analysis
      debugPrint('[TutorNoteIntro] Analyzing gallery image...');
      setState(() => _isAnalyzingImage = true);
      final extractedText = await _processImageOcrAndGetText(user.uid, url);

      if (extractedText != null && extractedText.isNotEmpty) {
        // Navigate to chat with extracted text
        if (mounted) {
          Navigator.pushReplacementNamed(
            context,
            AppRoutes.aiTutorChat,
            arguments: {
              'sessionId': _sessionId,
              'imageUrl': url,
              'extractedText': extractedText,
              'mode': 'image_analysis',
            },
          );
        }
      } else {
        setState(() => _isAnalyzingImage = false);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Could not extract text from image. Please try again.',
              ),
              backgroundColor: Colors.red,
            ),
          );
        }
      }
    } catch (e) {
      setState(() => _isAnalyzingImage = false);
      debugPrint('[TutorNoteIntro] Gallery pick error: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to pick image: $e')));
      }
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
            const SnackBar(
              content: Text(
                'No internet connection. Please check your network.',
              ),
            ),
          );
        }
        return false;
      }

      debugPrint(
        '[TutorNoteIntro][Doc] Calling processDocumentForStudy (HTTP)...',
      );

      final endpointUrl = Uri.parse(
        '${Constants.functionsBaseUrl}${Constants.processDocumentForStudyEndpoint}',
      );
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
        debugPrint(
          '[TutorNoteIntro][Doc] HTTP Error: ${response.statusCode} - ${response.body}',
        );
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Processing failed: ${response.statusCode}'),
            ),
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
      debugPrint('[TutorNoteIntro][OCR] Calling processImageForOCR (HTTP)...');

      final idToken = await FirebaseAuth.instance.currentUser?.getIdToken();
      final endpointUrl = Uri.parse(
        '${Constants.functionsBaseUrl}${Constants.processImageForOcrEndpoint}',
      );
      final response = await http.post(
        endpointUrl,
        headers: {
          'Content-Type': 'application/json',
          if (idToken != null) 'Authorization': 'Bearer $idToken',
        },
        body: jsonEncode({
          'uid': uid,
          'sessionId': _sessionId,
          'image_url': url,
        }),
      );

      debugPrint(
        '[TutorNoteIntro][OCR] Result: ${response.statusCode} ${response.body}',
      );
      return response.statusCode == 200;
    } catch (e) {
      debugPrint('[TutorNoteIntro][OCR] Error: $e');
      return false;
    }
  }

  // New helper to get extracted text from OCR
  Future<String?> _processImageOcrAndGetText(String uid, String url) async {
    try {
      debugPrint(
        '[TutorNoteIntro][OCR] Processing image and extracting text (HTTP)...',
      );

      final idToken = await FirebaseAuth.instance.currentUser?.getIdToken();
      final endpointUrl = Uri.parse(
        '${Constants.functionsBaseUrl}${Constants.processImageForOcrEndpoint}',
      );
      final response = await http.post(
        endpointUrl,
        headers: {
          'Content-Type': 'application/json',
          if (idToken != null) 'Authorization': 'Bearer $idToken',
        },
        body: jsonEncode({
          'uid': uid,
          'sessionId': _sessionId,
          'image_url': url,
        }),
      );

      debugPrint('[TutorNoteIntro][OCR] Status: ${response.statusCode}');

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final extractedText = data['cleanedText'] as String?;
        debugPrint(
          '[TutorNoteIntro][OCR] Extracted text length: ${extractedText?.length ?? 0}',
        );
        return extractedText;
      } else {
        debugPrint('[TutorNoteIntro][OCR] HTTP Error: ${response.body}');
        return null;
      }
    } catch (e) {
      debugPrint('[TutorNoteIntro][OCR] Error: $e');
      return null;
    }
  }

  Future<void> _reuseNote(Map<String, dynamic> note) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() => _processing = true);

    try {
      // Create NEW session
      final doc = _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc();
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
        if (note['fileName'].toString().toLowerCase().endsWith('.docx'))
          ext = 'docx';
        if (note['fileName'].toString().toLowerCase().endsWith('.txt'))
          ext = 'txt';
        success = await _notifyDocumentProcessor(
          user.uid,
          note['fileUrl'],
          ext,
        );
      }

      if (!success) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Failed to process note. Check internet connection.',
              ),
            ),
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
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to reuse note: $e')));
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
      if (uid == null) return;

      final sid = await _ensureSession(); // Ensure session exists now
      if (sid == null) return;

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
        // Mark upload complete - show action button
        if (mounted) {
          setState(() {
            _uploadComplete = true;
            _uploadedFileName = 'Pasted Note';
            _processing = false;
            // Store the pasted text in a pseudo-URL for summary mode
            // (Chat mode already has it processed via backend)
          });
        }
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Failed to process note. Please check your connection.',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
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
            Uri.parse(
              '${Constants.functionsBaseUrl}${Constants.processTextForStudyEndpoint}',
            ),
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
              if (appCheckToken != null) 'X-Firebase-AppCheck': appCheckToken,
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

  // Handle action button click - navigate based on study mode
  void _handleActionButton() async {
    if (!_uploadComplete) return;

    if (_studyMode == 'summary') {
      // Navigate to summary page
      Navigator.pushNamed(
        context,
        AppRoutes.aiTutorSummary,
        arguments: {
          'sessionId': _sessionId,
          'noteText': '', // Will be fetched from Firestore or file
          'fileName': _uploadedFileName ?? 'Your Note',
          'fileUrl': _uploadedFileUrl,
        },
      );
    } else {
      // Navigate to chat page
      Navigator.pushNamed(
        context,
        AppRoutes.aiTutorChat,
        arguments: {
          'sessionId': _sessionId,
          'subject': 'Note Study',
          'level': 'General',
          'topic': '',
          'fileName': _uploadedFileName ?? 'Your Note',
        },
      );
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
            color: onTap == null
                ? Colors.grey.shade100
                : color.withOpacity(0.05),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: onTap == null
                  ? Colors.grey.shade300
                  : color.withOpacity(0.3),
              width: 1.5,
            ),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 32, color: onTap == null ? Colors.grey : color),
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

    return Stack(
      children: [
        GradientScaffold(
          appBar: AppBar(
            title: const Text('Study Assistant'),
            elevation: 4,
            shadowColor: Colors.black.withOpacity(0.1),
            backgroundColor: theme.scaffoldBackgroundColor,
            centerTitle: true,
            titleTextStyle: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.bold,
              color: theme.textTheme.titleLarge?.color,
            ),
            iconTheme: IconThemeData(color: theme.iconTheme.color),
          ),
          body: _creatingSession
              ? const Center(child: CircularProgressIndicator())
              : SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Intro Card
                      Container(
                        width: double.infinity,
                        margin: const EdgeInsets.only(bottom: 24),
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: [
                              theme.primaryColor,
                              theme.primaryColor.withOpacity(0.8),
                            ],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                          borderRadius: BorderRadius.circular(20),
                          boxShadow: [
                            BoxShadow(
                              color: theme.primaryColor.withOpacity(0.3),
                              blurRadius: 10,
                              offset: const Offset(0, 4),
                            ),
                          ],
                        ),
                        child: Column(
                          crossAxisAlignment:
                              CrossAxisAlignment.center, // Center Column
                          children: [
                            Row(
                              mainAxisAlignment:
                                  MainAxisAlignment.center, // Center Row
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withOpacity(0.2),
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: const Icon(
                                    Icons.school_rounded,
                                    color: Colors.white,
                                    size: 24,
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Flexible(
                                  // Fix Overflow
                                  child: const Text(
                                    'Study & Homework Assistant',
                                    style: TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.white,
                                    ),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            const Text(
                              'Upload your notes, homework, or capture an image. I\'ll help you study, solve problems, or create assignments based on your content.',
                              style: TextStyle(
                                fontSize: 14,
                                color: Colors.white,
                                height: 1.5,
                              ),
                              textAlign: TextAlign.center, // Center Text
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 32),

                      // Upload Options Section - SHOW FIRST
                      Text(
                        'Add your note',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                          color: theme.textTheme.titleMedium?.color,
                        ),
                      ),
                      const SizedBox(height: 16),

                      // 3-Column Grid for Upload Options
                      Row(
                        children: [
                          // Document
                          Expanded(
                            child: InkWell(
                              onTap: _processing || _uploadComplete
                                  ? null
                                  : _pickAndUploadFile,
                              borderRadius: BorderRadius.circular(16),
                              child: Container(
                                height: 95,
                                decoration: BoxDecoration(
                                  color: theme.cardColor,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: _processing || _uploadComplete
                                        ? theme.dividerColor
                                        : Colors.blue.withOpacity(0.3),
                                    width: 1.5,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: theme.shadowColor.withOpacity(
                                        0.05,
                                      ),
                                      blurRadius: 6,
                                      offset: const Offset(0, 2),
                                    ),
                                  ],
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(12),
                                      decoration: BoxDecoration(
                                        color: Colors.blue.withOpacity(0.1),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Icon(
                                        Icons.upload_file_rounded,
                                        color: Colors.blue,
                                        size: 28,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'Document',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 13,
                                        color:
                                            theme.textTheme.bodyMedium?.color,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          // Camera
                          Expanded(
                            child: InkWell(
                              onTap: _processing || _uploadComplete
                                  ? null
                                  : _captureImage,
                              borderRadius: BorderRadius.circular(16),
                              child: Container(
                                height: 95,
                                decoration: BoxDecoration(
                                  color: theme.cardColor,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: _processing || _uploadComplete
                                        ? theme.dividerColor
                                        : Colors.purple.withOpacity(0.3),
                                    width: 1.5,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: theme.shadowColor.withOpacity(
                                        0.05,
                                      ),
                                      blurRadius: 6,
                                      offset: const Offset(0, 2),
                                    ),
                                  ],
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(12),
                                      decoration: BoxDecoration(
                                        color: Colors.purple.withOpacity(0.1),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Icon(
                                        Icons.camera_alt_rounded,
                                        color: Colors.purple,
                                        size: 28,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'Camera',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 13,
                                        color:
                                            theme.textTheme.bodyMedium?.color,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          // Gallery
                          Expanded(
                            child: InkWell(
                              onTap: _processing || _uploadComplete
                                  ? null
                                  : _pickImageFromGallery,
                              borderRadius: BorderRadius.circular(16),
                              child: Container(
                                height: 95,
                                decoration: BoxDecoration(
                                  color: theme.cardColor,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(
                                    color: _processing || _uploadComplete
                                        ? theme.dividerColor
                                        : Colors.orange.withOpacity(0.3),
                                    width: 1.5,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: theme.shadowColor.withOpacity(
                                        0.05,
                                      ),
                                      blurRadius: 6,
                                      offset: const Offset(0, 2),
                                    ),
                                  ],
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(12),
                                      decoration: BoxDecoration(
                                        color: Colors.orange.withOpacity(0.1),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Icon(
                                        Icons.photo_library_rounded,
                                        color: Colors.orange,
                                        size: 28,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'Gallery',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 13,
                                        color:
                                            theme.textTheme.bodyMedium?.color,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),

                      const SizedBox(height: 16),

                      // Collapsible Paste Text Section
                      InkWell(
                        onTap: _processing || _uploadComplete
                            ? null
                            : () => setState(
                                () => _showPasteField = !_showPasteField,
                              ),
                        borderRadius: BorderRadius.circular(16),
                        child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: theme.cardColor,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: _showPasteField
                                  ? Colors.green.withOpacity(0.5)
                                  : theme.dividerColor,
                              width: 1.5,
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: theme.shadowColor.withOpacity(0.05),
                                blurRadius: 6,
                                offset: const Offset(0, 2),
                              ),
                            ],
                          ),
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
                                      Icons.text_snippet_outlined,
                                      color: Colors.green,
                                      size: 20,
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Text(
                                      'Paste text',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 15,
                                        color: theme.textTheme.bodyLarge?.color,
                                      ),
                                    ),
                                  ),
                                  Icon(
                                    _showPasteField
                                        ? Icons.expand_less
                                        : Icons.expand_more,
                                    color: theme.textTheme.bodyMedium?.color,
                                  ),
                                ],
                              ),
                              if (_showPasteField) ...[
                                const SizedBox(height: 16),
                                TextField(
                                  controller: _noteTextController,
                                  maxLines: 6,
                                  minLines: 4,
                                  maxLength: 10000,
                                  style: TextStyle(
                                    color: theme.textTheme.bodyMedium?.color,
                                  ),
                                  decoration: InputDecoration(
                                    hintText: 'Paste your note content here...',
                                    hintStyle: TextStyle(
                                      color: theme.hintColor,
                                    ),
                                    filled: true,
                                    fillColor:
                                        theme.brightness == Brightness.dark
                                        ? theme.colorScheme.surface
                                        : Colors.grey[50],
                                    border: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide(
                                        color: theme.dividerColor,
                                      ),
                                    ),
                                    enabledBorder: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide(
                                        color: theme.dividerColor,
                                      ),
                                    ),
                                    focusedBorder: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide(
                                        color: primaryColor,
                                        width: 2,
                                      ),
                                    ),
                                    contentPadding: const EdgeInsets.all(16),
                                  ),
                                ),
                                const SizedBox(height: 12),
                                SizedBox(
                                  width: double.infinity,
                                  child: ElevatedButton(
                                    onPressed:
                                        (_processing ||
                                            _noteTextController.text
                                                .trim()
                                                .isEmpty)
                                        ? null
                                        : _processPastedNote,
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: Colors.green,
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 14,
                                      ),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      elevation: 0,
                                    ),
                                    child: const Text(
                                      'Add Pasted Text',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 15,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),

                      // Upload Progress / Status
                      if (_processing) ...[
                        const SizedBox(height: 24),
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: primaryColor.withOpacity(0.1),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: primaryColor.withOpacity(0.3),
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      value: _currentUploadProgress,
                                      valueColor: AlwaysStoppedAnimation<Color>(
                                        primaryColor,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Text(
                                      _currentUploadProgress != null
                                          ? 'Uploading... ${(_currentUploadProgress! * 100).toInt()}%'
                                          : 'Processing your note...',
                                      style: TextStyle(
                                        color: primaryColor,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              if (_currentUploadProgress != null) ...[
                                const SizedBox(height: 12),
                                LinearProgressIndicator(
                                  value: _currentUploadProgress,
                                  backgroundColor: Colors.grey.shade200,
                                  valueColor: AlwaysStoppedAnimation<Color>(
                                    primaryColor,
                                  ),
                                  minHeight: 6,
                                  borderRadius: BorderRadius.circular(3),
                                ),
                              ],
                              if (_uploadedFileName != null) ...[
                                const SizedBox(height: 8),
                                Text(
                                  _uploadedFileName!,
                                  style: TextStyle(
                                    color: theme.textTheme.bodySmall?.color,
                                    fontSize: 13,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],

                      // Study Mode Selection - SHOW AFTER UPLOAD
                      if (_uploadComplete && !_processing) ...[
                        const SizedBox(height: 32),
                        Text(
                          'Choose your study mode',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                            color: theme.textTheme.titleMedium?.color,
                          ),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            // Chat Mode Card
                            Expanded(
                              child: InkWell(
                                onTap: () async {
                                  setState(() {
                                    _studyMode = 'chat';
                                  });
                                  // Update session if it exists
                                  if (_sessionId != null) {
                                    final user =
                                        FirebaseAuth.instance.currentUser;
                                    if (user != null) {
                                      await _db
                                          .collection('users')
                                          .doc(user.uid)
                                          .collection('tutor_sessions')
                                          .doc(_sessionId)
                                          .update({'study_mode': 'chat'});
                                      debugPrint(
                                        '[AITutorNoteIntro] Updated session $_sessionId to study_mode=chat',
                                      );
                                    }
                                  }
                                },
                                borderRadius: BorderRadius.circular(16),
                                child: Container(
                                  padding: const EdgeInsets.all(18),
                                  decoration: BoxDecoration(
                                    gradient: _studyMode == 'chat'
                                        ? LinearGradient(
                                            colors: [
                                              primaryColor,
                                              primaryColor.withOpacity(0.8),
                                            ],
                                            begin: Alignment.topLeft,
                                            end: Alignment.bottomRight,
                                          )
                                        : null,
                                    color: _studyMode == 'chat'
                                        ? null
                                        : theme.cardColor,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color: _studyMode == 'chat'
                                          ? primaryColor
                                          : theme.dividerColor,
                                      width: _studyMode == 'chat' ? 2.5 : 1.5,
                                    ),
                                    boxShadow: [
                                      BoxShadow(
                                        color: _studyMode == 'chat'
                                            ? primaryColor.withOpacity(0.2)
                                            : theme.shadowColor.withOpacity(
                                                0.05,
                                              ),
                                        blurRadius: 8,
                                        offset: const Offset(0, 2),
                                      ),
                                    ],
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: _studyMode == 'chat'
                                                  ? Colors.white.withOpacity(
                                                      0.2,
                                                    )
                                                  : theme
                                                        .colorScheme
                                                        .surfaceVariant,
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                            ),
                                            child: Icon(
                                              Icons.chat_bubble_outline,
                                              color: _studyMode == 'chat'
                                                  ? Colors.white
                                                  : theme.iconTheme.color,
                                              size: 24,
                                            ),
                                          ),
                                          const Spacer(),
                                          Icon(
                                            _studyMode == 'chat'
                                                ? Icons.check_circle
                                                : Icons.circle_outlined,
                                            color: _studyMode == 'chat'
                                                ? Colors.white
                                                : theme.iconTheme.color
                                                      ?.withOpacity(0.5),
                                            size: 20,
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 12),
                                      Text(
                                        'Chat Mode',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 16,
                                          color: _studyMode == 'chat'
                                              ? Colors.white
                                              : theme
                                                    .textTheme
                                                    .bodyLarge
                                                    ?.color,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        'Ask questions',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: _studyMode == 'chat'
                                              ? Colors.white70
                                              : theme
                                                    .textTheme
                                                    .bodySmall
                                                    ?.color,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 16),
                            //Summary Mode Card
                            Expanded(
                              child: InkWell(
                                onTap: () async {
                                  setState(() {
                                    _studyMode = 'summary';
                                  });
                                  // Update session if it exists
                                  if (_sessionId != null) {
                                    final user =
                                        FirebaseAuth.instance.currentUser;
                                    if (user != null) {
                                      await _db
                                          .collection('users')
                                          .doc(user.uid)
                                          .collection('tutor_sessions')
                                          .doc(_sessionId)
                                          .update({'study_mode': 'summary'});
                                      debugPrint(
                                        '[AITutorNoteIntro] Updated session $_sessionId to study_mode=summary',
                                      );
                                    }
                                  }
                                },
                                borderRadius: BorderRadius.circular(16),
                                child: Container(
                                  padding: const EdgeInsets.all(18),
                                  decoration: BoxDecoration(
                                    gradient: _studyMode == 'summary'
                                        ? LinearGradient(
                                            colors: [
                                              primaryColor,
                                              primaryColor.withOpacity(0.8),
                                            ],
                                            begin: Alignment.topLeft,
                                            end: Alignment.bottomRight,
                                          )
                                        : null,
                                    color: _studyMode == 'summary'
                                        ? null
                                        : theme.cardColor,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color: _studyMode == 'summary'
                                          ? primaryColor
                                          : theme.dividerColor,
                                      width: _studyMode == 'summary'
                                          ? 2.5
                                          : 1.5,
                                    ),
                                    boxShadow: [
                                      BoxShadow(
                                        color: _studyMode == 'summary'
                                            ? primaryColor.withOpacity(0.2)
                                            : theme.shadowColor.withOpacity(
                                                0.05,
                                              ),
                                        blurRadius: 8,
                                        offset: const Offset(0, 2),
                                      ),
                                    ],
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: _studyMode == 'summary'
                                                  ? Colors.white.withOpacity(
                                                      0.2,
                                                    )
                                                  : theme
                                                        .colorScheme
                                                        .surfaceVariant,
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                            ),
                                            child: Icon(
                                              Icons.auto_awesome,
                                              color: _studyMode == 'summary'
                                                  ? Colors.white
                                                  : theme.iconTheme.color,
                                              size: 24,
                                            ),
                                          ),
                                          const Spacer(),
                                          Icon(
                                            _studyMode == 'summary'
                                                ? Icons.check_circle
                                                : Icons.circle_outlined,
                                            color: _studyMode == 'summary'
                                                ? Colors.white
                                                : theme.iconTheme.color
                                                      ?.withOpacity(0.5),
                                            size: 20,
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 12),
                                      Text(
                                        'Summary Mode',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 16,
                                          color: _studyMode == 'summary'
                                              ? Colors.white
                                              : theme
                                                    .textTheme
                                                    .bodyLarge
                                                    ?.color,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        'Quick insights',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: _studyMode == 'summary'
                                              ? Colors.white70
                                              : theme
                                                    .textTheme
                                                    .bodySmall
                                                    ?.color,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],

                      // Action Button - Appears after upload AND mode selection
                      if (_uploadComplete) ...[
                        const SizedBox(height: 32),
                        Container(
                          width: double.infinity,
                          height: 56,
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: _studyMode == 'summary'
                                  ? [
                                      Colors.orange.shade400,
                                      Colors.orange.shade600,
                                    ]
                                  : [
                                      primaryColor,
                                      primaryColor.withOpacity(0.8),
                                    ],
                            ),
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color:
                                    (_studyMode == 'summary'
                                            ? Colors.orange
                                            : primaryColor)
                                        .withOpacity(0.3),
                                blurRadius: 12,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: ElevatedButton(
                            onPressed: _handleActionButton,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.transparent,
                              shadowColor: Colors.transparent,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  _studyMode == 'summary'
                                      ? Icons.auto_awesome
                                      : Icons.play_arrow_rounded,
                                  color: Colors.white,
                                  size: 24,
                                ),
                                const SizedBox(width: 12),
                                Text(
                                  _studyMode == 'summary'
                                      ? 'Summarize Now'
                                      : 'Start Study',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 17,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],

                      const SizedBox(height: 24),
                    ],
                  ),
                ),
        ),
        // Loading Overlay for Image Analysis
        if (_isAnalyzingImage)
          Container(
            color: Colors.black.withOpacity(0.7),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(0.2),
                          blurRadius: 20,
                          offset: const Offset(0, 10),
                        ),
                      ],
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: 60,
                          height: 60,
                          child: CircularProgressIndicator(
                            strokeWidth: 4,
                            valueColor: AlwaysStoppedAnimation<Color>(
                              theme.primaryColor,
                            ),
                          ),
                        ),
                        const SizedBox(height: 20),
                        Text(
                          'Analyzing Image...',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'AI is studying your content',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: Colors.grey.shade600,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _Attachment {
  final String type; // image | file
  final String label;
  final String url;
  final String? ext;
  final String
  status; // OPTIMIZATION: 'uploading', 'processing', 'complete', 'error'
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
