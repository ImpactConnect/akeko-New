import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../services/exam_ai_service.dart';
import 'exam_question_page.dart';
import 'jamb_marathon_screen.dart';

/// Unified mobile hub for Web-parity Exam Prep extensions:
/// 1) Assigned Scheduled Exams (`scheduled_exams`)
/// 2) Peer / School / Group CBT Challenges (`exam_challenges`)
/// 3) Mistake Vault & Weakness Review (`users/{uid}/weakness_progress`)
class ExamHubExtensionsScreen extends StatefulWidget {
  final int initialTab;

  const ExamHubExtensionsScreen({super.key, this.initialTab = 0});

  @override
  State<ExamHubExtensionsScreen> createState() =>
      _ExamHubExtensionsScreenState();
}

class _ExamHubExtensionsScreenState extends State<ExamHubExtensionsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _db = FirebaseFirestore.instance;
  final _ai = ExamAIService();
  final _codeCtrl = TextEditingController();

  bool _loading = true;
  bool _joiningChallenge = false;
  List<Map<String, dynamic>> _scheduledExams = [];
  List<Map<String, dynamic>> _challenges = [];
  List<Map<String, dynamic>> _mistakeVault = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 3,
      vsync: this,
      initialIndex: widget.initialTab.clamp(0, 2),
    );
    _loadAll();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _codeCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    if (mounted) setState(() => _loading = true);

    try {
      Future<QuerySnapshot<Map<String, dynamic>>?> safeQuery(
        Future<QuerySnapshot<Map<String, dynamic>>> f,
      ) async {
        try {
          return await f;
        } catch (_) {
          return null;
        }
      }

      final results = await Future.wait([
        safeQuery(
          _db
              .collection('scheduled_exams')
              .where('targetUids', arrayContains: uid)
              .limit(30)
              .get(),
        ),
        safeQuery(
          _db
              .collection('exam_challenges')
              .where('targetUids', arrayContains: uid)
              .limit(30)
              .get(),
        ),
        safeQuery(
          _db
              .collection('users')
              .doc(uid)
              .collection('weakness_progress')
              .limit(40)
              .get(),
        ),
      ]);

      final schedSnap = results[0];
      final chalSnap = results[1];
      final weakSnap = results[2];

      final vault = (weakSnap?.docs ?? const [])
          .map((d) => {'id': d.id, ...d.data()})
          .where((m) {
            final pct = (m['scorePercent'] ?? m['ewmaAccuracy'] ?? m['masteryPercent'] ?? 0) as num;
            final cls = (m['classification'] ?? '').toString().toLowerCase();
            return cls == 'weakness' || pct < 65;
          })
          .toList()
        ..sort((a, b) {
          final pa = (a['scorePercent'] ?? a['ewmaAccuracy'] ?? 50) as num;
          final pb = (b['scorePercent'] ?? b['ewmaAccuracy'] ?? 50) as num;
          return pa.compareTo(pb);
        });

      if (mounted) {
        setState(() {
          _scheduledExams = (schedSnap?.docs ?? const [])
              .map((d) => {'id': d.id, ...d.data()})
              .toList();
          _challenges = (chalSnap?.docs ?? const [])
              .map((d) => {'id': d.id, ...d.data()})
              .toList();
          _mistakeVault = vault;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _joinChallengeByCode(String rawCode) async {
    final code = rawCode.trim().toUpperCase();
    if (code.isEmpty || _joiningChallenge) return;

    setState(() => _joiningChallenge = true);
    try {
      await _ai.startPeerChallengeAttempt(code);
      final snap = await _db.collection('exam_challenges').doc(code).get();
      if (!snap.exists) {
        throw Exception('Challenge "$code" was not found.');
      }
      final c = snap.data() ?? {};
      final rawQs = (c['questions'] as List?) ?? const [];
      final questions = rawQs
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();

      if (!mounted) return;
      if (questions.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Challenge joined! No questions attached yet.'),
          ),
        );
        return;
      }

      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => ExamPrepQuestionPage(
            exam: (c['examType'] ?? 'CBT Challenge').toString(),
            subject: (c['subject'] ?? 'General').toString(),
            questionCount: questions.length,
            mode: 'Exam',
            durationMinutes: (c['durationMinutes'] as num?)?.toInt() ?? 30,
            questions: questions,
            challengeCode: _codeCtrl.text.trim().toUpperCase(),
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.toString().replaceFirst('Exception: ', '')),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _joiningChallenge = false);
    }
  }

  void _launchScheduledExam(Map<String, dynamic> exam) {
    final rawQs = (exam['questions'] as List?) ?? const [];
    final questions = rawQs
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ExamPrepQuestionPage(
          exam: (exam['examType'] ?? 'Scheduled Exam').toString(),
          subject: (exam['subject'] ?? 'General').toString(),
          questionCount: questions.isNotEmpty
              ? questions.length
              : ((exam['questionCount'] as num?)?.toInt() ?? 20),
          mode: 'Exam',
          durationMinutes: (exam['durationMinutes'] as num?)?.toInt() ?? 30,
          questions: questions.isNotEmpty ? questions : null,
          scheduledExamId: exam['id']?.toString(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Exams, Challenges & Vault'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Assigned'),
            Tab(text: 'Challenges'),
            Tab(text: 'Mistake Vault'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabController,
              children: [
                _buildScheduledTab(theme, colors),
                _buildChallengesTab(theme, colors),
                _buildMistakeVaultTab(theme, colors),
              ],
            ),
    );
  }

  Widget _buildScheduledTab(ThemeData theme, ColorScheme colors) {
    final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
    if (_scheduledExams.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            'No scheduled school or parent exams assigned to you yet.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(color: colors.onSurfaceVariant),
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _scheduledExams.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, idx) {
          final e = _scheduledExams[idx];
          final submissions = Map<String, dynamic>.from(e['submissions'] as Map? ?? const {});
          final mySub = submissions[uid] is Map
              ? Map<String, dynamic>.from(submissions[uid] as Map)
              : null;
          final due = e['dueDate'] is Timestamp
              ? DateFormat('MMM d, y · h:mm a').format((e['dueDate'] as Timestamp).toDate())
              : 'No deadline';

          return Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        (e['title'] ?? 'Assigned Exam').toString(),
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    if (mySub != null)
                      Chip(
                        label: Text('${mySub['scorePercent'] ?? 0}% Done'),
                        visualDensity: VisualDensity.compact,
                      ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  '${e['subject'] ?? 'General'} · ${e['examType'] ?? 'CBT'} · Due: $due',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                FilledButton.tonalIcon(
                  onPressed: () => _launchScheduledExam(e),
                  icon: const Icon(Icons.play_arrow_rounded, size: 18),
                  label: Text(mySub != null ? 'Review / Retake' : 'Start Assigned Exam'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildChallengesTab(ThemeData theme, ColorScheme colors) {
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Join Peer or Class CBT Challenge',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Text(
                  'Enter the challenge code shared by your teacher, study group, or friend.',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _codeCtrl,
                        textCapitalization: TextCapitalization.characters,
                        decoration: const InputDecoration(
                          hintText: 'e.g. CHL-8421',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    FilledButton(
                      onPressed: _joiningChallenge
                          ? null
                          : () => _joinChallengeByCode(_codeCtrl.text),
                      child: Text(_joiningChallenge ? 'Joining...' : 'Join'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (_challenges.isEmpty)
            Padding(
              padding: const EdgeInsets.all(20),
              child: Text(
                'No invited challenges yet. Enter a code above to compete.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodySmall,
              ),
            )
          else
            ..._challenges.map((c) {
              final entries = Map<String, dynamic>.from(c['entries'] as Map? ?? const {});
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: colors.surface,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: colors.outlineVariant),
                ),
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    (c['title'] ?? c['id']).toString(),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text(
                    '${c['subject'] ?? 'General'} · Code: ${c['id']} · ${entries.length} submitted',
                  ),
                  trailing: FilledButton.tonal(
                    onPressed: () => _joinChallengeByCode(c['id'].toString()),
                    child: const Text('Play'),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildMistakeVaultTab(ThemeData theme, ColorScheme colors) {
    if (_mistakeVault.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            'Your Mistake Vault is clear! Complete CBT mocks to automatically isolate weak topics here.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(color: colors.onSurfaceVariant),
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _mistakeVault.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, idx) {
          final w = _mistakeVault[idx];
          final subject = (w['subject'] ?? 'General').toString();
          final topic = (w['topic'] ?? w['id']).toString();
          final pct = ((w['scorePercent'] ?? w['ewmaAccuracy'] ?? w['masteryPercent'] ?? 0) as num).round();

          return Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: colors.error.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '$pct%',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: colors.error,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        topic,
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                      ),
                      Text(subject, style: theme.textTheme.bodySmall),
                    ],
                  ),
                ),
                FilledButton.tonal(
                  onPressed: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => const JambMarathonScreen(isWeaknessDrill: true),
                      ),
                    );
                  },
                  child: const Text('Drill'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
