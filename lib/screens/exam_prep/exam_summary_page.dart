import 'dart:async';
import 'package:flutter/material.dart';
import 'package:file_saver/file_saver.dart';
import 'package:open_filex/open_filex.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';
import '../../services/exam_prep_service.dart';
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
  List<Map<String, dynamic>> _answers = const [];
  bool _loading = true;
  bool _argsLoaded = false;
  String? _networkError;
  bool _errorSnackShown = false;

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
    final rawAnswers = (args?['answers'] as List?) ?? const [];
    debugPrint('[Summary] raw answers from args length: ${rawAnswers.length}');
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
Here are all student answers and correct options:
${qa}

Tasks:
1. Score the exam
2. List wrong questions with explanations
3. Identify strong and weak topics
4. Give improvement tips
5. Suggest what to study next

Return JSON:
{
  "score": 0,
  "total": 0,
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
    final localCorrect = _answers.where((a) {
      final student = a['student_answer'];
      final correctOpt = a['correct_option'] ?? a['answer'];
      if (student == null || correctOpt == null) return false;
      final s = student.toString().trim().toLowerCase();
      final c = correctOpt.toString().trim().toLowerCase();
      return s == c;
    }).length;
    final scoreCount = (_analysis?['score'] as int?) ?? localCorrect;
    final totalCount = (_analysis?['total'] as int?) ?? answeredCount;
    debugPrint('[Summary] answered=$answeredCount localScore=$localCorrect');
    return Scaffold(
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
          child: SizedBox(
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
        ),
      ),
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
      ext: 'pdf',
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
