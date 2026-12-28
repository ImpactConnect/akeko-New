import 'dart:async';
import 'package:flutter/foundation.dart';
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
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'dart:io';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../../models/syllabus/syllabus_topic.dart';
import '../../services/syllabus_service.dart';
import '../../utils/exam_constants.dart';
import '../../widgets/math_markdown_body.dart';
import '../tutoring/guided_tutor_session_screen.dart';
import '../tutoring/ai_tutor_chat_page.dart';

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
  String? _year; // e.g., '2024'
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

  // Syllabus Mock Test tracking
  String? _syllabusId;
  String? _topicId;
  String? _syllabusTopic;
  List<String>? _syllabusObjectives;
  int? _passMarkPercentage;
  bool _syllabusStatusUpdated = false;
  bool _topicPassed = false;
  int _topicScorePercentage = 0;

  // Batch Evaluation
  bool _evaluating = false;
  double _evalProgress = 0.0;
  bool _evaluationComplete = false;
  Map<String, dynamic>?
  _theoryEvaluation; // Holds detailed per-question results
  bool _savingMissedFlashcards = false;
  bool _savedMissedFlashcards = false;
  String _reviewFilter = 'all'; // 'all' | 'missed' | 'correct'

  Future<void> _studyQuestionInTutor(String topicLabel) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final res = await SyllabusService().startGuidedTutorSession(
        mode: 'free_topic',
        subject: _subject,
        topic: topicLabel.isNotEmpty ? topicLabel : _subject,
        studentName: user.displayName,
      );
      final sid = (res['sessionId'] ?? '').toString();
      if (sid.isEmpty || !mounted) return;
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => GuidedTutorSessionScreen(
            sessionId: sid,
            subject: _subject,
            topic: topicLabel.isNotEmpty ? topicLabel : _subject,
            level: _examType ?? 'Exam Prep',
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not launch AI Tutor: $e')),
        );
      }
    }
  }

  void _retakeMissedQuestions() {
    final missed = _answers
        .where((a) {
          final fb = a['ai_feedback'] as Map<String, dynamic>?;
          return a['isCorrect'] == false || (fb != null && fb['is_correct'] != true);
        })
        .map((a) => <String, dynamic>{
              'question': a['question'] ?? a['q'] ?? a['prompt'] ?? '',
              'options': a['options'],
              'passage': a['passage'],
              'instruction': a['instruction'],
              'image_url': a['image_url'],
              'type': a['type'] ?? _questionType ?? 'MCQ',
              'topic': a['topic'] ?? _subject,
            })
        .where((q) => q['question'].toString().trim().isNotEmpty)
        .toList();

    if (missed.isEmpty) return;
    Navigator.pushNamed(
      context,
      AppRoutes.examPrepQuestion,
      arguments: {
        'exam': _examType ?? 'Missed Drill',
        'subject': _subject,
        'questionCount': missed.length,
        'mode': 'Practice',
        'questionType': _questionType ?? 'MCQ',
        'questions': missed,
      },
    );
  }

  /// Check if this is a Standard Exam Theory session
  bool get _isStandardTheory {
    return _examType != null &&
        ExamConstants.isStandardExam(_examType) &&
        _questionType?.toUpperCase() == 'THEORY';
  }

  /// Check if this exam session has any answers pending AI evaluation (null isCorrect)
  bool get _hasPendingEvaluation {
    return _answers.any((a) => a['isCorrect'] == null && a['student_answer'] != null);
  }

  Future<void> _evaluateBatchAnswers() async {
    if (_evaluating || _answers.isEmpty) return;
    setState(() {
      _evaluating = true;
      _evalProgress = 0.0;
    });

    try {
      final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
      final sessionId = _sessionId ?? '';

      if (_isStandardTheory) {
        // Use the new Cloud Function for comprehensive grading
        final result = await _ai.evaluateTheoryExam(
          sessionId: sessionId,
          uid: uid,
          answers: _answers,
          subject: _subject,
          examType: _examType,
        );

        if (result.isNotEmpty && result['questions'] != null) {
          setState(() {
            _theoryEvaluation = result;
            _evaluating = false;
            _evaluationComplete = true;
          });

          // Save evaluation result AND persist weaknesses/strengths to analysis_result
          // so they appear in the Learning Gap page
          if (sessionId.isNotEmpty && uid.isNotEmpty) {
            await _service.saveSessionData(
              sessionId: sessionId,
              uid: uid,
              answers: _answers,
            );

            // Merge theory evaluation weaknesses into analysis_result
            final theoryWeaknesses = (result['weaknesses'] as List?) ?? [];
            final theoryStrengths = (result['strengths'] as List?) ?? [];
            if (theoryWeaknesses.isNotEmpty || theoryStrengths.isNotEmpty) {
              final existingAnalysis = _analysis ?? {};
              final mergedAnalysis = {
                ...existingAnalysis,
                'weaknesses': [
                  ...(existingAnalysis['weaknesses'] as List? ?? []),
                  ...theoryWeaknesses.where(
                    (w) => !(existingAnalysis['weaknesses'] as List? ?? [])
                        .map((e) => e.toString().toLowerCase())
                        .contains(w.toString().toLowerCase()),
                  ),
                ],
                'strengths': [
                  ...(existingAnalysis['strengths'] as List? ?? []),
                  ...theoryStrengths.where(
                    (s) => !(existingAnalysis['strengths'] as List? ?? [])
                        .map((e) => e.toString().toLowerCase())
                        .contains(s.toString().toLowerCase()),
                  ),
                ],
              };
              await _service.saveAnalysisResult(
                sessionId: sessionId,
                uid: uid,
                analysis: mergedAnalysis,
              );
              debugPrint(
                '[Summary] Saved theory weaknesses to analysis_result: ${theoryWeaknesses.length} items',
              );
            }
          }
          return;
        }
      }

      // Evaluate MCQ exam-mode answers via Group-Aware Context Batch Evaluator first
      final pendingIndices = <int>[];
      for (int i = 0; i < _answers.length; i++) {
        final ans = _answers[i];
        if (ans['isCorrect'] != null && ans['ai_feedback'] != null) continue;
        final qText = ans['question']?.toString() ?? '';
        final sAnswer = ans['student_answer']?.toString() ?? '';
        if (qText.isEmpty || sAnswer.isEmpty) continue;
        pendingIndices.add(i);
      }

      int gradedCount = 0;
      bool batchSucceeded = false;

      // Primary path: single context-grouped call that preserves diagram/table/passage chains
      if (pendingIndices.isNotEmpty) {
        try {
          final batchItems = pendingIndices.map((idx) {
            final ans = _answers[idx];
            final opts = (ans['options'] as List<dynamic>?)
                    ?.map((e) => e.toString())
                    .toList() ??
                const <String>[];
            return <String, dynamic>{
              'id': (ans['id'] ?? 'ans_$idx').toString(),
              if (ans['id'] != null) 'firestoreDocId': ans['id'].toString(),
              'subject': _subject,
              'questionNumber': ans['question_number'] ?? (idx + 1),
              'question': ans['question']?.toString() ?? '',
              'options': opts,
              'studentAnswer': ans['student_answer']?.toString() ?? '',
              if (ans['correct_option'] != null)
                'correctAnswer': ans['correct_option'].toString(),
              if (ans['instruction'] != null)
                'instruction': ans['instruction'].toString(),
              if (ans['passage'] != null) 'passage': ans['passage'].toString(),
              if (ans['image_url'] != null) 'mediaUrl': ans['image_url'].toString(),
              if (ans['stimulus_id'] != null)
                'stimulusId': ans['stimulus_id'].toString(),
              if (ans['stimulus_type'] != null)
                'stimulusType': ans['stimulus_type'].toString(),
              if (ans['stimulus_title'] != null)
                'stimulusTitle': ans['stimulus_title'].toString(),
              if (ans['preceding_chain'] != null)
                'precedingChain': ans['preceding_chain'],
            };
          }).toList();

          final batchRes = await _ai.evaluateExamBatch(
            examType: _examType ?? _mode,
            subject: _subject,
            items: batchItems,
            persistCache: true,
          );
          final resultsList = (batchRes['results'] as List?) ?? [];
          if (resultsList.isNotEmpty) {
            for (int k = 0; k < pendingIndices.length && k < resultsList.length; k++) {
              final ansIdx = pendingIndices[k];
              final r = Map<String, dynamic>.from(resultsList[k] as Map);
              final isCorr = r['isCorrect'] == true;
              final expl = (r['explanation'] ?? '').toString();
              final corrLetter = (r['correctAnswer'] ?? '').toString();
              _answers[ansIdx]['isCorrect'] = isCorr;
              if (corrLetter.isNotEmpty) {
                _answers[ansIdx]['correct_option'] = corrLetter;
              }
              _answers[ansIdx]['ai_feedback'] = {
                'is_correct': isCorr,
                'explanation': expl,
                'improvement': isCorr ? '' : 'Review the explanation above.',
              };
              gradedCount++;
            }
            batchSucceeded = true;
            if (mounted) {
              setState(() => _evalProgress = 1.0);
            }
          }
        } catch (batchErr) {
          debugPrint('[Summary] Context batch grader fallback to per-item: $batchErr');
        }
      }

      const batchSize = 5;
      for (int b = 0; !batchSucceeded && b < pendingIndices.length; b += batchSize) {
        final currentBatch = pendingIndices.skip(b).take(batchSize).toList();
        await Future.wait(
          currentBatch.map((index) async {
            final ans = _answers[index];
            final qText = ans['question']?.toString() ?? '';
            final sAnswer = ans['student_answer']?.toString() ?? '';
            final passage = ans['passage']?.toString();
            final imageUrl = ans['image_url']?.toString();
            final instructionText = ans['instruction']?.toString() ?? '';
            String contextQ = qText;

            if (ans['sub_questions'] != null) {
              final subs = (ans['sub_questions'] as List);
              final subContext = subs
                  .map((s) => "${s['label'] ?? ''}: ${s['text'] ?? ''}")
                  .join('\n');
              contextQ = "$contextQ\n\nReference Sub-Questions:\n$subContext";
              if (ans['question_part'] != null) {
                contextQ = "Focus on Part ${ans['question_part']}\n$contextQ";
              }
            }

            final optionsList =
                (ans['options'] as List<dynamic>?)?.cast<String>() ??
                const <String>[];

            try {
              final feedback = await _ai.evaluateAnswer(
                uid: uid,
                sessionId: sessionId,
                question: contextQ,
                options: optionsList,
                correctOption: ans['correct_option']?.toString(),
                studentAnswer: sAnswer,
                subject: _subject,
                examType: _examType ?? _mode,
                passage: passage,
                instruction: instructionText.isNotEmpty ? instructionText : null,
                imageUrl: imageUrl,
                precedingChain: ans['preceding_chain'] as List<dynamic>?,
              );

              if (feedback.isNotEmpty) {
                ans['ai_feedback'] = feedback;
                ans['isCorrect'] =
                    (feedback['is_correct'] == true ||
                        feedback['isCorrect'] == true);
                gradedCount++;
              }
            } catch (err) {
              debugPrint('[Summary] Question $index evaluation error: $err');
            }
          }),
        );

        if (mounted && pendingIndices.isNotEmpty) {
          setState(() {
            _evalProgress = (b + currentBatch.length) / pendingIndices.length;
          });
        }
      }

      if (gradedCount > 0 && sessionId.isNotEmpty && uid.isNotEmpty) {
        await _service.saveSessionData(
          sessionId: sessionId,
          uid: uid,
          answers: _answers,
        );
        await _runAnalysis();
      }
    } catch (e) {
      debugPrint('Error evaluating answers: $e');
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error grading answers: $e')));
    } finally {
      if (mounted) {
        setState(() {
          _evaluating = false;
          _evaluationComplete = true;
        });
      }
    }
  }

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
    _questionCount =
        args?['questionCount'] as int? ?? args?['total'] as int? ?? 10;

    // Check if this is a weakness test
    _isWeaknessTest = args?['mode'] == 'weakness_test';
    _weaknessTestTopic = args?['topic'] as String?;
    _weaknessTestSubject = args?['subject'] as String?;

    // Check if this is a syllabus mock test
    _syllabusId = args?['syllabusId'] as String?;
    _topicId = args?['topicId'] as String?;
    _syllabusTopic = args?['topic'] as String?;
    final objsRaw = args?['topicObjectives'] as List?;
    _syllabusObjectives = objsRaw?.map((e) => e.toString()).toList();
    _passMarkPercentage = args?['passMarkPercentage'] as int? ?? 70;

    final rawAnswers = (args?['answers'] as List?) ?? const [];
    debugPrint('[Summary] raw answers from args length: ${rawAnswers.length}');
    debugPrint(
      '[Summary] examType: $_examType, year: $_year, questionType: $_questionType',
    );
    _answers = List<Map<String, dynamic>>.from(
      rawAnswers.map((e) => Map<String, dynamic>.from((e as Map))),
    );
    debugPrint('[Summary] mapped answers length: ${_answers.length}');
    debugPrint(
      '[Summary] _isStandardTheory check: examType=$_examType, questionType=$_questionType',
    );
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
        if (data != null) {
          final raw = (data['answers'] as List?) ?? const [];
          final loaded = raw
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          if (loaded.isNotEmpty) {
            _answers = loaded;
            debugPrint(
              '[Summary] loaded answers from firestore by sessionId: ${_answers.length}',
            );
          }
          if (data['theory_evaluation'] != null) {
            _theoryEvaluation = Map<String, dynamic>.from(
              data['theory_evaluation'] as Map,
            );
            _evaluationComplete = true;
            debugPrint('[Summary] Loaded theory evaluation from Firestore');
          }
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
            }
            if (latest['theory_evaluation'] != null) {
              _theoryEvaluation = Map<String, dynamic>.from(
                latest['theory_evaluation'] as Map,
              );
              _evaluationComplete = true;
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

    // Auto-trigger evaluation for Standard Theory exams
    if (_isStandardTheory && _theoryEvaluation == null && _answers.isNotEmpty) {
      debugPrint('[Summary] Auto-triggering evaluation for Standard Theory');
      _evaluateBatchAnswers();
    }
    // Auto-trigger batch AI evaluation for Exam mode MCQ answers (deferred from question page)
    else if (!_isStandardTheory && _hasPendingEvaluation) {
      debugPrint('[Summary] Auto-triggering batch evaluation for pending MCQ answers (exam mode)');
      _evaluateBatchAnswers();
    }
  }

  Future<void> _runAnalysis() async {
    final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
    final sessionId = _sessionId ?? '';

    // Calculate local score if not passed
    final args =
        ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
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
    final currentScore =
        passedScore ?? qa.where((q) => q['is_correct'] == true).length;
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
1. Analyze the incorrect answers to identify specific weak topics (be descriptive, e.g. "Understanding of oxidation numbers in compounds" not just "Chemistry").
2. Identify strong topics based on correct answers.
3. Give improvement tips.
4. Suggest what to study next.

Return JSON:
{
  "score": $currentScore,
  "total": $currentTotal,
  "details": [],
  "strengths": ["specific topic description as string", ...],
  "weaknesses": ["specific topic description as string", ...],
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
        debugPrint(
          '[Summary] Saving analysis_result with ${(res['weaknesses'] as List?)?.length ?? 0} weaknesses',
        );
        await _service
            .saveAnalysisResult(sessionId: sessionId, uid: uid, analysis: res)
            .timeout(const Duration(seconds: 15));
        debugPrint('[Summary] analysis_result saved successfully');
      } on TimeoutException {
        debugPrint('[Summary] Timeout saving analysis_result');
        _networkError =
            'Unable to connect, Please check your connection and try again';
      } catch (e) {
        debugPrint('[Summary] Error saving analysis_result: $e');
        _networkError =
            'Unable to connect, Please check your connection and try again';
      }
    }
    if (mounted) setState(() => _analysis = res);

    // Track weakness resolution if this is a weakness test
    if (_isWeaknessTest &&
        _weaknessTestTopic != null &&
        _weaknessTestSubject != null) {
      final score = currentScore / currentTotal;
      debugPrint(
        '[Summary] Weakness test - topic: $_weaknessTestTopic, score: ${(score * 100).toInt()}%',
      );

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

    // Track syllabus topic mastery if this is a syllabus mock exam
    if (_syllabusId != null && _topicId != null && !_syllabusStatusUpdated) {
      _syllabusStatusUpdated = true;
      final scoreRatio = currentTotal > 0 ? (currentScore / currentTotal) : 0.0;
      final pct = (scoreRatio * 100).round();
      _topicScorePercentage = pct;
      final passMark = _passMarkPercentage ?? 70;
      _topicPassed = pct >= passMark;
      final newStatus = _topicPassed ? TopicStatus.mastered : TopicStatus.needsRevision;

      debugPrint('[Summary] Syllabus mock test - topic: $_topicId, score: $pct%, passed: $_topicPassed');

      try {
        await SyllabusService().updateTopicStatus(
          userId: uid,
          syllabusId: _syllabusId!,
          topicId: _topicId!,
          newStatus: newStatus,
          mockScore: pct,
        );
        debugPrint('[Summary] Updated syllabus topic status to $newStatus');
      } catch (e) {
        debugPrint('[Summary] Failed to update syllabus topic status: $e');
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
    final args =
        ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    final passedScore = args?['score'] as int?;
    final passedTotal = args?['total'] as int?;

    debugPrint(
      '[Summary BUILD] passedScore=$passedScore, passedTotal=$passedTotal',
    );
    debugPrint('[Summary BUILD] _answers.length=${_answers.length}');

    // Debug each answer
    for (var i = 0; i < _answers.length; i++) {
      final a = _answers[i];
      debugPrint(
        '[Summary BUILD] Answer $i: isCorrect=${a['isCorrect']}, student=${a['student_answer']}, correct=${a['correct_option']}',
      );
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

    final scoreCount =
        passedScore ?? (_analysis?['score'] as int?) ?? localCorrect;
    final totalCount =
        passedTotal ?? (_analysis?['total'] as int?) ?? answeredCount;

    debugPrint(
      '[Summary BUILD] localCorrect=$localCorrect, scoreCount=$scoreCount, totalCount=$totalCount',
    );
    debugPrint(
      '[Summary] answered=$answeredCount localScore=$localCorrect finalScore=$scoreCount',
    );
    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Session Summary'),
        centerTitle: true,
        automaticallyImplyLeading: false,
        leading: _syllabusId != null
            ? IconButton(
                icon: const Icon(Icons.arrow_back),
                tooltip: 'Return to Roadmap',
                onPressed: () {
                  Navigator.pop(context, {
                    'scorePercentage': _topicScorePercentage,
                    'passed': _topicPassed,
                    'topicId': _topicId,
                  });
                },
              )
            : null,
        actions: [
          IconButton(
            tooltip: 'Export PDF',
            icon: const Icon(Icons.picture_as_pdf),
            onPressed: _exportPdf,
          ),
        ],
      ),
      body: WillPopScope(
        onWillPop: () async {
          if (_syllabusId != null) {
            Navigator.pop(context, {
              'scorePercentage': _topicScorePercentage,
              'passed': _topicPassed,
              'topicId': _topicId,
            });
            return false;
          }
          Navigator.pushNamedAndRemoveUntil(
            context,
            AppRoutes.examPrepIntro,
            (route) => false,
          );
          return false;
        },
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
                  // Only show old Score/Answered card for non-Standard Theory
                  if (!_isStandardTheory)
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
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  '${(_analysis!['score'] ?? scoreCount)}/${(_analysis!['total'] ?? totalCount)}',
                                  style: Theme.of(context)
                                      .textTheme
                                      .headlineSmall
                                      ?.copyWith(fontWeight: FontWeight.bold),
                                ),
                              ],
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  'Answered',
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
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
                  if (!_isStandardTheory) const SizedBox(height: 16),
                  if (_syllabusId != null) ...[
                    _buildSyllabusMasteryCard(context),
                    const SizedBox(height: 16),
                  ],

                  // BATCH EVALUATION UI
                  if (_evaluating)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          children: [
                            const CircularProgressIndicator(),
                            const SizedBox(height: 16),
                            Text(
                              _isStandardTheory
                                  ? 'Grading your answers with AI...'
                                  : 'Evaluating your answers with AI...',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              _isStandardTheory
                                  ? 'This may take a moment. We\'re analyzing each answer in detail.'
                                  : 'Evaluating multiple-choice responses in parallel.',
                              textAlign: TextAlign.center,
                              style: const TextStyle(color: Colors.grey),
                            ),
                            if (_evalProgress > 0) ...[
                              const SizedBox(height: 16),
                              LinearProgressIndicator(value: _evalProgress),
                              const SizedBox(height: 6),
                              Text(
                                '${(_evalProgress * 100).toInt()}% completed',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Colors.grey,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    )
                  else if (!_isStandardTheory &&
                      _answers.any(
                        (a) =>
                            a['ai_feedback'] == null &&
                            (a['isCorrect'] == null ||
                                a['isCorrect'] == false) &&
                            _questionType != 'MCQ',
                      ) &&
                      _theoryEvaluation == null)
                    // Check if we have ungraded theory (Non-Standard only)
                    Card(
                      color: Theme.of(context).colorScheme.primaryContainer,
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          children: [
                            Text(
                              "You have ungraded theory questions.",
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                color: Theme.of(
                                  context,
                                ).colorScheme.onPrimaryContainer,
                              ),
                            ),
                            const SizedBox(height: 8),
                            FilledButton.icon(
                              onPressed: _evaluateBatchAnswers,
                              icon: const Icon(Icons.menu_book_rounded),
                              label: const Text("Evaluate My Answers"),
                            ),
                          ],
                        ),
                      ),
                    ),

                  const SizedBox(height: 16),

                  // STANDARD THEORY EVALUATION RESULTS
                  if (_theoryEvaluation != null) ...[
                    // Overall Score Card (Percentage)
                    Card(
                      elevation: 4,
                      color: Theme.of(context).colorScheme.primaryContainer,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          children: [
                            Text(
                              'Overall Score',
                              style: Theme.of(context).textTheme.titleMedium
                                  ?.copyWith(
                                    color: Theme.of(
                                      context,
                                    ).colorScheme.onPrimaryContainer,
                                  ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              '${_theoryEvaluation!['percentage'] ?? 0}%',
                              style: Theme.of(context).textTheme.displaySmall
                                  ?.copyWith(
                                    fontWeight: FontWeight.bold,
                                    color: Theme.of(
                                      context,
                                    ).colorScheme.onPrimaryContainer,
                                  ),
                            ),
                            Text(
                              '${_theoryEvaluation!['total_score'] ?? 0} / ${_theoryEvaluation!['max_total'] ?? 100}',
                              style: Theme.of(context).textTheme.bodyLarge
                                  ?.copyWith(
                                    color: Theme.of(context)
                                        .colorScheme
                                        .onPrimaryContainer
                                        .withOpacity(0.7),
                                  ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Overall Feedback
                    if (_theoryEvaluation!['overall_feedback'] != null)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'AI Feedback',
                                style: Theme.of(context).textTheme.titleMedium
                                    ?.copyWith(fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 8),
                              MarkdownBody(
                                data: _theoryEvaluation!['overall_feedback']
                                    .toString(),
                              ),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 16),

                    // Per-Question Breakdown
                    Text(
                      'Question Breakdown',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    ...((_theoryEvaluation!['questions'] as List?) ?? []).map((
                      q,
                    ) {
                      final qMap = q as Map<String, dynamic>;
                      final questionIndex = qMap['question_index'] ?? 0;
                      final score = qMap['score'] ?? 0;
                      final maxScore = qMap['max_score'] ?? 5;
                      final correctPoints =
                          (qMap['correct_points'] as List?) ?? [];
                      final incorrectPoints =
                          (qMap['incorrect_points'] as List?) ?? [];
                      final feedback = qMap['feedback']?.toString() ?? '';

                      final questionText = questionIndex < _answers.length
                          ? _answers[questionIndex]['question']?.toString() ??
                                'Question ${questionIndex + 1}'
                          : 'Question ${questionIndex + 1}';

                      return Card(
                        margin: const EdgeInsets.symmetric(vertical: 6),
                        child: ExpansionTile(
                          title: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: score >= maxScore * 0.7
                                      ? Colors.green
                                      : (score >= maxScore * 0.4
                                            ? Color(0xFF005A9C)
                                            : Colors.red),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  '$score/$maxScore',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  'Q${questionIndex + 1}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          subtitle: Text(
                            questionText.length > 60
                                ? '${questionText.substring(0, 60)}...'
                                : questionText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          children: [
                            Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  if (correctPoints.isNotEmpty) ...[
                                    Row(
                                      children: [
                                        const Icon(
                                          Icons.check_circle,
                                          color: Colors.green,
                                          size: 18,
                                        ),
                                        const SizedBox(width: 8),
                                        Text(
                                          'Correct Points',
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            color: Colors.green[700],
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    ...correctPoints.map(
                                      (p) => Padding(
                                        padding: const EdgeInsets.only(
                                          left: 26,
                                          bottom: 4,
                                        ),
                                        child: Text(
                                          '• $p',
                                          style: const TextStyle(
                                            color: Colors.green,
                                          ),
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 12),
                                  ],
                                  if (incorrectPoints.isNotEmpty) ...[
                                    Row(
                                      children: [
                                        const Icon(
                                          Icons.cancel,
                                          color: Colors.red,
                                          size: 18,
                                        ),
                                        const SizedBox(width: 8),
                                        Text(
                                          'Needs Improvement',
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            color: Colors.red[700],
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 4),
                                    ...incorrectPoints.map(
                                      (p) => Padding(
                                        padding: const EdgeInsets.only(
                                          left: 26,
                                          bottom: 4,
                                        ),
                                        child: Text(
                                          '• $p',
                                          style: const TextStyle(
                                            color: Colors.red,
                                          ),
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 12),
                                  ],
                                  if (feedback.isNotEmpty) ...[
                                    const Divider(),
                                    const SizedBox(height: 8),
                                    MarkdownBody(data: feedback),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                    const SizedBox(height: 16),

                    // Weaknesses Section
                    if ((_theoryEvaluation!['weaknesses'] as List?)
                            ?.isNotEmpty ??
                        false)
                      Card(
                        color: Colors.red.withOpacity(0.1),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Icon(
                                    Icons.warning_amber_rounded,
                                    color: Colors.red[700],
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    'Areas to Improve',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium
                                        ?.copyWith(
                                          fontWeight: FontWeight.bold,
                                          color: Colors.red[700],
                                        ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              ...((_theoryEvaluation!['weaknesses'] as List?) ??
                                      [])
                                  .map(
                                    (w) => Padding(
                                      padding: const EdgeInsets.only(
                                        left: 32,
                                        bottom: 4,
                                      ),
                                      child: Text('• $w'),
                                    ),
                                  ),
                            ],
                          ),
                        ),
                      ),
                  ],

                  const SizedBox(height: 16),

                  // DETAILED REVIEW SECTION
                  if (_answers.any((a) => a['ai_feedback'] != null))
                    ExpansionTile(
                      title: const Text(
                        "Detailed Answer Review",
                        style: TextStyle(fontWeight: FontWeight.bold),
                      ),
                      initiallyExpanded: _evaluationComplete,
                      children: [
                        // Filter chips + Retake Missed CTA
                        Padding(
                          padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
                          child: Row(
                            children: [
                              for (final f in const [
                                ('all', 'All'),
                                ('missed', 'Missed'),
                                ('correct', 'Correct'),
                              ])
                                Padding(
                                  padding: const EdgeInsets.only(right: 6),
                                  child: ChoiceChip(
                                    visualDensity: VisualDensity.compact,
                                    label: Text(f.$2),
                                    selected: _reviewFilter == f.$1,
                                    onSelected: (_) =>
                                        setState(() => _reviewFilter = f.$1),
                                  ),
                                ),
                              const Spacer(),
                              if (_answers.any((a) =>
                                  a['isCorrect'] == false ||
                                  ((a['ai_feedback'] as Map?)?['is_correct'] ==
                                      false)))
                                TextButton.icon(
                                  onPressed: _retakeMissedQuestions,
                                  icon: const Icon(Icons.replay_rounded, size: 16),
                                  label: const Text('Retake Missed'),
                                ),
                            ],
                          ),
                        ),
                        ..._answers.where((ans) {
                          final fb = ans['ai_feedback'] as Map<String, dynamic>?;
                          if (fb == null) return false;
                          final ok = fb['is_correct'] == true;
                          if (_reviewFilter == 'missed') return !ok;
                          if (_reviewFilter == 'correct') return ok;
                          return true;
                        }).map((ans) {
                        final feedback =
                            ans['ai_feedback'] as Map<String, dynamic>?;
                        if (feedback == null) return const SizedBox.shrink();

                        final isCorrect = feedback['is_correct'] == true;
                        final explanation = feedback['explanation'] ?? '';
                        final improvement = feedback['improvement'];
                        final topicTag =
                            (ans['topic'] ?? _subject).toString().trim();

                        return Card(
                          margin: const EdgeInsets.symmetric(
                            vertical: 8,
                            horizontal: 4,
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  "Question:",
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 12,
                                  ),
                                ),
                                MathMarkdownBody(
                                  data: () {
                                    final q =
                                        ans['question'] ??
                                        ans['q'] ??
                                        ans['prompt'] ??
                                        ans['questionText'];
                                    final text = q?.toString() ?? '';
                                    return (text.isEmpty || text == 'null')
                                        ? 'Question ${_answers.indexOf(ans) + 1}'
                                        : text;
                                  }(),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  "Your Answer:",
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 12,
                                  ),
                                ),
                                MathMarkdownBody(
                                  data: ans['student_answer'].toString(),
                                ),
                                const SizedBox(height: 8),
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: isCorrect
                                        ? Colors.green.withValues(alpha: 0.1)
                                        : Colors.red.withValues(alpha: 0.1),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(
                                      color: isCorrect
                                          ? Colors.green
                                          : Colors.red,
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(
                                            isCorrect
                                                ? Icons.check_circle
                                                : Icons.cancel,
                                            color: isCorrect
                                                ? Colors.green
                                                : Colors.red,
                                            size: 16,
                                          ),
                                          const SizedBox(width: 8),
                                          Text(
                                            isCorrect
                                                ? "Correct"
                                                : "Needs Improvement",
                                            style: TextStyle(
                                              fontWeight: FontWeight.bold,
                                              color: isCorrect
                                                  ? Colors.green
                                                  : Colors.red,
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      MathMarkdownBody(
                                        data: explanation.toString(),
                                      ),
                                      if (!isCorrect &&
                                          improvement != null) ...[
                                        const Divider(),
                                        const Text(
                                          "Improvement Tip:",
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            color: Color(0xFF005A9C),
                                          ),
                                        ),
                                        MathMarkdownBody(
                                          data: improvement.toString(),
                                        ),
                                      ],
                                      if (!isCorrect) ...[
                                        const SizedBox(height: 8),
                                        OutlinedButton.icon(
                                          onPressed: () =>
                                              _studyQuestionInTutor(topicTag),
                                          icon: const Icon(
                                            Icons.school_outlined,
                                            size: 16,
                                          ),
                                          label: Text(
                                            'Study "$topicTag" with AI Tutor',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }),
                      ],
                    ),

                  // OLD UI - Only show for non-Standard Theory sessions
                  if (!_isStandardTheory) ...[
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
                  ],
                  // Suggested Focus Areas - Also hide for Standard Theory
                  if (!_isStandardTheory) ...[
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
              // Save Missed Questions to Flashcards button
              if (_answers.any((a) => a['isCorrect'] == false)) ...[
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: _savingMissedFlashcards || _savedMissedFlashcards
                        ? null
                        : () async {
                            final uid =
                                FirebaseAuth.instance.currentUser?.uid ?? '';
                            if (uid.isEmpty) return;
                            final missed = _answers
                                .where((a) => a['isCorrect'] == false)
                                .map(
                                  (a) => <String, dynamic>{
                                    'question':
                                        a['question'] ??
                                        a['question_text'] ??
                                        '',
                                    'correctAnswer':
                                        a['correct_answer'] ??
                                        a['correct_option'] ??
                                        '',
                                    'explanation': a['explanation'] ?? '',
                                    'topic': a['topic'] ?? _subject,
                                  },
                                )
                                .toList();
                            setState(() => _savingMissedFlashcards = true);
                            try {
                              await _ai.saveMissedQuestionsToFlashcards(
                                uid: uid,
                                subject: _subject,
                                examLabel: '${_examType ?? 'Exam'} $_subject',
                                missedItems: missed,
                              );
                              if (mounted) {
                                setState(() => _savedMissedFlashcards = true);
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
                                  SnackBar(
                                    content: Text(
                                      'Could not save flashcards: $e',
                                    ),
                                  ),
                                );
                              }
                            } finally {
                              if (mounted) {
                                setState(() => _savingMissedFlashcards = false);
                              }
                            }
                          },
                    icon: Icon(
                      _savedMissedFlashcards
                          ? Icons.check_circle
                          : Icons.bookmark_add_outlined,
                    ),
                    label: Text(
                      _savedMissedFlashcards
                          ? 'Saved Missed to Flashcards'
                          : 'Save Missed to Flashcards',
                    ),
                  ),
                ),
                const SizedBox(height: 8),
              ],
              // Practice Again button (only show if questions available)
              if (_sessionId != null)
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () {
                      // Debug logging
                      debugPrint(
                        '[PracticeAgain] _examType: $_examType, _subject: $_subject, _year: $_year',
                      );

                      // Check if this is a standard exam type
                      final standardExams = [
                        'WAEC',
                        'JAMB',
                        'NECO',
                        'GCE',
                        'NABTEB',
                      ];
                      final isStandardExam =
                          _examType != null &&
                          standardExams.any(
                            (e) => _examType!.toUpperCase().contains(e),
                          );

                      debugPrint(
                        '[PracticeAgain] isStandardExam: $isStandardExam',
                      );

                      if (isStandardExam) {
                        // Navigate to Session Setup page with pre-filled values
                        debugPrint(
                          '[PracticeAgain] Navigating to Session Setup with examType: $_examType, subject: $_subject',
                        );
                        Navigator.pushNamed(
                          context,
                          AppRoutes.examPrepSessionSetup,
                          arguments: {'exam': _examType, 'subject': _subject},
                        );
                      } else {
                        // Show custom practice sheet for non-standard exams
                        debugPrint(
                          '[PracticeAgain] Showing custom practice sheet',
                        );
                        _showPracticeAgainSheet(context);
                      }
                    },
                    icon: const Icon(Icons.refresh),
                    label: const Text('Practice Again'),
                  ),
                ),
              if (_sessionId != null) const SizedBox(height: 12),
              // Back to ExamPrep / Return to Roadmap button
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    if (_syllabusId != null) {
                      Navigator.pop(context, {
                        'scorePercentage': _topicScorePercentage,
                        'passed': _topicPassed,
                        'topicId': _topicId,
                      });
                      return;
                    }
                    Navigator.pushNamedAndRemoveUntil(
                      context,
                      AppRoutes.examPrepIntro,
                      (route) => false,
                    );
                  },
                  child: Text(_syllabusId != null ? 'Return to Syllabus Roadmap' : 'Back to ExamPrep'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSyllabusMasteryCard(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final passMark = _passMarkPercentage ?? 70;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _topicPassed
            ? (isDark ? const Color(0xFF064E3B) : const Color(0xFFECFDF5))
            : (isDark ? const Color(0xFF78350F) : const Color(0xFFFFFBEB)),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: _topicPassed
              ? (isDark ? const Color(0xFF059669) : const Color(0xFFA7F3D0))
              : (isDark ? const Color(0xFFD97706) : const Color(0xFFFDE68A)),
          width: 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: _topicPassed
                      ? Colors.green.withAlpha(40)
                      : Color(0xFF005A9C).withAlpha(40),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  _topicPassed ? Icons.emoji_events_rounded : Icons.lightbulb_rounded,
                  color: _topicPassed ? Colors.green.shade600 : Color(0xFF005A9C),
                  size: 24,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _topicPassed ? '🎉 Topic Mastered!' : '⚠️ Needs Revision',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: _topicPassed
                            ? (isDark ? Colors.green.shade300 : const Color(0xFF065F46))
                            : (isDark ? Color(0xFF005A9C) : const Color(0xFF92400E)),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Score: $_topicScorePercentage% • Pass Mark: $passMark%',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: isDark ? const Color(0xFFCBD5E1) : const Color(0xFF475569),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            _topicPassed
                ? 'Outstanding work! You have satisfied the mastery standard for "${_syllabusTopic ?? 'this topic'}". The next topic in your journey is now unlocked.'
                : 'Your score was below the $passMark% mastery standard. Take a quick moment to review your missed concepts with the AI Tutor before re-attempting.',
            style: TextStyle(
              fontSize: 13,
              height: 1.4,
              color: isDark ? const Color(0xFFE2E8F0) : const Color(0xFF334155),
            ),
          ),
          const SizedBox(height: 14),
          if (!_topicPassed) ...[
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: () => _openAITutorForMistakes(context),
                icon: const Icon(Icons.psychology_rounded, size: 20),
                label: const Text('Ask AI Tutor to Explain My Mistakes'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0A66C2),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
              ),
            ),
            const SizedBox(height: 8),
          ],
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () {
                Navigator.pop(context, {
                  'scorePercentage': _topicScorePercentage,
                  'passed': _topicPassed,
                  'topicId': _topicId,
                });
              },
              icon: Icon(_topicPassed ? Icons.rocket_launch_rounded : Icons.alt_route_rounded, size: 18),
              label: Text(_topicPassed ? 'Continue Learning Journey 🚀' : 'Return to Roadmap'),
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _openAITutorForMistakes(BuildContext context) {
    final missed = _answers.where((a) => a['isCorrect'] == false).take(3).toList();
    final buffer = StringBuffer();
    buffer.writeln('I just took my topic mock test on "${_syllabusTopic ?? _subject}" and scored $_topicScorePercentage%.');
    if (missed.isNotEmpty) {
      buffer.writeln('I missed the following questions:');
      for (int i = 0; i < missed.length; i++) {
        final m = missed[i];
        final q = m['question'] ?? m['question_text'] ?? '';
        final sAns = m['student_answer'] ?? m['selected_option'] ?? 'None';
        final cAns = m['correct_answer'] ?? m['correct_option'] ?? '';
        buffer.writeln('\n[Question ${i + 1}]: $q');
        buffer.writeln('My Answer: $sAns');
        if (cAns.isNotEmpty) buffer.writeln('Correct Answer: $cAns');
      }
    }
    buffer.writeln('\nPlease explain the key concepts I missed, why the correct answers are right, and how to avoid these mistakes.');

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => AITutorChatPage(
          sessionId: 'syllabus_${_syllabusId}_${_topicId}',
          subject: _subject,
          level: 'Exam Prep',
          topic: _syllabusTopic ?? _subject,
          examType: _examType,
          syllabusObjectives: _syllabusObjectives,
          source: 'syllabus',
          initialStudyContext: buffer.toString(),
        ),
      ),
    );
  }

  void _showPracticeAgainSheet(BuildContext pageContext) async {
    // Determine if this is a standard exam (WAEC, JAMB, NECO, etc.) or custom practice
    final standardExams = ['WAEC', 'JAMB', 'NECO', 'GCE', 'NABTEB'];
    final isStandardExam =
        _examType != null &&
        standardExams.any((e) => _examType!.toUpperCase().contains(e));

    debugPrint(
      '[PracticeAgain] isStandardExam: $isStandardExam, examType: $_examType, year: $_year',
    );

    String qType = _questionType ?? 'MCQ';
    int getMaxForType(String type) => type == 'MCQ' ? 20 : 10;
    int maxQuestionCount = getMaxForType(qType);
    final int defaultCount =
        (_questionCount > 0 && _questionCount <= maxQuestionCount)
        ? _questionCount
        : 5;

    double sliderVal = defaultCount.toDouble();
    final textController = TextEditingController(
      text: sliderVal.round().toString(),
    );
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
            void updateType(String newType) {
              setSheet(() {
                qType = newType;
                maxQuestionCount = getMaxForType(qType);
                if (sliderVal > maxQuestionCount) {
                  sliderVal = maxQuestionCount.toDouble();
                  textController.text = maxQuestionCount.toString();
                }
              });
            }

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
                        style: Theme.of(pageContext).textTheme.bodySmall
                            ?.copyWith(color: Theme.of(pageContext).hintColor),
                      )
                    else
                      Text(
                        'Practice: $_subject',
                        style: Theme.of(pageContext).textTheme.bodySmall
                            ?.copyWith(color: Theme.of(pageContext).hintColor),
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
                      onChanged: isLoading
                          ? null
                          : (v) => updateType(v ?? 'MCQ'),
                    ),
                    RadioListTile<String>(
                      title: const Text('Theory / Open Answer'),
                      value: 'Theory',
                      groupValue: qType,
                      onChanged: isLoading
                          ? null
                          : (v) => updateType(v ?? 'Theory'),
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
                              thumbShape: const RoundSliderThumbShape(
                                enabledThumbRadius: 12,
                              ),
                              overlayShape: const RoundSliderOverlayShape(
                                overlayRadius: 24,
                              ),
                            ),
                            child: Slider(
                              value: sliderVal.clamp(1.0, maxQuestionCount.toDouble()),
                              min: 1,
                              max: maxQuestionCount.toDouble(),
                              divisions: (maxQuestionCount > 1 ? maxQuestionCount - 1 : 1),
                              label: sliderVal.round().toString(),
                              onChanged: isLoading
                                  ? null
                                  : (v) {
                                      setSheet(() {
                                        sliderVal = v;
                                        textController.text = v
                                            .round()
                                            .toString();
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
                            inputFormatters: [
                              FilteringTextInputFormatter.digitsOnly,
                            ],
                            textAlign: TextAlign.center,
                            enabled: !isLoading,
                            decoration: const InputDecoration(
                              border: OutlineInputBorder(),
                              contentPadding: EdgeInsets.symmetric(
                                vertical: 8,
                                horizontal: 4,
                              ),
                            ),
                            onChanged: (val) {
                              final n = int.tryParse(val);
                              if (n != null &&
                                  n >= 1 &&
                                  n <= maxQuestionCount) {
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
                        onPressed: isLoading
                            ? null
                            : () async {
                                debugPrint(
                                  '[PracticeAgain] Start button pressed',
                                );
                                setSheet(() => isLoading = true);

                                final questionCount = sliderVal.round();

                                try {
                                  if (isStandardExam) {
                                    // STANDARD EXAM: Fetch from database with same parameters
                                    debugPrint(
                                      '[PracticeAgain] Fetching $questionCount $qType questions for $_examType $_subject $_year',
                                    );

                                    final result = await _service
                                        .fetchExamQuestions(
                                          examType: _examType!,
                                          subject: _subject,
                                          year: _year,
                                          questionType: qType,
                                          limit: questionCount,
                                        );

                                    final questions =
                                        ((result['questions'] as List?) ??
                                                const [])
                                            .map(
                                              (q) => Map<String, dynamic>.from(
                                                q as Map,
                                              ),
                                            )
                                            .toList();

                                    debugPrint(
                                      '[PracticeAgain] Fetched ${questions.length} questions',
                                    );

                                    if (questions.isEmpty) {
                                      if (!mounted) return;
                                      setSheet(() => isLoading = false);
                                      ScaffoldMessenger.of(
                                        pageContext,
                                      ).showSnackBar(
                                        const SnackBar(
                                          content: Text(
                                            'No questions found. Try different settings.',
                                          ),
                                        ),
                                      );
                                      return;
                                    }

                                    // Close bottom sheet and navigate
                                    Navigator.pop(ctx);

                                    // Create new session
                                    final uid =
                                        FirebaseAuth.instance.currentUser?.uid;
                                    String? newSessionId;

                                    if (uid != null) {
                                      try {
                                        newSessionId = await _service
                                            .startSession(
                                              uid: uid,
                                              exam: _examType!,
                                              subject: _subject,
                                              year: _year,
                                              questionCount: questions.length,
                                              mode: _mode,
                                            )
                                            .timeout(
                                              const Duration(seconds: 3),
                                            );
                                      } catch (e) {
                                        debugPrint(
                                          '[PracticeAgain] Session creation error: $e',
                                        );
                                        newSessionId =
                                            'offline_${DateTime.now().millisecondsSinceEpoch}';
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
                                    final sessionData = await _service
                                        .getSession(sessionId: _sessionId!);
                                    final focusAreas = List<String>.from(
                                      (sessionData?['focus_areas'] as List?) ??
                                          const [],
                                    );
                                    final topics = focusAreas.isNotEmpty
                                        ? focusAreas.join(', ')
                                        : _subject;

                                    debugPrint(
                                      '[PracticeAgain] Generating $questionCount $qType questions for: $topics',
                                    );

                                    final result = await _ai
                                        .generateFocusQuestions(
                                          course: _subject,
                                          topics: topics,
                                          questionCount: questionCount,
                                          questionType: qType,
                                        );

                                    final generatedQuestions =
                                        ((result['questions'] as List?) ??
                                                const [])
                                            .map(
                                              (q) => Map<String, dynamic>.from(
                                                q as Map,
                                              ),
                                            )
                                            .toList();

                                    if (generatedQuestions.isEmpty) {
                                      if (!mounted) return;
                                      setSheet(() => isLoading = false);
                                      ScaffoldMessenger.of(
                                        pageContext,
                                      ).showSnackBar(
                                        const SnackBar(
                                          content: Text(
                                            'Failed to generate questions. Please try again.',
                                          ),
                                        ),
                                      );
                                      return;
                                    }

                                    Navigator.pop(ctx);

                                    final uid =
                                        FirebaseAuth.instance.currentUser?.uid;
                                    String? newSessionId;

                                    if (uid != null) {
                                      try {
                                        newSessionId = await _service
                                            .startSession(
                                              uid: uid,
                                              exam: _mode,
                                              subject: _subject,
                                              questionCount:
                                                  generatedQuestions.length,
                                            )
                                            .timeout(
                                              const Duration(seconds: 3),
                                            );

                                        if (!newSessionId.startsWith(
                                          'offline_',
                                        )) {
                                          await _service
                                              .saveSessionData(
                                                sessionId: newSessionId,
                                                uid: uid,
                                                questions: generatedQuestions,
                                                focusAreas: focusAreas,
                                                extra: {
                                                  'question_type': qType,
                                                  'retry_of': _sessionId,
                                                },
                                              )
                                              .timeout(
                                                const Duration(seconds: 3),
                                              );
                                        }
                                      } catch (e) {
                                        debugPrint('[PracticeAgain] Error: $e');
                                        newSessionId =
                                            'offline_${DateTime.now().millisecondsSinceEpoch}';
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
                                    ScaffoldMessenger.of(
                                      pageContext,
                                    ).showSnackBar(
                                      SnackBar(content: Text('Error: $e')),
                                    );
                                  }
                                }
                              },
                        child: isLoading
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : Text(
                                isStandardExam
                                    ? 'Start Practice'
                                    : 'Generate & Start',
                              ),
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
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Generating PDF...')));

    try {
      final doc = pw.Document();
      final scoreCount = _analysis?['score'] ?? 0;
      final totalCount = _analysis?['total'] ?? _answers.length;
      final percentage = totalCount > 0
          ? ((scoreCount / totalCount) * 100).toInt()
          : 0;

      final strengths =
          (_analysis?['strengths'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          [];
      final weaknesses =
          (_analysis?['weaknesses'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          [];

      doc.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(32),
          build: (context) {
            return [
              // Header
              pw.Header(
                level: 0,
                child: pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text(
                      'Akeko Exam Summary',
                      style: pw.TextStyle(
                        fontWeight: pw.FontWeight.bold,
                        fontSize: 18,
                      ),
                    ),
                    pw.Text(
                      'Date: ${DateTime.now().toString().split(" ")[0]}',
                      style: const pw.TextStyle(fontSize: 12),
                    ),
                  ],
                ),
              ),
              pw.SizedBox(height: 10),

              // Info Block
              pw.Container(
                padding: const pw.EdgeInsets.all(12),
                decoration: pw.BoxDecoration(
                  color: PdfColors.grey100,
                  borderRadius: pw.BorderRadius.circular(8),
                ),
                child: pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        pw.Text('Subject: $_subject'),
                        pw.Text('Mode: $_mode'),
                        if (_year != null) pw.Text('Year: $_year'),
                        if (_examType != null) pw.Text('Type: $_examType'),
                      ],
                    ),
                    pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.end,
                      children: [
                        pw.Text(
                          '$percentage%',
                          style: pw.TextStyle(
                            fontSize: 24,
                            fontWeight: pw.FontWeight.bold,
                            color: percentage >= 50
                                ? PdfColors.green700
                                : PdfColors.red700,
                          ),
                        ),
                        pw.Text('$scoreCount / $totalCount Correct'),
                      ],
                    ),
                  ],
                ),
              ),
              pw.SizedBox(height: 20),

              // Analysis
              if (strengths.isNotEmpty || weaknesses.isNotEmpty) ...[
                pw.Row(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    if (strengths.isNotEmpty)
                      pw.Expanded(
                        child: pw.Column(
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: [
                            pw.Text(
                              'Strengths',
                              style: pw.TextStyle(
                                fontWeight: pw.FontWeight.bold,
                                color: PdfColors.green700,
                              ),
                            ),
                            ...strengths.map(
                              (s) => pw.Bullet(
                                text: s,
                                style: const pw.TextStyle(fontSize: 12),
                              ),
                            ),
                          ],
                        ),
                      ),
                    if (weaknesses.isNotEmpty)
                      pw.Expanded(
                        child: pw.Column(
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: [
                            pw.Text(
                              'Weaknesses',
                              style: pw.TextStyle(
                                fontWeight: pw.FontWeight.bold,
                                color: PdfColors.red700,
                              ),
                            ),
                            ...weaknesses.map(
                              (s) => pw.Bullet(
                                text: s,
                                style: const pw.TextStyle(fontSize: 12),
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
                pw.SizedBox(height: 20),
              ],

              // Questions List
              pw.Text(
                'Detailed Review',
                style: pw.TextStyle(
                  fontSize: 16,
                  fontWeight: pw.FontWeight.bold,
                ),
              ),
              pw.Divider(),
              pw.SizedBox(height: 10),

              ..._answers.asMap().entries.map((entry) {
                final i = entry.key;
                final ans = entry.value;
                final questionText =
                    ans['question']?.toString() ?? 'Question ${i + 1}';
                final options = (ans['options'] as List?)
                    ?.map((e) => e.toString())
                    .toList();
                final studentAns = ans['student_answer']?.toString();
                final correctAns =
                    ans['correct_option']?.toString() ??
                    ans['answer']?.toString();

                // Determine correctness locally if not present (logic copied from build)
                bool isCorrect = ans['isCorrect'] == true;
                if (!isCorrect && studentAns != null && correctAns != null) {
                  isCorrect =
                      studentAns.trim().toLowerCase() ==
                      correctAns.trim().toLowerCase();
                }

                final feedback = ans['ai_feedback'] != null
                    ? (ans['ai_feedback'] is Map
                          ? ans['ai_feedback']['feedback']
                          : ans['ai_feedback'].toString())
                    : null;

                return pw.Container(
                  margin: const pw.EdgeInsets.only(bottom: 16),
                  padding: const pw.EdgeInsets.all(10),
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(color: PdfColors.grey300),
                    borderRadius: pw.BorderRadius.circular(6),
                  ),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      // Question
                      pw.Text(
                        'Q${i + 1}: ${questionText.replaceAll('null', 'Question').isEmpty ? 'Question ${i + 1}' : questionText}',
                        style: pw.TextStyle(fontWeight: pw.FontWeight.bold),
                      ),
                      pw.SizedBox(height: 6),

                      // Options (if MCQ)
                      if (options != null && options.isNotEmpty)
                        ...options.map((opt) {
                          // Clean option text (sometimes comes as "A. text" or just "text")
                          // Check if this option matches correct or student

                          // Normalize strings for comparison
                          final optClean = opt.toString().trim().replaceAll(
                            RegExp(r'^[A-E]\.\s*'),
                            '',
                          ); // Remove "A. " for checking
                          final studentClean = studentAns?.trim().replaceAll(
                            RegExp(r'^[A-E]\.\s*'),
                            '',
                          );
                          final correctClean = correctAns?.trim().replaceAll(
                            RegExp(r'^[A-E]\.\s*'),
                            '',
                          );

                          // Logic:
                          // 1. Is this the CORRECT answer? -> GREEN (Always)
                          // 2. Is this the SELECTED answer?
                          //    - If it's correct -> GREEN (Covered by 1)
                          //    - If it's WRONG -> RED

                          // Robust check: Does the option string CONTAIN the clean answer text?
                          // Or does the clean answer text match the option letter? (e.g. correct="A", option="A. Apple")
                          final optLetter = opt.trim().split('.').first;

                          final isTheAnswer =
                              (correctAns != null &&
                                  opt.contains(correctAns)) ||
                              (correctClean != null &&
                                  optClean == correctClean) ||
                              (correctAns != null &&
                                  correctAns.length == 1 &&
                                  optLetter == correctAns); // Letter match

                          final isSelected =
                              (studentAns != null &&
                                  opt.contains(studentAns)) ||
                              (studentClean != null &&
                                  optClean == studentClean) ||
                              (studentAns != null &&
                                  studentAns.length == 1 &&
                                  optLetter == studentAns);

                          PdfColor textColor = PdfColors.black;
                          pw.FontWeight fontWeight = pw.FontWeight.normal;
                          String prefix = '[ ] ';

                          if (isTheAnswer) {
                            textColor = PdfColors.green700;
                            fontWeight = pw.FontWeight.bold;
                            prefix = '[✓] '; // Checkmark for correct
                          } else if (isSelected) {
                            // If we selected this but it's NOT the answer (handled by 'else'), it's wrong -> Red
                            textColor = PdfColors.red700;
                            fontWeight = pw.FontWeight.bold;
                            prefix = '[X] '; // X for wrong selection
                          }

                          return pw.Padding(
                            padding: const pw.EdgeInsets.only(
                              left: 10,
                              bottom: 2,
                            ),
                            child: pw.Text(
                              '$prefix$opt',
                              style: pw.TextStyle(
                                color: textColor,
                                fontWeight: fontWeight,
                              ),
                            ),
                          );
                        })
                      else ...[
                        // Non-MCQ / Theory Custom
                        pw.Text(
                          'Your Answer:',
                          style: pw.TextStyle(
                            fontSize: 12,
                            color: PdfColors.grey700,
                          ),
                        ),
                        pw.Text(
                          studentAns ?? '(No answer)',
                          style: const pw.TextStyle(fontSize: 12),
                        ),
                        pw.SizedBox(height: 4),
                        pw.Text(
                          'Correct / Expected:',
                          style: pw.TextStyle(
                            fontSize: 12,
                            color: PdfColors.grey700,
                          ),
                        ),
                        pw.Text(
                          correctAns ?? 'N/A',
                          style: const pw.TextStyle(fontSize: 12),
                        ),
                      ],

                      if (feedback != null) ...[
                        pw.SizedBox(height: 6),
                        pw.Container(
                          padding: const pw.EdgeInsets.all(6),
                          color: PdfColors.blue50,
                          child: pw.Column(
                            crossAxisAlignment: pw.CrossAxisAlignment.start,
                            children: [
                              pw.Text(
                                'AI Feedback:',
                                style: pw.TextStyle(
                                  fontWeight: pw.FontWeight.bold,
                                  fontSize: 12,
                                  color: PdfColors.blue800,
                                ),
                              ),
                              pw.Text(
                                feedback.toString(),
                                style: const pw.TextStyle(
                                  fontSize: 12,
                                  color: PdfColors.blue900,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              }),
            ];
          },
        ),
      );

      final bytes = await doc.save();
      final fileName =
          'Summary_${_subject.replaceAll(" ", "_")}_${DateTime.now().toIso8601String().split("T")[0]}.pdf';

      // Save logic (Android Downloads + Fallback)
      if (kIsWeb) {
        await FileSaver.instance.saveFile(
          name: fileName,
          bytes: bytes,
          mimeType: MimeType.pdf,
        );
      } else if (Platform.isAndroid) {
        Directory? directory = Directory('/storage/emulated/0/Download');
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }

        if (directory != null) {
          try {
            var status = await Permission.storage.status;
            if (!status.isGranted) {
              await Permission.storage.request();
            }
            final filePath = '${directory.path}/$fileName';
            final file = File(filePath);
            await file.writeAsBytes(bytes);
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Saved to Downloads: $fileName')),
              );
            }
          } catch (e) {
            debugPrint('Direct/Permission save failed: $e');
            await FileSaver.instance.saveFile(
              name: fileName,
              bytes: bytes,
              mimeType: MimeType.pdf,
            );
            if (mounted)
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Saved using FileSaver')),
              );
          }
        } else {
          await FileSaver.instance.saveFile(
            name: fileName,
            bytes: bytes,
            mimeType: MimeType.pdf,
          );
        }
      } else {
        final dir = await getApplicationDocumentsDirectory();
        final file = File('${dir.path}/$fileName');
        await file.writeAsBytes(bytes);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Saved to Documents: $fileName')),
          );
        }
      }
    } catch (e) {
      debugPrint('Export PDF Error: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Export failed: $e')));
      }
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
