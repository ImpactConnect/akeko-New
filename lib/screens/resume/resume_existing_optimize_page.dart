import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../utils/constants.dart';
import 'package:file_picker/file_picker.dart';
import 'package:archive/archive.dart';
import '../../routes/app_routes.dart';

class ResumeExistingOptimizePage extends StatefulWidget {
  const ResumeExistingOptimizePage({super.key});

  @override
  State<ResumeExistingOptimizePage> createState() =>
      _ResumeExistingOptimizePageState();
}

class _ResumeExistingOptimizePageState
    extends State<ResumeExistingOptimizePage> {
  final _existingText = TextEditingController();
  final _targetTitles = <String>[];
  final _industryKeywords = <String>[];
  final _roleRequirementsCtrl = TextEditingController();
  String _seniority = 'entry';
  String _template = 'ATS';
  bool _busy = false;
  Map<String, dynamic>? _result;
  String? _pickedFileName;

  @override
  void dispose() {
    _existingText.dispose();
    _roleRequirementsCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickResumeFile() async {
    final res = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'doc', 'docx', 'txt'],
      withData: true,
    );
    if (res == null || res.files.isEmpty) return;
    final file = res.files.first;
    setState(() => _pickedFileName = file.name);
    final bytes = file.bytes;
    if (bytes == null) return;
    final ext = file.extension?.toLowerCase();
    try {
      if (ext == 'txt') {
        _existingText.text = utf8.decode(bytes);
      } else if (ext == 'docx') {
        _existingText.text = _extractDocxText(bytes);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'PDF/DOC text extraction not supported yet. Please paste.',
            ),
          ),
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to read file: $e')));
    }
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
    setState(() => _busy = true);
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.optimizeExistingResumeEndpoint,
      );
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'existingText': _existingText.text,
          'target': {
            'titles': _targetTitles,
            'industryKeywords': _industryKeywords,
            'requirements': _roleRequirementsCtrl.text
                .split(RegExp(r'[\n;,]+'))
                .map((e) => e.trim())
                .where((e) => e.isNotEmpty)
                .toList(),
            'seniority': _seniority,
          },
          'template': _template,
        }),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        if (mounted) {
          Navigator.pushNamed(
            context,
            AppRoutes.resumeGuided,
            arguments: {'initialData': data},
          );
        }
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Optimize failed: ${res.statusCode}')),
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error: $e')));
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
            const Text('Upload or paste your resume text'),
            const SizedBox(height: 8),
            Row(
              children: [
                ElevatedButton.icon(
                  onPressed: _pickResumeFile,
                  icon: const Icon(Icons.upload_file),
                  label: const Text('Upload Resume (PDF/DOC/DOCX)'),
                ),
                const SizedBox(width: 8),
                if (_pickedFileName != null)
                  Flexible(
                    child: Text(
                      _pickedFileName!,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _existingText,
              minLines: 8,
              maxLines: 20,
              decoration: const InputDecoration(border: OutlineInputBorder()),
            ),
            const SizedBox(height: 16),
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
            const SizedBox(height: 8),
            Text(
              'Role Requirements',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            TextField(
              controller: _roleRequirementsCtrl,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(
                border: OutlineInputBorder(),
                hintText: 'Describe requirements for the target role',
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Role Level',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            DropdownButton<String>(
              value: _seniority,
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
            const SizedBox(height: 8),
            Text(
              'Select Resume Template',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            DropdownButton<String>(
              value: _template,
              items: const [
                DropdownMenuItem(value: 'ATS', child: Text('ATS')),
                DropdownMenuItem(value: 'Modern', child: Text('Modern')),
                DropdownMenuItem(value: 'One-page', child: Text('One-page')),
                DropdownMenuItem(
                  value: 'Skill-based',
                  child: Text('Skill-based'),
                ),
              ],
              onChanged: (v) {
                if (v != null) setState(() => _template = v);
              },
            ),
            const SizedBox(height: 12),
            ElevatedButton(
              onPressed: _busy ? null : _optimize,
              child: const Text('Optimize'),
            ),
            const SizedBox(height: 12),
            if (_result != null) Text(jsonEncode(_result)),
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
