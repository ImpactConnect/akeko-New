import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_math_fork/flutter_math.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepNoteQuestionPage extends StatefulWidget {
  const ExamPrepNoteQuestionPage({super.key});

  @override
  State<ExamPrepNoteQuestionPage> createState() =>
      _ExamPrepNoteQuestionPageState();
}

class _ExamPrepNoteQuestionPageState extends State<ExamPrepNoteQuestionPage> {
  int index = 0;
  late List<Map<String, dynamic>> questions;
  String subject = 'Notes';
  String? selectedOption;
  int correctCount = 0;
  final List<Map<String, dynamic>> _answers = [];
  final _ai = ExamAIService();
  final _service = ExamPrepService();
  bool _busy = false;
  final TextEditingController _theoryController = TextEditingController();
  bool _initialized = false;
  String? _sessionId;
  bool _isResuming = false;

  /// Save current progress to allow resuming later
  Future<void> _saveProgress() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _sessionId == null) return;
    
    try {
      await _service.updateProgress(
        sessionId: _sessionId!,
        uid: uid,
        currentIndex: index,
        questionCount: questions.length,
      );
      // Also save answers so far
      await _service.saveSessionData(
        sessionId: _sessionId!,
        uid: uid,
        answers: _answers,
      );
      debugPrint('[NoteQuestion] Progress saved: index=$index, answers=${_answers.length}');
    } catch (e) {
      debugPrint('[NoteQuestion] Failed to save progress: $e');
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    final args =
        ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    questions = List<Map<String, dynamic>>.from(
      (args?['questions'] ?? const <Map<String, dynamic>>[]),
    );
    subject = (args?['subject']?.toString().trim().isNotEmpty ?? false)
        ? args!['subject'].toString().trim()
        : 'Notes';
    _sessionId = args?['sessionId']?.toString();
    
    // Check for resume: startIndex and previous answers
    final startIndex = args?['startIndex'] as int?;
    final savedAnswers = args?['savedAnswers'] as List?;
    if (startIndex != null && startIndex > 0) {
      index = startIndex.clamp(0, questions.length - 1);
      _isResuming = true;
      debugPrint('[NoteQuestion] Resuming from index $index');
    }
    if (savedAnswers != null) {
      _answers.addAll(savedAnswers.map((a) => Map<String, dynamic>.from(a as Map)));
      correctCount = _answers.where((a) => a['isCorrect'] == true).length;
      debugPrint('[NoteQuestion] Restored ${_answers.length} previous answers, correctCount=$correctCount');
    }
    
    // If session isn't provided, start one so summary and recent sessions work
    if (_sessionId == null) {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        _service
            .startSession(
              uid: uid,
              exam: 'Notes Practice',
              subject: subject,
              questionCount: questions.length,
            )
            .then((id) async {
              _sessionId = id;
              // Persist questions for history
              await _service.saveSessionData(
                sessionId: id,
                uid: uid,
                questions: questions,
              );
            });
      }
    }
    _initialized = true;
  }

  @override
  Widget build(BuildContext context) {
    if (questions.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('From Notes')),
        body: const Center(
          child: Text('No questions generated. Please go back and retry.'),
        ),
      );
    }

    final totalCount = questions.length;
    final current = questions[index.clamp(0, totalCount - 1)];
    final opts = List<String>.from(
      (current['options'] ?? const []).map((e) => e.toString()),
    );
    final isTheory = opts.isEmpty;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        // Show confirmation dialog
        final shouldPause = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Pause Session?'),
            content: const Text('Your progress will be saved. You can resume later from Recent Sessions.'),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancel'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Pause & Exit'),
              ),
            ],
          ),
        ) ?? false;
        
        if (shouldPause && mounted) {
          await _saveProgress();
          if (mounted) Navigator.pop(context);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text('From Notes — Q${index + 1}'),
          actions: [
            IconButton(
              icon: const Icon(Icons.pause_circle_outline),
              tooltip: 'Pause Session',
              onPressed: () async {
                final shouldPause = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('Pause Session?'),
                    content: const Text('Your progress will be saved. You can resume later from Recent Sessions.'),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text('Cancel'),
                      ),
                      TextButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('Pause & Exit'),
                      ),
                    ],
                  ),
                ) ?? false;
                
                if (shouldPause && mounted) {
                  await _saveProgress();
                  if (mounted) Navigator.pop(context);
                }
              },
            ),
          ],
        ),
      body: Stack(
        children: [
          SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(
              16,
              16,
              16,
              MediaQuery.of(context).viewInsets.bottom + 120,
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
                    child: _buildRichContent(
                      (current['question'] ?? current['question_text'] ?? 'Question unavailable').toString().trim(),
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton.tonalIcon(
                    onPressed: _busy
                        ? null
                        : () async {
                            setState(() => _busy = true);
                            final text = await _ai.explainQuestion(
                              question: (current['question'] ?? current['question_text'] ?? '').toString(),
                              subject: subject,
                            );
                            if (mounted) setState(() => _busy = false);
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
                              title: _buildRichContent(o),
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
                const SizedBox(height: 8),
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
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 8, 16, 16),
        child: Builder(
          builder: (context) {
            final totalCount = questions.length;
            final current = questions[index.clamp(0, totalCount - 1)];
            final opts = List<String>.from(
              (current['options'] ?? const []).map((e) => e.toString()),
            );
            final isTheory = opts.isEmpty;
            return Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _busy
                        ? null
                        : index > 0
                        ? () {
                            setState(() {
                              index = (index - 1).clamp(0, totalCount - 1);
                              selectedOption = null;
                            });
                            _theoryController.clear();
                            _saveProgress();
                          }
                        : null,
                    child: const Text('Back'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    onPressed: _busy
                        ? null
                        : () async {
                            final correctOption =
                                (current['correct_option'] ?? current['answer'])
                                    as String?;

                            if (!isTheory && selectedOption != null) {
                              setState(() => _busy = true);
                              final feedback = await _ai.evaluateAnswer(
                                uid:
                                    FirebaseAuth.instance.currentUser?.uid ??
                                    '',
                                sessionId: '',
                                question: (current['question'] ?? current['question_text'] ?? '')
                                    .toString(),
                                options: opts,
                                correctOption: correctOption,
                                studentAnswer: selectedOption!,
                                subject: subject,
                                examType: 'Custom',
                              );
                              if (mounted) setState(() => _busy = false);

                              final isCorrect = feedback['is_correct'] == true;
                              
                              // Store AI feedback and isCorrect for this question
                              // This will be used when creating the answer entry below
                              if (_answers.length > index) {
                                _answers[index]['ai_feedback'] = feedback;
                                _answers[index]['isCorrect'] = isCorrect;
                              } else {
                                // Pre-create entry with AI result
                                _answers.add({
                                  'question': (current['question'] ?? current['question_text'] ?? '').toString(),
                                  'ai_feedback': feedback,
                                  'isCorrect': isCorrect,
                                });
                              }
                              
                              if (isCorrect) correctCount += 1;
                              
                              final isLast = (index + 1 >= totalCount);
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrect ? 'Correct' : 'Incorrect',
                                  ),
                                  content: SingleChildScrollView(
                                    child: _buildRichContent(
                                      [
                                        if (feedback['explanation'] != null)
                                          feedback['explanation'].toString(),
                                        if (!isCorrect &&
                                            feedback['improvement'] != null)
                                          '\n\n**Hint:** ${feedback['improvement']}',
                                      ].join('\n'),
                                      style: Theme.of(context).textTheme.bodyMedium,
                                    ),
                                  ),
                                  actions: [
                                    if (!isCorrect && isLast)
                                      TextButton(
                                        onPressed: () =>
                                            Navigator.pop(context, 'retry'),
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
                                // Undo the correctCount increment if retrying
                                if (isCorrect) correctCount -= 1;
                                return;
                              }
                            }

                            if (isTheory &&
                                _theoryController.text.trim().isNotEmpty) {
                              setState(() => _busy = true);
                              Map<String, dynamic>
                              feedback = await _ai.evaluateAnswer(
                                uid:
                                    FirebaseAuth.instance.currentUser?.uid ??
                                    '',
                                sessionId: _sessionId ?? '',
                                question: (current['question'] ?? current['question_text'] ?? '')
                                    .toString(),
                                options: const [],
                                correctOption: null,
                                studentAnswer: _theoryController.text.trim(),
                                subject: subject,
                                examType: 'Custom',
                              );
                              if (mounted) setState(() => _busy = false);

                              final isCorrectTheory =
                                  feedback['is_correct'] == true;
                              final isLast = (index + 1 >= totalCount);
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrectTheory ? 'Correct' : 'Incorrect',
                                  ),
                                  content: SingleChildScrollView(
                                    child: _buildRichContent(
                                      [
                                        if (feedback['explanation'] != null)
                                          feedback['explanation'].toString(),
                                        if (!isCorrectTheory &&
                                            feedback['improvement'] != null)
                                          '\n\n**Hint:** ${feedback['improvement']}',
                                      ].join('\n'),
                                      style: Theme.of(context).textTheme.bodyMedium,
                                    ),
                                  ),
                                  actions: [
                                    if (!isCorrectTheory && isLast)
                                      TextButton(
                                        onPressed: () =>
                                            Navigator.pop(context, 'retry'),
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
                                // Do not advance; allow retry on the last question
                                return;
                              }
                              if (isCorrectTheory) correctCount += 1;
                              
                              // Store AI feedback and isCorrect for this theory question
                              if (_answers.length > index) {
                                (_answers[index])['ai_feedback'] = feedback;
                                (_answers[index])['isCorrect'] = isCorrectTheory;
                              } else {
                                // Pre-create entry with AI result for theory
                                _answers.add({
                                  'question': (current['question'] ?? '').toString(),
                                  'ai_feedback': feedback,
                                  'isCorrect': isCorrectTheory,
                                });
                              }
                            }

                            // Extract just the letter from selectedOption (e.g., "A. Text..." -> "A")
                            String? studentAnswerForSave = selectedOption;
                            if (!isTheory && selectedOption != null) {
                              // Try to extract the letter at the start (A, B, C, D, etc.)
                              final match = RegExp(r'^([A-Za-z])[\.\s]').firstMatch(selectedOption!);
                              if (match != null) {
                                studentAnswerForSave = match.group(1)?.toUpperCase();
                              }
                            }

                            // Get AI's isCorrect if we already have an entry for this question
                            bool aiIsCorrect = false;
                            if (_answers.length > index) {
                              aiIsCorrect = _answers[index]['isCorrect'] == true;
                            }

                            final entry = {
                              'question': (current['question'] ?? '').toString(),
                              'options': opts,
                              'correct_option': correctOption,
                              'student_answer': isTheory
                                  ? _theoryController.text.trim()
                                  : studentAnswerForSave,
                              // Trust AI's verdict if available, otherwise fall back to local comparison
                              'isCorrect': _answers.length > index
                                  ? aiIsCorrect
                                  : (!isTheory &&
                                      studentAnswerForSave != null &&
                                      correctOption != null &&
                                      studentAnswerForSave.toUpperCase() == correctOption.toUpperCase()),
                            };
                            if (_answers.length > index) {
                              // Preserve existing feedback if updating
                              final existing = _answers[index];
                              if (existing.containsKey('ai_feedback')) {
                                entry['ai_feedback'] = existing['ai_feedback'];
                              }
                              _answers[index] = entry;
                            } else {
                              _answers.add(entry);
                            }
                            
                            // Re-calculate correct count from all answers to be safe
                            correctCount = _answers.where((a) => a['isCorrect'] == true).length;

                            if (index + 1 >= totalCount) {
                              if (!mounted) return;
                              final uid =
                                  FirebaseAuth.instance.currentUser?.uid;
                              if (uid != null && _sessionId != null) {
                                await _service.completeSession(
                                  sessionId: _sessionId!,
                                  uid: uid,
                                  correct: correctCount,
                                  total: totalCount,
                                );
                                await _service.saveSessionData(
                                  sessionId: _sessionId!,
                                  uid: uid,
                                  answers: _answers,
                                );
                              }
                              Navigator.pushNamed(
                                context,
                                AppRoutes.examPrepSummary,
                                arguments: {
                                  'mode': 'practice',
                                  'answers': _answers,
                                  'subject': subject,
                                  'sessionId': _sessionId,
                                  'score': correctCount,
                                  'total': totalCount,
                                },
                              );
                            } else {
                              setState(() {
                                index = (index + 1).clamp(0, totalCount);
                                selectedOption = null;
                              });
                              _theoryController.clear();
                              _saveProgress();
                            }
                          },
                    child: Text(index + 1 >= totalCount ? 'Finish' : 'Next'),
                  ),
                ),
              ],
            );
          },
        ),
      ),
      ),
    );
  }

  @override
  void dispose() {
    _theoryController.dispose();
    super.dispose();
  }


  /// Renders text with optional LaTeX support and Markdown bolding
  Widget _buildRichContent(String content, {TextStyle? style}) {
    // Regex to split by LaTeX delimiters:
    // $$...$$ for block math (must match first - greedy)
    // $...$ for inline math (single dollar signs)
    // \\(...\\) for inline math
    // \\[...\\] for block math
    // Note: Match $$ before $ to avoid partial matches
    final regex = RegExp(r'(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$|\\\\[\[\]][\s\S]*?\\\\[\[\]]|\\\\[\(\)][\s\S]*?\\\\[\(\)])');
    final parts = content.split(regex);
    final matches = regex.allMatches(content).map((e) => e.group(0)!).toList();
    
    final children = <Widget>[];
    final baseStyle = style ?? Theme.of(context).textTheme.bodyMedium!;

    for (int i = 0; i < parts.length; i++) {
      // Add text part (handling markdown bold)
      if (parts[i].isNotEmpty) {
        children.add(Text.rich(
          _boldSpans(parts[i], baseStyle),
        ));
      }

      // Add math part if available
      if (i < matches.length) {
        String math = matches[i];
        bool isBlock = math.startsWith(r'$$') || math.startsWith(r'\[');
        // Strip delimiters
        if (math.startsWith(r'$$')) {
          math = math.substring(2, math.length - 2);
        } else if (math.startsWith(r'$')) {
          // Single $ delimiter
          math = math.substring(1, math.length - 1);
        } else if (math.startsWith(r'\[')) {
          math = math.substring(2, math.length - 2);
        } else if (math.startsWith(r'\(')) {
          math = math.substring(2, math.length - 2);
        }

        try {
          children.add(Math.tex(
            math,
            textStyle: baseStyle,
            mathStyle: isBlock ? MathStyle.display : MathStyle.text,
          ));
        } catch (e) {
          // Fallback to plain text if math parsing fails
          children.add(Text(math, style: baseStyle));
        }
      }
    }

    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 4,
      runSpacing: 4,
      children: children,
    );
  }

  void _showMarkdownDialog({
    required BuildContext context,
    required String title,
    required String text,
  }) {
    final md = _markdownStyled(text, context);
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        titlePadding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
        contentPadding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        actionsPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        title: Text(title),
        content: ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(context).size.height * 0.6,
          ),
          child: SingleChildScrollView(child: md),
        ),
        actions: [
          IconButton(
            tooltip: 'Copy',
            icon: const Icon(Icons.copy),
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: text));
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Copied to clipboard')),
              );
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
      if (line.startsWith('#### ')) {
        style = Theme.of(
          context,
        ).textTheme.titleSmall!.copyWith(fontWeight: FontWeight.bold);
        content = line.substring(5);
      } else if (line.startsWith('### ')) {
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
      children.add(_buildRichContent(content, style: style));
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
