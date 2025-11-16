import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';

class ExamPrepSummaryPage extends StatefulWidget {
  const ExamPrepSummaryPage({super.key});

  @override
  State<ExamPrepSummaryPage> createState() => _ExamPrepSummaryPageState();
}

class _ExamPrepSummaryPageState extends State<ExamPrepSummaryPage> {
  final _ai = ExamAIService();
  Map<String, dynamic>? _analysis;
  late final String _mode;
  late final String _subject;
  late final String? _sessionId;
  late final List<Map<String, dynamic>> _answers;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final args =
        ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    _mode = (args?['mode'] as String? ?? 'Practice');
    _subject = (args?['subject'] as String? ?? 'Subject');
    _sessionId = args?['sessionId'] as String?;
    _answers = (args?['answers'] as List<Map<String, dynamic>>?) ?? const [];
    if (_mode.toLowerCase() == 'exam') {
      _runAnalysis();
    }
  }

  Future<void> _runAnalysis() async {
    final uid = '';
    final sessionId = _sessionId ?? '';
    final res = await _ai.analyzeResults(
      uid: uid,
      sessionId: sessionId,
      questionsJson: _answers,
    );
    if (mounted) setState(() => _analysis = res);
  }

  @override
  Widget build(BuildContext context) {
    final isExamMode = _mode.toLowerCase() == 'exam';
    return Scaffold(
      appBar: AppBar(
        title: const Text('Session Summary'),
        centerTitle: true,
        automaticallyImplyLeading: false,
      ),
      body: WillPopScope(
        onWillPop: () async => false,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (!isExamMode) ...[
                Text('Mode: $_mode — Subject: $_subject'),
                const SizedBox(height: 8),
                Text('Questions answered: ${_answers.length}'),
              ] else ...[
                Text('Mode: Exam — Subject: $_subject'),
                const SizedBox(height: 12),
                if (_analysis == null)
                  const Center(child: CircularProgressIndicator())
                else ...[
                  Text('Score: ${_analysis!['score']}/${_analysis!['total']}'),
                  const SizedBox(height: 8),
                  Text(
                    'Strengths: ${(_analysis!['strengths'] as List? ?? []).join(', ')}',
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Weaknesses: ${(_analysis!['weaknesses'] as List? ?? []).join(', ')}',
                  ),
                ],
                const Spacer(),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () {
                      Navigator.popUntil(
                        context,
                        ModalRoute.withName(AppRoutes.examPrepModeSelect),
                      );
                    },
                    child: const Text('Back to Exam Selection'),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
