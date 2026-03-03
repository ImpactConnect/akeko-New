import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class PassagesList extends StatelessWidget {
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
  Widget build(BuildContext context) {
    Query query = FirebaseFirestore.instance
        .collection('past_questions')
        .doc(examType)
        .collection(subject)
        .doc('passages')
        .collection('all_passages')
        .orderBy('created_at', descending: true);

    if (year != null && year!.isNotEmpty) {
      query = query.where('year', isEqualTo: year);
    }

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 16.0),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              FilledButton.icon(
                onPressed: () => _editPassage(context, null, null),
                icon: const Icon(Icons.add),
                label: const Text('Add Passage'),
              ),
            ],
          ),
        ),
        Expanded(
          child: StreamBuilder<QuerySnapshot>(
            stream: query.snapshots(),
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return Center(child: Text('Error: ${snapshot.error}'));
              }
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }

              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const Center(child: Text('No passages found'));
              }

              return ListView.builder(
                itemCount: docs.length,
                itemBuilder: (context, index) {
                  final doc = docs[index];
                  final data = doc.data() as Map<String, dynamic>;
                  return _PassageCard(
                    docId: doc.id,
                    examType: examType,
                    subject: subject,
                    data: data,
                    onEdit: () => _editPassage(context, doc.id, data),
                    onDelete: () => _deletePassage(context, doc.id),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }

  void _editPassage(
    BuildContext context,
    String? docId,
    Map<String, dynamic>? data,
  ) {
    showDialog(
      context: context,
      builder: (ctx) => _EditPassageDialog(
        docId: docId,
        examType: examType,
        subject: subject,
        data: data,
        defaultYear: year,
      ),
    );
  }

  Future<void> _deletePassage(BuildContext context, String docId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Passage?'),
        content: const Text(
          'Are you sure you want to delete this passage? Note: assigned questions will retain their text until they are manually updated.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      await FirebaseFirestore.instance
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .doc('passages')
          .collection('all_passages')
          .doc(docId)
          .delete();

      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Passage deleted')));
      }
    }
  }
}

class _PassageCard extends StatelessWidget {
  final String docId;
  final String examType;
  final String subject;
  final Map<String, dynamic> data;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  const _PassageCard({
    required this.docId,
    required this.examType,
    required this.subject,
    required this.data,
    required this.onEdit,
    required this.onDelete,
  });

  @override
  Widget build(BuildContext context) {
    final text = data['text'] ?? 'No text';
    final year = data['year']?.toString() ?? 'Unknown';
    final assignedTo =
        (data['assigned_questions'] as List<dynamic>?)?.join(', ') ?? 'None';

    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Chip(label: Text('Year: $year')),
                const Spacer(),
                IconButton(icon: const Icon(Icons.edit), onPressed: onEdit),
                IconButton(
                  icon: const Icon(Icons.delete, color: Colors.red),
                  onPressed: onDelete,
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              text,
              maxLines: 4,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 14),
            ),
            const SizedBox(height: 12),
            Text(
              'Assigned to Questions: $assignedTo',
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                color: Colors.blue,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _EditPassageDialog extends StatefulWidget {
  final String? docId;
  final String examType;
  final String subject;
  final Map<String, dynamic>? data;
  final String? defaultYear;

  const _EditPassageDialog({
    this.docId,
    required this.examType,
    required this.subject,
    this.data,
    this.defaultYear,
  });

  @override
  State<_EditPassageDialog> createState() => _EditPassageDialogState();
}

class _EditPassageDialogState extends State<_EditPassageDialog> {
  late TextEditingController _yearController;
  late TextEditingController _textController;
  late TextEditingController _questionsController;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _yearController = TextEditingController(
      text: widget.data?['year']?.toString() ?? widget.defaultYear ?? '',
    );
    _textController = TextEditingController(text: widget.data?['text'] ?? '');

    final assigned =
        (widget.data?['assigned_questions'] as List<dynamic>?)?.cast<int>() ??
        [];
    _questionsController = TextEditingController(text: assigned.join(', '));
  }

  @override
  void dispose() {
    _yearController.dispose();
    _textController.dispose();
    _questionsController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final year = _yearController.text.trim();
    final text = _textController.text.trim();
    final questionsInput = _questionsController.text.trim();

    if (year.isEmpty || text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Year and Passage Text are required')),
      );
      return;
    }

    setState(() => _isSaving = true);

    try {
      // 1. Parse Question Numbers (e.g. "1, 2, 3" or "1-5")
      Set<int> assignedQuestions = {};
      if (questionsInput.isNotEmpty) {
        final parts = questionsInput.split(',');
        for (var part in parts) {
          part = part.trim();
          if (part.contains('-')) {
            final range = part.split('-');
            if (range.length == 2) {
              final start = int.tryParse(range[0].trim());
              final end = int.tryParse(range[1].trim());
              if (start != null && end != null && start <= end) {
                for (var i = start; i <= end; i++) {
                  assignedQuestions.add(i);
                }
              }
            }
          } else {
            final num = int.tryParse(part);
            if (num != null) assignedQuestions.add(num);
          }
        }
      }

      final assignedList = assignedQuestions.toList()..sort();

      // 2. Save Passage Metadata
      final docRef = widget.docId != null
          ? FirebaseFirestore.instance
                .collection('past_questions')
                .doc(widget.examType)
                .collection(widget.subject)
                .doc('passages')
                .collection('all_passages')
                .doc(widget.docId)
          : FirebaseFirestore.instance
                .collection('past_questions')
                .doc(widget.examType)
                .collection(widget.subject)
                .doc('passages')
                .collection('all_passages')
                .doc();

      await docRef.set({
        'year': year,
        'text': text,
        'assigned_questions': assignedList,
        'updated_at': FieldValue.serverTimestamp(),
        if (widget.docId == null) 'created_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // 3. Bulk Update Assigned Questions
      if (assignedList.isNotEmpty) {
        final collectionRef = FirebaseFirestore.instance
            .collection('past_questions')
            .doc(widget.examType)
            .collection(widget.subject);

        // Fetch questions for this year
        final qsSnapshot = await collectionRef
            .where('year', isEqualTo: year)
            .get();

        final batch = FirebaseFirestore.instance.batch();
        int updateCount = 0;

        for (var doc in qsSnapshot.docs) {
          final data = doc.data();
          final qNum = data['question_number'];

          if (qNum is int && assignedList.contains(qNum)) {
            batch.update(doc.reference, {'passage': text});
            updateCount++;
          } else if (qNum is String) {
            final parsedNum = int.tryParse(qNum);
            if (parsedNum != null && assignedList.contains(parsedNum)) {
              batch.update(doc.reference, {'passage': text});
              updateCount++;
            }
          }
        }

        if (updateCount > 0) {
          await batch.commit();
        }
      }

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Passage saved & assigned questions updated'),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error updating: $e')));
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 800, maxHeight: 700),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Edit Passage',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            if (_isSaving) const LinearProgressIndicator(),
            const SizedBox(height: 16),
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    TextField(
                      controller: _yearController,
                      decoration: const InputDecoration(
                        labelText: 'Year',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _textController,
                      decoration: const InputDecoration(
                        labelText: 'Passage Text',
                        border: OutlineInputBorder(),
                      ),
                      maxLines: 10,
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _questionsController,
                      decoration: const InputDecoration(
                        labelText:
                            'Assign to Questions (e.g. "1, 2, 3" or "1-5")',
                        border: OutlineInputBorder(),
                        helperText:
                            'Numbers only. Make sure questions with these numbers exist in this year.',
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
                  child: Text(
                    _isSaving ? 'Saving & Updating...' : 'Save Passage',
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
