import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Smart Submit Confirmation bottom sheet showing Answered / Unanswered / Flagged
/// counts with one-tap jump buttons before finalizing an exam.
class ExamSubmitConfirmSheet extends StatelessWidget {
  final int totalQuestions;
  final int answeredCount;
  final int flaggedCount;
  final int? firstUnansweredIndex;
  final int? firstFlaggedIndex;
  final ValueChanged<int>? onJumpToQuestion;
  final VoidCallback onConfirmSubmit;

  const ExamSubmitConfirmSheet({
    super.key,
    required this.totalQuestions,
    required this.answeredCount,
    required this.flaggedCount,
    this.firstUnansweredIndex,
    this.firstFlaggedIndex,
    this.onJumpToQuestion,
    required this.onConfirmSubmit,
  });

  static Future<void> show(
    BuildContext context, {
    required int totalQuestions,
    required int answeredCount,
    required int flaggedCount,
    int? firstUnansweredIndex,
    int? firstFlaggedIndex,
    ValueChanged<int>? onJumpToQuestion,
    required VoidCallback onConfirmSubmit,
  }) {
    return showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkDialogBg
          : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => ExamSubmitConfirmSheet(
        totalQuestions: totalQuestions,
        answeredCount: answeredCount,
        flaggedCount: flaggedCount,
        firstUnansweredIndex: firstUnansweredIndex,
        firstFlaggedIndex: firstFlaggedIndex,
        onJumpToQuestion: onJumpToQuestion,
        onConfirmSubmit: onConfirmSubmit,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final errColor = isDark ? AppColors.errorRedDark : AppColors.errorRed;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final surfaceAlt = isDark ? AppColors.darkSurface : AppColors.lightCanvas;
    final unansweredCount = (totalQuestions - answeredCount).clamp(0, totalQuestions);

    Widget statTile(String label, int count, Color color) {
      return Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: surfaceAlt,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: borderColor),
          ),
          child: Column(
            children: [
              Text(
                '$count',
                style: AppTextStyles.monoMetric(context, fontSize: 20).copyWith(
                  color: color,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                label,
                style: AppTextStyles.caption(context).copyWith(fontSize: 12),
              ),
            ],
          ),
        ),
      );
    }

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 22),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Submit & Score Exam?', style: AppTextStyles.heading2(context)),
            const SizedBox(height: 6),
            Text(
              unansweredCount > 0 || flaggedCount > 0
                  ? 'Review your completion summary before submitting.'
                  : 'All questions answered! Ready to submit for AI grading.',
              style: AppTextStyles.caption(context),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                statTile('Answered', answeredCount, teal),
                const SizedBox(width: 8),
                statTile(
                  'Unanswered',
                  unansweredCount,
                  unansweredCount > 0 ? errColor : AppColors.gray,
                ),
                const SizedBox(width: 8),
                statTile('Flagged', flaggedCount, accent),
              ],
            ),
            if (firstUnansweredIndex != null && onJumpToQuestion != null) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.pop(context);
                  onJumpToQuestion!(firstUnansweredIndex!);
                },
                icon: Icon(Icons.skip_next_rounded, size: 18, color: errColor),
                label: Text(
                  'Jump to First Unanswered (Q${firstUnansweredIndex! + 1})',
                  style: TextStyle(color: errColor, fontWeight: FontWeight.w600),
                ),
              ),
            ],
            if (firstFlaggedIndex != null && onJumpToQuestion != null) ...[
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.pop(context);
                  onJumpToQuestion!(firstFlaggedIndex!);
                },
                icon: Icon(Icons.flag_outlined, size: 18, color: accent),
                label: Text(
                  'Jump to First Flagged (Q${firstFlaggedIndex! + 1})',
                  style: TextStyle(color: accent, fontWeight: FontWeight.w600),
                ),
              ),
            ],
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Navigator.pop(context),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(0, 46),
                    ),
                    child: const Text('Keep Reviewing'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    onPressed: () {
                      Navigator.pop(context);
                      onConfirmSubmit();
                    },
                    style: FilledButton.styleFrom(
                      backgroundColor: accent,
                      foregroundColor:
                          isDark ? AppColors.darkAccentOnFill : Colors.white,
                      minimumSize: const Size(0, 46),
                    ),
                    child: const Text('Submit Exam'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
