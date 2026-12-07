import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';

/// Admin tab for creating, publishing, inspecting, and managing
/// Official (NERDC/WAEC/JAMB/NUC) and School-submitted `curriculum_templates`.
class CurriculumTemplatesTab extends StatefulWidget {
  const CurriculumTemplatesTab({super.key});

  @override
  State<CurriculumTemplatesTab> createState() => _CurriculumTemplatesTabState();
}

class _CurriculumTemplatesTabState extends State<CurriculumTemplatesTab> {
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final TextEditingController _searchCtrl = TextEditingController();

  String _scopeFilter = 'all'; // 'all' | 'official' | 'institution'
  String _searchQuery = '';
  bool _creating = false;

  static const List<String> _levels = [
    'JSS1',
    'JSS2',
    'JSS3',
    'SS1',
    'SS2',
    'SS3',
    '100 Level',
    '200 Level',
    '300 Level',
    '400 Level',
  ];

  static const List<String> _terms = [
    'First Term',
    'Second Term',
    'Third Term',
    'WAEC / SSCE',
    'JAMB UTME',
    'NECO',
    'University Semester',
  ];

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  void _toast(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : const Color(0xFF0A66C2),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _openCreateOfficialTemplateDialog() async {
    final subjectCtrl = TextEditingController();
    final schemeCtrl = TextEditingController();
    String selectedEdLevel = 'Secondary';
    String selectedLevel = 'SS3';
    String selectedTerm = 'WAEC / SSCE';
    bool strictSequential = true;

    await showDialog<void>(
      context: context,
      barrierDismissible: !_creating,
      builder: (dialogCtx) {
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            return AlertDialog(
              title: const Row(
                children: [
                  Icon(Icons.auto_awesome, color: Color(0xFF0A66C2)),
                  SizedBox(width: 8),
                  Text('Publish Official Curriculum Template'),
                ],
              ),
              content: SizedBox(
                width: 560,
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Generate a structured official NERDC/WAEC/JAMB/NUC template or paste an official syllabus outline below. Students, Parents, and Schools can adopt it in 1 click.',
                        style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: subjectCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Subject / Course Title *',
                          hintText: 'e.g. Physics, Mathematics, CSC 201 Data Structures',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: selectedEdLevel,
                              decoration: const InputDecoration(
                                labelText: 'Education Track',
                                border: OutlineInputBorder(),
                              ),
                              items: const [
                                DropdownMenuItem(value: 'Secondary', child: Text('Secondary School')),
                                DropdownMenuItem(value: 'Undergraduate', child: Text('Higher Education')),
                              ],
                              onChanged: (v) {
                                if (v != null) setDialogState(() => selectedEdLevel = v);
                              },
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: selectedLevel,
                              decoration: const InputDecoration(
                                labelText: 'Class / Level',
                                border: OutlineInputBorder(),
                              ),
                              items: _levels
                                  .map((lv) => DropdownMenuItem(value: lv, child: Text(lv)))
                                  .toList(),
                              onChanged: (v) {
                                if (v != null) setDialogState(() => selectedLevel = v);
                              },
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        initialValue: selectedTerm,
                        decoration: const InputDecoration(
                          labelText: 'Term / Exam Track',
                          border: OutlineInputBorder(),
                        ),
                        items: _terms
                            .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setDialogState(() => selectedTerm = v);
                        },
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: schemeCtrl,
                        maxLines: 6,
                        decoration: const InputDecoration(
                          labelText: 'Official Scheme of Work / Topics Outline (optional)',
                          hintText:
                              'Week 1: ...\nWeek 2: ...\nLeave blank to auto-generate an authoritative NERDC/WAEC/JAMB/NUC curriculum.',
                          border: OutlineInputBorder(),
                          alignLabelWithHint: true,
                        ),
                      ),
                      const SizedBox(height: 8),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text(
                          'Mastery-Gated Progression by Default',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                        ),
                        subtitle: const Text(
                          'Students pass each topic checkpoint before unlocking the next week.',
                          style: TextStyle(fontSize: 11),
                        ),
                        value: strictSequential,
                        onChanged: (v) => setDialogState(() => strictSequential = v),
                      ),
                    ],
                  ),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: _creating ? null : () => Navigator.pop(dialogCtx),
                  child: const Text('Cancel'),
                ),
                ElevatedButton.icon(
                  onPressed: _creating
                      ? null
                      : () async {
                          final subj = subjectCtrl.text.trim();
                          if (subj.isEmpty) {
                            _toast('Please enter a subject or course title.', isError: true);
                            return;
                          }
                          setDialogState(() => _creating = true);
                          setState(() => _creating = true);
                          try {
                            final callable = FirebaseFunctions.instance.httpsCallable(
                              'parseSchemeOfWork',
                              options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
                            );
                            await callable.call({
                              'subject': subj,
                              'examType': selectedTerm,
                              'level': selectedLevel,
                              'term': selectedTerm,
                              'educationLevel': selectedEdLevel,
                              'schemeText': schemeCtrl.text.trim(),
                              'strictSequential': strictSequential,
                              'saveToStudent': false,
                              'saveAsTemplate': true,
                            });
                            if (dialogCtx.mounted) Navigator.pop(dialogCtx);
                            _toast('Published official "$subj ($selectedTerm)" template!');
                          } catch (e) {
                            _toast('Failed to publish template: $e', isError: true);
                          } finally {
                            if (mounted) setState(() => _creating = false);
                          }
                        },
                  icon: _creating
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.publish, size: 18),
                  label: Text(_creating ? 'Generating & Publishing...' : 'Generate & Publish'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0A66C2),
                    foregroundColor: Colors.white,
                  ),
                ),
              ],
            );
          },
        );
      },
    );

    subjectCtrl.dispose();
    schemeCtrl.dispose();
  }

  void _openPreviewDialog(String docId, Map<String, dynamic> data) {
    final modules = (data['modules'] as List<dynamic>?) ?? const [];
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${data['subject'] ?? 'Curriculum'} · ${data['term'] ?? data['examType'] ?? ''}'),
        content: SizedBox(
          width: 580,
          height: 460,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${data['level'] ?? ''}  •  ${data['totalTopics'] ?? 0} topics  •  ~${data['estimatedTotalHours'] ?? 20}h  •  Scope: ${data['scope'] ?? 'official'}',
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
                if ((data['overview'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    data['overview'].toString(),
                    style: const TextStyle(fontSize: 13),
                  ),
                ],
                const SizedBox(height: 14),
                for (final rawMod in modules)
                  if (rawMod is Map)
                    Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                        side: const BorderSide(color: Color(0xFFE2E8F0)),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              rawMod['title']?.toString() ?? 'Module',
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                            const SizedBox(height: 6),
                            for (final rawTop in ((rawMod['topics'] as List<dynamic>?) ?? const []))
                              if (rawTop is Map)
                                Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 3),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.circle, size: 6, color: Color(0xFF0A66C2)),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          rawTop['title']?.toString() ?? 'Topic',
                                          style: const TextStyle(fontSize: 12),
                                        ),
                                      ),
                                      if (rawTop['weekNumber'] != null)
                                        Text(
                                          'Wk ${rawTop['weekNumber']}',
                                          style: const TextStyle(
                                            fontSize: 11,
                                            color: Color(0xFF64748B),
                                          ),
                                        ),
                                      if (rawTop['isHighYield'] == true) ...[
                                        const SizedBox(width: 6),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 6,
                                            vertical: 2,
                                          ),
                                          decoration: BoxDecoration(
                                            color: Colors.amber.shade100,
                                            borderRadius: BorderRadius.circular(6),
                                          ),
                                          child: Text(
                                            'High-Yield',
                                            style: TextStyle(
                                              fontSize: 10,
                                              fontWeight: FontWeight.bold,
                                              color: Colors.amber.shade900,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                          ],
                        ),
                      ),
                    ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> _deleteTemplate(String docId, String title) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Curriculum Template?'),
        content: Text(
          'Remove "$title" from the template library? Existing student copies will not be deleted.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red.shade700),
            child: const Text('Delete', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await _db.collection('curriculum_templates').doc(docId).delete();
      _toast('Deleted "$title".');
    } catch (e) {
      _toast('Could not delete template: $e', isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Controls Bar
          Wrap(
            spacing: 12,
            runSpacing: 12,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              SizedBox(
                width: 280,
                child: TextField(
                  controller: _searchCtrl,
                  onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search, size: 18),
                    hintText: 'Search subject, level, term...',
                    isDense: true,
                    border: OutlineInputBorder(),
                    filled: true,
                    fillColor: Colors.white,
                  ),
                ),
              ),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'all', label: Text('All')),
                  ButtonSegment(value: 'official', label: Text('Official')),
                  ButtonSegment(value: 'institution', label: Text('Schools')),
                ],
                selected: {_scopeFilter},
                onSelectionChanged: (sel) => setState(() => _scopeFilter = sel.first),
              ),
              ElevatedButton.icon(
                onPressed: _creating ? null : _openCreateOfficialTemplateDialog,
                icon: const Icon(Icons.add_circle_outline, size: 18),
                label: const Text('Publish Official Curriculum'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0A66C2),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Live Templates List
          Expanded(
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: _db
                  .collection('curriculum_templates')
                  .orderBy('createdAt', descending: true)
                  .limit(80)
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (snapshot.hasError) {
                  return Center(
                    child: Text(
                      'Error loading curriculum templates: ${snapshot.error}',
                      style: TextStyle(color: Colors.red.shade700),
                    ),
                  );
                }

                final allDocs = snapshot.data?.docs ?? const [];
                final filtered = allDocs.where((doc) {
                  final d = doc.data();
                  final scope = (d['scope'] ?? 'official').toString();
                  if (_scopeFilter != 'all' && scope != _scopeFilter) return false;
                  if (_searchQuery.isEmpty) return true;
                  final hay =
                      '${d['subject'] ?? ''} ${d['level'] ?? ''} ${d['term'] ?? ''} ${d['examType'] ?? ''} ${d['createdByName'] ?? ''}'
                          .toLowerCase();
                  return hay.contains(_searchQuery);
                }).toList();

                if (filtered.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.library_books_outlined, size: 48, color: Colors.grey.shade400),
                        const SizedBox(height: 12),
                        const Text(
                          'No curriculum templates match your filter.',
                          style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF334155)),
                        ),
                        const SizedBox(height: 6),
                        const Text(
                          'Click "Publish Official Curriculum" to create NERDC, WAEC, JAMB, or University templates.',
                          style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                        ),
                      ],
                    ),
                  );
                }

                return ListView.separated(
                  itemCount: filtered.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, index) {
                    final doc = filtered[index];
                    final d = doc.data();
                    final subject = (d['subject'] ?? 'Untitled').toString();
                    final level = (d['level'] ?? 'Secondary').toString();
                    final term = (d['term'] ?? d['examType'] ?? 'Curriculum').toString();
                    final scope = (d['scope'] ?? 'official').toString();
                    final totalTopics = (d['totalTopics'] as num?)?.toInt() ?? 0;
                    final hours = (d['estimatedTotalHours'] as num?)?.toInt() ?? 20;
                    final strict = d['strictSequential'] == true;
                    final creator = (d['createdByName'] ?? 'Admin').toString();

                    return Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              color: (scope == 'official'
                                      ? const Color(0xFF10B981)
                                      : const Color(0xFF6366F1))
                                  .withAlpha(28),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Icon(
                              scope == 'official' ? Icons.verified_outlined : Icons.school_outlined,
                              color: scope == 'official'
                                  ? const Color(0xFF047857)
                                  : const Color(0xFF4338CA),
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Wrap(
                                  spacing: 8,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Text(
                                      subject,
                                      style: const TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.bold,
                                        color: Color(0xFF0F172A),
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 2,
                                      ),
                                      decoration: BoxDecoration(
                                        color: scope == 'official'
                                            ? const Color(0xFFD1FAE5)
                                            : const Color(0xFFE0E7FF),
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: Text(
                                        scope == 'official' ? 'Official' : 'School Template',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.bold,
                                          color: scope == 'official'
                                              ? const Color(0xFF065F46)
                                              : const Color(0xFF3730A3),
                                        ),
                                      ),
                                    ),
                                    if (strict)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 7,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: Colors.amber.shade100,
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        child: Text(
                                          'Mastery-Gated',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w600,
                                            color: Colors.amber.shade900,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '$level  •  $term  •  $totalTopics topics (~${hours}h)  •  By $creator',
                                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                                ),
                              ],
                            ),
                          ),
                          OutlinedButton.icon(
                            onPressed: () => _openPreviewDialog(doc.id, d),
                            icon: const Icon(Icons.visibility_outlined, size: 16),
                            label: const Text('Inspect'),
                          ),
                          const SizedBox(width: 8),
                          IconButton(
                            tooltip: 'Delete template',
                            onPressed: () => _deleteTemplate(doc.id, subject),
                            icon: Icon(Icons.delete_outline, color: Colors.red.shade600),
                          ),
                        ],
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
