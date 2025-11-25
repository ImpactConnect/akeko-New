import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:file_picker/file_picker.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';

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

  static const int _maxBytes = 7 * 1024 * 1024; // 7MB

  Future<void> _pickNote() async {
    setState(() => _error = null);
    final res = await FilePicker.platform.pickFiles(
      allowMultiple: false,
      type: FileType.custom,
      allowedExtensions: const ['pdf', 'docx'],
      withData: true,
    );
    if (res == null) return;
    final f = res.files.single;
    if ((f.size) > _maxBytes) {
      setState(() => _error = 'File too large. Max size is 7MB.');
      return;
    }
    setState(() => _file = f);
  }

  Future<void> _generate() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final ai = ExamAIService();
    Map<String, dynamic> result = {};
    try {
      if (_file != null) {
        final name = _file!.name;
        final bytes =
            _file!.bytes ??
            await _file!.readStream!.fold<List<int>>([], (acc, chunk) {
              acc.addAll(chunk as List<int>);
              return acc;
            });
        result = await ai.summarizeNotesFile(fileName: name, bytes: bytes);
      } else if (_textController.text.trim().isNotEmpty) {
        result = await ai.summarizeNotesText(text: _textController.text.trim());
      } else {
        setState(() {
          _loading = false;
          _error = 'Please upload a note or paste text to proceed.';
        });
        return;
      }
    } catch (e) {
      _error = 'Failed to process the note. Please try again.';
    } finally {
      setState(() => _loading = false);
    }

    if (!mounted) return;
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
    return Scaffold(
      appBar: AppBar(title: const Text('Practice from my note')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Upload a note or paste text. Allowed types: PDF or DOCX. Max size: 7MB.',
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: _loading ? null : _pickNote,
              icon: const Icon(Icons.upload_file),
              label: Text(
                _file == null
                    ? 'Upload note (PDF/DOCX)'
                    : 'Selected: ${_file!.name}',
              ),
            ),
            const SizedBox(height: 12),
            const Text('Or type/paste your notes'),
            const SizedBox(height: 8),
            Expanded(
              child: TextField(
                controller: _textController,
                maxLines: null,
                expands: true,
                decoration: const InputDecoration(border: OutlineInputBorder()),
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _loading ? null : _generate,
                child: _loading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Generate Summary & Insights'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
