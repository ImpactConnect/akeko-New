import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/common/gradient_scaffold.dart';

class ExamPrepSubjectSelectionPage extends StatefulWidget {
  final String exam;
  const ExamPrepSubjectSelectionPage({super.key, required this.exam});

  @override
  State<ExamPrepSubjectSelectionPage> createState() =>
      _ExamPrepSubjectSelectionPageState();
}

class _ExamPrepSubjectSelectionPageState
    extends State<ExamPrepSubjectSelectionPage> {
  final _service = ExamPrepService();
  List<String> _subjects = [];
  bool _loading = true;
  String? selected;
  String query = '';

  @override
  void initState() {
    super.initState();
    _loadSubjects();
  }

  Future<void> _loadSubjects() async {
    setState(() => _loading = true);
    try {
      final subjects = await _service.getSubjectsForExam(
        widget.exam,
        hideEmptyForStudents: true,
      );
      setState(() {
        _subjects = subjects;
        _loading = false;
      });
    } catch (e) {
      debugPrint('[SubjectSelection] Error loading subjects: $e');
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _subjects
        .where((s) => s.toLowerCase().contains(query.toLowerCase()))
        .toList();
        
    return GradientScaffold(
      appBar: AppBar(title: Text('Select Subject — ${widget.exam}')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            TextField(
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search subject',
              ),
              onChanged: (v) => setState(() => query = v),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _subjects.isEmpty
                      ? Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.subject, size: 64, color: Colors.grey.shade300),
                              const SizedBox(height: 16),
                              Text(
                                'No subjects available for ${widget.exam}',
                                style: TextStyle(color: Colors.grey.shade600, fontSize: 16),
                              ),
                              const SizedBox(height: 8),
                              const Text(
                                'Contact admin to add subjects',
                                style: TextStyle(color: Colors.grey),
                              ),
                            ],
                          ),
                        )
                      : filtered.isEmpty
                          ? Center(
                              child: Text(
                                'No subjects match "$query"',
                                style: TextStyle(color: Colors.grey.shade600),
                              ),
                            )
                          : ListView.builder(
                              itemCount: filtered.length,
                              itemBuilder: (context, i) {
                                final s = filtered[i];
                                return RadioListTile<String>(
                                  title: Text(s),
                                  value: s,
                                  groupValue: selected,
                                  onChanged: (v) => setState(() => selected = v),
                                );
                              },
                            ),
            ),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: selected == null
                    ? null
                    : () {
                        Navigator.pushNamed(
                          context,
                          AppRoutes.examPrepSessionSetup,
                          arguments: {'exam': widget.exam, 'subject': selected},
                        );
                      },
                child: const Text('Continue'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
