import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import 'dart:typed_data';
import 'dart:convert';
import '../../services/exam_prep_service.dart';
import 'manage_passages_view.dart';

class ManageQuestionsView extends StatefulWidget {
  const ManageQuestionsView({super.key});

  @override
  State<ManageQuestionsView> createState() => _ManageQuestionsViewState();
}

class _ManageQuestionsViewState extends State<ManageQuestionsView> {
  String? _selectedExamType;
  String? _selectedSubject;
  String? _selectedYear;
  String? _selectedQuestionType;

  List<String> _examTypes = [];
  List<String> _subjects = [];
  List<String> _years = [];
  bool _loadingExams = true;
  bool _loadingSubjects = false;
  bool _loadingYears = false;

  final List<String> _questionTypes = ['MCQ', 'Theory'];
  final _service = ExamPrepService();

  // Added: Tab index for managing Questions vs Passages
  int _currentTabIndex = 0; // 0: Questions, 1: Passages

  @override
  void initState() {
    super.initState();
    _fetchExamTypes();
  }

  Future<void> _fetchExamTypes() async {
    try {
      // Use the same service method as Manage Subjects tab for consistency
      final types = await _service.getExamTypes();

      if (mounted) {
        setState(() {
          _examTypes = types;
          _loadingExams = false;
        });
      }
    } catch (e) {
      debugPrint('[ManageQuestions] Error fetching exam types: $e');
      if (mounted) setState(() => _loadingExams = false);
    }
  }

  Future<void> _fetchSubjects(String examType) async {
    setState(() {
      _loadingSubjects = true;
      _subjects = [];
      _selectedSubject = null;
      _years = [];
      _selectedYear = null;
    });

    try {
      // Use the same service method as Manage Subjects tab
      final subjects = await _service.getSubjectsForExam(examType);

      if (mounted) {
        setState(() {
          _subjects = subjects;
          _loadingSubjects = false;
        });
      }
    } catch (e) {
      debugPrint('[ManageQuestions] Error fetching subjects: $e');
      if (mounted) setState(() => _loadingSubjects = false);
    }
  }

  Future<void> _fetchYears(String examType, String subject) async {
    setState(() {
      _loadingYears = true;
      _years = [];
      _selectedYear = null;
    });

    try {
      final snapshot = await FirebaseFirestore.instance
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .get();

      final yearsSet = <String>{};
      for (final doc in snapshot.docs) {
        final year = doc.data()['year'];
        if (year != null) {
          yearsSet.add(year.toString());
        }
      }

      final yearsList = yearsSet.toList()
        ..sort((a, b) => b.compareTo(a)); // Descending

      if (mounted) {
        setState(() {
          _years = yearsList;
          _loadingYears = false;
        });
      }
    } catch (e) {
      debugPrint('[ManageQuestions] Error fetching years: $e');
      if (mounted) setState(() => _loadingYears = false);
    }
  }

  void _showEditDialog(BuildContext context) {
    if (_selectedExamType == null || _selectedSubject == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select an Exam Type and Subject first.'),
        ),
      );
      return;
    }
    showDialog(
      context: context,
      builder: (ctx) => _EditQuestionDialog(
        examType: _selectedExamType!,
        subject: _selectedSubject!,
        data: const {},
        defaultYear: _selectedYear,
        defaultType: _selectedQuestionType,
      ),
    );
  }

  void _showBulkUploadDialog(BuildContext context) {
    if (_selectedExamType == null || _selectedSubject == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select an Exam Type and Subject first.'),
        ),
      );
      return;
    }

    final controller = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Bulk Upload JSON'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Paste JSON array of questions here.'),
            const SizedBox(height: 8),
            TextField(
              controller: controller,
              maxLines: 10,
              decoration: const InputDecoration(border: OutlineInputBorder()),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              try {
                final List<dynamic> jsonList = jsonDecode(controller.text);
                int count = 0;
                final batch = FirebaseFirestore.instance.batch();

                for (var item in jsonList) {
                  final docRef = FirebaseFirestore.instance
                      .collection('past_questions')
                      .doc(_selectedExamType)
                      .collection(_selectedSubject!)
                      .doc();

                  // Ensure basic fields
                  final data = Map<String, dynamic>.from(item);
                  data['created_at'] = FieldValue.serverTimestamp();
                  data['year'] = data['year'] ?? _selectedYear ?? 'Unknown';
                  data['type'] = data['type'] ?? _selectedQuestionType ?? 'MCQ';

                  batch.set(docRef, data);
                  count++;
                  if (count % 400 == 0) {
                    await batch.commit();
                  }
                }
                if (count > 0) await batch.commit();

                if (mounted) {
                  Navigator.pop(ctx);
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text('Uploaded $count questions successfully'),
                    ),
                  );
                }
              } catch (e) {
                ScaffoldMessenger.of(
                  context,
                ).showSnackBar(SnackBar(content: Text('Error: $e')));
              }
            },
            child: const Text('Upload'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(32.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Manage Questions',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
              ),
              Row(
                children: [
                  OutlinedButton.icon(
                    onPressed: () => _showBulkUploadDialog(context),
                    icon: const Icon(Icons.upload_file),
                    label: const Text('Bulk Upload JSON'),
                  ),
                  const SizedBox(width: 12),
                  FilledButton.icon(
                    onPressed: () => _showEditDialog(context), // Add New
                    icon: const Icon(Icons.add),
                    label: const Text('Add Question'),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 24),

          // Filters Row 1: Exam Type & Subject
          Row(
            children: [
              Expanded(
                child: _loadingExams
                    ? const LinearProgressIndicator()
                    : DropdownButtonFormField<String>(
                        decoration: const InputDecoration(
                          labelText: 'Exam Type',
                          border: OutlineInputBorder(),
                        ),
                        value: _selectedExamType,
                        hint: Text(
                          _examTypes.isEmpty
                              ? 'No exam types found'
                              : 'Select Exam Type',
                        ),
                        items: _examTypes
                            .map(
                              (e) => DropdownMenuItem(value: e, child: Text(e)),
                            )
                            .toList(),
                        onChanged: (v) {
                          setState(() {
                            _selectedExamType = v;
                            _selectedSubject = null;
                            _selectedYear = null;
                          });
                          if (v != null) _fetchSubjects(v);
                        },
                      ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _loadingSubjects
                    ? const LinearProgressIndicator()
                    : DropdownButtonFormField<String>(
                        decoration: const InputDecoration(
                          labelText: 'Subject',
                          border: OutlineInputBorder(),
                        ),
                        value: _selectedSubject,
                        hint: Text(
                          _selectedExamType == null
                              ? 'Select Exam Type first'
                              : (_subjects.isEmpty
                                    ? 'No subjects found'
                                    : 'Select Subject'),
                        ),
                        items: _subjects
                            .map(
                              (e) => DropdownMenuItem(value: e, child: Text(e)),
                            )
                            .toList(),
                        onChanged: _selectedExamType == null
                            ? null
                            : (v) {
                                setState(() {
                                  _selectedSubject = v;
                                  _selectedYear = null;
                                });
                                if (v != null && _selectedExamType != null) {
                                  _fetchYears(_selectedExamType!, v);
                                }
                              },
                      ),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Filters Row 2: Year & Question Type
          Row(
            children: [
              Expanded(
                child: _loadingYears
                    ? const LinearProgressIndicator()
                    : DropdownButtonFormField<String>(
                        decoration: const InputDecoration(
                          labelText: 'Year',
                          border: OutlineInputBorder(),
                        ),
                        value: _selectedYear,
                        hint: Text(
                          _selectedSubject == null
                              ? 'Select Subject first'
                              : (_years.isEmpty
                                    ? 'No years found'
                                    : 'All Years'),
                        ),
                        items: [
                          const DropdownMenuItem(
                            value: null,
                            child: Text('All Years'),
                          ),
                          ..._years.map(
                            (e) => DropdownMenuItem(value: e, child: Text(e)),
                          ),
                        ],
                        onChanged: _selectedSubject == null
                            ? null
                            : (v) {
                                setState(() => _selectedYear = v);
                              },
                      ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Question Type',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedQuestionType,
                  items: [
                    const DropdownMenuItem(
                      value: null,
                      child: Text('All Types'),
                    ),
                    ..._questionTypes.map(
                      (e) => DropdownMenuItem(value: e, child: Text(e)),
                    ),
                  ],
                  onChanged: (v) => setState(() => _selectedQuestionType = v),
                ),
              ),
            ],
          ),

          const SizedBox(height: 24),

          // Custom Tabs: Questions vs Passages
          if (_selectedExamType != null && _selectedSubject != null) ...[
            Row(
              children: [
                Expanded(
                  child: SegmentedButton<int>(
                    segments: const [
                      ButtonSegment<int>(
                        value: 0,
                        icon: Icon(Icons.quiz),
                        label: Text('Manage Questions'),
                      ),
                      ButtonSegment<int>(
                        value: 1,
                        icon: Icon(Icons.menu_book),
                        label: Text('Manage Passages'),
                      ),
                    ],
                    selected: {_currentTabIndex},
                    onSelectionChanged: (Set<int> newSelection) {
                      setState(() {
                        _currentTabIndex = newSelection.first;
                      });
                    },
                  ),
                ),
              ],
            ),
            const SizedBox(height: 24),
          ],

          const Divider(),
          const SizedBox(height: 16),

          // Content List
          Expanded(
            child: _selectedExamType != null && _selectedSubject != null
                ? (_currentTabIndex == 0
                      ? _QuestionsList(
                          examType: _selectedExamType!,
                          subject: _selectedSubject!,
                          year: _selectedYear,
                          questionType: _selectedQuestionType,
                        )
                      : PassagesList(
                          examType: _selectedExamType!,
                          subject: _selectedSubject!,
                          year: _selectedYear,
                        ))
                : const Center(
                    child: Text('Select Exam Type and Subject to view Content'),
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
  final String? questionType;

  const _QuestionsList({
    required this.examType,
    required this.subject,
    this.year,
    this.questionType,
  });

  @override
  Widget build(BuildContext context) {
    Query query = FirebaseFirestore.instance
        .collection('past_questions')
        .doc(examType)
        .collection(subject)
        .limit(100); // Increased limit for admin view

    // Apply filters
    if (year != null && year!.isNotEmpty) {
      query = query.where('year', isEqualTo: year);
    }

    if (questionType != null && questionType!.isNotEmpty) {
      query = query.where('type', isEqualTo: questionType);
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
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Question deleted')));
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
    final type = data['type'] ?? 'MCQ';
    final mediaUrl = data['media_url'] as String?;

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
                const SizedBox(width: 8),
                Chip(label: Text(type)),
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
            if (mediaUrl != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: SizedBox(
                  height: 150,
                  child: Image.network(mediaUrl, fit: BoxFit.contain),
                ),
              ),
            Text(
              questionText,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500),
            ),
            const SizedBox(height: 12),
            if (type == 'MCQ')
              ...options.asMap().entries.map((entry) {
                final isCorrect = entry.value.startsWith(correctAnswer);
                return Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Text(
                    entry.value,
                    style: TextStyle(
                      color: isCorrect ? Colors.green : Colors.black87,
                      fontWeight: isCorrect
                          ? FontWeight.bold
                          : FontWeight.normal,
                    ),
                  ),
                );
              })
            else
              Text(
                "Theory/Open Answer (Correct: $correctAnswer)",
                style: const TextStyle(
                  fontStyle: FontStyle.italic,
                  color: Colors.grey,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _EditQuestionDialog extends StatefulWidget {
  final String? docId;
  final String examType;
  final String subject;
  final Map<String, dynamic> data;
  final String? defaultYear;
  final String? defaultType;

  const _EditQuestionDialog({
    this.docId,
    required this.examType,
    required this.subject,
    required this.data,
    this.defaultYear,
    this.defaultType,
  });

  @override
  State<_EditQuestionDialog> createState() => _EditQuestionDialogState();
}

class _EditQuestionDialogState extends State<_EditQuestionDialog> {
  late TextEditingController _questionController;
  late TextEditingController _sectionTextController; // New
  late TextEditingController _optionAController;
  late TextEditingController _optionBController;
  late TextEditingController _optionCController;
  late TextEditingController _optionDController;
  late TextEditingController _explanationController;
  late TextEditingController _yearController;
  late TextEditingController _questionNumberController;
  late TextEditingController _imageUrlController;

  List<Map<String, dynamic>> _subQuestions = []; // New

  String _correctAnswer = 'A';
  String _questionType = 'MCQ';
  String? _mediaUrl;
  Uint8List? _newImageBytes;
  bool _isUploading = false;
  bool _useUrlInput = false; // New
  bool _hasPassage = false; // New: Toggle for individual passage

  @override
  void initState() {
    super.initState();
    _questionController = TextEditingController(
      text: widget.data['question_text'],
    );
    final passageText = widget.data['section_text'] ?? widget.data['passage'];
    _sectionTextController = TextEditingController(text: passageText);
    _hasPassage =
        passageText != null && passageText.toString().trim().isNotEmpty;

    if (widget.data['sub_questions'] != null) {
      _subQuestions = List<Map<String, dynamic>>.from(
        widget.data['sub_questions'],
      );
    }

    final options =
        (widget.data['options'] as List<dynamic>?)?.cast<String>() ?? [];
    _optionAController = TextEditingController(
      text: options.isNotEmpty ? options[0] : '',
    );
    _optionBController = TextEditingController(
      text: options.length > 1 ? options[1] : '',
    );
    _optionCController = TextEditingController(
      text: options.length > 2 ? options[2] : '',
    );
    _optionDController = TextEditingController(
      text: options.length > 3 ? options[3] : '',
    );

    _explanationController = TextEditingController(
      text: widget.data['explanation'],
    );
    _yearController = TextEditingController(
      text: widget.data['year']?.toString() ?? widget.defaultYear ?? '',
    );
    _correctAnswer = widget.data['correct_answer'] ?? 'A';
    _questionType = widget.data['type'] ?? widget.defaultType ?? 'MCQ';
    _mediaUrl = widget.data['media_url'];
    // Initialize controller if URL exists
    _imageUrlController = TextEditingController(text: _mediaUrl ?? '');
    _questionNumberController = TextEditingController(
      text: (widget.data['question_number'] ?? 0).toString(),
    );
  }

  @override
  void dispose() {
    _questionController.dispose();
    _sectionTextController.dispose();
    _optionAController.dispose();
    _optionBController.dispose();
    _optionCController.dispose();
    _optionDController.dispose();
    _explanationController.dispose();
    _yearController.dispose();
    _questionNumberController.dispose();
    _imageUrlController.dispose();
    super.dispose();
  }

  void _addSubQuestion() {
    final qNum = _questionNumberController.text.trim();
    final prefix = qNum.isNotEmpty
        ? qNum
        : (widget.data['question_number']?.toString() ?? '1');

    // Determine next char (a, b, c...)
    String nextLabelChar = 'a';
    if (_subQuestions.isNotEmpty) {
      final lastLabel = _subQuestions.last['label'] as String?;
      if (lastLabel != null && lastLabel.length > prefix.length) {
        // e.g. "1a" -> take 'a', find next
        final charCode = lastLabel.codeUnitAt(lastLabel.length - 1);
        nextLabelChar = String.fromCharCode(charCode + 1);
      }
    }

    setState(() {
      _subQuestions.add({
        'id': DateTime.now().millisecondsSinceEpoch.toString(),
        'label': '$prefix$nextLabelChar',
        'text': '',
        // 'answer': '', // Removed Model Answer field
        'image_url': '',
      });
    });
  }

  void _removeSubQuestion(int index) {
    setState(() {
      _subQuestions.removeAt(index);
    });
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(source: ImageSource.gallery);
    if (picked != null) {
      final bytes = await picked.readAsBytes(); // Web compatible
      setState(() {
        _newImageBytes = bytes;
        _useUrlInput = false;
      });
    }
  }

  Future<void> _save() async {
    if (_isUploading) return;
    setState(() => _isUploading = true);

    try {
      String? finalMediaUrl = _mediaUrl;

      // Upload image if new one selected
      if (_newImageBytes != null) {
        final ref = FirebaseStorage.instance
            .ref()
            .child('past_questions_media')
            .child(
              '${widget.docId}_${DateTime.now().millisecondsSinceEpoch}.png',
            );

        await ref.putData(
          _newImageBytes!,
          SettableMetadata(contentType: 'image/png'),
        );
        finalMediaUrl = await ref.getDownloadURL();
      } else if (_useUrlInput && _imageUrlController.text.isNotEmpty) {
        finalMediaUrl = _imageUrlController.text.trim();
      } else if (_mediaUrl == null) {
        // If user cleared the image (reset logic)
        // If _mediaUrl was null initially, it stays null.
        // If it was not null, and they clicked Remove, _mediaUrl became null in setState.
        // So finalMediaUrl should be null.
        // But wait, my logic above: String? finalMediaUrl = _mediaUrl;
        // _mediaUrl IS THE STATE VARIABLE.
        // So if they clicked Remove, _mediaUrl is null. finalMediaUrl is null. Correct.
      }

      final docRef = widget.docId != null
          ? FirebaseFirestore.instance
                .collection('past_questions')
                .doc(widget.examType)
                .collection(widget.subject)
                .doc(widget.docId)
          : FirebaseFirestore.instance
                .collection('past_questions')
                .doc(widget.examType)
                .collection(widget.subject)
                .doc(); // Generate new

      final finalPassageText =
          _hasPassage && _sectionTextController.text.trim().isNotEmpty
          ? _sectionTextController.text.trim()
          : null;

      await docRef.set({
        // Use set with merge true to handle both create/update essentially
        'question_text': _questionController.text,
        'section_text': finalPassageText,
        'passage': finalPassageText,
        'sub_questions': _subQuestions,
        'options': _questionType == 'MCQ'
            ? [
                _optionAController.text,
                _optionBController.text,
                _optionCController.text,
                _optionDController.text,
              ]
            : [], // Empty options for Theory
        'correct_answer': _correctAnswer,
        'explanation': _explanationController.text,
        'year': _yearController.text.trim().isNotEmpty
            ? _yearController.text.trim()
            : "Unknown",
        'question_number':
            int.tryParse(_questionNumberController.text.trim()) ?? 0,
        'type': _questionType,
        'media_url': finalMediaUrl,
        'updated_at': FieldValue.serverTimestamp(),
        if (widget.docId == null) 'created_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Question updated successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error updating: $e')));
      }
    } finally {
      if (mounted) setState(() => _isUploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 800, maxHeight: 900),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Edit Question',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            if (_isUploading) const LinearProgressIndicator(),
            const SizedBox(height: 16),
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Metadata Row
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _yearController,
                            decoration: const InputDecoration(
                              labelText: 'Year',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            decoration: const InputDecoration(
                              labelText: 'Type',
                              border: OutlineInputBorder(),
                            ),
                            value: _questionType,
                            items: ['MCQ', 'Theory']
                                .map(
                                  (e) => DropdownMenuItem(
                                    value: e,
                                    child: Text(e),
                                  ),
                                )
                                .toList(),
                            onChanged: (v) =>
                                setState(() => _questionType = v!),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    // Image Section
                    const Text(
                      'Diagram / Image (Optional)',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 150,
                          height: 150,
                          decoration: BoxDecoration(
                            border: Border.all(color: Colors.grey),
                            borderRadius: BorderRadius.circular(8),
                            color: Colors.grey[100],
                          ),
                          child: _newImageBytes != null
                              ? Image.memory(
                                  _newImageBytes!,
                                  fit: BoxFit.contain,
                                )
                              : (_useUrlInput &&
                                    _imageUrlController.text.isNotEmpty)
                              ? Image.network(
                                  _imageUrlController.text,
                                  fit: BoxFit.contain,
                                  errorBuilder: (_, __, ___) => const Icon(
                                    Icons.broken_image,
                                    color: Colors.grey,
                                  ),
                                )
                              : (_mediaUrl != null
                                    ? Image.network(
                                        _mediaUrl!,
                                        fit: BoxFit.contain,
                                      )
                                    : const Center(
                                        child: Icon(
                                          Icons.image_not_supported,
                                          color: Colors.grey,
                                        ),
                                      )),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  ChoiceChip(
                                    label: const Text('Upload'),
                                    selected: !_useUrlInput,
                                    onSelected: (s) =>
                                        setState(() => _useUrlInput = false),
                                  ),
                                  const SizedBox(width: 8),
                                  ChoiceChip(
                                    label: const Text('URL'),
                                    selected: _useUrlInput,
                                    onSelected: (s) =>
                                        setState(() => _useUrlInput = true),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 12),
                              if (_useUrlInput)
                                TextField(
                                  controller: _imageUrlController,
                                  decoration: const InputDecoration(
                                    labelText: 'Image URL',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                  onChanged: (v) => setState(() {}),
                                )
                              else
                                FilledButton.icon(
                                  onPressed: _pickImage,
                                  icon: const Icon(Icons.upload),
                                  label: const Text('Upload File'),
                                ),
                              const SizedBox(height: 8),
                              if (_mediaUrl != null ||
                                  _newImageBytes != null ||
                                  (_useUrlInput &&
                                      _imageUrlController.text.isNotEmpty))
                                TextButton(
                                  onPressed: () => setState(() {
                                    _mediaUrl = null;
                                    _newImageBytes = null;
                                    _imageUrlController.clear();
                                  }),
                                  child: const Text(
                                    'Remove/Reset Image',
                                    style: TextStyle(color: Colors.red),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    TextField(
                      controller: _questionController,
                      decoration: const InputDecoration(
                        labelText: 'Question Text',
                        border: OutlineInputBorder(),
                      ),
                      maxLines: 3,
                    ),
                    const SizedBox(height: 16),

                    // Passage / Section Text (Theory & MCQ)
                    Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'Include Passage / Context?',
                            style: TextStyle(fontWeight: FontWeight.bold),
                          ),
                        ),
                        Switch(
                          value: _hasPassage,
                          onChanged: (v) => setState(() => _hasPassage = v),
                        ),
                      ],
                    ),
                    if (_hasPassage) ...[
                      const SizedBox(height: 8),
                      TextField(
                        controller: _sectionTextController,
                        decoration: const InputDecoration(
                          hintText:
                              'Enter comprehension passage or scenario description...',
                          border: OutlineInputBorder(),
                        ),
                        maxLines: 5,
                      ),
                    ],
                    const SizedBox(height: 16),

                    if (_questionType == 'MCQ') ...[
                      const Text(
                        'Options',
                        style: TextStyle(fontWeight: FontWeight.bold),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: _optionAController,
                        decoration: const InputDecoration(
                          labelText: 'Option A',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _optionBController,
                        decoration: const InputDecoration(
                          labelText: 'Option B',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _optionCController,
                        decoration: const InputDecoration(
                          labelText: 'Option C',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _optionDController,
                        decoration: const InputDecoration(
                          labelText: 'Option D',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 16),
                      DropdownButtonFormField<String>(
                        decoration: const InputDecoration(
                          labelText: 'Correct Answer (MCQ)',
                          border: OutlineInputBorder(),
                        ),
                        value: _correctAnswer,
                        items: ['A', 'B', 'C', 'D']
                            .map(
                              (e) => DropdownMenuItem(value: e, child: Text(e)),
                            )
                            .toList(),
                        onChanged: (v) => setState(() => _correctAnswer = v!),
                      ),
                    ] else ...[
                      // THEORY SUB-QUESTIONS
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Text(
                            'Sub-Questions (e.g. 1a, 1b)',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 16,
                            ),
                          ),
                          OutlinedButton.icon(
                            onPressed: _addSubQuestion,
                            icon: const Icon(Icons.add),
                            label: const Text('Add Sub-Question'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      if (_subQuestions.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(16.0),
                          child: Text(
                            'No sub-questions added. Use the button above.',
                            style: TextStyle(color: Colors.grey),
                          ),
                        ),
                      ..._subQuestions.asMap().entries.map((entry) {
                        final index = entry.key;
                        final item = entry.value;
                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          color: Colors.grey[50],
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    SizedBox(
                                      width: 80,
                                      child: TextFormField(
                                        initialValue: item['label'],
                                        decoration: const InputDecoration(
                                          labelText: 'Label',
                                          isDense: true,
                                          border: OutlineInputBorder(),
                                        ),
                                        onChanged: (v) => item['label'] = v,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: TextFormField(
                                        initialValue: item['text'],
                                        decoration: const InputDecoration(
                                          labelText: 'Question Text',
                                          isDense: true,
                                          border: OutlineInputBorder(),
                                        ),
                                        maxLines: 2,
                                        onChanged: (v) => item['text'] = v,
                                      ),
                                    ),
                                    IconButton(
                                      icon: const Icon(
                                        Icons.delete,
                                        color: Colors.red,
                                      ),
                                      onPressed: () =>
                                          _removeSubQuestion(index),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                // Model Answer Removed as requested
                                TextFormField(
                                  initialValue: item['image_url'],
                                  decoration: const InputDecoration(
                                    labelText: 'Image URL (Optional)',
                                    isDense: true,
                                    border: OutlineInputBorder(),
                                  ),
                                  onChanged: (v) => item['image_url'] = v,
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ],

                    const SizedBox(height: 16),
                    TextField(
                      controller: _explanationController,
                      decoration: const InputDecoration(
                        labelText: 'Explanation / Model Answer',
                        border: OutlineInputBorder(),
                      ),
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
                  onPressed: _isUploading ? null : _save,
                  child: Text(_isUploading ? 'Saving...' : 'Save'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
