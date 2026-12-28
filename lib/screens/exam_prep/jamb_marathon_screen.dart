import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';
import '../../services/syllabus_service.dart';
import '../../widgets/math_markdown_body.dart';
import '../tutoring/guided_tutor_session_screen.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../widgets/exam/report_question_error_sheet.dart';

class _ExamQ {
  final String id;
  final String firestoreDocId;
  final int questionNumber;
  final String subject;
  final String question;
  final List<String> options;
  String correctAnswer;
  String explanation;
  String topic;
  final String instruction;
  final String passage;
  final String imageUrl;
  final String stimulusId;
  final String stimulusType;
  final String stimulusTitle;
  final List<dynamic> precedingChain;
  final int groupIndex;
  final int groupSize;

  _ExamQ({
    required this.id,
    this.firestoreDocId = '',
    this.questionNumber = 1,
    required this.subject,
    required this.question,
    required this.options,
    required this.correctAnswer,
    required this.explanation,
    required this.topic,
    this.instruction = '',
    this.passage = '',
    this.imageUrl = '',
    this.stimulusId = '',
    this.stimulusType = '',
    this.stimulusTitle = '',
    this.precedingChain = const [],
    this.groupIndex = 0,
    this.groupSize = 0,
  });
}

String _stripOptPrefix(String raw) {
  return raw
      .trim()
      .replaceFirst(RegExp(r'^[A-Ea-e]\s*[.):]\s*'), '')
      .replaceFirst(RegExp(r'^[A-Ea-e]\s+-\s+'), '')
      .trim();
}

String _resolveOptionalMcqLetter(dynamic rawAns, List<String> cleanOpts) {
  if (rawAns == null) return '';
  final s = rawAns.toString().trim();
  if (s.isEmpty) return '';
  final upper = s.toUpperCase();
  if (_optKeys.contains(upper)) return upper;

  final prefixMatch = RegExp(r'^([A-Ea-e])\s*[.):]\s*').firstMatch(s);
  if (prefixMatch != null) {
    return prefixMatch.group(1)!.toUpperCase();
  }

  final strippedTarget = _stripOptPrefix(s).toLowerCase();
  final idx = cleanOpts.indexWhere((o) => _stripOptPrefix(o).toLowerCase() == strippedTarget);
  if (idx >= 0 && idx < _optKeys.length) return _optKeys[idx];
  return '';
}

const List<String> _optKeys = ['A', 'B', 'C', 'D', 'E'];

/// Unified Mobile Screen for:
/// 1) 4-Subject JAMB /400 UTME Marathon (`isWeaknessDrill: false`)
/// 2) AI Weakness & Gap Drill (`isWeaknessDrill: true`)
class JambMarathonScreen extends StatefulWidget {
  final bool isWeaknessDrill;

  const JambMarathonScreen({
    super.key,
    this.isWeaknessDrill = false,
  });

  @override
  State<JambMarathonScreen> createState() => _JambMarathonScreenState();
}

class _JambMarathonScreenState extends State<JambMarathonScreen> {
  final ExamPrepService _examService = ExamPrepService();
  final ExamAIService _aiService = ExamAIService();

  // Setup state
  bool _loadingConfig = true;
  bool _starting = false;
  bool _gradingPaper = false;
  String? _error;

  // JAMB Marathon setup
  List<String> _jambSubjects = [];
  final List<String> _selectedSubjects = [];
  bool _isFullUtme = false; // false = Sprint 45Q/35m, true = Full 180Q/120m

  // Weakness Drill setup
  List<Map<String, dynamic>> _weaknesses = [];
  String _drillSubject = 'Biology';
  String _drillTopic = '';
  int _drillCount = 10;
  final TextEditingController _topicCtrl = TextEditingController();

  // Active exam state
  bool _running = false;
  bool _submitted = false;
  List<_ExamQ> _questions = [];
  int _currentIndex = 0;
  final Map<String, String> _answers = {};
  final Map<String, int> _attempts = {};
  final Map<String, Set<String>> _eliminatedOptions = {};
  bool _checking = false;
  int _secondsLeft = 35 * 60;
  Timer? _timer;

  // AI Support in Practice / Review
  bool _loadingAi = false;
  bool _savingCards = false;
  bool _savedCards = false;

  @override
  void initState() {
    super.initState();
    _loadInitialSetup();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _topicCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadInitialSetup() async {
    setState(() {
      _loadingConfig = true;
      _error = null;
    });
    try {
      if (widget.isWeaknessDrill) {
        await _loadWeaknesses();
      } else {
        final subjects = await _examService.getSubjectsForExam(
          'JAMB',
          hideEmptyForStudents: true,
        );
        final list = subjects.isNotEmpty
            ? subjects
            : ['English', 'Mathematics', 'Physics', 'Chemistry', 'Biology'];
        final defaults = <String>[];
        final eng = list.firstWhere(
          (s) => s.toLowerCase().contains('english'),
          orElse: () => list.first,
        );
        defaults.add(eng);
        for (final s in list) {
          if (defaults.length >= 4) break;
          if (!defaults.contains(s)) defaults.add(s);
        }
        if (mounted) {
          setState(() {
            _jambSubjects = list;
            _selectedSubjects
              ..clear()
              ..addAll(defaults);
          });
        }
      }
    } catch (e) {
      if (mounted) setState(() => _error = 'Failed to load setup: $e');
    } finally {
      if (mounted) setState(() => _loadingConfig = false);
    }
  }

  Future<void> _loadWeaknesses() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final db = FirebaseFirestore.instance;
    final found = <Map<String, dynamic>>[];

    try {
      final snap = await db
          .collection('users')
          .doc(uid)
          .collection('weakness_progress')
          .limit(15)
          .get();
      for (final d in snap.docs) {
        final data = d.data();
        final topic = (data['topic'] ?? '').toString().trim();
        if (topic.isEmpty) continue;
        if (data['status']?.toString().toLowerCase() == 'mastered') continue;
        found.add({
          'topic': topic,
          'subject': (data['subject'] ?? 'General').toString(),
          'severity': (data['severity'] ?? 'medium').toString(),
        });
      }
    } catch (_) {}

    if (mounted) {
      setState(() {
        _weaknesses = found;
        if (found.isNotEmpty) {
          _drillSubject = found.first['subject'].toString();
          _drillTopic = found.first['topic'].toString();
          _topicCtrl.text = _drillTopic;
        }
      });
    }
  }

  void _startCountdown() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted || !_running || _submitted) {
        t.cancel();
        return;
      }
      if (_secondsLeft <= 1) {
        t.cancel();
        setState(() => _secondsLeft = 0);
        _submitExam();
      } else {
        setState(() => _secondsLeft--);
      }
    });
  }

  Future<void> _startMarathon() async {
    if (_selectedSubjects.length != 4) {
      setState(() => _error = 'Please select exactly 4 JAMB subjects.');
      return;
    }
    setState(() {
      _starting = true;
      _error = null;
    });

    try {
      final loaded = <_ExamQ>[];
      for (int i = 0; i < _selectedSubjects.length; i++) {
        final sub = _selectedSubjects[i];
        final isEng = sub.toLowerCase().contains('english');
        final count = _isFullUtme ? (isEng ? 60 : 40) : (isEng ? 15 : 10);
        final res = await _examService.fetchExamQuestions(
          examType: 'JAMB',
          subject: sub,
          questionType: 'MCQ',
          limit: count,
        );
        final rawList = (res['questions'] as List?) ?? [];
        for (int j = 0; j < rawList.length; j++) {
          final m = Map<String, dynamic>.from(rawList[j] as Map);
          final opts = ((m['options'] as List?) ?? [])
              .map((o) => _stripOptPrefix(o.toString()))
              .toList();
          if (opts.length < 2) continue;
          final resolvedLetter = _resolveOptionalMcqLetter(
            m['correct_answer'] ??
                m['correctAnswer'] ??
                m['answer'] ??
                m['ai_resolved_answer'],
            opts,
          );
          final docIdStr = (m['id'] ?? '').toString();
          loaded.add(
            _ExamQ(
              id: '${sub}__${docIdStr.isNotEmpty ? docIdStr : j}',
              firestoreDocId: docIdStr,
              questionNumber: (m['question_number'] as num?)?.toInt() ?? (j + 1),
              subject: sub,
              question: (m['question'] ?? m['question_text'] ?? '').toString(),
              options: opts,
              correctAnswer: resolvedLetter,
              explanation: (m['explanation'] ?? m['ai_explanation'] ?? '').toString(),
              topic: (m['topic'] ?? m['ai_topic'] ?? sub).toString(),
              instruction: (m['instruction'] ?? m['context'] ?? '').toString(),
              passage: (m['passage'] ?? m['passage_text'] ?? '').toString(),
              imageUrl: (m['media_url'] ?? m['image_url'] ?? m['imageUrl'] ?? '').toString(),
              stimulusId: (m['stimulus_id'] ?? m['passage_id'] ?? '').toString(),
              stimulusType: (m['stimulus_type'] ?? '').toString(),
              stimulusTitle: (m['stimulus_title'] ?? m['stimulusTitle'] ?? '').toString(),
              precedingChain: (m['preceding_chain'] as List?) ?? const [],
              groupIndex: (m['group_index'] as num?)?.toInt() ?? 0,
              groupSize: (m['group_size'] as num?)?.toInt() ?? 0,
            ),
          );
        }
      }

      if (loaded.isEmpty) {
        setState(
          () => _error = 'No JAMB past questions found for these subjects.',
        );
        return;
      }

      setState(() {
        _questions = loaded;
        _answers.clear();
        _currentIndex = 0;
        _secondsLeft = _isFullUtme ? 120 * 60 : 35 * 60;
        _submitted = false;
        _running = true;
        _savedCards = false;
      });
      _startCountdown();
    } catch (e) {
      setState(() => _error = 'Could not load JAMB Marathon: $e');
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }

  Future<void> _startWeaknessDrill() async {
    final topic = _topicCtrl.text.trim();
    if (topic.isEmpty) {
      setState(() => _error = 'Select or enter a weak topic to drill.');
      return;
    }
    setState(() {
      _starting = true;
      _error = null;
    });

    try {
      final res = await _aiService.callExamPrepAssistant(
        action: 'generate_custom_exam',
        payload: {
          'subject': _drillSubject,
          'focusTopic': topic,
          'questionCount': _drillCount,
          'difficulty': 'medium',
          'isWeaknessDrill': true,
        },
      );
      final rawList = (res['questions'] as List?) ?? [];
      final loaded = <_ExamQ>[];
      for (int i = 0; i < rawList.length; i++) {
        final m = Map<String, dynamic>.from(rawList[i] as Map);
        final opts = ((m['options'] as List?) ?? [])
            .map((o) => _stripOptPrefix(o.toString()))
            .toList();
        if (opts.length < 2) continue;
        final ans = (m['correctAnswer'] ?? 'A').toString().trim().toUpperCase();
        loaded.add(
          _ExamQ(
            id: (m['id'] ?? 'drill_$i').toString(),
            subject: _drillSubject,
            question: (m['question'] ?? '').toString(),
            options: opts,
            correctAnswer: ans.isNotEmpty ? ans[0] : 'A',
            explanation: (m['explanation'] ?? '').toString(),
            topic: (m['topic'] ?? topic).toString(),
          ),
        );
      }

      if (loaded.isEmpty) {
        setState(() => _error = 'AI could not generate drill questions.');
        return;
      }

      setState(() {
        _questions = loaded;
        _answers.clear();
        _currentIndex = 0;
        _submitted = false;
        _running = true;
        _savedCards = false;
      });
    } catch (e) {
      setState(() => _error = 'Failed to generate Weakness Drill: $e');
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }

  Future<void> _submitExam() async {
    if (_submitted || _gradingPaper) return;
    _timer?.cancel();

    final needsAiGrading =
        !widget.isWeaknessDrill && _questions.any((q) => q.correctAnswer.trim().isEmpty);

    if (needsAiGrading && _questions.isNotEmpty) {
      setState(() {
        _running = false;
        _gradingPaper = true;
      });
      try {
        final batchRes = await _aiService.evaluateExamBatch(
          examType: 'JAMB',
          persistCache: true,
          items: _questions
              .map(
                (q) => <String, dynamic>{
                  'id': q.id,
                  if (q.firestoreDocId.isNotEmpty) 'firestoreDocId': q.firestoreDocId,
                  'subject': q.subject,
                  'questionNumber': q.questionNumber,
                  'question': q.question,
                  'options': q.options,
                  'chosenLetter': _answers[q.id] ?? '',
                  if (q.correctAnswer.isNotEmpty) 'correctAnswer': q.correctAnswer,
                  if (q.explanation.isNotEmpty) 'explanation': q.explanation,
                  if (q.topic.isNotEmpty) 'topic': q.topic,
                  if (q.instruction.isNotEmpty) 'instruction': q.instruction,
                  if (q.passage.isNotEmpty) 'passage': q.passage,
                  if (q.imageUrl.isNotEmpty) 'mediaUrl': q.imageUrl,
                  if (q.stimulusId.isNotEmpty) 'stimulusId': q.stimulusId,
                  if (q.stimulusType.isNotEmpty) 'stimulusType': q.stimulusType,
                  if (q.stimulusTitle.isNotEmpty) 'stimulusTitle': q.stimulusTitle,
                  if (q.precedingChain.isNotEmpty) 'precedingChain': q.precedingChain,
                },
              )
              .toList(),
        );
        final results = (batchRes['results'] as List?) ?? [];
        final byId = <String, Map<String, dynamic>>{};
        for (final item in results) {
          if (item is Map && item['id'] != null) {
            byId[item['id'].toString()] = Map<String, dynamic>.from(item);
          }
        }
        for (final q in _questions) {
          final r = byId[q.id];
          if (r != null) {
            final ans = (r['correctAnswer'] ?? '').toString().trim().toUpperCase();
            if (ans.isNotEmpty) q.correctAnswer = ans;
            final expl = (r['explanation'] ?? '').toString().trim();
            if (expl.isNotEmpty) q.explanation = expl;
            final top = (r['topic'] ?? '').toString().trim();
            if ((q.topic.isEmpty || q.topic == q.subject) && top.isNotEmpty) {
              q.topic = top;
            }
          }
        }
      } catch (e) {
        debugPrint('[JambMarathon] Context batch grading warning: $e');
      }
    }

    if (!mounted) return;
    setState(() {
      _gradingPaper = false;
      _submitted = true;
      _running = false;
    });

    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    // Persist session scores to exam_prep/sessions/items
    try {
      if (widget.isWeaknessDrill) {
        final correct = _questions
            .where((q) => q.correctAnswer.isNotEmpty && _answers[q.id] == q.correctAnswer)
            .length;
        final sid = await _examService.startSession(
          uid: uid,
          exam: 'DRILL',
          subject: _drillSubject,
          questionCount: _questions.length,
          mode: 'Practice',
          questionType: 'MCQ',
        );
        await _examService.completeSession(
          sessionId: sid,
          uid: uid,
          correct: correct,
          total: _questions.length,
        );
      } else {
        for (final sub in _selectedSubjects) {
          final subQs = _questions.where((q) => q.subject == sub).toList();
          if (subQs.isEmpty) continue;
          final correct = subQs
              .where((q) => q.correctAnswer.isNotEmpty && _answers[q.id] == q.correctAnswer)
              .length;
          final sid = await _examService.startSession(
            uid: uid,
            exam: 'JAMB',
            subject: sub,
            questionCount: subQs.length,
            mode: 'Exam',
            questionType: 'MCQ',
          );
          await _examService.completeSession(
            sessionId: sid,
            uid: uid,
            correct: correct,
            total: subQs.length,
          );
        }
      }
    } catch (_) {}
  }

  bool _resolved(_ExamQ q) =>
      (_attempts[q.id] ?? 0) >= 2 || _answers[q.id] == q.correctAnswer;

  /// Practice-mode answer check: instant AI comment popup with ONE retry on a wrong first attempt.
  Future<void> _handlePracticePick(_ExamQ q, String letter) async {
    if (_checking || _resolved(q)) return;
    final attempt = ((_attempts[q.id] ?? 0) + 1).clamp(1, 2);
    setState(() {
      _attempts[q.id] = attempt;
      _answers[q.id] = letter;
      _checking = true;
    });

    final isCorrect = letter == q.correctAnswer;
    final canRetry = !isCorrect && attempt == 1;
    Map<String, dynamic> res = {};
    try {
      res = await _aiService.callExamPrepAssistant(
        action: 'check_practice_answer',
        payload: {
          'subject': q.subject,
          'topic': q.topic,
          'question': q.question,
          'options': q.options,
          'chosenLetter': letter,
          'correctLetter': q.correctAnswer,
          'attemptNumber': attempt,
          'explanation': q.explanation,
        },
      );
    } catch (_) {}
    if (!mounted) return;
    setState(() => _checking = false);

    final headline = (res['headline'] ??
            (isCorrect
                ? 'Correct!'
                : canRetry
                ? 'Not quite right \u2014 you have 1 retry!'
                : 'Incorrect \u2014 correct answer is ${q.correctAnswer}'))
        .toString();
    final comment = (res['comment'] ??
            (isCorrect
                ? (q.explanation.isNotEmpty ? q.explanation : 'Well done!')
                : canRetry
                ? 'Re-read the question carefully and try once more.'
                : 'The correct answer is ${q.correctAnswer}. ${q.explanation}'))
        .toString();
    final isLast = _currentIndex == _questions.length - 1;

    final action = await showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            Icon(
              isCorrect ? Icons.check_circle : Icons.cancel,
              color: isCorrect ? Colors.green : Colors.red,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                headline,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: SingleChildScrollView(child: MathMarkdownBody(data: comment)),
        actions: [
          if (canRetry)
            FilledButton.icon(
              onPressed: () => Navigator.of(ctx).pop('retry'),
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Try Again (1 retry)'),
            )
          else
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop('continue'),
              child: Text(isLast ? 'Finish & Review' : 'Continue to Next Question'),
            ),
        ],
      ),
    );
    if (!mounted) return;
    if (action == 'retry') {
      setState(() => _answers.remove(q.id));
    } else if (!isLast) {
      setState(() => _currentIndex++);
    }
  }

  /// Embedded AI Tutor: auto-detect subject/topic (read-only), build outline, open session.
  /// Back button returns to this exam question; session is saved in Tutor past sessions.
  Future<void> _openTutorPopup(_ExamQ q) async {
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const AlertDialog(
        content: Row(
          children: [
            SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
            SizedBox(width: 14),
            Expanded(child: Text('Detecting subject and topic...')),
          ],
        ),
      ),
    );
    Map<String, dynamic> det = {};
    try {
      det = await _aiService.callExamPrepAssistant(
        action: 'detect_topic',
        payload: {
          'subject': q.subject,
          'topic': q.topic,
          'question': q.question,
          'options': q.options,
        },
      );
    } catch (_) {}
    if (!mounted) return;
    Navigator.of(context, rootNavigator: true).pop();

    final subj = (det['subject'] ?? q.subject).toString();
    final topic = (det['topic'] ?? (q.topic.isNotEmpty ? q.topic : '$subj Key Concepts')).toString();
    final note = (det['focusNote'] ??
            'Akeko AI will build a Study Outline around this question topic and teach it step-by-step.')
        .toString();

    final go = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Study This Topic with AI Tutor'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Detected automatically (not editable)', style: TextStyle(fontSize: 12)),
            const SizedBox(height: 10),
            Text('Subject: $subj', style: const TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text('Topic: $topic', style: const TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 10),
            Text(note, style: const TextStyle(fontSize: 13)),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Back to Question'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Build Outline & Start'),
          ),
        ],
      ),
    );
    if (go != true || !mounted) return;

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const AlertDialog(
        content: Row(
          children: [
            SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
            SizedBox(width: 14),
            Expanded(child: Text('Building your study outline...')),
          ],
        ),
      ),
    );
    try {
      final res = await SyllabusService().startGuidedTutorSession(
        mode: 'free_topic',
        subject: subj,
        topic: topic,
        level: 'Exam Prep',
        studentName: FirebaseAuth.instance.currentUser?.displayName,
      );
      final sessionId = res['sessionId']?.toString() ?? '';
      if (!mounted) return;
      Navigator.of(context, rootNavigator: true).pop();
      if (sessionId.isNotEmpty) {
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => GuidedTutorSessionScreen(
              sessionId: sessionId,
              subject: subj,
              topic: topic,
              level: 'Exam Prep',
            ),
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      Navigator.of(context, rootNavigator: true).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not start tutor session: $e')),
      );
    }
  }

  Future<void> _showHintPopup() async {
    if (_questions.isEmpty || _loadingAi) return;
    final q = _questions[_currentIndex];
    setState(() => _loadingAi = true);
    String body = '';
    try {
      final res = await _aiService.callExamPrepAssistant(
        action: 'hint',
        payload: {
          'subject': q.subject,
          'topic': q.topic,
          'question': q.question,
          'options': q.options,
        },
      );
      body = (res['text'] ?? 'Break down the key term in the question first.').toString();
    } catch (e) {
      body = 'Could not load hint right now: $e';
    } finally {
      if (mounted) setState(() => _loadingAi = false);
    }

    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.lightbulb_outline, color: Color(0xFF005A9C)),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Socratic Hint · Q${_currentIndex + 1}',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
          ],
        ),
        content: SingleChildScrollView(child: Text(body)),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Got it'),
          ),
        ],
      ),
    );
  }

  Future<void> _saveMissedFlashcards() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _savingCards || _savedCards) return;
    final missed = _questions
        .where((q) => _answers[q.id] != q.correctAnswer)
        .toList();
    if (missed.isEmpty) return;

    setState(() => _savingCards = true);
    try {
      await _aiService.saveMissedQuestionsToFlashcards(
        uid: uid,
        subject: widget.isWeaknessDrill ? _drillSubject : 'JAMB UTME',
        examLabel: widget.isWeaknessDrill
            ? 'Weakness Drill: ${_topicCtrl.text.trim()}'
            : '4-Subject JAMB /400 Marathon',
        missedItems: missed.map((q) {
          final idx = _optKeys.indexOf(q.correctAnswer);
          final ansText = (idx >= 0 && idx < q.options.length)
              ? '${q.correctAnswer}. ${q.options[idx]}'
              : q.correctAnswer;
          return {
            'question': q.question,
            'correctAnswer': ansText,
            'explanation': q.explanation,
            'topic': q.topic,
          };
        }).toList(),
      );
      if (mounted) {
        setState(() => _savedCards = true);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Saved ${missed.length} missed question(s) to Flashcards!',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save flashcards: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _savingCards = false);
    }
  }

  String _formatClock(int sec) {
    final m = (sec ~/ 60).toString().padLeft(2, '0');
    final s = (sec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    final title = widget.isWeaknessDrill
        ? 'Weakness & Gap Drill'
        : 'JAMB /400 Marathon';

    return GradientScaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [
          if (_running && !widget.isWeaknessDrill)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: _secondsLeft <= 300
                        ? Colors.red.withAlpha(35)
                        : Color(0xFF005A9C).withAlpha(35),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    _formatClock(_secondsLeft),
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: _secondsLeft <= 300
                          ? Colors.red
                          : Color(0xFF005A9C),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
      body: _loadingConfig
          ? const Center(child: CircularProgressIndicator())
          : _starting
          ? const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(),
                    SizedBox(height: 16),
                    Text(
                      'Getting ready...',
                      style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                    ),
                    SizedBox(height: 6),
                    Text(
                      'Preparing your exam room and questions. The clock starts on Question 1.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            )
          : _gradingPaper
          ? const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(),
                    SizedBox(height: 16),
                    Text(
                      'AI Chief Examiner Grading...',
                      style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                    ),
                    SizedBox(height: 6),
                    Text(
                      'Evaluating your 4-subject UTME paper with full diagram, table, passage, and chain context.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            )
          : _submitted
          ? _buildResultsView()
          : _running
          ? _buildActiveExamView()
          : _buildSetupView(),
    );
  }

  Widget _buildSetupView() {
    if (widget.isWeaknessDrill) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Target Your Weakest Topics',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Pick a tracked learning gap below or type any topic to generate a focused AI drill with Socratic hints.',
                  ),
                  const SizedBox(height: 16),
                  if (_weaknesses.isNotEmpty) ...[
                    const Text(
                      'Detected Learning Gaps',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _weaknesses.map((w) {
                        final selected = _topicCtrl.text == w['topic'];
                        return ChoiceChip(
                          label: Text('${w['topic']} (${w['subject']})'),
                          selected: selected,
                          onSelected: (_) {
                            setState(() {
                              _drillSubject = w['subject'].toString();
                              _drillTopic = w['topic'].toString();
                              _topicCtrl.text = _drillTopic;
                            });
                          },
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 16),
                  ],
                  TextField(
                    controller: _topicCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Topic to Drill',
                      hintText: 'e.g. Organic Chemistry, Quadratic Equations',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      const Text(
                        'Questions:',
                        style: TextStyle(fontWeight: FontWeight.bold),
                      ),
                      const SizedBox(width: 12),
                      for (final c in [5, 10, 15])
                        Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text('$c Qs'),
                            selected: _drillCount == c,
                            onSelected: (_) => setState(() => _drillCount = c),
                          ),
                        ),
                    ],
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(_error!, style: const TextStyle(color: Colors.red)),
                  ],
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: _starting ? null : _startWeaknessDrill,
                      icon: _starting
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.bolt),
                      label: Text(
                        _starting
                            ? 'Generating Targeted Drill...'
                            : 'Start Weakness Drill',
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      );
    }

    // 4-Subject JAMB /400 Setup
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '4-Subject JAMB UTME /400 Simulator',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Combine 4 live JAMB subjects under one countdown timer and get your predicted score out of 400.',
                ),
                const SizedBox(height: 14),
                SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(
                      value: false,
                      label: Text('Sprint (45Q · 35m)'),
                    ),
                    ButtonSegment(
                      value: true,
                      label: Text('Full (180Q · 120m)'),
                    ),
                  ],
                  selected: {_isFullUtme},
                  onSelectionChanged: (s) =>
                      setState(() => _isFullUtme = s.first),
                ),
                const SizedBox(height: 16),
                Text(
                  'Select 4 Subjects (${_selectedSubjects.length}/4)',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _jambSubjects.map((sub) {
                    final active = _selectedSubjects.contains(sub);
                    return FilterChip(
                      label: Text(sub),
                      selected: active,
                      onSelected: (sel) {
                        setState(() {
                          if (sel) {
                            if (_selectedSubjects.length < 4) {
                              _selectedSubjects.add(sub);
                            }
                          } else {
                            _selectedSubjects.remove(sub);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: Colors.red)),
                ],
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: _starting || _selectedSubjects.length != 4
                        ? null
                        : _startMarathon,
                    icon: _starting
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.play_arrow),
                    label: Text(
                      _starting
                          ? 'Loading 4-Subject Paper...'
                          : 'Start JAMB /400 Marathon',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  void _openStimulusDrawer(_ExamQ q) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.menu_book_outlined, color: Colors.teal),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        q.stimulusTitle.isNotEmpty
                            ? q.stimulusTitle
                            : 'Shared Passage / Reference Exhibit',
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 15,
                        ),
                      ),
                    ),
                    if (q.groupSize > 1)
                      Chip(label: Text('Q ${q.groupIndex}/${q.groupSize}')),
                  ],
                ),
                const SizedBox(height: 12),
                if (q.imageUrl.isNotEmpty) ...[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.network(
                      q.imageUrl,
                      fit: BoxFit.contain,
                      errorBuilder: (_, _, _) =>
                          const Text('Could not load reference diagram.'),
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                if (q.passage.isNotEmpty)
                  Text(
                    q.passage,
                    style: const TextStyle(fontSize: 14, height: 1.55),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildActiveExamView() {
    final q = _questions[_currentIndex];
    final picked = _answers[q.id];
    final revealNow = widget.isWeaknessDrill && _resolved(q);
    final hasExhibit = q.passage.isNotEmpty || q.imageUrl.isNotEmpty;

    return Column(
      children: [
        LinearProgressIndicator(
          value: (_currentIndex + 1) / _questions.length,
        ),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Question ${_currentIndex + 1} of ${_questions.length}',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  Chip(label: Text(q.subject)),
                ],
              ),
              if (hasExhibit) ...[
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: () => _openStimulusDrawer(q),
                  icon: const Icon(Icons.menu_book_outlined, size: 18),
                  label: Text(
                    q.groupSize > 1
                        ? 'View ${q.stimulusTitle.isNotEmpty ? q.stimulusTitle : 'Exhibit'} (Chained Q ${q.groupIndex}/${q.groupSize})'
                        : 'View Reading Passage / Diagram',
                  ),
                ),
              ],
              if (q.imageUrl.isNotEmpty) ...[
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 210),
                    child: Image.network(
                      q.imageUrl,
                      fit: BoxFit.contain,
                      errorBuilder: (_, _, _) =>
                          const Text('Could not load reference diagram.'),
                    ),
                  ),
                ),
              ],
              if (q.instruction.isNotEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Color(0xFF005A9C).withAlpha(24),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Color(0xFF005A9C).withAlpha(80)),
                  ),
                  child: MathMarkdownBody(data: q.instruction),
                ),
              ],
              const SizedBox(height: 12),
              MathMarkdownBody(data: q.question),
              const SizedBox(height: 16),
              for (int i = 0; i < q.options.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _buildOptionTile(q, i, picked, revealNow),
                ),
              if (revealNow && q.explanation.isNotEmpty) ...[
                const SizedBox(height: 10),
                Card(
                  color: Colors.green.withAlpha(22),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text('Solution: ${q.explanation}'),
                  ),
                ),
              ],
              if (widget.isWeaknessDrill) ...[
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: _loadingAi ? null : _showHintPopup,
                      icon: _loadingAi
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.lightbulb_outline, size: 18),
                      label: Text(_loadingAi ? 'Loading Hint...' : 'Get Hint'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => _openTutorPopup(q),
                      icon: const Icon(Icons.school_outlined, size: 18),
                      label: const Text('Study Topic with AI Tutor'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => showReportQuestionErrorSheet(
                        context,
                        question: q.question,
                        options: q.options,
                        subject: q.subject,
                        examType: widget.isWeaknessDrill ? 'Weakness Drill' : 'JAMB',
                        questionId: q.firestoreDocId.isNotEmpty ? q.firestoreDocId : q.id,
                        claimedCorrectAnswer: q.correctAnswer,
                        studentSelectedAnswer: _answers[q.id],
                        explanation: q.explanation,
                      ),
                      icon: const Icon(Icons.report_problem_outlined, size: 18),
                      label: const Text('Report Error'),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                if (_currentIndex > 0)
                  OutlinedButton(
                    onPressed: () => setState(() {
                      _currentIndex--;
                    }),
                    child: const Text('Previous'),
                  ),
                const Spacer(),
                if (_currentIndex < _questions.length - 1)
                  ElevatedButton(
                    onPressed: () => setState(() {
                      _currentIndex++;
                    }),
                    child: const Text('Next'),
                  )
                else
                  ElevatedButton(
                    onPressed: _submitExam,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.green,
                      foregroundColor: Colors.white,
                    ),
                    child: const Text('Submit Exam'),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildOptionTile(
    _ExamQ q,
    int idx,
    String? picked,
    bool revealNow,
  ) {
    final letter = _optKeys[idx];
    final isSelected = picked == letter;
    final isCorrect = revealNow && q.correctAnswer == letter;
    final isWrong = revealNow && isSelected && !isCorrect;
    final isEliminated =
        !revealNow && (_eliminatedOptions[q.id]?.contains(letter) ?? false);

    Color? borderColor;
    if (isCorrect) {
      borderColor = Colors.green;
    } else if (isWrong) {
      borderColor = Colors.red;
    } else if (isSelected) {
      borderColor = Theme.of(context).colorScheme.primary;
    }

    return InkWell(
      onTap: () {
        if (widget.isWeaknessDrill) {
          _handlePracticePick(q, letter);
        } else {
          setState(() => _answers[q.id] = letter);
        }
      },
      borderRadius: BorderRadius.circular(12),
      child: Opacity(
        opacity: isEliminated ? 0.45 : 1.0,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: borderColor ?? Theme.of(context).dividerColor,
              width: isSelected || isCorrect || isWrong ? 2 : 1,
            ),
          ),
          child: Row(
            children: [
              CircleAvatar(
                radius: 14,
                backgroundColor: isCorrect
                    ? Colors.green
                    : isWrong
                    ? Colors.red
                    : isSelected
                    ? Theme.of(context).colorScheme.primary
                    : Theme.of(context).colorScheme.surfaceContainerHighest,
                child: Text(
                  letter,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: (isSelected || isCorrect || isWrong)
                        ? Colors.white
                        : null,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  q.options[idx],
                  style: TextStyle(
                    decoration: isEliminated ? TextDecoration.lineThrough : null,
                  ),
                ),
              ),
              if (!revealNow)
                IconButton(
                  tooltip: isEliminated ? 'Restore option' : 'Eliminate option',
                  icon: Icon(
                    isEliminated ? Icons.undo : Icons.visibility_off_outlined,
                    size: 18,
                    color: Theme.of(context).colorScheme.outline,
                  ),
                  onPressed: () {
                    setState(() {
                      final set = _eliminatedOptions.putIfAbsent(q.id, () => <String>{});
                      if (!set.add(letter)) {
                        set.remove(letter);
                      }
                    });
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildResultsView() {
    final total = _questions.length;
    final correct = _questions
        .where((q) => _answers[q.id] == q.correctAnswer)
        .length;
    final missedCount = total - correct;
    final pct = total > 0 ? ((correct / total) * 100).round() : 0;

    int utmeScore = 0;
    final perSubject = <Map<String, dynamic>>[];
    if (!widget.isWeaknessDrill) {
      for (final sub in _selectedSubjects) {
        final subQs = _questions.where((q) => q.subject == sub).toList();
        final subCorrect = subQs
            .where((q) => _answers[q.id] == q.correctAnswer)
            .length;
        final scaled = subQs.isNotEmpty
            ? ((subCorrect / subQs.length) * 100).round()
            : 0;
        utmeScore += scaled;
        perSubject.add({
          'subject': sub,
          'correct': subCorrect,
          'total': subQs.length,
          'scaled': scaled,
        });
      }
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              children: [
                Text(
                  widget.isWeaknessDrill
                      ? 'Weakness Drill Complete'
                      : 'JAMB UTME Predicted Score',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Text(
                  widget.isWeaknessDrill ? '$pct%' : '$utmeScore / 400',
                  style: const TextStyle(
                    fontSize: 36,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 4),
                Text('$correct of $total correct · $missedCount missed'),
                if (perSubject.isNotEmpty) ...[
                  const Divider(height: 24),
                  for (final s in perSubject)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            s['subject'].toString(),
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          Text(
                            '${s['scaled']}/100 (${s['correct']}/${s['total']})',
                          ),
                        ],
                      ),
                    ),
                ],
                const SizedBox(height: 16),
                if (missedCount > 0)
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _savingCards || _savedCards
                          ? null
                          : _saveMissedFlashcards,
                      icon: Icon(
                        _savedCards ? Icons.check_circle : Icons.bookmark_add,
                      ),
                      label: Text(
                        _savedCards
                            ? 'Saved Missed to Flashcards'
                            : 'Save $missedCount Missed to Flashcards',
                      ),
                    ),
                  ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Back to Exam Prep'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
