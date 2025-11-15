import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepSubjectSelectionPage extends StatefulWidget {
  final String exam;
  const ExamPrepSubjectSelectionPage({super.key, required this.exam});

  @override
  State<ExamPrepSubjectSelectionPage> createState() => _ExamPrepSubjectSelectionPageState();
}

class _ExamPrepSubjectSelectionPageState extends State<ExamPrepSubjectSelectionPage> {
  final List<String> subjects = const [
    'Mathematics',
    'English',
    'Biology',
    'Chemistry',
    'Physics',
    'Economics',
    'Government',
    'Geography',
  ];
  String? selected;
  String query = '';

  @override
  Widget build(BuildContext context) {
    final filtered = subjects.where((s) => s.toLowerCase().contains(query.toLowerCase())).toList();
    return Scaffold(
      appBar: AppBar(title: Text('Select Subject — ${widget.exam}')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            TextField(
              decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search subject'),
              onChanged: (v) => setState(() => query = v),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: ListView.builder(
                itemCount: filtered.length,
                itemBuilder: (context, i) {
                  final s = filtered[i];
                  return RadioListTile<String>(
                    title: Text(s),
                    value: s,
                    groupValue: selected,
                    onChanged: (v) => setState(() => selected = v),
                  );
                },
              ),
            ),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: selected == null
                    ? null
                    : () {
                        Navigator.pushNamed(
                          context,
                          AppRoutes.examPrepSessionSetup,
                          arguments: {
                            'exam': widget.exam,
                            'subject': selected,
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