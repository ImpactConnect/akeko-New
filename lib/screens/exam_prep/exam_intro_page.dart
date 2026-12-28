import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/appbar_global.dart';
import '../../widgets/common/bottom_nav_global.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../services/exam_prep_service.dart';
import '../../utils/exam_constants.dart';
import 'exam_hub_extensions_screen.dart';
import 'package:firebase_auth/firebase_auth.dart';

class ExamPrepIntroPage extends StatefulWidget {
  final bool embeddedInShell;
  const ExamPrepIntroPage({super.key, this.embeddedInShell = false});

  @override
  State<ExamPrepIntroPage> createState() => _ExamPrepIntroPageState();
}

class _ExamPrepIntroPageState extends State<ExamPrepIntroPage> {
  final _service = ExamPrepService();
  List<Map<String, String>> recentSessions = [];
  bool _loadingSessions = true;
  static const int _pageSize = 15;
  int _currentLimit = _pageSize;
  bool _hasMoreSessions = false;
  bool _loadingMore = false;

  String _progressPercent(String ratio) {
    final parts = ratio.split('/');
    if (parts.length != 2) return ratio;
    final done = int.tryParse(parts[0]) ?? 0;
    final total = int.tryParse(parts[1]) ?? 1;
    final pct = ((done / total) * 100).round();
    return '$pct%';
  }

  @override
  void initState() {
    super.initState();
    _loadRecent();
  }

  Future<void> _loadRecent({bool isMore = false}) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      setState(() {
        recentSessions = [];
        _loadingSessions = false;
        _hasMoreSessions = false;
      });
      return;
    }

    if (isMore) {
      setState(() => _loadingMore = true);
    } else {
      _currentLimit = _pageSize;
      setState(() => _loadingSessions = true);
    }

    final items = await _service.fetchRecentSessions(uid: uid, limit: _currentLimit + 1);
    if (!mounted) return;
    setState(() {
      if (items.length > _currentLimit) {
        recentSessions = items.take(_currentLimit).toList();
        _hasMoreSessions = true;
      } else {
        recentSessions = items;
        _hasMoreSessions = false;
      }
      _loadingSessions = false;
      _loadingMore = false;
    });
  }

  Future<void> _loadMore() async {
    if (_loadingMore || !_hasMoreSessions) return;
    _currentLimit += _pageSize;
    await _loadRecent(isMore: true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return GradientScaffold(
      appBar: const AppbarGlobal(),
      body: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 45),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Hero Header with gradient (matching AI Tutor and Career Assessment)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.indigo,
                borderRadius: BorderRadius.circular(20),
                boxShadow: [
                  BoxShadow(
                    color: Colors.indigo.withAlpha(60),
                    blurRadius: 16,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: Colors.white.withAlpha(30),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(
                      Icons.smart_toy_outlined,
                      color: Colors.white,
                      size: 28,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Exam Prep AI Assistant',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Prepare for exams with AI-powered practice, clear explanations, and adaptive learning.',
                          style: TextStyle(
                            color: Colors.white.withAlpha(200),
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 12),
            // Resume Unfinished Exam Banner (when a paused / in-progress session exists)
            ...(() {
              final unfinished = recentSessions.cast<Map<String, String>?>().firstWhere(
                (s) {
                  final st = (s?['status'] ?? '').toLowerCase();
                  return st == 'paused' || st == 'in_progress';
                },
                orElse: () => null,
              );
              if (unfinished == null) return const <Widget>[];
              return [
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primaryContainer.withValues(alpha: 0.5),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: theme.colorScheme.primary.withValues(alpha: 0.4),
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.play_circle_outline_rounded,
                        color: theme.colorScheme.primary,
                        size: 28,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Unfinished Exam Ready to Resume',
                              style: theme.textTheme.labelMedium?.copyWith(
                                fontWeight: FontWeight.w700,
                                color: theme.colorScheme.primary,
                              ),
                            ),
                            Text(
                              '${unfinished['exam'] ?? 'Exam'} • ${unfinished['subject'] ?? 'Subject'} (${_progressPercent(unfinished['progress'] ?? '0%')})',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                      FilledButton(
                        onPressed: () {
                          final sid = unfinished['id'] ?? '';
                          if (sid.isNotEmpty) {
                            Navigator.pushNamed(
                              context,
                              AppRoutes.examPrepQuestion,
                              arguments: {
                                'sessionId': sid,
                                'exam': unfinished['exam'] ?? 'Exam',
                                'subject': unfinished['subject'] ?? 'General',
                                'mode': unfinished['mode'] ?? 'Practice',
                                'questionCount':
                                    int.tryParse(unfinished['questionCount'] ?? '10') ?? 10,
                              },
                            );
                          }
                        },
                        child: const Text('Resume'),
                      ),
                    ],
                  ),
                ),
              ];
            })(),
            // Quick Parity Access: Assigned Exams, CBT Challenges, Mistake Vault
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ActionChip(
                  avatar: Icon(Icons.assignment_turned_in_outlined, size: 16, color: theme.colorScheme.primary),
                  label: const Text('Assigned Exams'),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const ExamHubExtensionsScreen(initialTab: 0),
                    ),
                  ),
                ),
                ActionChip(
                  avatar: Icon(Icons.emoji_events_outlined, size: 16, color: theme.colorScheme.primary),
                  label: const Text('CBT Challenges'),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const ExamHubExtensionsScreen(initialTab: 1),
                    ),
                  ),
                ),
                ActionChip(
                  avatar: Icon(Icons.auto_fix_high_outlined, size: 16, color: theme.colorScheme.error),
                  label: const Text('Mistake Vault'),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const ExamHubExtensionsScreen(initialTab: 2),
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 14),
            // What you can do — compact horizontal cards
            Text('What you can do', style: theme.textTheme.titleMedium),
            const SizedBox(height: 6),
            SizedBox(
              height: 120,
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: const [
                    _FeatureCard(
                      icon: Icons.topic_outlined,
                      title: 'Course/Topic-based',
                      subtitle: 'Focus per chapter or topic',
                    ),
                    _FeatureCard(
                      icon: Icons.description_outlined,
                      title: 'From your notes',
                      subtitle: 'Generate quick questions',
                    ),
                    _FeatureCard(
                      icon: Icons.timer_outlined,
                      title: 'Timed sessions',
                      subtitle: 'Track and improve',
                    ),
                    _FeatureCard(
                      icon: Icons.lightbulb_outline,
                      title: 'Step-by-step',
                      subtitle: 'Clear explanations',
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 16),
            // Recent sessions (responsive height, inner list scrollable)
            Text('Recent sessions', style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: _loadingSessions
                  ? const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  : (recentSessions.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.all(24),
                            child: Center(
                              child: Text(
                                'No recent sessions yet',
                                style: theme.textTheme.bodyMedium,
                              ),
                            ),
                          )
                        : Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              ...List.generate(recentSessions.length, (i) {
                              final s = recentSessions[i];
                              final isCompleted = s['status'] == 'completed';

                              return Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (i > 0) const Divider(height: 0),
                                  ListTile(
                                    leading: Icon(
                                      isCompleted
                                          ? Icons.check_circle
                                          : Icons.pause_circle_filled,
                                      color: isCompleted
                                          ? Colors.green
                                          : Color(0xFF005A9C),
                                    ),
                                    title: Text(
                                      '${s['exam']} • ${s['subject']}',
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    subtitle: Text(
                                      isCompleted
                                          ? 'Completed • ${s['date']}'
                                          : 'In Progress: ${s['progress']} • ${s['date']}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    trailing: IconButton(
                                      icon: const Icon(Icons.delete_outline),
                                      onPressed: () async {
                                        final confirmed =
                                            await showDialog<bool>(
                                              context: context,
                                              builder: (ctx) => AlertDialog(
                                                title: const Text(
                                                  'Delete session?',
                                                ),
                                                content: const Text(
                                                  'This will remove the session from your history.',
                                                ),
                                                actions: [
                                                  TextButton(
                                                    onPressed: () =>
                                                        Navigator.pop(
                                                          ctx,
                                                          false,
                                                        ),
                                                    child: const Text('Cancel'),
                                                  ),
                                                  TextButton(
                                                    onPressed: () =>
                                                        Navigator.pop(
                                                          ctx,
                                                          true,
                                                        ),
                                                    child: const Text('Delete'),
                                                  ),
                                                ],
                                              ),
                                            ) ??
                                            false;
                                        if (!confirmed) return;
                                        final sessionId = s['sessionId']
                                            ?.toString();
                                        if (sessionId != null &&
                                            sessionId.isNotEmpty) {
                                          try {
                                            final service = ExamPrepService();
                                            await service.deleteSession(
                                              sessionId: sessionId,
                                            );
                                            setState(
                                              () => recentSessions.removeAt(i),
                                            );
                                            ScaffoldMessenger.of(
                                              context,
                                            ).showSnackBar(
                                              const SnackBar(
                                                content: Text(
                                                  'Session deleted',
                                                ),
                                              ),
                                            );
                                          } catch (_) {
                                            ScaffoldMessenger.of(
                                              context,
                                            ).showSnackBar(
                                              const SnackBar(
                                                content: Text(
                                                  'Failed to delete session',
                                                ),
                                              ),
                                            );
                                          }
                                        }
                                      },
                                    ),
                                    onTap: () async {
                                      final status = s['status'];
                                      final sessionId = s['sessionId'];
                                      if (status == 'completed' &&
                                          sessionId != null) {
                                        // Fetch full session data to get accurate question_type
                                        final sessionData = await _service
                                            .getSession(sessionId: sessionId);
                                        final savedAnswers =
                                            sessionData?['answers'] as List? ??
                                            [];

                                        // Check if this is a Standard Theory exam
                                        final exam =
                                            (sessionData?['exam_type'] ??
                                                    sessionData?['examType'] ??
                                                    s['exam'] ??
                                                    '')
                                                .toString()
                                                .toUpperCase();
                                        final questionType =
                                            (sessionData?['question_type'] ??
                                                    sessionData?['questionType'] ??
                                                    s['questionType'] ??
                                                    '')
                                                .toString()
                                                .toLowerCase();
                                        final isStandardExam =
                                            ExamConstants.isStandardExam(exam);
                                        final isTheory =
                                            questionType == 'theory';
                                        final isStandardTheory =
                                            isStandardExam && isTheory;

                                        debugPrint(
                                          '[ExamIntro] Completed session: exam=$exam, questionType=$questionType, isStandardTheory=$isStandardTheory',
                                        );

                                        if (isStandardTheory) {
                                          // Navigate to Theory Assessment for Standard Theory exams
                                          Navigator.pushNamed(
                                            context,
                                            AppRoutes.theoryAssessment,
                                            arguments: {
                                              'sessionId': sessionId,
                                              'subject': s['subject'],
                                              'examType': exam,
                                              'year':
                                                  sessionData?['year'] ??
                                                  s['year'],
                                              'answers': savedAnswers,
                                              'questionType': 'theory',
                                            },
                                          );
                                        } else {
                                          // Navigate to summary for other completed sessions
                                          Navigator.pushNamed(
                                            context,
                                            AppRoutes.examPrepSummary,
                                            arguments: {
                                              'sessionId': sessionId,
                                              'mode': s['mode'] ?? 'Practice',
                                              'subject': s['subject'],
                                              'examType': exam,
                                            },
                                          );
                                        }
                                      } else if (sessionId != null) {
                                        // Resume in-progress session
                                        final sessionData = await _service
                                            .getSession(sessionId: sessionId);
                                        if (sessionData != null) {
                                          final questions =
                                              List<Map<String, dynamic>>.from(
                                                (sessionData['questions']
                                                        as List?) ??
                                                    const [],
                                              );
                                          final savedAnswers =
                                              sessionData['answers'] as List?;
                                          final currentIndex =
                                              (sessionData['current_index']
                                                      as num?)
                                                  ?.toInt() ??
                                              0;
                                          final savedMode =
                                              sessionData['mode'] as String? ??
                                              s['mode'] as String? ??
                                              'Practice';
                                          final remainingSeconds =
                                              (sessionData['remaining_seconds']
                                                      as num?)
                                                  ?.toInt();
                                          final answeredIndices =
                                              sessionData['answered_indices']
                                                  as List?;
                                          final correctCount =
                                              (sessionData['correct_count']
                                                      as num?)
                                                  ?.toInt();
                                          final exam =
                                              s['exam'] as String? ?? 'WAEC';
                                          final subject =
                                              s['subject'] as String? ??
                                              'Subject';
                                          final year = s['year'] as String?;
                                          final questionType =
                                              sessionData['question_type']
                                                  as String?;

                                          // Calculate duration from remaining seconds
                                          final durationMinutes =
                                              remainingSeconds != null
                                              ? ((remainingSeconds / 60).ceil())
                                              : null;

                                          if (questions.isNotEmpty && mounted) {
                                            // Determine which route to use:
                                            // 1. If session has remaining_seconds or was in 'Exam' mode with timer, use ExamPrepQuestionPage
                                            // 2. Check session_type field if saved
                                            // 3. Fallback: check exam name pattern (WAEC, JAMB, etc.)
                                            final sessionType =
                                                sessionData['session_type']
                                                    as String?;
                                            final hasTimerData =
                                                remainingSeconds != null &&
                                                remainingSeconds > 0;
                                            final isExamMode =
                                                savedMode.toLowerCase() ==
                                                'exam';

                                            // If it's an exam-type session (has timer OR recognized exam pattern OR session_type is 'exam_prep')
                                            final isExamTypeByName =
                                                exam.toUpperCase().contains(
                                                  'WAEC',
                                                ) ||
                                                exam.toUpperCase().contains(
                                                  'JAMB',
                                                ) ||
                                                exam.toUpperCase().contains(
                                                  'NECO',
                                                ) ||
                                                exam.toUpperCase().contains(
                                                  'GCE',
                                                ) ||
                                                exam.toUpperCase().contains(
                                                  'BECE',
                                                );
                                            final useExamRoute =
                                                sessionType == 'exam_prep' ||
                                                isExamTypeByName ||
                                                (isExamMode && hasTimerData);

                                            debugPrint(
                                              '[Resume] exam=$exam, mode=$savedMode, hasTimer=$hasTimerData, useExamRoute=$useExamRoute',
                                            );

                                            if (useExamRoute) {
                                              // Use ExamPrepQuestionPage for exam-type sessions
                                              Navigator.pushNamed(
                                                context,
                                                AppRoutes.examPrepQuestion,
                                                arguments: {
                                                  'exam': exam,
                                                  'subject': subject,
                                                  'questionCount':
                                                      questions.length,
                                                  'year': year,
                                                  'sessionId': sessionId,
                                                  'mode': savedMode,
                                                  'durationMinutes': isExamMode
                                                      ? durationMinutes
                                                      : null,
                                                  'questions': questions,
                                                  'questionType': questionType,
                                                  // Pass resume data
                                                  'startIndex': currentIndex,
                                                  'savedAnswers': savedAnswers,
                                                  'remaining_seconds':
                                                      remainingSeconds,
                                                  'answered_indices':
                                                      answeredIndices,
                                                  'correct_count': correctCount,
                                                },
                                              );
                                            } else {
                                              // Use NoteQuestionPage for custom/notes sessions
                                              Navigator.pushNamed(
                                                context,
                                                AppRoutes.examPrepNoteQuestions,
                                                arguments: {
                                                  'questions': questions,
                                                  'subject': subject,
                                                  'sessionId': sessionId,
                                                  'mode': savedMode,
                                                  'durationMinutes': isExamMode
                                                      ? durationMinutes
                                                      : null,
                                                  'startIndex': currentIndex,
                                                  'savedAnswers': savedAnswers,
                                                  'remaining_seconds':
                                                      remainingSeconds,
                                                  'answered_indices':
                                                      answeredIndices,
                                                  'correct_count': correctCount,
                                                },
                                              );
                                            }
                                          }
                                        }
                                      }
                                    },
                                  ),
                                ],
                              );
                            }),
                            if (_hasMoreSessions) ...[
                              const Divider(height: 0),
                              Padding(
                                padding: const EdgeInsets.symmetric(vertical: 8),
                                child: Center(
                                  child: _loadingMore
                                      ? const SizedBox(
                                          width: 20,
                                          height: 20,
                                          child: CircularProgressIndicator(strokeWidth: 2),
                                        )
                                      : TextButton.icon(
                                          onPressed: _loadMore,
                                          icon: const Icon(Icons.expand_more, size: 18),
                                          label: const Text('Load More Sessions'),
                                        ),
                                ),
                              ),
                            ],
                          ],
                        )),
            ),

            const SizedBox(height: 12),
            // Spacer at end handled by bottomSheet sticky CTA
          ],
        ),
      ),
      bottomNavigationBar: widget.embeddedInShell
          ? null
          : const BottomNavGlobal(currentIndex: 3),
      bottomSheet: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
          child: SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () {
                Navigator.pushNamed(context, AppRoutes.examPrepModeSelect);
              },
              child: const Text('Get Started'),
            ),
          ),
        ),
      ),
    );
  }
}

class _FeatureCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  const _FeatureCard({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      width: 220,
      margin: const EdgeInsets.only(right: 12),
      decoration: BoxDecoration(
        color: theme.cardColor,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.04),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: theme.colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                icon,
                size: 24,
                color: theme.colorScheme.onPrimaryContainer,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    title,
                    style: theme.textTheme.bodyMedium,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    subtitle,
                    style: theme.textTheme.bodySmall,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
