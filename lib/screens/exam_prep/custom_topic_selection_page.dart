import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';

class ExamPrepCustomTopicSelectionPage extends StatefulWidget {
  const ExamPrepCustomTopicSelectionPage({super.key});

  @override
  State<ExamPrepCustomTopicSelectionPage> createState() =>
      _ExamPrepCustomTopicSelectionPageState();
}

class _ExamPrepCustomTopicSelectionPageState
    extends State<ExamPrepCustomTopicSelectionPage> {
  final topics = const [
    'Algebra',
    'Geometry',
    'Reading Comprehension',
    'Grammar',
    'Cell Biology',
    'Organic Chemistry',
  ];
  final selected = <String>{};

  @override
  Widget build(BuildContext context) {
    return GradientScaffold(
      appBar: AppBar(title: const Text('Select Topics')),
      body: ListView.builder(
        itemCount: topics.length,
        itemBuilder: (context, i) {
          final t = topics[i];
          final isSelected = selected.contains(t);
          return CheckboxListTile(
            title: Text(t),
            value: isSelected,
            onChanged: (v) {
              setState(() {
                if (v == true) {
                  selected.add(t);
                } else {
                  selected.remove(t);
                }
              });
            },
          );
        },
      ),
      bottomSheet: Padding(
        padding: const EdgeInsets.all(16),
        child: SizedBox(
          width: double.infinity,
          child: ElevatedButton(
            onPressed: selected.isEmpty
                ? null
                : () {
                    Navigator.pushNamed(
                      context,
                      AppRoutes.examPrepSessionSetup,
                      arguments: {
                        'exam': 'Custom',
                        'subject': selected.join(', '),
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
