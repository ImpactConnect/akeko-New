import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../utils/constants.dart';
import 'package:file_picker/file_picker.dart';
import 'package:archive/archive.dart';
import 'package:syncfusion_flutter_pdf/pdf.dart' as pdf;
import '../../routes/app_routes.dart';
import '../../utils/network_utils.dart';

class ResumeExistingOptimizePage extends StatefulWidget {
  const ResumeExistingOptimizePage({super.key});

  @override
  State<ResumeExistingOptimizePage> createState() =>
      _ResumeExistingOptimizePageState();
}

class _ResumeExistingOptimizePageState
    extends State<ResumeExistingOptimizePage> {
  String? _extractedText;
  final _targetTitles = <String>[];
  final _industryKeywords = <String>[];
  final _roleRequirementsCtrl = TextEditingController();
  final _jobDescriptionCtrl = TextEditingController();
  String _seniority = 'entry';
  String _template = 'ATS';
  bool _busy = false;
  bool _extracting = false;
  String? _pickedFileName;
  final _auth = FirebaseAuth.instance;
  final _db = FirebaseFirestore.instance;

  @override
  void dispose() {
    _roleRequirementsCtrl.dispose();
    _jobDescriptionCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickResumeFile() async {
    final res = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'doc', 'docx'],
      withData: true,
    );
    if (res == null || res.files.isEmpty) return;
    final file = res.files.first;

    setState(() {
      _pickedFileName = file.name;
      _extracting = true;
      _extractedText = null;
    });

    final bytes = file.bytes;
    if (bytes == null) {
      setState(() => _extracting = false);
      return;
    }

    final ext = file.extension?.toLowerCase();

    try {
      String extractedText = '';

      if (ext == 'pdf') {
        extractedText = await _extractPdfText(bytes);
      } else if (ext == 'docx') {
        extractedText = _extractDocxText(bytes);
      } else if (ext == 'doc') {
        // DOC files need server-side extraction
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'DOC files not fully supported. Please use PDF or DOCX.',
              ),
              backgroundColor: Colors.orange,
            ),
          );
        }
        setState(() => _extracting = false);
        return;
      }

      setState(() {
        _extractedText = extractedText;
        _extracting = false;
      });

      if (mounted && extractedText.isNotEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('✅ Resume text extracted successfully!'),
            backgroundColor: Colors.green,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (e) {
      setState(() => _extracting = false);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('❌ Failed to extract text: $e'),
            backgroundColor: Colors.red,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  Future<String> _extractPdfText(Uint8List bytes) async {
    final document = pdf.PdfDocument(inputBytes: bytes);
    final text = pdf.PdfTextExtractor(document).extractText();
    document.dispose();
    return text;
  }

  String _extractDocxText(Uint8List bytes) {
    final archive = ZipDecoder().decodeBytes(bytes);
    final entry = archive.firstWhere(
      (e) => e.isFile && e.name == 'word/document.xml',
      orElse: () => ArchiveFile('empty', 0, Uint8List(0)),
    );
    if (entry.size == 0) return '';
    final xml = utf8.decode(entry.content as List<int>);
    final text = xml
        .replaceAll(RegExp(r'<[^>]+>'), ' ')
        .replaceAll('&nbsp;', ' ')
        .replaceAll('&amp;', '&')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>');
    return text.replaceAll(RegExp(r'\s+'), ' ').trim();
  }

  Future<void> _optimize() async {
    if (!await NetworkUtils.ensureOnline(context)) return;
    if (_extractedText == null || _extractedText!.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please upload a resume first'),
          backgroundColor: Colors.orange,
        ),
      );
      return;
    }

    if (_targetTitles.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please add at least one target job title'),
          backgroundColor: Colors.orange,
        ),
      );
      return;
    }

    setState(() => _busy = true);

    try {
      final user = _auth.currentUser;
      if (user == null) throw Exception('Not logged in');

      // Call backend to extract and optimize resume
      final url = Uri.parse(
        '${Constants.functionsBaseUrl}${Constants.optimizeExistingResumeEndpoint}',
      );

      final response = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'resumeText': _extractedText,
          'targetRole': {
            'titles': _targetTitles,
            'industryKeywords': _industryKeywords,
            'requirements': _roleRequirementsCtrl.text.trim(),
            'jobDescription': _jobDescriptionCtrl.text.trim(),
            'seniority': _seniority,
          },
          'template': _template,
          'userId': user.uid,
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;

        // Save to Firestore
        final resumeData = data['resumeData'] as Map<String, dynamic>;
        final docRef = _db.collection('resumes').doc();

        await docRef.set({
          ...resumeData,
          'userId': user.uid,
          'template': _template,
          'createdAt': FieldValue.serverTimestamp(),
          'updatedAt': FieldValue.serverTimestamp(),
        });

        // Navigate to resume review
        if (mounted) {
          Navigator.pushReplacementNamed(
            context,
            AppRoutes.resumeBuilder,
            arguments: {'resumeId': docRef.id},
          );
        }
      } else {
        throw Exception('Server error: ${response.statusCode}');
      }
    } catch (e) {
      debugPrint('Error optimizing resume: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              '❌ Failed: ${e.toString().contains('SocketException') ? 'Network error' : e.toString()}',
            ),
            backgroundColor: Colors.red,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Optimize Existing Resume')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Upload your resume',
              style: TextStyle(fontSize: 14, color: Colors.grey),
            ),
            const SizedBox(height: 12),

            // Upload Button
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _extracting ? null : _pickResumeFile,
                icon: _extracting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.upload_file),
                label: Text(
                  _extracting
                      ? 'Extracting text...'
                      : 'Upload Resume (PDF/DOC/DOCX)',
                ),
                style: ElevatedButton.styleFrom(
                  padding: const EdgeInsets.all(16),
                ),
              ),
            ),

            // File name display
            if (_pickedFileName != null) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey[200],
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.description, size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _pickedFileName!,
                        style: const TextStyle(fontWeight: FontWeight.w500),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    if (_extractedText != null)
                      const Icon(
                        Icons.check_circle,
                        color: Colors.green,
                        size: 20,
                      ),
                  ],
                ),
              ),
            ],

            // Success indicator (no preview)
            if (_extractedText != null && _extractedText!.isNotEmpty) ...[
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.green[50],
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.green[200]!),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.check_circle,
                      color: Colors.green[700],
                      size: 20,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        'Resume text extracted successfully - ${_extractedText!.split(' ').length} words',
                        style: TextStyle(
                          color: Colors.green[900],
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 24),
            const Divider(),
            const SizedBox(height: 16),

            // Target Job Titles
            _TagEditor(
              label: 'Target job title(s)',
              tags: _targetTitles,
              onChanged: (t) {
                setState(() {
                  _targetTitles
                    ..clear()
                    ..addAll(t);
                });
              },
            ),

            const SizedBox(height: 16),

            // Industry Keywords
            _TagEditor(
              label: 'Industry or role keywords',
              tags: _industryKeywords,
              onChanged: (t) {
                setState(() {
                  _industryKeywords
                    ..clear()
                    ..addAll(t);
                });
              },
            ),

            const SizedBox(height: 16),

            // Role Requirements
            const Text(
              'Role Requirements',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _roleRequirementsCtrl,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(
                border: OutlineInputBorder(),
                hintText: 'Describe requirements for the target role',
              ),
            ),

            const SizedBox(height: 16),

            // Job Description (Optional)
            const Text(
              'Job Description (Optional)',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _jobDescriptionCtrl,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(
                border: OutlineInputBorder(),
                hintText: 'Paste the full job description if available',
              ),
            ),

            const SizedBox(height: 16),

            // Role Level
            const Text(
              'Role Level',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              value: _seniority,
              decoration: const InputDecoration(
                border: OutlineInputBorder(),
                contentPadding: EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
              ),
              items: const [
                DropdownMenuItem(
                  value: 'internship',
                  child: Text('Internship'),
                ),
                DropdownMenuItem(value: 'entry', child: Text('Entry')),
                DropdownMenuItem(value: 'junior', child: Text('Junior')),
                DropdownMenuItem(value: 'mid', child: Text('Mid')),
                DropdownMenuItem(value: 'senior', child: Text('Senior')),
              ],
              onChanged: (v) {
                if (v != null) setState(() => _seniority = v);
              },
            ),

            const SizedBox(height: 24),

            // Info note about templates
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.blue[50],
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Colors.blue[200]!),
              ),
              child: Row(
                children: [
                  Icon(Icons.info_outline, color: Colors.blue[700], size: 20),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'All 4 resume formats (ATS, Modern, One-page, Skill-based) will be generated',
                      style: TextStyle(color: Colors.blue[900], fontSize: 13),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Optimize Button
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: (_busy || _extractedText == null) ? null : _optimize,
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.all(16),
                ),
                child: _busy
                    ? const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          ),
                          SizedBox(width: 12),
                          Text('Optimizing...'),
                        ],
                      )
                    : const Text('Optimize'),
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}

class _TagEditor extends StatefulWidget {
  final String label;
  final List<String> tags;
  final ValueChanged<List<String>> onChanged;
  const _TagEditor({
    required this.label,
    required this.tags,
    required this.onChanged,
  });
  @override
  State<_TagEditor> createState() => _TagEditorState();
}

class _TagEditorState extends State<_TagEditor> {
  final _ctrl = TextEditingController();
  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(widget.label, style: const TextStyle(fontWeight: FontWeight.bold)),
        Wrap(
          spacing: 8,
          children: widget.tags
              .map(
                (t) => Chip(
                  label: Text(t),
                  onDeleted: () {
                    final copy = [...widget.tags];
                    copy.remove(t);
                    widget.onChanged(copy);
                  },
                ),
              )
              .toList(),
        ),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _ctrl,
                decoration: const InputDecoration(hintText: 'Add a tag'),
              ),
            ),
            const SizedBox(width: 8),
            ElevatedButton(
              onPressed: () {
                final v = _ctrl.text.trim();
                if (v.isEmpty) return;
                final copy = [...widget.tags, v];
                widget.onChanged(copy);
                _ctrl.clear();
              },
              child: const Text('Add'),
            ),
          ],
        ),
      ],
    );
  }
}
