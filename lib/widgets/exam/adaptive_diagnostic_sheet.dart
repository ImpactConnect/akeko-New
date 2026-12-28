import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../math_markdown_body.dart';

/// 8-question Adaptive Diagnostic Placement modal sheet powered by
/// `examPrepAssistant` (`action: 'adaptive_diagnostic_step'`). Adjusts question
/// difficulty dynamically (`easy` -> `medium` -> `hard`) to estimate readiness.
class AdaptiveDiagnosticSheet extends StatefulWidget {
  final String initialSubject;
  final String level;

  const AdaptiveDiagnosticSheet({
    super.key,
    this.initialSubject = 'Mathematics',
    this.level = 'Senior Secondary',
  });

  static Future<void> show(
    BuildContext context, {
    String initialSubject = 'Mathematics',
    String level = 'Senior Secondary',
  }) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkDialogBg
          : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => AdaptiveDiagnosticSheet(
        initialSubject: initialSubject,
        level: level,
      ),
    );
  }

  @override
  State<AdaptiveDiagnosticSheet> createState() =>
      _AdaptiveDiagnosticSheetState();
}

class _AdaptiveDiagnosticSheetState extends State<AdaptiveDiagnosticSheet> {
  static const int _totalSteps = 8;
  static const List<String> _subjects = [
    'Mathematics',
    'English Language',
    'Physics',
    'Chemistry',
    'Biology',
    'Economics',
    'Government',
  ];

  late String _subject;
  bool _started = false;
  bool _loading = false;
  bool _finished = false;
  String? _error;

  String _difficulty = 'medium';
  int _step = 0;
  int _correctCount = 0;
  Map<String, dynamic>? _currentQuestion;
  int? _pickedIndex;
  final List<Map<String, dynamic>> _history = [];

  @override
  void initState() {
    super.initState();
    _subject = _subjects.contains(widget.initialSubject)
        ? widget.initialSubject
        : _subjects.first;
  }

  Future<void> _fetchNextQuestion() async {
    setState(() {
      _loading = true;
      _error = null;
      _pickedIndex = null;
    });
    try {
      final fn = FirebaseFunctions.instance.httpsCallable(
        'examPrepAssistant',
        options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
      );
      final res = await fn.call({
        'action': 'adaptive_diagnostic_step',
        'subject': _subject,
        'level': widget.level,
        'difficulty': _difficulty,
        'step': _step + 1,
        'totalSteps': _totalSteps,
        'history': _history,
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      final q = data['question'] is Map
          ? Map<String, dynamic>.from(data['question'] as Map)
          : data;
      if ((q['question']?.toString().trim().isEmpty ?? true)) {
        throw Exception('No diagnostic question returned.');
      }
      if (!mounted) return;
      setState(() {
        _started = true;
        _currentQuestion = q;
      });
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _selectOption(int idx) {
    if (_pickedIndex != null || _currentQuestion == null) return;
    final correctIdx =
        (_currentQuestion!['correctIndex'] as num?)?.toInt() ?? 0;
    final isCorrect = idx == correctIdx;
    setState(() {
      _pickedIndex = idx;
      if (isCorrect) _correctCount++;
      _history.add({
        'question': _currentQuestion!['question'],
        'topic': _currentQuestion!['topic'] ?? _subject,
        'difficulty': _difficulty,
        'isCorrect': isCorrect,
      });
      // Adapt difficulty ladder
      if (isCorrect) {
        _difficulty = _difficulty == 'easy' ? 'medium' : 'hard';
      } else {
        _difficulty = _difficulty == 'hard' ? 'medium' : 'easy';
      }
    });
  }

  void _nextStep() {
    if (_step + 1 >= _totalSteps) {
      setState(() => _finished = true);
      return;
    }
    setState(() => _step++);
    _fetchNextQuestion();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final errColor = isDark ? AppColors.errorRedDark : AppColors.errorRed;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Icon(Icons.insights_rounded, color: accent, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Adaptive Diagnostic Placement',
                  style: AppTextStyles.heading2(context).copyWith(fontSize: 18),
                ),
              ),
              if (_started && !_finished)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    'Q${_step + 1}/$_totalSteps · ${_difficulty.toUpperCase()}',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w700,
                      color: accent,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),

          if (!_started) ...[
            Text(
              'Take a quick 8-question adaptive placement test. Questions scale up or down based on your answers to pinpoint your readiness level.',
              style: AppTextStyles.caption(context),
            ),
            const SizedBox(height: 14),
            DropdownButtonFormField<String>(
              initialValue: _subject,
              decoration: const InputDecoration(
                labelText: 'Subject',
                border: OutlineInputBorder(),
              ),
              items: _subjects
                  .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                  .toList(),
              onChanged: (v) {
                if (v != null) setState(() => _subject = v);
              },
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: TextStyle(color: errColor, fontSize: 12.5)),
            ],
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _loading ? null : _fetchNextQuestion,
              icon: _loading
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.play_arrow_rounded),
              label: Text(_loading ? 'Starting...' : 'Begin 8-Question Diagnostic'),
              style: FilledButton.styleFrom(
                backgroundColor: accent,
                foregroundColor:
                    isDark ? AppColors.darkAccentOnFill : Colors.white,
                minimumSize: const Size(double.infinity, 48),
              ),
            ),
          ] else if (_finished) ...[
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: teal.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: teal.withValues(alpha: 0.35)),
              ),
              child: Column(
                children: [
                  Text(
                    '$_correctCount / $_totalSteps Correct',
                    style: AppTextStyles.monoMetric(context, fontSize: 26)
                        .copyWith(color: teal),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _correctCount >= 6
                        ? 'Exam-Ready Tier · Focus on timed past-question drills.'
                        : _correctCount >= 4
                            ? 'Developing Tier · Mix guided tutor lessons with topic drills.'
                            : 'Foundational Tier · Start with Syllabus step-by-step lessons.',
                    textAlign: TextAlign.center,
                    style: AppTextStyles.body(context).copyWith(fontSize: 14),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => Navigator.pop(context),
              style: FilledButton.styleFrom(
                minimumSize: const Size(double.infinity, 46),
              ),
              child: const Text('Done'),
            ),
          ] else if (_loading) ...[
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 36),
              child: Center(child: CircularProgressIndicator()),
            ),
          ] else if (_currentQuestion != null) ...[
            MathMarkdownBody(
              data: (_currentQuestion!['question'] ?? '').toString(),
            ),
            const SizedBox(height: 12),
            ...((_currentQuestion!['options'] as List?) ?? const [])
                .asMap()
                .entries
                .map((e) {
              final idx = e.key;
              final opt = e.value.toString();
              final correctIdx =
                  (_currentQuestion!['correctIndex'] as num?)?.toInt() ?? 0;
              final answered = _pickedIndex != null;
              final isRight = idx == correctIdx;
              final isPicked = idx == _pickedIndex;
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: InkWell(
                  onTap: answered ? null : () => _selectOption(idx),
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: answered
                          ? (isRight
                              ? teal.withValues(alpha: 0.14)
                              : isPicked
                                  ? errColor.withValues(alpha: 0.14)
                                  : null)
                          : null,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: answered
                            ? (isRight
                                ? teal
                                : isPicked
                                    ? errColor
                                    : borderColor)
                            : borderColor,
                      ),
                    ),
                    child: Row(
                      children: [
                        Text(
                          '${String.fromCharCode(65 + idx)}. ',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: accent,
                          ),
                        ),
                        Expanded(child: MathMarkdownBody(data: opt)),
                      ],
                    ),
                  ),
                ),
              );
            }),
            if (_pickedIndex != null) ...[
              if ((_currentQuestion!['explanation'] ?? '').toString().isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6, bottom: 12),
                  child: MathMarkdownBody(
                    data: _currentQuestion!['explanation'].toString(),
                  ),
                ),
              FilledButton(
                onPressed: _nextStep,
                style: FilledButton.styleFrom(
                  backgroundColor: accent,
                  foregroundColor:
                      isDark ? AppColors.darkAccentOnFill : Colors.white,
                  minimumSize: const Size(double.infinity, 46),
                ),
                child: Text(
                  _step + 1 >= _totalSteps
                      ? 'See Placement Result'
                      : 'Next Question →',
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
