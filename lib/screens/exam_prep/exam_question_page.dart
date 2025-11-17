import 'package:flutter/material.dart';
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
  const ExamPrepQuestionPage({
    super.key,
    required this.exam,
    required this.subject,
    required this.questionCount,
    required this.mode,
    this.questionType,
    this.sessionId,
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

  final questions = const [
    {
      'q': 'Which of the following is a prime number?',
      'options': ['4', '6', '9', '11'],
      'answer': '11',
    },
    {
      'q': 'The synonym of "rapid" is:',
      'options': ['slow', 'swift', 'dull', 'late'],
      'answer': 'swift',
    },
  ];

  @override
  void initState() {
    super.initState();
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
    final current = questions[index % questions.length];
    final isTheory = (widget.questionType ?? 'MCQ') == 'Theory';
    final opts = current['options'] as List<String>;
    final isExamMode = widget.mode.toLowerCase() == 'exam';
    return WillPopScope(
      onWillPop: () async {
        await _saveProgress(index);
        return true;
      },
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: index == 0,
          title: Text(
            '${widget.subject} — Q${index + 1}/${widget.questionCount}',
          ),
        ),
        body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              current['q'] as String,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 16),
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
            if (!isExamMode)
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        final text = await _ai.explainLike10(
                          topic: 'Topic',
                          question: current['q'] as String,
                        );
                        if (!mounted) return;
                        showDialog(
                          context: context,
                          builder: (_) => AlertDialog(
                            title: const Text("Explain Like I'm 10"),
                            content: Text(text),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(context),
                                child: const Text('Close'),
                              ),
                            ],
                          ),
                        );
                      },
                      child: const Text("Explain Like I'm 10"),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        final text = await _ai.teachTopic(
                          subject: widget.subject,
                          topic: 'Topic',
                          level: 'Exam',
                        );
                        if (!mounted) return;
                        showDialog(
                          context: context,
                          builder: (_) => AlertDialog(
                            title: const Text('Teach Me This Topic'),
                            content: SingleChildScrollView(child: Text(text)),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(context),
                                child: const Text('Close'),
                              ),
                            ],
                          ),
                        );
                      },
                      child: const Text('Teach Me This Topic'),
                    ),
                  ),
                ],
              ),
            const SizedBox(height: 12),
            Row(
              children: [
                if (index > 0)
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        setState(() {
                          index = (index - 1).clamp(0, widget.questionCount - 1);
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
                          (questions[index % questions.length]['answer']
                          as String?);
                      if (selectedOption != null &&
                          currentAns != null &&
                          selectedOption == currentAns) {
                        correctCount += 1;
                      }
                      // Record answer for analysis
                      _answers.add({
                        'question': current['q'],
                        'options': opts,
                        'correct_option': currentAns,
                    'student_answer': selectedOption,
                  });

                  // Practice mode: show instant feedback via AI
                  if (!isExamMode && selectedOption != null) {
                    final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
                    final sessionId = widget.sessionId ?? '';
                    final feedback = await _ai.evaluateAnswer(
                      uid: uid,
                      sessionId: sessionId,
                      question: current['q'] as String,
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
                          title: Text(isCorrect ? 'Correct' : 'Incorrect'),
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
                  if (index + 1 >= widget.questionCount) {
                    final uid = FirebaseAuth.instance.currentUser?.uid;
                    final sessionId = widget.sessionId;
                    if (uid != null && sessionId != null) {
                      await _service.completeSession(
                        sessionId: sessionId,
                        uid: uid,
                        correct: correctCount,
                        total: widget.questionCount,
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
                      index += 1;
                      selectedOption = null;
                    });
                    await _saveProgress(index);
                  }
                    },
                    child: Text(
                      index + 1 >= widget.questionCount ? 'Finish' : 'Next',
                    ),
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
}