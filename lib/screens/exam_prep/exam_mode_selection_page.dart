import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../services/exam_prep_service.dart';

class ExamPrepModeSelectionPage extends StatefulWidget {
  const ExamPrepModeSelectionPage({super.key});

  @override
  State<ExamPrepModeSelectionPage> createState() =>
      _ExamPrepModeSelectionPageState();
}

class _ExamPrepModeSelectionPageState extends State<ExamPrepModeSelectionPage> {
  final ExamPrepService _examService = ExamPrepService();

  List<Map<String, Object>> _examModes = [];
  bool _isLoading = true;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  Future<void> _loadExamTypes() async {
    try {
      final examTypes = await _examService.getExamTypes();

      // Build dynamic list: Custom Prep first, then admin-created exams
      final modes = <Map<String, Object>>[
        {'label': 'Custom Prep', 'icon': Icons.tune},
      ];

      for (final exam in examTypes) {
        modes.add({'label': exam, 'icon': Icons.school_outlined});
      }

      if (mounted) {
        setState(() {
          _examModes = modes;
          _isLoading = false;
        });
      }
    } catch (e) {
      debugPrint('[ExamModeSelection] Error loading exam types: $e');
      if (mounted) {
        setState(() {
          // Fallback to just Custom Prep if loading fails
          _examModes = [
            {'label': 'Custom Prep', 'icon': Icons.tune},
          ];
          _isLoading = false;
        });
      }
    }
  }

  List<Map<String, Object>> get _filteredModes {
    if (_query.trim().isEmpty) return _examModes;
    final q = _query.toLowerCase();
    return _examModes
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
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator())
                  : RefreshIndicator(
                      onRefresh: _loadExamTypes,
                      child: _filteredModes.isEmpty
                          ? ListView(
                              children: [
                                SizedBox(
                                  height:
                                      MediaQuery.of(context).size.height * 0.5,
                                  child: Center(
                                    child: Column(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.search_off,
                                          size: 64,
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.outline,
                                        ),
                                        const SizedBox(height: 16),
                                        Text(
                                          _query.isNotEmpty
                                              ? 'No exams match "$_query"'
                                              : 'No exams available yet',
                                          style: Theme.of(
                                            context,
                                          ).textTheme.bodyLarge,
                                        ),
                                        const SizedBox(height: 8),
                                        const Text(
                                          'Pull down to refresh',
                                          style: TextStyle(color: Colors.grey),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            )
                          : GridView.builder(
                              physics: const AlwaysScrollableScrollPhysics(),
                              gridDelegate:
                                  const SliverGridDelegateWithFixedCrossAxisCount(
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
                                          Text(
                                            m['label'] as String,
                                            textAlign: TextAlign.center,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
