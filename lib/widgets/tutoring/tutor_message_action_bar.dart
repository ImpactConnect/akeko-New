import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Compact, horizontally scrollable action pill bar rendered beneath assistant
/// tutor responses: Listen (TTS), Simpler Analogy, More Examples, Exam Questions,
/// plus an optional primary Next Concept / Next Step CTA.
class TutorMessageActionBar extends StatelessWidget {
  final bool isSpeaking;
  final bool isLoadingAudio;
  final bool busy;
  final VoidCallback onToggleListen;
  final VoidCallback onSimplerAnalogy;
  final VoidCallback onMoreExamples;
  final VoidCallback? onExamQuestions;
  final String? nextActionLabel;
  final VoidCallback? onNextAction;

  const TutorMessageActionBar({
    super.key,
    required this.isSpeaking,
    required this.isLoadingAudio,
    required this.busy,
    required this.onToggleListen,
    required this.onSimplerAnalogy,
    required this.onMoreExamples,
    this.onExamQuestions,
    this.nextActionLabel,
    this.onNextAction,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final chipBg = isDark ? AppColors.darkElevatedBg : Colors.white;
    final textColor = isDark ? AppColors.darkText : AppColors.darkGray;

    Widget pill({
      required IconData icon,
      required String label,
      required VoidCallback? onTap,
      Color? tint,
      bool loading = false,
      bool filled = false,
    }) {
      final fg = filled
          ? (isDark ? AppColors.darkAccentOnFill : Colors.white)
          : (tint ?? textColor);
      final bg = filled
          ? accent
          : (tint != null ? tint.withValues(alpha: 0.1) : chipBg);
      final bColor = filled
          ? accent
          : (tint != null ? tint.withValues(alpha: 0.35) : borderColor);

      return Padding(
        padding: const EdgeInsets.only(right: 8),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(999),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: bColor),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (loading)
                  SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: fg,
                    ),
                  )
                else
                  Icon(icon, size: 15, color: fg),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: AppTextStyles.caption(context).copyWith(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: fg,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                pill(
                  icon: isSpeaking
                      ? Icons.stop_circle_outlined
                      : Icons.volume_up_outlined,
                  label: isLoadingAudio
                      ? 'Loading...'
                      : isSpeaking
                          ? 'Stop'
                          : 'Listen',
                  loading: isLoadingAudio,
                  tint: isSpeaking ? accent : null,
                  onTap: isLoadingAudio ? null : onToggleListen,
                ),
                pill(
                  icon: Icons.lightbulb_outline_rounded,
                  label: 'Simpler Analogy',
                  onTap: busy ? null : onSimplerAnalogy,
                ),
                pill(
                  icon: Icons.layers_outlined,
                  label: 'More Examples',
                  onTap: busy ? null : onMoreExamples,
                ),
                if (onExamQuestions != null)
                  pill(
                    icon: Icons.school_outlined,
                    label: 'Exam Questions',
                    tint: isDark
                        ? AppColors.highlightTealDark
                        : AppColors.highlightTeal,
                    onTap: busy ? null : onExamQuestions,
                  ),
              ],
            ),
          ),
          if (nextActionLabel != null &&
              nextActionLabel!.isNotEmpty &&
              onNextAction != null) ...[
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(
                onPressed: busy ? null : onNextAction,
                icon: const Icon(Icons.arrow_forward_rounded, size: 16),
                iconAlignment: IconAlignment.end,
                label: Text(
                  nextActionLabel!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                style: FilledButton.styleFrom(
                  backgroundColor: accent,
                  foregroundColor:
                      isDark ? AppColors.darkAccentOnFill : Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
