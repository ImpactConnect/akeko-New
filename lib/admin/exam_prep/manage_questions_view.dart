import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class ManageQuestionsView extends StatefulWidget {
  const ManageQuestionsView({super.key});

  @override
  State<ManageQuestionsView> createState() => _ManageQuestionsViewState();
}

class _ManageQuestionsViewState extends State<ManageQuestionsView> {
  String? _selectedExamType;
  String? _selectedSubject;
  String? _selectedYear;

  final List<String> _examTypes = ['JAMB', 'WAEC', 'NECO', 'POST-UTME'];
  final List<String> _subjects = [
    'Mathematics', 'English', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Government'
  ];

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(32.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Manage Questions',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 24),
          
          // Filters
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Exam Type',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedExamType,
                  items: _examTypes.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                  onChanged: (v) => setState(() {
                    _selectedExamType = v;
                    _selectedSubject = null;
                  }),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Subject',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedSubject,
                  items: _subjects.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                  onChanged: (v) => setState(() => _selectedSubject = v),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: TextField(
                  decoration: const InputDecoration(
                    labelText: 'Year (optional)',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (v) => setState(() => _selectedYear = v.isEmpty ? null : v),
                ),
              ),
            ],
          ),
          
          const SizedBox(height: 24),
          const Divider(),
          const SizedBox(height: 16),
          
          // Questions List
          Expanded(
            child: _selectedExamType != null && _selectedSubject != null
                ? _QuestionsList(
                    examType: _selectedExamType!,
                    subject: _selectedSubject!,
                    year: _selectedYear,
                  )
                : const Center(
                    child: Text('Select Exam Type and Subject to view questions'),
                  ),
          ),
        ],
      ),
    );
  }
}

class _QuestionsList extends StatelessWidget {
  final String examType;
  final String subject;
  final String? year;

  const _QuestionsList({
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
        .orderBy('year', descending: true)
        .limit(50);

    if (year != null && year!.isNotEmpty) {
      query = query.where('year', isEqualTo: int.tryParse(year!) ?? year);
    }

    return StreamBuilder<QuerySnapshot>(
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
          return const Center(child: Text('No questions found'));
        }

        return ListView.builder(
          itemCount: docs.length,
          itemBuilder: (context, index) {
            final doc = docs[index];
            final data = doc.data() as Map<String, dynamic>;

            return _QuestionCard(
              docId: doc.id,
              examType: examType,
              subject: subject,
              data: data,
            );
          },
        );
      },
    );
  }
}

class _QuestionCard extends StatelessWidget {
  final String docId;
  final String examType;
  final String subject;
  final Map<String, dynamic> data;

  const _QuestionCard({
    required this.docId,
    required this.examType,
    required this.subject,
    required this.data,
  });

  Future<void> _deleteQuestion(BuildContext context) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Question'),
        content: const Text('Are you sure you want to delete this question?'),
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
          .doc(docId)
          .delete();

      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Question deleted')),
        );
      }
    }
  }

  void _editQuestion(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => _EditQuestionDialog(
        docId: docId,
        examType: examType,
        subject: subject,
        data: data,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final questionText = data['question_text'] ?? 'No question text';
    final options = (data['options'] as List<dynamic>?)?.cast<String>() ?? [];
    final correctAnswer = data['correct_answer'] ?? '';
    final year = data['year']?.toString() ?? 'Unknown';
    final topic = data['topic'] ?? '';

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
                if (topic.isNotEmpty) ...[
                  const SizedBox(width: 8),
                  Chip(label: Text(topic)),
                ],
                const Spacer(),
                IconButton(
                  icon: const Icon(Icons.edit),
                  onPressed: () => _editQuestion(context),
                ),
                IconButton(
                  icon: const Icon(Icons.delete, color: Colors.red),
                  onPressed: () => _deleteQuestion(context),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              questionText,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500),
            ),
            const SizedBox(height: 12),
            ...options.asMap().entries.map((entry) {
              final isCorrect = entry.value.startsWith(correctAnswer);
              return Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  entry.value,
                  style: TextStyle(
                    color: isCorrect ? Colors.green : Colors.black87,
                    fontWeight: isCorrect ? FontWeight.bold : FontWeight.normal,
                  ),
                ),
              );
            }),
          ],
        ),
      ),
    );
  }
}

class _EditQuestionDialog extends StatefulWidget {
  final String docId;
  final String examType;
  final String subject;
  final Map<String, dynamic> data;

  const _EditQuestionDialog({
    required this.docId,
    required this.examType,
    required this.subject,
    required this.data,
  });

  @override
  State<_EditQuestionDialog> createState() => _EditQuestionDialogState();
}

class _EditQuestionDialogState extends State<_EditQuestionDialog> {
  late TextEditingController _questionController;
  late TextEditingController _optionAController;
  late TextEditingController _optionBController;
  late TextEditingController _optionCController;
  late TextEditingController _optionDController;
  late TextEditingController _explanationController;
  String _correctAnswer = 'A';

  @override
  void initState() {
    super.initState();
    _questionController = TextEditingController(text: widget.data['question_text']);
    
    final options = (widget.data['options'] as List<dynamic>?)?.cast<String>() ?? [];
    _optionAController = TextEditingController(text: options.isNotEmpty ? options[0] : '');
    _optionBController = TextEditingController(text: options.length > 1 ? options[1] : '');
    _optionCController = TextEditingController(text: options.length > 2 ? options[2] : '');
    _optionDController = TextEditingController(text: options.length > 3 ? options[3] : '');
    
    _explanationController = TextEditingController(text: widget.data['explanation']);
    _correctAnswer = widget.data['correct_answer'] ?? 'A';
  }

  @override
  void dispose() {
    _questionController.dispose();
    _optionAController.dispose();
    _optionBController.dispose();
    _optionCController.dispose();
    _optionDController.dispose();
    _explanationController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    await FirebaseFirestore.instance
        .collection('past_questions')
        .doc(widget.examType)
        .collection(widget.subject)
        .doc(widget.docId)
        .update({
      'question_text': _questionController.text,
      'options': [
        _optionAController.text,
        _optionBController.text,
        _optionCController.text,
        _optionDController.text,
      ],
      'correct_answer': _correctAnswer,
      'explanation': _explanationController.text,
    });

    if (mounted) {
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Question updated')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 600, maxHeight: 700),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Edit Question', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            const SizedBox(height: 16),
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  children: [
                    TextField(
                      controller: _questionController,
                      decoration: const InputDecoration(labelText: 'Question Text', border: OutlineInputBorder()),
                      maxLines: 3,
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _optionAController,
                      decoration: const InputDecoration(labelText: 'Option A', border: OutlineInputBorder()),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _optionBController,
                      decoration: const InputDecoration(labelText: 'Option B', border: OutlineInputBorder()),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _optionCController,
                      decoration: const InputDecoration(labelText: 'Option C', border: OutlineInputBorder()),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _optionDController,
                      decoration: const InputDecoration(labelText: 'Option D', border: OutlineInputBorder()),
                    ),
                    const SizedBox(height: 16),
                    DropdownButtonFormField<String>(
                      decoration: const InputDecoration(labelText: 'Correct Answer', border: OutlineInputBorder()),
                      value: _correctAnswer,
                      items: ['A', 'B', 'C', 'D'].map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                      onChanged: (v) => setState(() => _correctAnswer = v!),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _explanationController,
                      decoration: const InputDecoration(labelText: 'Explanation', border: OutlineInputBorder()),
                      maxLines: 3,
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
                  onPressed: _save,
                  child: const Text('Save'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
