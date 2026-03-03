import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';
import '../../widgets/common/gradient_scaffold.dart';

class ExamPrepUploadNotesPage extends StatefulWidget {
  const ExamPrepUploadNotesPage({super.key});

  @override
  State<ExamPrepUploadNotesPage> createState() =>
      _ExamPrepUploadNotesPageState();
}

class _ExamPrepUploadNotesPageState extends State<ExamPrepUploadNotesPage> {
  final _textController = TextEditingController();
  PlatformFile? _file;
  bool _loading = false;
  String? _error;
  double? _uploadProgress;
  String _statusMessage = '';

  static const int _maxBytes = 10 * 1024 * 1024; // 10MB

  Future<void> _pickNote() async {
    setState(() {
      _error = null;
      _statusMessage = '';
    });

    try {
      final res = await FilePicker.platform.pickFiles(
        allowMultiple: false,
        type: FileType.custom,
        allowedExtensions: const ['pdf', 'docx'],
        withData: true,
      );

      if (res == null) return;
      final f = res.files.single;

      if (f.size > _maxBytes) {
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

      setState(() {
        _file = f;
        _statusMessage = 'File selected: ${f.name}';
      });
    } catch (e) {
      setState(() => _error = 'Failed to pick file: $e');
    }
  }

  Future<String?> _uploadFile(PlatformFile file) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return null;

    // Use a path under 'tutor_sessions' to ensure write permissions
    final path =
        'users/${user.uid}/tutor_sessions/exam_prep_temp/uploads/${DateTime.now().millisecondsSinceEpoch}_${file.name}';
    final ref = FirebaseStorage.instance.ref().child(path);

    try {
      UploadTask task;
      if (file.bytes != null) {
        task = ref.putData(file.bytes!);
      } else if (file.path != null) {
        // Fallback for mobile if bytes are null
        final bytes = await file.readStream!.fold<List<int>>([], (acc, chunk) {
          acc.addAll(chunk);
          return acc;
        });
        task = ref.putData(Uint8List.fromList(bytes));
      } else {
        return null;
      }

      task.snapshotEvents.listen((snapshot) {
        if (mounted) {
          setState(() {
            _uploadProgress = snapshot.bytesTransferred / snapshot.totalBytes;
            _statusMessage =
                'Uploading... ${(_uploadProgress! * 100).toInt()}%';
          });
        }
      });

      await task;
      return await ref.getDownloadURL();
    } catch (e) {
      debugPrint('Upload error: $e');
      return null;
    }
  }

  Future<void> _generate() async {
    setState(() {
      _loading = true;
      _error = null;
      _statusMessage = 'Preparing...';
    });

    final ai = ExamAIService();
    Map<String, dynamic> result = {};

    try {
      if (_file != null) {
        final name = _file!.name;

        // Upload to Storage
        setState(() => _statusMessage = 'Uploading file...');
        final url = await _uploadFile(_file!);

        if (url == null) {
          setState(() {
            _loading = false;
            _error = 'Failed to upload file. Please check your connection.';
            _statusMessage = '';
            _uploadProgress = null;
          });
          return;
        }

        setState(() {
          _statusMessage = 'Analyzing document...';
          _uploadProgress = null; // Hide upload progress
        });

        result = await ai.summarizeNotesFile(fileName: name, fileUrl: url);
      } else if (_textController.text.trim().isNotEmpty) {
        setState(() => _statusMessage = 'Analyzing text...');
        result = await ai.summarizeNotesText(text: _textController.text.trim());
      } else {
        setState(() {
          _loading = false;
          _error = 'Please upload a note or paste text to proceed.';
          _statusMessage = '';
        });
        return;
      }
    } catch (e) {
      _error = 'Failed to process the note. Please try again.';
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _statusMessage = '';
        });
      }
    }

    if (!mounted) return;
    if (result.containsKey('error')) {
      setState(() => _error = result['error']);
      return;
    }

    Navigator.pushNamed(
      context,
      AppRoutes.examPrepNoteSummary,
      arguments: {
        'summary': result['summary'] ?? '',
        'insights': result['insights'] ?? <String>[],
        'focus_areas': result['focus_areas'] ?? <String>[],
        'source': _file?.name ?? 'typed',
        'questions': result['questions'] ?? <dynamic>[],
      },
    );
  }

  @override
  void dispose() {
    _textController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return GradientScaffold(
      appBar: AppBar(title: const Text('Practice from my note')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Intro Text
            Text(
              'Upload your study notes (PDF/DOCX) or paste text below. We\'ll generate a summary, key insights, and practice questions.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: Colors.grey[600],
              ),
            ),
            const SizedBox(height: 20),

            // File Upload Card
            Card(
              elevation: 2,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Upload Document', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 12),
                    if (_file == null)
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: _loading ? null : _pickNote,
                          icon: const Icon(Icons.upload_file),
                          label: const Text('Select PDF or DOCX'),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 16),
                          ),
                        ),
                      )
                    else
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.surfaceVariant.withOpacity(
                            0.3,
                          ),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: theme.colorScheme.outlineVariant,
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.description,
                              color: theme.colorScheme.primary,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    _file!.name,
                                    style: theme.textTheme.bodyMedium?.copyWith(
                                      fontWeight: FontWeight.bold,
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  Text(
                                    '${(_file!.size / 1024 / 1024).toStringAsFixed(2)} MB',
                                    style: theme.textTheme.bodySmall,
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(Icons.close),
                              onPressed: _loading
                                  ? null
                                  : () => setState(() => _file = null),
                            ),
                          ],
                        ),
                      ),

                    if (_uploadProgress != null) ...[
                      const SizedBox(height: 12),
                      LinearProgressIndicator(value: _uploadProgress),
                    ],
                  ],
                ),
              ),
            ),

            const SizedBox(height: 20),

            // Divider
            Row(
              children: [
                const Expanded(child: Divider()),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Text('OR', style: theme.textTheme.bodySmall),
                ),
                const Expanded(child: Divider()),
              ],
            ),

            const SizedBox(height: 20),

            // Text Input Card
            Card(
              elevation: 2,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Paste Text', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _textController,
                      maxLines: null,
                      minLines: 8,
                      decoration: const InputDecoration(
                        hintText: 'Paste your notes here...',
                        border: OutlineInputBorder(),
                        contentPadding: EdgeInsets.all(12),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),

            // Error Message
            if (_error != null)
              Container(
                margin: const EdgeInsets.only(bottom: 16),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: theme.colorScheme.errorContainer,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    Icon(Icons.error_outline, color: theme.colorScheme.error),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        _error!,
                        style: TextStyle(color: theme.colorScheme.error),
                      ),
                    ),
                  ],
                ),
              ),

            // Extra space for scrolling
            const SizedBox(height: 80),
          ],
        ),
      ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: theme.colorScheme.surface,
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.05),
              blurRadius: 10,
              offset: const Offset(0, -5),
            ),
          ],
        ),
        child: SafeArea(
          child: SizedBox(
            height: 50,
            child: FilledButton(
              onPressed: _loading ? null : _generate,
              child: _loading
                  ? Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(_statusMessage),
                      ],
                    )
                  : const Text('Generate Summary & Insights'),
            ),
          ),
        ),
      ),
    );
  }
}
