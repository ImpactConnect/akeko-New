import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepNoteQuestionPage extends StatefulWidget {
  const ExamPrepNoteQuestionPage({super.key});

  @override
  State<ExamPrepNoteQuestionPage> createState() =>
      _ExamPrepNoteQuestionPageState();
}

class _ExamPrepNoteQuestionPageState extends State<ExamPrepNoteQuestionPage> {
  int index = 0;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('From Notes — Q${index + 1}')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Generated question based on your notes will appear here.',
            ),
            const Spacer(),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  setState(() => index += 1);
                },
                child: const Text('Next'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
