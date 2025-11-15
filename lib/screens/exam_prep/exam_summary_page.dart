import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepSummaryPage extends StatelessWidget {
  const ExamPrepSummaryPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Session Summary')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Summary of your session will appear here.'),
            const SizedBox(height: 12),
            const Text('Accuracy: 80% \nTime Spent: 12m'),
            const Spacer(),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.popUntil(context, ModalRoute.withName(AppRoutes.examPrepModeSelect));
                },
                child: const Text('Back to Exam Selection'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}