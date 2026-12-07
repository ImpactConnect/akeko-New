import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/syllabus_service.dart';

/// Mobile bottom sheet allowing Secondary & Higher Ed students to:
/// 1) Generate / Paste a Term Scheme of Work or University Course Outline (`parseSchemeOfWork`)
/// 2) Adopt an Official or School Curriculum Template (`assignCurriculumToStudents`)
class AddSyllabusSheet extends StatefulWidget {
  final VoidCallback? onCreated;

  const AddSyllabusSheet({super.key, this.onCreated});

  static Future<void> show(BuildContext context, {VoidCallback? onCreated}) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => AddSyllabusSheet(onCreated: onCreated),
    );
  }

  @override
  State<AddSyllabusSheet> createState() => _AddSyllabusSheetState();
}

class _AddSyllabusSheetState extends State<AddSyllabusSheet>
    with SingleTickerProviderStateMixin {
  late TabController _tabCtrl;
  final SyllabusService _service = SyllabusService();
  final TextEditingController _subjectCtrl = TextEditingController();
  final TextEditingController _courseCodeCtrl = TextEditingController();
  final TextEditingController _creditUnitsCtrl = TextEditingController(text: '3');
  final TextEditingController _schemeCtrl = TextEditingController();

  String _educationLevel = 'Secondary';
  String _level = 'SS2';
  String _term = 'First Term';
  String? _institutionId;
  List<String> _profileSubjects = [];
  bool _strictSequential = false;
  bool _busy = false;

  List<Map<String, dynamic>> _templates = [];
  bool _loadingTemplates = true;
  String? _adoptingId;

  static const List<String> _secondaryTerms = [
    'First Term',
    'Second Term',
    'Third Term',
    'WAEC / SSCE',
    'JAMB UTME',
    'NECO',
  ];

  static const List<String> _higherEdTerms = [
    'First Semester',
    'Second Semester',
    'Professional Exam',
    'Custom Course',
  ];

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    _hydrateProfileAndTemplates();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _subjectCtrl.dispose();
    _courseCodeCtrl.dispose();
    _creditUnitsCtrl.dispose();
    _schemeCtrl.dispose();
    super.dispose();
  }

  bool get _isHigherEd =>
      _educationLevel == 'Undergraduate' || _educationLevel == 'Graduate';

  Future<void> _hydrateProfileAndTemplates() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid != null) {
      try {
        final snap = await FirebaseFirestore.instance.collection('users').doc(uid).get();
        final d = snap.data() ?? {};
        final ed = (d['educationLevel'] ?? 'Secondary').toString();
        final higher = ed == 'Undergraduate' || ed == 'Graduate';
        final rawList = higher
            ? ((d['currentCourses'] as List<dynamic>?) ?? const [])
            : ((d['currentSubjects'] as List<dynamic>?) ?? const []);
        final instId = d['institutionId']?.toString();

        if (mounted) {
          setState(() {
            _educationLevel = ed;
            _institutionId = instId;
            _level = higher
                ? (d['currentLevel']?.toString() ?? '100 Level')
                : (d['currentClass']?.toString() ?? 'SS2');
            _term = higher ? 'First Semester' : 'First Term';
            _profileSubjects = rawList.map((e) => e.toString()).toList();
          });
        }
      } catch (_) {}
    }

    final tmpls = await _service.fetchCurriculumTemplates(institutionId: _institutionId);
    if (mounted) {
      setState(() {
        _templates = tmpls;
        _loadingTemplates = false;
      });
    }
  }

  Future<void> _buildSyllabus() async {
    final subj = _subjectCtrl.text.trim();
    if (subj.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a subject or course title.')),
      );
      return;
    }
    setState(() => _busy = true);
    try {
      await _service.parseAndCreateSyllabus(
        subject: subj,
        examType: _term,
        level: _level,
        term: _term,
        educationLevel: _educationLevel,
        schemeText: _schemeCtrl.text.trim(),
        strictSequential: _strictSequential,
        courseCode: _isHigherEd ? _courseCodeCtrl.text.trim() : null,
        creditUnits: _isHigherEd ? int.tryParse(_creditUnitsCtrl.text.trim()) : null,
      );
      if (!mounted) return;
      Navigator.pop(context);
      widget.onCreated?.call();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Created "$subj ($_term)" Syllabus Study Path!'),
          backgroundColor: const Color(0xFF059669),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not create syllabus: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _adoptTemplate(Map<String, dynamic> tmpl) async {
    final id = tmpl['id'].toString();
    setState(() => _adoptingId = id);
    try {
      await _service.adoptCurriculumTemplate(
        id,
        strictSequential: tmpl['strictSequential'] == true,
      );
      if (!mounted) return;
      Navigator.pop(context);
      widget.onCreated?.call();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Added "${tmpl['subject']}" to your study path!'),
          backgroundColor: const Color(0xFF059669),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not adopt template: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _adoptingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final terms = _isHigherEd ? _higherEdTerms : _secondaryTerms;
    final activeTerm = terms.contains(_term) ? _term : terms.first;

    return Container(
      height: MediaQuery.of(context).size.height * 0.86,
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF151C2C) : Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 10, 4),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _isHigherEd ? 'Add Course Syllabus' : 'Add / Build Study Syllabus',
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
          ),
          TabBar(
            controller: _tabCtrl,
            tabs: [
              const Tab(text: 'AI Builder / Paste Scheme'),
              Tab(text: 'Official & School (${_templates.length})'),
            ],
          ),
          Expanded(
            child: TabBarView(
              controller: _tabCtrl,
              children: [
                // Tab 1: AI Builder / Paste Scheme of Work
                SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (_profileSubjects.isNotEmpty) ...[
                        const Text(
                          'Quick Pick From Your Profile',
                          style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: _profileSubjects
                              .map((s) => ActionChip(
                                    label: Text(s, style: const TextStyle(fontSize: 12)),
                                    onPressed: () => setState(() => _subjectCtrl.text = s),
                                  ))
                              .toList(),
                        ),
                        const SizedBox(height: 12),
                      ],
                      TextField(
                        controller: _subjectCtrl,
                        decoration: InputDecoration(
                          labelText: _isHigherEd ? 'Course Title *' : 'Subject *',
                          hintText: _isHigherEd ? 'e.g. Data Structures' : 'e.g. Physics',
                          border: const OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      DropdownButtonFormField<String>(
                        initialValue: activeTerm,
                        decoration: InputDecoration(
                          labelText: _isHigherEd ? 'Semester / Track' : 'Term or Exam Focus',
                          border: const OutlineInputBorder(),
                        ),
                        items: terms
                            .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _term = v);
                        },
                      ),
                      if (_isHigherEd) ...[
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _courseCodeCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Course Code',
                                  hintText: 'e.g. CSC 201',
                                  border: OutlineInputBorder(),
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            SizedBox(
                              width: 110,
                              child: TextField(
                                controller: _creditUnitsCtrl,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                  labelText: 'Units',
                                  border: OutlineInputBorder(),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                      const SizedBox(height: 12),
                      TextField(
                        controller: _schemeCtrl,
                        maxLines: 5,
                        decoration: const InputDecoration(
                          labelText: 'Paste Scheme of Work / Course Outline (optional)',
                          hintText:
                              'Week 1: ...\nWeek 2: ...\nLeave blank to auto-generate a full NERDC / WAEC / JAMB or NUC curriculum.',
                          border: OutlineInputBorder(),
                          alignLabelWithHint: true,
                        ),
                      ),
                      const SizedBox(height: 8),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text(
                          'Mastery-Gated Progression',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                        ),
                        subtitle: const Text(
                          'Lock next topic until passing the current topic checkpoint.',
                          style: TextStyle(fontSize: 11),
                        ),
                        value: _strictSequential,
                        onChanged: (v) => setState(() => _strictSequential = v),
                      ),
                      const SizedBox(height: 14),
                      ElevatedButton.icon(
                        onPressed: _busy ? null : _buildSyllabus,
                        icon: _busy
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.auto_awesome, size: 18),
                        label: Text(_busy ? 'Structuring Syllabus...' : 'Create Syllabus Path'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF0A66C2),
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                        ),
                      ),
                    ],
                  ),
                ),

                // Tab 2: Official & School Curriculum Templates
                _loadingTemplates
                    ? const Center(child: CircularProgressIndicator())
                    : _templates.isEmpty
                        ? const Center(
                            child: Padding(
                              padding: EdgeInsets.all(24),
                              child: Text(
                                'No official or school templates published yet. Use the AI Builder tab to generate or paste your syllabus!',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: Colors.grey),
                              ),
                            ),
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.all(16),
                            itemCount: _templates.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 10),
                            itemBuilder: (_, idx) {
                              final t = _templates[idx];
                              final id = t['id'].toString();
                              final scope = (t['scope'] ?? 'official').toString();
                              return ListTile(
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                  side: BorderSide(
                                    color: isDark ? Colors.white12 : const Color(0xFFE2E8F0),
                                  ),
                                ),
                                title: Text(
                                  t['subject']?.toString() ?? 'Curriculum',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                ),
                                subtitle: Text(
                                  '${scope == 'official' ? 'Official' : 'School'} · ${t['level'] ?? ''} · ${t['term'] ?? t['examType'] ?? ''} · ${t['totalTopics'] ?? 0} topics',
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                                trailing: ElevatedButton(
                                  onPressed: _adoptingId == id ? null : () => _adoptTemplate(t),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: const Color(0xFF0A66C2),
                                    foregroundColor: Colors.white,
                                  ),
                                  child: Text(_adoptingId == id ? '...' : 'Add'),
                                ),
                              );
                            },
                          ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
