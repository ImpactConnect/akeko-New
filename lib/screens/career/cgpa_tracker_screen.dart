import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

/// Native CGPA Calculator & Semester Tracker synced with `users/{uid}/cgpa_courses`.
/// Supports Nigerian 5.0 scale and 4.0 international scale.
class CgpaTrackerScreen extends StatefulWidget {
  const CgpaTrackerScreen({super.key});

  @override
  State<CgpaTrackerScreen> createState() => _CgpaTrackerScreenState();
}

class _CgpaTrackerScreenState extends State<CgpaTrackerScreen> {
  final _db = FirebaseFirestore.instance;
  double _scale = 5.0;
  bool _loading = true;
  List<Map<String, dynamic>> _courses = [];

  static const Map<String, double> _points5 = {
    'A': 5.0,
    'B': 4.0,
    'C': 3.0,
    'D': 2.0,
    'E': 1.0,
    'F': 0.0,
  };

  static const Map<String, double> _points4 = {
    'A': 4.0,
    'B': 3.0,
    'C': 2.0,
    'D': 1.0,
    'F': 0.0,
  };

  @override
  void initState() {
    super.initState();
    _loadCourses();
  }

  Future<void> _loadCourses() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    try {
      final snap = await _db
          .collection('users')
          .doc(uid)
          .collection('cgpa_courses')
          .orderBy('createdAt', descending: true)
          .get();
      if (mounted) {
        setState(() {
          _courses = snap.docs.map((d) => {'id': d.id, ...d.data()}).toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  double get _cgpa {
    final table = _scale == 5.0 ? _points5 : _points4;
    double totalPoints = 0;
    int totalUnits = 0;
    for (final c in _courses) {
      final units = (c['units'] as num?)?.toInt() ?? 0;
      final grade = (c['grade'] ?? 'A').toString().toUpperCase();
      final gp = table[grade] ?? 0.0;
      totalPoints += gp * units;
      totalUnits += units;
    }
    return totalUnits == 0 ? 0.0 : totalPoints / totalUnits;
  }

  String get _classStanding {
    final g = _cgpa;
    if (_scale == 5.0) {
      if (g >= 4.5) return 'First Class Honours';
      if (g >= 3.5) return 'Second Class Upper (2:1)';
      if (g >= 2.4) return 'Second Class Lower (2:2)';
      if (g >= 1.5) return 'Third Class';
      return 'Pass / Needs Boost';
    } else {
      if (g >= 3.6) return 'First Class / Summa Cum Laude';
      if (g >= 3.0) return 'Second Class Upper (2:1)';
      if (g >= 2.0) return 'Second Class Lower (2:2)';
      return 'Needs Boost';
    }
  }

  Future<void> _addCourseDialog() async {
    final codeCtrl = TextEditingController();
    final unitsCtrl = TextEditingController(text: '3');
    String grade = 'A';
    final grades = (_scale == 5.0 ? _points5 : _points4).keys.toList();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (dCtx, setDState) => AlertDialog(
          title: const Text('Add Course'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: codeCtrl,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                  labelText: 'Course Code / Title (e.g. MTH 101)',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: unitsCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(
                  labelText: 'Credit Units',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                value: grade,
                decoration: const InputDecoration(
                  labelText: 'Grade',
                  border: OutlineInputBorder(),
                ),
                items: grades
                    .map((g) => DropdownMenuItem(value: g, child: Text('Grade $g')))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setDState(() => grade = v);
                },
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dCtx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dCtx, true),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );

    if (ok == true) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final units = int.tryParse(unitsCtrl.text.trim()) ?? 3;
      await _db.collection('users').doc(uid).collection('cgpa_courses').add({
        'code': codeCtrl.text.trim().isEmpty ? 'COURSE' : codeCtrl.text.trim(),
        'units': units.clamp(1, 12),
        'grade': grade,
        'createdAt': FieldValue.serverTimestamp(),
      });
      await _loadCourses();
    }
  }

  Future<void> _deleteCourse(String id) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    await _db.collection('users').doc(uid).collection('cgpa_courses').doc(id).delete();
    await _loadCourses();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('CGPA Tracker'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: SegmentedButton<double>(
              segments: const [
                ButtonSegment(value: 5.0, label: Text('5.0')),
                ButtonSegment(value: 4.0, label: Text('4.0')),
              ],
              selected: {_scale},
              onSelectionChanged: (s) => setState(() => _scale = s.first),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            width: double.infinity,
            margin: const EdgeInsets.all(16),
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Column(
              children: [
                Text(
                  _cgpa.toStringAsFixed(2),
                  style: theme.textTheme.displaySmall?.copyWith(
                    color: colors.primary,
                    fontSize: 38,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${_courses.isEmpty ? 'Add courses below' : _classStanding} · ${_scale.toStringAsFixed(1)} Scale',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _courses.isEmpty
                    ? Center(
                        child: Text(
                          'Tap "Add Course" to track your CGPA across semesters.',
                          style: theme.textTheme.bodySmall,
                        ),
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 80),
                        itemCount: _courses.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, idx) {
                          final c = _courses[idx];
                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                            decoration: BoxDecoration(
                              color: colors.surface,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: colors.outlineVariant),
                            ),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  backgroundColor: colors.primary.withValues(alpha: 0.14),
                                  child: Text(
                                    (c['grade'] ?? 'A').toString(),
                                    style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: colors.primary,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (c['code'] ?? 'Course').toString(),
                                        style: const TextStyle(fontWeight: FontWeight.w700),
                                      ),
                                      Text(
                                        '${c['units'] ?? 3} Credit Units',
                                        style: theme.textTheme.bodySmall,
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  icon: Icon(Icons.delete_outline, color: colors.error),
                                  onPressed: () => _deleteCourse(c['id'].toString()),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _addCourseDialog,
        icon: const Icon(Icons.add),
        label: const Text('Add Course'),
      ),
    );
  }
}
