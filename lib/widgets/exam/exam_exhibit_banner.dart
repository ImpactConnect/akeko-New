import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../math_markdown_body.dart';
import '../zoomable_image_widget.dart';

/// Shared collapsible Exhibit / Passage / Diagram reference card for chained
/// and passage-based exam questions. Supports A-/A+ text scaling,
/// `MathMarkdownBody`, and fullscreen pinch-zoom via `ZoomableImageWidget`.
class ExamExhibitBanner extends StatefulWidget {
  final String? stimulusTitle;
  final String? stimulusType;
  final String? passage;
  final String? imageUrl;
  final int? groupIndex;
  final int? groupSize;

  const ExamExhibitBanner({
    super.key,
    this.stimulusTitle,
    this.stimulusType,
    this.passage,
    this.imageUrl,
    this.groupIndex,
    this.groupSize,
  });

  @override
  State<ExamExhibitBanner> createState() => _ExamExhibitBannerState();
}

class _ExamExhibitBannerState extends State<ExamExhibitBanner> {
  bool _expanded = true;
  double _fontScale = 1.0;

  @override
  Widget build(BuildContext context) {
    final hasPassage = widget.passage != null && widget.passage!.trim().isNotEmpty;
    final hasImage = widget.imageUrl != null && widget.imageUrl!.trim().isNotEmpty;
    if (!hasPassage && !hasImage) return const SizedBox.shrink();

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final bg = isDark ? AppColors.darkElevatedBg : AppColors.lightCanvas;

    final hasChain = (widget.groupSize ?? 0) > 1 && (widget.groupIndex ?? 0) > 0;
    final headerTitle = (widget.stimulusTitle?.trim().isNotEmpty ?? false)
        ? widget.stimulusTitle!.trim()
        : (hasPassage ? 'Reference Passage' : 'Reference Diagram');

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: accent.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: () => setState(() => _expanded = !_expanded),
            borderRadius: BorderRadius.circular(AppRadius.md),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                children: [
                  Icon(
                    hasImage && !hasPassage
                        ? Icons.image_outlined
                        : Icons.article_outlined,
                    size: 17,
                    color: accent,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          headerTitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTextStyles.body(context).copyWith(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w700,
                            color: accent,
                          ),
                        ),
                        if (hasChain)
                          Text(
                            'Chained Exhibit · Q${widget.groupIndex} of ${widget.groupSize}',
                            style: AppTextStyles.caption(context).copyWith(
                              fontSize: 11.5,
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (hasPassage && _expanded) ...[
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'Decrease text size',
                      icon: const Text(
                        'A-',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                      ),
                      onPressed: _fontScale <= 0.85
                          ? null
                          : () => setState(() => _fontScale -= 0.1),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'Increase text size',
                      icon: const Text(
                        'A+',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                      ),
                      onPressed: _fontScale >= 1.35
                          ? null
                          : () => setState(() => _fontScale += 0.1),
                    ),
                  ],
                  Icon(
                    _expanded ? Icons.expand_less : Icons.expand_more,
                    color: accent,
                  ),
                ],
              ),
            ),
          ),
          if (_expanded) ...[
            Divider(height: 1, color: borderColor),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (hasImage) ...[
                    ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        color: Colors.white,
                        alignment: Alignment.center,
                        child: ZoomableImageWidget(
                          imageUrl: widget.imageUrl!,
                          maxHeight: 220,
                        ),
                      ),
                    ),
                    if (hasPassage) const SizedBox(height: 10),
                  ],
                  if (hasPassage)
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxHeight: 240),
                      child: SingleChildScrollView(
                        child: MediaQuery(
                          data: MediaQuery.of(context).copyWith(
                            textScaler: TextScaler.linear(_fontScale),
                          ),
                          child: MathMarkdownBody(data: widget.passage!),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
