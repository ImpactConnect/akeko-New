import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import '../../services/exam_prep_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepSessionSetupPage extends StatefulWidget {
  final String exam;
  final String subject;
  const ExamPrepSessionSetupPage({
    super.key,
    required this.exam,
    required this.subject,
  });

  @override
  State<ExamPrepSessionSetupPage> createState() =>
      _ExamPrepSessionSetupPageState();
}

class _ExamPrepSessionSetupPageState extends State<ExamPrepSessionSetupPage> {
  int questionCount = 10;
  String mode = 'Practice';
  String? selectedYear;
  final _service = ExamPrepService();
  List<String> _availableYears = [];
  bool _loadingYears = true;

  @override
  void initState() {
    super.initState();
    _fetchAvailableYears();
  }

  Future<void> _fetchAvailableYears() async {
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('getAvailableYears');
      final result = await callable.call({
        'exam_type': widget.exam,
        'subject': widget.subject,
      });
      final years = List<String>.from(result.data['years'] ?? []);
      if (mounted) {
        setState(() {
          _availableYears = years;
          _loadingYears = false;
        });
      }
    } catch (e) {
      debugPrint('[SessionSetup] Failed to fetch years: $e');
      if (mounted) {
        setState(() => _loadingYears = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Setup — ${widget.subject}')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Exam: ${widget.exam}'),
            Text('Subject: ${widget.subject}'),
            const SizedBox(height: 16),
            const Text('Number of questions'),
            Slider(
              value: questionCount.toDouble(),
              min: 5,
              max: 50,
              divisions: 9,
              label: '$questionCount',
              onChanged: (v) => setState(() => questionCount = v.round()),
            ),
            const SizedBox(height: 12),
            const Text('Year (Optional)'),
            const SizedBox(height: 8),
            _loadingYears
                ? const Center(child: CircularProgressIndicator())
                : DropdownButtonFormField<String>(
                    decoration: const InputDecoration(
                      border: OutlineInputBorder(),
                      contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                    hint: const Text('All Years'),
                    value: selectedYear,
                    items: [
                      const DropdownMenuItem(value: null, child: Text('All Years')),
                      ..._availableYears.map((year) =>
                        DropdownMenuItem(value: year, child: Text(year)),
                      ),
                    ],
                    onChanged: (v) => setState(() => selectedYear = v),
                  ),
            const SizedBox(height: 12),
            const Text('Mode'),
            RadioListTile<String>(
              title: const Text('Practice'),
              value: 'Practice',
              groupValue: mode,
              onChanged: (v) => setState(() => mode = v!),
            ),
            RadioListTile<String>(
              title: const Text('Exam Simulation'),
              value: 'Exam',
              groupValue: mode,
              onChanged: (v) => setState(() => mode = v!),
            ),
            const Spacer(),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () async {
                  final uid = FirebaseAuth.instance.currentUser?.uid;
                  if (uid == null) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text('Please sign in to start a session.'),
                      ),
                    );
                    return;
                  }
                  try {
                    final sessionId = await _service.startSession(
                      uid: uid,
                      exam: widget.exam,
                      subject: widget.subject,
                      questionCount: questionCount,
                      mode: mode,
                      year: selectedYear,
                    );
                    if (!mounted) return;
                    
                    // If mode is Practice, we might want to go to the new Chat-based practice
                    // But for now, let's stick to the existing flow and update it later if needed.
                    // Actually, the plan is to use AITutorChatPage for 'past_question_practice'.
                    // So if it's a past question session (which this is), we should navigate there?
                    // But wait, 'Practice' vs 'Exam Simulation' are modes within this context.
                    // Let's assume for now we use the existing ExamQuestionPage but updated to fetch questions.
                    // OR we navigate to AITutorChatPage if it's a "Practice" mode?
                    // The user wants "Practice logic follows the same with the custom exam practice... only that the system will fetch from past questions".
                    // Custom exam practice uses `note_question_page.dart` or `exam_question_page.dart`.
                    // Let's keep using `exam_question_page.dart` but update IT to fetch from backend if needed.
                    // OR, better yet, fetch questions HERE and pass them?
                    // No, fetching should happen in the next screen or service.
                    
                    Navigator.pushNamed(
                      context,
                      AppRoutes.examPrepQuestion,
                      arguments: {
                        'exam': widget.exam,
                        'subject': widget.subject,
                        'questionCount': questionCount,
                        'mode': mode,
                        'sessionId': sessionId,
                        'year': selectedYear,
                      },
                    );
                  } on FirebaseException catch (e) {
                    final isPermDenied = e.code == 'permission-denied';
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          isPermDenied
                              ? 'You do not have permission to create exam sessions. Please sign in and ensure Firestore rules allow writes to exam_prep/sessions/items.'
                              : 'Failed to start session: ${e.message ?? e.code}',
                        ),
                      ),
                    );
                  } catch (e) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text('Failed to start session: $e')),
                    );
                  }
                },
                child: const Text('Start'),
              ),
            ),
          ],
        ),
      ),
      // No global bottom bar on this screen
    );
  }
}
