import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepCustomMethodSelectionPage extends StatelessWidget {
  const ExamPrepCustomMethodSelectionPage({super.key});

  @override
  Widget build(BuildContext context) {
    final methods = [
      {
        'label': 'Course/Topic-based Practice',
        'route': AppRoutes.examPrepCourseTopicForm,
      },
      {
        'label': 'Practice from My Notes',
        'route': AppRoutes.examPrepUploadNotes,
      },
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('Custom Prep')),
      body: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemBuilder: (_, i) {
          final m = methods[i];
          return ListTile(
            title: Text(m['label']!),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.pushNamed(context, m['route']!),
          );
        },
        separatorBuilder: (_, __) => const Divider(height: 1),
        itemCount: methods.length,
      ),
      // No global bottom bar on this screen
    );
  }
}
