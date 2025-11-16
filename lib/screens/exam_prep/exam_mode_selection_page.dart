import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepModeSelectionPage extends StatelessWidget {
  const ExamPrepModeSelectionPage({super.key});

  @override
  Widget build(BuildContext context) {
    final modes = [
      {'label': 'WAEC', 'icon': Icons.school_outlined},
      {'label': 'NECO', 'icon': Icons.school_outlined},
      {'label': 'JAMB', 'icon': Icons.school_outlined},
      {'label': 'GCE', 'icon': Icons.school_outlined},
      {'label': 'GRE', 'icon': Icons.school_outlined},
      {'label': 'IELTS', 'icon': Icons.school_outlined},
      {'label': 'Custom Prep', 'icon': Icons.tune},
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('Select Exam')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: GridView.builder(
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            childAspectRatio: 3 / 2,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
          ),
          itemCount: modes.length,
          itemBuilder: (context, index) {
            final m = modes[index];
            return Card(
              child: InkWell(
                onTap: () {
                  if (m['label'] == 'Custom Prep') {
                    Navigator.pushNamed(
                      context,
                      AppRoutes.examPrepCustomMethod,
                    );
                  } else {
                    Navigator.pushNamed(
                      context,
                      AppRoutes.examPrepSubjectSelect,
                      arguments: {'exam': m['label']},
                    );
                  }
                },
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(m['icon'] as IconData, size: 36),
                      const SizedBox(height: 8),
                      Text(m['label'] as String),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
