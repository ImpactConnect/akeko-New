import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/math_markdown_body.dart';
import 'manage_passages_view.dart';
import 'question_chain_dialogs.dart';

String _stripLeadingOptionLabel(String raw) {
  return raw
      .trim()
      .replaceFirst(RegExp(r'^[A-Ea-e]\s*[.):]\s*'), '')
      .replaceFirst(RegExp(r'^[A-Ea-e]\s+-\s+'), '')
      .trim();
}

class ManageQuestionsView extends StatefulWidget {
  final String? examType;
  final String? subject;
  final String? year;

  const ManageQuestionsView({
    super.key,
    this.examType,
    this.subject,
    this.year,
  });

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
  bool _linkingChains = false;
  bool _exportingJson = false;
  bool _groupByChain = true;

  String _searchQuery = '';
  String _contextFilter = 'all'; // 'all' | 'chained' | 'diagram' | 'instruction' | 'ai_resolved' | 'pinned' | 'unanswered'
  int _fetchLimit = 250;
  Map<String, dynamic>? _subjectMeta;

  final List<String> _questionTypes = ['MCQ', 'Theory'];
  final _service = ExamPrepService();

  // 0: Questions, 1: Shared Passages & Chain Exhibits
  int _currentTabIndex = 0;

  @override
  void initState() {
    super.initState();

    if (widget.examType != null) {
      _selectedExamType = widget.examType;
      _selectedSubject = widget.subject;

      _fetchExamTypes().then((_) {
        if (widget.examType != null && widget.subject != null) {
          _fetchSubjects(widget.examType!).then((_) {
            if (widget.subject != null) {
              _fetchYears(widget.examType!, widget.subject!).then((_) {
                if (widget.year != null && mounted) {
                  setState(() {
                    _selectedYear = widget.year;
                  });
                }
              });
            }
          });
        }
      });
    } else {
      _fetchExamTypes();
    }
  }

  Future<void> _fetchExamTypes() async {
    try {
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
      if (widget.subject == null) {
        _selectedSubject = null;
      }
      _years = [];
      _selectedYear = null;
    });

    try {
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
      final results = await Future.wait([
        _service.getAvailableYears(examType, subject),
        _service.getSubjectMetadataForExam(examType),
      ]);
      final yearsList = results[0] as List<String>;
      final metaMap = results[1] as Map<String, Map<String, dynamic>>;
      if (mounted) {
        setState(() {
          _years = yearsList;
          _subjectMeta = metaMap[subject];
          _loadingYears = false;
        });
      }
    } catch (e) {
      debugPrint('[ManageQuestions] Error fetching years: $e');
      if (mounted) setState(() => _loadingYears = false);
    }
  }

  Future<void> _runAutoLinkChains() async {
    if (_selectedExamType == null || _selectedSubject == null) return;
    setState(() => _linkingChains = true);
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('manageExamBankAdmin');
      final res = await callable.call({
        'action': 'backfill_subject_chains',
        'exam_type': _selectedExamType,
        'subject': _selectedSubject,
        if (_selectedYear != null && _selectedYear!.isNotEmpty) 'year': _selectedYear,
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Normalized ${data['updatedCount'] ?? 0} questions and linked ${data['chainedCount'] ?? 0} chained items.',
            ),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Chain linking failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _linkingChains = false);
    }
  }

  Future<void> _exportJsonV2() async {
    if (_selectedExamType == null || _selectedSubject == null) return;
    setState(() => _exportingJson = true);
    try {
      final pack = await _service.exportPackV2ViaServer(
        examType: _selectedExamType!,
        subject: _selectedSubject!,
        year: _selectedYear,
      );
      if (!mounted) return;
      showDialog(
        context: context,
        builder: (_) => ExportPackV2Dialog(pack: pack),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Export failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _exportingJson = false);
    }
  }

  Future<void> _showRenumberYearDialog() async {
    if (_selectedExamType == null || _selectedSubject == null || _selectedYear == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Select a specific Year first to renumber cleanly.')),
      );
      return;
    }
    String qType = _selectedQuestionType ?? 'MCQ';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('Renumber $_selectedSubject ($_selectedYear)'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Compacts numbering gaps to 1, 2, 3... in current order and atomically updates linked Shared Exhibits (assigned_questions & group_range).',
                style: TextStyle(fontSize: 13),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                value: qType,
                decoration: const InputDecoration(
                  labelText: 'Question Type',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: const [
                  DropdownMenuItem(value: 'MCQ', child: Text('MCQ')),
                  DropdownMenuItem(value: 'Theory', child: Text('Theory')),
                ],
                onChanged: (v) => setDlg(() => qType = v ?? 'MCQ'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Compact 1..N'),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true) return;
    try {
      final updated = await _service.renumberQuestionsViaServer(
        examType: _selectedExamType!,
        subject: _selectedSubject!,
        year: _selectedYear!,
        questionType: qType,
        mode: 'compact',
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Renumbered $updated question(s) and synced chain exhibits.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Renumber failed: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  void _showEditDialog(BuildContext context, {Map<String, dynamic>? initialData}) {
    if (_selectedExamType == null || _selectedSubject == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select an Exam Board and Subject first.'),
        ),
      );
      return;
    }
    showDialog(
      context: context,
      builder: (ctx) => _EditQuestionDialog(
        examType: _selectedExamType!,
        subject: _selectedSubject!,
        data: initialData ?? const {},
        defaultYear: _selectedYear,
        defaultType: _selectedQuestionType,
      ),
    ).then((saved) {
      if (saved == true && _selectedExamType != null && _selectedSubject != null) {
        final keepYear = _selectedYear;
        _fetchYears(_selectedExamType!, _selectedSubject!).then((_) {
          if (keepYear != null && _years.contains(keepYear) && mounted) {
            setState(() => _selectedYear = keepYear);
          }
        });
      }
    });
  }

  void _showBulkUploadDialog(BuildContext context) {
    if (_selectedExamType == null || _selectedSubject == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select an Exam Board and Subject first.'),
        ),
      );
      return;
    }

    showDialog(
      context: context,
      builder: (ctx) => _InlineJsonUploadDialog(
        examType: _selectedExamType!,
        subject: _selectedSubject!,
        defaultYear: _selectedYear,
        defaultType: _selectedQuestionType,
        onUploaded: () {
          if (_selectedExamType != null && _selectedSubject != null) {
            final keepYear = _selectedYear;
            _fetchYears(_selectedExamType!, _selectedSubject!).then((_) {
              if (keepYear != null && _years.contains(keepYear) && mounted) {
                setState(() => _selectedYear = keepYear);
              }
            });
          }
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isEmbeddedPush = widget.examType != null;
    final isMobile = MediaQuery.of(context).size.width < 1100;

    final body = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Header with Title and Actions
        Container(
          color: theme.colorScheme.surface,
          padding: const EdgeInsets.all(16),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 8,
            children: [
              Text(
                isEmbeddedPush
                    ? '${widget.subject} (${widget.examType}${_selectedYear != null ? ' · $_selectedYear' : ''})'
                    : 'Manage Questions & Chained Context',
                style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600),
              ),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (_selectedExamType != null && _selectedSubject != null) ...[
                    OutlinedButton.icon(
                      onPressed: _linkingChains ? null : _runAutoLinkChains,
                      icon: _linkingChains
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.account_tree_outlined, size: 18),
                      label: Text(_linkingChains ? 'Linking...' : 'Auto-Link Chains'),
                    ),
                    if (_selectedYear != null)
                      OutlinedButton.icon(
                        onPressed: _showRenumberYearDialog,
                        icon: const Icon(Icons.format_list_numbered, size: 18),
                        label: const Text('Renumber'),
                      ),
                    OutlinedButton.icon(
                      onPressed: _exportingJson ? null : _exportJsonV2,
                      icon: _exportingJson
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.download_outlined, size: 18),
                      label: const Text('Export JSON v2'),
                    ),
                  ],
                  OutlinedButton.icon(
                    onPressed: () => _showBulkUploadDialog(context),
                    icon: const Icon(Icons.data_object, size: 18),
                    label: const Text('Bulk Upload JSON'),
                  ),
                  FilledButton.icon(
                    onPressed: () => _showEditDialog(context),
                    icon: const Icon(Icons.add, size: 18),
                    label: const Text('Add Question'),
                  ),
                ],
              ),
            ],
          ),
        ),

        // Filters + Search Row
        Container(
          color: theme.colorScheme.surfaceContainerLowest,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    SizedBox(
                      width: isMobile ? 145 : 170,
                      child: _loadingExams
                          ? const LinearProgressIndicator()
                          : DropdownButtonFormField<String>(
                              decoration: const InputDecoration(
                                labelText: 'Exam Board',
                                border: OutlineInputBorder(),
                                isDense: true,
                                contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                              ),
                              value: _examTypes.contains(_selectedExamType) ? _selectedExamType : null,
                              hint: const Text('Select'),
                              items: _examTypes
                                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                                  .toList(),
                              onChanged: (v) {
                                setState(() {
                                  _selectedExamType = v;
                                  _selectedSubject = null;
                                  _selectedYear = null;
                                  _fetchLimit = 250;
                                });
                                if (v != null) _fetchSubjects(v);
                              },
                            ),
                    ),
                    const SizedBox(width: 10),
                    SizedBox(
                      width: isMobile ? 155 : 200,
                      child: _loadingSubjects
                          ? const LinearProgressIndicator()
                          : DropdownButtonFormField<String>(
                              decoration: const InputDecoration(
                                labelText: 'Subject',
                                border: OutlineInputBorder(),
                                isDense: true,
                                contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                              ),
                              value: _subjects.contains(_selectedSubject) ? _selectedSubject : null,
                              hint: const Text('Select'),
                              items: _subjects
                                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                                  .toList(),
                              onChanged: _selectedExamType == null
                                  ? null
                                  : (v) {
                                      setState(() {
                                        _selectedSubject = v;
                                        _selectedYear = null;
                                        _fetchLimit = 250;
                                      });
                                      if (v != null && _selectedExamType != null) {
                                        _fetchYears(_selectedExamType!, v);
                                      }
                                    },
                            ),
                    ),
                    const SizedBox(width: 10),
                    SizedBox(
                      width: isMobile ? 120 : 135,
                      child: _loadingYears
                          ? const LinearProgressIndicator()
                          : DropdownButtonFormField<String?>(
                              decoration: const InputDecoration(
                                labelText: 'Year',
                                border: OutlineInputBorder(),
                                isDense: true,
                                contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                              ),
                              value: _years.contains(_selectedYear) ? _selectedYear : null,
                              hint: const Text('All Years'),
                              items: [
                                const DropdownMenuItem<String?>(value: null, child: Text('All Years')),
                                ..._years.map((e) => DropdownMenuItem<String?>(value: e, child: Text(e))),
                              ],
                              onChanged: _selectedSubject == null
                                  ? null
                                  : (v) => setState(() {
                                        _selectedYear = v;
                                        _fetchLimit = 250;
                                      }),
                            ),
                    ),
                    const SizedBox(width: 10),
                    SizedBox(
                      width: isMobile ? 120 : 135,
                      child: DropdownButtonFormField<String?>(
                        decoration: const InputDecoration(
                          labelText: 'Type',
                          border: OutlineInputBorder(),
                          isDense: true,
                          contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                        ),
                        value: _selectedQuestionType,
                        hint: const Text('All Types'),
                        items: [
                          const DropdownMenuItem<String?>(value: null, child: Text('All Types')),
                          ..._questionTypes.map((e) => DropdownMenuItem<String?>(value: e, child: Text(e))),
                        ],
                        onChanged: (v) => setState(() {
                          _selectedQuestionType = v;
                          _fetchLimit = 250;
                        }),
                      ),
                    ),
                    const SizedBox(width: 10),
                    SizedBox(
                      width: isMobile ? 190 : 250,
                      child: TextField(
                        decoration: const InputDecoration(
                          prefixIcon: Icon(Icons.search, size: 18),
                          hintText: 'Search Q#, text, or topic...',
                          border: OutlineInputBorder(),
                          isDense: true,
                          contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                        ),
                        onChanged: (v) => setState(() => _searchQuery = v.trim()),
                      ),
                    ),
                  ],
                ),
              ),
              if (_selectedExamType != null && _selectedSubject != null && _currentTabIndex == 0) ...[
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      const Text(
                        'Context Filter: ',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(width: 6),
                      ...[
                        ('all', 'All Questions'),
                        ('chained', 'Chained / Grouped'),
                        ('diagram', 'Has Diagram'),
                        ('instruction', 'Table / Instruction'),
                        ('ai_resolved', 'AI-Resolved'),
                        ('pinned', 'Pinned Key'),
                        ('unanswered', 'Unresolved'),
                      ].map((entry) {
                        final selected = _contextFilter == entry.$1;
                        return Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: FilterChip(
                            visualDensity: VisualDensity.compact,
                            selected: selected,
                            label: Text(entry.$2, style: const TextStyle(fontSize: 12)),
                            onSelected: (_) => setState(() => _contextFilter = entry.$1),
                          ),
                        );
                      }),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),

        // Questions vs Shared Exhibits Segmented Switch + Chain Grouping Toggle
        if (_selectedExamType != null && _selectedSubject != null)
          Container(
            color: theme.colorScheme.surface,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Wrap(
              spacing: 12,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              alignment: WrapAlignment.spaceBetween,
              children: [
                SegmentedButton<int>(
                  segments: const [
                    ButtonSegment<int>(
                      value: 0,
                      icon: Icon(Icons.quiz),
                      label: Text('Questions'),
                    ),
                    ButtonSegment<int>(
                      value: 1,
                      icon: Icon(Icons.account_tree_outlined),
                      label: Text('Shared Passages, Diagrams & Tables'),
                    ),
                  ],
                  selected: {_currentTabIndex},
                  onSelectionChanged: (Set<int> newSelection) {
                    setState(() {
                      _currentTabIndex = newSelection.first;
                    });
                  },
                ),
                if (_currentTabIndex == 0)
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment<bool>(
                        value: true,
                        icon: Icon(Icons.workspaces_outline, size: 16),
                        label: Text('Group Chains'),
                      ),
                      ButtonSegment<bool>(
                        value: false,
                        icon: Icon(Icons.view_list, size: 16),
                        label: Text('Flat List'),
                      ),
                    ],
                    selected: {_groupByChain},
                    onSelectionChanged: (s) => setState(() => _groupByChain = s.first),
                  ),
              ],
            ),
          ),

        // Content Area
        Expanded(
          child: _selectedExamType != null && _selectedSubject != null
              ? (_currentTabIndex == 0
                    ? _QuestionsList(
                        examType: _selectedExamType!,
                        subject: _selectedSubject!,
                        year: _selectedYear,
                        questionType: _selectedQuestionType,
                        searchQuery: _searchQuery,
                        contextFilter: _contextFilter,
                        fetchLimit: _fetchLimit,
                        groupByChain: _groupByChain,
                        subjectMeta: _subjectMeta,
                        availableYears: _years,
                        availableExamTypes: _examTypes,
                        onLoadMore: () => setState(() => _fetchLimit += 250),
                        onAddInChain: (stimId, year, nextQNum) => _showEditDialog(
                          context,
                          initialData: {
                            'stimulus_id': stimId,
                            'year': year,
                            'question_number': nextQNum,
                          },
                        ),
                        onMutated: () {
                          final keepYear = _selectedYear;
                          _fetchYears(_selectedExamType!, _selectedSubject!).then((_) {
                            if (keepYear != null && _years.contains(keepYear) && mounted) {
                              setState(() => _selectedYear = keepYear);
                            }
                          });
                        },
                      )
                    : PassagesList(
                        examType: _selectedExamType!,
                        subject: _selectedSubject!,
                        year: _selectedYear,
                      ))
              : Center(
                  child: Text(
                    'Select an Exam Board and Subject to manage questions & chained exhibits.',
                    style: TextStyle(color: Colors.grey[600]),
                  ),
                ),
        ),
      ],
    );

    if (isEmbeddedPush) {
      return Scaffold(
        appBar: AppBar(title: Text('${widget.subject} — ${widget.examType}')),
        body: body,
      );
    }
    return body;
  }
}

// ============= Unified Inline JSON Upload Dialog (Server Normalizer + Chain Preview) =============

class _InlineJsonUploadDialog extends StatefulWidget {
  final String examType;
  final String subject;
  final String? defaultYear;
  final String? defaultType;
  final VoidCallback onUploaded;

  const _InlineJsonUploadDialog({
    required this.examType,
    required this.subject,
    this.defaultYear,
    this.defaultType,
    required this.onUploaded,
  });

  @override
  State<_InlineJsonUploadDialog> createState() => _InlineJsonUploadDialogState();
}

class _InlineJsonUploadDialogState extends State<_InlineJsonUploadDialog> {
  final _jsonController = TextEditingController();
  late TextEditingController _yearController;
  late String _type;
  bool _busy = false;
  String? _status;
  bool _isError = false;
  Map<String, dynamic>? _preview;

  @override
  void initState() {
    super.initState();
    _yearController = TextEditingController(text: widget.defaultYear ?? '');
    _type = widget.defaultType ?? 'MCQ';
  }

  @override
  void dispose() {
    _jsonController.dispose();
    _yearController.dispose();
    super.dispose();
  }

  Future<void> _submit({required bool previewOnly}) async {
    final text = _jsonController.text.trim();
    if (text.isEmpty) {
      setState(() {
        _isError = true;
        _status = 'Paste a JSON array of questions first.';
      });
      return;
    }

    dynamic decoded;
    try {
      decoded = jsonDecode(text);
    } catch (e) {
      setState(() {
        _isError = true;
        _status = 'Invalid JSON syntax: $e';
      });
      return;
    }

    final list = decoded is List
        ? decoded
        : (decoded is Map && decoded['questions'] is List)
            ? decoded['questions'] as List
            : null;
    final stimuliList = (decoded is Map && decoded['stimuli'] is List)
        ? decoded['stimuli'] as List
        : null;
    final packMetaYear = (decoded is Map && decoded['pack_meta'] is Map)
        ? (decoded['pack_meta'] as Map)['year']?.toString()
        : null;
    if (list == null || list.isEmpty) {
      setState(() {
        _isError = true;
        _status = 'JSON must be a non-empty question array or a v2.0 envelope { stimuli: [...], questions: [...] }.';
      });
      return;
    }

    setState(() {
      _busy = true;
      _isError = false;
      _status = previewOnly
          ? 'Validating JSON v2.0 schema & detecting multi-question chains...'
          : 'Normalizing, re-hosting images & publishing to Firestore...';
    });

    try {
      final callable = FirebaseFunctions.instance.httpsCallable(
        'ingestExamPdf',
        options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
      );
      final effectiveYear = _yearController.text.trim().isNotEmpty
          ? _yearController.text.trim()
          : (packMetaYear != null && packMetaYear.trim().isNotEmpty ? packMetaYear.trim() : null);
      final res = await callable.call({
        'raw_questions': list,
        if (stimuliList != null && stimuliList.isNotEmpty) 'raw_stimuli': stimuliList,
        'exam_type': widget.examType,
        'subject': widget.subject,
        'year': effectiveYear,
        'question_type': _type,
        'preview_only': previewOnly,
        'rehost_images': !previewOnly,
        'source_label': stimuliList != null ? 'JSON v2.0 Pack Import' : 'Inline JSON Paste',
      });

      final data = Map<String, dynamic>.from(res.data as Map);
      if (previewOnly) {
        setState(() {
          _preview = data;
          _status =
              'Validated ${data['count']} questions (${data['chainedQuestionCount'] ?? 0} chained across ${data['stimuliCount'] ?? 0} shared exhibits). Ready to publish!';
        });
      } else {
        widget.onUploaded();
        if (mounted) {
          Navigator.pop(context);
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                'Published ${data['count']} questions (${data['createdCount'] ?? data['count']} new, ${data['updatedCount'] ?? 0} updated).',
              ),
              backgroundColor: Colors.green,
            ),
          );
        }
      }
    } on FirebaseFunctionsException catch (e) {
      setState(() {
        _isError = true;
        _status = e.message ?? 'Validation failed.';
      });
    } catch (e) {
      setState(() {
        _isError = true;
        _status = 'Error: $e';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 760, maxHeight: 720),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Bulk Upload JSON v2.0 — ${widget.examType} · ${widget.subject}',
                    style: const TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
                  ),
                ),
                TextButton.icon(
                  onPressed: () {
                    Clipboard.setData(const ClipboardData(text: kAkekoExamPackV2Template));
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Copied JSON v2.0 template to clipboard.')),
                    );
                  },
                  icon: const Icon(Icons.copy, size: 16),
                  label: const Text('Copy v2 Template'),
                ),
                OutlinedButton.icon(
                  onPressed: _busy
                      ? null
                      : () async {
                          final picked = await FilePicker.platform.pickFiles(
                            type: FileType.custom,
                            allowedExtensions: ['json'],
                            withData: true,
                          );
                          final bytes = picked?.files.single.bytes;
                          if (bytes != null) {
                            setState(() {
                              _jsonController.text = utf8.decode(bytes);
                              _status = 'Loaded ${picked!.files.single.name}. Click "Validate & Detect Chains".';
                              _isError = false;
                            });
                          }
                        },
                  icon: const Icon(Icons.upload_file, size: 16),
                  label: const Text('Load .json File'),
                ),
              ],
            ),
            const SizedBox(height: 6),
            const Text(
              'Supports Akeko+ JSON v2.0 ({ pack_meta, stimuli[], questions[] }) as well as flat question arrays & scraper JSON. No correct_answer required — AI grades in context.',
              style: TextStyle(fontSize: 12, color: Colors.grey),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _yearController,
                    decoration: const InputDecoration(
                      labelText: 'Override Year (Optional)',
                      hintText: 'e.g., 2024',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    value: _type,
                    decoration: const InputDecoration(
                      labelText: 'Default Type',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    items: const [
                      DropdownMenuItem(value: 'MCQ', child: Text('MCQ')),
                      DropdownMenuItem(value: 'Theory', child: Text('Theory')),
                    ],
                    onChanged: (v) => setState(() => _type = v ?? 'MCQ'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Expanded(
              child: TextField(
                controller: _jsonController,
                maxLines: null,
                expands: true,
                textAlignVertical: TextAlignVertical.top,
                style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                decoration: const InputDecoration(
                  hintText: '[\n  {\n    "question_number": 1,\n    "question_text": "...",\n    "options": ["...", "..."]\n  }\n]',
                  border: OutlineInputBorder(),
                ),
              ),
            ),
            if (_status != null) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: _isError ? Colors.red.shade50 : Colors.green.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: _isError ? Colors.red.shade200 : Colors.green.shade200,
                  ),
                ),
                child: Text(
                  _status!,
                  style: TextStyle(
                    fontSize: 12,
                    color: _isError ? Colors.red.shade900 : Colors.green.shade900,
                  ),
                ),
              ),
            ],
            if (_preview != null && (_preview!['warnings'] as List?)?.isNotEmpty == true) ...[
              const SizedBox(height: 8),
              Text(
                'Warnings: ${((_preview!['warnings'] as List).take(3)).join(' | ')}',
                style: TextStyle(fontSize: 11, color: Colors.orange.shade900),
              ),
            ],
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _busy ? null : () => Navigator.pop(context),
                  child: const Text('Cancel'),
                ),
                const SizedBox(width: 8),
                OutlinedButton.icon(
                  onPressed: _busy ? null : () => _submit(previewOnly: true),
                  icon: const Icon(Icons.preview_outlined, size: 18),
                  label: const Text('Validate & Detect Chains'),
                ),
                const SizedBox(width: 8),
                FilledButton.icon(
                  onPressed: _busy ? null : () => _submit(previewOnly: false),
                  icon: _busy
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.publish, size: 18),
                  label: const Text('Upload & Publish'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

// ============= Paginated & Filterable Questions List =============

class _QuestionsList extends StatefulWidget {
  final String examType;
  final String subject;
  final String? year;
  final String? questionType;
  final String searchQuery;
  final String contextFilter;
  final int fetchLimit;
  final bool groupByChain;
  final Map<String, dynamic>? subjectMeta;
  final List<String> availableYears;
  final List<String> availableExamTypes;
  final VoidCallback onLoadMore;
  final void Function(String stimulusId, String year, int nextQNum) onAddInChain;
  final VoidCallback onMutated;

  const _QuestionsList({
    required this.examType,
    required this.subject,
    this.year,
    this.questionType,
    required this.searchQuery,
    required this.contextFilter,
    required this.fetchLimit,
    required this.groupByChain,
    this.subjectMeta,
    this.availableYears = const [],
    this.availableExamTypes = const [],
    required this.onLoadMore,
    required this.onAddInChain,
    required this.onMutated,
  });

  @override
  State<_QuestionsList> createState() => _QuestionsListState();
}

class _QuestionsListState extends State<_QuestionsList> {
  final _service = ExamPrepService();
  late Stream<QuerySnapshot<Map<String, dynamic>>> _stream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _stimuliStream;
  final Set<String> _selectedIds = <String>{};
  bool _bulkBusy = false;

  @override
  void initState() {
    super.initState();
    _stream = _buildStream();
    _stimuliStream = _buildStimuliStream();
  }

  @override
  void didUpdateWidget(covariant _QuestionsList oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Only re-subscribe to Firestore when query parameters actually change!
    if (oldWidget.examType != widget.examType ||
        oldWidget.subject != widget.subject) {
      _stimuliStream = _buildStimuliStream();
    }
    if (oldWidget.examType != widget.examType ||
        oldWidget.subject != widget.subject ||
        oldWidget.year != widget.year ||
        oldWidget.questionType != widget.questionType ||
        oldWidget.fetchLimit != widget.fetchLimit) {
      _selectedIds.clear();
      _stream = _buildStream();
    }
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> _buildStimuliStream() {
    return FirebaseFirestore.instance
        .collection('past_questions')
        .doc(widget.examType)
        .collection(widget.subject)
        .doc('stimuli')
        .collection('items')
        .snapshots();
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> _buildStream() {
    Query<Map<String, dynamic>> query = FirebaseFirestore.instance
        .collection('past_questions')
        .doc(widget.examType)
        .collection(widget.subject);

    final hasYear = widget.year != null && widget.year!.isNotEmpty;
    final hasType = widget.questionType != null && widget.questionType!.isNotEmpty;

    if (hasYear) {
      query = query.where('year', isEqualTo: widget.year);
    }

    if (hasType) {
      query = query.where('type', isEqualTo: widget.questionType);
    }

    // Order by question_number when no equality filters require a missing composite index,
    // or use a high cap when a single year is selected (papers are typically <=120 Qs).
    if (!hasYear && !hasType) {
      return query.orderBy('question_number', descending: false).limit(widget.fetchLimit).snapshots();
    }
    return query.limit(hasYear ? 500 : widget.fetchLimit).snapshots();
  }

  int? _expectedBankTotal() {
    final meta = widget.subjectMeta;
    if (meta == null) return null;
    if (widget.year != null && widget.year!.isNotEmpty) {
      final yc = meta['yearCounts'];
      if (yc is Map && yc[widget.year] is num) {
        return (yc[widget.year] as num).toInt();
      }
      return null;
    }
    if (widget.questionType == 'MCQ') return (meta['mcqCount'] as num?)?.toInt();
    if (widget.questionType == 'Theory') return (meta['theoryCount'] as num?)?.toInt();
    return (meta['totalCount'] as num?)?.toInt();
  }

  Future<void> _bulkDeleteSelected() async {
    if (_selectedIds.isEmpty) return;
    final count = _selectedIds.length;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete $count Selected Question(s)?'),
        content: Text(
          'This will permanently delete $count selected question(s), unlink any shared exhibits, and update subject counts.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete Selected'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _bulkBusy = true);
    try {
      final deleted = await _service.deleteQuestionsViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: _selectedIds.toList(),
      );
      if (mounted) {
        setState(() => _selectedIds.clear());
        widget.onMutated();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Deleted $deleted question(s) cleanly.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Bulk delete failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkMoveYear() async {
    if (_selectedIds.isEmpty) return;
    final yearCtrl = TextEditingController();
    final newYear = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Move ${_selectedIds.length} Question(s) to Year'),
        content: TextField(
          controller: yearCtrl,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(
            labelText: 'Target Year (e.g. 2024)',
            hintText: widget.availableYears.isNotEmpty ? widget.availableYears.first : '2024',
            border: const OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, yearCtrl.text.trim()),
            child: const Text('Move Year'),
          ),
        ],
      ),
    );
    yearCtrl.dispose();
    if (newYear == null || newYear.isEmpty) return;

    setState(() => _bulkBusy = true);
    try {
      final updated = await _service.bulkUpdateQuestionsViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: _selectedIds.toList(),
        patch: {'year': newYear},
      );
      if (mounted) {
        setState(() => _selectedIds.clear());
        widget.onMutated();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Moved $updated question(s) to $newYear.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Bulk move failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkSetTopicDifficulty() async {
    if (_selectedIds.isEmpty) return;
    final topicCtrl = TextEditingController();
    String selectedDiff = '__unchanged__';
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          title: Text('Update ${_selectedIds.length} Question(s)'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: topicCtrl,
                decoration: const InputDecoration(
                  labelText: 'Curriculum Topic (leave blank to keep existing)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                value: selectedDiff,
                decoration: const InputDecoration(
                  labelText: 'Difficulty',
                  border: OutlineInputBorder(),
                ),
                items: const [
                  DropdownMenuItem(value: '__unchanged__', child: Text('Keep Existing')),
                  DropdownMenuItem(value: '', child: Text('Auto / Unset')),
                  DropdownMenuItem(value: 'easy', child: Text('Easy')),
                  DropdownMenuItem(value: 'medium', child: Text('Medium')),
                  DropdownMenuItem(value: 'hard', child: Text('Hard')),
                ],
                onChanged: (v) => setDlgState(() => selectedDiff = v ?? '__unchanged__'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: () {
                final patch = <String, dynamic>{};
                if (topicCtrl.text.trim().isNotEmpty) {
                  patch['topic'] = topicCtrl.text.trim();
                }
                if (selectedDiff != '__unchanged__') {
                  patch['difficulty'] = selectedDiff;
                }
                Navigator.pop(ctx, patch);
              },
              child: const Text('Apply'),
            ),
          ],
        ),
      ),
    );
    topicCtrl.dispose();
    if (result == null || result.isEmpty) return;

    setState(() => _bulkBusy = true);
    try {
      final updated = await _service.bulkUpdateQuestionsViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: _selectedIds.toList(),
        patch: result,
      );
      if (mounted) {
        setState(() => _selectedIds.clear());
        widget.onMutated();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Updated $updated question(s).'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Bulk update failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkLinkChain(List<Map<String, dynamic>> existingStimuli) async {
    if (_selectedIds.isEmpty) return;
    final res = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => LinkToChainDialog(
        examType: widget.examType,
        subject: widget.subject,
        defaultYear: widget.year,
        selectedDocIds: _selectedIds.toList(),
        existingStimuli: existingStimuli,
      ),
    );
    if (res != null && mounted) {
      setState(() => _selectedIds.clear());
      widget.onMutated();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Linked ${res['linkedCount'] ?? 0} question(s) into shared chain.'),
          backgroundColor: Colors.green,
        ),
      );
    }
  }

  Future<void> _bulkUnlinkChain([List<String>? customIds]) async {
    final ids = customIds ?? _selectedIds.toList();
    if (ids.isEmpty) return;
    setState(() => _bulkBusy = true);
    try {
      final count = await _service.unlinkChainViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: ids,
      );
      if (mounted) {
        if (customIds == null) setState(() => _selectedIds.clear());
        widget.onMutated();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unlinked $count question(s) from shared chain.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unlink failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkAiVerify(List<String> ids, {bool forceRefresh = false}) async {
    if (ids.isEmpty) return;
    setState(() => _bulkBusy = true);
    try {
      final res = await _service.batchAiVerifyViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: ids.take(25).toList(),
        forceRefresh: forceRefresh,
      );
      if (!mounted) return;
      final resolved = res['resolvedByAiCount'] ?? 0;
      final total = res['verifiedCount'] ?? 0;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('AI verified $total MCQ(s) ($resolved newly resolved in context).'),
          backgroundColor: Colors.teal,
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('AI Verify failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkClearAiCache() async {
    if (_selectedIds.isEmpty) return;
    setState(() => _bulkBusy = true);
    try {
      final cleared = await _service.clearAiCacheViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: _selectedIds.toList(),
      );
      if (mounted) {
        setState(() => _selectedIds.clear());
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Cleared AI cache on $cleared question(s).')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Clear cache failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkExportSelected() async {
    if (_selectedIds.isEmpty) return;
    setState(() => _bulkBusy = true);
    try {
      final pack = await _service.exportPackV2ViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docIds: _selectedIds.toList(),
      );
      if (!mounted) return;
      showDialog(context: context, builder: (_) => ExportPackV2Dialog(pack: pack));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Export failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _bulkMoveSubject() async {
    if (_selectedIds.isEmpty) return;
    String targetBoard = widget.examType;
    final targetSubCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: Text('Move ${_selectedIds.length} Question(s) to Another Subject'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                value: widget.availableExamTypes.contains(targetBoard) ? targetBoard : null,
                decoration: const InputDecoration(
                  labelText: 'Target Exam Board',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: widget.availableExamTypes
                    .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                    .toList(),
                onChanged: (v) => setDlg(() => targetBoard = v ?? widget.examType),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: targetSubCtrl,
                decoration: const InputDecoration(
                  labelText: 'Target Subject Name *',
                  hintText: 'e.g., Use of English',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Move'),
            ),
          ],
        ),
      ),
    );
    final targetSub = targetSubCtrl.text.trim();
    targetSubCtrl.dispose();
    if (ok != true || targetSub.isEmpty) return;

    setState(() => _bulkBusy = true);
    try {
      final moved = await _service.moveQuestionsSubjectViaServer(
        examType: widget.examType,
        subject: widget.subject,
        targetExamType: targetBoard,
        targetSubject: targetSub,
        docIds: _selectedIds.toList(),
      );
      if (mounted) {
        setState(() => _selectedIds.clear());
        widget.onMutated();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Moved $moved question(s) to $targetBoard · $targetSub.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Move failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  Future<void> _reorderChainMember(
    String stimId,
    List<QueryDocumentSnapshot<Map<String, dynamic>>> members,
    int oldIdx,
    int newIdx,
  ) async {
    if (newIdx < 0 || newIdx >= members.length) return;
    final ids = members.map((m) => m.id).toList();
    final item = ids.removeAt(oldIdx);
    ids.insert(newIdx, item);
    try {
      await _service.reorderChainViaServer(
        examType: widget.examType,
        subject: widget.subject,
        stimulusId: stimId,
        orderedDocIds: ids,
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Reorder failed: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _stimuliStream,
      builder: (context, stimSnap) {
        final stimuliList = (stimSnap.data?.docs ?? [])
            .map((d) => <String, dynamic>{'id': d.id, ...d.data()})
            .toList();
        final stimuliById = <String, Map<String, dynamic>>{
          for (final s in stimuliList) s['id'].toString(): s,
        };

        return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: _stream,
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return Center(child: Text('Error: ${snapshot.error}'));
            }

            if (snapshot.connectionState == ConnectionState.waiting && !snapshot.hasData) {
              return const Center(child: CircularProgressIndicator());
            }

            final rawDocs = (snapshot.data?.docs ?? [])
                .where((d) => d.id != 'passages' && d.id != 'stimuli' && !d.id.startsWith('_'))
                .toList();

            if (rawDocs.isEmpty) {
              return const Center(
                child: Text('No questions found. Upload past questions or click Add Question.'),
              );
            }

            // Sort by year descending, then question_number ascending
            rawDocs.sort((a, b) {
              final aData = a.data();
              final bData = b.data();
              final aYear = (aData['year'] ?? '').toString();
              final bYear = (bData['year'] ?? '').toString();
              if (widget.year == null && aYear != bYear) {
                return bYear.compareTo(aYear);
              }
              final aNum = int.tryParse((aData['question_number'] ?? 0).toString()) ?? 0;
              final bNum = int.tryParse((bData['question_number'] ?? 0).toString()) ?? 0;
              return aNum.compareTo(bNum);
            });

            // Build siblings lookup per stimulus_id for AI Context Inspector
            final siblingsByStim = <String, List<Map<String, dynamic>>>{};
            for (final doc in rawDocs) {
              final d = doc.data();
              final sid = (d['stimulus_id'] ?? d['passage_id'] ?? '').toString().trim();
              if (sid.isNotEmpty) {
                siblingsByStim.putIfAbsent(sid, () => []).add({'_id': doc.id, ...d});
              }
            }

            // Apply search & context filter locally without touching Firestore!
            final qLower = widget.searchQuery.toLowerCase();
            final filteredDocs = rawDocs.where((doc) {
              final d = doc.data();
              final sid = (d['stimulus_id'] ?? d['passage_id'] ?? '').toString().trim();
              final st = sid.isNotEmpty ? stimuliById[sid] : null;
              final cf = widget.contextFilter;
              if (cf == 'chained') {
                if (sid.isEmpty) return false;
              } else if (cf == 'diagram') {
                final hasImg = (d['media_url'] ?? d['image_url'] ?? st?['media_url'] ?? '')
                    .toString()
                    .trim()
                    .isNotEmpty;
                if (!hasImg) return false;
              } else if (cf == 'instruction') {
                final hasInst = (d['instruction'] ?? d['context'] ?? st?['instruction'] ?? '')
                    .toString()
                    .trim()
                    .isNotEmpty;
                if (!hasInst) return false;
              } else if (cf == 'ai_resolved') {
                final hasAi = (d['ai_resolved_answer'] ?? '').toString().trim().isNotEmpty;
                if (!hasAi) return false;
              } else if (cf == 'pinned') {
                final hasPinned = (d['correct_answer'] ?? '').toString().trim().isNotEmpty;
                if (!hasPinned) return false;
              } else if (cf == 'unanswered') {
                final hasAny =
                    (d['correct_answer'] ?? d['ai_resolved_answer'] ?? '').toString().trim().isNotEmpty;
                if (hasAny) return false;
              }

              if (qLower.isNotEmpty) {
                final qNumStr = 'q${d['question_number'] ?? ''}';
                final text = (d['question_text'] ?? d['question'] ?? '').toString().toLowerCase();
                final topic = (d['topic'] ?? d['ai_topic'] ?? '').toString().toLowerCase();
                final inst = (d['instruction'] ?? st?['instruction'] ?? '').toString().toLowerCase();
                final stTitle = (st?['title'] ?? d['stimulus_title'] ?? '').toString().toLowerCase();
                if (!qNumStr.contains(qLower) &&
                    !text.contains(qLower) &&
                    !topic.contains(qLower) &&
                    !inst.contains(qLower) &&
                    !stTitle.contains(qLower)) {
                  return false;
                }
              }
              return true;
            }).toList();

            final hasMoreInDb =
                (widget.year == null || widget.year!.isEmpty) &&
                (snapshot.data?.docs.length ?? 0) >= widget.fetchLimit;
            final bankTotal = _expectedBankTotal();
            final visibleIds = filteredDocs.map((d) => d.id).toSet();
            final allVisibleSelected =
                visibleIds.isNotEmpty && visibleIds.every(_selectedIds.contains);

            // Build display items: either Grouped Chain blocks or flat individual cards
            final displayEntries = <Map<String, dynamic>>[];
            if (widget.groupByChain) {
              final seenChains = <String>{};
              for (final doc in filteredDocs) {
                final d = doc.data();
                final sid = (d['stimulus_id'] ?? d['passage_id'] ?? '').toString().trim();
                final yr = (d['year'] ?? '').toString();
                if (sid.isNotEmpty) {
                  final chainKey = '$yr::$sid';
                  if (seenChains.contains(chainKey)) continue;
                  seenChains.add(chainKey);
                  final members = filteredDocs.where((m) {
                    final md = m.data();
                    final mSid = (md['stimulus_id'] ?? md['passage_id'] ?? '').toString().trim();
                    return mSid == sid && (md['year'] ?? '').toString() == yr;
                  }).toList()
                    ..sort((a, b) {
                      final ga = (a.data()['group_order'] as num?)?.toInt() ??
                          (int.tryParse((a.data()['question_number'] ?? 0).toString()) ?? 0);
                      final gb = (b.data()['group_order'] as num?)?.toInt() ??
                          (int.tryParse((b.data()['question_number'] ?? 0).toString()) ?? 0);
                      return ga.compareTo(gb);
                    });
                  displayEntries.add({
                    'kind': 'chain',
                    'stimulusId': sid,
                    'stimulus': stimuliById[sid],
                    'year': yr,
                    'members': members,
                  });
                } else {
                  displayEntries.add({'kind': 'single', 'doc': doc});
                }
              }
            } else {
              for (final doc in filteredDocs) {
                displayEntries.add({'kind': 'single', 'doc': doc});
              }
            }

            return Column(
              children: [
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  color: _selectedIds.isNotEmpty
                      ? theme.colorScheme.primaryContainer.withValues(alpha: 0.45)
                      : theme.colorScheme.surfaceContainerLowest,
                  child: Wrap(
                    spacing: 10,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    alignment: WrapAlignment.spaceBetween,
                    children: [
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Checkbox(
                            value: allVisibleSelected,
                            onChanged: _bulkBusy || visibleIds.isEmpty
                                ? null
                                : (checked) {
                                    setState(() {
                                      if (checked == true) {
                                        _selectedIds.addAll(visibleIds);
                                      } else {
                                        _selectedIds.removeAll(visibleIds);
                                      }
                                    });
                                  },
                          ),
                          Text(
                            _selectedIds.isNotEmpty
                                ? '${_selectedIds.length} selected'
                                : 'Showing ${filteredDocs.length} matching in ${rawDocs.length} loaded'
                                    '${bankTotal != null ? ' (Bank total: $bankTotal)' : ''}'
                                    '${hasMoreInDb ? ' — Select a Year or Load More' : ''}',
                            style: theme.textTheme.bodySmall,
                          ),
                        ],
                      ),
                      if (_selectedIds.isNotEmpty)
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            FilledButton.tonalIcon(
                              onPressed: _bulkBusy ? null : () => _bulkLinkChain(stimuliList),
                              icon: const Icon(Icons.account_tree_outlined, size: 16),
                              label: const Text('Link Chain'),
                            ),
                            OutlinedButton.icon(
                              onPressed: _bulkBusy ? null : () => _bulkUnlinkChain(),
                              icon: const Icon(Icons.link_off, size: 16),
                              label: const Text('Unlink'),
                            ),
                            OutlinedButton.icon(
                              onPressed: _bulkBusy
                                  ? null
                                  : () => _bulkAiVerify(_selectedIds.toList()),
                              icon: const Icon(Icons.psychology_outlined, size: 16),
                              label: const Text('AI Verify'),
                            ),
                            PopupMenuButton<String>(
                              enabled: !_bulkBusy,
                              tooltip: 'More bulk actions',
                              onSelected: (act) {
                                switch (act) {
                                  case 'move_year':
                                    _bulkMoveYear();
                                    break;
                                  case 'topic_diff':
                                    _bulkSetTopicDifficulty();
                                    break;
                                  case 'move_subject':
                                    _bulkMoveSubject();
                                    break;
                                  case 'clear_ai':
                                    _bulkClearAiCache();
                                    break;
                                  case 'export_json':
                                    _bulkExportSelected();
                                    break;
                                  case 'delete':
                                    _bulkDeleteSelected();
                                    break;
                                }
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(value: 'move_year', child: Text('Move to Year...')),
                                PopupMenuItem(value: 'topic_diff', child: Text('Set Topic / Difficulty...')),
                                PopupMenuItem(value: 'move_subject', child: Text('Move to Subject / Board...')),
                                PopupMenuItem(value: 'clear_ai', child: Text('Clear Cached AI Answers')),
                                PopupMenuItem(value: 'export_json', child: Text('Export Selected (JSON v2)')),
                                PopupMenuDivider(),
                                PopupMenuItem(
                                  value: 'delete',
                                  child: Text('Delete Selected', style: TextStyle(color: Colors.red)),
                                ),
                              ],
                              child: const Chip(
                                avatar: Icon(Icons.more_horiz, size: 16),
                                label: Text('More Actions'),
                              ),
                            ),
                            TextButton(
                              onPressed: _bulkBusy
                                  ? null
                                  : () => setState(() => _selectedIds.clear()),
                              child: const Text('Clear'),
                            ),
                          ],
                        )
                      else if (hasMoreInDb)
                        TextButton.icon(
                          onPressed: widget.onLoadMore,
                          icon: const Icon(Icons.download, size: 16),
                          label: const Text('Load 250 More'),
                        ),
                    ],
                  ),
                ),
                Expanded(
                  child: ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: displayEntries.length + (hasMoreInDb ? 1 : 0),
                    itemBuilder: (context, index) {
                      if (index == displayEntries.length) {
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          child: Center(
                            child: OutlinedButton.icon(
                              onPressed: widget.onLoadMore,
                              icon: const Icon(Icons.expand_more),
                              label: const Text('Load 250 More Questions'),
                            ),
                          ),
                        );
                      }
                      final entry = displayEntries[index];
                      if (entry['kind'] == 'chain') {
                        final stimId = entry['stimulusId'] as String;
                        final st = entry['stimulus'] as Map<String, dynamic>?;
                        final yr = entry['year'] as String;
                        final members =
                            entry['members'] as List<QueryDocumentSnapshot<Map<String, dynamic>>>;
                        return _buildChainContainerCard(
                          theme: theme,
                          stimulusId: stimId,
                          stimulus: st,
                          year: yr,
                          members: members,
                          siblingsByStim: siblingsByStim,
                        );
                      }

                      final doc = entry['doc'] as QueryDocumentSnapshot<Map<String, dynamic>>;
                      final d = doc.data();
                      final sid = (d['stimulus_id'] ?? d['passage_id'] ?? '').toString().trim();
                      return _QuestionCard(
                        docId: doc.id,
                        examType: widget.examType,
                        subject: widget.subject,
                        data: d,
                        stimulus: sid.isNotEmpty ? stimuliById[sid] : null,
                        allChainSiblings: sid.isNotEmpty ? (siblingsByStim[sid] ?? const []) : const [],
                        selected: _selectedIds.contains(doc.id),
                        onToggleSelect: (val) {
                          setState(() {
                            if (val) {
                              _selectedIds.add(doc.id);
                            } else {
                              _selectedIds.remove(doc.id);
                            }
                          });
                        },
                        onMutated: widget.onMutated,
                      );
                    },
                  ),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Widget _buildChainContainerCard({
    required ThemeData theme,
    required String stimulusId,
    required Map<String, dynamic>? stimulus,
    required String year,
    required List<QueryDocumentSnapshot<Map<String, dynamic>>> members,
    required Map<String, List<Map<String, dynamic>>> siblingsByStim,
  }) {
    final title = (stimulus?['title'] ?? members.first.data()['stimulus_title'] ?? 'Chained Exhibit').toString();
    final stimType = (stimulus?['stimulus_type'] ?? members.first.data()['stimulus_type'] ?? 'chain')
        .toString()
        .toUpperCase();
    final chainMode = (stimulus?['chain_mode'] ?? members.first.data()['chain_mode'] ?? 'shared_exhibit')
        .toString();
    final mediaUrl = (stimulus?['media_url'] ?? members.first.data()['media_url'] ?? '').toString().trim();
    final instruction = (stimulus?['instruction'] ?? '').toString().trim();
    final passage = (stimulus?['content_markdown'] ?? stimulus?['passage'] ?? '').toString().trim();
    final maxQNum = members.fold<int>(
      0,
      (prev, m) => (int.tryParse((m.data()['question_number'] ?? 0).toString()) ?? 0) > prev
          ? (int.tryParse((m.data()['question_number'] ?? 0).toString()) ?? 0)
          : prev,
    );

    return Container(
      margin: const EdgeInsets.only(bottom: 18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: theme.colorScheme.primary.withValues(alpha: 0.35),
          width: 1.4,
        ),
        color: theme.colorScheme.primaryContainer.withValues(alpha: 0.08),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Chain Exhibit Header
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: theme.colorScheme.primaryContainer.withValues(alpha: 0.28),
              borderRadius: const BorderRadius.vertical(top: Radius.circular(11)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  alignment: WrapAlignment.spaceBetween,
                  children: [
                    Wrap(
                      spacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Icon(Icons.account_tree_outlined, size: 18, color: theme.colorScheme.primary),
                        Text(
                          title,
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                        ),
                        Chip(
                          visualDensity: VisualDensity.compact,
                          label: Text('$stimType · ${members.length} Qs', style: const TextStyle(fontSize: 11)),
                        ),
                        Chip(
                          visualDensity: VisualDensity.compact,
                          label: Text(chainMode.replaceAll('_', ' '), style: const TextStyle(fontSize: 11)),
                        ),
                      ],
                    ),
                    Wrap(
                      spacing: 6,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _bulkBusy
                              ? null
                              : () => _bulkAiVerify(members.map((m) => m.id).toList()),
                          icon: const Icon(Icons.psychology_outlined, size: 15),
                          label: const Text('AI Verify Chain', style: TextStyle(fontSize: 12)),
                        ),
                        FilledButton.tonalIcon(
                          onPressed: () => widget.onAddInChain(stimulusId, year, maxQNum + 1),
                          icon: const Icon(Icons.add, size: 15),
                          label: const Text('Add Next in Chain', style: TextStyle(fontSize: 12)),
                        ),
                      ],
                    ),
                  ],
                ),
                if (mediaUrl.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 150,
                    child: Image.network(
                      mediaUrl,
                      fit: BoxFit.contain,
                      errorBuilder: (_, _, _) => const Text('Shared diagram unreachable'),
                    ),
                  ),
                ],
                if (instruction.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  MathMarkdownBody(data: instruction),
                ],
                if (passage.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.surface,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: MathMarkdownBody(
                      data: passage.length > 420 ? '${passage.substring(0, 420)}...' : passage,
                    ),
                  ),
                ],
              ],
            ),
          ),
          // Ordered Chained Question Children
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: Column(
              children: members.asMap().entries.map((entry) {
                final idx = entry.key;
                final doc = entry.value;
                return _QuestionCard(
                  docId: doc.id,
                  examType: widget.examType,
                  subject: widget.subject,
                  data: doc.data(),
                  stimulus: stimulus,
                  allChainSiblings: siblingsByStim[stimulusId] ?? const [],
                  hideSharedExhibitBanner: true,
                  chainPosition: idx + 1,
                  chainLength: members.length,
                  onMoveUp: idx > 0
                      ? () => _reorderChainMember(stimulusId, members, idx, idx - 1)
                      : null,
                  onMoveDown: idx < members.length - 1
                      ? () => _reorderChainMember(stimulusId, members, idx, idx + 1)
                      : null,
                  onUnlinkSingle: () => _bulkUnlinkChain([doc.id]),
                  selected: _selectedIds.contains(doc.id),
                  onToggleSelect: (val) {
                    setState(() {
                      if (val) {
                        _selectedIds.add(doc.id);
                      } else {
                        _selectedIds.remove(doc.id);
                      }
                    });
                  },
                  onMutated: widget.onMutated,
                );
              }).toList(),
            ),
          ),
        ],
      ),
    );
  }
}

// ============= Context-Rich Question Card =============

class _QuestionCard extends StatelessWidget {
  final String docId;
  final String examType;
  final String subject;
  final Map<String, dynamic> data;
  final Map<String, dynamic>? stimulus;
  final List<Map<String, dynamic>> allChainSiblings;
  final bool hideSharedExhibitBanner;
  final int? chainPosition;
  final int? chainLength;
  final VoidCallback? onMoveUp;
  final VoidCallback? onMoveDown;
  final VoidCallback? onUnlinkSingle;
  final bool selected;
  final ValueChanged<bool> onToggleSelect;
  final VoidCallback onMutated;

  const _QuestionCard({
    required this.docId,
    required this.examType,
    required this.subject,
    required this.data,
    this.stimulus,
    this.allChainSiblings = const [],
    this.hideSharedExhibitBanner = false,
    this.chainPosition,
    this.chainLength,
    this.onMoveUp,
    this.onMoveDown,
    this.onUnlinkSingle,
    required this.selected,
    required this.onToggleSelect,
    required this.onMutated,
  });

  Future<void> _deleteQuestion(BuildContext context) async {
    final stimId = (data['stimulus_id'] ?? data['passage_id'] ?? '').toString().trim();
    final stimTitle = (data['stimulus_title'] ?? '').toString().trim();
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Question'),
        content: Text(
          stimId.isNotEmpty
              ? 'This question is linked to "${stimTitle.isNotEmpty ? stimTitle : stimId}". Deleting will unlink it from the shared exhibit and update bank counts.'
              : 'Are you sure you want to delete this question and update bank counts?',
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
      try {
        await ExamPrepService().deleteQuestionsViaServer(
          examType: examType,
          subject: subject,
          docIds: [docId],
        );
        onMutated();
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Question deleted and metadata synced.')),
          );
        }
      } catch (e) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Delete failed: $e'), backgroundColor: Colors.red),
          );
        }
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
    ).then((saved) {
      if (saved == true) onMutated();
    });
  }

  void _cloneQuestion(BuildContext context) {
    final curNum = int.tryParse((data['question_number'] ?? 1).toString()) ?? 1;
    final cloned = Map<String, dynamic>.from(data)
      ..['question_number'] = curNum + 1
      ..remove('ai_resolved_answer')
      ..remove('ai_explanation')
      ..remove('ai_context_hash');
    showDialog(
      context: context,
      builder: (ctx) => _EditQuestionDialog(
        docId: null,
        examType: examType,
        subject: subject,
        data: cloned,
      ),
    ).then((saved) {
      if (saved == true) onMutated();
    });
  }

  void _inspectAiContext(BuildContext context) {
    final curNum = int.tryParse((data['question_number'] ?? 0).toString()) ?? 0;
    final preceding = allChainSiblings
        .where((s) {
          final sn = int.tryParse((s['question_number'] ?? 0).toString()) ?? 0;
          return s['_id'] != docId && sn > 0 && sn < curNum;
        })
        .toList()
      ..sort((a, b) => ((a['question_number'] ?? 0) as num)
          .compareTo((b['question_number'] ?? 0) as num));
    showDialog(
      context: context,
      builder: (_) => AiContextInspectorDialog(
        question: data,
        stimulus: stimulus,
        precedingSiblings: preceding,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final qNum = data['question_number'] ?? '?';
    final questionText = (data['question_text'] ?? data['question'] ?? 'No question text').toString();
    final options = ((data['options'] as List<dynamic>?) ?? [])
        .map((e) => _stripLeadingOptionLabel(e.toString()))
        .toList();
    final subQuestions = (data['sub_questions'] as List<dynamic>?) ?? [];
    final year = data['year']?.toString() ?? 'Unknown';
    final topic = (data['topic'] ?? data['ai_topic'] ?? '').toString();
    final type = (data['type'] ?? 'MCQ').toString();
    final mediaUrl = (data['media_url'] ?? data['image_url'] ?? data['imageUrl'] ??
            (hideSharedExhibitBanner ? null : stimulus?['media_url']))
        ?.toString();
    final instruction = (data['instruction'] ?? data['context'] ??
            (hideSharedExhibitBanner ? '' : (stimulus?['instruction'] ?? '')))
        .toString()
        .trim();
    final passage = (data['passage'] ?? data['section_text'] ??
            (hideSharedExhibitBanner ? '' : (stimulus?['content_markdown'] ?? stimulus?['passage'] ?? '')))
        .toString()
        .trim();
    final stimTitle = (stimulus?['title'] ?? data['stimulus_title'] ?? '').toString().trim();
    final stimId = (data['stimulus_id'] ?? data['passage_id'] ?? '').toString().trim();
    final deps = ((data['depends_on_questions'] as List?) ?? []).join(', ');
    final pinnedAns = (data['correct_answer'] ?? '').toString().trim();
    final aiAns = (data['ai_resolved_answer'] ?? '').toString().trim();
    final explanation = (data['explanation'] ?? data['ai_explanation'] ?? '').toString().trim();

    return Card(
      margin: const EdgeInsets.only(bottom: 14),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Checkbox(
                  value: selected,
                  onChanged: (v) => onToggleSelect(v == true),
                ),
                Expanded(
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.blue.shade700,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          'Q#$qNum',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                          ),
                        ),
                      ),
                      Chip(
                        visualDensity: VisualDensity.compact,
                        label: Text('Year: $year'),
                      ),
                      Chip(
                        visualDensity: VisualDensity.compact,
                        label: Text(type),
                      ),
                      if (topic.isNotEmpty && topic.toLowerCase() != 'general')
                        Chip(
                          visualDensity: VisualDensity.compact,
                          label: Text(topic),
                        ),
                      if (chainPosition != null && chainLength != null)
                        Chip(
                          visualDensity: VisualDensity.compact,
                          label: Text(
                            'Step $chainPosition/$chainLength',
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                          ),
                        ),
                      if (deps.isNotEmpty)
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: Colors.purple.withValues(alpha: 0.1),
                          label: Text(
                            'Depends on Q#$deps',
                            style: const TextStyle(fontSize: 11),
                          ),
                        ),
                      if (stimId.isNotEmpty && !hideSharedExhibitBanner)
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: Colors.indigo.shade50,
                          avatar: Icon(Icons.account_tree_outlined, size: 15, color: Colors.indigo.shade700),
                          label: Text(
                            stimTitle.isNotEmpty ? stimTitle : 'Chained Context',
                            style: TextStyle(fontSize: 11, color: Colors.indigo.shade800),
                          ),
                        ),
                      if (pinnedAns.isNotEmpty)
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: Colors.green.shade50,
                          label: Text(
                            'Pinned Answer: $pinnedAns',
                            style: TextStyle(fontSize: 11, color: Colors.green.shade800, fontWeight: FontWeight.w600),
                          ),
                        )
                      else if (aiAns.isNotEmpty)
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: Colors.teal.shade50,
                          label: Text(
                            'AI-Resolved: $aiAns',
                            style: TextStyle(fontSize: 11, color: Colors.teal.shade800, fontWeight: FontWeight.w600),
                          ),
                        )
                      else
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: Colors.grey.shade100,
                          label: const Text(
                            'AI Dynamic Examiner',
                            style: TextStyle(fontSize: 11, color: Colors.black54),
                          ),
                        ),
                    ],
                  ),
                ),
                if (onMoveUp != null)
                  IconButton(
                    tooltip: 'Move earlier in chain',
                    icon: const Icon(Icons.arrow_upward, size: 18),
                    onPressed: onMoveUp,
                  ),
                if (onMoveDown != null)
                  IconButton(
                    tooltip: 'Move later in chain',
                    icon: const Icon(Icons.arrow_downward, size: 18),
                    onPressed: onMoveDown,
                  ),
                if (onUnlinkSingle != null)
                  IconButton(
                    tooltip: 'Unlink from chain',
                    icon: const Icon(Icons.link_off, size: 18),
                    onPressed: onUnlinkSingle,
                  ),
                IconButton(
                  tooltip: 'Inspect AI Context & Student Preview',
                  icon: const Icon(Icons.visibility_outlined, size: 19),
                  onPressed: () => _inspectAiContext(context),
                ),
                IconButton(
                  tooltip: 'Clone Question',
                  icon: const Icon(Icons.copy_all_outlined, size: 19),
                  onPressed: () => _cloneQuestion(context),
                ),
                IconButton(
                  tooltip: 'Edit Question & Context',
                  icon: const Icon(Icons.edit, size: 19),
                  onPressed: () => _editQuestion(context),
                ),
                IconButton(
                  tooltip: 'Delete Question',
                  icon: const Icon(Icons.delete_outline, color: Colors.red, size: 19),
                  onPressed: () => _deleteQuestion(context),
                ),
              ],
            ),
            const SizedBox(height: 10),
            if (mediaUrl != null && mediaUrl.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: SizedBox(
                  height: 150,
                  child: Image.network(
                    mediaUrl,
                    fit: BoxFit.contain,
                    errorBuilder: (_, __, ___) => Row(
                      children: [
                        const Icon(Icons.broken_image, color: Colors.red),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Diagram unreachable: $mediaUrl',
                            style: const TextStyle(fontSize: 12, color: Colors.red),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            if (instruction.isNotEmpty && !hideSharedExhibitBanner)
              Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.amber.withValues(alpha: 0.45)),
                ),
                child: MathMarkdownBody(data: instruction),
              ),
            if (passage.isNotEmpty && !hideSharedExhibitBanner)
              Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: MathMarkdownBody(
                  data: '**Passage / Extract:** ${passage.length > 260 ? '${passage.substring(0, 260)}...' : passage}',
                ),
              ),
            MathMarkdownBody(data: questionText),
            const SizedBox(height: 10),
            if (type.toUpperCase() == 'MCQ' && options.isNotEmpty)
              ...options.asMap().entries.map((entry) {
                final letter = String.fromCharCode(65 + entry.key);
                final isHighlighted =
                    letter == pinnedAns.toUpperCase() || (pinnedAns.isEmpty && letter == aiAns.toUpperCase());
                return Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '$letter. ',
                        style: TextStyle(
                          color: isHighlighted ? Colors.green.shade700 : null,
                          fontWeight: isHighlighted ? FontWeight.bold : FontWeight.w500,
                        ),
                      ),
                      Expanded(child: MathMarkdownBody(data: entry.value)),
                    ],
                  ),
                );
              })
            else if (subQuestions.isNotEmpty)
              ...subQuestions.map((sq) {
                if (sq is! Map) return const SizedBox.shrink();
                return Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Text(
                    '(${sq['label'] ?? sq['part'] ?? '?'}) ${sq['text'] ?? sq['prompt'] ?? ''}',
                    style: const TextStyle(fontSize: 13, color: Colors.black87),
                  ),
                );
              })
            else
              const Text(
                'Theory / Structured Response',
                style: TextStyle(fontStyle: FontStyle.italic, color: Colors.grey),
              ),
            if (explanation.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                'Solution Note: $explanation',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// ============= Complete Context-First Edit/Add Question Dialog =============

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
  late TextEditingController _instructionController;
  late TextEditingController _sectionTextController;
  late TextEditingController _yearController;
  late TextEditingController _questionNumberController;
  late TextEditingController _topicController;
  late TextEditingController _explanationController;
  late TextEditingController _imageUrlController;
  late TextEditingController _mediaAltController;
  late TextEditingController _dependsOnController;
  bool _showMathPreview = false;

  final List<TextEditingController> _optionControllers = [];
  List<Map<String, dynamic>> _subQuestions = [];

  String? _activeDocId;
  String? _stimulusId;
  List<Map<String, dynamic>> _availableStimuli = [];
  bool _loadingStimuli = false;
  bool _savedAny = false;

  String _questionType = 'MCQ';
  String _difficulty = '';
  String _optionalAnswerOverride = ''; // '' = Leave blank for AI Examiner, or 'A'-'E'
  String? _mediaUrl;
  Uint8List? _newImageBytes;
  String _newImageExt = 'png';
  String _newImageMimeType = 'image/png';
  bool _isUploading = false;
  bool _useUrlInput = false;
  bool _hasPassage = false;

  // Live AI Examiner Test Preview state
  bool _testingAi = false;
  Map<String, dynamic>? _aiPreviewResult;

  @override
  void initState() {
    super.initState();
    _activeDocId = widget.docId;
    final rawStim = (widget.data['stimulus_id'] ?? widget.data['passage_id'] ?? '').toString().trim();
    _stimulusId = rawStim.isNotEmpty ? rawStim : null;
    _questionController = TextEditingController(
      text: (widget.data['question_text'] ?? widget.data['question'] ?? '').toString(),
    );
    _instructionController = TextEditingController(
      text: (widget.data['instruction'] ??
              widget.data['context'] ??
              widget.data['instruction_text'] ??
              '')
          .toString(),
    );
    final passageText = (widget.data['passage'] ?? widget.data['section_text'] ?? '').toString();
    _sectionTextController = TextEditingController(text: passageText);
    _hasPassage = passageText.trim().isNotEmpty;

    if (widget.data['sub_questions'] is List) {
      _subQuestions = (widget.data['sub_questions'] as List)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    }

    final rawOptions = ((widget.data['options'] as List<dynamic>?) ?? [])
        .map((e) => _stripLeadingOptionLabel(e.toString()))
        .toList();
    final initialCount = rawOptions.length >= 5 ? 5 : 4;
    for (int i = 0; i < initialCount; i++) {
      _optionControllers.add(
        TextEditingController(text: i < rawOptions.length ? rawOptions[i] : ''),
      );
    }

    _yearController = TextEditingController(
      text: widget.data['year']?.toString() ?? widget.defaultYear ?? '',
    );
    _questionNumberController = TextEditingController(
      text: widget.data['question_number'] != null
          ? widget.data['question_number'].toString()
          : '1',
    );
    _topicController = TextEditingController(
      text: (widget.data['topic'] ?? widget.data['ai_topic'] ?? '').toString(),
    );
    _explanationController = TextEditingController(
      text: (widget.data['explanation'] ?? '').toString(),
    );

    _questionType = (widget.data['type'] ?? widget.defaultType ?? 'MCQ').toString();
    if (_questionType.toLowerCase() == 'theory') {
      _questionType = 'Theory';
    } else {
      _questionType = 'MCQ';
    }

    final rawDiff = (widget.data['difficulty'] ?? '').toString().toLowerCase();
    _difficulty = ['easy', 'medium', 'hard'].contains(rawDiff) ? rawDiff : '';

    final rawCorr = (widget.data['correct_answer'] ?? '').toString().trim().toUpperCase();
    _optionalAnswerOverride = ['A', 'B', 'C', 'D', 'E'].contains(rawCorr) ? rawCorr : '';

    _mediaUrl = (widget.data['media_url'] ?? widget.data['image_url'])?.toString();
    _imageUrlController = TextEditingController(text: _mediaUrl ?? '');
    _mediaAltController = TextEditingController(
      text: (widget.data['media_alt'] ?? widget.data['diagram_description'] ?? '').toString(),
    );
    _dependsOnController = TextEditingController(
      text: ((widget.data['depends_on_questions'] as List?) ?? []).join(', '),
    );
    _loadAvailableStimuli();
  }

  Future<void> _loadAvailableStimuli() async {
    setState(() => _loadingStimuli = true);
    try {
      final snap = await FirebaseFirestore.instance
          .collection('past_questions')
          .doc(widget.examType)
          .collection(widget.subject)
          .doc('stimuli')
          .collection('items')
          .get();
      final list = snap.docs
          .map((d) => {'id': d.id, ...d.data()})
          .toList()
        ..sort((a, b) => (a['title'] ?? a['id']).toString().compareTo((b['title'] ?? b['id']).toString()));
      if (mounted) {
        setState(() {
          _availableStimuli = list;
          _loadingStimuli = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingStimuli = false);
    }
  }

  @override
  void dispose() {
    _questionController.dispose();
    _instructionController.dispose();
    _sectionTextController.dispose();
    _yearController.dispose();
    _questionNumberController.dispose();
    _topicController.dispose();
    _explanationController.dispose();
    _imageUrlController.dispose();
    _mediaAltController.dispose();
    _dependsOnController.dispose();
    for (final c in _optionControllers) {
      c.dispose();
    }
    super.dispose();
  }

  void _addOptionSlot() {
    if (_optionControllers.length >= 5) return;
    setState(() {
      _optionControllers.add(TextEditingController());
    });
  }

  void _removeOptionSlot(int idx) {
    if (_optionControllers.length <= 2) return;
    setState(() {
      final removed = _optionControllers.removeAt(idx);
      removed.dispose();
      final maxLetter = String.fromCharCode(64 + _optionControllers.length);
      if (_optionalAnswerOverride.isNotEmpty &&
          _optionalAnswerOverride.compareTo(maxLetter) > 0) {
        _optionalAnswerOverride = '';
      }
    });
  }

  void _addSubQuestion() {
    final qNum = _questionNumberController.text.trim();
    final prefix = qNum.isNotEmpty ? qNum : '1';
    String nextLabelChar = 'a';
    if (_subQuestions.isNotEmpty) {
      final lastLabel = (_subQuestions.last['label'] ?? '').toString();
      if (lastLabel.isNotEmpty) {
        final charCode = lastLabel.codeUnitAt(lastLabel.length - 1);
        if (charCode >= 97 && charCode < 122) {
          nextLabelChar = String.fromCharCode(charCode + 1);
        }
      }
    }
    setState(() {
      _subQuestions.add({
        'id': '${prefix}$nextLabelChar',
        'label': '$prefix$nextLabelChar',
        'text': '',
        'max_marks': 5,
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
      final bytes = await picked.readAsBytes();
      final lower = picked.name.toLowerCase();
      String ext = 'png';
      String mime = 'image/png';
      if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
        ext = 'jpg';
        mime = 'image/jpeg';
      } else if (lower.endsWith('.webp')) {
        ext = 'webp';
        mime = 'image/webp';
      } else if (lower.endsWith('.gif')) {
        ext = 'gif';
        mime = 'image/gif';
      }
      setState(() {
        _newImageBytes = bytes;
        _newImageExt = ext;
        _newImageMimeType = mime;
        _useUrlInput = false;
      });
    }
  }

  Future<void> _testAiExaminerPreview() async {
    final qText = _questionController.text.trim();
    final cleanOpts = _optionControllers
        .map((c) => _stripLeadingOptionLabel(c.text))
        .where((s) => s.isNotEmpty)
        .toList();

    if (qText.isEmpty || (_questionType == 'MCQ' && cleanOpts.length < 2)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter question text and at least 2 MCQ options to test AI Examiner.')),
      );
      return;
    }

    setState(() {
      _testingAi = true;
      _aiPreviewResult = null;
    });

    try {
      String activeMedia = (_useUrlInput && _imageUrlController.text.trim().isNotEmpty
              ? _imageUrlController.text.trim()
              : _mediaUrl) ??
          '';
      String activeInstruction = _instructionController.text.trim();
      String activePassage = _hasPassage ? _sectionTextController.text.trim() : '';
      String stimulusTitle = '';
      String stimulusType = '';
      final currentQNum = int.tryParse(_questionNumberController.text.trim()) ?? 1;
      final yearVal = _yearController.text.trim();
      final precedingChain = <Map<String, dynamic>>[];

      final baseCol = FirebaseFirestore.instance
          .collection('past_questions')
          .doc(widget.examType)
          .collection(widget.subject);

      // Hydrate full exhibit context & preceding chained siblings when linked
      if (_stimulusId != null && _stimulusId!.isNotEmpty) {
        final match = _availableStimuli.where((s) => s['id'] == _stimulusId).firstOrNull;
        if (match != null) {
          stimulusTitle = (match['title'] ?? '').toString();
          stimulusType = (match['stimulus_type'] ?? '').toString();
          if (activeMedia.isEmpty) activeMedia = (match['media_url'] ?? '').toString();
          if (activeInstruction.isEmpty) activeInstruction = (match['instruction'] ?? '').toString();
          if (activePassage.isEmpty) {
            activePassage = (match['passage'] ?? match['content_markdown'] ?? '').toString();
          }
        }
        try {
          final sibSnap = await baseCol.where('stimulus_id', isEqualTo: _stimulusId).get();
          final sibs = sibSnap.docs
              .map((d) => d.data())
              .where((d) {
                final n = int.tryParse((d['question_number'] ?? 0).toString()) ?? 0;
                return n > 0 && n < currentQNum;
              })
              .toList()
            ..sort((a, b) => ((a['question_number'] ?? 0) as num).compareTo((b['question_number'] ?? 0) as num));
          for (final s in sibs) {
            precedingChain.add({
              'question_number': s['question_number'],
              'question_text': s['question_text'] ?? s['question'],
              'options': s['options'],
              'instruction': s['instruction'],
            });
          }
        } catch (_) {}
      } else if (currentQNum > 1 && yearVal.isNotEmpty) {
        try {
          final prevSnap = await baseCol
              .where('year', isEqualTo: yearVal)
              .where('question_number', isEqualTo: currentQNum - 1)
              .limit(1)
              .get();
          if (prevSnap.docs.isNotEmpty) {
            final prev = prevSnap.docs.first.data();
            precedingChain.add({
              'question_number': prev['question_number'],
              'question_text': prev['question_text'] ?? prev['question'],
              'options': prev['options'],
              'instruction': prev['instruction'],
            });
          }
        } catch (_) {}
      }

      final callable = FirebaseFunctions.instance.httpsCallable('examPrepAssistant');
      final res = await callable.call({
        'action': 'evaluate_exam_batch',
        'examType': widget.examType,
        'subject': widget.subject,
        'persistCache': false,
        'items': [
          {
            'id': _activeDocId ?? 'admin_preview_1',
            'subject': widget.subject,
            'questionNumber': currentQNum,
            'question': qText,
            'options': cleanOpts,
            'instruction': activeInstruction,
            'passage': activePassage,
            'mediaUrl': activeMedia,
            if (stimulusTitle.isNotEmpty) 'stimulusTitle': stimulusTitle,
            if (stimulusType.isNotEmpty) 'stimulusType': stimulusType,
            if (precedingChain.isNotEmpty) 'precedingChain': precedingChain,
          },
        ],
      });

      final data = Map<String, dynamic>.from(res.data as Map);
      final results = (data['results'] as List?) ?? [];
      if (results.isNotEmpty && mounted) {
        setState(() {
          _aiPreviewResult = Map<String, dynamic>.from(results.first as Map);
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('AI Preview failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _testingAi = false);
    }
  }

  Future<void> _save({bool addNextAfter = false, bool allowDuplicateNumber = false}) async {
    if (_isUploading) return;
    final qText = _questionController.text.trim();
    final yearVal = _yearController.text.trim();
    final qNumVal = int.tryParse(_questionNumberController.text.trim());
    final cleanOpts = _optionControllers
        .map((c) => _stripLeadingOptionLabel(c.text))
        .where((s) => s.isNotEmpty)
        .toList();

    if (yearVal.isEmpty || yearVal.toLowerCase() == 'unknown') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a valid exam year (e.g. 2024).')),
      );
      return;
    }
    if (qNumVal == null || qNumVal <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Question # must be a positive number.')),
      );
      return;
    }
    if (qText.isEmpty && _subQuestions.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Question Text (or Theory Sub-Questions) is required.')),
      );
      return;
    }
    if (_questionType == 'MCQ' && cleanOpts.length < 2) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('MCQ questions require at least 2 non-empty options.')),
      );
      return;
    }

    setState(() => _isUploading = true);

    try {
      String? finalMediaUrl = _mediaUrl;
      if (_newImageBytes != null) {
        final stamp = '${_activeDocId ?? 'new'}_${DateTime.now().millisecondsSinceEpoch}';
        final ref = FirebaseStorage.instance
            .ref()
            .child('past_questions_media')
            .child(widget.examType)
            .child(widget.subject)
            .child('$stamp.$_newImageExt');

        await ref.putData(
          _newImageBytes!,
          SettableMetadata(contentType: _newImageMimeType),
        );
        finalMediaUrl = await ref.getDownloadURL();
      } else if (_useUrlInput) {
        finalMediaUrl = _imageUrlController.text.trim().isNotEmpty
            ? _imageUrlController.text.trim()
            : null;
      }

      final finalPassageText =
          _hasPassage && _sectionTextController.text.trim().isNotEmpty
              ? _sectionTextController.text.trim()
              : null;

      final dependsOnList = _dependsOnController.text
          .split(',')
          .map((s) => int.tryParse(s.trim()))
          .whereType<int>()
          .where((n) => n > 0)
          .toList();

      await ExamPrepService().saveQuestionViaServer(
        examType: widget.examType,
        subject: widget.subject,
        docId: _activeDocId,
        allowDuplicateNumber: allowDuplicateNumber,
        question: {
          'question_number': qNumVal,
          'question_text': qText,
          'instruction': _instructionController.text.trim().isNotEmpty
              ? _instructionController.text.trim()
              : null,
          'passage': finalPassageText,
          'sub_questions': _questionType == 'Theory' ? _subQuestions : [],
          'options': _questionType == 'MCQ' ? cleanOpts : [],
          'correct_answer': _questionType == 'MCQ' && _optionalAnswerOverride.isNotEmpty
              ? _optionalAnswerOverride
              : null,
          'explanation': _explanationController.text.trim().isNotEmpty
              ? _explanationController.text.trim()
              : null,
          'topic': _topicController.text.trim().isNotEmpty
              ? _topicController.text.trim()
              : null,
          'difficulty': _difficulty.isNotEmpty ? _difficulty : null,
          'year': yearVal,
          'type': _questionType,
          'media_url': finalMediaUrl,
          'media_alt': _mediaAltController.text.trim().isNotEmpty
              ? _mediaAltController.text.trim()
              : null,
          'depends_on_questions': dependsOnList,
          'stimulus_id': _stimulusId,
        },
      );

      _savedAny = true;
      if (!mounted) return;

      if (addNextAfter) {
        setState(() {
          _activeDocId = null;
          _questionNumberController.text = '${qNumVal + 1}';
          _questionController.clear();
          _explanationController.clear();
          _instructionController.clear();
          _sectionTextController.clear();
          _topicController.clear();
          _imageUrlController.clear();
          _mediaAltController.clear();
          _dependsOnController.clear();
          _hasPassage = false;
          _mediaUrl = null;
          _optionalAnswerOverride = '';
          _aiPreviewResult = null;
          for (final c in _optionControllers) {
            c.clear();
          }
          _subQuestions = [];
          _newImageBytes = null;
          // Keep year, type, and _stimulusId so chained question entry is seamless!
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Saved Q#$qNumVal — ready for Q#${qNumVal + 1}.'),
            backgroundColor: Colors.green,
          ),
        );
      } else {
        Navigator.pop(context, true);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Question & context saved via server normalizer.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } on FirebaseFunctionsException catch (e) {
      if (e.code == 'already-exists' && mounted && !allowDuplicateNumber) {
        setState(() => _isUploading = false);
        final allow = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Duplicate Question Number'),
            content: Text(e.message ?? 'A question with this number already exists in $yearVal.'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              FilledButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Save Anyway'),
              ),
            ],
          ),
        );
        if (allow == true) {
          await _save(addNextAfter: addNextAfter, allowDuplicateNumber: true);
        }
        return;
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error saving question: ${e.message ?? e.code}'), backgroundColor: Colors.red),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error saving question: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isUploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final activeOptionLetters = List.generate(
      _optionControllers.length,
      (i) => String.fromCharCode(65 + i),
    );

    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 860, maxHeight: 900),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  _activeDocId == null ? 'Add Exam Question' : 'Edit Exam Question',
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                ),
                const Spacer(),
                if (_questionType == 'MCQ')
                  OutlinedButton.icon(
                    onPressed: _testingAi ? null : _testAiExaminerPreview,
                    icon: _testingAi
                        ? const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.psychology_outlined, size: 18),
                    label: Text(_testingAi ? 'Testing AI...' : 'Test AI Examiner'),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            if (_isUploading) const LinearProgressIndicator(),
            if (_aiPreviewResult != null) ...[
              Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.teal.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.teal.shade200),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'AI Examiner Context Check → Resolved Answer: ${_aiPreviewResult!['correctAnswer'] ?? 'N/A'}  |  Detected Topic: ${_aiPreviewResult!['topic'] ?? ''}',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                        color: Colors.teal.shade900,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      (_aiPreviewResult!['explanation'] ?? '').toString(),
                      style: const TextStyle(fontSize: 12),
                    ),
                  ],
                ),
              ),
            ],
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Row 1: Q#, Year, Type, Difficulty
                    Row(
                      children: [
                        SizedBox(
                          width: 120,
                          child: TextField(
                            controller: _questionNumberController,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(
                              labelText: 'Question #',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextField(
                            controller: _yearController,
                            decoration: const InputDecoration(
                              labelText: 'Year (e.g. 2024)',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            decoration: const InputDecoration(
                              labelText: 'Type',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            value: _questionType,
                            items: const [
                              DropdownMenuItem(value: 'MCQ', child: Text('MCQ')),
                              DropdownMenuItem(value: 'Theory', child: Text('Theory')),
                            ],
                            onChanged: (v) => setState(() => _questionType = v ?? 'MCQ'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            decoration: const InputDecoration(
                              labelText: 'Difficulty',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            value: _difficulty,
                            items: const [
                              DropdownMenuItem(value: '', child: Text('Auto')),
                              DropdownMenuItem(value: 'easy', child: Text('Easy')),
                              DropdownMenuItem(value: 'medium', child: Text('Medium')),
                              DropdownMenuItem(value: 'hard', child: Text('Hard')),
                            ],
                            onChanged: (v) => setState(() => _difficulty = v ?? ''),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),

                    // Topic field
                    TextField(
                      controller: _topicController,
                      decoration: const InputDecoration(
                        labelText: 'Curriculum Topic (Optional — AI detects automatically if blank)',
                        hintText: 'e.g., Simultaneous Linear Equations, Mammalian Ear, Concord',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Shared Exhibit Picker + Depends-On Chain Field
                    Row(
                      children: [
                        Expanded(
                          flex: 3,
                          child: _loadingStimuli
                              ? const LinearProgressIndicator()
                              : DropdownButtonFormField<String?>(
                                  value: _availableStimuli.any((s) => s['id'] == _stimulusId)
                                      ? _stimulusId
                                      : null,
                                  decoration: const InputDecoration(
                                    labelText: 'Shared Exhibit / Multi-Question Chain (Optional)',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                  items: [
                                    const DropdownMenuItem<String?>(
                                      value: null,
                                      child: Text('None (Standalone question)'),
                                    ),
                                    ..._availableStimuli.map((s) {
                                      final sid = s['id'].toString();
                                      final title = (s['title'] ?? sid).toString();
                                      final sType = (s['stimulus_type'] ?? 'exhibit').toString();
                                      final yr = (s['year'] ?? '').toString();
                                      return DropdownMenuItem<String?>(
                                        value: sid,
                                        child: Text(
                                          '[$sType${yr.isNotEmpty ? ' · $yr' : ''}] $title',
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      );
                                    }),
                                  ],
                                  onChanged: (v) => setState(() => _stimulusId = v),
                                ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          flex: 2,
                          child: TextField(
                            controller: _dependsOnController,
                            decoration: const InputDecoration(
                              labelText: 'Depends on Q# (Optional)',
                              hintText: 'e.g., 11 or 11, 12',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _mediaAltController,
                      decoration: const InputDecoration(
                        labelText: 'Diagram Description / AI Vision Alt Note (Optional)',
                        hintText: 'Helps AI Vision & accessibility accurately read circuits, graphs, or labels',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Diagram / Image Section
                    const Text(
                      'Diagram / Graph / Circuit Exhibit (Optional — Sent to Multimodal AI Vision)',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 140,
                          height: 130,
                          decoration: BoxDecoration(
                            border: Border.all(color: Colors.grey.shade400),
                            borderRadius: BorderRadius.circular(8),
                            color: Colors.grey[100],
                          ),
                          child: _newImageBytes != null
                              ? Image.memory(_newImageBytes!, fit: BoxFit.contain)
                              : (_useUrlInput && _imageUrlController.text.isNotEmpty)
                                  ? Image.network(
                                      _imageUrlController.text,
                                      fit: BoxFit.contain,
                                      errorBuilder: (_, __, ___) =>
                                          const Icon(Icons.broken_image, color: Colors.grey),
                                    )
                                  : (_mediaUrl != null && _mediaUrl!.isNotEmpty
                                        ? Image.network(
                                            _mediaUrl!,
                                            fit: BoxFit.contain,
                                            errorBuilder: (_, __, ___) =>
                                                const Icon(Icons.broken_image, color: Colors.grey),
                                          )
                                        : const Center(
                                            child: Icon(Icons.image_outlined, color: Colors.grey),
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
                                    label: const Text('Upload File'),
                                    selected: !_useUrlInput,
                                    onSelected: (_) => setState(() => _useUrlInput = false),
                                  ),
                                  const SizedBox(width: 8),
                                  ChoiceChip(
                                    label: const Text('Image URL'),
                                    selected: _useUrlInput,
                                    onSelected: (_) => setState(() => _useUrlInput = true),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              if (_useUrlInput)
                                TextField(
                                  controller: _imageUrlController,
                                  decoration: const InputDecoration(
                                    labelText: 'Diagram URL',
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                  onChanged: (_) => setState(() {}),
                                )
                              else
                                FilledButton.tonalIcon(
                                  onPressed: _pickImage,
                                  icon: const Icon(Icons.upload),
                                  label: const Text('Pick Diagram Image'),
                                ),
                              if (_mediaUrl != null ||
                                  _newImageBytes != null ||
                                  (_useUrlInput && _imageUrlController.text.isNotEmpty))
                                TextButton(
                                  onPressed: () => setState(() {
                                    _mediaUrl = null;
                                    _newImageBytes = null;
                                    _imageUrlController.clear();
                                  }),
                                  child: const Text(
                                    'Remove Image',
                                    style: TextStyle(color: Colors.red),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    // Instruction / Markdown Table / Equation Field
                    TextField(
                      controller: _instructionController,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'Instruction / Markdown Data Table / Equation Context (Optional)',
                        hintText:
                            'e.g., "The diagram/table above illustrates... Use it to answer questions 11 to 13."',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 14),

                    // Question Stem + Live Math/Table Preview Toggle
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Question Text (Supports LaTeX \$...\$ & Markdown Tables)',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        TextButton.icon(
                          onPressed: () => setState(() => _showMathPreview = !_showMathPreview),
                          icon: Icon(
                            _showMathPreview ? Icons.edit_outlined : Icons.preview_outlined,
                            size: 16,
                          ),
                          label: Text(_showMathPreview ? 'Hide Preview' : 'Math/Table Preview'),
                        ),
                      ],
                    ),
                    TextField(
                      controller: _questionController,
                      maxLines: 3,
                      onChanged: (_) {
                        if (_showMathPreview) setState(() {});
                      },
                      decoration: const InputDecoration(
                        hintText: 'Enter question text...',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    if (_showMathPreview) ...[
                      const SizedBox(height: 8),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          border: Border.all(color: Theme.of(context).dividerColor),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (_instructionController.text.trim().isNotEmpty) ...[
                              MathMarkdownBody(data: _instructionController.text.trim()),
                              const Divider(),
                            ],
                            MathMarkdownBody(
                              data: _questionController.text.trim().isEmpty
                                  ? '_Preview appears here..._'
                                  : _questionController.text.trim(),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 14),

                    // Passage Toggle
                    Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'Attach Inline Reading / Cloze Passage?',
                            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                        ),
                        Switch(
                          value: _hasPassage,
                          onChanged: (v) => setState(() => _hasPassage = v),
                        ),
                      ],
                    ),
                    if (_hasPassage) ...[
                      const SizedBox(height: 6),
                      TextField(
                        controller: _sectionTextController,
                        maxLines: 5,
                        decoration: const InputDecoration(
                          hintText: 'Paste comprehension passage, literary extract, or numbered cloze text...',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ],
                    const SizedBox(height: 14),

                    if (_questionType == 'MCQ') ...[
                      Row(
                        children: [
                          const Text(
                            'MCQ Options (Clean text without leading "A. " prefix)',
                            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                          const Spacer(),
                          if (_optionControllers.length < 5)
                            TextButton.icon(
                              onPressed: _addOptionSlot,
                              icon: const Icon(Icons.add, size: 16),
                              label: const Text('Add Option E'),
                            ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      ..._optionControllers.asMap().entries.map((entry) {
                        final idx = entry.key;
                        final letter = String.fromCharCode(65 + idx);
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: entry.value,
                                  decoration: InputDecoration(
                                    labelText: 'Option $letter',
                                    border: const OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                ),
                              ),
                              if (_optionControllers.length > 2 && idx >= 4)
                                IconButton(
                                  tooltip: 'Remove Option $letter',
                                  onPressed: () => _removeOptionSlot(idx),
                                  icon: const Icon(Icons.remove_circle_outline, color: Colors.red),
                                ),
                            ],
                          ),
                        );
                      }),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              value: activeOptionLetters.contains(_optionalAnswerOverride)
                                  ? _optionalAnswerOverride
                                  : '',
                              decoration: const InputDecoration(
                                labelText: 'Answer Mode (Optional Override)',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                              items: [
                                const DropdownMenuItem(
                                  value: '',
                                  child: Text('AI Examiner Evaluates in Context (Recommended Default)'),
                                ),
                                ...activeOptionLetters.map(
                                  (l) => DropdownMenuItem(
                                    value: l,
                                    child: Text('Pin Verified Answer: Option $l'),
                                  ),
                                ),
                              ],
                              onChanged: (v) => setState(() => _optionalAnswerOverride = v ?? ''),
                            ),
                          ),
                        ],
                      ),
                    ] else ...[
                      // Theory Sub-Questions
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Text(
                            'Theory Sub-Questions (e.g., 1a, 1b, 1c — Graded Sequentially in Context)',
                            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                          OutlinedButton.icon(
                            onPressed: _addSubQuestion,
                            icon: const Icon(Icons.add, size: 16),
                            label: const Text('Add Sub-Question'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      ..._subQuestions.asMap().entries.map((entry) {
                        final index = entry.key;
                        final item = entry.value;
                        final rowKey = '${item['id'] ?? ''}_${item.hashCode}_$index';
                        return Card(
                          key: ValueKey(rowKey),
                          margin: const EdgeInsets.only(bottom: 10),
                          color: Colors.grey[50],
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    SizedBox(
                                      width: 80,
                                      child: TextFormField(
                                        key: ValueKey('${rowKey}_label'),
                                        initialValue: item['label']?.toString() ?? '',
                                        decoration: const InputDecoration(
                                          labelText: 'Label',
                                          isDense: true,
                                          border: OutlineInputBorder(),
                                        ),
                                        onChanged: (v) {
                                          item['label'] = v;
                                          item['id'] = v;
                                        },
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: TextFormField(
                                        key: ValueKey('${rowKey}_text'),
                                        initialValue: item['text']?.toString() ?? '',
                                        decoration: const InputDecoration(
                                          labelText: 'Sub-Question Prompt',
                                          isDense: true,
                                          border: OutlineInputBorder(),
                                        ),
                                        maxLines: 2,
                                        onChanged: (v) => item['text'] = v,
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    SizedBox(
                                      width: 75,
                                      child: TextFormField(
                                        key: ValueKey('${rowKey}_marks'),
                                        initialValue: (item['max_marks'] ?? 5).toString(),
                                        keyboardType: TextInputType.number,
                                        decoration: const InputDecoration(
                                          labelText: 'Marks',
                                          isDense: true,
                                          border: OutlineInputBorder(),
                                        ),
                                        onChanged: (v) => item['max_marks'] = int.tryParse(v) ?? 5,
                                      ),
                                    ),
                                    IconButton(
                                      icon: const Icon(Icons.delete_outline, color: Colors.red),
                                      onPressed: () => _removeSubQuestion(index),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    Expanded(
                                      child: TextFormField(
                                        key: ValueKey('${rowKey}_img_${item['image_url'] ?? ''}'),
                                        initialValue: (item['image_url'] ?? item['media_url'] ?? '').toString(),
                                        decoration: const InputDecoration(
                                          labelText: 'Sub-Question Diagram URL (Optional)',
                                          isDense: true,
                                          border: OutlineInputBorder(),
                                        ),
                                        onChanged: (v) {
                                          item['image_url'] = v;
                                          item['media_url'] = v;
                                        },
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    OutlinedButton.icon(
                                      onPressed: _isUploading
                                          ? null
                                          : () async {
                                              final picked = await ImagePicker().pickImage(
                                                source: ImageSource.gallery,
                                              );
                                              if (picked == null) return;
                                              final bytes = await picked.readAsBytes();
                                              final (ext, mime) = detectImageMime(bytes);
                                              setState(() => _isUploading = true);
                                              try {
                                                final ref = FirebaseStorage.instance
                                                    .ref()
                                                    .child('past_questions_media')
                                                    .child(widget.examType)
                                                    .child(widget.subject)
                                                    .child(
                                                      'subq_${DateTime.now().millisecondsSinceEpoch}.$ext',
                                                    );
                                                await ref.putData(
                                                  bytes,
                                                  SettableMetadata(contentType: mime),
                                                );
                                                final url = await ref.getDownloadURL();
                                                if (mounted) {
                                                  setState(() {
                                                    item['image_url'] = url;
                                                    item['media_url'] = url;
                                                  });
                                                }
                                              } catch (e) {
                                                if (mounted) {
                                                  ScaffoldMessenger.of(context).showSnackBar(
                                                    SnackBar(content: Text('Upload failed: $e')),
                                                  );
                                                }
                                              } finally {
                                                if (mounted) setState(() => _isUploading = false);
                                              }
                                            },
                                      icon: const Icon(Icons.upload_file, size: 15),
                                      label: const Text('Upload'),
                                    ),
                                  ],
                                ),
                                if ((item['image_url'] ?? item['media_url'] ?? '').toString().trim().isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 6),
                                    child: SizedBox(
                                      height: 80,
                                      child: Image.network(
                                        (item['image_url'] ?? item['media_url']).toString().trim(),
                                        fit: BoxFit.contain,
                                        errorBuilder: (_, _, _) => const SizedBox.shrink(),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        );
                      }),
                    ],
                    const SizedBox(height: 14),
                    TextField(
                      controller: _explanationController,
                      maxLines: 2,
                      decoration: const InputDecoration(
                        labelText: 'Optional Examiner Note / Marking Hint (Leave blank for AI Examiner)',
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
                  onPressed: _isUploading ? null : () => Navigator.pop(context, _savedAny),
                  child: Text(_savedAny ? 'Done & Close' : 'Cancel'),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: _isUploading ? null : () => _save(addNextAfter: true),
                  child: const Text('Save & Add Next'),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _isUploading ? null : () => _save(addNextAfter: false),
                  child: Text(_isUploading ? 'Saving...' : 'Save Question'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
