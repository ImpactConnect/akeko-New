import 'dart:async';
import 'package:flutter/material.dart';
import 'package:file_saver/file_saver.dart';
import 'package:open_filex/open_filex.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';
import '../../services/weakness_tracker_service.dart';
import '../../widgets/common/gradient_scaffold.dart';
import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

class ExamPrepSummaryPage extends StatefulWidget {
  const ExamPrepSummaryPage({super.key});

  @override
  State<ExamPrepSummaryPage> createState() => _ExamPrepSummaryPageState();
}

class _ExamPrepSummaryPageState extends State<ExamPrepSummaryPage> {
  final _ai = ExamAIService();
  final _service = ExamPrepService();
  Map<String, dynamic>? _analysis;
  String _mode = 'Practice';
  String _subject = 'Subject';
  String? _sessionId;
  String? _examType; // e.g., 'WAEC', 'JAMB', 'NECO'
  String? _year;     // e.g., '2024'
  String? _questionType; // 'MCQ' or 'Theory'
  int _questionCount = 10; // Original question count
  List<Map<String, dynamic>> _answers = const [];
  bool _loading = true;
  bool _argsLoaded = false;
  String? _networkError;
  bool _errorSnackShown = false;
  
  // Weakness test tracking
  String? _weaknessTestTopic;
  String? _weaknessTestSubject;
  bool _isWeaknessTest = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_argsLoaded) return;
    final args =
        ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    debugPrint('[Summary] route args: ${args?.keys.toList()}');
    _mode = (args?['mode'] as String? ?? 'Practice');
    _subject = (args?['subject'] as String? ?? 'Subject');
    _sessionId = args?['sessionId'] as String?;
    _examType = args?['examType'] as String? ?? args?['exam'] as String?;
    _year = args?['year'] as String?;
    _questionType = args?['questionType'] as String?;
    _questionCount = args?['questionCount'] as int? ?? args?['total'] as int? ?? 10;
    
    // Check if this is a weakness test
    _isWeaknessTest = args?['mode'] == 'weakness_test';
    _weaknessTestTopic = args?['topic'] as String?;
    _weaknessTestSubject = args?['subject'] as String?;
    
    final rawAnswers = (args?['answers'] as List?) ?? const [];
    debugPrint('[Summary] raw answers from args length: ${rawAnswers.length}');
    debugPrint('[Summary] examType: $_examType, year: $_year, questionType: $_questionType');
    _answers = List<Map<String, dynamic>>.from(
      rawAnswers.map((e) => Map<String, dynamic>.from((e as Map))),
    );
    debugPrint('[Summary] mapped answers length: ${_answers.length}');
    _argsLoaded = true;
    _init();
  }

  Future<void> _init() async {
    // If answers weren't passed, try to load from session
    if (_answers.isEmpty) {
      if (_sessionId != null) {
        Map<String, dynamic>? data;
        try {
          data = await _service
              .getSession(sessionId: _sessionId!)
              .timeout(const Duration(seconds: 8));
        } on TimeoutException {
          _networkError =
              'Unable to connect, Please check your connection and try again';
        } catch (_) {
          _networkError =
              'Unable to connect, Please check your connection and try again';
        }
        final raw = (data?['answers'] as List?) ?? const [];
        final loaded = raw
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
        if (loaded.isNotEmpty) {
          _answers = loaded;
          debugPrint(
            '[Summary] loaded answers from firestore by sessionId: ${_answers.length}',
          );
        }
      } else {
        // Fallback: use latest session for current user
        final uid = FirebaseAuth.instance.currentUser?.uid;
        if (uid != null) {
          Map<String, dynamic>? latest;
          try {
            latest = await _service
                .getLatestSessionForUser(uid: uid, subject: _subject)
                .timeout(const Duration(seconds: 8));
          } on TimeoutException {
            _networkError =
                'Unable to connect, Please check your connection and try again';
          } catch (_) {
            _networkError =
                'Unable to connect, Please check your connection and try again';
          }
          if (latest != null) {
            _sessionId = latest['sessionId']?.toString();
            _subject = latest['subject']?.toString() ?? _subject;
            _mode = latest['mode']?.toString() ?? _mode;
            final raw = (latest['answers'] as List?) ?? const [];
            final loaded = raw
                .map((e) => Map<String, dynamic>.from(e as Map))
                .toList();
            if (loaded.isNotEmpty) {
              _answers = loaded;
              debugPrint(
                '[Summary] loaded answers from latest session: ${_answers.length}',
              );
            } else {
              debugPrint('[Summary] latest session has no answers');
            }
          } else {
            debugPrint('[Summary] no latest session found for user');
          }
        } else {
          debugPrint('[Summary] no uid available for latest session fallback');
        }
      }
    }
    await _runAnalysis();
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _runAnalysis() async {
    final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
    final sessionId = _sessionId ?? '';
    
    // Calculate local score if not passed
    final args = ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    final passedScore = args?['score'] as int?;
    final passedTotal = args?['total'] as int?;

    final qa = _answers.map((a) {
      final student =
          a['student_answer'] ??
          a['selected'] ??
          a['selectedAnswer'] ??
          a['value'];
      final correctOpt =
          a['correct_option'] ?? a['answer'] ?? a['correctAnswer'];
      bool isCorrect = false;
      if (a['isCorrect'] == true || a['correct'] == true) {
        isCorrect = true;
      } else if ((a['ai_feedback'] as Map?)?['is_correct'] == true) {
        isCorrect = true;
      } else if (student != null && correctOpt != null) {
        final s = student.toString().trim().toLowerCase();
        final c = correctOpt.toString().trim().toLowerCase();
        isCorrect = s == c;
      }
      return {
        'question': a['question'] ?? a['q'] ?? a['prompt'] ?? '',
        'answer': student?.toString() ?? '',
        'correct_answer': correctOpt?.toString() ?? '',
        'is_correct': isCorrect,
        'topic': a['topic'] ?? a['subject'] ?? _subject,
      };
    }).toList();

    // Use passed score if available, otherwise calculate from qa
    final currentScore = passedScore ?? qa.where((q) => q['is_correct'] == true).length;
    final currentTotal = passedTotal ?? qa.length;

    debugPrint('[Summary] questionsJson length: ${qa.length}');
    // Try cached analysis first to avoid recomputation
    if (sessionId.isNotEmpty) {
      final cached = await _service.getAnalysisResult(sessionId: sessionId);
      if (cached != null) {
        debugPrint('[Summary] using cached analysis_result from Firestore');
        if (mounted) setState(() => _analysis = cached);
        return;
      }
    }

    // Persist prompt and payload for analysis in Firestore
    if (sessionId.isNotEmpty && uid.isNotEmpty) {
      final prompt =
          '''You are an exam evaluator.
The student scored $currentScore out of $currentTotal.
Here are all student answers and correct options:
${qa}

Tasks:
1. Analyze the incorrect answers to identify weak topics.
2. Identify strong topics based on correct answers.
3. Give improvement tips.
4. Suggest what to study next.

Return JSON:
{
  "score": $currentScore,
  "total": $currentTotal,
  "details": [],
  "strengths": [],
  "weaknesses": [],
  "recommendations": []
}''';
      try {
        await _service
            .saveAnalysisRequest(
              sessionId: sessionId,
              uid: uid,
              questionsJson: qa,
              prompt: prompt,
            )
            .timeout(const Duration(seconds: 6));
      } on TimeoutException {
        _networkError =
            'Unable to connect, Please check your connection and try again';
      } catch (_) {
        _networkError =
            'Unable to connect, Please check your connection and try again';
      }
    }
    final res = await _ai.analyzeResults(
      uid: uid,
      sessionId: sessionId,
      questionsJson: qa,
    );
    
    // Ensure the returned analysis respects our verified score
    if (res['score'] != currentScore) {
       res['score'] = currentScore;
       res['total'] = currentTotal;
    }

    // Cache analysis by session
    if (sessionId.isNotEmpty && uid.isNotEmpty) {
      try {
        await _service
            .saveAnalysisResult(sessionId: sessionId, uid: uid, analysis: res)
            .timeout(const Duration(seconds: 6));
      } on TimeoutException {
        _networkError =
            'Unable to connect, Please check your connection and try again';
      } catch (_) {
        _networkError =
            'Unable to connect, Please check your connection and try again';
      }
    }
    if (mounted) setState(() => _analysis = res);
    
    // Track weakness resolution if this is a weakness test
    if (_isWeaknessTest && _weaknessTestTopic != null && _weaknessTestSubject != null) {
      final score = currentScore / currentTotal;
      debugPrint('[Summary] Weakness test - topic: $_weaknessTestTopic, score: ${(score * 100).toInt()}%');
      
      if (score >= 0.7) {
        await WeaknessTrackerService().markWeaknessResolved(
          userId: uid,
          topic: _weaknessTestTopic!,
          subject: _weaknessTestSubject!,
          score: score,
          sessionId: sessionId,
        );
        debugPrint('[Summary] Marked weakness as resolved!');
      }
    }
    // Notify once if we encountered a network error
    if (_networkError != null && mounted && !_errorSnackShown) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(_networkError!)));
      _errorSnackShown = true;
    }
  }

  @override
  Widget build(BuildContext context) {
    final isExamMode = _mode.toLowerCase() == 'exam';
    final answeredCount = _answers.length;
    
    // Get score from args or analysis or local calc
    final args = ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    final passedScore = args?['score'] as int?;
    final passedTotal = args?['total'] as int?;
    
    debugPrint('[Summary BUILD] passedScore=$passedScore, passedTotal=$passedTotal');
    debugPrint('[Summary BUILD] _answers.length=${_answers.length}');
    
    // Debug each answer
    for (var i = 0; i < _answers.length; i++) {
      final a = _answers[i];
      debugPrint('[Summary BUILD] Answer $i: isCorrect=${a['isCorrect']}, student=${a['student_answer']}, correct=${a['correct_option']}');
    }

    final localCorrect = _answers.where((a) {
      final student = a['student_answer'];
      final correctOpt = a['correct_option'] ?? a['answer'];
      if (a['isCorrect'] == true) return true; // Trust explicit flag first
      if (student == null || correctOpt == null) return false;
      final s = student.toString().trim().toLowerCase();
      final c = correctOpt.toString().trim().toLowerCase();
      final match = s == c;
      debugPrint('[Summary BUILD] Comparing "$s" == "$c": $match');
      return match;
    }).length;

    final scoreCount = passedScore ?? (_analysis?['score'] as int?) ?? localCorrect;
    final totalCount = passedTotal ?? (_analysis?['total'] as int?) ?? answeredCount;
    
    debugPrint('[Summary BUILD] localCorrect=$localCorrect, scoreCount=$scoreCount, totalCount=$totalCount');
    debugPrint('[Summary] answered=$answeredCount localScore=$localCorrect finalScore=$scoreCount');
    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Session Summary'),
        centerTitle: true,
        automaticallyImplyLeading: false,
        actions: [
          IconButton(
            tooltip: 'Export PDF',
            icon: const Icon(Icons.picture_as_pdf),
            onPressed: _exportPdf,
          ),
        ],
      ),
      body: WillPopScope(
        onWillPop: () async => false,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Mode: $_mode — Subject: $_subject'),
                const SizedBox(height: 12),
                if (_loading)
                  Center(
                    child: _networkError == null
                        ? const CircularProgressIndicator()
                        : Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.wifi_off, size: 32),
                              const SizedBox(height: 8),
                              Text(_networkError!, textAlign: TextAlign.center),
                            ],
                          ),
                  )
                else if (_analysis == null)
                  const Text('No summary available for this session.')
                else ...[
                  Card(
                    elevation: 4,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Score',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 6),
                              Text(
                                '${(_analysis!['score'] ?? scoreCount)}/${(_analysis!['total'] ?? totalCount)}',
                                style: Theme.of(context).textTheme.headlineSmall
                                    ?.copyWith(fontWeight: FontWeight.bold),
                              ),
                            ],
                          ),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(
                                'Answered',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 6),
                              Text(
                                '${_answers.length}',
                                style: Theme.of(context).textTheme.titleLarge,
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (false)
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final json = _answers.toString();
                              await Clipboard.setData(
                                ClipboardData(text: json),
                              );
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Copied responses JSON'),
                                  ),
                                );
                              }
                            },
                            icon: const Icon(Icons.copy_all),
                            label: const Text('Copy Q&A JSON'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final summary = {
                                'score': _analysis!['score'],
                                'total': _analysis!['total'],
                                'strengths': _analysis!['strengths'],
                                'weaknesses': _analysis!['weaknesses'],
                                'focusAreas': _analysis!['focusAreas'],
                              }.toString();
                              await Clipboard.setData(
                                ClipboardData(text: summary),
                              );
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Copied analysis summary'),
                                  ),
                                );
                              }
                            },
                            icon: const Icon(Icons.summarize),
                            label: const Text('Copy Summary'),
                          ),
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
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Areas of Strength',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 8),
                          _bulletList(
                            ((_analysis!['strengths'] as List?) ?? []),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    elevation: 3,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Areas of Weakness',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 8),
                          _bulletList(
                            ((_analysis!['weaknesses'] as List?) ?? []),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Card(
                    elevation: 3,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Suggested Focus Areas',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 8),
                          _bulletList(
                            ((_analysis!['focusAreas'] as List?) ??
                                (_analysis!['recommendations'] as List?) ??
                                []),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                ],
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Practice Again button (only show if questions available)
              if (_sessionId != null)
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () {
                      // Debug logging
                      debugPrint('[PracticeAgain] _examType: $_examType, _subject: $_subject, _year: $_year');
                      
                      // Check if this is a standard exam type
                      final standardExams = ['WAEC', 'JAMB', 'NECO', 'GCE', 'NABTEB'];
                      final isStandardExam = _examType != null && standardExams.any(
                        (e) => _examType!.toUpperCase().contains(e),
                      );
                      
                      debugPrint('[PracticeAgain] isStandardExam: $isStandardExam');
                      
                      if (isStandardExam) {
                        // Navigate to Session Setup page with pre-filled values
                        debugPrint('[PracticeAgain] Navigating to Session Setup with examType: $_examType, subject: $_subject');
                        Navigator.pushNamed(
                          context,
                          AppRoutes.examPrepSessionSetup,
                          arguments: {
                            'exam': _examType,
                            'subject': _subject,
                          },
                        );
                      } else {
                        // Show custom practice sheet for non-standard exams
                        debugPrint('[PracticeAgain] Showing custom practice sheet');
                        _showPracticeAgainSheet(context);
                      }
                    },
                    icon: const Icon(Icons.refresh),
                    label: const Text('Practice Again'),
                  ),
                ),
              if (_sessionId != null) const SizedBox(height: 12),
              // Back to ExamPrep button
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    Navigator.pushNamedAndRemoveUntil(
                      context,
                      AppRoutes.examPrepIntro,
                      (route) => false,
                    );
                  },
                  child: const Text('Back to ExamPrep'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPracticeAgainSheet(BuildContext pageContext) async {
    // Determine if this is a standard exam (WAEC, JAMB, NECO, etc.) or custom practice
    final standardExams = ['WAEC', 'JAMB', 'NECO', 'GCE', 'NABTEB'];
    final isStandardExam = _examType != null && standardExams.any(
      (e) => _examType!.toUpperCase().contains(e),
    );
    
    debugPrint('[PracticeAgain] isStandardExam: $isStandardExam, examType: $_examType, year: $_year');
    
    String qType = _questionType ?? 'MCQ';
    const int maxQuestionCount = 20;
    final int defaultCount = (_questionCount > 0 && _questionCount <= maxQuestionCount) 
        ? _questionCount 
        : 5;
    
    double sliderVal = defaultCount.toDouble();
    final textController = TextEditingController(text: sliderVal.round().toString());
    bool isLoading = false;

    if (!mounted) return;
    
    showModalBottomSheet(
      context: pageContext,
      isScrollControlled: true,
      backgroundColor: Theme.of(pageContext).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheet) {
            return SafeArea(
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  16,
                  12,
                  16,
                  MediaQuery.of(ctx).viewInsets.bottom + 16,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Practice Again',
                      style: Theme.of(pageContext).textTheme.titleLarge,
                    ),
                    const SizedBox(height: 8),
                    // Show different info based on session type
                    if (isStandardExam)
                      Text(
                        'Same settings: $_examType $_subject${_year != null ? " $_year" : ""}',
                        style: Theme.of(pageContext).textTheme.bodySmall?.copyWith(
                          color: Theme.of(pageContext).hintColor,
                        ),
                      )
                    else
                      Text(
                        'Practice: $_subject',
                        style: Theme.of(pageContext).textTheme.bodySmall?.copyWith(
                          color: Theme.of(pageContext).hintColor,
                        ),
                      ),
                    const SizedBox(height: 16),
                    Text(
                      'Question type',
                      style: Theme.of(pageContext).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 6),
                    RadioListTile<String>(
                      title: const Text('Multiple Choice (MCQ)'),
                      value: 'MCQ',
                      groupValue: qType,
                      onChanged: isLoading ? null : (v) => setSheet(() => qType = v ?? 'MCQ'),
                    ),
                    RadioListTile<String>(
                      title: const Text('Theory / Open Answer'),
                      value: 'Theory',
                      groupValue: qType,
                      onChanged: isLoading ? null : (v) => setSheet(() => qType = v ?? 'Theory'),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Number of questions (Max: $maxQuestionCount)',
                      style: Theme.of(pageContext).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: SliderTheme(
                            data: SliderTheme.of(pageContext).copyWith(
                              trackHeight: 4,
                              thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 12),
                              overlayShape: const RoundSliderOverlayShape(overlayRadius: 24),
                            ),
                            child: Slider(
                              value: sliderVal,
                              min: 1,
                              max: maxQuestionCount.toDouble(),
                              divisions: maxQuestionCount - 1,
                              label: sliderVal.round().toString(),
                              onChanged: isLoading ? null : (v) {
                                setSheet(() {
                                  sliderVal = v;
                                  textController.text = v.round().toString();
                                });
                              },
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        SizedBox(
                          width: 60,
                          child: TextField(
                            controller: textController,
                            keyboardType: TextInputType.number,
                            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                            textAlign: TextAlign.center,
                            enabled: !isLoading,
                            decoration: const InputDecoration(
                              border: OutlineInputBorder(),
                              contentPadding: EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                            ),
                            onChanged: (val) {
                              final n = int.tryParse(val);
                              if (n != null && n >= 1 && n <= maxQuestionCount) {
                                setSheet(() => sliderVal = n.toDouble());
                              }
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: isLoading ? null : () async {
                          debugPrint('[PracticeAgain] Start button pressed');
                          setSheet(() => isLoading = true);
                          
                          final questionCount = sliderVal.round();
                          
                          try {
                            if (isStandardExam) {
                              // STANDARD EXAM: Fetch from database with same parameters
                              debugPrint('[PracticeAgain] Fetching $questionCount $qType questions for $_examType $_subject $_year');
                              
                              final result = await _service.fetchExamQuestions(
                                examType: _examType!,
                                subject: _subject,
                                year: _year,
                                questionType: qType,
                                limit: questionCount,
                              );
                              
                              final questions = ((result['questions'] as List?) ?? const [])
                                  .map((q) => Map<String, dynamic>.from(q as Map))
                                  .toList();
                              
                              debugPrint('[PracticeAgain] Fetched ${questions.length} questions');
                              
                              if (questions.isEmpty) {
                                if (!mounted) return;
                                setSheet(() => isLoading = false);
                                ScaffoldMessenger.of(pageContext).showSnackBar(
                                  const SnackBar(content: Text('No questions found. Try different settings.')),
                                );
                                return;
                              }

                              // Close bottom sheet and navigate
                              Navigator.pop(ctx);
                              
                              // Create new session
                              final uid = FirebaseAuth.instance.currentUser?.uid;
                              String? newSessionId;
                              
                              if (uid != null) {
                                try {
                                  newSessionId = await _service.startSession(
                                    uid: uid,
                                    exam: _examType!,
                                    subject: _subject,
                                    year: _year,
                                    questionCount: questions.length,
                                    mode: _mode,
                                  ).timeout(const Duration(seconds: 3));
                                } catch (e) {
                                  debugPrint('[PracticeAgain] Session creation error: $e');
                                  newSessionId = 'offline_${DateTime.now().millisecondsSinceEpoch}';
                                }
                              }
                              
                              if (!mounted) return;
                              
                              // Navigate to EXAM question page (not note questions)
                              Navigator.pushNamed(
                                pageContext,
                                AppRoutes.examPrepQuestion,
                                arguments: {
                                  'sessionId': newSessionId,
                                  'questions': questions,
                                  'exam': _examType,
                                  'subject': _subject,
                                  'year': _year,
                                  'mode': _mode,
                                  'questionType': qType,
                                  'questionCount': questions.length,
                                },
                              );
                            } else {
                              // CUSTOM PRACTICE: Generate new AI questions
                              final sessionData = await _service.getSession(sessionId: _sessionId!);
                              final focusAreas = List<String>.from(
                                (sessionData?['focus_areas'] as List?) ?? const [],
                              );
                              final topics = focusAreas.isNotEmpty 
                                  ? focusAreas.join(', ')
                                  : _subject;
                              
                              debugPrint('[PracticeAgain] Generating $questionCount $qType questions for: $topics');
                              
                              final result = await _ai.generateFocusQuestions(
                                course: _subject,
                                topics: topics,
                                questionCount: questionCount,
                                questionType: qType,
                              );
                              
                              final generatedQuestions = ((result['questions'] as List?) ?? const [])
                                  .map((q) => Map<String, dynamic>.from(q as Map))
                                  .toList();
                              
                              if (generatedQuestions.isEmpty) {
                                if (!mounted) return;
                                setSheet(() => isLoading = false);
                                ScaffoldMessenger.of(pageContext).showSnackBar(
                                  const SnackBar(content: Text('Failed to generate questions. Please try again.')),
                                );
                                return;
                              }

                              Navigator.pop(ctx);
                              
                              final uid = FirebaseAuth.instance.currentUser?.uid;
                              String? newSessionId;
                              
                              if (uid != null) {
                                try {
                                  newSessionId = await _service.startSession(
                                    uid: uid,
                                    exam: _mode,
                                    subject: _subject,
                                    questionCount: generatedQuestions.length,
                                  ).timeout(const Duration(seconds: 3));
                                  
                                  if (!newSessionId.startsWith('offline_')) {
                                    await _service.saveSessionData(
                                      sessionId: newSessionId,
                                      uid: uid,
                                      questions: generatedQuestions,
                                      focusAreas: focusAreas,
                                      extra: {
                                        'question_type': qType,
                                        'retry_of': _sessionId,
                                      },
                                    ).timeout(const Duration(seconds: 3));
                                  }
                                } catch (e) {
                                  debugPrint('[PracticeAgain] Error: $e');
                                  newSessionId = 'offline_${DateTime.now().millisecondsSinceEpoch}';
                                }
                              }

                              if (!mounted) return;
                              
                              Navigator.pushNamed(
                                pageContext,
                                AppRoutes.examPrepNoteQuestions,
                                arguments: {
                                  'questions': generatedQuestions,
                                  'subject': _subject,
                                  'sessionId': newSessionId,
                                },
                              );
                            }
                          } catch (e) {
                            debugPrint('[PracticeAgain] Error: $e');
                            if (mounted) {
                              setSheet(() => isLoading = false);
                              ScaffoldMessenger.of(pageContext).showSnackBar(
                                SnackBar(content: Text('Error: $e')),
                              );
                            }
                          }
                        },
                        child: isLoading
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : Text(isStandardExam ? 'Start Practice' : 'Generate & Start'),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _exportPdf() async {
    final doc = pw.Document();
    final titleStyle = pw.TextStyle(
      fontSize: 20,
      fontWeight: pw.FontWeight.bold,
    );
    final sectionTitle = pw.TextStyle(
      fontSize: 14,
      fontWeight: pw.FontWeight.bold,
    );
    final bodyStyle = pw.TextStyle(fontSize: 12);

    final strengths =
        (_analysis?['strengths'] as List?)?.map((e) => e.toString()).toList() ??
        [];
    final weaknesses =
        (_analysis?['weaknesses'] as List?)
            ?.map((e) => e.toString())
            .toList() ??
        [];
    final focusAreas =
        (_analysis?['focusAreas'] as List?)
            ?.map((e) => e.toString())
            .toList() ??
        [];
    final score = _analysis?['score']?.toString() ?? '0';
    final total = _analysis?['total']?.toString() ?? _answers.length.toString();

    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        build: (context) => [
          pw.Text('Exam Session Summary', style: titleStyle),
          pw.SizedBox(height: 8),
          pw.Text('Mode: $_mode', style: bodyStyle),
          pw.Text('Subject: $_subject', style: bodyStyle),
          pw.Text('Score: $score/$total', style: bodyStyle),
          pw.SizedBox(height: 12),
          pw.Text('Areas of Strength', style: sectionTitle),
          pw.SizedBox(height: 4),
          if (strengths.isEmpty)
            pw.Text('—', style: bodyStyle)
          else
            pw.Column(
              children: strengths.map((s) => pw.Bullet(text: s)).toList(),
            ),
          pw.SizedBox(height: 12),
          pw.Text('Areas of Weakness', style: sectionTitle),
          pw.SizedBox(height: 4),
          if (weaknesses.isEmpty)
            pw.Text('—', style: bodyStyle)
          else
            pw.Column(
              children: weaknesses.map((s) => pw.Bullet(text: s)).toList(),
            ),
          pw.SizedBox(height: 12),
          pw.Text('Suggested Focus Areas', style: sectionTitle),
          pw.SizedBox(height: 4),
          if (focusAreas.isEmpty)
            pw.Text('—', style: bodyStyle)
          else
            pw.Column(
              children: focusAreas.map((s) => pw.Bullet(text: s)).toList(),
            ),
          pw.SizedBox(height: 16),
          pw.Text('Questions & Answers', style: sectionTitle),
          pw.SizedBox(height: 6),
          if (_answers.isEmpty)
            pw.Text('No responses captured.', style: bodyStyle)
          else
            pw.Column(
              children: [
                for (int i = 0; i < _answers.length; i++)
                  pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text(
                        'Q${i + 1}: ${_answers[i]['question'] ?? ''}',
                        style: bodyStyle,
                      ),
                      if ((_answers[i]['options'] as List?)?.isNotEmpty == true)
                        pw.Text(
                          'Options: ${(_answers[i]['options'] as List).join(', ')}',
                          style: bodyStyle,
                        ),
                      pw.Text(
                        'Correct: ${_answers[i]['correct_option'] ?? _answers[i]['answer'] ?? ''}',
                        style: bodyStyle,
                      ),
                      pw.Text(
                        'Your Answer: ${_answers[i]['student_answer'] ?? ''}',
                        style: bodyStyle,
                      ),
                      pw.SizedBox(height: 8),
                    ],
                  ),
              ],
            ),
        ],
      ),
    );

    final bytes = await doc.save();
    final name = 'exam_summary_${_subject.replaceAll(' ', '_')}.pdf';
    final savedPath = await FileSaver.instance.saveFile(
      name: name,
      bytes: bytes,
      mimeType: MimeType.pdf,
    );
    if (savedPath != null && savedPath.isNotEmpty) {
      await OpenFilex.open(savedPath);
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Saved PDF: $savedPath')));
      }
    } else if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Failed to save PDF')));
    }
  }
}

extension _BulletHelpers on _ExamPrepSummaryPageState {
  Widget _bulletList(List items) {
    if (items.isEmpty) {
      return const Text('—');
    }
    return Column(
      children: items.map((e) {
        final s = e.toString();
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('• '),
              Expanded(child: Text(s, softWrap: true)),
            ],
          ),
        );
      }).toList(),
    );
  }
}
