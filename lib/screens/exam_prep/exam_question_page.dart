import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepQuestionPage extends StatefulWidget {
  final String exam;
  final String subject;
  final int questionCount;
  final String mode;
  final String? questionType;
  const ExamPrepQuestionPage({
    super.key,
    required this.exam,
    required this.subject,
    required this.questionCount,
    required this.mode,
    this.questionType,
  });

  @override
  State<ExamPrepQuestionPage> createState() => _ExamPrepQuestionPageState();
}

class _ExamPrepQuestionPageState extends State<ExamPrepQuestionPage> {
  int index = 0;
  String? selectedOption;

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
  Widget build(BuildContext context) {
    final current = questions[index % questions.length];
    final isTheory = (widget.questionType ?? 'MCQ') == 'Theory';
    final opts = current['options'] as List<String>;
    return Scaffold(
      appBar: AppBar(title: Text('${widget.subject} — Q${index + 1}/${widget.questionCount}')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(current['q'] as String, style: Theme.of(context).textTheme.titleMedium),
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
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Explaining in simple terms...')),
                      );
                    },
                    child: const Text("Explain Like I'm 10"),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Teaching the topic...')),
                      );
                    },
                    child: const Text('Teach Me This Topic'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  if (index + 1 >= widget.questionCount) {
                    Navigator.pushNamed(context, AppRoutes.examPrepSummary);
                  } else {
                    setState(() {
                      index += 1;
                      selectedOption = null;
                    });
                  }
                },
                child: Text(index + 1 >= widget.questionCount ? 'Finish' : 'Next'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}