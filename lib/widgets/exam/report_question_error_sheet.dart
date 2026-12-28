import 'package:flutter/material.dart';
import '../../services/exam_ai_service.dart';

/// Reusable bottom sheet letting students flag a suspected wrong answer key,
/// broken diagram, or typo directly into Admin's `question_error_reports` queue.
Future<void> showReportQuestionErrorSheet(
  BuildContext context, {
  required String question,
  required List<String> options,
  required String subject,
  required String examType,
  String? questionId,
  String? claimedCorrectAnswer,
  String? studentSelectedAnswer,
  String? explanation,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => _ReportQuestionErrorSheet(
      question: question,
      options: options,
      subject: subject,
      examType: examType,
      questionId: questionId,
      claimedCorrectAnswer: claimedCorrectAnswer,
      studentSelectedAnswer: studentSelectedAnswer,
      explanation: explanation,
    ),
  );
}

class _ReportQuestionErrorSheet extends StatefulWidget {
  final String question;
  final List<String> options;
  final String subject;
  final String examType;
  final String? questionId;
  final String? claimedCorrectAnswer;
  final String? studentSelectedAnswer;
  final String? explanation;

  const _ReportQuestionErrorSheet({
    required this.question,
    required this.options,
    required this.subject,
    required this.examType,
    this.questionId,
    this.claimedCorrectAnswer,
    this.studentSelectedAnswer,
    this.explanation,
  });

  @override
  State<_ReportQuestionErrorSheet> createState() =>
      _ReportQuestionErrorSheetState();
}

class _ReportQuestionErrorSheetState extends State<_ReportQuestionErrorSheet> {
  String _reason = 'wrong_answer_key';
  final _noteCtrl = TextEditingController();
  bool _submitting = false;

  static const _reasons = [
    ('wrong_answer_key', 'Marked correct answer looks wrong'),
    ('explanation_mismatch', 'Explanation disagrees with marked option'),
    ('typo_or_formatting', 'Typo, math formula, or currency formatting issue'),
    ('missing_diagram', 'Missing or broken diagram / passage / table'),
  ];

  @override
  void dispose() {
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _submitting = true);
    try {
      await ExamAIService().reportQuestionError(
        question: widget.question,
        options: widget.options,
        subject: widget.subject,
        examType: widget.examType,
        questionId: widget.questionId,
        claimedCorrectAnswer: widget.claimedCorrectAnswer,
        studentSelectedAnswer: widget.studentSelectedAnswer,
        explanation: widget.explanation,
        reason: _reason,
        note: _noteCtrl.text.trim(),
      );
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Thank you! Question flagged for academic review.'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not submit report: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          16,
          20,
          MediaQuery.of(context).viewInsets.bottom + 20,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.flag_outlined, color: theme.colorScheme.error),
                  const SizedBox(width: 8),
                  Text(
                    'Report Question or Answer Issue',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'Spotted a wrong key, typo, or broken diagram? Flag it so our academic reviewers verify and fix it.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              for (final item in _reasons)
                RadioListTile<String>(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  value: item.$1,
                  groupValue: _reason,
                  onChanged: (v) {
                    if (v != null) setState(() => _reason = v);
                  },
                  title: Text(item.$2, style: const TextStyle(fontSize: 13.5)),
                ),
              const SizedBox(height: 8),
              TextField(
                controller: _noteCtrl,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Optional explanation (e.g. "200+150+100 = 450, Option B")',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _submitting ? null : _submit,
                  child: Text(_submitting ? 'Submitting...' : 'Submit Report'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
