import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';

/// Unified manager for Shared Passages, Cloze Registers, Shared Diagrams, and Data Tables
/// (`past_questions/{examType}/{subject}/stimuli/items/{id}` + legacy `passages/all_passages`).
class PassagesList extends StatefulWidget {
  final String examType;
  final String subject;
  final String? year;

  const PassagesList({
    super.key,
    required this.examType,
    required this.subject,
    this.year,
  });

  @override
  State<PassagesList> createState() => _PassagesListState();
}

class _PassagesListState extends State<PassagesList> {
  int _refreshSeed = 0;

  void _refresh() {
    if (mounted) setState(() => _refreshSeed++);
  }

  Future<List<Map<String, dynamic>>> _loadUnifiedExhibits() async {
    final baseCol = FirebaseFirestore.instance
        .collection('past_questions')
        .doc(widget.examType)
        .collection(widget.subject);

    Query<Map<String, dynamic>> stimQuery = baseCol.doc('stimuli').collection('items');
    Query<Map<String, dynamic>> legacyQuery = baseCol.doc('passages').collection('all_passages');

    if (widget.year != null && widget.year!.isNotEmpty) {
      stimQuery = stimQuery.where('year', isEqualTo: widget.year);
      legacyQuery = legacyQuery.where('year', isEqualTo: widget.year);
    }

    final results = await Future.wait([
      stimQuery.get().catchError((_) => baseCol.doc('stimuli').collection('items').limit(0).get()),
      legacyQuery.get().catchError((_) => baseCol.doc('passages').collection('all_passages').limit(0).get()),
    ]);

    final byId = <String, Map<String, dynamic>>{};

    for (final doc in results[1].docs) {
      final d = doc.data();
      byId[doc.id] = {
        ...d,
        '_id': doc.id,
        '_source': 'legacy_passages',
        'stimulus_type': d['stimulus_type'] ?? (d['media_url'] != null ? 'diagram' : 'passage'),
        'title': d['title'] ?? 'Comprehension Passage',
        'passage': d['content_markdown'] ?? d['passage'] ?? d['text'] ?? '',
      };
    }

    // Modern `stimuli/items` overrides same ID if migrated
    for (final doc in results[0].docs) {
      final d = doc.data();
      byId[doc.id] = {
        ...d,
        '_id': doc.id,
        '_source': 'stimuli',
        'stimulus_type': d['stimulus_type'] ?? (d['media_url'] != null ? 'diagram' : 'passage'),
        'title': d['title'] ?? 'Shared Exhibit',
        'passage': d['content_markdown'] ?? d['passage'] ?? d['text'] ?? '',
      };
    }

    final list = byId.values.toList();
    list.sort((a, b) {
      final ya = (a['year'] ?? '').toString();
      final yb = (b['year'] ?? '').toString();
      if (ya != yb) return yb.compareTo(ya);
      final ta = a['updated_at'] is Timestamp
          ? (a['updated_at'] as Timestamp).millisecondsSinceEpoch
          : (a['created_at'] is Timestamp ? (a['created_at'] as Timestamp).millisecondsSinceEpoch : 0);
      final tb = b['updated_at'] is Timestamp
          ? (b['updated_at'] as Timestamp).millisecondsSinceEpoch
          : (b['created_at'] is Timestamp ? (b['created_at'] as Timestamp).millisecondsSinceEpoch : 0);
      return tb.compareTo(ta);
    });
    return list;
  }

  void _editExhibit(BuildContext context, String? docId, Map<String, dynamic>? data) {
    showDialog(
      context: context,
      builder: (ctx) => _EditStimulusDialog(
        docId: docId,
        examType: widget.examType,
        subject: widget.subject,
        data: data,
        defaultYear: widget.year,
      ),
    ).then((_) => _refresh());
  }

  Future<void> _deleteExhibit(BuildContext context, Map<String, dynamic> item) async {
    final docId = item['_id'] as String;
    final year = item['year']?.toString() ?? '';
    final assigned = ((item['assigned_questions'] as List?) ?? [])
        .map((e) => int.tryParse(e.toString()))
        .whereType<int>()
        .toSet();

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Shared Exhibit?'),
        content: const Text(
          'This will delete the shared passage/diagram/table exhibit and unlink its stimulus reference from assigned questions.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete & Unlink'),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    final baseCol = FirebaseFirestore.instance
        .collection('past_questions')
        .doc(widget.examType)
        .collection(widget.subject);

    await Future.wait([
      baseCol.doc('stimuli').collection('items').doc(docId).delete().catchError((_) {}),
      baseCol.doc('passages').collection('all_passages').doc(docId).delete().catchError((_) {}),
    ]);

    // Unlink questions that pointed to this stimulus_id or assigned range
    if (year.isNotEmpty) {
      final qsSnap = await baseCol.where('year', isEqualTo: year).get();
      var batch = FirebaseFirestore.instance.batch();
      int ops = 0;
      for (final qDoc in qsSnap.docs) {
        if (qDoc.id == 'passages' || qDoc.id == 'stimuli') continue;
        final qData = qDoc.data();
        final qSid = (qData['stimulus_id'] ?? qData['passage_id'] ?? '').toString();
        final qNum = int.tryParse((qData['question_number'] ?? '').toString());
        if (qSid == docId || (qSid.isEmpty && qNum != null && assigned.contains(qNum))) {
          batch.update(qDoc.reference, {
            'stimulus_id': FieldValue.delete(),
            'passage_id': FieldValue.delete(),
            'stimulus_title': FieldValue.delete(),
            'group_order': FieldValue.delete(),
            'group_range': FieldValue.delete(),
            'passage': null,
          });
          ops++;
          if (ops >= 400) {
            await batch.commit();
            batch = FirebaseFirestore.instance.batch();
            ops = 0;
          }
        }
      }
      if (ops > 0) await batch.commit();
    }

    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Shared exhibit deleted and unlinked.')),
      );
      _refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Shared Passages, Cloze Texts, Diagrams & Data Tables (Chained Context)',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                ),
              ),
              IconButton(
                tooltip: 'Refresh Exhibits',
                onPressed: _refresh,
                icon: const Icon(Icons.refresh),
              ),
              const SizedBox(width: 8),
              FilledButton.icon(
                onPressed: () => _editExhibit(context, null, null),
                icon: const Icon(Icons.add),
                label: const Text('Add Shared Exhibit'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: FutureBuilder<List<Map<String, dynamic>>>(
              key: ValueKey('${widget.examType}_${widget.subject}_${widget.year}_$_refreshSeed'),
              future: _loadUnifiedExhibits(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(child: Text('Error: ${snapshot.error}'));
                }
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                final items = snapshot.data ?? [];
                if (items.isEmpty) {
                  return Center(
                    child: Text(
                      'No shared passages, diagrams, or tables found for this filter.',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  );
                }

                return ListView.builder(
                  itemCount: items.length,
                  itemBuilder: (context, index) {
                    final item = items[index];
                    final docId = item['_id'] as String;
                    return _StimulusCard(
                      data: item,
                      onEdit: () => _editExhibit(context, docId, item),
                      onDelete: () => _deleteExhibit(context, item),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _StimulusCard extends StatelessWidget {
  final Map<String, dynamic> data;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  const _StimulusCard({
    required this.data,
    required this.onEdit,
    required this.onDelete,
  });

  @override
  Widget build(BuildContext context) {
    final title = (data['title'] ?? 'Shared Exhibit').toString();
    final stimType = (data['stimulus_type'] ?? 'passage').toString().toUpperCase();
    final year = data['year']?.toString() ?? 'Unknown';
    final passage = (data['passage'] ?? data['content_markdown'] ?? data['text'] ?? '').toString();
    final instruction = (data['instruction'] ?? '').toString();
    final mediaUrl = (data['media_url'] ?? data['image_url'])?.toString();
    final assignedTo =
        (data['assigned_questions'] as List<dynamic>?)?.join(', ') ?? 'Auto-linked by ID';

    return Card(
      margin: const EdgeInsets.only(bottom: 14),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Chip(label: Text('Year: $year')),
                const SizedBox(width: 8),
                Chip(
                  backgroundColor: Colors.indigo.shade50,
                  label: Text(
                    stimType,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.bold,
                      color: Colors.indigo.shade700,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                IconButton(icon: const Icon(Icons.edit), onPressed: onEdit),
                IconButton(
                  icon: const Icon(Icons.delete_outline, color: Colors.red),
                  onPressed: onDelete,
                ),
              ],
            ),
            if (mediaUrl != null && mediaUrl.isNotEmpty) ...[
              const SizedBox(height: 10),
              SizedBox(
                height: 130,
                child: Image.network(
                  mediaUrl,
                  fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => const Icon(Icons.broken_image, color: Colors.grey),
                ),
              ),
            ],
            if (instruction.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  instruction,
                  maxLines: 4,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13, fontStyle: FontStyle.italic),
                ),
              ),
            ],
            if (passage.isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                passage,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 14),
              ),
            ],
            const SizedBox(height: 10),
            Text(
              'Chained to Questions: $assignedTo',
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                color: Colors.blue,
                fontSize: 13,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EditStimulusDialog extends StatefulWidget {
  final String? docId;
  final String examType;
  final String subject;
  final Map<String, dynamic>? data;
  final String? defaultYear;

  const _EditStimulusDialog({
    this.docId,
    required this.examType,
    required this.subject,
    this.data,
    this.defaultYear,
  });

  @override
  State<_EditStimulusDialog> createState() => _EditStimulusDialogState();
}

class _EditStimulusDialogState extends State<_EditStimulusDialog> {
  late TextEditingController _yearController;
  late TextEditingController _titleController;
  late TextEditingController _instructionController;
  late TextEditingController _textController;
  late TextEditingController _mediaUrlController;
  late TextEditingController _questionsController;

  String _stimulusType = 'passage';
  Uint8List? _pickedImageBytes;
  bool _isSaving = false;
  late Set<int> _previousAssigned;

  @override
  void initState() {
    super.initState();
    _yearController = TextEditingController(
      text: widget.data?['year']?.toString() ?? widget.defaultYear ?? '',
    );
    _stimulusType = (widget.data?['stimulus_type'] ?? 'passage').toString().toLowerCase();
    if (!['passage', 'cloze', 'diagram', 'table'].contains(_stimulusType)) {
      _stimulusType = 'passage';
    }
    _titleController = TextEditingController(
      text: widget.data?['title']?.toString() ?? '',
    );
    _instructionController = TextEditingController(
      text: widget.data?['instruction']?.toString() ?? '',
    );
    _textController = TextEditingController(
      text: (widget.data?['passage'] ??
              widget.data?['content_markdown'] ??
              widget.data?['text'] ??
              '')
          .toString(),
    );
    _mediaUrlController = TextEditingController(
      text: (widget.data?['media_url'] ?? widget.data?['image_url'] ?? '').toString(),
    );

    final assigned = ((widget.data?['assigned_questions'] as List?) ?? [])
        .map((e) => int.tryParse(e.toString()))
        .whereType<int>()
        .toList();
    _previousAssigned = assigned.toSet();
    _questionsController = TextEditingController(text: assigned.join(', '));
  }

  @override
  void dispose() {
    _yearController.dispose();
    _titleController.dispose();
    _instructionController.dispose();
    _textController.dispose();
    _mediaUrlController.dispose();
    _questionsController.dispose();
    super.dispose();
  }

  Future<void> _pickDiagram() async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(source: ImageSource.gallery);
    if (picked != null) {
      final bytes = await picked.readAsBytes();
      setState(() {
        _pickedImageBytes = bytes;
      });
    }
  }

  Set<int> _parseQuestionRange(String raw) {
    final out = <int>{};
    if (raw.trim().isEmpty) return out;
    for (var part in raw.split(',')) {
      part = part.trim();
      if (part.contains('-')) {
        final range = part.split('-');
        if (range.length == 2) {
          final start = int.tryParse(range[0].trim());
          final end = int.tryParse(range[1].trim());
          if (start != null && end != null && start <= end && end - start <= 60) {
            for (var i = start; i <= end; i++) {
              out.add(i);
            }
          }
        }
      } else {
        final n = int.tryParse(part);
        if (n != null) out.add(n);
      }
    }
    return out;
  }

  Future<void> _save() async {
    final year = _yearController.text.trim();
    final passageText = _textController.text.trim();
    final instructionText = _instructionController.text.trim();
    String mediaUrl = _mediaUrlController.text.trim();

    if (year.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Year is required.')),
      );
      return;
    }
    if (passageText.isEmpty && instructionText.isEmpty && mediaUrl.isEmpty && _pickedImageBytes == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Provide a passage, table/instruction, or diagram image for this exhibit.'),
        ),
      );
      return;
    }

    setState(() => _isSaving = true);

    try {
      final baseCol = FirebaseFirestore.instance
          .collection('past_questions')
          .doc(widget.examType)
          .collection(widget.subject);

      final stimDocRef = widget.docId != null
          ? baseCol.doc('stimuli').collection('items').doc(widget.docId)
          : baseCol.doc('stimuli').collection('items').doc();
      final stimId = stimDocRef.id;

      if (_pickedImageBytes != null) {
        final bytes = _pickedImageBytes!;
        String ext = 'png';
        String mime = 'image/png';
        if (bytes.length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) {
          ext = 'jpg';
          mime = 'image/jpeg';
        } else if (bytes.length >= 4 && bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46) {
          ext = 'gif';
          mime = 'image/gif';
        } else if (bytes.length >= 12 &&
            bytes[0] == 0x52 &&
            bytes[1] == 0x49 &&
            bytes[8] == 0x57 &&
            bytes[9] == 0x45) {
          ext = 'webp';
          mime = 'image/webp';
        }
        final storageRef = FirebaseStorage.instance
            .ref()
            .child('past_questions_media')
            .child(widget.examType)
            .child(widget.subject)
            .child('${stimId}_${DateTime.now().millisecondsSinceEpoch}.$ext');
        await storageRef.putData(
          bytes,
          SettableMetadata(contentType: mime),
        );
        mediaUrl = await storageRef.getDownloadURL();
      }

      final assignedList = _parseQuestionRange(_questionsController.text).toList()..sort();
      final removedQuestions = _previousAssigned.difference(assignedList.toSet());
      final groupRange = assignedList.isNotEmpty
          ? [assignedList.first, assignedList.last]
          : null;

      final autoTitle = _titleController.text.trim().isNotEmpty
          ? _titleController.text.trim()
          : groupRange != null
              ? '${_stimulusType.toUpperCase()} Exhibit (Questions ${groupRange[0]}–${groupRange[1]})'
              : '${_stimulusType.toUpperCase()} Exhibit ($year)';

      await stimDocRef.set({
        'year': year,
        'stimulus_type': _stimulusType,
        'title': autoTitle,
        'instruction': instructionText.isNotEmpty ? instructionText : null,
        'content_markdown': passageText.isNotEmpty ? passageText : null,
        'passage': passageText.isNotEmpty ? passageText : null,
        'text': passageText.isNotEmpty ? passageText : null,
        'media_url': mediaUrl.isNotEmpty ? mediaUrl : null,
        'assigned_questions': assignedList,
        'group_range': groupRange,
        'updated_at': FieldValue.serverTimestamp(),
        if (widget.docId == null) 'created_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Remove duplicate legacy passage entry if migrated into stimuli/items
      if (widget.docId != null && widget.data?['_source'] == 'legacy_passages') {
        await baseCol
            .doc('passages')
            .collection('all_passages')
            .doc(widget.docId)
            .delete()
            .catchError((_) {});
      }

      // Update assigned questions & unlink any removed question numbers
      if (assignedList.isNotEmpty || removedQuestions.isNotEmpty) {
        final qsSnapshot = await baseCol.where('year', isEqualTo: year).get();
        var batch = FirebaseFirestore.instance.batch();
        int ops = 0;

        Future<void> flush([bool force = false]) async {
          if (ops >= 400 || (force && ops > 0)) {
            await batch.commit();
            batch = FirebaseFirestore.instance.batch();
            ops = 0;
          }
        }

        for (final qDoc in qsSnapshot.docs) {
          if (qDoc.id == 'passages' || qDoc.id == 'stimuli') continue;
          final qData = qDoc.data();
          final qNum = int.tryParse((qData['question_number'] ?? '').toString());
          if (qNum == null) continue;

          if (assignedList.contains(qNum)) {
            final orderIdx = assignedList.indexOf(qNum) + 1;
            batch.update(qDoc.reference, {
              'stimulus_id': stimId,
              'passage_id': stimId,
              'stimulus_type': _stimulusType,
              'stimulus_title': autoTitle,
              'group_order': orderIdx,
              'group_range': groupRange,
              'passage': passageText.isNotEmpty ? passageText : FieldValue.delete(),
              'instruction': instructionText.isNotEmpty ? instructionText : FieldValue.delete(),
              'media_url': mediaUrl.isNotEmpty ? mediaUrl : FieldValue.delete(),
              'updated_at': FieldValue.serverTimestamp(),
            });
            ops++;
            await flush(false);
          } else if (removedQuestions.contains(qNum) &&
              (qData['stimulus_id'] == stimId || qData['passage_id'] == stimId)) {
            batch.update(qDoc.reference, {
              'stimulus_id': FieldValue.delete(),
              'passage_id': FieldValue.delete(),
              'stimulus_title': FieldValue.delete(),
              'group_order': FieldValue.delete(),
              'group_range': FieldValue.delete(),
              'passage': null,
              'updated_at': FieldValue.serverTimestamp(),
            });
            ops++;
            await flush(false);
          }
        }
        await flush(true);
      }

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Saved shared exhibit and linked ${assignedList.length} question(s).'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error saving exhibit: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 820, maxHeight: 820),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.docId == null ? 'Add Shared Chain Exhibit' : 'Edit Shared Chain Exhibit',
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            const Text(
              'Link a shared Comprehension Passage, Cloze Register, Diagram, or Data Table across a chain of questions so both students and the AI Examiner see the full preceding context.',
              style: TextStyle(fontSize: 12, color: Colors.grey),
            ),
            const SizedBox(height: 14),
            if (_isSaving) const LinearProgressIndicator(),
            const SizedBox(height: 12),
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _yearController,
                            decoration: const InputDecoration(
                              labelText: 'Year (e.g. 2024)',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _stimulusType,
                            decoration: const InputDecoration(
                              labelText: 'Exhibit Type',
                              border: OutlineInputBorder(),
                            ),
                            items: const [
                              DropdownMenuItem(value: 'passage', child: Text('Comprehension / Literary Passage')),
                              DropdownMenuItem(value: 'cloze', child: Text('Cloze / Register Numbered Gaps')),
                              DropdownMenuItem(value: 'diagram', child: Text('Shared Diagram / Graph / Circuit')),
                              DropdownMenuItem(value: 'table', child: Text('Shared Data Table / Equation Setup')),
                            ],
                            onChanged: (v) => setState(() => _stimulusType = v ?? 'passage'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _titleController,
                            decoration: const InputDecoration(
                              labelText: 'Exhibit Title (Optional)',
                              hintText: 'e.g., Passage I or Mammalian Ear Diagram',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextField(
                            controller: _questionsController,
                            decoration: const InputDecoration(
                              labelText: 'Assign to Question Numbers',
                              hintText: 'e.g., 1-5 or 11, 12, 13',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _instructionController,
                      maxLines: 4,
                      decoration: const InputDecoration(
                        labelText: 'Instruction / Markdown Data Table / Chemical Equation (Optional)',
                        hintText: 'e.g., Use the diagram/table below to answer questions 11 to 14...',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _mediaUrlController,
                            onChanged: (_) => setState(() {}),
                            decoration: const InputDecoration(
                              labelText: 'Shared Diagram URL (Optional)',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        OutlinedButton.icon(
                          onPressed: _pickDiagram,
                          icon: const Icon(Icons.upload_file),
                          label: Text(_pickedImageBytes != null ? 'Image Selected' : 'Upload Diagram'),
                        ),
                      ],
                    ),
                    if (_pickedImageBytes != null) ...[
                      const SizedBox(height: 8),
                      SizedBox(
                        height: 120,
                        child: Image.memory(_pickedImageBytes!, fit: BoxFit.contain),
                      ),
                    ] else if (_mediaUrlController.text.trim().isNotEmpty) ...[
                      const SizedBox(height: 8),
                      SizedBox(
                        height: 120,
                        child: Image.network(
                          _mediaUrlController.text.trim(),
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) => const Text(
                            'Unable to preview image URL',
                            style: TextStyle(fontSize: 12, color: Colors.orange),
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 14),
                    TextField(
                      controller: _textController,
                      maxLines: 8,
                      decoration: const InputDecoration(
                        labelText: 'Passage / Cloze / Case Study Text (Optional if Diagram/Table provided)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Cancel'),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _isSaving ? null : _save,
                  child: Text(_isSaving ? 'Saving & Linking...' : 'Save & Link Questions'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
