import 'package:flutter/material.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import '../../services/exam_prep_service.dart';
import 'manage_questions_view.dart';
import 'cleanup_orphaned_questions.dart';
import 'subject_years_view.dart';

class ExamPrepDashboard extends StatefulWidget {
  const ExamPrepDashboard({super.key});

  @override
  State<ExamPrepDashboard> createState() => _ExamPrepDashboardState();
}

class _ExamPrepDashboardState extends State<ExamPrepDashboard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Text(
                'Exam Prep Management',
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (context) => const CleanupOrphanedQuestionsView(),
                    ),
                  );
                },
                icon: const Icon(Icons.cleaning_services),
                label: const Text('Cleanup Orphans'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.orange,
                ),
              ),
              const SizedBox(width: 16),
              TabBar(
                controller: _tabController,
                isScrollable: true,
                tabs: const [
                  Tab(text: 'Manage Subjects'),
                  Tab(text: 'Bulk Upload (PDF)'),
                  Tab(text: 'Manage Questions'),
                ],
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: TabBarView(
            controller: _tabController,
            children: const [
              ManageSubjectsView(),
              BulkUploadView(),
              ManageQuestionsView(),
            ],
          ),
        ),
      ],
    );
  }
}

// ============= Manage Subjects View =============

class ManageSubjectsView extends StatefulWidget {
  const ManageSubjectsView({super.key});

  @override
  State<ManageSubjectsView> createState() => _ManageSubjectsViewState();
}

class _ManageSubjectsViewState extends State<ManageSubjectsView> {
  final _service = ExamPrepService();
  List<String> _examTypes = [];
  String? _selectedExamType;
  List<String> _subjects = [];
  bool _loading = true;
  final _subjectController = TextEditingController();
  final _newExamController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  @override
  void dispose() {
    _subjectController.dispose();
    _newExamController.dispose();
    super.dispose();
  }

  Future<void> _loadExamTypes() async {
    setState(() => _loading = true);
    final types = await _service.getExamTypes();
    setState(() {
      _examTypes = types;
      _loading = false;
      if (types.isNotEmpty && _selectedExamType == null) {
        _selectedExamType = types.first;
        _loadSubjects();
      }
    });
  }

  Future<void> _loadSubjects() async {
    if (_selectedExamType == null) return;
    final subs = await _service.getSubjectsForExam(_selectedExamType!);
    setState(() => _subjects = subs);
  }

  Future<void> _addSubject() async {
    final name = _subjectController.text.trim();
    if (name.isEmpty || _selectedExamType == null) return;

    await _service.addSubject(_selectedExamType!, name);
    _subjectController.clear();
    await _loadSubjects();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Added "$name" to $_selectedExamType')),
      );
    }
  }

  Future<void> _deleteSubject(String subject) async {
    if (_selectedExamType == null) return;

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Subject?'),
        content: Text(
          'Are you sure you want to delete "$subject"?\n\n⚠️ WARNING: This will permanently delete ALL questions associated with this subject!',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      await _service.deleteSubject(_selectedExamType!, subject);
      await _loadSubjects();
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Deleted "$subject"')));
      }
    }
  }

  Future<void> _createExamType() async {
    final name = _newExamController.text.trim().toUpperCase();
    if (name.isEmpty) return;

    await _service.createExamType(name);
    _newExamController.clear();
    await _loadExamTypes();
    setState(() => _selectedExamType = name);
    await _loadSubjects();
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Created exam type "$name"')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return Padding(
      padding: const EdgeInsets.all(32.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Left: Exam Types
          SizedBox(
            width: 280,
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Exam Types',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 16),
                    Expanded(
                      child: ListView(
                        children: _examTypes
                            .map(
                              (exam) => ListTile(
                                title: Text(exam),
                                selected: exam == _selectedExamType,
                                selectedTileColor: Colors.blue.shade50,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                onTap: () {
                                  setState(() => _selectedExamType = exam);
                                  _loadSubjects();
                                },
                              ),
                            )
                            .toList(),
                      ),
                    ),
                    const Divider(),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _newExamController,
                      decoration: const InputDecoration(
                        labelText: 'New Exam Type',
                        hintText: 'e.g., GCE',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                      textCapitalization: TextCapitalization.characters,
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: _createExamType,
                        icon: const Icon(Icons.add),
                        label: const Text('Create Exam Type'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),

          const SizedBox(width: 32),

          // Right: Subjects for selected exam
          Expanded(
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          'Subjects for ${_selectedExamType ?? "..."}',
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const Spacer(),
                        Text(
                          '${_subjects.length} subject(s)',
                          style: TextStyle(color: Colors.grey.shade600),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    // Add subject form
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _subjectController,
                            decoration: const InputDecoration(
                              labelText: 'New Subject',
                              hintText: 'e.g., English Language',
                              border: OutlineInputBorder(),
                            ),
                            onSubmitted: (_) => _addSubject(),
                          ),
                        ),
                        const SizedBox(width: 12),
                        FilledButton.icon(
                          onPressed: _addSubject,
                          icon: const Icon(Icons.add),
                          label: const Text('Add Subject'),
                        ),
                      ],
                    ),

                    const SizedBox(height: 24),
                    const Divider(),

                    // Subject list
                    Expanded(
                      child: _subjects.isEmpty
                          ? Center(
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.subject,
                                    size: 64,
                                    color: Colors.grey.shade300,
                                  ),
                                  const SizedBox(height: 16),
                                  Text(
                                    'No subjects configured for $_selectedExamType',
                                    style: TextStyle(
                                      color: Colors.grey.shade600,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  const Text(
                                    'Add subjects above to get started',
                                  ),
                                ],
                              ),
                            )
                          : ListView.builder(
                              itemCount: _subjects.length,
                              itemBuilder: (ctx, i) {
                                final subject = _subjects[i];
                                return ListTile(
                                  leading: const Icon(Icons.menu_book),
                                  title: Text(subject),
                                  onTap: () {
                                    Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (context) => SubjectYearsView(
                                          examType: _selectedExamType!,
                                          subject: subject,
                                        ),
                                      ),
                                    );
                                  },
                                  trailing: IconButton(
                                    icon: const Icon(
                                      Icons.delete_outline,
                                      color: Colors.red,
                                    ),
                                    onPressed: () => _deleteSubject(subject),
                                  ),
                                );
                              },
                            ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ============= Bulk Upload View =============

class BulkUploadView extends StatefulWidget {
  const BulkUploadView({super.key});

  @override
  State<BulkUploadView> createState() => _BulkUploadViewState();
}

class _BulkUploadViewState extends State<BulkUploadView> {
  final _service = ExamPrepService();
  String? _selectedExamType;
  String? _selectedSubject;
  PlatformFile? _selectedFile;
  bool _uploading = false;
  String? _statusMessage;

  final _yearController = TextEditingController();
  String _questionType = 'MCQ';

  List<String> _examTypes = [];
  List<String> _subjects = [];
  bool _loadingConfig = true;

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  @override
  void dispose() {
    _yearController.dispose();
    super.dispose();
  }

  Future<void> _loadExamTypes() async {
    setState(() => _loadingConfig = true);
    final types = await _service.getExamTypes();
    setState(() {
      _examTypes = types;
      _loadingConfig = false;
    });
  }

  Future<void> _loadSubjects() async {
    if (_selectedExamType == null) return;
    final subs = await _service.getSubjectsForExam(_selectedExamType!);
    setState(() {
      _subjects = subs;
      _selectedSubject = null; // Reset selection
    });
  }

  Future<void> _pickFile() async {
    FilePickerResult? result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'json'],
    );

    if (result != null) {
      setState(() {
        _selectedFile = result.files.first;
        _statusMessage = null;
      });
    }
  }

  Future<void> _uploadAndProcess() async {
    if (_selectedFile == null ||
        _selectedExamType == null ||
        _selectedSubject == null)
      return;
    final year = _yearController.text.trim();

    setState(() {
      _uploading = true;
      _statusMessage =
          'Uploading ${_selectedFile!.extension?.toUpperCase() ?? "File"}...';
    });

    debugPrint('[ExamUpload] Starting upload...');
    debugPrint(
      '[ExamUpload] File: ${_selectedFile!.name}, Size: ${_selectedFile!.size} bytes',
    );
    debugPrint(
      '[ExamUpload] Exam Type: $_selectedExamType, Subject: $_selectedSubject, Year: $year, Type: $_questionType',
    );

    try {
      debugPrint('[ExamUpload] Step 1: Uploading to Firebase Storage...');
      final storageRef = FirebaseStorage.instance.ref().child(
        'exam_uploads/${DateTime.now().millisecondsSinceEpoch}_${_selectedFile!.name}',
      );

      if (_selectedFile!.bytes != null) {
        debugPrint(
          '[ExamUpload] Uploading ${_selectedFile!.bytes!.length} bytes...',
        );
        // Correct content type
        final metadata = SettableMetadata(
          contentType: _selectedFile!.extension == 'json'
              ? 'application/json'
              : 'application/pdf',
        );
        await storageRef.putData(_selectedFile!.bytes!, metadata);
        debugPrint('[ExamUpload] Upload to Storage complete');
      } else {
        throw Exception(
          'File bytes not found. Ensure you are picking files correctly on Desktop.',
        );
      }

      final downloadUrl = await storageRef.getDownloadURL();
      debugPrint('[ExamUpload] Download URL: $downloadUrl');

      setState(
        () => _statusMessage =
            'Processing with AI (this may take 2-3 minutes)...',
      );

      debugPrint(
        '[ExamUpload] Step 2: Calling ingestExamPdf Cloud Function...',
      );
      final result = await FirebaseFunctions.instance
          .httpsCallable(
            'ingestExamPdf',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 9)),
          )
          .call({
            'file_url': downloadUrl,
            'exam_type': _selectedExamType,
            'subject': _selectedSubject,
            'year': year.isNotEmpty ? year : null,
            'question_type': _questionType,
          });

      debugPrint('[ExamUpload] Cloud Function returned successfully');
      debugPrint('[ExamUpload] Result data: ${result.data}');

      final data = result.data as Map<String, dynamic>;
      debugPrint('[ExamUpload] SUCCESS! Processed ${data['count']} questions');

      setState(() {
        _statusMessage = 'Success! Processed ${data['count']} questions.';
        _selectedFile = null;
      });
    } on FirebaseFunctionsException catch (e) {
      debugPrint('[ExamUpload] FirebaseFunctionsException!');
      debugPrint('[ExamUpload] Code: ${e.code}');
      debugPrint('[ExamUpload] Message: ${e.message}');
      debugPrint('[ExamUpload] Details: ${e.details}');
      setState(() => _statusMessage = 'Error [${e.code}]: ${e.message}');
    } catch (e, stackTrace) {
      debugPrint('[ExamUpload] ERROR: $e');
      debugPrint('[ExamUpload] Stack trace: $stackTrace');
      setState(() => _statusMessage = 'Error: $e');
    } finally {
      setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loadingConfig) {
      return const Center(child: CircularProgressIndicator());
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(32.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Upload Past Questions',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          const Text(
            'Upload a PDF or JSON file containing past questions.\nPDF: AI will extract questions automatically.\nJSON: Must follow standard format (see docs).',
            style: TextStyle(color: Colors.grey),
          ),
          const SizedBox(height: 32),

          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Exam Type',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedExamType,
                  items: _examTypes
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) {
                    setState(() => _selectedExamType = v);
                    _loadSubjects();
                  },
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: InputDecoration(
                    labelText: 'Subject',
                    border: const OutlineInputBorder(),
                    helperText: _subjects.isEmpty && _selectedExamType != null
                        ? 'No subjects configured. Add in "Manage Subjects" tab.'
                        : null,
                  ),
                  value: _selectedSubject,
                  items: _subjects
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) => setState(() => _selectedSubject = v),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          // New Row for Year and Type
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _yearController,
                  decoration: const InputDecoration(
                    labelText: 'Year (e.g. 2014)',
                    border: OutlineInputBorder(),
                    hintText: 'Leave blank to auto-detect from PDF',
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Question Type',
                    border: OutlineInputBorder(),
                  ),
                  value: _questionType,
                  items: ['MCQ', 'Theory']
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) => setState(() => _questionType = v!),
                ),
              ),
            ],
          ),

          const SizedBox(height: 24),

          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              border: Border.all(color: Colors.grey.shade300),
              borderRadius: BorderRadius.circular(8),
              color: Colors.grey.shade50,
            ),
            child: Column(
              children: [
                if (_selectedFile != null) ...[
                  Icon(
                    _selectedFile!.extension == 'json'
                        ? Icons.data_object
                        : Icons.picture_as_pdf,
                    size: 48,
                    color: Theme.of(context).primaryColor,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _selectedFile!.name,
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  Text('${(_selectedFile!.size / 1024).toStringAsFixed(1)} KB'),
                  const SizedBox(height: 16),
                  TextButton.icon(
                    onPressed: _pickFile,
                    icon: const Icon(Icons.change_circle),
                    label: const Text('Change File'),
                  ),
                ] else ...[
                  const Icon(
                    Icons.cloud_upload_outlined,
                    size: 48,
                    color: Colors.grey,
                  ),
                  const SizedBox(height: 8),
                  const Text('Drag & drop PDF/JSON here or click to browse'),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: _pickFile,
                    child: const Text('Select File'),
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 32),

          if (_statusMessage != null)
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: _statusMessage!.startsWith('Error')
                    ? Colors.red.shade50
                    : Colors.green.shade50,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(
                  color: _statusMessage!.startsWith('Error')
                      ? Colors.red.shade200
                      : Colors.green.shade200,
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    _statusMessage!.startsWith('Error')
                        ? Icons.error_outline
                        : Icons.check_circle_outline,
                    color: _statusMessage!.startsWith('Error')
                        ? Colors.red
                        : Colors.green,
                  ),
                  const SizedBox(width: 12),
                  Expanded(child: Text(_statusMessage!)),
                ],
              ),
            ),

          SizedBox(
            width: double.infinity,
            height: 50,
            child: FilledButton.icon(
              onPressed:
                  (_uploading ||
                      _selectedFile == null ||
                      _selectedExamType == null ||
                      _selectedSubject == null)
                  ? null
                  : _uploadAndProcess,
              icon: _uploading
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.auto_awesome),
              label: Text(
                _uploading ? 'Processing...' : 'Upload & Process with AI',
              ),
            ),
          ),
        ],
      ),
    );
  }
}
