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
  final String? year;
  final List<Map<String, dynamic>>? questions;

  const ExamPrepQuestionPage({
    super.key,
    required this.exam,
    required this.subject,
    required this.questionCount,
    required this.mode,
    this.questionType,
    this.sessionId,
    this.year,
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
  late List<Map<String, dynamic>> _questions;
  final Map<int, bool> _retried = {};
  bool _busy = false;
  bool _isLoading = false;
  bool _savedQuestionsOnce = false;
  final TextEditingController _theoryController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _questions = (widget.questions == null || widget.questions!.isEmpty)
        ? []
        : widget.questions!;
    
    if (_questions.isEmpty) {
      _fetchQuestions();
    } else {
      _resumeIfNeeded();
    }
  }

  Future<void> _fetchQuestions() async {
    setState(() => _isLoading = true);
    debugPrint('[ExamQuestion] Fetching questions...');
    debugPrint('[ExamQuestion] exam: ${widget.exam}, subject: ${widget.subject}, year: ${widget.year}, limit: ${widget.questionCount}');
    
    try {
      final result = await _service.fetchExamQuestions(
        examType: widget.exam,
        subject: widget.subject,
        year: widget.year,
        limit: widget.questionCount,
      );
      debugPrint('[ExamQuestion] Result: $result');
      debugPrint('[ExamQuestion] Questions count: ${(result['questions'] as List?)?.length ?? 0}');
      
      final list = result['questions'] as List;
      if (mounted) {
        setState(() {
          _questions = list.map((e) => Map<String, dynamic>.from(e)).toList();
          _isLoading = false;
        });
        _resumeIfNeeded();
      }
    } catch (e, stack) {
      debugPrint('[ExamQuestion] ERROR: $e');
      debugPrint('[ExamQuestion] Stack: $stack');
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to load questions: $e')),
        );
      }
    }
  }

  Future<void> _resumeIfNeeded() async {
    final sessionId = widget.sessionId;
    if (sessionId == null) return;
    final saved = await _service.getSavedIndex(sessionId: sessionId);
    if (!mounted) return;
    setState(() => index = saved.clamp(0, widget.questionCount - 1));
    // Save questions to session for export if not already
    if (!_savedQuestionsOnce && _questions.isNotEmpty) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        await _service.saveSessionData(
          sessionId: sessionId,
          uid: uid,
          questions: _questions,
        );
        _savedQuestionsOnce = true;
      }
    }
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
          automaticallyImplyLeading: true,
          title: Text(
            '${widget.subject}',
          ),
        ),
        body: Center(
          child: _isLoading
              ? const CircularProgressIndicator()
              : Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Text('No questions found for this selection.'),
                    const SizedBox(height: 16),
                    ElevatedButton(
                      onPressed: () => Navigator.pop(context),
                      child: const Text('Go Back'),
                    ),
                  ],
                ),
        ),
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
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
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
        body: Stack(
          children: [
            SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(
                16,
                16,
                16,
                MediaQuery.of(context).viewInsets.bottom + 16,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Card(
                    elevation: 4,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Text(
                        (current['question'] ?? current['question_text'] ?? current['q'] ?? '').toString(),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  // Quick action: Hints
                  if (!isExamMode)
                    Align(
                      alignment: Alignment.centerLeft,
                      child: FilledButton.tonalIcon(
                        onPressed: () async {
                          setState(() => _busy = true);
                          final text = await _ai.explainQuestion(
                            question:
                                (current['question'] ?? current['q'] ?? '')
                                    .toString(),
                            subject: widget.subject,
                          );
                          if (mounted) setState(() => _busy = false);
                          if (!mounted) return;
                          _showMarkdownDialog(
                            context: context,
                            title: 'Hints',
                            text: text,
                          );
                        },
                        icon: const Icon(Icons.tips_and_updates),
                        label: const Text('Hints'),
                      ),
                    ),
                  const SizedBox(height: 12),
                  Card(
                    elevation: 3,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (!isTheory)
                            ...opts.map(
                              (o) => RadioListTile<String>(
                                title: Text(o),
                                value: o,
                                groupValue: selectedOption,
                                onChanged: (v) =>
                                    setState(() => selectedOption = v),
                              ),
                            )
                          else
                            TextField(
                              controller: _theoryController,
                              minLines: 4,
                              maxLines: 10,
                              decoration: const InputDecoration(
                                hintText: 'Write your answer here...',
                                border: OutlineInputBorder(),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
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
                            // Determine correct answer once
                            final currentAns =
                                (current['correct_option'] ?? current['answer'])
                                    as String?;

                            // Practice mode: show instant feedback via AI BEFORE recording answer
                            Map<String, dynamic>? feedback;
                            if (!isExamMode && selectedOption != null) {
                              final uid =
                                  FirebaseAuth.instance.currentUser?.uid ?? '';
                              final sessionId = widget.sessionId ?? '';
                              setState(() => _busy = true);
                              feedback = await _ai.evaluateAnswer(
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
                              if (mounted) setState(() => _busy = false);
                              final isCorrect = (feedback?['is_correct'] == true);
                              final alreadyRetried = _retried[index] == true;
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrect ? 'Correct' : 'Incorrect',
                                  ),
                                  content: Text(
                                    [
                                      if ((feedback ?? const <String, dynamic>{})['explanation'] != null)
                                        (feedback ?? const <String, dynamic>{})['explanation'].toString(),
                                      if (!isCorrect &&
                                          (feedback ?? const <String, dynamic>{})['improvement'] != null)
                                        '\n\nHint: ${(feedback ?? const <String, dynamic>{})['improvement']}',
                                    ].join('\n'),
                                  ),
                                  actions: [
                                    if (!isCorrect && !alreadyRetried)
                                      TextButton(
                                        onPressed: () {
                                          _retried[index] = true;
                                          selectedOption = null;
                                          Navigator.pop(context, 'retry');
                                        },
                                        child: const Text('Try Again'),
                                      ),
                                    TextButton(
                                      onPressed: () =>
                                          Navigator.pop(context, 'continue'),
                                      child: const Text('Continue'),
                                    ),
                                  ],
                                ),
                              );
                              if (result == 'retry') {
                                // Do not advance; allow user to retry
                                return;
                              }
                            }
                            // Theory practice: evaluate and show feedback
                            if (!isExamMode && isTheory && _theoryController.text.trim().isNotEmpty) {
                              final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
                              final sessionId = widget.sessionId ?? '';
                              setState(() => _busy = true);
                              feedback = await _ai.evaluateAnswer(
                                uid: uid,
                                sessionId: sessionId,
                                question: (current['question'] ?? current['q'] ?? '').toString(),
                                options: const [],
                                correctOption: null,
                                studentAnswer: _theoryController.text.trim(),
                                subject: widget.subject,
                                examType: widget.exam,
                              );
                              if (mounted) setState(() => _busy = false);
                              final isCorrect = (feedback?['is_correct'] == true);
                              final isLast = (index + 1 >= totalCount);
                              final alreadyRetried = _retried[index] == true;
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(isCorrect ? 'Correct' : 'Incorrect'),
                                  content: Text([
                                    if ((feedback ?? const <String, dynamic>{})['explanation'] != null)
                                      (feedback ?? const <String, dynamic>{})['explanation'].toString(),
                                    if (!isCorrect && (feedback ?? const <String, dynamic>{})['improvement'] != null)
                                      '\n\nHint: ${(feedback ?? const <String, dynamic>{})['improvement']}',
                                  ].join('\n')),
                                  actions: [
                                    if (!isCorrect && isLast && !alreadyRetried)
                                      TextButton(
                                        onPressed: () {
                                          _retried[index] = true;
                                          Navigator.pop(context, 'retry');
                                        },
                                        child: const Text('Try Again'),
                                      ),
                                    TextButton(
                                      onPressed: () => Navigator.pop(context, 'continue'),
                                      child: const Text('Continue'),
                                    ),
                                  ],
                                ),
                              );
                              if (result == 'retry') {
                                // Do not advance; allow retry on the last question
                                return;
                              }
                              if (isCorrect) {
                                correctCount += 1;
                              }
                            }

                            // Record FINAL answer only once (replace if revisiting)
                            final entry = {
                              'question': (current['question'] ?? current['q'])
                                  .toString(),
                              'options': opts,
                              'correct_option': currentAns,
                              'student_answer': isTheory
                                  ? _theoryController.text.trim()
                                  : selectedOption,
                              if (feedback != null) 'ai_feedback': feedback,
                            };
                            if (_answers.length > index) {
                              _answers[index] = entry;
                            } else {
                              _answers.add(entry);
                            }
                            // Tally correctness for MCQ based on FINAL selection
                            if (selectedOption != null &&
                                currentAns != null &&
                                selectedOption == currentAns) {
                              correctCount += 1;
                            }
                            if (index + 1 >= totalCount) {
                              final uid =
                                  FirebaseAuth.instance.currentUser?.uid;
                              final sessionId = widget.sessionId;
                              if (uid != null && sessionId != null) {
                                await _service.completeSession(
                                  sessionId: sessionId,
                                  uid: uid,
                                  correct: correctCount,
                                  total: totalCount,
                                );
                                await _service.saveSessionData(
                                  sessionId: sessionId,
                                  uid: uid,
                                  answers: _answers,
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
                              _theoryController.clear();
                              await _saveProgress(index);
                            }
                          },
                          child: Text(
                            index + 1 >= totalCount ? 'Finish' : 'Next',
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (_busy)
              const Positioned.fill(
                child: Stack(
                  children: [
                    ModalBarrier(color: Color(0x26000000), dismissible: false),
                    Center(child: CircularProgressIndicator()),
                  ],
                ),
              ),
          ],
        ),
        // No global bottom bar on this screen
      ),
    );
  }

  @override
  void dispose() {
    _theoryController.dispose();
    super.dispose();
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
        style = Theme.of(
          context,
        ).textTheme.titleSmall!.copyWith(fontWeight: FontWeight.w600);
        content = line.substring(4);
      } else if (line.startsWith('## ')) {
        style = Theme.of(
          context,
        ).textTheme.titleMedium!.copyWith(fontWeight: FontWeight.w700);
        content = line.substring(3);
      } else if (line.startsWith('# ')) {
        style = Theme.of(
          context,
        ).textTheme.titleLarge!.copyWith(fontWeight: FontWeight.w700);
        content = line.substring(2);
      } else if (line.startsWith('- ')) {
        content = '• ${line.substring(2)}';
      }
      children.add(SelectableText.rich(_boldSpans(content, style)));
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: children,
    );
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
      spans.add(
        TextSpan(
          text: boldText,
          style: base.copyWith(fontWeight: FontWeight.bold),
        ),
      );
      i = end + 2;
    }
    return TextSpan(children: spans);
  }
}