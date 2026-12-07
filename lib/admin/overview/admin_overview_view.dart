import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Executive KPI Overview tab for Akeko+ Super-Admin Panel.
/// Displays live breakdowns across Roles, Student Education Tracks,
/// Registration v2 Completeness, Institutions, and Parent-Child Links.
class AdminOverviewView extends StatefulWidget {
  final ValueChanged<int>? onNavigateTab;

  const AdminOverviewView({super.key, this.onNavigateTab});

  @override
  State<AdminOverviewView> createState() => _AdminOverviewViewState();
}

class _AdminOverviewViewState extends State<AdminOverviewView> {
  final _db = FirebaseFirestore.instance;
  bool _loading = true;
  String? _error;

  int _totalUsers = 0;
  final Map<String, int> _roleCounts = {};
  final Map<String, int> _educationCounts = {
    'Secondary': 0,
    'Undergraduate': 0,
    'Graduate': 0,
    'Unset / Legacy': 0,
  };
  int _studentsCompleteV2 = 0;
  int _studentsIncomplete = 0;

  int _totalInstitutions = 0;
  int _pilotInstitutions = 0;
  int _verifiedInstitutions = 0;
  int _totalSeatCapacity = 0;

  int _activeParentLinks = 0;
  int _managedChildLinks = 0;

  @override
  void initState() {
    super.initState();
    _loadMetrics();
  }

  String _normalizeLevel(String? raw) {
    final v = (raw ?? '').toLowerCase();
    if (v.isEmpty) return 'Unset / Legacy';
    if (v.contains('second') || v.contains('high') || v.contains('ss') || v.contains('jss')) {
      return 'Secondary';
    }
    if (v.contains('grad') && !v.contains('undergrad')) {
      return 'Graduate';
    }
    if (v.contains('undergrad') || v.contains('terti') || v.contains('univ') || v.contains('poly')) {
      return 'Undergraduate';
    }
    return 'Unset / Legacy';
  }

  bool _isStudentProfileComplete(Map<String, dynamic> d) {
    final ed = (d['educationLevel'] ?? '').toString().trim();
    final country = (d['country'] ?? '').toString().trim();
    final state = (d['state'] ?? '').toString().trim();
    final city = (d['city'] ?? '').toString().trim();
    if (ed.isEmpty || country.isEmpty || state.isEmpty || city.isEmpty) {
      return false;
    }
    final norm = _normalizeLevel(ed);
    if (norm == 'Secondary') {
      final cls = (d['currentClass'] ?? '').toString().trim();
      final subs = (d['currentSubjects'] as List?) ?? [];
      return cls.isNotEmpty && subs.isNotEmpty;
    }
    if (norm == 'Undergraduate') {
      final inst = (d['institution'] ?? '').toString().trim();
      final disc = (d['discipline'] ?? d['course'] ?? '').toString().trim();
      final lvl = (d['currentLevel'] ?? '').toString().trim();
      final courses = (d['currentCourses'] as List?) ?? [];
      return inst.isNotEmpty && disc.isNotEmpty && lvl.isNotEmpty && courses.isNotEmpty;
    }
    if (norm == 'Graduate') {
      final disc = (d['discipline'] ?? d['course'] ?? '').toString().trim();
      final goal = (d['primaryGoal'] ?? '').toString().trim();
      final skills = (d['skills'] as List?) ?? [];
      return disc.isNotEmpty && goal.isNotEmpty && skills.isNotEmpty;
    }
    return false;
  }

  Future<void> _loadMetrics() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final results = await Future.wait([
        _db.collection('users').get(),
        _db.collection('institutions').get(),
        _db.collection('parent_child_links').get(),
      ]);

      final usersSnap = results[0];
      final instSnap = results[1];
      final linksSnap = results[2];

      final roleCounts = <String, int>{};
      final edCounts = <String, int>{
        'Secondary': 0,
        'Undergraduate': 0,
        'Graduate': 0,
        'Unset / Legacy': 0,
      };
      int completeV2 = 0;
      int incomplete = 0;

      for (final doc in usersSnap.docs) {
        final d = doc.data();
        final role = (d['role'] ?? 'student').toString().toLowerCase();
        roleCounts[role] = (roleCounts[role] ?? 0) + 1;

        if (role == 'student') {
          final norm = _normalizeLevel(d['educationLevel']?.toString());
          edCounts[norm] = (edCounts[norm] ?? 0) + 1;
          if (_isStudentProfileComplete(d)) {
            completeV2++;
          } else {
            incomplete++;
          }
        }
      }

      int pilotInst = 0;
      int verifiedInst = 0;
      int totalSeats = 0;
      for (final doc in instSnap.docs) {
        final d = doc.data();
        if (d['verificationStatus'] == 'verified') {
          verifiedInst++;
        } else {
          pilotInst++;
        }
        totalSeats += (d['seatLimit'] is num) ? (d['seatLimit'] as num).toInt() : 25;
      }

      int activeLinks = 0;
      int managedLinks = 0;
      for (final doc in linksSnap.docs) {
        final d = doc.data();
        if (d['status'] == 'active') {
          activeLinks++;
          if (d['linkType'] == 'managed') managedLinks++;
        }
      }

      if (!mounted) return;
      setState(() {
        _totalUsers = usersSnap.size;
        _roleCounts
          ..clear()
          ..addAll(roleCounts);
        _educationCounts
          ..clear()
          ..addAll(edCounts);
        _studentsCompleteV2 = completeV2;
        _studentsIncomplete = incomplete;
        _totalInstitutions = instSnap.size;
        _pilotInstitutions = pilotInst;
        _verifiedInstitutions = verifiedInst;
        _totalSeatCapacity = totalSeats;
        _activeParentLinks = activeLinks;
        _managedChildLinks = managedLinks;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Failed to load metrics: $e';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final totalStudents = _studentsCompleteV2 + _studentsIncomplete;
    final completionPct = totalStudents > 0
        ? ((_studentsCompleteV2 / totalStudents) * 100).round()
        : 0;

    return Scaffold(
      backgroundColor: const Color(0xFFF5F6FA),
      body: RefreshIndicator(
        onRefresh: _loadMetrics,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Multi-Persona Ecosystem Overview',
                        style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                              fontWeight: FontWeight.bold,
                            ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Live metrics across Secondary, Higher Education, Graduate, Parent & School accounts',
                        style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                      ),
                    ],
                  ),
                  FilledButton.icon(
                    onPressed: _loading ? null : _loadMetrics,
                    icon: const Icon(Icons.refresh, size: 18),
                    label: const Text('Refresh Metrics'),
                    style: FilledButton.styleFrom(backgroundColor: Colors.deepPurple),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              if (_error != null)
                Card(
                  color: Colors.red.shade50,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(_error!, style: TextStyle(color: Colors.red.shade900)),
                  ),
                ),
              if (_loading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 80),
                  child: Center(child: CircularProgressIndicator()),
                )
              else ...[
                // Top 4 KPI Cards
                Wrap(
                  spacing: 16,
                  runSpacing: 16,
                  children: [
                    _kpiCard(
                      title: 'Total Platform Users',
                      value: '$_totalUsers',
                      subtitle:
                          'Students: ${_roleCounts['student'] ?? 0} • Mentors: ${_roleCounts['mentor'] ?? 0}',
                      icon: Icons.people,
                      color: Colors.deepPurple,
                    ),
                    _kpiCard(
                      title: 'Registration v2 Completion',
                      value: '$completionPct%',
                      subtitle:
                          '$_studentsCompleteV2 complete • $_studentsIncomplete pending dialog',
                      icon: Icons.verified_outlined,
                      color: completionPct >= 70 ? Colors.green : Colors.orange,
                    ),
                    _kpiCard(
                      title: 'Schools & Institutions',
                      value: '$_totalInstitutions',
                      subtitle:
                          '$_verifiedInstitutions verified • $_pilotInstitutions pilot ($_totalSeatCapacity seats)',
                      icon: Icons.apartment,
                      color: Colors.indigo,
                    ),
                    _kpiCard(
                      title: 'Active Parent-Child Links',
                      value: '$_activeParentLinks',
                      subtitle:
                          '$_managedChildLinks managed PIN • ${_activeParentLinks - _managedChildLinks} linked',
                      icon: Icons.family_restroom,
                      color: Colors.teal,
                    ),
                  ],
                ),
                const SizedBox(height: 24),

                // Two-column Breakdown: Education Tracks + Role Distribution
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Card(
                        elevation: 1,
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Student Education Track Breakdown',
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Powers adaptive dashboards, CBT exams, CGPA forecaster & career tools',
                                style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                              ),
                              const SizedBox(height: 16),
                              ..._educationCounts.entries.map((entry) {
                                final pct = totalStudents > 0
                                    ? entry.value / totalStudents
                                    : 0.0;
                                final color = entry.key == 'Secondary'
                                    ? Colors.purple
                                    : entry.key == 'Undergraduate'
                                        ? Colors.blue
                                        : entry.key == 'Graduate'
                                            ? Colors.teal
                                            : Colors.amber.shade700;
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 14),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text(entry.key,
                                              style: const TextStyle(fontWeight: FontWeight.w600)),
                                          Text(
                                            '${entry.value} (${(pct * 100).round()}%)',
                                            style: TextStyle(color: Colors.grey.shade700),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 6),
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(6),
                                        child: LinearProgressIndicator(
                                          value: pct,
                                          minHeight: 8,
                                          backgroundColor: Colors.grey.shade200,
                                          valueColor: AlwaysStoppedAnimation(color),
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              }),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      child: Card(
                        elevation: 1,
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'User Roles Distribution',
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'All personas active across Web & Mobile platforms',
                                style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                              ),
                              const SizedBox(height: 16),
                              Wrap(
                                spacing: 10,
                                runSpacing: 10,
                                children: [
                                  'student',
                                  'parent',
                                  'institution_admin',
                                  'teacher',
                                  'mentor',
                                  'admin',
                                ].map((role) {
                                  final count = _roleCounts[role] ?? 0;
                                  return Chip(
                                    avatar: CircleAvatar(
                                      backgroundColor: Colors.deepPurple.shade100,
                                      child: Text(
                                        '$count',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.bold,
                                          color: Colors.deepPurple,
                                        ),
                                      ),
                                    ),
                                    label: Text(role.replaceAll('_', ' ').toUpperCase()),
                                  );
                                }).toList(),
                              ),
                              const SizedBox(height: 20),
                              const Divider(),
                              const SizedBox(height: 12),
                              const Text(
                                'Quick Admin Actions',
                                style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 10,
                                runSpacing: 10,
                                children: [
                                  if (widget.onNavigateTab != null) ...[
                                    OutlinedButton.icon(
                                      onPressed: () => widget.onNavigateTab!(2),
                                      icon: const Icon(Icons.people, size: 16),
                                      label: const Text('Inspect Users'),
                                    ),
                                    OutlinedButton.icon(
                                      onPressed: () => widget.onNavigateTab!(3),
                                      icon: const Icon(Icons.apartment, size: 16),
                                      label: Text('Verify Schools ($_pilotInstitutions)'),
                                    ),
                                    OutlinedButton.icon(
                                      onPressed: () => widget.onNavigateTab!(4),
                                      icon: const Icon(Icons.family_restroom, size: 16),
                                      label: const Text('Manage Families'),
                                    ),
                                    OutlinedButton.icon(
                                      onPressed: () => widget.onNavigateTab!(8),
                                      icon: const Icon(Icons.notifications_active, size: 16),
                                      label: const Text('Targeted Broadcast'),
                                    ),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _kpiCard({
    required String title,
    required String value,
    required String subtitle,
    required IconData icon,
    required Color color,
  }) {
    return SizedBox(
      width: 265,
      child: Card(
        elevation: 1,
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: Colors.grey.shade700,
                    ),
                  ),
                  CircleAvatar(
                    radius: 16,
                    backgroundColor: color.withValues(alpha: 0.12),
                    child: Icon(icon, size: 18, color: color),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                value,
                style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 6),
              Text(
                subtitle,
                style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
