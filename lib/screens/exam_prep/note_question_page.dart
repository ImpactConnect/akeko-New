import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_math_fork/flutter_math.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../widgets/zoomable_image_widget.dart';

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

  // Exam simulation state
  String _mode = 'Practice'; // Practice or Exam
  int? _durationMinutes;
  Timer? _examTimer;
  int _remainingSeconds = 0;
  bool _timerWarningShown = false;
  final Set<int> _answeredIndices = {};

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
    
    // Parse exam mode and duration
    _mode = args?['mode'] as String? ?? 'Practice';
    _durationMinutes = args?['durationMinutes'] as int?;
    
    // Check for resume: startIndex, savedAnswers, remaining_seconds
    final startIndex = args?['startIndex'] as int?;
    final savedAnswers = args?['savedAnswers'] as List?;
    final savedRemainingSeconds = args?['remaining_seconds'] as int?;
    final savedAnsweredIndices = args?['answered_indices'] as List?;
    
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
    if (savedAnsweredIndices != null) {
      _answeredIndices.addAll(savedAnsweredIndices.cast<int>());
    }
    
    // Initialize timer for Exam mode
    if (_mode.toLowerCase() == 'exam' && _durationMinutes != null) {
      // Use saved remaining time if resuming, otherwise use full duration
      if (savedRemainingSeconds != null && savedRemainingSeconds > 0) {
        _remainingSeconds = savedRemainingSeconds;
        debugPrint('[NoteQuestion] Restored timer: $_remainingSeconds seconds');
      } else {
        _remainingSeconds = _durationMinutes! * 60;
      }
      // Start timer after a brief delay
      Future.delayed(const Duration(milliseconds: 500), () {
        if (mounted && _examTimer == null && _remainingSeconds > 0) {
          _startExamTimer();
        }
      });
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
              mode: _mode,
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
      return GradientScaffold(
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

    final isExamMode = _mode.toLowerCase() == 'exam';

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        
        // In exam mode, show special exit dialog
        if (isExamMode && _durationMinutes != null) {
          final shouldExit = await _showExitConfirmationDialog();
          if (shouldExit == true && mounted) {
            _examTimer?.cancel();
            await _saveProgressWithTimer();
            Navigator.pushNamedAndRemoveUntil(
              context,
              AppRoutes.examPrepIntro,
              (route) => false,
            );
          }
          return;
        }
        
        // Practice mode: show simple pause dialog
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
      child: GradientScaffold(
        appBar: AppBar(
          automaticallyImplyLeading: index == 0,
          toolbarHeight: 56,
          titleSpacing: 4,
          title: Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primaryContainer,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  'Q${index + 1}/$totalCount',
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                    color: Theme.of(context).colorScheme.onPrimaryContainer,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  subject,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w500),
                ),
              ),
            ],
          ),
          actions: [
            // Timer display for Exam mode
            if (isExamMode && _durationMinutes != null)
              Container(
                margin: const EdgeInsets.only(right: 4),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: _remainingSeconds <= 300
                      ? Colors.red.withOpacity(0.15)
                      : Theme.of(context).colorScheme.secondaryContainer,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: _remainingSeconds <= 300 ? Colors.red : Theme.of(context).colorScheme.secondary,
                    width: 1,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.timer_outlined,
                      size: 14,
                      color: _remainingSeconds <= 300 ? Colors.red : Theme.of(context).colorScheme.secondary,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      _formatTimer(_remainingSeconds),
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                        color: _remainingSeconds <= 300 ? Colors.red : Theme.of(context).colorScheme.secondary,
                      ),
                    ),
                  ],
                ),
              ),
            // Question grid button (exam mode only)
            if (isExamMode)
              IconButton(
                icon: const Icon(Icons.grid_view_rounded, size: 22),
                tooltip: 'Question Grid',
                padding: const EdgeInsets.all(8),
                constraints: const BoxConstraints(),
                onPressed: () => _showQuestionGrid(context),
              ),
            // Pause button (practice mode only)
            if (!isExamMode)
              IconButton(
                icon: const Icon(Icons.pause_circle_outline),
                tooltip: 'Pause Session',
                onPressed: () async {
                  final shouldPause = await showDialog<bool>(
                    context: context,
                    builder: (ctx) => AlertDialog(
                      title: const Text('Pause Session?'),
                      content: const Text('Your progress will be saved.'),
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
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Show image if available
                        if (_getImageUrl(current) != null && _getImageUrl(current)!.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Center(
                              child: ZoomableImageWidget(
                                imageUrl: _getImageUrl(current)!,
                                maxHeight: 250,
                              ),
                            ),
                          ),
                        _buildRichContent(
                          (current['question'] ?? current['question_text'] ?? 'Question unavailable').toString().trim(),
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ],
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
                                options: opts,
                                imageUrl: _getImageUrl(current),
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
                                imageUrl: _getImageUrl(current),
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
                                imageUrl: _getImageUrl(current),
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
                            
                            // Mark this question as answered for the grid
                            _answeredIndices.add(index);
                            
                            // Re-calculate correct count from all answers to be safe
                            correctCount = _answers.where((a) => a['isCorrect'] == true).length;

                            if (index + 1 >= totalCount) {
                              // Cancel timer on manual finish
                              _examTimer?.cancel();
                              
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
                                  'mode': _mode,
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
              imageUrl: _getImageUrl(current),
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
                const Flexible(
                  child: Text(
                    'Learn This Concept',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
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

  /// Helper to get image URL from question with multiple field name support
  String? _getImageUrl(Map<String, dynamic> question) {
    return (question['media_url'] as String?) ?? 
           (question['image_url'] as String?) ?? 
           (question['imageUrl'] as String?) ?? 
           (question['image'] as String?);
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
    // Auto-save progress with timer if exam mode
    if (_mode.toLowerCase() == 'exam' && _remainingSeconds > 0) {
      _saveProgressWithTimer();
    }
    _examTimer?.cancel();
    _theoryController.dispose();
    super.dispose();
  }

  // ============ EXAM SIMULATION METHODS ============

  void _startExamTimer() {
    _examTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      setState(() {
        _remainingSeconds--;
      });
      
      if (_remainingSeconds == 300 && !_timerWarningShown) {
        _timerWarningShown = true;
        _showTimeWarningDialog();
      }
      
      if (_remainingSeconds <= 0) {
        timer.cancel();
        _autoSubmitExam();
      }
    });
  }

  void _showTimeWarningDialog() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        icon: const Icon(Icons.warning_amber_rounded, color: Colors.orange, size: 48),
        title: const Text('5 Minutes Remaining!'),
        content: const Text('You have 5 minutes left. Please review your answers.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Continue'),
          ),
        ],
      ),
    );
  }

  Future<void> _autoSubmitExam() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid != null && _sessionId != null) {
      await _service.completeSession(
        sessionId: _sessionId!,
        uid: uid,
        correct: correctCount,
        total: questions.length,
      );
      await _service.saveSessionData(
        sessionId: _sessionId!,
        uid: uid,
        answers: _answers,
      );
    }
    
    if (!mounted) return;
    
    await showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        icon: const Icon(Icons.timer_off, color: Colors.red, size: 48),
        title: const Text("Time's Up!"),
        content: const Text('Your exam has been automatically submitted.'),
        actions: [
          ElevatedButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('View Results'),
          ),
        ],
      ),
    );
    
    if (!mounted) return;
    Navigator.pushNamed(
      context,
      AppRoutes.examPrepSummary,
      arguments: {
        'mode': _mode,
        'answers': _answers,
        'subject': subject,
        'sessionId': _sessionId,
        'score': correctCount,
        'total': questions.length,
      },
    );
  }

  String _formatTimer(int totalSeconds) {
    final mins = totalSeconds ~/ 60;
    final secs = totalSeconds % 60;
    return '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  Future<bool?> _showExitConfirmationDialog() async {
    return showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        icon: Icon(Icons.pause_circle_outline, color: Colors.orange.shade700, size: 48),
        title: const Text('Pause Exam?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Are you sure you want to exit?'),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.blue.withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.timer, size: 18, color: Colors.blue),
                      const SizedBox(width: 8),
                      Text(
                        'Time remaining: ${_formatTimer(_remainingSeconds)}',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      const Icon(Icons.check_circle_outline, size: 18, color: Colors.green),
                      const SizedBox(width: 8),
                      Text(
                        'Answered: ${_answeredIndices.length}/${questions.length} questions',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'Your progress and timer will be saved.',
              style: TextStyle(fontSize: 13, color: Colors.grey[600]),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Continue Exam'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.orange.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Pause & Exit'),
          ),
        ],
      ),
    );
  }

  Future<void> _saveProgressWithTimer() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _sessionId == null) return;

    try {
      await _service.saveSessionData(
        sessionId: _sessionId!,
        uid: uid,
        answers: _answers,
        extra: {
          'current_index': index,
          'remaining_seconds': _remainingSeconds,
          'answered_indices': _answeredIndices.toList(),
          'correct_count': correctCount,
          'paused_at': DateTime.now().toIso8601String(),
          'status': 'paused',
        },
      );
      debugPrint('[NoteQuestion] Saved progress with timer: $_remainingSeconds seconds remaining');
    } catch (e) {
      debugPrint('[NoteQuestion] Failed to save progress with timer: $e');
    }
  }

  void _showQuestionGrid(BuildContext context) {
    final totalCount = questions.length;
    final colorScheme = Theme.of(context).colorScheme;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Container(
        padding: const EdgeInsets.all(20),
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40, height: 4,
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(2)),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('Question Navigator', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
                Text('${_answeredIndices.length}/$totalCount answered', style: TextStyle(color: Colors.grey[600], fontSize: 14)),
              ],
            ),
            const SizedBox(height: 16),
            Expanded(
              child: GridView.builder(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 5, crossAxisSpacing: 10, mainAxisSpacing: 10, childAspectRatio: 1,
                ),
                itemCount: totalCount,
                itemBuilder: (_, i) {
                  final isCurrent = i == index;
                  final isAnswered = _answeredIndices.contains(i);
                  
                  Color bgColor, borderColor, textColor;
                  if (isCurrent) {
                    bgColor = colorScheme.primary.withOpacity(0.15);
                    borderColor = colorScheme.primary;
                    textColor = colorScheme.primary;
                  } else if (isAnswered) {
                    bgColor = Colors.green.withOpacity(0.15);
                    borderColor = Colors.green;
                    textColor = Colors.green.shade700;
                  } else {
                    bgColor = Colors.grey[100]!;
                    borderColor = Colors.grey[300]!;
                    textColor = Colors.grey[600]!;
                  }
                  
                  return GestureDetector(
                    onTap: () {
                      Navigator.pop(ctx);
                      setState(() { index = i; selectedOption = null; });
                      _theoryController.clear();
                    },
                    child: Container(
                      decoration: BoxDecoration(
                        color: bgColor,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: borderColor, width: isCurrent ? 2.5 : 1.5),
                      ),
                      child: Center(
                        child: Text('${i + 1}', style: TextStyle(
                          fontWeight: isCurrent ? FontWeight.bold : FontWeight.w600,
                          fontSize: 16, color: textColor,
                        )),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }


  /// Renders text with optional LaTeX support and Markdown bolding
  Widget _buildRichContent(String content, {TextStyle? style}) {
    // FIXED: Proper regex for LaTeX delimiters
    // $$...$$ for block math
    // $...$ for inline math
    // \[...\] for block math
    // \(...\) for inline math
    final regex = RegExp(r'(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$|(?:\\\\)?\\\[[\s\S]*?(?:\\\\)?\\\]|(?:\\\\)?\\\([\s\S]*?(?:\\\\)?\\\))');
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
