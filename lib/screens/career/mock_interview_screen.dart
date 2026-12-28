import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';

/// Native AI Mock Interview Coach wired directly to `runMockInterviewTurn`
/// (supports start, interactive Q&A turns, and structured 0-100 rubric evaluation).
class MockInterviewScreen extends StatefulWidget {
  const MockInterviewScreen({super.key});

  @override
  State<MockInterviewScreen> createState() => _MockInterviewScreenState();
}

class _MockInterviewScreenState extends State<MockInterviewScreen> {
  final _roleCtrl = TextEditingController(text: 'Graduate Trainee / Software Analyst');
  final _answerCtrl = TextEditingController();
  String _interviewType = 'Graduate Trainee';
  String _difficulty = 'Standard';

  final List<Map<String, String>> _history = [];
  bool _started = false;
  bool _busy = false;
  Map<String, dynamic>? _evaluation;

  Future<void> _callTurn(String action, {String answer = ''}) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final fn = FirebaseFunctions.instance.httpsCallable(
        'runMockInterviewTurn',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
      );
      final res = await fn.call({
        'interviewType': _interviewType,
        'roleOrProgram': _roleCtrl.text.trim(),
        'difficulty': _difficulty,
        'action': action,
        'history': _history,
        'candidateAnswer': answer,
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      if (!mounted) return;
      if (action == 'evaluate') {
        setState(() {
          _evaluation = data['evaluation'] is Map
              ? Map<String, dynamic>.from(data['evaluation'] as Map)
              : data;
          _busy = false;
        });
      } else {
        final reply = (data['reply'] ?? data['question'] ?? data['message'] ?? '').toString().trim();
        setState(() {
          _started = true;
          if (answer.isNotEmpty) {
            _history.add({'role': 'user', 'content': answer});
          }
          if (reply.isNotEmpty) {
            _history.add({'role': 'assistant', 'content': reply});
          }
          _answerCtrl.clear();
          _busy = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Interview coach error: $e')),
        );
      }
    }
  }

  @override
  void dispose() {
    _roleCtrl.dispose();
    _answerCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Mock Interview Coach'),
        actions: [
          if (_started && _history.length >= 2)
            TextButton(
              onPressed: _busy ? null : () => _callTurn('evaluate'),
              child: const Text('Finish & Score'),
            ),
        ],
      ),
      body: !_started ? _buildSetup(theme, colors) : _buildSession(theme, colors),
    );
  }

  Widget _buildSetup(ThemeData theme, ColorScheme colors) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: colors.outlineVariant),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Practice Real Interviews with AI Rubric Scoring',
                style: theme.textTheme.titleLarge,
              ),
              const SizedBox(height: 8),
              Text(
                'Simulate scholarship panels, graduate trainee interviews, or technical screenings and get structured coaching after each answer.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                value: _interviewType,
                decoration: const InputDecoration(
                  labelText: 'Interview Format',
                  border: OutlineInputBorder(),
                ),
                items: const [
                  'Graduate Trainee',
                  'Scholarship Panel (Chevening / Commonwealth)',
                  'Technical / Engineering',
                  'Internship & NYSC',
                  'University Admissions',
                ].map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                onChanged: (v) {
                  if (v != null) setState(() => _interviewType = v);
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _roleCtrl,
                decoration: const InputDecoration(
                  labelText: 'Target Role or Program',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                value: _difficulty,
                decoration: const InputDecoration(
                  labelText: 'Difficulty',
                  border: OutlineInputBorder(),
                ),
                items: const ['Friendly', 'Standard', 'Challenging']
                    .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setState(() => _difficulty = v);
                },
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _busy ? null : () => _callTurn('start'),
                  icon: const Icon(Icons.record_voice_over_outlined, size: 18),
                  label: Text(_busy ? 'Preparing Panel...' : 'Start Mock Interview'),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildSession(ThemeData theme, ColorScheme colors) {
    return Column(
      children: [
        if (_evaluation != null)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: colors.primaryContainer,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Interview Score: ${_evaluation?['overallScore'] ?? _evaluation?['score'] ?? '--'}/100',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 4),
                Text(
                  (_evaluation?['summary'] ?? _evaluation?['feedback'] ?? '').toString(),
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: _history.length,
            itemBuilder: (_, idx) {
              final m = _history[idx];
              final isUser = m['role'] == 'user';
              return Align(
                alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                child: Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  constraints: BoxConstraints(
                    maxWidth: MediaQuery.of(context).size.width * 0.86,
                  ),
                  decoration: BoxDecoration(
                    color: isUser ? colors.primary : colors.surface,
                    borderRadius: BorderRadius.circular(14),
                    border: isUser ? null : Border.all(color: colors.outlineVariant),
                  ),
                  child: Text(
                    m['content'] ?? '',
                    style: TextStyle(
                      color: isUser ? colors.onPrimary : colors.onSurface,
                      fontSize: 14,
                      height: 1.45,
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 6, 12, 12),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _answerCtrl,
                    minLines: 1,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      hintText: 'Type your interview response...',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  onPressed: _busy || _answerCtrl.text.trim().isEmpty
                      ? null
                      : () => _callTurn('answer', answer: _answerCtrl.text.trim()),
                  icon: _busy
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.send_rounded),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
