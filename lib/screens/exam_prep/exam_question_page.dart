import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/exam_prep_service.dart';
import '../../services/exam_ai_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepQuestionPage extends StatefulWidget {
  final String exam;
  final String subject;
  final int questionCount;
  final String mode;
  final String? questionType;
  final String? sessionId;
  final List<Map<String, dynamic>>? questions;
  const ExamPrepQuestionPage({
    super.key,
    required this.exam,
    required this.subject,
    required this.questionCount,
    required this.mode,
    this.questionType,
    this.sessionId,
    this.questions,
  });

  @override
  State<ExamPrepQuestionPage> createState() => _ExamPrepQuestionPageState();
}

class _ExamPrepQuestionPageState extends State<ExamPrepQuestionPage> {
  int index = 0;
  String? selectedOption;
  int correctCount = 0;
  final _service = ExamPrepService();
  final _ai = ExamAIService();
  final List<Map<String, dynamic>> _answers = [];
  late final List<Map<String, dynamic>> _questions;

  @override
  void initState() {
    super.initState();
    _questions = (widget.questions == null || widget.questions!.isEmpty)
        ? const []
        : widget.questions!;
    _resumeIfNeeded();
  }

  Future<void> _resumeIfNeeded() async {
    final sessionId = widget.sessionId;
    if (sessionId == null) return;
    final saved = await _service.getSavedIndex(sessionId: sessionId);
    if (!mounted) return;
    setState(() => index = saved.clamp(0, widget.questionCount - 1));
  }

  Future<void> _saveProgress(int idx) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final sessionId = widget.sessionId;
    if (uid == null || sessionId == null) return;
    await _service.updateProgress(
      sessionId: sessionId,
      uid: uid,
      currentIndex: idx,
      questionCount: widget.questionCount,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_questions.isEmpty) {
      return Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: index == 0,
          title: Text(
            '${widget.subject} — Q${index + 1}/${widget.questionCount}',
          ),
        ),
        body: const Center(child: Text('Loading questions...')),
      );
    }
    final totalCount = _questions.length;
    final current = _questions[index.clamp(0, totalCount - 1)];
    // Determine theory vs MCQ from provided question or explicit type
    final providedOptions = current['options'];
    final isTheory =
        providedOptions == null || (widget.questionType ?? 'MCQ') == 'Theory';
    final opts = providedOptions == null
        ? <String>[]
        : List<String>.from((providedOptions as List).map((e) => e.toString()));
    final isExamMode = widget.mode.toLowerCase() == 'exam';
    return WillPopScope(
      onWillPop: () async {
        await _saveProgress(index);
        return true;
      },
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: index == 0,
          toolbarHeight: 64,
          titleSpacing: 8,
          title: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primaryContainer,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  'Q${index + 1}',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        color: Theme.of(context).colorScheme.onPrimaryContainer,
                        fontWeight: FontWeight.w600,
                      ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  '${widget.subject}',
                  maxLines: 2,
                  softWrap: true,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleSmall,
                ),
              ),
            ],
          ),
        ),
        body: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                (current['question'] ?? current['q'] ?? '').toString(),
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 16),
              // Quick actions: Explain Like I'm 10 & Teach Me
              if (!isExamMode)
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  children: [
                    FilledButton.tonalIcon(
                      onPressed: () async {
                        final text = await _ai.explainLike10(
                          topic: 'Topic',
                          question: (current['question'] ?? current['q'] ?? '').toString(),
                        );
                        if (!mounted) return;
                        _showMarkdownDialog(
                          context: context,
                          title: "Explain Like I'm 10",
                          text: text,
                        );
                      },
                      icon: const Icon(Icons.lightbulb),
                      label: const Text("Explain Like I'm 10"),
                    ),
                    FilledButton.tonalIcon(
                      onPressed: () async {
                        final text = await _ai.teachTopic(
                          subject: widget.subject,
                          topic: 'Topic',
                          level: 'Exam',
                        );
                        if (!mounted) return;
                        _showMarkdownDialog(
                          context: context,
                          title: 'Teach Me This Topic',
                          text: text,
                        );
                      },
                      icon: const Icon(Icons.school),
                      label: const Text('Teach Me This Topic'),
                    ),
                  ],
                ),
              const SizedBox(height: 12),
              if (!isTheory)
                ...opts.map(
                  (o) => RadioListTile<String>(
                    title: Text(o),
                    value: o,
                    groupValue: selectedOption,
                    onChanged: (v) => setState(() => selectedOption = v),
                  ),
                )
              else
                TextField(
                  minLines: 4,
                  maxLines: 10,
                  decoration: const InputDecoration(
                    hintText: 'Write your answer here...',
                    border: OutlineInputBorder(),
                  ),
                ),
              const Spacer(),
              Row(
                children: [
                  if (index > 0)
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () async {
                          setState(() {
                            index = (index - 1).clamp(0, totalCount - 1);
                            selectedOption = null;
                          });
                          await _saveProgress(index);
                        },
                        child: const Text('Back'),
                      ),
                    ),
                  if (index > 0) const SizedBox(width: 12),
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () async {
                        // Tally correctness for MCQ
                        final currentAns =
                            (current['correct_option'] ?? current['answer'])
                                as String?;
                        if (selectedOption != null &&
                            currentAns != null &&
                            selectedOption == currentAns) {
                          correctCount += 1;
                        }
                        // Record answer for analysis
                        _answers.add({
                          'question': (current['question'] ?? current['q'])
                              .toString(),
                          'options': opts,
                          'correct_option': currentAns,
                          'student_answer': selectedOption,
                        });

                        // Practice mode: show instant feedback via AI
                        if (!isExamMode && selectedOption != null) {
                          final uid =
                              FirebaseAuth.instance.currentUser?.uid ?? '';
                          final sessionId = widget.sessionId ?? '';
                          final feedback = await _ai.evaluateAnswer(
                            uid: uid,
                            sessionId: sessionId,
                            question:
                                (current['question'] ?? current['q'] ?? '')
                                    .toString(),
                            options: opts,
                            correctOption: currentAns,
                            studentAnswer: selectedOption!,
                            subject: widget.subject,
                            examType: widget.exam,
                          );
                          if (mounted) {
                            final isCorrect = feedback['is_correct'] == true;
                            showDialog(
                              context: context,
                              builder: (_) => AlertDialog(
                                title: Text(
                                  isCorrect ? 'Correct' : 'Incorrect',
                                ),
                                content: Text(
                                  [
                                    if (feedback['explanation'] != null)
                                      feedback['explanation'].toString(),
                                    if (feedback['improvement'] != null)
                                      '\n\nTip: ${feedback['improvement']}',
                                  ].join('\n'),
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () => Navigator.pop(context),
                                    child: const Text('Continue'),
                                  ),
                                ],
                              ),
                            );
                          }
                        }
                        if (index + 1 >= totalCount) {
                          final uid = FirebaseAuth.instance.currentUser?.uid;
                          final sessionId = widget.sessionId;
                          if (uid != null && sessionId != null) {
                            await _service.completeSession(
                              sessionId: sessionId,
                              uid: uid,
                              correct: correctCount,
                              total: totalCount,
                            );
                          }
                          if (!mounted) return;
                          Navigator.pushNamed(
                            context,
                            AppRoutes.examPrepSummary,
                            arguments: {
                              'mode': widget.mode,
                              'answers': _answers,
                              'subject': widget.subject,
                              'sessionId': sessionId,
                            },
                          );
                        } else {
                          setState(() {
                            index = (index + 1).clamp(0, totalCount);
                            selectedOption = null;
                          });
                          await _saveProgress(index);
                        }
                      },
                      child: Text(index + 1 >= totalCount ? 'Finish' : 'Next'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        // No global bottom bar on this screen
      ),
    );
  }

  void _showMarkdownDialog({
    required BuildContext context,
    required String title,
    required String text,
  }) {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        titlePadding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
        contentPadding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        actionsPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        title: Text(title),
        content: SingleChildScrollView(child: _markdownStyled(text, context)),
        actions: [
          IconButton(
            tooltip: 'Copy',
            icon: const Icon(Icons.copy),
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: text));
              if (Navigator.of(context).canPop()) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Copied to clipboard')),
                );
              }
            },
          ),
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Widget _markdownStyled(String md, BuildContext context) {
    final lines = md.split('\n');
    final children = <Widget>[];
    for (final raw in lines) {
      final line = raw.trimRight();
      if (line.isEmpty) {
        children.add(const SizedBox(height: 8));
        continue;
      }
      TextStyle style = Theme.of(context).textTheme.bodyMedium!;
      String content = line;
      if (line.startsWith('### ')) {
        style = Theme.of(context).textTheme.titleSmall!.copyWith(fontWeight: FontWeight.w600);
        content = line.substring(4);
      } else if (line.startsWith('## ')) {
        style = Theme.of(context).textTheme.titleMedium!.copyWith(fontWeight: FontWeight.w700);
        content = line.substring(3);
      } else if (line.startsWith('# ')) {
        style = Theme.of(context).textTheme.titleLarge!.copyWith(fontWeight: FontWeight.w700);
        content = line.substring(2);
      } else if (line.startsWith('- ')) {
        content = '• ${line.substring(2)}';
      }
      children.add(SelectableText.rich(_boldSpans(content, style)));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }

  TextSpan _boldSpans(String text, TextStyle base) {
    final spans = <TextSpan>[];
    int i = 0;
    while (i < text.length) {
      final start = text.indexOf('**', i);
      if (start == -1) {
        spans.add(TextSpan(text: text.substring(i), style: base));
        break;
      }
      if (start > i) {
        spans.add(TextSpan(text: text.substring(i, start), style: base));
      }
      final end = text.indexOf('**', start + 2);
      if (end == -1) {
        spans.add(TextSpan(text: text.substring(start), style: base));
        break;
      }
      final boldText = text.substring(start + 2, end);
      spans.add(TextSpan(text: boldText, style: base.copyWith(fontWeight: FontWeight.bold)));
      i = end + 2;
    }
    return TextSpan(children: spans);
  }
}