import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import '../../services/exam_prep_service.dart';
import 'manage_questions_view.dart';

class SubjectYearsView extends StatefulWidget {
  final String examType;
  final String subject;

  const SubjectYearsView({
    super.key,
    required this.examType,
    required this.subject,
  });

  @override
  State<SubjectYearsView> createState() => _SubjectYearsViewState();
}

class _SubjectYearsViewState extends State<SubjectYearsView> {
  final _service = ExamPrepService();
  late Future<Map<String, dynamic>> _metaFuture;
  bool _busyAction = false;

  @override
  void initState() {
    super.initState();
    _metaFuture = _fetchSubjectMetaAndYears();
  }

  Future<Map<String, dynamic>> _fetchSubjectMetaAndYears({bool forceRefresh = false}) async {
    try {
      if (!forceRefresh) {
        final metaMap = await _service.getSubjectMetadataForExam(widget.examType);
        final cached = metaMap[widget.subject];
        if (cached != null && cached['years'] is List) {
          return cached;
        }
      }

      // One-time Cloud Function sync & backfill into exam_config.subjectMeta
      final callable = FirebaseFunctions.instance.httpsCallable('getAvailableYears');
      final res = await callable.call({
        'exam_type': widget.examType,
        'subject': widget.subject,
        'force_refresh': forceRefresh,
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      return data;
    } catch (e) {
      debugPrint('[SubjectYearsView] Metadata lookup fallback: $e');
      final years = await _service.getAvailableYears(widget.examType, widget.subject);
      return {'years': years};
    }
  }

  void _navigateToQuestions(String year) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => ManageQuestionsView(
          examType: widget.examType,
          subject: widget.subject,
          year: year,
        ),
      ),
    ).then((_) {
      if (mounted) {
        setState(() {
          _metaFuture = _fetchSubjectMetaAndYears(forceRefresh: true);
        });
      }
    });
  }

  Future<void> _autoLinkChains() async {
    setState(() => _busyAction = true);
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('manageExamBankAdmin');
      final res = await callable.call({
        'action': 'backfill_subject_chains',
        'exam_type': widget.examType,
        'subject': widget.subject,
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Normalized ${data['updatedCount'] ?? 0} questions and linked ${data['chainedCount'] ?? 0} chained items (${data['stimuliCount'] ?? 0} shared exhibits).',
            ),
            backgroundColor: Colors.green,
          ),
        );
        setState(() {
          _metaFuture = _fetchSubjectMetaAndYears(forceRefresh: true);
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Chain linking failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _busyAction = false);
    }
  }

  Future<void> _deleteYear(String year, {int? questionCount}) async {
    final confirmCtrl = TextEditingController();
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) {
          final typedMatch = confirmCtrl.text.trim() == year;
          return AlertDialog(
            title: Text('Delete Year "$year"?'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  questionCount != null
                      ? 'This will permanently delete $questionCount question(s) and shared passages/diagrams from $year.\n\nThis action cannot be undone.'
                      : 'Are you sure you want to delete all questions and shared passages/diagrams from $year?\n\nThis action cannot be undone.',
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: confirmCtrl,
                  decoration: InputDecoration(
                    labelText: 'Type "$year" to confirm',
                    border: const OutlineInputBorder(),
                  ),
                  onChanged: (_) => setDlg(() {}),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: typedMatch ? () => Navigator.pop(ctx, true) : null,
                style: FilledButton.styleFrom(backgroundColor: Colors.red),
                child: const Text('Delete'),
              ),
            ],
          );
        },
      ),
    );
    confirmCtrl.dispose();

    if (confirm != true) return;

    setState(() => _busyAction = true);
    try {
      int deletedCount = 0;
      try {
        final callable = FirebaseFunctions.instance.httpsCallable('manageExamBankAdmin');
        final res = await callable.call({
          'action': 'delete_year_clean',
          'exam_type': widget.examType,
          'subject': widget.subject,
          'year': year,
        });
        deletedCount = ((res.data as Map)['deletedQuestions'] as num?)?.toInt() ?? 0;
      } catch (_) {
        // Fallback client batch delete with safe WriteBatch re-instantiation
        final snapshot = await FirebaseFirestore.instance
            .collection('past_questions')
            .doc(widget.examType)
            .collection(widget.subject)
            .where('year', isEqualTo: year)
            .get();

        var batch = FirebaseFirestore.instance.batch();
        int ops = 0;
        for (final doc in snapshot.docs) {
          batch.delete(doc.reference);
          ops++;
          deletedCount++;
          if (ops >= 400) {
            await batch.commit();
            batch = FirebaseFirestore.instance.batch();
            ops = 0;
          }
        }
        if (ops > 0) await batch.commit();
      }

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Deleted $deletedCount questions from $year'),
            backgroundColor: Colors.green,
          ),
        );
        setState(() {
          _metaFuture = _fetchSubjectMetaAndYears(forceRefresh: true);
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error deleting year: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busyAction = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('${widget.subject} — ${widget.examType}'),
        elevation: 0,
        actions: [
          TextButton.icon(
            onPressed: _busyAction
                ? null
                : () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => ManageQuestionsView(
                          examType: widget.examType,
                          subject: widget.subject,
                        ),
                      ),
                    ).then((_) {
                      if (mounted) {
                        setState(() {
                          _metaFuture = _fetchSubjectMetaAndYears(forceRefresh: true);
                        });
                      }
                    });
                  },
            icon: const Icon(Icons.add_circle_outline, size: 18),
            label: const Text('Add / Manage Questions'),
          ),
          TextButton.icon(
            onPressed: _busyAction ? null : _autoLinkChains,
            icon: const Icon(Icons.account_tree_outlined, size: 18),
            label: const Text('Auto-Link Chains'),
          ),
          IconButton(
            tooltip: 'Refresh Metadata',
            onPressed: _busyAction
                ? null
                : () {
                    setState(() {
                      _metaFuture = _fetchSubjectMetaAndYears(forceRefresh: true);
                    });
                  },
            icon: const Icon(Icons.refresh),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _metaFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting || _busyAction) {
            return const Center(child: CircularProgressIndicator());
          }

          if (snapshot.hasError) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.error_outline, size: 48, color: Colors.red),
                  const SizedBox(height: 16),
                  Text('Error: ${snapshot.error}'),
                ],
              ),
            );
          }

          final meta = snapshot.data ?? {};
          final years = ((meta['years'] as List?) ?? []).map((e) => e.toString()).toList();
          final yearCountsRaw = meta['yearCounts'];
          final yearCounts = yearCountsRaw is Map
              ? Map<String, dynamic>.from(yearCountsRaw)
              : <String, dynamic>{};
          final totalCount = (meta['totalCount'] as num?)?.toInt();
          final mcqCount = (meta['mcqCount'] as num?)?.toInt() ?? 0;
          final theoryCount = (meta['theoryCount'] as num?)?.toInt() ?? 0;

          if (years.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.calendar_today,
                    size: 64,
                    color: Colors.grey.shade300,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'No years available for ${widget.subject}',
                    style: TextStyle(color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ManageQuestionsView(
                            examType: widget.examType,
                            subject: widget.subject,
                          ),
                        ),
                      ).then((_) {
                        if (mounted) {
                          setState(() {
                            _metaFuture = _fetchSubjectMetaAndYears(forceRefresh: true);
                          });
                        }
                      });
                    },
                    icon: const Icon(Icons.add),
                    label: const Text('Add or Paste JSON Questions'),
                  ),
                ],
              ),
            );
          }

          return Padding(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (totalCount != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Wrap(
                      spacing: 12,
                      runSpacing: 8,
                      children: [
                        Chip(
                          avatar: const Icon(Icons.dataset_outlined, size: 16),
                          label: Text('Total: $totalCount questions across ${years.length} year(s)'),
                        ),
                        Chip(label: Text('MCQ: $mcqCount')),
                        Chip(label: Text('Theory: $theoryCount')),
                      ],
                    ),
                  ),
                Expanded(
                  child: GridView.builder(
                    gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                      maxCrossAxisExtent: 230,
                      mainAxisExtent: 170,
                      crossAxisSpacing: 16,
                      mainAxisSpacing: 16,
                    ),
                    itemCount: years.length,
                    itemBuilder: (context, index) {
                      final year = years[index];
                      final yrCount = (yearCounts[year] as num?)?.toInt();
                      return Card(
                        elevation: 2,
                        child: Stack(
                          children: [
                            Positioned.fill(
                              child: InkWell(
                                borderRadius: BorderRadius.circular(12),
                                onTap: () => _navigateToQuestions(year),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(
                                      Icons.calendar_month,
                                      size: 38,
                                      color: Colors.blue,
                                    ),
                                    const SizedBox(height: 10),
                                    Text(
                                      year,
                                      style: const TextStyle(
                                        fontSize: 22,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      yrCount != null
                                          ? '$yrCount question(s)'
                                          : 'Manage Questions & Exhibits',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.grey.shade600,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            Positioned(
                              top: 4,
                              right: 4,
                              child: IconButton(
                                icon: const Icon(
                                  Icons.delete_outline,
                                  color: Colors.red,
                                  size: 20,
                                ),
                                onPressed: () => _deleteYear(year, questionCount: yrCount),
                                tooltip: 'Delete all questions from $year',
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
