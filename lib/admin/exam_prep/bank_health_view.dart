import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import '../../services/exam_prep_service.dart';
import 'manage_questions_view.dart';

/// Bank Health: scans one subject of one exam board and reports data-quality
/// problems (missing topics, number gaps, duplicates, broken exhibit links,
/// diagram flags without images, orphan exhibits) plus per-year coverage.
class BankHealthView extends StatefulWidget {
  const BankHealthView({super.key});

  @override
  State<BankHealthView> createState() => _BankHealthViewState();
}

class _BankHealthViewState extends State<BankHealthView> {
  final _service = ExamPrepService();
  List<String> _examTypes = [];
  List<String> _subjects = [];
  String? _examType;
  String? _subject;
  bool _loadingConfig = true;
  bool _scanning = false;
  String? _error;
  Map<String, dynamic>? _report;
  bool _scanningOrphans = false;
  bool _deletingOrphan = false;
  List<Map<String, dynamic>>? _orphanSubjects;

  static const Map<String, (String, Color)> _issueMeta = {
    'unknown_year': ('Questions with no year', Colors.red),
    'empty_text': ('Empty question text', Colors.red),
    'few_options': ('MCQ with fewer than 2 options', Colors.red),
    'broken_chain': ('Linked exhibit no longer exists', Colors.red),
    'duplicate_number': ('Duplicate question number', Colors.deepOrange),
    'duplicate_text': ('Duplicate question text', Colors.deepOrange),
    'diagram_missing': ('Diagram flagged but no image', Colors.deepOrange),
    'number_gap': ('Missing question numbers', Colors.amber),
    'orphan_exhibit': ('Shared exhibit not used by any question', Colors.amber),
    'missing_topic': ('No topic set', Colors.blueGrey),
  };

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  Future<void> _loadExamTypes() async {
    try {
      final types = await _service.getExamTypes();
      if (!mounted) return;
      setState(() {
        _examTypes = types;
        _loadingConfig = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadingConfig = false;
        _error = 'Failed to load exam boards: $e';
      });
    }
  }

  Future<void> _loadSubjects(String exam) async {
    try {
      final subs = await _service.getSubjectsForExam(exam);
      if (!mounted) return;
      setState(() {
        _subjects = subs;
        _subject = null;
        _report = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Failed to load subjects for $exam: $e');
    }
  }

  Future<void> _scanOrphanSubjects() async {
    setState(() {
      _scanningOrphans = true;
      _error = null;
    });
    try {
      final res = await FirebaseFunctions.instance
          .httpsCallable(
            'manageAdminOperations',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
          )
          .call({'action': 'scan_orphan_subjects'});
      final data = Map<String, dynamic>.from(res.data as Map? ?? {});
      final rawList = (data['orphans'] as List?) ?? [];
      if (!mounted) return;
      setState(() {
        _orphanSubjects = rawList
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
      });
    } catch (e) {
      if (mounted) setState(() => _error = 'Orphan scan failed: $e');
    } finally {
      if (mounted) setState(() => _scanningOrphans = false);
    }
  }

  Future<void> _deleteOrphanSubject(String board, String subject) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Purge Orphan "$board / $subject"?'),
        content: Text(
          'This permanently removes the unreferenced subcollection past_questions/$board/$subject on the server and records an audit entry.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Purge Permanently'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    setState(() => _deletingOrphan = true);
    try {
      await FirebaseFunctions.instance
          .httpsCallable(
            'manageAdminOperations',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
          )
          .call({
        'action': 'delete_orphan_subject',
        'examType': board,
        'subject': subject,
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Purged orphaned subject $board / $subject.'),
          backgroundColor: Colors.green,
        ),
      );
      await _scanOrphanSubjects();
    } catch (e) {
      if (mounted) setState(() => _error = 'Purge failed: $e');
    } finally {
      if (mounted) setState(() => _deletingOrphan = false);
    }
  }

  Future<void> _scan() async {
    if (_examType == null || _subject == null) return;
    setState(() {
      _scanning = true;
      _error = null;
    });
    try {
      final res = await FirebaseFunctions.instance
          .httpsCallable(
            'manageExamBankAdmin',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
          )
          .call({
        'action': 'bank_health',
        'exam_type': _examType,
        'subject': _subject,
      });
      if (!mounted) return;
      setState(() => _report = Map<String, dynamic>.from(res.data as Map));
    } catch (e) {
      if (mounted) setState(() => _error = 'Scan failed: $e');
    } finally {
      if (mounted) setState(() => _scanning = false);
    }
  }

  void _openYear(String year) {
    if (_examType == null || _subject == null) return;
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ManageQuestionsView(
          examType: _examType,
          subject: _subject,
          year: year,
        ),
      ),
    );
  }

  Widget _statChip(String label, String value, {Color? color}) {
    return Chip(
      backgroundColor: (color ?? Colors.blueGrey).withValues(alpha: 0.1),
      label: Text(
        '$label: $value',
        style: TextStyle(fontWeight: FontWeight.w600, color: color ?? Colors.blueGrey.shade800),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loadingConfig) {
      return const Center(child: CircularProgressIndicator());
    }

    final report = _report;
    final totals = (report?['totals'] as Map?)?.cast<String, dynamic>() ?? {};
    final perYear = (report?['perYear'] as Map?)?.cast<String, dynamic>() ?? {};
    final gaps = ((report?['gaps'] as List?) ?? const []).cast<dynamic>();
    final issueCounts = (report?['issueCounts'] as Map?)?.cast<String, dynamic>() ?? {};
    final issues = ((report?['issues'] as List?) ?? const [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final years = perYear.keys.toList()..sort((a, b) => b.compareTo(a));

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Question Bank Health',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          const Text(
            'Scan a subject to find data-quality problems before students see them.',
            style: TextStyle(color: Colors.grey),
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 12,
            runSpacing: 12,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              SizedBox(
                width: 220,
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Exam Board',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  value: _examType,
                  items: _examTypes
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) {
                    setState(() => _examType = v);
                    if (v != null) _loadSubjects(v);
                  },
                ),
              ),
              SizedBox(
                width: 260,
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Subject',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  value: _subjects.contains(_subject) ? _subject : null,
                  items: _subjects
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: _examType == null
                      ? null
                      : (v) => setState(() {
                            _subject = v;
                            _report = null;
                          }),
                ),
              ),
              FilledButton.icon(
                onPressed: (_scanning || _subject == null) ? null : _scan,
                icon: _scanning
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.health_and_safety_outlined),
                label: Text(_scanning ? 'Scanning...' : 'Scan Subject'),
              ),
            ],
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: const TextStyle(color: Colors.red)),
          ],
          if (report != null) ...[
            const SizedBox(height: 20),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                _statChip('Questions', '${totals['total'] ?? 0}'),
                _statChip('Years', '${totals['years'] ?? 0}'),
                _statChip('Shared exhibits', '${totals['exhibits'] ?? 0}'),
                _statChip('AI-resolved', '${totals['aiResolved'] ?? 0}', color: Colors.teal),
                _statChip('Pinned answers', '${totals['pinned'] ?? 0}', color: Colors.green),
              ],
            ),
            const SizedBox(height: 16),
            if (issueCounts.isEmpty)
              Card(
                color: Colors.green.shade50,
                child: const Padding(
                  padding: EdgeInsets.all(16),
                  child: Row(
                    children: [
                      Icon(Icons.check_circle, color: Colors.green),
                      SizedBox(width: 10),
                      Text('No problems found in this subject.'),
                    ],
                  ),
                ),
              )
            else ...[
              const Text('Issues', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              ..._issueMeta.entries.where((e) => issueCounts.containsKey(e.key)).map((entry) {
                final code = entry.key;
                final (label, color) = entry.value;
                final count = issueCounts[code];
                final items = issues.where((i) => i['code'] == code).toList();
                return Card(
                  child: ExpansionTile(
                    leading: Icon(Icons.warning_amber_rounded, color: color),
                    title: Text('$label ($count)'),
                    children: [
                      if (code == 'number_gap')
                        ...gaps.map((g) {
                          final m = Map<String, dynamic>.from(g as Map);
                          final missing = (m['missing'] as List).join(', ');
                          return ListTile(
                            dense: true,
                            title: Text('${m['year']} · ${m['type']}: missing $missing'),
                            trailing: TextButton(
                              onPressed: () => _openYear(m['year'].toString()),
                              child: const Text('Open year'),
                            ),
                          );
                        })
                      else ...[
                        ...items.take(40).map(
                              (i) => ListTile(
                                dense: true,
                                title: Text(
                                  '${i['year']} · Q#${i['questionNumber'] ?? '?'} — ${i['message']}',
                                ),
                                trailing: TextButton(
                                  onPressed: () => _openYear(i['year'].toString()),
                                  child: const Text('Open year'),
                                ),
                              ),
                            ),
                        if (items.length > 40)
                          Padding(
                            padding: const EdgeInsets.all(8),
                            child: Text(
                              'Showing 40 of ${items.length} listed (${count ?? items.length} total).',
                              style: const TextStyle(fontSize: 12, color: Colors.grey),
                            ),
                          ),
                      ],
                    ],
                  ),
                );
              }),
            ],
            const SizedBox(height: 20),
            const Text('Coverage by year', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: DataTable(
                columns: const [
                  DataColumn(label: Text('Year')),
                  DataColumn(label: Text('Total'), numeric: true),
                  DataColumn(label: Text('MCQ'), numeric: true),
                  DataColumn(label: Text('Theory'), numeric: true),
                  DataColumn(label: Text('Chained'), numeric: true),
                  DataColumn(label: Text('Diagrams'), numeric: true),
                  DataColumn(label: Text('AI-resolved'), numeric: true),
                  DataColumn(label: Text('')),
                ],
                rows: years.map((y) {
                  final r = Map<String, dynamic>.from(perYear[y] as Map);
                  return DataRow(cells: [
                    DataCell(Text(y)),
                    DataCell(Text('${r['total']}')),
                    DataCell(Text('${r['mcq']}')),
                    DataCell(Text('${r['theory']}')),
                    DataCell(Text('${r['chained']}')),
                    DataCell(Text('${r['diagram']}')),
                    DataCell(Text('${r['aiResolved']}')),
                    DataCell(TextButton(onPressed: () => _openYear(y), child: const Text('Open'))),
                  ]);
                }).toList(),
              ),
            ),
          ],
          const SizedBox(height: 28),
          const Divider(),
          const SizedBox(height: 16),
          Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Server-Side Orphan Subject Scanner',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'Detects subcollections under past_questions/* that are no longer registered in exam_config.',
                      style: TextStyle(fontSize: 12, color: Colors.grey),
                    ),
                  ],
                ),
              ),
              OutlinedButton.icon(
                onPressed: _scanningOrphans ? null : _scanOrphanSubjects,
                icon: _scanningOrphans
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.cleaning_services_outlined, size: 18),
                label: Text(_scanningOrphans ? 'Scanning...' : 'Scan Orphan Subjects'),
              ),
            ],
          ),
          if (_orphanSubjects != null) ...[
            const SizedBox(height: 12),
            if (_orphanSubjects!.isEmpty)
              const Card(
                child: ListTile(
                  leading: Icon(Icons.check_circle_outline, color: Colors.green),
                  title: Text('No orphaned subject subcollections found.'),
                ),
              )
            else
              ..._orphanSubjects!.map((o) {
                final board = (o['examType'] ?? '').toString();
                final sub = (o['subject'] ?? '').toString();
                final count = (o['questionCount'] ?? 0).toString();
                return Card(
                  child: ListTile(
                    leading: const Icon(Icons.warning_amber, color: Colors.orange),
                    title: Text('$board / $sub'),
                    subtitle: Text('$count unreferenced question document(s)'),
                    trailing: TextButton.icon(
                      onPressed: _deletingOrphan ? null : () => _deleteOrphanSubject(board, sub),
                      icon: const Icon(Icons.delete_outline, color: Colors.red, size: 18),
                      label: const Text('Purge', style: TextStyle(color: Colors.red)),
                    ),
                  ),
                );
              }),
          ],
        ],
      ),
    );
  }
}
