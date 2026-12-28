import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Interactive inline "Check Your Understanding" MCQ card rendered inside
/// assistant tutor responses (matching Web's `masteryCheck` widget).
class InlineMasteryCheckCard extends StatefulWidget {
  final Map<String, dynamic> masteryCheck;
  final void Function(bool isCorrect, String conceptTag)? onAnswered;
  final void Function(String prompt)? onClarify;

  const InlineMasteryCheckCard({
    super.key,
    required this.masteryCheck,
    this.onAnswered,
    this.onClarify,
  });

  @override
  State<InlineMasteryCheckCard> createState() => _InlineMasteryCheckCardState();
}

class _InlineMasteryCheckCardState extends State<InlineMasteryCheckCard> {
  int? _selectedIndex;

  @override
  Widget build(BuildContext context) {
    final question = widget.masteryCheck['question']?.toString().trim() ?? '';
    final rawOptions = widget.masteryCheck['options'];
    final options = rawOptions is List
        ? rawOptions.map((e) => e.toString()).where((e) => e.isNotEmpty).toList()
        : const <String>[];

    if (question.isEmpty || options.length < 2) {
      return const SizedBox.shrink();
    }

    final correctIndex =
        (widget.masteryCheck['correctIndex'] as num?)?.toInt() ?? 0;
    final explanation =
        widget.masteryCheck['explanation']?.toString().trim() ?? '';
    final conceptTag =
        widget.masteryCheck['conceptTag']?.toString().trim() ?? 'Core Concept';

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final errColor = isDark ? AppColors.errorRedDark : AppColors.errorRed;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final cardBg = isDark ? AppColors.darkElevatedBg : AppColors.lightCanvas;

    final answered = _selectedIndex != null;
    final isCorrect = answered && _selectedIndex == correctIndex;

    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(
          color: answered
              ? (isCorrect ? teal : errColor).withValues(alpha: 0.45)
              : accent.withValues(alpha: 0.32),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.track_changes_rounded, size: 16, color: accent),
              const SizedBox(width: 6),
              Text(
                'Check Your Understanding',
                style: AppTextStyles.caption(context).copyWith(
                  fontWeight: FontWeight.w700,
                  color: accent,
                ),
              ),
              const Spacer(),
              Flexible(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    conceptTag,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTextStyles.caption(context).copyWith(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: accent,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            question,
            style: AppTextStyles.body(context).copyWith(
              fontSize: 14.5,
              fontWeight: FontWeight.w600,
              height: 1.38,
            ),
          ),
          const SizedBox(height: 10),
          ...List.generate(options.length, (idx) {
            final letter = String.fromCharCode(65 + idx);
            final isPicked = _selectedIndex == idx;
            final isRightOpt = idx == correctIndex;

            Color optBg = isDark ? AppColors.darkSurface : Colors.white;
            Color optBorder = borderColor;
            Color badgeBg = accent.withValues(alpha: 0.12);
            Color badgeFg = accent;
            IconData? trailingIcon;

            if (answered) {
              if (isRightOpt) {
                optBg = teal.withValues(alpha: 0.12);
                optBorder = teal;
                badgeBg = teal;
                badgeFg = Colors.white;
                trailingIcon = Icons.check_circle_rounded;
              } else if (isPicked && !isRightOpt) {
                optBg = errColor.withValues(alpha: 0.12);
                optBorder = errColor;
                badgeBg = errColor;
                badgeFg = Colors.white;
                trailingIcon = Icons.cancel_rounded;
              }
            }

            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: InkWell(
                onTap: answered
                    ? null
                    : () {
                        setState(() => _selectedIndex = idx);
                        widget.onAnswered?.call(idx == correctIndex, conceptTag);
                      },
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: optBg,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: optBorder),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 26,
                        height: 26,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: badgeBg,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          letter,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: badgeFg,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          options[idx],
                          style: AppTextStyles.body(context).copyWith(
                            fontSize: 13.5,
                            height: 1.35,
                          ),
                        ),
                      ),
                      if (trailingIcon != null)
                        Icon(
                          trailingIcon,
                          size: 18,
                          color: isRightOpt ? teal : errColor,
                        ),
                    ],
                  ),
                ),
              ),
            );
          }),
          if (answered) ...[
            const SizedBox(height: 4),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: (isCorrect ? teal : errColor).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        isCorrect
                            ? 'Spot on! +10 Mastery XP'
                            : 'Not quite — review this point:',
                        style: AppTextStyles.caption(context).copyWith(
                          fontWeight: FontWeight.w700,
                          color: isCorrect ? teal : errColor,
                        ),
                      ),
                    ],
                  ),
                  if (explanation.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      explanation,
                      style: AppTextStyles.caption(context).copyWith(
                        fontSize: 13,
                        height: 1.4,
                      ),
                    ),
                  ],
                  if (!isCorrect && widget.onClarify != null) ...[
                    const SizedBox(height: 8),
                    TextButton.icon(
                      onPressed: () {
                        widget.onClarify!(
                          'I missed the quick check on "$conceptTag" ("$question"). Please clarify why option ${String.fromCharCode(65 + correctIndex)} is right in simpler terms.',
                        );
                      },
                      icon: Icon(Icons.lightbulb_outline, size: 16, color: accent),
                      label: Text(
                        'Clarify This',
                        style: TextStyle(
                          color: accent,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        visualDensity: VisualDensity.compact,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
