import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';

class ExamPrepCustomDifficultyPage extends StatefulWidget {
  const ExamPrepCustomDifficultyPage({super.key});

  @override
  State<ExamPrepCustomDifficultyPage> createState() =>
      _ExamPrepCustomDifficultyPageState();
}

class _ExamPrepCustomDifficultyPageState
    extends State<ExamPrepCustomDifficultyPage> {
  String difficulty = 'Medium';

  @override
  Widget build(BuildContext context) {
    return GradientScaffold(
      appBar: AppBar(title: const Text('Select Difficulty')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          RadioListTile<String>(
            title: const Text('Easy'),
            value: 'Easy',
            groupValue: difficulty,
            onChanged: (v) => setState(() => difficulty = v!),
          ),
          RadioListTile<String>(
            title: const Text('Medium'),
            value: 'Medium',
            groupValue: difficulty,
            onChanged: (v) => setState(() => difficulty = v!),
          ),
          RadioListTile<String>(
            title: const Text('Hard'),
            value: 'Hard',
            groupValue: difficulty,
            onChanged: (v) => setState(() => difficulty = v!),
          ),
        ],
      ),
      bottomSheet: Padding(
        padding: const EdgeInsets.all(16),
        child: SizedBox(
          width: double.infinity,
          child: ElevatedButton(
            onPressed: () {
              Navigator.pushNamed(
                context,
                AppRoutes.examPrepSessionSetup,
                arguments: {
                  'exam': 'Custom',
                  'subject': 'Difficulty $difficulty',
                },
              );
            },
            child: const Text('Continue'),
          ),
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
