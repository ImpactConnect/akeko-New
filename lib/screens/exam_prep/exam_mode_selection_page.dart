import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../widgets/exam/adaptive_diagnostic_sheet.dart';
import '../../widgets/exam/syllabus_self_test_sheet.dart';
import '../../services/exam_prep_service.dart';
import 'jamb_marathon_screen.dart';

class ExamPrepModeSelectionPage extends StatefulWidget {
  const ExamPrepModeSelectionPage({super.key});

  @override
  State<ExamPrepModeSelectionPage> createState() =>
      _ExamPrepModeSelectionPageState();
}

class _ExamPrepModeSelectionPageState extends State<ExamPrepModeSelectionPage> {
  final ExamPrepService _examService = ExamPrepService();

  List<Map<String, Object>> _examModes = [];
  bool _isLoading = true;
  String _query = '';
  String _stageSegment = 'ss'; // 'jss' | 'ss' | 'higher_ed'
  List<Map<String, dynamic>> _unresolvedMistakes = [];

  static const _jssBoards = ['BECE', 'JSCE', 'JUNIOR'];
  static const _higherEdBoards = [
    'UNIVERSITY',
    'POSTGRADUATE',
    'IELTS',
    'GRE',
    'GMAT',
    'ICAN',
    'PROFESSIONAL',
  ];
  static const _ssBoards = ['JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'NABTEB'];

  bool _isBoardAllowed(String board) {
    final up = board.toUpperCase();
    final allowed = _stageSegment == 'jss'
        ? _jssBoards
        : _stageSegment == 'higher_ed'
        ? _higherEdBoards
        : _ssBoards;
    return allowed.any((a) => up == a || up.contains(a) || a.contains(up));
  }

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  Future<void> _loadExamTypes() async {
    try {
      String segment = 'ss';
      final mistakes = <Map<String, dynamic>>[];
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        final db = FirebaseFirestore.instance;
        try {
          final userDoc = await db.collection('users').doc(uid).get();
          final data = userDoc.data() ?? {};
          final edu = (data['educationLevel'] ?? '').toString().toLowerCase();
          final cls = (data['currentClass'] ?? '').toString().trim().toUpperCase();
          if (edu.contains('undergrad') ||
              edu.contains('grad') ||
              edu.contains('terti') ||
              edu.contains('univ') ||
              edu.contains('poly')) {
            segment = 'higher_ed';
          } else if (cls.startsWith('JSS')) {
            segment = 'jss';
          }
        } catch (_) {}

        try {
          final mSnap = await db
              .collection('users')
              .doc(uid)
              .collection('mistake_vault')
              .limit(20)
              .get();
          for (final d in mSnap.docs) {
            final md = d.data();
            if ((md['status'] ?? 'unresolved').toString() != 'conquered') {
              mistakes.add(md);
            }
          }
        } catch (_) {}
      }

      _stageSegment = segment;
      final examTypes = await _examService.getExamTypes(
        forSegment: segment,
        onlyActiveWithQuestions: true,
      );

      // Build stage-segmented list: Custom Prep first, then dynamic exam_config boards for this stage
      final modes = <Map<String, Object>>[
        {
          'label': segment == 'higher_ed' ? 'Course / Custom Prep' : 'Custom Prep',
          'icon': Icons.tune,
          'isCustom': true,
        },
      ];

      for (final exam in examTypes) {
        modes.add({'label': exam, 'icon': Icons.school_outlined, 'isCustom': false});
      }

      if (mounted) {
        setState(() {
          _stageSegment = segment;
          _unresolvedMistakes = mistakes;
          _examModes = modes;
          _isLoading = false;
        });
      }
    } catch (e) {
      debugPrint('[ExamModeSelection] Error loading exam types: $e');
      if (mounted) {
        setState(() {
          _examModes = [
            {'label': 'Custom Prep', 'icon': Icons.tune, 'isCustom': true},
          ];
          _isLoading = false;
        });
      }
    }
  }

  void _openMistakeVaultSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.replay_circle_filled, color: Colors.redAccent),
                  const SizedBox(width: 8),
                  Text(
                    'Wrong Answer Mistake Vault (${_unresolvedMistakes.length})',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              const Text(
                'Questions you missed are saved here until you answer them right twice in a row.',
                style: TextStyle(fontSize: 12),
              ),
              const SizedBox(height: 12),
              if (_unresolvedMistakes.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 20),
                  child: Center(child: Text('Your Mistake Vault is spotless!')),
                )
              else
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 340),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: _unresolvedMistakes.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (_, i) {
                      final m = _unresolvedMistakes[i];
                      return Card(
                        child: ListTile(
                          title: Text(
                            '${m['subject'] ?? 'Subject'} · ${m['topic'] ?? 'Topic'}',
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                          ),
                          subtitle: Text(
                            (m['question'] ?? '').toString(),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: m['errorType'] != null
                              ? Chip(
                                  label: Text(
                                    m['errorType'].toString(),
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                )
                              : null,
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _startSmartAdaptiveMix() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Building your Smart 60/25/15 Adaptive Mix...'),
        duration: Duration(seconds: 2),
      ),
    );
    try {
      final db = FirebaseFirestore.instance;
      final weakSnap = await db
          .collection('users')
          .doc(uid)
          .collection('weakness_progress')
          .limit(6)
          .get();
      final topics = weakSnap.docs
          .map((d) => (d.data()['topic'] ?? d.data()['focusLabel'] ?? '').toString().trim())
          .where((t) => t.isNotEmpty)
          .toList();
      final subject = weakSnap.docs.isNotEmpty
          ? (weakSnap.docs.first.data()['subject'] ?? 'Mathematics').toString()
          : 'Mathematics';

      final fn = FirebaseFunctions.instance.httpsCallable(
        'examPrepAssistant',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
      );
      final res = await fn.call({
        'action': 'generate_custom_exam',
        'subject': subject,
        'examType': _stageSegment == 'jss'
            ? 'BECE'
            : _stageSegment == 'higher_ed'
                ? 'University'
                : 'WAEC',
        'topics': topics.isNotEmpty ? topics : ['Core Fundamentals', 'Applied Problems'],
        'count': 15,
        'questionType': 'MCQ',
        'adaptiveMix': true,
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final rawQs = (data['questions'] as List?) ?? const [];
      final questions = rawQs
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      if (questions.isEmpty) throw Exception('No adaptive questions returned.');

      final sessionId = await _examService.startSession(
        uid: uid,
        exam: 'Adaptive Mix',
        subject: subject,
        questionCount: questions.length,
        mode: 'Practice',
      );
      await _examService.saveSessionData(
        sessionId: sessionId,
        uid: uid,
        focusAreas: topics,
        questions: questions,
        extra: {'source': 'smart_adaptive_mix'},
      );
      if (!mounted) return;
      Navigator.pushNamed(
        context,
        AppRoutes.examPrepQuestion,
        arguments: {
          'exam': 'Adaptive Mix',
          'subject': subject,
          'questionCount': questions.length,
          'mode': 'Practice',
          'questionType': 'MCQ',
          'sessionId': sessionId,
          'questions': questions,
        },
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not start Adaptive Mix: $e')),
        );
      }
    }
  }

  List<Map<String, Object>> get _filteredModes {
    if (_query.trim().isEmpty) return _examModes;
    final q = _query.toLowerCase();
    return _examModes
        .where((m) => (m['label'] as String).toLowerCase().contains(q))
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    return GradientScaffold(
      appBar: AppBar(title: const Text('Select Exam')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            // AI Chief Examiner hero (mobile parity with Web Exam Hub)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(14),
                      child: Image.asset(
                        'assets/images/ai_examiner_avatar.jpg',
                        width: 64,
                        height: 64,
                        fit: BoxFit.cover,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _stageSegment == 'higher_ed'
                                ? 'Akeko+ University Exam Coach'
                                : _stageSegment == 'jss'
                                ? 'Akeko+ Junior Exam Coach'
                                : 'Akeko+ AI Chief Examiner',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 14,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            _stageSegment == 'higher_ed'
                                ? 'Generate semester course mocks from lecture notes, drill weak topics, or clear your Mistake Vault.'
                                : _stageSegment == 'jss'
                                ? 'Prepare calmly for BECE and class term tests with guided drills and your Mistake Vault.'
                                : 'Pick an exam board below, run the JAMB /400 marathon, or drill your weak topics — timed or study mode.',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            // Search bar under the app bar
            TextField(
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search exam type…',
                border: OutlineInputBorder(),
              ),
              onChanged: (v) => setState(() => _query = v),
            ),
            const SizedBox(height: 12),
            // Featured Modes (Strictly segmented: JAMB Marathon only for Senior Secondary!)
            Row(
              children: [
                if (_stageSegment == 'ss') ...[
                  Expanded(
                    child: Card(
                      color: Colors.teal.withAlpha(24),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => const JambMarathonScreen(
                                isWeaknessDrill: false,
                              ),
                            ),
                          );
                        },
                        child: const Padding(
                          padding: EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(Icons.emoji_events, color: Colors.teal),
                              SizedBox(height: 6),
                              Text(
                                'JAMB /400 Marathon',
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                ),
                              ),
                              Text(
                                '4-subject UTME simulator',
                                style: TextStyle(fontSize: 12),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                ] else ...[
                  Expanded(
                    child: Card(
                      color: Colors.redAccent.withAlpha(22),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: _openMistakeVaultSheet,
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Icon(Icons.replay_circle_filled, color: Colors.redAccent),
                              const SizedBox(height: 6),
                              Text(
                                'Mistake Vault (${_unresolvedMistakes.length})',
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                ),
                              ),
                              const Text(
                                'Review missed questions',
                                style: TextStyle(fontSize: 12),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: Card(
                    color: Color(0xFF005A9C).withAlpha(24),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => const JambMarathonScreen(
                              isWeaknessDrill: true,
                            ),
                          ),
                        );
                      },
                      child: const Padding(
                        padding: EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(Icons.bolt, color: Color(0xFF005A9C)),
                            SizedBox(height: 6),
                            Text(
                              'Weakness Drill',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 13,
                              ),
                            ),
                            Text(
                              'Targeted gap practice',
                              style: TextStyle(fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
            if (_stageSegment == 'ss' && _unresolvedMistakes.isNotEmpty) ...[
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: _openMistakeVaultSheet,
                  icon: const Icon(Icons.replay_circle_filled, color: Colors.redAccent, size: 18),
                  label: Text('Mistake Vault (${_unresolvedMistakes.length} unresolved)'),
                ),
              ),
            ],
            const SizedBox(height: 8),
            // Web-Parity Adaptive Modes Strip: Smart Adaptive Mix, Syllabus Self-Test, Adaptive Diagnostic
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  ActionChip(
                    avatar: const Icon(Icons.auto_awesome_rounded, size: 16),
                    label: const Text('Smart 60/25/15 Mix'),
                    onPressed: _startSmartAdaptiveMix,
                  ),
                  const SizedBox(width: 8),
                  ActionChip(
                    avatar: const Icon(Icons.menu_book_outlined, size: 16),
                    label: const Text('Syllabus Self-Test'),
                    onPressed: () => SyllabusSelfTestSheet.show(context),
                  ),
                  const SizedBox(width: 8),
                  ActionChip(
                    avatar: const Icon(Icons.insights_rounded, size: 16),
                    label: const Text('Adaptive Diagnostic'),
                    onPressed: () => AdaptiveDiagnosticSheet.show(
                      context,
                      level: _stageSegment == 'higher_ed'
                          ? 'Undergraduate'
                          : _stageSegment == 'jss'
                              ? 'Junior Secondary'
                              : 'Senior Secondary',
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator())
                  : RefreshIndicator(
                      onRefresh: _loadExamTypes,
                      child: _filteredModes.isEmpty
                          ? ListView(
                              children: [
                                SizedBox(
                                  height:
                                      MediaQuery.of(context).size.height * 0.5,
                                  child: Center(
                                    child: Column(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.search_off,
                                          size: 64,
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.outline,
                                        ),
                                        const SizedBox(height: 16),
                                        Text(
                                          _query.isNotEmpty
                                              ? 'No exams match "$_query"'
                                              : 'No exams available yet',
                                          style: Theme.of(
                                            context,
                                          ).textTheme.bodyLarge,
                                        ),
                                        const SizedBox(height: 8),
                                        const Text(
                                          'Pull down to refresh',
                                          style: TextStyle(color: Colors.grey),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            )
                          : GridView.builder(
                              physics: const AlwaysScrollableScrollPhysics(),
                              gridDelegate:
                                  const SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: 2,
                                    childAspectRatio: 3 / 2,
                                    crossAxisSpacing: 12,
                                    mainAxisSpacing: 12,
                                  ),
                              itemCount: _filteredModes.length,
                              itemBuilder: (context, index) {
                                final m = _filteredModes[index];
                                return Card(
                                  child: InkWell(
                                    onTap: () {
                                      if (m['isCustom'] == true ||
                                          m['label'] == 'Custom Prep') {
                                        Navigator.pushNamed(
                                          context,
                                          AppRoutes.examPrepCustomMethod,
                                        );
                                      } else {
                                        Navigator.pushNamed(
                                          context,
                                          AppRoutes.examPrepSubjectSelect,
                                          arguments: {'exam': m['label']},
                                        );
                                      }
                                    },
                                    child: Center(
                                      child: Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(m['icon'] as IconData, size: 36),
                                          const SizedBox(height: 8),
                                          Text(
                                            m['label'] as String,
                                            textAlign: TextAlign.center,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
