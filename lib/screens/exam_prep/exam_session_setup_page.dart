import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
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
  final _service = ExamPrepService();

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
                    );
                    if (!mounted) return;
                    Navigator.pushNamed(
                      context,
                      AppRoutes.examPrepQuestion,
                      arguments: {
                        'exam': widget.exam,
                        'subject': widget.subject,
                        'questionCount': questionCount,
                        'mode': mode,
                        'sessionId': sessionId,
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
