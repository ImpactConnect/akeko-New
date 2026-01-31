import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';
import '../../widgets/common/gradient_scaffold.dart';

class ExamPrepModeSelectionPage extends StatefulWidget {
  const ExamPrepModeSelectionPage({super.key});

  @override
  State<ExamPrepModeSelectionPage> createState() =>
      _ExamPrepModeSelectionPageState();
}

class _ExamPrepModeSelectionPageState extends State<ExamPrepModeSelectionPage> {
  final List<Map<String, Object>> _allModes = [
    {'label': 'Custom Prep', 'icon': Icons.tune},
    {'label': 'WAEC', 'icon': Icons.school_outlined},
    {'label': 'NECO', 'icon': Icons.school_outlined},
    {'label': 'JAMB', 'icon': Icons.school_outlined},
    {'label': 'GCE', 'icon': Icons.school_outlined},
    {'label': 'WASSCE (Ghana)', 'icon': Icons.school_outlined},
    {'label': 'BECE (Ghana)', 'icon': Icons.school_outlined},
    {'label': 'KCSE (Kenya)', 'icon': Icons.school_outlined},
    {'label': 'GRE', 'icon': Icons.school_outlined},
    {'label': 'IELTS', 'icon': Icons.school_outlined},
  ];
  String _query = '';

  List<Map<String, Object>> get _filteredModes {
    if (_query.trim().isEmpty) return _allModes;
    final q = _query.toLowerCase();
    return _allModes
        .where((m) => (m['label'] as String).toLowerCase().contains(q))
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    return GradientScaffold(
      appBar: AppBar(title: const Text('Select Exam')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            // Search bar under the app bar
            TextField(
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search exam type…',
                border: OutlineInputBorder(),
              ),
              onChanged: (v) => setState(() => _query = v),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: GridView.builder(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  childAspectRatio: 3 / 2,
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 12,
                ),
                itemCount: _filteredModes.length,
                itemBuilder: (context, index) {
                  final m = _filteredModes[index];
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
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
