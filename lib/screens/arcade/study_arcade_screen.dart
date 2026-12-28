import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

/// Akeko+ Study Arcade & Gamification Screen (Web Parity):
/// - Weekly XP Leagues (`getWeeklyLeagueBoard`)
/// - School Honor Roll (`getSchoolHonorRoll`)
/// - AI Quick Blitz / Gamified Activity (`generateGamifiedActivity` + `evaluateGamifiedResponse`)
class StudyArcadeScreen extends StatefulWidget {
  const StudyArcadeScreen({super.key});

  @override
  State<StudyArcadeScreen> createState() => _StudyArcadeScreenState();
}

class _StudyArcadeScreenState extends State<StudyArcadeScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabCtrl;
  final _functions = FirebaseFunctions.instance;

  bool _loading = true;
  int _xp = 0;
  int _streak = 0;
  String _leagueTier = 'Bronze';
  List<Map<String, dynamic>> _leagueBoard = [];
  List<Map<String, dynamic>> _honorRoll = [];

  final _subjectCtrl = TextEditingController(text: 'Mathematics');
  final _topicCtrl = TextEditingController(text: 'Quadratic Equations');
  final _answerCtrl = TextEditingController();
  bool _generatingActivity = false;
  bool _evaluating = false;
  Map<String, dynamic>? _activeActivity;
  Map<String, dynamic>? _lastEvaluation;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    _loadArcade();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _subjectCtrl.dispose();
    _topicCtrl.dispose();
    _answerCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadArcade() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    if (mounted) setState(() => _loading = true);

    try {
      final userSnap =
          await FirebaseFirestore.instance.collection('users').doc(uid).get();
      final instId = (userSnap.data()?['institutionId'] ?? '').toString().trim();

      Future<DocumentSnapshot<Map<String, dynamic>>?> safeDoc(
        Future<DocumentSnapshot<Map<String, dynamic>>> f,
      ) async {
        try {
          return await f;
        } catch (_) {
          return null;
        }
      }

      Future<HttpsCallableResult<dynamic>?> safeCall(
        Future<HttpsCallableResult<dynamic>> f,
      ) async {
        try {
          return await f;
        } catch (_) {
          return null;
        }
      }

      final futures = <Future<dynamic>>[
        safeDoc(FirebaseFirestore.instance.doc('users/$uid/gamification/profile').get()),
        safeCall(_functions.httpsCallable('getWeeklyLeagueBoard').call()),
        if (instId.isNotEmpty)
          safeCall(
            _functions
                .httpsCallable('getSchoolHonorRoll')
                .call({'institutionId': instId}),
          ),
      ];

      final res = await Future.wait(futures);
      final gamSnap = res[0] as DocumentSnapshot?;
      final gamData = (gamSnap != null && gamSnap.exists)
          ? Map<String, dynamic>.from(gamSnap.data() as Map? ?? const {})
          : const <String, dynamic>{};

      final leagueRes = res[1] as HttpsCallableResult?;
      final leagueMap = leagueRes != null
          ? Map<String, dynamic>.from(leagueRes.data as Map? ?? const {})
          : const <String, dynamic>{};
      final entries = (leagueMap['entries'] as List? ?? leagueMap['leaderboard'] as List? ?? const [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();

      List<Map<String, dynamic>> honor = const [];
      if (instId.isNotEmpty && res.length > 2 && res[2] != null) {
        final hRes = res[2] as HttpsCallableResult;
        final hMap = Map<String, dynamic>.from(hRes.data as Map? ?? const {});
        honor = (hMap['honorRoll'] as List? ?? hMap['entries'] as List? ?? const [])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      }

      if (mounted) {
        setState(() {
          _xp = (gamData['xp'] as num?)?.toInt() ?? 0;
          _streak = (gamData['currentStreak'] as num?)?.toInt() ?? 0;
          _leagueTier = (leagueMap['tier'] ?? gamData['league'] ?? 'Bronze').toString();
          _leagueBoard = entries;
          _honorRoll = honor;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _startBlitzActivity() async {
    if (_generatingActivity) return;
    setState(() {
      _generatingActivity = true;
      _lastEvaluation = null;
      _answerCtrl.clear();
    });
    try {
      final res = await _functions
          .httpsCallable(
            'generateGamifiedActivity',
            options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
          )
          .call({
        'subject': _subjectCtrl.text.trim().isEmpty ? 'Mathematics' : _subjectCtrl.text.trim(),
        'topic': _topicCtrl.text.trim().isEmpty ? 'General Concepts' : _topicCtrl.text.trim(),
        'activityType': 'blitz_challenge',
      });
      if (mounted) {
        setState(() {
          _activeActivity = Map<String, dynamic>.from(res.data as Map? ?? const {});
          _generatingActivity = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _generatingActivity = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not start challenge: $e')),
        );
      }
    }
  }

  Future<void> _submitBlitzAnswer() async {
    if (_activeActivity == null || _answerCtrl.text.trim().isEmpty || _evaluating) return;
    setState(() => _evaluating = true);
    try {
      final res = await _functions
          .httpsCallable(
            'evaluateGamifiedResponse',
            options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
          )
          .call({
        'activity': _activeActivity,
        'studentResponse': _answerCtrl.text.trim(),
        'subject': _subjectCtrl.text.trim(),
        'topic': _topicCtrl.text.trim(),
      });
      if (mounted) {
        setState(() {
          _lastEvaluation = Map<String, dynamic>.from(res.data as Map? ?? const {});
          _evaluating = false;
        });
      }
      _loadArcade();
    } catch (e) {
      if (mounted) {
        setState(() => _evaluating = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Evaluation error: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Study Arcade'),
        bottom: TabBar(
          controller: _tabCtrl,
          tabs: const [
            Tab(text: 'AI Blitz'),
            Tab(text: 'Weekly League'),
            Tab(text: 'Honor Roll'),
          ],
        ),
      ),
      body: Column(
        children: [
          Container(
            margin: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _statCol(colors, Icons.bolt_rounded, '$_xp XP', 'Total XP'),
                _statCol(colors, Icons.local_fire_department_rounded, '$_streak days', 'Streak'),
                _statCol(colors, Icons.emoji_events_outlined, _leagueTier, 'League'),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabCtrl,
                    children: [
                      _buildBlitzTab(theme, colors),
                      _buildLeaderboard(_leagueBoard, 'No weekly league entries yet.', theme, colors),
                      _buildLeaderboard(_honorRoll, 'Join a school class to view your School Honor Roll.', theme, colors),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _statCol(ColorScheme colors, IconData icon, String val, String label) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: colors.primary, size: 20),
        const SizedBox(height: 4),
        Text(val, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
        Text(label, style: TextStyle(fontSize: 11, color: colors.onSurfaceVariant)),
      ],
    );
  }

  Widget _buildBlitzTab(ThemeData theme, ColorScheme colors) {
    final prompt = (_activeActivity?['prompt'] ??
            _activeActivity?['challenge'] ??
            _activeActivity?['scenario'] ??
            '')
        .toString();

    return ListView(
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
                'XP Concept Blitz',
                style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _subjectCtrl,
                decoration: const InputDecoration(
                  labelText: 'Subject',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _topicCtrl,
                decoration: const InputDecoration(
                  labelText: 'Topic',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _generatingActivity ? null : _startBlitzActivity,
                  icon: const Icon(Icons.play_arrow_rounded, size: 18),
                  label: Text(_generatingActivity ? 'Generating...' : 'Generate XP Challenge'),
                ),
              ),
            ],
          ),
        ),
        if (prompt.isNotEmpty) ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: colors.primary.withValues(alpha: 0.4)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  (_activeActivity?['title'] ?? 'Active Challenge').toString(),
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Text(prompt, style: theme.textTheme.bodyMedium),
                const SizedBox(height: 12),
                TextField(
                  controller: _answerCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Your Answer',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _evaluating ? null : _submitBlitzAnswer,
                    child: Text(_evaluating ? 'Grading...' : 'Submit & Claim XP'),
                  ),
                ),
              ],
            ),
          ),
        ],
        if (_lastEvaluation != null) ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Score: ${_lastEvaluation?['score'] ?? 0}% · +${_lastEvaluation?['xpAwarded'] ?? 0} XP',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                    color: colors.primary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  (_lastEvaluation?['feedback'] ?? 'Great effort!').toString(),
                  style: theme.textTheme.bodyMedium,
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildLeaderboard(
    List<Map<String, dynamic>> rows,
    String emptyMsg,
    ThemeData theme,
    ColorScheme colors,
  ) {
    if (rows.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(emptyMsg, textAlign: TextAlign.center, style: theme.textTheme.bodySmall),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _loadArcade,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: rows.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          final r = rows[idx];
          return Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 16,
                  backgroundColor: colors.primary.withValues(alpha: 0.14),
                  child: Text(
                    '#${idx + 1}',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      color: colors.primary,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    (r['fullName'] ?? r['displayName'] ?? r['name'] ?? 'Scholar').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
                Text(
                  '${r['weeklyXp'] ?? r['totalXp'] ?? r['improvementScore'] ?? 0} XP',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: colors.primary,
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
