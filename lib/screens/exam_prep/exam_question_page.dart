import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_math_fork/flutter_math.dart';
import 'package:image_picker/image_picker.dart';
import '../../services/exam_prep_service.dart';
import '../../services/exam_ai_service.dart';
import '../../routes/app_routes.dart';
import '../../utils/network_utils.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../widgets/common/ai_loading_widget.dart';
import '../../widgets/zoomable_image_widget.dart';
import '../../widgets/math_markdown_body.dart';
import '../../widgets/exam/exam_exhibit_banner.dart';
import '../../widgets/exam/exam_grid_navigator.dart';
import '../../widgets/exam/exam_scratchpad_sheet.dart';
import '../../widgets/exam/report_question_error_sheet.dart';
import '../../widgets/exam/scientific_calculator_sheet.dart';

class ExamPrepQuestionPage extends StatefulWidget {
  final String exam;
  final String subject;
  final int questionCount;
  final String mode;
  final String? questionType;
  final String? sessionId;
  final String? year;
  final int? durationMinutes;
  final List<Map<String, dynamic>>? questions;

  // Resume parameters
  final int? startIndex;
  final int? remainingSeconds;
  final List<int>? answeredIndices;
  final int? correctCount;
  final List<Map<String, dynamic>>? savedAnswers;

  // Syllabus mock exam parameters
  final String? syllabusId;
  final String? topicId;
  final String? topic;
  final List<String>? topicObjectives;
  final int? passMarkPercentage;

  // Assigned exam / Peer challenge tracking
  final String? challengeCode;
  final String? scheduledExamId;

  const ExamPrepQuestionPage({
    super.key,
    required this.exam,
    required this.subject,
    required this.questionCount,
    required this.mode,
    this.questionType,
    this.sessionId,
    this.year,
    this.durationMinutes,
    this.questions,
    // Resume parameters
    this.startIndex,
    this.remainingSeconds,
    this.answeredIndices,
    this.correctCount,
    this.savedAnswers,
    // Syllabus parameters
    this.syllabusId,
    this.topicId,
    this.topic,
    this.topicObjectives,
    this.passMarkPercentage,
    // Challenge / scheduled exam parameters
    this.challengeCode,
    this.scheduledExamId,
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
  String? _busyMessage; // Track what operation is busy
  bool _isLoading = false;
  bool _savedQuestionsOnce = false;
  final TextEditingController _theoryController = TextEditingController();
  final TextEditingController _partController =
      TextEditingController(); // New: for specifying 1a, 1b etc

  // Timer state for Exam Simulation mode
  Timer? _examTimer;
  int _remainingSeconds = 0;
  bool _timerWarningShown = false;
  bool _focusMode = false;
  String _scratchpadNotes = '';
  final Map<int, String> _confidenceTags = {}; // index -> 'sure' | 'guessing'

  static const List<String> _theorySymbols = [
    '±', '×', '÷', '√', 'π', '²', '³', '°', '→', '⇌', 'Δ', '≤', '≥',
  ];

  // Temporary storage for sub-question inputs & handwritten OCR scans
  final Map<String, String> _subQuestionTextInputs = {};
  final Map<int, String> _handwritingDataUrls = {};
  final ImagePicker _imagePicker = ImagePicker();

  Future<void> _pickHandwritingPhoto(ImageSource source) async {
    try {
      final XFile? picked = await _imagePicker.pickImage(
        source: source,
        maxWidth: 1600,
        imageQuality: 80,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      if (bytes.length > 4 * 1024 * 1024) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Photo must be under 4 MB.')),
          );
        }
        return;
      }
      final b64 = base64Encode(bytes);
      if (mounted) {
        setState(() {
          _handwritingDataUrls[index] = 'data:image/jpeg;base64,$b64';
        });
      }
    } catch (e) {
      debugPrint('[ExamQuestion] Handwriting image pick failed: $e');
    }
  }

  Widget _buildHandwritingUploadBar() {
    final currentDataUrl = _handwritingDataUrls[index];
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: 0.4),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: currentDataUrl != null
              ? Theme.of(context).colorScheme.primary
              : Colors.grey.withValues(alpha: 0.3),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.camera_alt_outlined,
                size: 18,
                color: Theme.of(context).colorScheme.primary,
              ),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'Attach Handwritten Working (Optional OCR)',
                  style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                ),
              ),
              if (currentDataUrl != null)
                IconButton(
                  tooltip: 'Remove photo',
                  icon: const Icon(Icons.close, size: 18),
                  onPressed: () => setState(() => _handwritingDataUrls.remove(index)),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: () => _pickHandwritingPhoto(ImageSource.camera),
                icon: const Icon(Icons.photo_camera, size: 16),
                label: const Text('Camera', style: TextStyle(fontSize: 12)),
              ),
              OutlinedButton.icon(
                onPressed: () => _pickHandwritingPhoto(ImageSource.gallery),
                icon: const Icon(Icons.photo_library_outlined, size: 16),
                label: const Text('Gallery', style: TextStyle(fontSize: 12)),
              ),
            ],
          ),
          if (currentDataUrl != null) ...[
            const SizedBox(height: 8),
            const Text(
              'Handwritten sheet attached — AI will read labelled parts (a), (b), (i) and award partial marks.',
              style: TextStyle(fontSize: 11.5, color: Colors.green),
            ),
          ],
        ],
      ),
    );
  }

  // Question grid, flagging, distractor strikethrough, and per-question timing tracking
  final Set<int> _answeredIndices = {};
  final Set<int> _flaggedIndices = {};
  final Map<int, Set<String>> _eliminatedOptions = {};
  final Map<int, int> _questionSeconds = {};

  /// Commits whatever the student currently selected, typed, or attached on screen
  /// into `_answers[index]` so auto-submit, Back, or Question Grid navigation NEVER loses work.
  void _commitCurrentAnswer() {
    if (index < 0 || index >= _questions.length) return;
    final current = _questions[index];
    final opts = (current['options'] as List?)?.cast<String>() ?? const <String>[];
    final isTheory =
        opts.isEmpty ||
        (current['type'] ?? widget.questionType ?? 'MCQ') == 'Theory';

    final hasMcq = !isTheory && selectedOption != null && selectedOption!.isNotEmpty;
    final hasTheoryText = isTheory && _theoryController.text.trim().isNotEmpty;
    final hasSubAnswers =
        isTheory && _subQuestionTextInputs.values.any((v) => v.trim().isNotEmpty);
    final hasHandwriting = isTheory && _handwritingDataUrls[index] != null;

    if (!hasMcq && !hasTheoryText && !hasSubAnswers && !hasHandwriting) return;

    String studentAnswerText = '';
    if (!isTheory) {
      studentAnswerText = selectedOption ?? '';
    } else if (_partController.text.trim().isNotEmpty && _theoryController.text.trim().isNotEmpty) {
      studentAnswerText = 'Part ${_partController.text.trim()}: ${_theoryController.text.trim()}';
    } else {
      studentAnswerText = _theoryController.text.trim();
    }

    final mediaUrl =
        (current['media_url'] as String?) ??
        (current['image_url'] as String?) ??
        (current['imageUrl'] as String?) ??
        (current['image'] as String?);

    final entry = <String, dynamic>{
      'id': current['id'],
      'question': current['question'] ?? current['question_text'] ?? '',
      if (current['instruction'] != null) 'instruction': current['instruction'],
      if (current['stimulus_id'] != null) 'stimulus_id': current['stimulus_id'],
      if (current['stimulus_type'] != null) 'stimulus_type': current['stimulus_type'],
      if (current['stimulus_title'] != null) 'stimulus_title': current['stimulus_title'],
      if (current['preceding_chain'] != null) 'preceding_chain': current['preceding_chain'],
      'options': opts,
      'correct_option': current['correct_answer'] ?? current['answer'] ?? current['correct_option'],
      'student_answer': studentAnswerText,
      if (isTheory && _partController.text.isNotEmpty)
        'question_part': _partController.text.trim(),
      if (isTheory && _subQuestionTextInputs.isNotEmpty)
        'sub_answers': Map<String, dynamic>.from(_subQuestionTextInputs),
      if (isTheory && _handwritingDataUrls[index] != null)
        'handwriting_image_data_url': _handwritingDataUrls[index],
      'isCorrect': null,
      'passage': current['passage'],
      'image_url': mediaUrl,
      if (isTheory) 'sub_questions': current['sub_questions'],
      'time_spent_sec': _questionSeconds[index] ?? 0,
    };

    while (_answers.length <= index) {
      _answers.add(<String, dynamic>{});
    }
    _answers[index] = entry;
    _answeredIndices.add(index);
  }

  void _showQuickCalculatorSheet(BuildContext context) {
    String expr = '';
    String result = '0';

    double? evalSimple(String raw) {
      final cleaned = raw.replaceAll('×', '*').replaceAll('÷', '/').replaceAll(' ', '');
      if (cleaned.isEmpty) return 0;
      try {
        final tokens = RegExp(r'(\d+\.?\d*|[+\-*/])')
            .allMatches(cleaned)
            .map((m) => m.group(0)!)
            .toList();
        if (tokens.isEmpty) return null;
        // Handle * and / first
        final vals = <double>[];
        final ops = <String>[];
        double? parseVal(String s) => double.tryParse(s);
        var i = 0;
        if (tokens[0] == '-' && tokens.length > 1) {
          final v = parseVal(tokens[1]);
          if (v == null) return null;
          vals.add(-v);
          i = 2;
        } else {
          final v = parseVal(tokens[0]);
          if (v == null) return null;
          vals.add(v);
          i = 1;
        }
        while (i + 1 < tokens.length) {
          final op = tokens[i];
          final v = parseVal(tokens[i + 1]);
          if (v == null) return null;
          if (op == '*') {
            vals[vals.length - 1] *= v;
          } else if (op == '/') {
            if (v == 0) return null;
            vals[vals.length - 1] /= v;
          } else {
            ops.add(op);
            vals.add(v);
          }
          i += 2;
        }
        var acc = vals[0];
        for (var k = 0; k < ops.length; k++) {
          if (ops[k] == '+') acc += vals[k + 1];
          if (ops[k] == '-') acc -= vals[k + 1];
        }
        return acc;
      } catch (_) {
        return null;
      }
    }

    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          void tapKey(String k) {
            setModalState(() {
              if (k == 'C') {
                expr = '';
                result = '0';
              } else if (k == '⌫') {
                if (expr.isNotEmpty) expr = expr.substring(0, expr.length - 1);
              } else if (k == '=') {
                final v = evalSimple(expr);
                if (v != null) {
                  result = v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(4);
                  expr = result;
                } else {
                  result = 'Error';
                }
              } else {
                expr += k;
                final v = evalSimple(expr);
                if (v != null) {
                  result = v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(4);
                }
              }
            });
          }

          const keys = [
            '7', '8', '9', '÷',
            '4', '5', '6', '×',
            '1', '2', '3', '-',
            'C', '0', '.', '+',
          ];

          return Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('CBT Calculator', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                    IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)),
                  ],
                ),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: 0.4),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(expr.isEmpty ? '0' : expr, style: const TextStyle(fontSize: 14, color: Colors.grey)),
                      Text(result, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                GridView.count(
                  shrinkWrap: true,
                  crossAxisCount: 4,
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  childAspectRatio: 1.9,
                  children: keys.map((k) {
                    return ElevatedButton(
                      onPressed: () => tapKey(k),
                      child: Text(k, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(onPressed: () => tapKey('⌫'), child: const Text('Backspace')),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(onPressed: () => tapKey('='), child: const Text('=')),
                    ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    _questions = (widget.questions == null || widget.questions!.isEmpty)
        ? []
        : widget.questions!;

    // Apply resume parameters if provided (from navigation)
    if (widget.startIndex != null && widget.startIndex! > 0) {
      index = widget.startIndex!.clamp(0, widget.questionCount - 1);
    }
    if (widget.savedAnswers != null && widget.savedAnswers!.isNotEmpty) {
      _answers.addAll(widget.savedAnswers!);
    }
    if (widget.answeredIndices != null) {
      _answeredIndices.addAll(widget.answeredIndices!);
    }
    if (widget.correctCount != null) {
      correctCount = widget.correctCount!;
    }

    // Initialize timer value for Exam Simulation mode
    if (widget.mode.toLowerCase() == 'exam' && widget.durationMinutes != null) {
      // Use remaining seconds from resume if available, otherwise full duration
      if (widget.remainingSeconds != null && widget.remainingSeconds! > 0) {
        _remainingSeconds = widget.remainingSeconds!;
        debugPrint(
          '[ExamQuestion] Resumed with $_remainingSeconds seconds remaining',
        );
      } else {
        _remainingSeconds = widget.durationMinutes! * 60;
      }
    }

    if (_questions.isEmpty) {
      _fetchQuestions();
    } else if (widget.startIndex == null) {
      // Only call resume from Firestore if we didn't get resume data from navigation
      _resumeIfNeeded();
    }

    // Start timer after a brief delay
    if (widget.mode.toLowerCase() == 'exam' && widget.durationMinutes != null) {
      Future.delayed(const Duration(milliseconds: 500), () {
        if (mounted && _examTimer == null && _remainingSeconds > 0) {
          _startExamTimer();
        }
      });
    }
  }

  void _startExamTimer() {
    _examTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      setState(() {
        _remainingSeconds--;
        _questionSeconds[index] = (_questionSeconds[index] ?? 0) + 1;
      });

      // Warning at 5 minutes remaining
      if (_remainingSeconds == 300 && !_timerWarningShown) {
        _timerWarningShown = true;
        _showTimeWarningDialog();
      }

      // Auto-submit when time runs out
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
        icon: const Icon(
          Icons.warning_amber_rounded,
          color: Color(0xFF005A9C),
          size: 48,
        ),
        title: const Text('5 Minutes Remaining!'),
        content: const Text(
          'You have 5 minutes left to complete your exam. Please review your answers.',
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

  Future<void> _autoSubmitExam() async {
    // Commit any unsaved active answer on screen before submitting!
    _commitCurrentAnswer();

    // Auto-submit all current answers
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final sessionId = widget.sessionId;
    final totalCount = _questions.length;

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

    // Show time's up dialog then navigate to summary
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

    // Determine if this is Standard Theory (WAEC/NECO/JAMB with questionType 'Theory')
    final isStandardTheory =
        ['waec', 'neco', 'jamb'].contains(widget.exam?.toLowerCase()) &&
        widget.questionType?.toLowerCase() == 'theory';

    Navigator.pushNamed(
      context,
      isStandardTheory ? AppRoutes.theoryAssessment : AppRoutes.examPrepSummary,
      arguments: {
        'mode': widget.mode,
        'answers': _answers,
        'subject': widget.subject,
        'sessionId': sessionId,
        'score': correctCount,
        'total': totalCount,
        'examType': widget.exam,
        'year': widget.year,
        'questionType': widget.questionType,
        'questionCount': widget.questionCount,
        'syllabusId': widget.syllabusId,
        'topicId': widget.topicId,
        'topic': widget.topic,
        'topicObjectives': widget.topicObjectives,
        'passMarkPercentage': widget.passMarkPercentage,
      },
    );
  }

  String _formatTimer(int totalSeconds) {
    final mins = totalSeconds ~/ 60;
    final secs = totalSeconds % 60;
    return '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  Future<void> _fetchQuestions() async {
    setState(() => _isLoading = true);
    debugPrint('[ExamQuestion] Fetching questions...');
    debugPrint(
      '[ExamQuestion] exam: ${widget.exam}, subject: ${widget.subject}, year: ${widget.year}, questionType: ${widget.questionType}, limit: ${widget.questionCount}',
    );

    try {
      final result = await _service.fetchExamQuestions(
        examType: widget.exam,
        subject: widget.subject,
        year: widget.year,
        questionType: widget.questionType,
        limit: widget.questionCount,
      );
      debugPrint('[ExamQuestion] Result: $result');
      debugPrint(
        '[ExamQuestion] Questions count: ${(result['questions'] as List?)?.length ?? 0}',
      );

      final list = result['questions'] as List;
      if (mounted) {
        if (list.isEmpty) {
          // Show feedback and navigate back
          setState(() => _isLoading = false);
          _showNoQuestionsDialog();
          return;
        }
        setState(() {
          _questions = list.map((e) => Map<String, dynamic>.from(e)).toList();
          _isLoading = false;
        });
        
        // DEBUG: Log all questions with their question_number (development mode only)
        if (kDebugMode) {
          debugPrint('[ExamQuestion] ===== FETCHED QUESTIONS DEBUG =====');
          debugPrint('[ExamQuestion] Total questions fetched: ${_questions.length}');
          for (int i = 0; i < _questions.length; i++) {
            final q = _questions[i];
            final qNum = q['question_number'];
            final qTextFull = (q['question'] ?? q['question_text'] ?? 'N/A').toString();
            final qText = qTextFull.length > 60 ? qTextFull.substring(0, 60) + '...' : qTextFull;
            debugPrint('[ExamQuestion] [$i] question_number: $qNum | type: ${qNum.runtimeType} | text: $qText');
          }
          debugPrint('[ExamQuestion] ===== END QUESTIONS DEBUG =====');
        }
        
        _resumeIfNeeded();
      }
    } catch (e, stack) {
      debugPrint('[ExamQuestion] ERROR: $e');
      debugPrint('[ExamQuestion] Stack: $stack');
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to load questions: $e')));
      }
    }
  }

  Future<void> _resumeIfNeeded() async {
    final sessionId = widget.sessionId;
    if (sessionId == null) return;

    // Get full session data to restore timer and progress
    final sessionData = await _service.getSession(sessionId: sessionId);
    final saved = await _service.getSavedIndex(sessionId: sessionId);

    if (!mounted) return;

    setState(() {
      index = saved.clamp(0, widget.questionCount - 1);

      // Restore timer from saved state if paused
      if (sessionData != null) {
        final savedRemainingSeconds = sessionData['remaining_seconds'] as int?;
        final savedStatus = sessionData['status'] as String?;

        if (savedRemainingSeconds != null &&
            savedRemainingSeconds > 0 &&
            savedStatus == 'paused') {
          // Use saved remaining time instead of full duration
          _remainingSeconds = savedRemainingSeconds;
          debugPrint(
            '[ExamQuestion] Restored timer: $_remainingSeconds seconds',
          );
        }

        // Restore answered indices
        final savedAnsweredIndices = sessionData['answered_indices'] as List?;
        if (savedAnsweredIndices != null) {
          _answeredIndices.clear();
          _answeredIndices.addAll(savedAnsweredIndices.cast<int>());
          debugPrint(
            '[ExamQuestion] Restored answered indices: ${_answeredIndices.length}',
          );
        }

        // Restore correct count
        final savedCorrectCount = sessionData['correct_count'] as int?;
        if (savedCorrectCount != null) {
          correctCount = savedCorrectCount;
          debugPrint('[ExamQuestion] Restored correct count: $correctCount');
        }

        // Restore answers list
        final savedAnswers = sessionData['answers'] as List?;
        if (savedAnswers != null && savedAnswers.isNotEmpty) {
          _answers.clear();
          _answers.addAll(
            savedAnswers.map((e) => Map<String, dynamic>.from(e as Map)),
          );
          debugPrint('[ExamQuestion] Restored answers: ${_answers.length}');
        }
      }
    });

    // Start/restart timer if we have remaining time
    if (widget.mode.toLowerCase() == 'exam' &&
        _remainingSeconds > 0 &&
        _examTimer == null) {
      _startExamTimer();
    }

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

  void _showNoQuestionsDialog() {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        icon: const Icon(Icons.info_outline, size: 48, color: Color(0xFF005A9C)),
        title: const Text('No Questions Available'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'There are no questions matching your selected options.',
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.grey[100],
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(
                children: [
                  _buildInfoRow('Exam', widget.exam),
                  _buildInfoRow('Subject', widget.subject),
                  if (widget.year != null) _buildInfoRow('Year', widget.year!),
                  _buildInfoRow('Type', widget.questionType ?? 'All'),
                ],
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Please try different options or check back later.',
              style: TextStyle(fontSize: 12, color: Colors.grey),
              textAlign: TextAlign.center,
            ),
          ],
        ),
        actions: [
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              Navigator.pop(context); // Go back to setup
            },
            child: const Text('Go Back'),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(color: Colors.grey[600], fontSize: 12)),
          Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12),
          ),
        ],
      ),
    );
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

  /// Renders text with full LaTeX + Markdown + GFM table support via MathMarkdownBody.
  Widget _buildRichContent(String content, {TextStyle? style}) {
    return MathMarkdownBody(data: content);
  }

  @override
  Widget build(BuildContext context) {
    if (_questions.isEmpty) {
      return GradientScaffold(
        appBar: AppBar(
          automaticallyImplyLeading: true,
          title: Text('${widget.subject}'),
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
        providedOptions == null ||
        (current['type'] ?? widget.questionType ?? 'MCQ') == 'Theory';
    final opts = providedOptions == null
        ? <String>[]
        : List<String>.from((providedOptions as List).map((e) => e.toString()));
    // Helper to strip letter prefixes like "A.", "A. ", "B)", "C:", "D - " from option text
    String stripOptionPrefix(String text) {
      return text
          .trim()
          .replaceFirst(RegExp(r'^[A-Ea-e]\s*[.):]\s*'), '')
          .replaceFirst(RegExp(r'^[A-Ea-e]\s+-\s+'), '')
          .trim();
    }

    final isExamMode = widget.mode.toLowerCase() == 'exam';
    // Support multiple possible field names for question images
    final mediaUrl =
        (current['media_url'] as String?) ??
        (current['image_url'] as String?) ??
        (current['imageUrl'] as String?) ??
        (current['image'] as String?);

    return WillPopScope(
      onWillPop: () async {
        // In exam mode, show confirmation dialog
        if (isExamMode && widget.durationMinutes != null) {
          final shouldExit = await _showExitConfirmationDialog();
          if (shouldExit == true) {
            // Pause timer and save progress with remaining time
            _examTimer?.cancel();
            await _saveProgressWithTimer();
            // Navigate to exam intro page instead of just popping
            if (mounted) {
              Navigator.pushNamedAndRemoveUntil(
                context,
                AppRoutes.examPrepIntro,
                (route) => false,
              );
            }
            return false; // We handle navigation ourselves
          }
          return false;
        }
        // Practice mode - just save progress
        await _saveProgress(index);
        return true;
      },
      child: GradientScaffold(
        appBar: AppBar(
          automaticallyImplyLeading: index == 0,
          toolbarHeight: 56,
          titleSpacing: 4,
          title: Row(
            children: [
              // Question number badge
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primaryContainer,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  'Q${index + 1}/${_questions.length}',
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                    color: Theme.of(context).colorScheme.onPrimaryContainer,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              // Subject name (flexible, will truncate if needed)
              Flexible(
                child: Text(
                  widget.subject,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(
                    context,
                  ).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w500),
                ),
              ),
            ],
          ),
          actions: [
            // Timer display for Exam Simulation mode
            if (isExamMode && widget.durationMinutes != null)
              Container(
                margin: const EdgeInsets.only(right: 4),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: _remainingSeconds <= 300
                      ? Colors.red.withOpacity(0.15)
                      : Theme.of(context).colorScheme.secondaryContainer,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: _remainingSeconds <= 300
                        ? Colors.red
                        : Theme.of(context).colorScheme.secondary,
                    width: 1,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.timer_outlined,
                      size: 14,
                      color: _remainingSeconds <= 300
                          ? Colors.red
                          : Theme.of(context).colorScheme.secondary,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      _formatTimer(_remainingSeconds),
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                        color: _remainingSeconds <= 300
                            ? Colors.red
                            : Theme.of(context).colorScheme.secondary,
                      ),
                    ),
                  ],
                ),
              ),
            // Flag for review toggle
            IconButton(
              icon: Icon(
                _flaggedIndices.contains(index) ? Icons.flag : Icons.outlined_flag,
                size: 21,
                color: _flaggedIndices.contains(index) ? Colors.amber[700] : null,
              ),
              tooltip: _flaggedIndices.contains(index) ? 'Unflag Question' : 'Flag for Review',
              padding: const EdgeInsets.all(6),
              constraints: const BoxConstraints(),
              onPressed: () {
                setState(() {
                  if (_flaggedIndices.contains(index)) {
                    _flaggedIndices.remove(index);
                  } else {
                    _flaggedIndices.add(index);
                  }
                });
              },
            ),
            // Built-in Scientific CBT Calculator
            IconButton(
              icon: const Icon(Icons.calculate_outlined, size: 21),
              tooltip: 'Scientific Calculator',
              padding: const EdgeInsets.all(6),
              constraints: const BoxConstraints(),
              onPressed: () => ScientificCalculatorSheet.show(context),
            ),
            // Question grid button (available in BOTH Exam & Practice modes)
            IconButton(
              icon: const Icon(Icons.grid_view_rounded, size: 21),
              tooltip: 'Question Navigator',
              padding: const EdgeInsets.all(6),
              constraints: const BoxConstraints(),
              onPressed: () {
                final answerMap = <int, dynamic>{};
                for (var i = 0; i < _answers.length; i++) {
                  final ans = _answers[i]['student_answer'];
                  if (ans != null && ans.toString().trim().isNotEmpty) {
                    answerMap[i] = ans;
                  }
                }
                showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  backgroundColor: Colors.transparent,
                  builder: (_) => ExamGridNavigator(
                    totalQuestions: _questions.length,
                    currentIndex: index,
                    answers: answerMap,
                    flaggedQuestions: _flaggedIndices,
                    onSelectQuestion: (target) {
                      setState(() {
                        index = target;
                        _restoreAnswerForIndex(target);
                      });
                    },
                  ),
                );
              },
            ),
            // CBT Tools Overflow: Scratchpad, Focus Mode, Report Issue
            PopupMenuButton<String>(
              tooltip: 'Exam tools',
              onSelected: (val) {
                if (val == 'scratchpad') {
                  ExamScratchpadSheet.show(
                    context,
                    initialNotes: _scratchpadNotes,
                    onChanged: (v) => _scratchpadNotes = v,
                  );
                } else if (val == 'focus') {
                  setState(() => _focusMode = !_focusMode);
                  if (_focusMode) {
                    SystemChrome.setEnabledSystemUIMode(
                      SystemUiMode.immersiveSticky,
                    );
                  } else {
                    SystemChrome.setEnabledSystemUIMode(
                      SystemUiMode.edgeToEdge,
                    );
                  }
                } else if (val == 'report') {
                  if (index >= _questions.length) return;
                  final qMap = _questions[index];
                  final rawOpts = qMap['options'];
                  final opts = rawOpts is List
                      ? rawOpts.map((e) => e.toString()).toList()
                      : <String>[];
                  showReportQuestionErrorSheet(
                    context,
                    question: (qMap['question'] ?? qMap['text'] ?? '').toString(),
                    options: opts,
                    subject: widget.subject,
                    examType: widget.exam,
                    questionId: qMap['id']?.toString(),
                    claimedCorrectAnswer:
                        (qMap['correctAnswer'] ?? qMap['answer'] ?? '').toString(),
                    studentSelectedAnswer: selectedOption,
                    explanation: qMap['explanation']?.toString(),
                  );
                }
              },
              itemBuilder: (_) => [
                const PopupMenuItem(
                  value: 'scratchpad',
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(Icons.edit_note_rounded, size: 19),
                    title: Text('Rough-Work Scratchpad'),
                  ),
                ),
                PopupMenuItem(
                  value: 'focus',
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      _focusMode
                          ? Icons.fullscreen_exit_rounded
                          : Icons.fullscreen_rounded,
                      size: 19,
                    ),
                    title: Text(_focusMode ? 'Exit Focus Mode' : 'Focus Mode'),
                  ),
                ),
                const PopupMenuItem(
                  value: 'report',
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(Icons.report_problem_outlined, size: 19),
                    title: Text('Report Question Error'),
                  ),
                ),
              ],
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
                MediaQuery.of(context).viewInsets.bottom + 16,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Shared Chained Exhibit / Passage Reference Banner
                  ExamExhibitBanner(
                    stimulusTitle: (current['stimulus_title'] ??
                            current['stimulusTitle'])
                        ?.toString(),
                    stimulusType: (current['stimulus_type'] ??
                            current['stimulusType'])
                        ?.toString(),
                    passage: (current['passage'] ?? current['passage_text'])
                        ?.toString(),
                    groupIndex:
                        ((current['group_index'] ?? current['groupIndex'])
                                as num?)
                            ?.toInt(),
                    groupSize:
                        ((current['group_size'] ?? current['groupSize'])
                                as num?)
                            ?.toInt(),
                  ),

                  // Question card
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
                          if (mediaUrl != null && mediaUrl.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 12),
                              child: Center(
                                child: ZoomableImageWidget(
                                  imageUrl: mediaUrl,
                                  maxHeight: 250,
                                ),
                              ),
                            ),
                          // Optional instruction/context text (displays between image and question)
                          if (current['instruction'] != null || current['context'] != null || current['instruction_text'] != null)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 12),
                              child: Container(
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: Theme.of(context).colorScheme.surfaceVariant.withOpacity(0.5),
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: Theme.of(context).colorScheme.outline.withOpacity(0.3),
                                  ),
                                ),
                                child: _buildRichContent(
                                  (current['instruction'] ?? current['context'] ?? current['instruction_text'] ?? '').toString(),
                                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                                    fontStyle: FontStyle.italic,
                                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                                  ),
                                ),
                              ),
                            ),
                          _buildRichContent(
                            (current['question'] ??
                                    current['question_text'] ??
                                    current['q'] ??
                                    '')
                                .toString(),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ],
                      ),
                    ),
                  ),

                  // Hints and Teach Me This buttons (before options, visible only in non-exam mode)
                  // HIDE for structured questions (sub_questions exist) - they have their own buttons
                  if (!isExamMode &&
                      (current['sub_questions'] == null ||
                          (current['sub_questions'] as List).isEmpty))
                    Padding(
                      padding: const EdgeInsets.only(top: 12, bottom: 8),
                      child: Row(
                        children: [
                          FilledButton.tonalIcon(
                            onPressed: () async {
                              setState(() {
                                _busy = true;
                                _busyMessage = 'Generating Hints...';
                              });
                              final questionText =
                                  (current['question'] ??
                                          current['question_text'] ??
                                          current['q'] ??
                                          '')
                                      .toString();
                              // Include instruction/context if available
                              final instructionText = (current['instruction'] ?? current['context'] ?? current['instruction_text'] ?? '').toString();
                              final fullQuestion = instructionText.isNotEmpty 
                                  ? '$instructionText\n\n$questionText'
                                  : questionText;
                              
                              final text = await _ai.explainQuestion(
                                question: questionText,
                                subject: widget.subject,
                                options: opts,
                                passage: current['passage'] as String?,
                                instruction: instructionText.isNotEmpty ? instructionText : null,
                                imageUrl: mediaUrl,
                                precedingChain: current['preceding_chain'] as List<dynamic>?,
                                questionNumber: (current['question_number'] as num?)?.toInt(),
                                stimulusType: current['stimulus_type']?.toString(),
                                stimulusTitle: current['stimulus_title']?.toString(),
                              );
                              if (mounted) setState(() {
                                _busy = false;
                                _busyMessage = null;
                              });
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
                          const Spacer(),
                          FilledButton.tonalIcon(
                            onPressed: _busy
                                ? null
                                : () => _showTeachMeDialog(current, opts),
                            icon: const Icon(Icons.school),
                            label: const Text('Teach Me This'),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 16),

                  // Options
                  if (current['sub_questions'] != null &&
                      (current['sub_questions'] as List).isNotEmpty)
                    _buildTheorySubQuestions(current, isExamMode)
                  else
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
                              ...opts.map((o) {
                                final isStruck =
                                    _eliminatedOptions[index]?.contains(o) ?? false;
                                return GestureDetector(
                                  onLongPress: () {
                                    setState(() {
                                      final set = _eliminatedOptions.putIfAbsent(
                                        index,
                                        () => <String>{},
                                      );
                                      if (set.contains(o)) {
                                        set.remove(o);
                                      } else {
                                        set.add(o);
                                      }
                                    });
                                  },
                                  child: Opacity(
                                    opacity: isStruck ? 0.45 : 1.0,
                                    child: RadioListTile<String>(
                                      title: DefaultTextStyle.merge(
                                        style: TextStyle(
                                          decoration: isStruck
                                              ? TextDecoration.lineThrough
                                              : TextDecoration.none,
                                        ),
                                        child: _buildRichContent(
                                          stripOptionPrefix(o),
                                        ),
                                      ),
                                      value: o,
                                      groupValue: selectedOption,
                                      onChanged: (v) =>
                                          setState(() => selectedOption = v),
                                    ),
                                  ),
                                );
                              }),
                            if (!isTheory && selectedOption != null) ...[
                              const SizedBox(height: 8),
                              Row(
                                children: [
                                  Text(
                                    'Confidence:',
                                    style: Theme.of(context).textTheme.bodySmall,
                                  ),
                                  const SizedBox(width: 8),
                                  ChoiceChip(
                                    visualDensity: VisualDensity.compact,
                                    label: const Text('Sure'),
                                    selected: _confidenceTags[index] == 'sure',
                                    onSelected: (v) => setState(() {
                                      if (v) {
                                        _confidenceTags[index] = 'sure';
                                      } else {
                                        _confidenceTags.remove(index);
                                      }
                                    }),
                                  ),
                                  const SizedBox(width: 6),
                                  ChoiceChip(
                                    visualDensity: VisualDensity.compact,
                                    label: const Text('Guessing'),
                                    selected:
                                        _confidenceTags[index] == 'guessing',
                                    onSelected: (v) => setState(() {
                                      if (v) {
                                        _confidenceTags[index] = 'guessing';
                                      } else {
                                        _confidenceTags.remove(index);
                                      }
                                    }),
                                  ),
                                ],
                              ),
                            ] else if (isTheory) ...[
                              SingleChildScrollView(
                                scrollDirection: Axis.horizontal,
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Row(
                                  children: _theorySymbols.map((sym) {
                                    return Padding(
                                      padding: const EdgeInsets.only(right: 6),
                                      child: ActionChip(
                                        visualDensity: VisualDensity.compact,
                                        label: Text(
                                          sym,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        onPressed: () {
                                          final text = _theoryController.text;
                                          final sel = _theoryController.selection;
                                          final insertAt = sel.isValid && sel.start >= 0
                                              ? sel.start
                                              : text.length;
                                          final updated = text.substring(0, insertAt) +
                                              sym +
                                              text.substring(insertAt);
                                          _theoryController.value = TextEditingValue(
                                            text: updated,
                                            selection: TextSelection.collapsed(
                                              offset: insertAt + sym.length,
                                            ),
                                          );
                                        },
                                      ),
                                    );
                                  }).toList(),
                                ),
                              ),
                              TextField(
                                controller: _partController,
                                decoration: const InputDecoration(
                                  labelText: 'Question Part (optional)',
                                  hintText: 'e.g., 1a, 1b',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                              const SizedBox(height: 12),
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
                          ],
                        ),
                      ),
                    ),

                  if (isTheory) _buildHandwritingUploadBar(),

                  const SizedBox(height: 24),
                  Row(
                    children: [
                      if (index > 0)
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () async {
                              _commitCurrentAnswer();
                              await _saveProgress(index);
                              final target = (index - 1).clamp(0, totalCount - 1);
                              setState(() {
                                index = target;
                                _restoreAnswerForIndex(target);
                              });
                            },
                            child: const Text('Back'),
                          ),
                        ),
                      if (index > 0) const SizedBox(width: 12),
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () async {
                            // MCQ: Require option selection before proceeding
                            if (!isTheory && selectedOption == null) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text(
                                    'Please select an option before proceeding.',
                                  ),
                                  backgroundColor: Color(0xFF005A9C),
                                  duration: Duration(seconds: 2),
                                ),
                              );
                              return;
                            }

                            // Determine correct answer once - check all possible field names
                            final currentAns =
                                (current['correct_answer'] ??
                                        current['correct_option'] ??
                                        current['answer'])
                                    as String?;

                            // Practice mode: show instant feedback via AI BEFORE recording answer
                            Map<String, dynamic>? feedback;
                            if (!isExamMode && selectedOption != null) {
                              final uid =
                                  FirebaseAuth.instance.currentUser?.uid ?? '';
                              final sessionId = widget.sessionId ?? '';
                              setState(() {
                                _busy = true;
                                _busyMessage = 'Evaluating Your Answer...';
                              });
                              // Include instruction/context if available
                              final questionText = (current['question'] ??
                                            current['question_text'] ??
                                            current['q'] ??
                                            '')
                                        .toString();
                              final instructionText = (current['instruction'] ?? current['context'] ?? current['instruction_text'] ?? '').toString();
                              final fullQuestion = instructionText.isNotEmpty 
                                  ? '$instructionText\n\n$questionText'
                                  : questionText;
                              
                              feedback = await _ai.evaluateAnswer(
                                uid: uid,
                                sessionId: sessionId,
                                question: questionText,
                                options: opts,
                                correctOption: currentAns,
                                studentAnswer: selectedOption!,
                                subject: widget.subject,
                                examType: widget.exam,
                                passage: current['passage'] as String?,
                                instruction: instructionText.isNotEmpty ? instructionText : null,
                                explanation: current['explanation'] as String?,
                                imageUrl: mediaUrl,
                                precedingChain: current['preceding_chain'] as List<dynamic>?,
                                questionNumber: (current['question_number'] as num?)?.toInt(),
                                stimulusType: current['stimulus_type']?.toString(),
                                stimulusTitle: current['stimulus_title']?.toString(),
                              );
                              if (mounted) setState(() {
                                _busy = false;
                                _busyMessage = null;
                              });
                              final isCorrect =
                                  (feedback?['is_correct'] == true);
                              final alreadyRetried = _retried[index] == true;

                              if (!mounted) return;
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrect ? 'Correct' : 'Incorrect',
                                    style: TextStyle(
                                      color: isCorrect
                                          ? Colors.green
                                          : Colors.red,
                                    ),
                                  ),
                                  content: SingleChildScrollView(
                                    child: _buildRichContent(
                                      [
                                        if ((feedback ??
                                                const <
                                                  String,
                                                  dynamic
                                                >{})['explanation'] !=
                                            null)
                                          (feedback ??
                                                  const <
                                                    String,
                                                    dynamic
                                                  >{})['explanation']
                                              .toString(),
                                        if (!isCorrect &&
                                            (feedback ??
                                                    const <
                                                      String,
                                                      dynamic
                                                    >{})['improvement'] !=
                                                null)
                                          '\n\nHint: ${(feedback ?? const <String, dynamic>{})['improvement']}',
                                      ].join('\n'),
                                    ),
                                  ),
                                  actions: [
                                    if (!isCorrect && !alreadyRetried)
                                      TextButton(
                                        onPressed: () {
                                          _retried[index] = true;
                                          selectedOption =
                                              null; // Reset selection to allow retry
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
                            // SKIP for Standard Exams (deferred to summary)
                            final isStandard =
                                widget.exam != null &&
                                ['WAEC', 'JAMB', 'NECO', 'GCE', 'NABTEB'].any(
                                  (e) => widget.exam!.toUpperCase().contains(e),
                                );

                            if (!isExamMode &&
                                isTheory &&
                                _theoryController.text.trim().isNotEmpty &&
                                !isStandard) {
                              final uid =
                                  FirebaseAuth.instance.currentUser?.uid ?? '';
                              final sessionId = widget.sessionId ?? '';
                              setState(() {
                                _busy = true;
                                _busyMessage = 'Evaluating Your Answer...';
                              });
                              // Include instruction/context if available
                              final questionText = (current['question'] ?? current['q'] ?? '')
                                        .toString();
                              final instructionText = (current['instruction'] ?? current['context'] ?? current['instruction_text'] ?? '').toString();
                              final fullQuestion = instructionText.isNotEmpty 
                                  ? '$instructionText\n\n$questionText'
                                  : questionText;
                              
                              feedback = await _ai.evaluateAnswer(
                                uid: uid,
                                sessionId: sessionId,
                                question: fullQuestion,
                                options: const [],
                                correctOption: null,
                                studentAnswer:
                                    _partController.text.trim().isNotEmpty
                                    ? 'Part ${_partController.text.trim()}: ${_theoryController.text.trim()}'
                                    : _theoryController.text.trim(),
                                subject: widget.subject,
                                examType: widget.exam,
                                passage: current['passage'] as String?,
                                explanation: current['explanation'] as String?,
                                imageUrl: mediaUrl,
                              );
                              if (mounted) setState(() {
                                _busy = false;
                                _busyMessage = null;
                              });
                              final isCorrect =
                                  (feedback?['is_correct'] == true);
                              // ... dialog logic ...
                              final result = await showDialog<String>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: Text(
                                    isCorrect ? 'Correct' : 'Incorrect',
                                    style: TextStyle(
                                      color: isCorrect
                                          ? Colors.green
                                          : Colors.red,
                                    ),
                                  ),
                                  content: SingleChildScrollView(
                                    child: Text(
                                      [
                                        if ((feedback ??
                                                const <
                                                  String,
                                                  dynamic
                                                >{})['explanation'] !=
                                            null)
                                          (feedback ??
                                                  const <
                                                    String,
                                                    dynamic
                                                  >{})['explanation']
                                              .toString(),
                                        if (!isCorrect &&
                                            (feedback ??
                                                    const <
                                                      String,
                                                      dynamic
                                                    >{})['improvement'] !=
                                                null)
                                          '\n\nHint: ${(feedback ?? const <String, dynamic>{})['improvement']}',
                                      ].join('\n'),
                                    ),
                                  ),
                                  actions: [
                                    if (!isCorrect &&
                                        !(_retried[index] == true))
                                      TextButton(
                                        onPressed: () {
                                          _retried[index] = true;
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
                                return;
                              }
                              // NOTE: Do NOT increment correctCount here.
                              // The single authoritative tally happens below at isAnswerCorrect.
                            }

                            // Calculate if answer is correct:
                            // - Practice mode: Use AI feedback (always available via evaluateAnswer call above)
                            // - Exam mode: Defer to null (pending) — resolved by batch AI at summary page
                            final bool? isAnswerCorrect = isExamMode
                                ? null // pending AI batch evaluation
                                : (feedback?['is_correct'] == true) ? true
                                  : (feedback?['is_correct'] == false) ? false
                                  : null;

                            // Record FINAL answer only once
                            final studentAnswerText = isTheory
                                ? (_partController.text.trim().isNotEmpty
                                      ? 'Part ${_partController.text.trim()}: ${_theoryController.text.trim()}'
                                      : _theoryController.text.trim())
                                : selectedOption;

                            final entry = {
                              // Core question data — saved for both Practice and Exam mode
                              if (current['id'] != null) 'id': current['id'].toString(),
                              if (current['question_number'] != null)
                                'question_number': current['question_number'],
                              'question':
                                  (current['question'] ??
                                          current['question_text'] ??
                                          current['q'] ??
                                          '')
                                      .toString(),
                              // Save instruction/context & chain metadata for batch AI evaluation
                              if ((current['instruction'] ?? current['context'] ?? current['instruction_text']) != null)
                                'instruction': (current['instruction'] ?? current['context'] ?? current['instruction_text']).toString(),
                              if (current['stimulus_id'] != null)
                                'stimulus_id': current['stimulus_id'],
                              if (current['stimulus_type'] != null)
                                'stimulus_type': current['stimulus_type'],
                              if (current['stimulus_title'] != null)
                                'stimulus_title': current['stimulus_title'],
                              if (current['preceding_chain'] != null)
                                'preceding_chain': current['preceding_chain'],
                              'options': opts,
                              'correct_option': currentAns,
                              'student_answer': studentAnswerText,
                              if (isTheory && _partController.text.isNotEmpty)
                                'question_part': _partController.text.trim(),
                              if (isTheory && _subQuestionTextInputs.isNotEmpty)
                                'sub_answers': Map<String, dynamic>.from(
                                  _subQuestionTextInputs,
                                ),
                              if (isTheory && _handwritingDataUrls[index] != null)
                                'handwriting_image_data_url': _handwritingDataUrls[index],
                              // null in exam mode = pending batch evaluation
                              'isCorrect': isAnswerCorrect,
                              if (feedback != null) 'ai_feedback': feedback,
                              // Save full question context for batch evaluation (MCQ + Theory)
                              'passage': current['passage'],
                              'image_url': mediaUrl,
                              if (isTheory) 'sub_questions': current['sub_questions'],
                            };
                            if (_answers.length > index) {
                              _answers[index] = entry;
                            } else {
                              _answers.add(entry);
                            }
                            // Mark this question as answered for the grid
                            _answeredIndices.add(index);
                            // Tally correctness — only count in practice mode (exam mode defers to summary)
                            if (!isExamMode && isAnswerCorrect == true) {
                              correctCount += 1;
                            }
                            if (index + 1 >= totalCount) {
                              // Finish Exam - cancel timer first to prevent auto-submit
                              _examTimer?.cancel();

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

                              // Determine if Standard Theory
                              final isStandardTheory =
                                  [
                                    'waec',
                                    'neco',
                                    'jamb',
                                  ].contains(widget.exam?.toLowerCase()) &&
                                  widget.questionType?.toLowerCase() ==
                                      'theory';

                              Navigator.pushNamed(
                                context,
                                isStandardTheory
                                    ? AppRoutes.theoryAssessment
                                    : AppRoutes.examPrepSummary,
                                arguments: {
                                  'mode': widget.mode,
                                  'answers': _answers,
                                  'subject': widget.subject,
                                  'sessionId': sessionId,
                                  'score': correctCount,
                                  'total': totalCount,
                                  'examType': widget.exam,
                                  'year': widget.year,
                                  'questionType': widget.questionType,
                                  'questionCount': widget.questionCount,
                                  'syllabusId': widget.syllabusId,
                                  'topicId': widget.topicId,
                                  'topic': widget.topic,
                                  'topicObjectives': widget.topicObjectives,
                                  'passMarkPercentage': widget.passMarkPercentage,
                                },
                              );
                            } else {
                              // Next Question
                              final target = (index + 1).clamp(0, totalCount);
                              setState(() {
                                index = target;
                                _restoreAnswerForIndex(target);
                              });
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
              Positioned.fill(
                child: AILoadingWidget(message: _busyMessage ?? 'Processing...'),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildTheorySubQuestions(
    Map<String, dynamic> current,
    bool isExamMode,
  ) {
    // Safely cast the list
    final List<dynamic> rawList = current['sub_questions'] is List
        ? current['sub_questions']
        : [];
    // Ensure we handle mixed types by explicitly casting to Map if possible
    final subQuestions = rawList.map((e) {
      if (e is Map) {
        return Map<String, dynamic>.from(e);
      }
      return <String, dynamic>{};
    }).toList();

    return Column(
      children: subQuestions.map((sub) {
        final label = sub['label'] ?? '';
        final text = sub['text'] ?? '';
        final imageUrl = sub['image_url'];
        final answer = sub['answer']; // Model answer
        final id = sub['id'] ?? label; // Use label as fallback ID if needed

        return Card(
          margin: const EdgeInsets.only(bottom: 16),
          elevation: 2,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (label.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(right: 8, top: 2),
                        child: Text(
                          '$label.',
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 16,
                          ),
                        ),
                      ),
                    Expanded(
                      child: _buildRichContent(
                        text,
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    ),
                  ],
                ),
                if (imageUrl != null && imageUrl.toString().isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Center(
                    child: ZoomableImageWidget(
                      imageUrl: imageUrl,
                      maxHeight: 200,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                // Input Field
                TextFormField(
                  key: ValueKey(id),
                  initialValue: _subQuestionTextInputs[id.toString()],
                  decoration: InputDecoration(
                    hintText: 'Type your answer here...',
                    filled: true,
                    fillColor:
                        Colors.grey[50], // Use a Safe color or Theme specific
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                    isDense: true,
                  ),
                  maxLines: 3,
                  onChanged: (val) {
                    _subQuestionTextInputs[id.toString()] = val;
                  },
                ),

                // AI Buttons for each sub-question
                if (!isExamMode) ...[
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      FilledButton.tonalIcon(
                        style: FilledButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                        ),
                        onPressed: () async {
                          setState(() {
                            _busy = true;
                            _busyMessage = 'Generating Hints...';
                          });
                          final mainQ =
                              (current['question'] ??
                                      current['question_text'] ??
                                      current['q'] ??
                                      '')
                                  .toString();

                          // Build context including ALL sub-questions to handle references like "See 1a"
                          final allSubContext = subQuestions
                              .map(
                                (s) =>
                                    "${s['label'] ?? ''}: ${s['text'] ?? ''}",
                              )
                              .join('\n');

                          final fullContext =
                              "Focus on Sub-Question: $label\n$text\n\nMain Question Context:\n$mainQ\n\nAll Sub-Questions:\n$allSubContext";

                          final res = await _ai.explainQuestion(
                            question: fullContext,
                            subject: widget.subject,
                            options: const [],
                            passage: current['passage'] as String?,
                            imageUrl:
                                imageUrl != null &&
                                    imageUrl.toString().isNotEmpty
                                ? imageUrl.toString()
                                : (current['media_url'] as String?),
                          );
                          if (mounted) setState(() {
                            _busy = false;
                            _busyMessage = null;
                          });
                          if (!mounted) return;
                          _showMarkdownDialog(
                            context: context,
                            title: ' Hints ($label)',
                            text: res,
                          );
                        },
                        icon: const Icon(Icons.tips_and_updates, size: 16),
                        label: const Text(
                          'Hints',
                          style: TextStyle(fontSize: 12),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton.tonalIcon(
                        style: FilledButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                        ),
                        onPressed: _busy
                            ? null
                            : () {
                                final mainQ =
                                    (current['question'] ??
                                            current['question_text'] ??
                                            current['q'] ??
                                            '')
                                        .toString();
                                final fullContext =
                                    "Sub-Question ID: $label\nSub-Question Text: $text\n\nContext from Main Question:\n$mainQ\n\nAll Sub-Questions:\n${subQuestions.map((s) => "${s['label'] ?? ''}: ${s['text'] ?? ''}").join('\n')}";

                                // Merge data to ensure we pass the correct specific image if available
                                final combinedData = Map<String, dynamic>.from(
                                  current,
                                );
                                if (imageUrl != null &&
                                    imageUrl.toString().isNotEmpty) {
                                  combinedData['image_url'] = imageUrl
                                      .toString();
                                  combinedData['media_url'] = imageUrl
                                      .toString(); // Ensure fallback checks find it
                                }

                                _showTeachMeDialog(
                                  combinedData,
                                  const [],
                                  overrideQuestionText: fullContext,
                                );
                              },
                        icon: const Icon(Icons.school, size: 16),
                        label: const Text(
                          'Teach Me',
                          style: TextStyle(fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ],

                // Practice Mode: Show Answer Button
                if (!isExamMode &&
                    answer != null &&
                    answer.toString().isNotEmpty) ...[
                  const SizedBox(height: 8),
                  ExpansionTile(
                    title: const Text(
                      'Show Answer',
                      style: TextStyle(fontSize: 14, color: Colors.blue),
                    ),
                    childrenPadding: const EdgeInsets.all(12),
                    children: [
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.green.withOpacity(0.1),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: Colors.green.withOpacity(0.3),
                          ),
                        ),
                        child: _buildRichContent(answer),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  /// Shows the passage in a modal bottom sheet
  void _showPassageBottomSheet(String passage) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) {
        final isDark = Theme.of(context).brightness == Brightness.dark;
        return DraggableScrollableSheet(
          initialChildSize: 0.7,
          minChildSize: 0.5,
          maxChildSize: 0.9,
          builder: (_, controller) {
            return Container(
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(20),
                ),
              ),
              child: Column(
                children: [
                  // Drag Handle & Header
                  Container(
                    padding: const EdgeInsets.fromLTRB(20, 12, 12, 12),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surface,
                      borderRadius: const BorderRadius.vertical(
                        top: Radius.circular(20),
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(isDark ? 0.3 : 0.05),
                          blurRadius: 4,
                          offset: const Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Column(
                      children: [
                        Container(
                          width: 40,
                          height: 4,
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: isDark ? Colors.grey[600] : Colors.grey[300],
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: Theme.of(
                                  context,
                                ).colorScheme.primaryContainer,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Icon(
                                Icons.menu_book,
                                color: Theme.of(context).colorScheme.primary,
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                'Comprehension Passage',
                                style: TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                  color: Theme.of(
                                    context,
                                  ).colorScheme.onSurface,
                                ),
                              ),
                            ),
                            IconButton(
                              onPressed: () => Navigator.pop(context),
                              icon: const Icon(Icons.close),
                              style: IconButton.styleFrom(
                                backgroundColor: isDark
                                    ? Colors.grey[800]
                                    : Colors.grey.shade100,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  // Scrollable Content
                  Expanded(
                    child: ListView(
                      controller: controller,
                      padding: const EdgeInsets.all(20),
                      children: [
                        SelectableText(
                          passage,
                          style: Theme.of(context).textTheme.bodyLarge
                              ?.copyWith(
                                height: 1.8,
                                fontSize: 16,
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                        ),
                        const SizedBox(height: 40), // Bottom padding
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  @override
  void dispose() {
    // Auto-save progress with timer if exam mode and still has time
    if (widget.mode.toLowerCase() == 'exam' && _remainingSeconds > 0) {
      _saveProgressWithTimer();
    }
    _examTimer?.cancel();
    _theoryController.dispose();
    _partController.dispose();
    super.dispose();
  }

  /// Show exit confirmation dialog for exam mode
  Future<bool?> _showExitConfirmationDialog() async {
    return showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        icon: Icon(
          Icons.pause_circle_outline,
          color: Color(0xFF005A9C),
          size: 48,
        ),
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
                      const Icon(
                        Icons.check_circle_outline,
                        size: 18,
                        color: Colors.green,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Answered: ${_answeredIndices.length}/${_questions.length} questions',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'Your progress and timer will be saved. You can resume later.',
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
            style: ElevatedButton.styleFrom(
              backgroundColor: Color(0xFF005A9C),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Pause & Exit'),
          ),
        ],
      ),
    );
  }

  /// Save progress including remaining timer for resume
  Future<void> _saveProgressWithTimer() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final sessionId = widget.sessionId;
    if (uid == null || sessionId == null) return;

    try {
      await _service.saveSessionData(
        sessionId: sessionId,
        uid: uid,
        answers: _answers,
        extra: {
          'current_index': index,
          'remaining_seconds': _remainingSeconds,
          'answered_indices': _answeredIndices.toList(),
          'correct_count': correctCount,
          'paused_at': DateTime.now().toIso8601String(),
          'status': 'paused',
          'session_type': 'exam_prep', // For routing on resume
          'mode': widget.mode,
        },
      );
      debugPrint(
        '[ExamQuestion] Saved progress with timer: $_remainingSeconds seconds remaining',
      );
    } catch (e) {
      debugPrint('[ExamQuestion] Failed to save progress with timer: $e');
    }
  }

  /// Restores student answer if previously answered when navigating between questions
  void _restoreAnswerForIndex(int targetIndex) {
    Map<String, dynamic>? prevAnswer;
    if (targetIndex < _answers.length) {
      prevAnswer = _answers[targetIndex];
    }
    if (prevAnswer != null) {
      final sAns = prevAnswer['student_answer']?.toString();
      final targetQuestion =
          targetIndex >= 0 && targetIndex < _questions.length
              ? _questions[targetIndex]
              : const <String, dynamic>{};
      final isTheory =
          targetQuestion['options'] == null ||
          (targetQuestion['type'] ?? widget.questionType ?? 'MCQ') == 'Theory';
      if (isTheory) {
        if (sAns != null && sAns.startsWith('Part ')) {
          final colonIdx = sAns.indexOf(':');
          if (colonIdx > 5) {
            _partController.text = sAns.substring(5, colonIdx).trim();
            _theoryController.text = sAns.substring(colonIdx + 1).trim();
          } else {
            _theoryController.text = sAns;
          }
        } else {
          _theoryController.text = sAns ?? '';
        }
        if (prevAnswer['question_part'] != null) {
          _partController.text = prevAnswer['question_part'].toString();
        }
        final hw = prevAnswer['handwriting_image_data_url']?.toString();
        if (hw != null && hw.isNotEmpty) {
          _handwritingDataUrls[targetIndex] = hw;
        }
      } else {
        selectedOption = sAns;
        _theoryController.clear();
        _partController.clear();
      }
    } else {
      selectedOption = null;
      _theoryController.clear();
      _partController.clear();
    }
  }

  /// Show question navigation grid as a bottom sheet
  void _showQuestionGrid(BuildContext context) {
    final totalCount = _questions.length;
    final colorScheme = Theme.of(context).colorScheme;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Container(
        padding: const EdgeInsets.all(20),
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.6,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Handle bar
            Container(
              width: 40,
              height: 4,
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: Colors.grey[300],
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            // Header
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Question Navigator',
                  style: Theme.of(
                    context,
                  ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
                ),
                Text(
                  '${_answeredIndices.length}/$totalCount answered',
                  style: TextStyle(color: Colors.grey[600], fontSize: 14),
                ),
              ],
            ),
            const SizedBox(height: 8),
            // Legend
            Wrap(
              alignment: WrapAlignment.center,
              spacing: 14,
              runSpacing: 6,
              children: [
                _legendItem(Colors.green, 'Answered'),
                _legendItem(Colors.amber[700]!, 'Flagged (${_flaggedIndices.length})'),
                _legendItem(Colors.grey[300]!, 'Unanswered'),
                _legendItem(colorScheme.primary, 'Current'),
              ],
            ),
            const SizedBox(height: 16),
            // Grid
            Expanded(
              child: GridView.builder(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 5,
                  crossAxisSpacing: 10,
                  mainAxisSpacing: 10,
                  childAspectRatio: 1,
                ),
                itemCount: totalCount,
                itemBuilder: (_, i) {
                  final isCurrentQuestion = i == index;
                  final isAnswered = _answeredIndices.contains(i);
                  final isFlagged = _flaggedIndices.contains(i);

                  Color bgColor;
                  Color borderColor;
                  Color textColor;

                  if (isCurrentQuestion) {
                    bgColor = colorScheme.primary.withValues(alpha: 0.15);
                    borderColor = colorScheme.primary;
                    textColor = colorScheme.primary;
                  } else if (isFlagged) {
                    bgColor = Colors.amber.withValues(alpha: 0.18);
                    borderColor = Colors.amber.shade700;
                    textColor = Colors.amber.shade900;
                  } else if (isAnswered) {
                    bgColor = Colors.green.withValues(alpha: 0.15);
                    borderColor = Colors.green;
                    textColor = Colors.green.shade700;
                  } else {
                    bgColor = Colors.grey[100]!;
                    borderColor = Colors.grey[300]!;
                    textColor = Colors.grey[600]!;
                  }

                  return GestureDetector(
                    onTap: () {
                      _commitCurrentAnswer();
                      Navigator.pop(ctx);
                      setState(() {
                        index = i;
                        _restoreAnswerForIndex(i);
                      });
                    },
                    child: Container(
                      decoration: BoxDecoration(
                        color: bgColor,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: borderColor,
                          width: isCurrentQuestion ? 2.5 : 1.5,
                        ),
                      ),
                      child: Center(
                        child: Text(
                          '${i + 1}',
                          style: TextStyle(
                            fontWeight: isCurrentQuestion
                                ? FontWeight.bold
                                : FontWeight.w600,
                            fontSize: 16,
                            color: textColor,
                          ),
                        ),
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

  Widget _legendItem(Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            color: color.withOpacity(0.3),
            borderRadius: BorderRadius.circular(4),
            border: Border.all(color: color, width: 1.5),
          ),
        ),
        const SizedBox(width: 4),
        Text(label, style: TextStyle(fontSize: 12, color: Colors.grey[600])),
      ],
    );
  }

  /// Show "Teach Me This Concept" dialog with topic detection
  Future<void> _showTeachMeDialog(
    Map<String, dynamic> current,
    List<String> opts, {
    String? overrideQuestionText,
  }) async {
    if (!await NetworkUtils.ensureOnline(context)) return;

    final questionText =
        overrideQuestionText ??
        (current['question'] ?? current['question_text'] ?? current['q'] ?? '')
            .toString();
    // Include instruction/context if available
    final instructionText = (current['instruction'] ?? current['context'] ?? current['instruction_text'] ?? '').toString();
    final fullQuestion = instructionText.isNotEmpty 
        ? '$instructionText\n\n$questionText'
        : questionText;
    
    final totalCount = _questions.length;

    // Show dialog immediately with loading state
    String? detectedTopic;
    bool isLoading = true;
    bool showMiniExplanation = false;
    String? miniExplanation;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          // Trigger topic detection on first build
          if (isLoading && detectedTopic == null) {
            _ai
                .detectTopic(
                  question: fullQuestion,
                  subject: widget.subject,
                  options: opts,
                  imageUrl:
                      (current['imageUrl'] as String?) ??
                      (current['image_url'] as String?) ??
                      (current['mediaUrl'] as String?),
                )
                .then((topic) {
                  if (ctx.mounted) {
                    setDialogState(() {
                      detectedTopic = topic;
                      isLoading = false;
                    });
                  }
                });
          }

          return AlertDialog(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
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
                          SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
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
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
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
                  // Progress info
                  Row(
                    children: [
                      Icon(
                        Icons.bar_chart,
                        size: 18,
                        color: Theme.of(ctx).colorScheme.secondary,
                      ),
                      const SizedBox(width: 8),
                      Text('Progress: ${index + 1}/$totalCount questions'),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(
                        Icons.save,
                        size: 18,
                        color: Theme.of(ctx).colorScheme.secondary,
                      ),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text('Your session will be saved.'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(
                        Icons.history,
                        size: 18,
                        color: Theme.of(ctx).colorScheme.secondary,
                      ),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text('Resume anytime from Recent Sessions.'),
                      ),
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
                onPressed: isLoading
                    ? null
                    : () async {
                        Navigator.pop(ctx);
                        await _navigateToTutor(
                          questionText,
                          detectedTopic ?? widget.subject,
                          opts,
                          imageUrl: (current['imageUrl'] as String?) ??
                              (current['image_url'] as String?) ??
                              (current['mediaUrl'] as String?) ??
                              (current['media_url'] as String?),
                        );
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

  /// Navigate to AI Tutor with context
  Future<void> _navigateToTutor(
    String questionText,
    String topic,
    List<String> opts, {
    String? imageUrl,
  }) async {
    // Save progress before leaving
    await _saveProgress(index);

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    // Track help request for analytics
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .collection('help_requests')
          .add({
            'topic': topic,
            'subject': widget.subject,
            'question': questionText,
            'source': 'exam_practice',
            'source_session_id': widget.sessionId,
            'source_question_index': index,
            'timestamp': FieldValue.serverTimestamp(),
          });
    } catch (_) {}

    // Create tutor session with context
    final sessionDoc = FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .collection('tutor_sessions')
        .doc();

    try {
      await sessionDoc.set({
        'subject': widget.subject,
        'topic': topic,
        'level': 'Exam Prep',
        'mode': 'area_selection',
        'source': 'exam_practice',
        'source_question': questionText,
        'source_options': opts,
        if (imageUrl != null && imageUrl.isNotEmpty) 'source_image_url': imageUrl,
        'source_session_id': widget.sessionId,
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
          'subject': widget.subject,
          'level': 'Exam Prep',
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
    // Reuse _buildRichContent for Markdown logic?
    // The existing implementation of _markdownStyled handles headers and basics.
    // I could enhance it to use _buildRichContent for line content to support math there too!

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
      // Use _buildRichContent to render the line content (supports math & bold)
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
