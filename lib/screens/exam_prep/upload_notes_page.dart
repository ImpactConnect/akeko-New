import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepUploadNotesPage extends StatelessWidget {
  const ExamPrepUploadNotesPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Study from My Notes')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Upload PDF or paste text to generate study questions.'),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('File picker coming soon')),
                );
              },
              icon: const Icon(Icons.upload_file),
              label: const Text('Upload PDF'),
            ),
            const SizedBox(height: 12),
            const Text('Paste text'),
            const SizedBox(height: 8),
            Expanded(
              child: TextField(
                maxLines: null,
                expands: true,
                decoration: const InputDecoration(border: OutlineInputBorder()),
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.pushNamed(context, AppRoutes.examPrepNoteSummary);
                },
                child: const Text('Generate Summary'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
