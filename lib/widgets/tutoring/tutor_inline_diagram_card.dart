import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../zoomable_image_widget.dart';

/// Shared inline textbook diagram slot used by GuidedTutorSessionScreen and
/// SyllabusTopicTutorScreen. Supports cached-free / Pro daily quota / credit
/// badges, fullscreen pinch-to-zoom via [ZoomableImageWidget], loading state,
/// and inline retry / upgrade CTAs.
class TutorInlineDiagramCard extends StatelessWidget {
  final String title;
  final String? imageUrl;
  final bool isFromCache;
  final bool isLoading;
  final String? errorMessage;
  final int creditCost;
  final bool isProUnlimited;
  final int proDailyLimit;
  final int proUsedToday;
  final VoidCallback onGenerateOrRetry;
  final VoidCallback? onUpgradeOrTopUp;

  const TutorInlineDiagramCard({
    super.key,
    required this.title,
    this.imageUrl,
    this.isFromCache = false,
    this.isLoading = false,
    this.errorMessage,
    this.creditCost = 3,
    this.isProUnlimited = false,
    this.proDailyLimit = 8,
    this.proUsedToday = 0,
    required this.onGenerateOrRetry,
    this.onUpgradeOrTopUp,
  });

  bool get _hasImage => imageUrl != null && imageUrl!.trim().isNotEmpty;

  bool get _isQuotaOrCreditError {
    final err = (errorMessage ?? '').toLowerCase();
    return err.contains('quota') ||
        err.contains('limit') ||
        err.contains('credit') ||
        err.contains('upgrade') ||
        err.contains('reset');
  }

  String _badgeLabel() {
    if (_hasImage) {
      return isFromCache ? 'Cached · Free' : 'Saved · Free';
    }
    if (isProUnlimited) {
      final remaining = (proDailyLimit - proUsedToday).clamp(0, proDailyLimit);
      return 'Pro · $remaining/$proDailyLimit left';
    }
    return creditCost <= 0 ? 'Free' : '$creditCost Cr';
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cs = Theme.of(context).colorScheme;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final surfaceBg = isDark ? AppColors.darkElevatedBg : AppColors.lightCanvas;

    return Container(
      margin: const EdgeInsets.only(top: 12, bottom: 8),
      decoration: BoxDecoration(
        color: surfaceBg,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(
          color: _hasImage ? accent.withValues(alpha: 0.35) : borderColor,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header strip
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
            child: Row(
              children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(
                    Icons.auto_awesome_mosaic_outlined,
                    size: 17,
                    color: accent,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'TEXTBOOK DIAGRAM',
                        style: AppTextStyles.caption(context).copyWith(
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.6,
                          color: accent,
                        ),
                      ),
                      const SizedBox(height: 1),
                      Text(
                        title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: AppTextStyles.body(context).copyWith(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w600,
                          height: 1.25,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: (_hasImage ? teal : accent).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    _badgeLabel(),
                    style: AppTextStyles.caption(context).copyWith(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: _hasImage ? teal : accent,
                    ),
                  ),
                ),
              ],
            ),
          ),

          // Body: image / loading / error / manual expand CTA
          if (_hasImage)
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 0, 10, 10),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  color: Colors.white,
                  alignment: Alignment.center,
                  child: ZoomableImageWidget(
                    imageUrl: imageUrl!,
                    maxHeight: 240,
                    fit: BoxFit.contain,
                  ),
                ),
              ),
            )
          else if (isLoading)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 2, 12, 14),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 16,
                ),
                decoration: BoxDecoration(
                  color: isDark ? AppColors.darkSurface : Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: borderColor),
                ),
                child: Row(
                  children: [
                    SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        color: accent,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        'Generating labeled textbook diagram...',
                        style: AppTextStyles.caption(context).copyWith(
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            )
          else if (errorMessage != null && errorMessage!.trim().isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: cs.errorContainer.withValues(alpha: 0.45),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: cs.error.withValues(alpha: 0.35),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      errorMessage!,
                      style: AppTextStyles.caption(context).copyWith(
                        color: cs.onErrorContainer,
                        fontSize: 12.5,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        if (_isQuotaOrCreditError && onUpgradeOrTopUp != null)
                          FilledButton.tonalIcon(
                            onPressed: onUpgradeOrTopUp,
                            icon: const Icon(Icons.bolt_rounded, size: 16),
                            label: const Text('Upgrade / Top Up'),
                            style: FilledButton.styleFrom(
                              visualDensity: VisualDensity.compact,
                            ),
                          )
                        else
                          OutlinedButton.icon(
                            onPressed: onGenerateOrRetry,
                            icon: const Icon(Icons.refresh_rounded, size: 16),
                            label: const Text('Retry Diagram'),
                            style: OutlinedButton.styleFrom(
                              visualDensity: VisualDensity.compact,
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            )
          else
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              child: OutlinedButton.icon(
                onPressed: onGenerateOrRetry,
                icon: Icon(Icons.visibility_outlined, size: 16, color: accent),
                label: Text(
                  isProUnlimited
                      ? 'View Diagram (Included in Pro)'
                      : creditCost <= 0
                          ? 'View Diagram'
                          : 'View Diagram ($creditCost AI Credits)',
                  style: TextStyle(color: accent, fontWeight: FontWeight.w600),
                ),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: accent.withValues(alpha: 0.45)),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                  minimumSize: const Size(double.infinity, 40),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
