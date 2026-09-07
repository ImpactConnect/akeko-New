import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';

class ExamPrepFocusPracticePage extends StatefulWidget {
  final String course;
  final String topics;
  const ExamPrepFocusPracticePage({
    super.key,
    required this.course,
    required this.topics,
  });

  @override
  State<ExamPrepFocusPracticePage> createState() =>
      _ExamPrepFocusPracticePageState();
}

class _ExamPrepFocusPracticePageState extends State<ExamPrepFocusPracticePage> {
  String questionType = 'MCQ';
  int questionCount = 10;
  final _ai = ExamAIService();
  bool _loadingFocus = false;
  List<String>? _focusAreas;
  String? _error;
  bool _loadingQuestions = false;
  List<Map<String, dynamic>>? _generatedQuestions;
  final _sessionService = ExamPrepService();

  @override
  void initState() {
    super.initState();
    _loadFocusAreas();
  }

  Future<void> _loadFocusAreas() async {
    setState(() {
      _loadingFocus = true;
      _error = null;
    });
    try {
      final areas = await _ai.generateFocusAreas(
        course: widget.course,
        topics: widget.topics,
      );
      setState(() {
        _focusAreas = (areas.isEmpty) ? null : List<String>.from(areas);
      });
    } catch (e) {
      setState(() => _error = 'Failed to load AI focus areas');
    } finally {
      if (mounted) setState(() => _loadingFocus = false);
    }
  }

  Future<void> _startPractice() async {
    setState(() {
      _loadingQuestions = true;
      _error = null;
    });
    try {
      final res = await _ai.generateFocusQuestions(
        course: widget.course,
        topics: widget.topics,
        questionCount: questionCount,
        questionType: questionType,
      );
      final qs =
          (res['questions'] as List?)
              ?.map((e) => (e as Map).map((k, v) => MapEntry(k.toString(), v)))
              .toList() ??
          const [];
      _generatedQuestions = List<Map<String, dynamic>>.from(qs);
      if (!mounted) return;
      if (_generatedQuestions == null || _generatedQuestions!.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No questions generated. Please try again.'),
          ),
        );
      } else {
        // Create and save session with focus areas and questions
        final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
        final subject = '${widget.course} — ${widget.topics}';
        String? sessionId;
        try {
          sessionId = await _sessionService.startSession(
            uid: uid,
            exam: 'Custom',
            subject: subject,
            questionCount: questionCount,
            mode: 'Practice',
          );
          await _sessionService.saveSessionData(
            sessionId: sessionId,
            uid: uid,
            focusAreas: (_focusAreas == null || _focusAreas!.isEmpty)
                ? null
                : _focusAreas!.take(5).toList(),
            questions: _generatedQuestions,
          );
        } catch (_) {
          // Non-fatal; continue navigation even if session save fails
        }
        Navigator.pushNamed(
          context,
          AppRoutes.examPrepQuestion,
          arguments: {
            'exam': 'Custom',
            'subject': subject,
            'questionCount': questionCount,
            'mode': 'Practice',
            'questionType': questionType,
            'questions': _generatedQuestions,
            if (sessionId != null) 'sessionId': sessionId,
          },
        );
      }
    } catch (e) {
      setState(() => _error = 'Failed to generate questions');
    } finally {
      if (mounted) setState(() => _loadingQuestions = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final focus = _focusAreas ?? const [];
    return GradientScaffold(
      appBar: AppBar(title: const Text('Areas of Focus')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${widget.course}',
                      style: theme.textTheme.titleMedium,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Topics: ${widget.topics}',
                      style: theme.textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    if (_loadingFocus)
                      const Center(
                        child: Padding(
                          padding: EdgeInsets.symmetric(vertical: 12),
                          child: CircularProgressIndicator(),
                        ),
                      )
                    else if (focus.isNotEmpty)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: _buildBulletFocusList(focus),
                      )
                    else
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Text(
                          'AI focus areas are not available right now. Please try again shortly.',
                          style: theme.textTheme.bodySmall,
                        ),
                      ),
                    const SizedBox(height: 12),
                    Text(
                      'Tip: Open the AI Tutor to study these areas with guided explanations and examples.',
                      style: theme.textTheme.bodySmall,
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        _error!,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.error,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),

            const SizedBox(height: 16),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Question type', style: theme.textTheme.titleSmall),
                    RadioListTile<String>(
                      title: const Text('Multiple Choice (MCQ)'),
                      value: 'MCQ',
                      groupValue: questionType,
                      onChanged: (v) {
                        setState(() {
                          questionType = v ?? 'MCQ';
                          final maxCount = questionType == 'MCQ' ? 20 : 10;
                          if (questionCount > maxCount) questionCount = maxCount;
                        });
                      },
                    ),
                    RadioListTile<String>(
                      title: const Text('Theory / Open Answer'),
                      value: 'Theory',
                      groupValue: questionType,
                      onChanged: (v) {
                        setState(() {
                          questionType = v ?? 'Theory';
                          final maxCount = questionType == 'MCQ' ? 20 : 10;
                          if (questionCount > maxCount) questionCount = maxCount;
                        });
                      },
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Number of questions (Max: ${questionType == "MCQ" ? 20 : 10})',
                      style: theme.textTheme.titleSmall,
                    ),
                    Slider(
                      value: questionCount.toDouble().clamp(1.0, (questionType == 'MCQ' ? 20 : 10).toDouble()),
                      min: 1,
                      max: (questionType == 'MCQ' ? 20 : 10).toDouble(),
                      divisions: ((questionType == 'MCQ' ? 20 : 10) - 1),
                      label: '$questionCount',
                      onChanged: (v) =>
                          setState(() => questionCount = v.round()),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: _loadingQuestions ? null : _startPractice,
                        child: _loadingQuestions
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Text('Practice Now'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }

  // Render bullets only for AI-provided focus areas

  // Render bullets for focus list
  List<Widget> _buildBulletFocusList(List<String> items) {
    return items
        .map(
          (e) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('• '),
                Expanded(child: Text(e)),
              ],
            ),
          ),
        )
        .toList();
  }
}
