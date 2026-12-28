import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../models/syllabus/syllabus.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_prep_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Mobile bottom sheet for **Syllabus Knowledge Self-Test** (matches Web's
/// Syllabus Self-Test modal): pick an active syllabus, choose Covered / Full /
/// Pick Topics scope, format (MCQ / Theory), count, and Practice vs Timed CBT.
class SyllabusSelfTestSheet extends StatefulWidget {
  const SyllabusSelfTestSheet({super.key});

  static Future<void> show(BuildContext context) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkDialogBg
          : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => const SyllabusSelfTestSheet(),
    );
  }

  @override
  State<SyllabusSelfTestSheet> createState() => _SyllabusSelfTestSheetState();
}

class _SyllabusSelfTestSheetState extends State<SyllabusSelfTestSheet> {
  List<Syllabus> _syllabuses = [];
  Syllabus? _selected;
  bool _loading = true;
  bool _generating = false;

  String _scope = 'covered'; // 'covered' | 'full' | 'pick'
  final Set<String> _pickedTopics = {};
  String _format = 'MCQ'; // 'MCQ' | 'Theory'
  int _count = 15;
  String _mode = 'Practice'; // 'Practice' | 'Exam'
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadSyllabuses();
  }

  Future<void> _loadSyllabuses() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    try {
      final snap = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('syllabuses')
          .orderBy('updatedAt', descending: true)
          .limit(15)
          .get();
      final list = snap.docs
          .map((d) => Syllabus.fromMap(d.data(), id: d.id))
          .where((s) => s.modules.isNotEmpty)
          .toList();
      if (!mounted) return;
      setState(() {
        _syllabuses = list;
        _selected = list.isNotEmpty ? list.first : null;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<String> _resolveTopics(Syllabus syl) {
    final all = <String>[];
    final covered = <String>[];
    for (final m in syl.modules) {
      for (final t in m.topics) {
        all.add(t.title);
        if (t.isMastered || t.isInProgress) {
          covered.add(t.title);
        }
      }
    }
    if (_scope == 'pick' && _pickedTopics.isNotEmpty) {
      return _pickedTopics.toList();
    }
    if (_scope == 'covered' && covered.isNotEmpty) {
      return covered.take(8).toList();
    }
    return all.take(10).toList();
  }

  Future<void> _startSelfTest() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final syl = _selected;
    if (uid == null || syl == null || _generating) return;

    final topics = _resolveTopics(syl);
    if (topics.isEmpty) {
      setState(() => _error = 'Select at least one topic to test.');
      return;
    }

    setState(() {
      _generating = true;
      _error = null;
    });

    try {
      final fn = FirebaseFunctions.instance.httpsCallable(
        'examPrepAssistant',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
      );
      final res = await fn.call({
        'action': 'generate_custom_exam',
        'subject': syl.subject,
        'examType': syl.examType,
        'level': syl.level,
        'topics': topics,
        'count': _count,
        'questionType': _format,
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final rawQs = (data['questions'] as List?) ?? const [];
      final questions = rawQs
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();

      if (questions.isEmpty) {
        throw Exception('Could not generate questions for these topics.');
      }

      final examService = ExamPrepService();
      final sessionId = await examService.startSession(
        uid: uid,
        exam: syl.examType,
        subject: syl.subject,
        questionCount: questions.length,
        mode: _mode,
        questionType: _format,
      );
      await examService.saveSessionData(
        sessionId: sessionId,
        uid: uid,
        focusAreas: topics,
        questions: questions,
        extra: {
          'syllabus_id': syl.id,
          'source': 'syllabus_self_test',
        },
      );

      if (!mounted) return;
      Navigator.pop(context);
      Navigator.pushNamed(
        context,
        AppRoutes.examPrepQuestion,
        arguments: {
          'exam': syl.examType,
          'subject': syl.subject,
          'questionCount': questions.length,
          'mode': _mode,
          'questionType': _format,
          'sessionId': sessionId,
          'questions': questions,
          'durationMinutes': _mode == 'Exam' ? (_count.clamp(10, 60)) : null,
          'syllabusId': syl.id,
        },
      );
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Syllabus Knowledge Self-Test', style: AppTextStyles.heading2(context)),
            const SizedBox(height: 4),
            Text(
              'Test your mastery across covered topics or your entire syllabus.',
              style: AppTextStyles.caption(context),
            ),
            const SizedBox(height: 16),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 28),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_syllabuses.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 16),
                child: Column(
                  children: [
                    Text(
                      'No active syllabuses yet. Add a syllabus first to unlock targeted self-tests.',
                      textAlign: TextAlign.center,
                      style: AppTextStyles.caption(context),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: () {
                        Navigator.pop(context);
                        Navigator.pushNamed(context, AppRoutes.syllabusHome);
                      },
                      child: const Text('Open Curriculum Syllabuses'),
                    ),
                  ],
                ),
              )
            else ...[
              Text(
                'Active Syllabus',
                style: AppTextStyles.caption(context).copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                initialValue: _selected?.id,
                isExpanded: true,
                decoration: const InputDecoration(
                  border: OutlineInputBorder(),
                  contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                ),
                items: _syllabuses
                    .map((s) => DropdownMenuItem(
                          value: s.id,
                          child: Text(
                            '${s.subject} (${s.progressPercentage}% mastered)',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ))
                    .toList(),
                onChanged: (id) {
                  final found = _syllabuses.firstWhere((s) => s.id == id);
                  setState(() {
                    _selected = found;
                    _pickedTopics.clear();
                  });
                },
              ),
              const SizedBox(height: 14),
              Text(
                'Scope',
                style: AppTextStyles.caption(context).copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                children: [
                  for (final entry in const [
                    ('covered', 'Covered Topics'),
                    ('full', 'Full Syllabus'),
                    ('pick', 'Pick Topics'),
                  ])
                    ChoiceChip(
                      label: Text(entry.$2),
                      selected: _scope == entry.$1,
                      onSelected: (_) => setState(() => _scope = entry.$1),
                    ),
                ],
              ),
              if (_scope == 'pick' && _selected != null) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: _selected!.modules
                      .expand((m) => m.topics)
                      .take(18)
                      .map((t) {
                        final picked = _pickedTopics.contains(t.title);
                        return FilterChip(
                          visualDensity: VisualDensity.compact,
                          label: Text(t.title, style: const TextStyle(fontSize: 12)),
                          selected: picked,
                          onSelected: (v) {
                            setState(() {
                              if (v) {
                                _pickedTopics.add(t.title);
                              } else {
                                _pickedTopics.remove(t.title);
                              }
                            });
                          },
                        );
                      })
                      .toList(),
                ),
              ],
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Format',
                          style: AppTextStyles.caption(context).copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 6),
                        SegmentedButton<String>(
                          segments: const [
                            ButtonSegment(value: 'MCQ', label: Text('MCQ')),
                            ButtonSegment(value: 'Theory', label: Text('Theory')),
                          ],
                          selected: {_format},
                          onSelectionChanged: (s) =>
                              setState(() => _format = s.first),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Pacing',
                          style: AppTextStyles.caption(context).copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 6),
                        SegmentedButton<String>(
                          segments: const [
                            ButtonSegment(value: 'Practice', label: Text('Study')),
                            ButtonSegment(value: 'Exam', label: Text('Timed')),
                          ],
                          selected: {_mode},
                          onSelectionChanged: (s) =>
                              setState(() => _mode = s.first),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Text(
                'Question Count: $_count',
                style: AppTextStyles.caption(context).copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                children: [10, 15, 20, 30].map((c) {
                  return ChoiceChip(
                    label: Text('$c Qs'),
                    selected: _count == c,
                    onSelected: (_) => setState(() => _count = c),
                  );
                }).toList(),
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(
                  _error!,
                  style: TextStyle(
                    color: isDark ? AppColors.errorRedDark : AppColors.errorRed,
                    fontSize: 12.5,
                  ),
                ),
              ],
              const SizedBox(height: 18),
              FilledButton.icon(
                onPressed: _generating ? null : _startSelfTest,
                icon: _generating
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.play_arrow_rounded),
                label: Text(_generating ? 'Building Self-Test...' : 'Start Self-Test'),
                style: FilledButton.styleFrom(
                  backgroundColor: accent,
                  foregroundColor:
                      isDark ? AppColors.darkAccentOnFill : Colors.white,
                  minimumSize: const Size(double.infinity, 48),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
