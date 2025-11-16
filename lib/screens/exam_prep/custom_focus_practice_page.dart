import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepFocusPracticePage extends StatefulWidget {
  final String course;
  final String topics;
  const ExamPrepFocusPracticePage({
    super.key,
    required this.course,
    required this.topics,
  });

  @override
  State<ExamPrepFocusPracticePage> createState() =>
      _ExamPrepFocusPracticePageState();
}

class _ExamPrepFocusPracticePageState extends State<ExamPrepFocusPracticePage> {
  String questionType = 'MCQ';
  int questionCount = 10;

  List<String> _deriveFocus(String topics) {
    final items = topics
        .split(',')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
    if (items.isEmpty) return ['Revise core concepts'];
    return items.map((t) => 'Focus: $t fundamentals').toList();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final focus = _deriveFocus(widget.topics);
    return Scaffold(
      appBar: AppBar(title: const Text('Areas of Focus')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${widget.course}',
                      style: theme.textTheme.titleMedium,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Topics: ${widget.topics}',
                      style: theme.textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [for (final f in focus) Chip(label: Text(f))],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Tip: Open the AI Tutor to study these areas with guided explanations and examples.',
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 16),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Question type', style: theme.textTheme.titleSmall),
                    RadioListTile<String>(
                      title: const Text('Multiple Choice (MCQ)'),
                      value: 'MCQ',
                      groupValue: questionType,
                      onChanged: (v) =>
                          setState(() => questionType = v ?? 'MCQ'),
                    ),
                    RadioListTile<String>(
                      title: const Text('Theory / Open Answer'),
                      value: 'Theory',
                      groupValue: questionType,
                      onChanged: (v) =>
                          setState(() => questionType = v ?? 'MCQ'),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Number of questions',
                      style: theme.textTheme.titleSmall,
                    ),
                    Slider(
                      value: questionCount.toDouble(),
                      min: 5,
                      max: 50,
                      divisions: 9,
                      label: '$questionCount',
                      onChanged: (v) =>
                          setState(() => questionCount = v.round()),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: () {
                          Navigator.pushNamed(
                            context,
                            AppRoutes.examPrepQuestion,
                            arguments: {
                              'exam': 'Custom',
                              'subject': '${widget.course} — ${widget.topics}',
                              'questionCount': questionCount,
                              'mode': 'Practice',
                              'questionType': questionType,
                            },
                          );
                        },
                        child: const Text('Practice Now'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
