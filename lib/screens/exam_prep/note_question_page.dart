import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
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
  final Map<int, bool> _retried = {}; // Track retries per question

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
                  subject,
                  maxLines: 2,
                  softWrap: true,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleSmall,
                ),
              ),
            ],
          ),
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
                // Hints and Teach Me This buttons on same row
                Row(
                  children: [
                    FilledButton.tonalIcon(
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
                    const SizedBox(width: 12),
                    FilledButton.tonalIcon(
                      onPressed: _busy ? null : () => _showTeachMeDialog(current, opts),
                      icon: const Icon(Icons.school),
                      label: const Text('Teach Me This'),
                    ),
                  ],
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
                                  'question': (current['question'] ?? '').toString(),
                                  'ai_feedback': feedback,
                                  'isCorrect': isCorrect,
                                });
                              }
                              
                              if (isCorrect) correctCount += 1;
                              
                              final isLast = (index + 1 >= totalCount);
                              final alreadyRetried = _retried[index] == true;
                              
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrect ? 'Correct' : 'Incorrect',
                                    style: TextStyle(color: isCorrect ? Colors.green : Colors.red),
                                  ),
                                  content: SingleChildScrollView(
                                    child: _buildRichContent(
                                      [
                                        if (feedback['explanation'] != null)
                                          feedback['explanation'].toString(),
                                        if (!isCorrect &&
                                            feedback['improvement'] != null)
                                          '\n\nHint: ${feedback['improvement']}',
                                      ].join('\n'),
                                    ),
                                  ),
                                  actions: [
                                    if (!isCorrect && !alreadyRetried)
                                      TextButton(
                                        onPressed: () {
                                          _retried[index] = true;
                                          selectedOption = null; // Reset selection for retry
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
                                // Undo the correctCount increment if retrying
                                if (isCorrect) correctCount -= 1;
                                setState(() {}); // Refresh UI to clear selection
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
                              final alreadyRetriedTheory = _retried[index] == true;
                              
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrectTheory ? 'Correct' : 'Incorrect',
                                    style: TextStyle(color: isCorrectTheory ? Colors.green : Colors.red),
                                  ),
                                  content: SingleChildScrollView(
                                    child: _buildRichContent(
                                      [
                                        if (feedback['explanation'] != null)
                                          feedback['explanation'].toString(),
                                        if (!isCorrectTheory &&
                                            feedback['improvement'] != null)
                                          '\n\nHint: ${feedback['improvement']}',
                                      ].join('\n'),
                                    ),
                                  ),
                                  actions: [
                                    if (!isCorrectTheory && !alreadyRetriedTheory)
                                      TextButton(
                                        onPressed: () {
                                          _retried[index] = true;
                                          _theoryController.clear(); // Reset for retry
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
                                // Do not advance; allow retry
                                setState(() {});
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

  /// Show "Teach Me This Concept" dialog with topic detection
  Future<void> _showTeachMeDialog(Map<String, dynamic> current, List<String> opts) async {
    final questionText = (current['question'] ?? current['question_text'] ?? '').toString();
    final totalCount = questions.length;
    
    String? detectedTopic;
    bool isLoading = true;
    bool showMiniExplanation = false;
    String? miniExplanation;
    
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          if (isLoading && detectedTopic == null) {
            _ai.detectTopic(
              question: questionText,
              subject: subject,
              options: opts,
            ).then((topic) {
              if (ctx.mounted) {
                setDialogState(() {
                  detectedTopic = topic;
                  isLoading = false;
                });
              }
            });
          }
          
          return AlertDialog(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            title: Row(
              children: [
                Icon(Icons.school, color: Theme.of(ctx).colorScheme.primary),
                const SizedBox(width: 8),
                const Text('Learn This Concept'),
              ],
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isLoading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: Row(
                        children: [
                          SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)),
                          SizedBox(width: 12),
                          Text('Detecting topic...'),
                        ],
                      ),
                    )
                  else ...[
                    Text(
                      "I'll take you to the AI Tutor to teach you about:",
                      style: Theme.of(ctx).textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: Theme.of(ctx).colorScheme.primaryContainer,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        detectedTopic ?? 'This Concept',
                        style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: Theme.of(ctx).colorScheme.onPrimaryContainer,
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Icon(Icons.bar_chart, size: 18, color: Theme.of(ctx).colorScheme.secondary),
                      const SizedBox(width: 8),
                      Text('Progress: ${index + 1}/$totalCount questions'),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(Icons.save, size: 18, color: Theme.of(ctx).colorScheme.secondary),
                      const SizedBox(width: 8),
                      const Expanded(child: Text('Your session will be saved.')),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(Icons.history, size: 18, color: Theme.of(ctx).colorScheme.secondary),
                      const SizedBox(width: 8),
                      const Expanded(child: Text('Resume anytime from Recent Sessions.')),
                    ],
                  ),
                  const SizedBox(height: 16),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Cancel'),
              ),
              FilledButton.icon(
                onPressed: isLoading ? null : () async {
                  Navigator.pop(ctx);
                  await _navigateToTutor(questionText, detectedTopic ?? subject, opts);
                },
                icon: const Icon(Icons.rocket_launch, size: 18),
                label: const Text('Start Learning'),
              ),
            ],
          );
        },
      ),
    );
  }

  Future<void> _navigateToTutor(String questionText, String topic, List<String> opts) async {
    await _saveProgress();
    
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .collection('help_requests')
          .add({
        'topic': topic,
        'subject': subject,
        'question': questionText,
        'source': 'notes_practice',
        'source_session_id': _sessionId,
        'source_question_index': index,
        'timestamp': FieldValue.serverTimestamp(),
      });
    } catch (_) {}
    
    final sessionDoc = FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .collection('tutor_sessions')
        .doc();
    
    try {
      await sessionDoc.set({
        'subject': subject,
        'topic': topic,
        'level': 'Notes Practice',
        'mode': 'area_selection',
        'source': 'notes_practice',
        'source_question': questionText,
        'source_options': opts,
        'source_session_id': _sessionId,
        'source_question_index': index,
        'created_at': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
        'messages': [],
      });
      
      if (!mounted) return;
      Navigator.pushNamed(
        context,
        AppRoutes.aiTutorChat,
        arguments: {
          'sessionId': sessionDoc.id,
          'subject': subject,
          'level': 'Notes Practice',
          'topic': topic,
        },
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not start tutor session: $e')),
      );
    }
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
