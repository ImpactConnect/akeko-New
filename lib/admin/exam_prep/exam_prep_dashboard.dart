import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import '../../services/exam_prep_service.dart';
import '../syllabus/curriculum_templates_tab.dart';
import 'manage_questions_view.dart';
import 'subject_years_view.dart';
import 'bank_health_view.dart';
import 'acquisition_studio_view.dart';

class ExamPrepDashboard extends StatefulWidget {
  const ExamPrepDashboard({super.key});

  @override
  State<ExamPrepDashboard> createState() => _ExamPrepDashboardState();
}

class _ExamPrepDashboardState extends State<ExamPrepDashboard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  bool _syncingMeta = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 7, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _syncAllMetadata() async {
    setState(() => _syncingMeta = true);
    try {
      final callable = FirebaseFunctions.instance.httpsCallable(
        'manageExamBankAdmin',
        options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
      );
      final res = await callable.call({'action': 'sync_all_metadata'});
      final count = (res.data as Map?)?['syncedCount'] ?? 0;
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Synchronized subject metadata & question counts across $count subject(s).'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Sync failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _syncingMeta = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          color: Theme.of(context).colorScheme.surface,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                crossAxisAlignment: WrapCrossAlignment.center,
                alignment: WrapAlignment.spaceBetween,
                spacing: 12,
                runSpacing: 8,
                children: [
                  const Text(
                    'Exam Bank & Curriculum',
                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
                  ),
                  OutlinedButton.icon(
                    onPressed: _syncingMeta ? null : _syncAllMetadata,
                    icon: _syncingMeta
                        ? const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.sync, size: 18),
                    label: Text(_syncingMeta ? 'Syncing...' : 'Sync Bank Counts'),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              TabBar(
                controller: _tabController,
                isScrollable: true,
                tabAlignment: TabAlignment.start,
                tabs: const [
                  Tab(text: 'Manage Subjects'),
                  Tab(text: 'Bulk Upload (PDF / JSON)'),
                  Tab(text: 'Acquisition Studio'),
                  Tab(text: 'Manage Questions'),
                  Tab(text: 'Bank Health'),
                  Tab(text: 'Submissions Queue'),
                  Tab(text: 'Curriculum Templates'),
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
              AcquisitionStudioView(),
              ManageQuestionsView(),
              BankHealthView(),
              QuestionSubmissionsQueueView(),
              CurriculumTemplatesTab(),
            ],
          ),
        ),
      ],
    );
  }
}

// ============= 1. Manage Subjects View =============

class ManageSubjectsView extends StatefulWidget {
  const ManageSubjectsView({super.key});

  @override
  State<ManageSubjectsView> createState() => _ManageSubjectsViewState();
}

class _ManageSubjectsViewState extends State<ManageSubjectsView> {
  final _service = ExamPrepService();
  List<String> _examTypes = [];
  Map<String, Map<String, dynamic>> _examDetails = {};
  String? _selectedExamType;
  List<String> _subjects = [];
  Map<String, Map<String, dynamic>> _subjectMeta = {};
  bool _loading = true;
  bool _migrating = false;
  final _subjectController = TextEditingController();
  final _newExamController = TextEditingController();
  String _newExamSegment = 'ss';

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

  String _canonicalSubjectKey(String raw) {
    return raw.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '');
  }

  String _formatStageBadge(List<dynamic>? segs, String examType) {
    final effective = (segs != null && segs.isNotEmpty)
        ? segs.map((e) => e.toString().toLowerCase()).toList()
        : ExamPrepService.inferTargetSegmentsForBoard(examType);
    if (effective.contains('all') || effective.length >= 3) return 'ALL';
    return effective
        .map((s) => s == 'higher_ed' ? 'Higher Ed' : s.toUpperCase())
        .join(' · ');
  }

  Future<void> _loadExamTypes() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _service.getExamTypes(),
        _service.getExamConfigDetails(),
      ]);
      if (!mounted) return;
      final types = results[0] as List<String>;
      final details = results[1] as Map<String, Map<String, dynamic>>;
      setState(() {
        _examTypes = types;
        _examDetails = details;
        _loading = false;
        if (types.isNotEmpty &&
            (_selectedExamType == null || !types.contains(_selectedExamType))) {
          _selectedExamType = types.first;
        } else if (types.isEmpty) {
          _selectedExamType = null;
        }
      });
      if (_selectedExamType != null) {
        await _loadSubjects();
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to load exam boards: $e'), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _loadSubjects() async {
    if (_selectedExamType == null) return;
    try {
      final results = await Future.wait([
        _service.getSubjectsForExam(_selectedExamType!),
        _service.getSubjectMetadataForExam(_selectedExamType!),
      ]);
      if (!mounted) return;
      setState(() {
        _subjects = results[0] as List<String>;
        _subjectMeta = results[1] as Map<String, Map<String, dynamic>>;
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to load subjects: $e'), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _addSubject() async {
    final name = _subjectController.text.trim();
    if (name.isEmpty || _selectedExamType == null) return;

    final canonNew = _canonicalSubjectKey(name);
    final duplicate = _subjects
        .where((s) => _canonicalSubjectKey(s) == canonNew)
        .firstOrNull;
    if (duplicate != null) {
      if (duplicate.toLowerCase() == name.toLowerCase()) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('"$duplicate" already exists under $_selectedExamType.')),
        );
        return;
      }
      final addAnyway = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Similar Subject Exists'),
          content: Text(
            'A subject named "$duplicate" already exists under $_selectedExamType.\n\nAdding "$name" could split questions across two collections. Use "$duplicate" instead?',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text('Use "$duplicate"'),
            ),
            OutlinedButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text('Add "$name" Anyway'),
            ),
          ],
        ),
      );
      if (addAnyway != true) return;
    }

    try {
      await _service.addSubject(_selectedExamType!, name);
      _subjectController.clear();
      await _loadSubjects();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Added "$name" to $_selectedExamType')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to add subject: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _renameSubject(String oldName) async {
    if (_selectedExamType == null) return;
    final ctrl = TextEditingController(text: oldName);
    final nextName = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Rename "$oldName"'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Moves all questions, shared exhibits, passages, and metadata cleanly to the new subject name.',
              style: TextStyle(fontSize: 12, color: Colors.black54),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: ctrl,
              decoration: const InputDecoration(
                labelText: 'New Subject Name',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Rename'),
          ),
        ],
      ),
    );
    ctrl.dispose();
    if (nextName == null || nextName.isEmpty || nextName == oldName) return;

    setState(() => _migrating = true);
    try {
      final moved = await _service.renameSubject(_selectedExamType!, oldName, nextName);
      await _loadSubjects();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Renamed "$oldName" → "$nextName" ($moved questions moved).'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Rename failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _migrating = false);
    }
  }

  Future<void> _deleteSubject(String subject) async {
    if (_selectedExamType == null) return;
    final meta = _subjectMeta[subject];
    final totalQ = (meta?['totalCount'] as num?)?.toInt() ?? 0;
    final yearsCount = (meta?['years'] as List?)?.length ?? 0;
    final confirmCtrl = TextEditingController();

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final needsTyping = totalQ > 0;
          final typedMatch = !needsTyping || confirmCtrl.text.trim() == subject;
          return AlertDialog(
            title: Text('Delete "$subject"?'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  totalQ > 0
                      ? 'This will permanently delete $totalQ question(s) across $yearsCount year(s), plus all passages and shared diagrams for $subject.'
                      : 'Remove "$subject" from $_selectedExamType?',
                ),
                if (needsTyping) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: confirmCtrl,
                    decoration: InputDecoration(
                      labelText: 'Type "$subject" to confirm',
                      border: const OutlineInputBorder(),
                    ),
                    onChanged: (_) => setDlg(() {}),
                  ),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: Colors.red),
                onPressed: typedMatch ? () => Navigator.pop(ctx, true) : null,
                child: const Text('Delete Permanently'),
              ),
            ],
          );
        },
      ),
    );
    confirmCtrl.dispose();

    if (confirm == true) {
      setState(() => _migrating = true);
      try {
        await _service.deleteSubject(_selectedExamType!, subject);
        await _loadSubjects();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Deleted "$subject"')),
          );
        }
      } finally {
        if (mounted) setState(() => _migrating = false);
      }
    }
  }

  Future<void> _editExamBoardDialog(String examType) async {
    final details = _examDetails[examType] ?? {};
    bool isActive = details['isActive'] != false;
    final rawSegs = (details['targetSegments'] as List?)
            ?.map((e) => e.toString().toLowerCase())
            .toSet() ??
        ExamPrepService.inferTargetSegmentsForBoard(examType).toSet();
    final selectedSegs = <String>{...rawSegs};
    if (selectedSegs.contains('all')) {
      selectedSegs
        ..clear()
        ..addAll(['jss', 'ss', 'higher_ed']);
    }

    final res = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('Board Settings — $examType'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Visible in Student App'),
                subtitle: const Text('Hide unfinished boards without deleting data'),
                value: isActive,
                onChanged: (v) => setDlg(() => isActive = v),
              ),
              const Divider(),
              const Text('Target Student Stages', style: TextStyle(fontWeight: FontWeight.w600)),
              CheckboxListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: const Text('Senior Secondary (SS)'),
                value: selectedSegs.contains('ss'),
                onChanged: (v) => setDlg(() {
                  if (v == true) {
                    selectedSegs.add('ss');
                  } else if (selectedSegs.length > 1) {
                    selectedSegs.remove('ss');
                  }
                }),
              ),
              CheckboxListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: const Text('Junior Secondary (JSS)'),
                value: selectedSegs.contains('jss'),
                onChanged: (v) => setDlg(() {
                  if (v == true) {
                    selectedSegs.add('jss');
                  } else if (selectedSegs.length > 1) {
                    selectedSegs.remove('jss');
                  }
                }),
              ),
              CheckboxListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: const Text('University / Professional (Higher Ed)'),
                value: selectedSegs.contains('higher_ed'),
                onChanged: (v) => setDlg(() {
                  if (v == true) {
                    selectedSegs.add('higher_ed');
                  } else if (selectedSegs.length > 1) {
                    selectedSegs.remove('higher_ed');
                  }
                }),
              ),
            ],
          ),
          actions: [
            TextButton(
              style: TextButton.styleFrom(foregroundColor: Colors.red),
              onPressed: () => Navigator.pop(ctx, 'delete'),
              child: const Text('Delete Board'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, 'save'),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (res == 'save') {
      await _service.updateExamBoardSettings(
        examType,
        targetSegments: selectedSegs.toList(),
        isActive: isActive,
      );
      await _loadExamTypes();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Updated "$examType" settings.')),
        );
      }
    } else if (res == 'delete') {
      if (!mounted) return;
      final confirmCtrl = TextEditingController();
      final confirmDel = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlg) => AlertDialog(
            title: Text('Delete Board "$examType"?'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'This deletes the board AND every subject, question, and exhibit inside "$examType". Type "$examType" to confirm.',
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: confirmCtrl,
                  decoration: InputDecoration(
                    labelText: 'Type "$examType"',
                    border: const OutlineInputBorder(),
                  ),
                  onChanged: (_) => setDlg(() {}),
                ),
              ],
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: Colors.red),
                onPressed: confirmCtrl.text.trim() == examType
                    ? () => Navigator.pop(ctx, true)
                    : null,
                child: const Text('Delete Board'),
              ),
            ],
          ),
        ),
      );
      confirmCtrl.dispose();
      if (confirmDel == true) {
        setState(() => _migrating = true);
        try {
          await _service.deleteExamBoard(examType);
          await _loadExamTypes();
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('Deleted board "$examType".')),
            );
          }
        } finally {
          if (mounted) setState(() => _migrating = false);
        }
      }
    }
  }

  Future<void> _createExamType() async {
    final name = _newExamController.text.trim().toUpperCase();
    if (name.isEmpty) return;

    final segs = _newExamSegment == 'all'
        ? ['jss', 'ss', 'higher_ed']
        : [_newExamSegment];
    await _service.createExamType(name, targetSegments: segs);
    _newExamController.clear();
    await _loadExamTypes();
    if (!mounted) return;
    setState(() => _selectedExamType = name);
    await _loadSubjects();
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Created exam type "$name"')),
      );
    }
  }

  Widget _buildBoardsCard({double? width}) {
    return SizedBox(
      width: width,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Exam Boards',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 10),
              Expanded(
                child: ListView(
                  children: _examTypes.map((exam) {
                    final details = _examDetails[exam] ?? {};
                    final isActive = details['isActive'] != false;
                    final stageLabel = _formatStageBadge(details['targetSegments'] as List?, exam);
                    final subCount = (details['subjects'] as List?)?.length ?? 0;
                    int boardTotalQs = 0;
                    final meta = details['subjectMeta'];
                    if (meta is Map) {
                      for (final v in meta.values) {
                        if (v is Map && v['totalCount'] is num) {
                          boardTotalQs += (v['totalCount'] as num).toInt();
                        }
                      }
                    }

                    return ListTile(
                      dense: true,
                      title: Row(
                        children: [
                          Expanded(
                            child: Text(
                              exam,
                              style: const TextStyle(fontWeight: FontWeight.w600),
                            ),
                          ),
                          if (!isActive)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.orange.shade100,
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: const Text('Hidden', style: TextStyle(fontSize: 10)),
                            ),
                        ],
                      ),
                      subtitle: Text(
                        '$stageLabel · $subCount subj · $boardTotalQs Qs',
                        style: const TextStyle(fontSize: 11),
                      ),
                      selected: exam == _selectedExamType,
                      selectedTileColor: Colors.blue.shade50,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8),
                      ),
                      trailing: IconButton(
                        tooltip: 'Board settings',
                        icon: const Icon(Icons.tune, size: 18),
                        onPressed: () => _editExamBoardDialog(exam),
                      ),
                      onTap: () {
                        setState(() => _selectedExamType = exam);
                        _loadSubjects();
                      },
                    );
                  }).toList(),
                ),
              ),
              const Divider(),
              const SizedBox(height: 8),
              TextField(
                controller: _newExamController,
                decoration: const InputDecoration(
                  labelText: 'New Exam Board',
                  hintText: 'e.g., JUPEB, GCE, ICAN',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                textCapitalization: TextCapitalization.characters,
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                value: _newExamSegment,
                decoration: const InputDecoration(
                  labelText: 'Target Student Stage',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: const [
                  DropdownMenuItem(value: 'ss', child: Text('Senior Secondary (SS)')),
                  DropdownMenuItem(value: 'jss', child: Text('Junior Secondary (JSS)')),
                  DropdownMenuItem(value: 'higher_ed', child: Text('University / Professional')),
                  DropdownMenuItem(value: 'all', child: Text('All Student Stages')),
                ],
                onChanged: (v) => setState(() => _newExamSegment = v ?? 'ss'),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: _createExamType,
                  icon: const Icon(Icons.add),
                  label: const Text('Create Exam Board'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSubjectsCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (_migrating) const LinearProgressIndicator(),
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
            const SizedBox(height: 16),
            const Divider(),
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
                            style: TextStyle(color: Colors.grey.shade600),
                          ),
                        ],
                      ),
                    )
                  : ListView.builder(
                      itemCount: _subjects.length,
                      itemBuilder: (ctx, i) {
                        final subject = _subjects[i];
                        final meta = _subjectMeta[subject];
                        final totalQ = (meta?['totalCount'] as num?)?.toInt();
                        final yearsCount = (meta?['years'] as List?)?.length;
                        final mcqCount = (meta?['mcqCount'] as num?)?.toInt() ?? 0;
                        final theoryCount = (meta?['theoryCount'] as num?)?.toInt() ?? 0;

                        String subtitle = 'Click to view years & questions';
                        if (totalQ != null) {
                          subtitle = totalQ == 0
                              ? '0 questions (Hidden from student app until questions are uploaded)'
                              : '$totalQ questions ($mcqCount MCQ · $theoryCount Theory) across ${yearsCount ?? 0} year(s)';
                        }

                        return ListTile(
                          leading: Icon(
                            Icons.menu_book,
                            color: totalQ == 0 ? Colors.orange : Colors.blue,
                          ),
                          title: Text(
                            subject,
                            style: const TextStyle(fontWeight: FontWeight.w500),
                          ),
                          subtitle: Text(
                            subtitle,
                            style: TextStyle(
                              fontSize: 12,
                              color: totalQ == 0 ? Colors.orange.shade800 : Colors.grey.shade600,
                            ),
                          ),
                          onTap: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (context) => SubjectYearsView(
                                  examType: _selectedExamType!,
                                  subject: subject,
                                ),
                              ),
                            ).then((_) => _loadSubjects());
                          },
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                tooltip: 'Rename Subject',
                                icon: const Icon(Icons.drive_file_rename_outline, size: 20),
                                onPressed: _migrating ? null : () => _renameSubject(subject),
                              ),
                              IconButton(
                                tooltip: 'Delete Subject',
                                icon: const Icon(
                                  Icons.delete_outline,
                                  color: Colors.red,
                                ),
                                onPressed: _migrating ? null : () => _deleteSubject(subject),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final narrow = constraints.maxWidth < 760;
        if (narrow) {
          return Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                SizedBox(height: 300, child: _buildBoardsCard()),
                const SizedBox(height: 16),
                Expanded(child: _buildSubjectsCard()),
              ],
            ),
          );
        }
        return Padding(
          padding: const EdgeInsets.all(24.0),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildBoardsCard(width: 320),
              const SizedBox(width: 24),
              Expanded(child: _buildSubjectsCard()),
            ],
          ),
        );
      },
    );
  }
}

// ============= 2. Bulk Upload View (Staging & Chain Preview + Publish + Import Undo) =============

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
  bool _isError = false;

  final _yearController = TextEditingController();
  final _stagedSearchCtrl = TextEditingController();
  String _questionType = 'MCQ';

  List<String> _examTypes = [];
  List<String> _subjects = [];
  bool _loadingConfig = true;

  // Staged preview state before committing to live past_questions
  Map<String, dynamic>? _stagedPreview;
  String _stagedSearch = '';
  String? _undoingBatchId;

  static const String _sampleJsonTemplate = '''[
  {
    "question_number": 1,
    "type": "MCQ",
    "year": "2024",
    "topic": "Cell Biology",
    "media_url": "https://example.com/plant-cell.png",
    "instruction": "Use the diagram above to answer questions 1 and 2.",
    "question_text": "Which labelled structure controls cell division?",
    "options": ["Mitochondrion", "Nucleus", "Vacuole", "Chloroplast"]
  },
  {
    "question_number": 2,
    "type": "MCQ",
    "year": "2024",
    "question_text": "Which organelle contains chlorophyll?",
    "options": ["Mitochondrion", "Nucleus", "Vacuole", "Chloroplast"]
  },
  {
    "question_number": 1,
    "type": "Theory",
    "year": "2024",
    "instruction": "Answer all parts clearly.",
    "sub_questions": [
      { "label": "1a", "text": "Define osmosis." },
      { "label": "1b", "text": "Give two examples of osmosis in plants." }
    ]
  }
]''';

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  @override
  void dispose() {
    _yearController.dispose();
    _stagedSearchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadExamTypes() async {
    setState(() => _loadingConfig = true);
    final types = await _service.getExamTypes();
    if (!mounted) return;
    setState(() {
      _examTypes = types;
      _loadingConfig = false;
    });
  }

  Future<void> _loadSubjects() async {
    if (_selectedExamType == null) return;
    final subs = await _service.getSubjectsForExam(_selectedExamType!);
    if (!mounted) return;
    setState(() {
      _subjects = subs;
      _selectedSubject = null;
      _stagedPreview = null;
    });
  }

  Future<void> _pickFile() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'json'],
      withData: true,
    );

    if (result != null) {
      setState(() {
        _selectedFile = result.files.first;
        _statusMessage = null;
        _isError = false;
        _stagedPreview = null;
      });
    }
  }

  void _showSampleJsonDialog() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sample Answer-Key-Free JSON Format'),
        content: SizedBox(
          width: 600,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Notice that correct_answer is omitted — the AI Examiner resolves answers dynamically using diagram, passage, instruction, and chained question context.',
                  style: TextStyle(fontSize: 12, color: Colors.black54),
                ),
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.grey.shade100,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const SelectableText(
                    _sampleJsonTemplate,
                    style: TextStyle(fontFamily: 'monospace', fontSize: 12),
                  ),
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          FilledButton.icon(
            onPressed: () async {
              await Clipboard.setData(const ClipboardData(text: _sampleJsonTemplate));
              if (ctx.mounted) Navigator.pop(ctx);
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Copied sample JSON template to clipboard.')),
                );
              }
            },
            icon: const Icon(Icons.copy, size: 16),
            label: const Text('Copy JSON'),
          ),
        ],
      ),
    );
  }

  void _editStagedQuestion(int idx) {
    if (_stagedPreview == null) return;
    final questions = List<Map<String, dynamic>>.from(
      (_stagedPreview!['questions'] as List).map((e) => Map<String, dynamic>.from(e as Map)),
    );
    if (idx < 0 || idx >= questions.length) return;
    final q = questions[idx];

    final numCtrl = TextEditingController(text: (q['question_number'] ?? '').toString());
    final yearCtrl = TextEditingController(text: (q['year'] ?? '').toString());
    final topicCtrl = TextEditingController(text: (q['topic'] ?? '').toString());
    final instCtrl = TextEditingController(text: (q['instruction'] ?? '').toString());
    final passCtrl = TextEditingController(text: (q['passage'] ?? '').toString());
    final mediaCtrl = TextEditingController(text: (q['media_url'] ?? '').toString());
    final qTextCtrl = TextEditingController(text: (q['question_text'] ?? '').toString());
    final opts = ((q['options'] as List?) ?? []).map((e) => e.toString()).toList();
    final optCtrls = List.generate(
      opts.length >= 5 ? 5 : (opts.length < 2 ? 4 : opts.length),
      (i) => TextEditingController(text: i < opts.length ? opts[i] : ''),
    );
    String typeVal = (q['type'] ?? 'MCQ').toString();

    showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('Edit Staged Q#${q['question_number'] ?? idx + 1}'),
          content: SizedBox(
            width: 640,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      SizedBox(
                        width: 100,
                        child: TextField(
                          controller: numCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Q#', border: OutlineInputBorder(), isDense: true),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: yearCtrl,
                          decoration: const InputDecoration(labelText: 'Year', border: OutlineInputBorder(), isDense: true),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: typeVal == 'Theory' ? 'Theory' : 'MCQ',
                          decoration: const InputDecoration(labelText: 'Type', border: OutlineInputBorder(), isDense: true),
                          items: const [
                            DropdownMenuItem(value: 'MCQ', child: Text('MCQ')),
                            DropdownMenuItem(value: 'Theory', child: Text('Theory')),
                          ],
                          onChanged: (v) => setDlg(() => typeVal = v ?? 'MCQ'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: topicCtrl,
                    decoration: const InputDecoration(labelText: 'Topic', border: OutlineInputBorder(), isDense: true),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: mediaCtrl,
                    decoration: const InputDecoration(labelText: 'Diagram Image URL', border: OutlineInputBorder(), isDense: true),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: instCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'Instruction / Table', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: passCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'Passage / Extract', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: qTextCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(labelText: 'Question Text', border: OutlineInputBorder()),
                  ),
                  if (typeVal != 'Theory') ...[
                    const SizedBox(height: 10),
                    ...optCtrls.asMap().entries.map((e) {
                      final letter = String.fromCharCode(65 + e.key);
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: TextField(
                          controller: e.value,
                          decoration: InputDecoration(labelText: 'Option $letter', border: const OutlineInputBorder(), isDense: true),
                        ),
                      );
                    }),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () {
                questions[idx] = {
                  ...q,
                  'question_number': int.tryParse(numCtrl.text.trim()) ?? q['question_number'],
                  'year': yearCtrl.text.trim().isNotEmpty ? yearCtrl.text.trim() : q['year'],
                  'type': typeVal,
                  'topic': topicCtrl.text.trim().isNotEmpty ? topicCtrl.text.trim() : null,
                  'media_url': mediaCtrl.text.trim().isNotEmpty ? mediaCtrl.text.trim() : null,
                  'instruction': instCtrl.text.trim().isNotEmpty ? instCtrl.text.trim() : null,
                  'passage': passCtrl.text.trim().isNotEmpty ? passCtrl.text.trim() : null,
                  'question_text': qTextCtrl.text.trim(),
                  if (typeVal != 'Theory')
                    'options': optCtrls.map((c) => c.text.trim()).where((s) => s.isNotEmpty).toList(),
                };
                setState(() => _stagedPreview = {..._stagedPreview!, 'questions': questions});
                Navigator.pop(ctx, true);
              },
              child: const Text('Save Changes'),
            ),
          ],
        ),
      ),
    ).whenComplete(() {
      numCtrl.dispose();
      yearCtrl.dispose();
      topicCtrl.dispose();
      instCtrl.dispose();
      passCtrl.dispose();
      mediaCtrl.dispose();
      qTextCtrl.dispose();
      for (final c in optCtrls) {
        c.dispose();
      }
    });
  }

  void _removeStagedQuestion(int idx) {
    if (_stagedPreview == null) return;
    final questions = List<dynamic>.from(_stagedPreview!['questions'] as List);
    if (idx < 0 || idx >= questions.length) return;
    questions.removeAt(idx);
    setState(() {
      _stagedPreview = {
        ..._stagedPreview!,
        'questions': questions,
        'count': questions.length,
      };
    });
  }

  Future<void> _undoImportBatch(String batchId, String label) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Undo Import Batch?'),
        content: Text(
          'This removes only the newly created questions (and unused exhibits) from "$label". Pre-existing updated questions stay untouched.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Undo Import'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _undoingBatchId = batchId);
    try {
      final res = await FirebaseFunctions.instance
          .httpsCallable('manageExamBankAdmin')
          .call({'action': 'undo_import_batch', 'batch_id': batchId});
      final data = Map<String, dynamic>.from(res.data as Map);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Undid import: removed ${data['deletedCount'] ?? 0} question(s) and ${data['removedExhibits'] ?? 0} exhibit(s).',
            ),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Undo failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _undoingBatchId = null);
    }
  }

  Future<void> _runIngestion({required bool previewOnly}) async {
    if (_selectedExamType == null || _selectedSubject == null) return;
    if (previewOnly && _selectedFile == null) return;

    final year = _yearController.text.trim();
    if (!previewOnly &&
        year.isEmpty &&
        (_stagedPreview == null ||
            ((_stagedPreview!['questions'] as List?) ?? []).any(
              (q) => (q is Map) && ((q['year'] ?? 'Unknown').toString() == 'Unknown' || (q['year'] ?? '').toString().trim().isEmpty),
            ))) {
      setState(() {
        _isError = true;
        _statusMessage = 'Please enter a valid Year (e.g. 2024) before publishing.';
      });
      return;
    }

    setState(() {
      _uploading = true;
      _isError = false;
      _statusMessage = previewOnly
          ? 'Extracting questions & detecting multi-question chains...'
          : 'Re-hosting diagrams & publishing questions to live bank...';
    });

    try {
      Map<String, dynamic> payload;

      // Pass edited staged questions if available; note large >1000-Q payloads could still be file-uploaded
      if (!previewOnly && _stagedPreview != null && _stagedPreview!['questions'] is List) {
        payload = {
          'raw_questions': _stagedPreview!['questions'],
          'exam_type': _selectedExamType,
          'subject': _selectedSubject,
          'year': year.isNotEmpty ? year : null,
          'question_type': _questionType,
          'preview_only': false,
          'rehost_images': true,
          'source_label': _selectedFile?.name ?? 'Staged Upload',
        };
      } else {
        if (_selectedFile?.bytes == null) {
          throw Exception('File bytes unavailable. Please re-select the file.');
        }
        final storageRef = FirebaseStorage.instance.ref().child(
          'exam_uploads/${DateTime.now().millisecondsSinceEpoch}_${_selectedFile!.name}',
        );
        final metadata = SettableMetadata(
          contentType: _selectedFile!.extension?.toLowerCase() == 'json'
              ? 'application/json'
              : 'application/pdf',
        );
        await storageRef.putData(_selectedFile!.bytes!, metadata);
        final downloadUrl = await storageRef.getDownloadURL();

        payload = {
          'file_url': downloadUrl,
          'exam_type': _selectedExamType,
          'subject': _selectedSubject,
          'year': year.isNotEmpty ? year : null,
          'question_type': _questionType,
          'preview_only': previewOnly,
          'rehost_images': !previewOnly,
          'source_label': _selectedFile!.name,
        };
      }

      final result = await FirebaseFunctions.instance
          .httpsCallable(
            'ingestExamPdf',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 9)),
          )
          .call(payload);

      final data = Map<String, dynamic>.from(result.data as Map);

      if (!mounted) return;
      if (previewOnly) {
        setState(() {
          _stagedPreview = data;
          _stagedSearch = '';
          _stagedSearchCtrl.clear();
          _statusMessage =
              'Staged ${data['count']} questions (${data['newCount'] ?? data['count']} new, ${data['existingCount'] ?? 0} existing updates · ${data['chainedQuestionCount'] ?? 0} chained items). Review/edit below and click Publish.';
        });
      } else {
        setState(() {
          _statusMessage =
              'Published ${data['count']} questions (${data['createdCount'] ?? data['count']} new, ${data['updatedCount'] ?? 0} updated, ${data['stimuliCount'] ?? 0} shared exhibits).';
          _selectedFile = null;
          _stagedPreview = null;
        });
      }
    } on FirebaseFunctionsException catch (e) {
      if (mounted) {
        setState(() {
          _isError = true;
          _statusMessage = 'Error [${e.code}]: ${e.message}';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isError = true;
          _statusMessage = 'Error: $e';
        });
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loadingConfig) {
      return const Center(child: CircularProgressIndicator());
    }

    final stagedQuestions = (_stagedPreview?['questions'] as List?) ?? [];
    final stagedWarnings = ((_stagedPreview?['warnings'] as List?) ?? [])
        .map((w) => w.toString())
        .toList();
    final filteredStagedIndices = <int>[];
    final sq = _stagedSearch.toLowerCase();
    for (int i = 0; i < stagedQuestions.length; i++) {
      final q = stagedQuestions[i] as Map;
      if (sq.isEmpty ||
          'q${q['question_number'] ?? ''}'.contains(sq) ||
          (q['question_text'] ?? '').toString().toLowerCase().contains(sq) ||
          (q['topic'] ?? '').toString().toLowerCase().contains(sq)) {
        filteredStagedIndices.add(i);
      }
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(28.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 8,
            children: [
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Upload Past Questions (Answer-Key-Free, Context-Aware Pipeline)',
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Upload a PDF or JSON file. No initial correct_answer is required — AI grades using diagrams, tables, passages, and chained questions.',
                    style: TextStyle(color: Colors.grey),
                  ),
                ],
              ),
              OutlinedButton.icon(
                onPressed: _showSampleJsonDialog,
                icon: const Icon(Icons.data_object, size: 18),
                label: const Text('Sample JSON Format'),
              ),
            ],
          ),
          const SizedBox(height: 24),

          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Exam Board',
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
                  onChanged: (v) => setState(() {
                    _selectedSubject = v;
                    _stagedPreview = null;
                  }),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _yearController,
                  decoration: const InputDecoration(
                    labelText: 'Year (Required unless specified in JSON items)',
                    border: OutlineInputBorder(),
                    hintText: 'e.g. 2024',
                  ),
                  onChanged: (_) {
                    if (_stagedPreview != null) {
                      setState(() {
                        _stagedPreview = null;
                        _statusMessage = 'Year changed — re-stage file to update preview.';
                        _isError = false;
                      });
                    }
                  },
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Default Question Type',
                    border: OutlineInputBorder(),
                  ),
                  value: _questionType,
                  items: ['MCQ', 'Theory']
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) {
                    setState(() {
                      _questionType = v!;
                      if (_stagedPreview != null) {
                        _stagedPreview = null;
                        _statusMessage = 'Question type changed — re-stage file to update preview.';
                        _isError = false;
                      }
                    });
                  },
                ),
              ),
            ],
          ),

          const SizedBox(height: 20),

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
                    size: 44,
                    color: Theme.of(context).primaryColor,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _selectedFile!.name,
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  Text('${(_selectedFile!.size / 1024).toStringAsFixed(1)} KB'),
                  const SizedBox(height: 12),
                  TextButton.icon(
                    onPressed: _uploading ? null : _pickFile,
                    icon: const Icon(Icons.change_circle),
                    label: const Text('Change File'),
                  ),
                ] else ...[
                  const Icon(Icons.cloud_upload_outlined, size: 44, color: Colors.grey),
                  const SizedBox(height: 8),
                  const Text('Select a PDF or JSON past paper file'),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: _uploading ? null : _pickFile,
                    child: const Text('Select File'),
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 20),

          if (_statusMessage != null)
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: _isError ? Colors.red.shade50 : Colors.green.shade50,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(
                  color: _isError ? Colors.red.shade200 : Colors.green.shade200,
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    _isError ? Icons.error_outline : Icons.check_circle_outline,
                    color: _isError ? Colors.red : Colors.green,
                  ),
                  const SizedBox(width: 12),
                  Expanded(child: Text(_statusMessage!)),
                ],
              ),
            ),

          if (_uploading)
            const Padding(
              padding: EdgeInsets.only(bottom: 12),
              child: LinearProgressIndicator(),
            ),

          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: OutlinedButton.icon(
                    onPressed: (_uploading ||
                            _selectedFile == null ||
                            _selectedExamType == null ||
                            _selectedSubject == null)
                        ? null
                        : () => _runIngestion(previewOnly: true),
                    icon: const Icon(Icons.preview_outlined),
                    label: const Text('1. Stage & Preview Chains'),
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: FilledButton.icon(
                    onPressed: (_uploading ||
                            (_selectedFile == null && _stagedPreview == null) ||
                            _selectedExamType == null ||
                            _selectedSubject == null)
                        ? null
                        : () => _runIngestion(previewOnly: false),
                    icon: _uploading
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.publish),
                    label: Text(
                      _uploading
                          ? 'Processing...'
                          : (_stagedPreview != null
                                ? '2. Approve & Publish (${stagedQuestions.length})'
                                : 'Direct Upload & Publish'),
                    ),
                  ),
                ),
              ),
            ],
          ),

          // Staged Editable Preview Table
          if (_stagedPreview != null) ...[
            const SizedBox(height: 28),
            const Divider(),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              alignment: WrapAlignment.spaceBetween,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.account_tree_outlined, color: Colors.indigo),
                    const SizedBox(width: 8),
                    Text(
                      'Staged Preview (${stagedQuestions.length} Questions)',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                Wrap(
                  spacing: 6,
                  children: [
                    Chip(
                      backgroundColor: Colors.green.shade50,
                      label: Text('New: ${_stagedPreview!['newCount'] ?? stagedQuestions.length}'),
                    ),
                    Chip(
                      backgroundColor: Colors.blue.shade50,
                      label: Text('Updates: ${_stagedPreview!['existingCount'] ?? 0}'),
                    ),
                    Chip(
                      label: Text('Chained: ${_stagedPreview!['chainedQuestionCount'] ?? 0}'),
                    ),
                    Chip(
                      label: Text('Diagrams: ${_stagedPreview!['diagramQuestionCount'] ?? 0}'),
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _stagedSearchCtrl,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search, size: 18),
                hintText: 'Filter staged questions by Q#, text, or topic...',
                border: OutlineInputBorder(),
                isDense: true,
              ),
              onChanged: (v) => setState(() => _stagedSearch = v.trim()),
            ),
            if (stagedWarnings.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.amber.shade200),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Extraction & Context Warnings:',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                    ),
                    const SizedBox(height: 6),
                    ...stagedWarnings.take(12).map(
                      (w) => Padding(
                        padding: const EdgeInsets.only(bottom: 3),
                        child: Text('• $w', style: const TextStyle(fontSize: 12)),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filteredStagedIndices.length,
              itemBuilder: (context, pos) {
                final idx = filteredStagedIndices[pos];
                final q = Map<String, dynamic>.from(stagedQuestions[idx] as Map);
                final opts = ((q['options'] as List?) ?? []).map((e) => e.toString()).toList();
                final subs = ((q['sub_questions'] as List?) ?? []);
                return Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  Chip(
                                    visualDensity: VisualDensity.compact,
                                    label: Text('Q#${q['question_number']} · ${q['year']} · ${q['type']}'),
                                  ),
                                  if (q['stimulus_title'] != null)
                                    Chip(
                                      visualDensity: VisualDensity.compact,
                                      backgroundColor: Colors.indigo.shade50,
                                      label: Text(
                                        q['stimulus_title'].toString(),
                                        style: TextStyle(fontSize: 11, color: Colors.indigo.shade800),
                                      ),
                                    ),
                                  if (q['media_url'] != null)
                                    Chip(
                                      visualDensity: VisualDensity.compact,
                                      backgroundColor: Colors.teal.shade50,
                                      label: const Text('Diagram Attached', style: TextStyle(fontSize: 11)),
                                    ),
                                ],
                              ),
                            ),
                            IconButton(
                              tooltip: 'Edit Staged Question',
                              icon: const Icon(Icons.edit_outlined, size: 18),
                              onPressed: _uploading ? null : () => _editStagedQuestion(idx),
                            ),
                            IconButton(
                              tooltip: 'Remove from Batch',
                              icon: const Icon(Icons.close, size: 18, color: Colors.red),
                              onPressed: _uploading ? null : () => _removeStagedQuestion(idx),
                            ),
                          ],
                        ),
                        if (q['instruction'] != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            'Instruction/Table: ${q['instruction']}',
                            style: const TextStyle(fontSize: 12, fontStyle: FontStyle.italic, color: Colors.black54),
                          ),
                        ],
                        const SizedBox(height: 6),
                        Text(
                          (q['question_text'] ?? '').toString(),
                          style: const TextStyle(fontWeight: FontWeight.w500),
                        ),
                        if (opts.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(
                            opts
                                .asMap()
                                .entries
                                .map((e) => '${String.fromCharCode(65 + e.key)}. ${e.value}')
                                .join('   |   '),
                            style: const TextStyle(fontSize: 12, color: Colors.black87),
                          ),
                        ],
                        if (subs.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(
                            '${subs.length} Theory sub-part(s)',
                            style: const TextStyle(fontSize: 12, color: Colors.blueGrey),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              },
            ),
          ],

          // Recent Import Batches & Undo History
          const SizedBox(height: 28),
          const Divider(),
          const SizedBox(height: 12),
          const Text(
            'Recent Import Batches (Undo Safe)',
            style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: FirebaseFirestore.instance
                .collection('exam_import_batches')
                .orderBy('createdAt', descending: true)
                .limit(10)
                .snapshots(),
            builder: (context, snap) {
              if (snap.hasError) {
                return Text('Could not load import history: ${snap.error}', style: const TextStyle(color: Colors.grey));
              }
              final docs = snap.data?.docs ?? [];
              if (docs.isEmpty) {
                return const Text('No tracked imports yet.', style: TextStyle(color: Colors.grey, fontSize: 13));
              }
              return Column(
                children: docs.map((doc) {
                  final d = doc.data();
                  final isUndone = d['status'] == 'undone';
                  final label = '${d['examType']} · ${d['subject']} (${(d['years'] as List?)?.join(', ') ?? ''})';
                  final busy = _undoingBatchId == doc.id;
                  return Card(
                    child: ListTile(
                      dense: true,
                      leading: Icon(
                        isUndone ? Icons.history : Icons.inventory_2_outlined,
                        color: isUndone ? Colors.grey : Colors.indigo,
                      ),
                      title: Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text(
                        '${d['sourceLabel'] ?? 'Upload'} · ${d['createdCount'] ?? 0} new / ${d['updatedCount'] ?? 0} updated'
                        '${isUndone ? ' · UNDONE' : ''}',
                      ),
                      trailing: isUndone
                          ? const Chip(label: Text('Undone', style: TextStyle(fontSize: 11)))
                          : OutlinedButton.icon(
                              onPressed: busy ? null : () => _undoImportBatch(doc.id, label),
                              style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                              icon: busy
                                  ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                                  : const Icon(Icons.undo, size: 16),
                              label: const Text('Undo Import'),
                            ),
                    ),
                  );
                }).toList(),
              );
            },
          ),
        ],
      ),
    );
  }
}

// ============= 4. Question Submissions Review Queue View =============

class QuestionSubmissionsQueueView extends StatefulWidget {
  const QuestionSubmissionsQueueView({super.key});

  @override
  State<QuestionSubmissionsQueueView> createState() => _QuestionSubmissionsQueueViewState();
}

class _QuestionSubmissionsQueueViewState extends State<QuestionSubmissionsQueueView> {
  String _statusFilter = 'pending_review';
  String? _busySubmissionId;
  final Set<String> _expandedIds = <String>{};
  final Map<String, List<Map<String, dynamic>>> _editedQuestions = {};

  List<Map<String, dynamic>> _questionsFor(String docId, Map<String, dynamic> d) {
    if (_editedQuestions.containsKey(docId)) return _editedQuestions[docId]!;
    final raw = (d['questions'] as List?) ?? [];
    return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  Future<void> _editPackQuestion(String docId, Map<String, dynamic> d, int qIdx) async {
    final qs = _questionsFor(docId, d).map((e) => Map<String, dynamic>.from(e)).toList();
    if (qIdx < 0 || qIdx >= qs.length) return;
    final q = qs[qIdx];
    final qCtrl = TextEditingController(text: (q['question'] ?? q['question_text'] ?? '').toString());
    final instCtrl = TextEditingController(text: (q['instruction'] ?? '').toString());
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Edit Submission Q#${q['questionNumber'] ?? q['question_number'] ?? qIdx + 1}'),
        content: SizedBox(
          width: 540,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: instCtrl,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Instruction / Table', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: qCtrl,
                maxLines: 4,
                decoration: const InputDecoration(labelText: 'Question Text', border: OutlineInputBorder()),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              qs[qIdx] = {
                ...q,
                'question': qCtrl.text.trim(),
                'question_text': qCtrl.text.trim(),
                'instruction': instCtrl.text.trim(),
              };
              setState(() => _editedQuestions[docId] = qs);
              Navigator.pop(ctx, true);
            },
            child: const Text('Apply'),
          ),
        ],
      ),
    );
    qCtrl.dispose();
    instCtrl.dispose();
    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Updated question in pack preview.')),
      );
    }
  }

  Future<void> _reviewSubmission(String submissionId, Map<String, dynamic> d, String decision) async {
    String reviewNote = '';
    if (decision == 'reject') {
      final noteCtrl = TextEditingController();
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Reject Submission?'),
          content: TextField(
            controller: noteCtrl,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Reason / Feedback for Submitter (Optional)',
              hintText: 'e.g., Missing diagram for Q4, duplicate of 2023 JAMB paper.',
              border: OutlineInputBorder(),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: Colors.red),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Reject Pack'),
            ),
          ],
        ),
      );
      reviewNote = noteCtrl.text.trim();
      noteCtrl.dispose();
      if (confirmed != true) return;
    }

    setState(() => _busySubmissionId = submissionId);
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('manageExamBankAdmin');
      final res = await callable.call({
        'action': 'review_submission',
        'submission_id': submissionId,
        'decision': decision,
        if (reviewNote.isNotEmpty) 'review_note': reviewNote,
        if (decision == 'approve' && _editedQuestions.containsKey(submissionId))
          'questions': _editedQuestions[submissionId],
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      _editedQuestions.remove(submissionId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              decision == 'approve'
                  ? 'Approved & published ${data['publishedCount'] ?? 0} questions to bank.'
                  : 'Submission rejected & contributor notified.',
            ),
            backgroundColor: decision == 'approve' ? Colors.green : Colors.orange,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Review failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _busySubmissionId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    Query<Map<String, dynamic>> query = FirebaseFirestore.instance.collection('question_submissions');
    if (_statusFilter != 'all') {
      query = query.where('status', isEqualTo: _statusFilter);
    } else {
      query = query.orderBy('createdAt', descending: true);
    }

    return Padding(
      padding: const EdgeInsets.all(20.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 8,
            children: [
              const Text(
                'Submitted Question Packs (Schools & Sponsors)',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'all', label: Text('All')),
                  ButtonSegment(value: 'pending_review', label: Text('Pending')),
                  ButtonSegment(value: 'approved', label: Text('Approved')),
                  ButtonSegment(value: 'rejected', label: Text('Rejected')),
                ],
                selected: {_statusFilter},
                onSelectionChanged: (s) => setState(() => _statusFilter = s.first),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Expanded(
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: query.limit(50).snapshots(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(child: Text('Error: ${snapshot.error}'));
                }
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                final docs = snapshot.data?.docs ?? [];
                if (docs.isEmpty) {
                  return Center(
                    child: Text(
                      'No $_statusFilter question submissions.',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  );
                }

                return ListView.builder(
                  itemCount: docs.length,
                  itemBuilder: (context, index) {
                    final doc = docs[index];
                    final d = doc.data();
                    final isBusy = _busySubmissionId == doc.id;
                    final qs = _questionsFor(doc.id, d);
                    final isExpanded = _expandedIds.contains(doc.id);

                    return Card(
                      margin: const EdgeInsets.only(bottom: 12),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${d['title'] ?? 'Question Pack'} (${d['examType']} · ${d['subject']} · ${d['year']})',
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                                  ),
                                ),
                                Chip(label: Text('${qs.length} Qs')),
                                const SizedBox(width: 6),
                                Chip(
                                  label: Text((d['status'] ?? 'pending_review').toString()),
                                  backgroundColor: d['status'] == 'approved'
                                      ? Colors.green.shade50
                                      : d['status'] == 'rejected'
                                          ? Colors.red.shade50
                                          : Colors.amber.shade50,
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Submitted by: ${d['submitterName'] ?? 'Contributor'} (${d['submitterRole'] ?? 'school'})',
                              style: TextStyle(fontSize: 12, color: Colors.grey[700]),
                            ),
                            if ((d['reviewNote'] ?? '').toString().isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Text(
                                'Review Note: ${d['reviewNote']}',
                                style: const TextStyle(fontSize: 12, fontStyle: FontStyle.italic),
                              ),
                            ],
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              alignment: WrapAlignment.spaceBetween,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                TextButton.icon(
                                  onPressed: () {
                                    setState(() {
                                      if (isExpanded) {
                                        _expandedIds.remove(doc.id);
                                      } else {
                                        _expandedIds.add(doc.id);
                                      }
                                    });
                                  },
                                  icon: Icon(isExpanded ? Icons.expand_less : Icons.visibility_outlined, size: 18),
                                  label: Text(isExpanded ? 'Hide Questions' : 'Preview & Edit ${qs.length} Question(s)'),
                                ),
                                if (d['status'] == 'pending_review')
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      OutlinedButton(
                                        onPressed: isBusy ? null : () => _reviewSubmission(doc.id, d, 'reject'),
                                        style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                                        child: const Text('Reject'),
                                      ),
                                      const SizedBox(width: 12),
                                      FilledButton.icon(
                                        onPressed: isBusy ? null : () => _reviewSubmission(doc.id, d, 'approve'),
                                        icon: isBusy
                                            ? const SizedBox(
                                                width: 14,
                                                height: 14,
                                                child: CircularProgressIndicator(
                                                  strokeWidth: 2,
                                                  color: Colors.white,
                                                ),
                                              )
                                            : const Icon(Icons.check),
                                        label: const Text('Normalize, Link Chains & Publish'),
                                      ),
                                    ],
                                  ),
                              ],
                            ),
                            if (isExpanded) ...[
                              const Divider(),
                              ...qs.asMap().entries.map((entry) {
                                final qIdx = entry.key;
                                final q = entry.value;
                                final opts = (q['options'] as List?) ?? [];
                                return ListTile(
                                  dense: true,
                                  title: Text(
                                    'Q#${q['questionNumber'] ?? q['question_number'] ?? qIdx + 1}: ${(q['question'] ?? q['question_text'] ?? '').toString()}',
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
                                  ),
                                  subtitle: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      if ((q['instruction'] ?? '').toString().isNotEmpty)
                                        Text('Instruction: ${q['instruction']}', style: const TextStyle(fontSize: 11)),
                                      if (opts.isNotEmpty)
                                        Text('Options: ${opts.join(' | ')}', style: const TextStyle(fontSize: 11)),
                                    ],
                                  ),
                                  trailing: d['status'] == 'pending_review'
                                      ? IconButton(
                                          tooltip: 'Edit question before approving',
                                          icon: const Icon(Icons.edit_outlined, size: 18),
                                          onPressed: () => _editPackQuestion(doc.id, d, qIdx),
                                        )
                                      : null,
                                );
                              }),
                            ],
                          ],
                        ),
                      ),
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
