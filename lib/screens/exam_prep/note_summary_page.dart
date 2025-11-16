import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepNoteSummaryPage extends StatelessWidget {
  const ExamPrepNoteSummaryPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Note Summary')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('AI-generated summary will appear here.'),
            const Spacer(),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.pushNamed(context, AppRoutes.examPrepNoteQuestions);
                },
                child: const Text('Start Questions from Notes'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
