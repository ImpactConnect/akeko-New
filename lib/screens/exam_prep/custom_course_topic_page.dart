import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';

class ExamPrepCourseTopicFormPage extends StatefulWidget {
  const ExamPrepCourseTopicFormPage({super.key});

  @override
  State<ExamPrepCourseTopicFormPage> createState() => _ExamPrepCourseTopicFormPageState();
}

class _ExamPrepCourseTopicFormPageState extends State<ExamPrepCourseTopicFormPage> {
  final _courseCtrl = TextEditingController();
  final _topicsCtrl = TextEditingController();
  final _suggestions = const [
    'Mathematics',
    'English',
    'Biology',
    'Chemistry',
    'Physics',
    'Economics',
  ];

  @override
  void dispose() {
    _courseCtrl.dispose();
    _topicsCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return GradientScaffold(
      appBar: AppBar(title: const Text('Course / Topic Practice')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Course title', style: theme.textTheme.titleSmall),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _courseCtrl,
                      decoration: InputDecoration(
                        hintText: 'e.g., Mathematics',
                        suffixIcon: PopupMenuButton<String>(
                          icon: const Icon(Icons.arrow_drop_down_circle_outlined),
                          onSelected: (v) => setState(() => _courseCtrl.text = v),
                          itemBuilder: (_) => [
                            for (final s in _suggestions)
                              PopupMenuItem<String>(value: s, child: Text(s)),
                          ],
                        ),
                        border: const OutlineInputBorder(),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 16),
            Card(
              elevation: 1,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Preferred topic(s)', style: theme.textTheme.titleSmall),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _topicsCtrl,
                      minLines: 1,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        hintText: 'e.g., Algebra, Quadratic Equations, Coordinate Geometry',
                        helperText: 'Enter one or more topics, separated by commas.',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  final course = _courseCtrl.text.trim();
                  final topics = _topicsCtrl.text.trim();
                  if (course.isEmpty || topics.isEmpty) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Please enter course and topic(s).')),
                    );
                    return;
                  }
                  Navigator.pushNamed(
                    context,
                    AppRoutes.examPrepFocusPractice,
                    arguments: {
                      'course': course,
                      'topics': topics,
                    },
                  );
                },
                child: const Text('Continue'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}