import 'dart:convert';
import 'dart:typed_data';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/math_markdown_body.dart';

/// Canonical Akeko+ Exam Pack JSON v2.0 template snippet for quick admin copy.
const String kAkekoExamPackV2Template = '''{
  "schema_version": "2.0",
  "pack_meta": {
    "exam_type": "JAMB",
    "subject": "Physics",
    "year": "2024",
    "default_type": "MCQ",
    "language": "en"
  },
  "stimuli": [
    {
      "id": "stim_circuit_01",
      "stimulus_type": "diagram",
      "chain_mode": "sequential_dependent",
      "title": "DC Resistor Circuit (Q11–Q12)",
      "instruction": "Use the circuit and table below to answer questions 11 and 12.\\n\\n| Component | Value |\\n|---|---|\\n| EMF (\$E\$) | \$12\\\\,\\\\text{V}\$ |\\n| \$R_1\$ | \$4\\\\,\\\\Omega\$ |\\n| \$R_2\$ | \$6\\\\,\\\\Omega\$ |",
      "content_markdown": null,
      "media_url": null,
      "media_alt": "12V battery connected across resistors R1 and R2",
      "assigned_questions": [11, 12]
    }
  ],
  "questions": [
    {
      "question_number": 11,
      "type": "MCQ",
      "topic": "Current Electricity",
      "difficulty": "medium",
      "stimulus_ref": "stim_circuit_01",
      "group_order": 1,
      "depends_on_questions": [],
      "question_text": "Calculate the total resistance when \$R_1\$ and \$R_2\$ are connected in series.",
      "options": ["\$2.4\\\\,\\\\Omega\$", "\$6.0\\\\,\\\\Omega\$", "\$10.0\\\\,\\\\Omega\$", "\$24.0\\\\,\\\\Omega\$"]
    },
    {
      "question_number": 12,
      "type": "MCQ",
      "topic": "Current Electricity",
      "difficulty": "medium",
      "stimulus_ref": "stim_circuit_01",
      "group_order": 2,
      "depends_on_questions": [11],
      "question_text": "Using your result from Question 11, calculate the current drawn from the \$12\\\\,\\\\text{V}\$ source.",
      "options": ["\$0.8\\\\,\\\\text{A}\$", "\$1.2\\\\,\\\\text{A}\$", "\$2.0\\\\,\\\\text{A}\$", "\$5.0\\\\,\\\\text{A}\$"]
    }
  ]
}''';

/// Detects MIME type & extension from raw image bytes.
(String ext, String mime) detectImageMime(Uint8List bytes) {
  if (bytes.length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) {
    return ('jpg', 'image/jpeg');
  }
  if (bytes.length >= 4 && bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46) {
    return ('gif', 'image/gif');
  }
  if (bytes.length >= 12 &&
      bytes[0] == 0x52 &&
      bytes[1] == 0x49 &&
      bytes[8] == 0x57 &&
      bytes[9] == 0x45) {
    return ('webp', 'image/webp');
  }
  return ('png', 'image/png');
}

/// Dialog: Link selected questions into an existing Shared Exhibit OR create a new Chain Exhibit inline.
class LinkToChainDialog extends StatefulWidget {
  final String examType;
  final String subject;
  final String? defaultYear;
  final List<String> selectedDocIds;
  final List<Map<String, dynamic>> existingStimuli;

  const LinkToChainDialog({
    super.key,
    required this.examType,
    required this.subject,
    this.defaultYear,
    required this.selectedDocIds,
    required this.existingStimuli,
  });

  @override
  State<LinkToChainDialog> createState() => _LinkToChainDialogState();
}

class _LinkToChainDialogState extends State<LinkToChainDialog> {
  bool _createNew = true;
  String? _selectedStimId;
  String _stimType = 'passage';
  String _chainMode = 'shared_exhibit';
  late final TextEditingController _yearCtrl;
  final _titleCtrl = TextEditingController();
  final _instructionCtrl = TextEditingController();
  final _passageCtrl = TextEditingController();
  final _mediaUrlCtrl = TextEditingController();
  final _mediaAltCtrl = TextEditingController();
  Uint8List? _pickedBytes;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _yearCtrl = TextEditingController(text: widget.defaultYear ?? '');
    if (widget.existingStimuli.isNotEmpty) {
      _selectedStimId = widget.existingStimuli.first['id']?.toString();
      _createNew = false;
    }
  }

  @override
  void dispose() {
    _yearCtrl.dispose();
    _titleCtrl.dispose();
    _instructionCtrl.dispose();
    _passageCtrl.dispose();
    _mediaUrlCtrl.dispose();
    _mediaAltCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDiagram() async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery);
    if (picked != null) {
      final bytes = await picked.readAsBytes();
      if (mounted) setState(() => _pickedBytes = bytes);
    }
  }

  Future<void> _submit() async {
    setState(() => _busy = true);
    try {
      String? stimId;
      Map<String, dynamic>? newStim;

      if (!_createNew) {
        if (_selectedStimId == null || _selectedStimId!.isEmpty) {
          throw Exception('Choose an existing exhibit or switch to Create New.');
        }
        stimId = _selectedStimId;
      } else {
        String mediaUrl = _mediaUrlCtrl.text.trim();
        if (_pickedBytes != null) {
          final (ext, mime) = detectImageMime(_pickedBytes!);
          final ref = FirebaseStorage.instance
              .ref()
              .child('past_questions_media')
              .child(widget.examType)
              .child(widget.subject)
              .child('chain_${DateTime.now().millisecondsSinceEpoch}.$ext');
          await ref.putData(_pickedBytes!, SettableMetadata(contentType: mime));
          mediaUrl = await ref.getDownloadURL();
        }
        if (_passageCtrl.text.trim().isEmpty &&
            _instructionCtrl.text.trim().isEmpty &&
            mediaUrl.isEmpty) {
          throw Exception('Provide a passage, table/instruction, or diagram for the new exhibit.');
        }
        newStim = {
          'year': _yearCtrl.text.trim().isNotEmpty ? _yearCtrl.text.trim() : null,
          'stimulus_type': _stimType,
          'chain_mode': _chainMode,
          'title': _titleCtrl.text.trim(),
          'instruction': _instructionCtrl.text.trim(),
          'content_markdown': _passageCtrl.text.trim(),
          'media_url': mediaUrl,
          'media_alt': _mediaAltCtrl.text.trim(),
        };
      }

      final res = await ExamPrepService().linkChainViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: widget.selectedDocIds,
        stimulusId: stimId,
        newStimulus: newStim,
      );
      if (mounted) Navigator.pop(context, res);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Link failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 680, maxHeight: 740),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Link ${widget.selectedDocIds.length} Question(s) into a Chain',
              style: const TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 10),
            SegmentedButton<bool>(
              segments: const [
                ButtonSegment(value: false, label: Text('Attach to Existing Exhibit')),
                ButtonSegment(value: true, label: Text('Create New Shared Exhibit')),
              ],
              selected: {_createNew},
              onSelectionChanged: (s) => setState(() => _createNew = s.first),
            ),
            const SizedBox(height: 14),
            Expanded(
              child: SingleChildScrollView(
                child: !_createNew
                    ? widget.existingStimuli.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('No existing exhibits in this subject yet. Switch to "Create New Shared Exhibit".'),
                          )
                        : DropdownButtonFormField<String>(
                            value: widget.existingStimuli.any((s) => s['id'] == _selectedStimId)
                                ? _selectedStimId
                                : null,
                            decoration: const InputDecoration(
                              labelText: 'Select Shared Exhibit',
                              border: OutlineInputBorder(),
                            ),
                            items: widget.existingStimuli.map((s) {
                              final id = s['id'].toString();
                              final title = (s['title'] ?? id).toString();
                              final type = (s['stimulus_type'] ?? 'exhibit').toString();
                              final yr = (s['year'] ?? '').toString();
                              return DropdownMenuItem(
                                value: id,
                                child: Text('[$type${yr.isNotEmpty ? ' · $yr' : ''}] $title',
                                    overflow: TextOverflow.ellipsis),
                              );
                            }).toList(),
                            onChanged: (v) => setState(() => _selectedStimId = v),
                          )
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: DropdownButtonFormField<String>(
                                  value: _stimType,
                                  decoration: const InputDecoration(
                                    labelText: 'Exhibit Type',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                  items: const [
                                    DropdownMenuItem(value: 'passage', child: Text('Passage / Extract')),
                                    DropdownMenuItem(value: 'cloze', child: Text('Cloze / Register')),
                                    DropdownMenuItem(value: 'diagram', child: Text('Shared Diagram / Graph')),
                                    DropdownMenuItem(value: 'table', child: Text('Data Table / Equations')),
                                    DropdownMenuItem(value: 'experiment', child: Text('Experiment / Lab Setup')),
                                    DropdownMenuItem(value: 'case_study', child: Text('Case Study')),
                                  ],
                                  onChanged: (v) => setState(() => _stimType = v ?? 'passage'),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: DropdownButtonFormField<String>(
                                  value: _chainMode,
                                  decoration: const InputDecoration(
                                    labelText: 'Chain Mode',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                  items: const [
                                    DropdownMenuItem(value: 'shared_exhibit', child: Text('Shared Exhibit')),
                                    DropdownMenuItem(
                                        value: 'sequential_dependent',
                                        child: Text('Sequential (Builds Step-by-Step)')),
                                    DropdownMenuItem(value: 'cloze_blanks', child: Text('Cloze Numbered Blanks')),
                                  ],
                                  onChanged: (v) => setState(() => _chainMode = v ?? 'shared_exhibit'),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                flex: 2,
                                child: TextField(
                                  controller: _titleCtrl,
                                  decoration: const InputDecoration(
                                    labelText: 'Exhibit Title',
                                    hintText: 'e.g., Mammalian Ear Diagram (Q11–Q14)',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: TextField(
                                  controller: _yearCtrl,
                                  decoration: const InputDecoration(
                                    labelText: 'Year',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _instructionCtrl,
                            maxLines: 3,
                            decoration: const InputDecoration(
                              labelText: 'Instruction / Markdown Data Table (Optional)',
                              border: OutlineInputBorder(),
                            ),
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _mediaUrlCtrl,
                                  decoration: const InputDecoration(
                                    labelText: 'Diagram Image URL (Optional)',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              OutlinedButton.icon(
                                onPressed: _pickDiagram,
                                icon: const Icon(Icons.upload_file, size: 16),
                                label: Text(_pickedBytes != null ? 'Image Ready' : 'Upload'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _mediaAltCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Diagram Description / AI Vision Alt Note (Optional)',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _passageCtrl,
                            maxLines: 5,
                            decoration: const InputDecoration(
                              labelText: 'Passage / Cloze / Case Study Markdown (Optional)',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ],
                      ),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _busy ? null : () => Navigator.pop(context),
                  child: const Text('Cancel'),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: _busy ? null : _submit,
                  icon: _busy
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.link, size: 18),
                  label: Text(_busy ? 'Linking...' : 'Link Chain'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Dialog: Inspect the exact multimodal AI Context Packet ("What AI Sees") & Student CBT view.
class AiContextInspectorDialog extends StatelessWidget {
  final Map<String, dynamic> question;
  final Map<String, dynamic>? stimulus;
  final List<Map<String, dynamic>> precedingSiblings;

  const AiContextInspectorDialog({
    super.key,
    required this.question,
    this.stimulus,
    this.precedingSiblings = const [],
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final qNum = question['question_number'] ?? '?';
    final qText = (question['question_text'] ?? question['question'] ?? '').toString();
    final options = ((question['options'] as List?) ?? []).map((e) => e.toString()).toList();
    final passage =
        (question['passage'] ?? stimulus?['content_markdown'] ?? stimulus?['passage'] ?? '')
            .toString()
            .trim();
    final instruction =
        (question['instruction'] ?? stimulus?['instruction'] ?? '').toString().trim();
    final mediaUrl =
        (question['media_url'] ?? question['image_url'] ?? stimulus?['media_url'] ?? '')
            .toString()
            .trim();
    final mediaAlt = (question['media_alt'] ?? stimulus?['media_alt'] ?? '').toString().trim();
    final deps = ((question['depends_on_questions'] as List?) ?? []).join(', ');
    final chainMode = (question['chain_mode'] ?? stimulus?['chain_mode'] ?? '').toString();
    final stimTitle = (stimulus?['title'] ?? question['stimulus_title'] ?? '').toString();

    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 780, maxHeight: 780),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.visibility_outlined, color: theme.colorScheme.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'AI Examiner Context & Student CBT Preview — Q#$qNum',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const Divider(),
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (stimTitle.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Chip(
                          avatar: const Icon(Icons.account_tree_outlined, size: 16),
                          label: Text(
                            '$stimTitle${chainMode.isNotEmpty ? '  ·  Mode: $chainMode' : ''}',
                          ),
                        ),
                      ),
                    if (deps.isNotEmpty)
                      Container(
                        width: double.infinity,
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.indigo.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'Sequential Dependency: Explicitly depends on Q#$deps (passed to AI Examiner before grading).',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                        ),
                      ),
                    if (mediaUrl.isNotEmpty) ...[
                      const Text('Attached Multimodal Vision Image:',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                      const SizedBox(height: 6),
                      Container(
                        height: 180,
                        width: double.infinity,
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          border: Border.all(color: theme.dividerColor),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Image.network(
                          mediaUrl,
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) =>
                              const Center(child: Text('Image could not be loaded')),
                        ),
                      ),
                      if (mediaAlt.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text('Vision Alt Note: $mediaAlt',
                              style: theme.textTheme.bodySmall),
                        ),
                      const SizedBox(height: 12),
                    ],
                    if (instruction.isNotEmpty) ...[
                      const Text('Instruction / Data Table:',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                      const SizedBox(height: 4),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.surfaceContainerLowest,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: theme.dividerColor),
                        ),
                        child: MathMarkdownBody(data: instruction),
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (passage.isNotEmpty) ...[
                      const Text('Shared Passage / Cloze Text:',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                      const SizedBox(height: 4),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.surfaceContainerLowest,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: theme.dividerColor),
                        ),
                        child: MathMarkdownBody(data: passage),
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (precedingSiblings.isNotEmpty) ...[
                      Text(
                        'Preceding Chained Siblings Sent to AI (${precedingSiblings.length}):',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                      ),
                      const SizedBox(height: 4),
                      ...precedingSiblings.map((s) {
                        final sn = s['question_number'] ?? '?';
                        final st = (s['question_text'] ?? s['question'] ?? '').toString();
                        final sa = (s['correct_answer'] ?? s['ai_resolved_answer'] ?? '').toString();
                        return Card(
                          elevation: 0,
                          margin: const EdgeInsets.only(bottom: 6),
                          child: ListTile(
                            dense: true,
                            leading: CircleAvatar(radius: 13, child: Text('$sn', style: const TextStyle(fontSize: 11))),
                            title: Text(st, maxLines: 2, overflow: TextOverflow.ellipsis),
                            trailing: sa.isNotEmpty ? Chip(label: Text('Ans: $sa')) : null,
                          ),
                        );
                      }),
                      const SizedBox(height: 12),
                    ],
                    const Text('Rendered Question (Student CBT View):',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
                    const SizedBox(height: 6),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        border: Border.all(color: theme.colorScheme.primary.withValues(alpha: 0.4)),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          MathMarkdownBody(data: qText),
                          if (options.isNotEmpty) ...[
                            const SizedBox(height: 10),
                            ...options.asMap().entries.map((e) {
                              final letter = String.fromCharCode(65 + e.key);
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 6),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('$letter. ',
                                        style: const TextStyle(fontWeight: FontWeight.bold)),
                                    Expanded(child: MathMarkdownBody(data: e.value)),
                                  ],
                                ),
                              );
                            }),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Context Hash: ${question['context_hash'] ?? '—'}  ·  AI Cache Hash: ${question['ai_context_hash'] ?? 'Not resolved yet'}',
                      style: const TextStyle(fontFamily: 'IBMPlexMono', fontSize: 11, color: Colors.grey),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Close'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Dialog: Export Exam Pack JSON v2.0 (pretty-printed, copyable).
class ExportPackV2Dialog extends StatelessWidget {
  final Map<String, dynamic> pack;

  const ExportPackV2Dialog({super.key, required this.pack});

  @override
  Widget build(BuildContext context) {
    final pretty = const JsonEncoder.withIndent('  ').convert(pack);
    final qCount = (pack['questions'] as List?)?.length ?? 0;
    final sCount = (pack['stimuli'] as List?)?.length ?? 0;

    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 780, maxHeight: 700),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.data_object),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Exported Akeko+ JSON v2.0 ($qCount questions · $sCount shared exhibits)',
                    style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                  ),
                ),
                FilledButton.icon(
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: pretty));
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('JSON v2.0 pack copied to clipboard!')),
                    );
                  },
                  icon: const Icon(Icons.copy, size: 16),
                  label: const Text('Copy JSON'),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Expanded(
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Theme.of(context).dividerColor),
                ),
                child: SingleChildScrollView(
                  child: SelectableText(
                    pretty,
                    style: const TextStyle(fontFamily: 'IBMPlexMono', fontSize: 12),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Close'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
