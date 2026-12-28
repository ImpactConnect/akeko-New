import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Grid navigation bottom sheet for jump-to-question in Exam, Practice, and
/// JAMB Marathon sessions. Supports All / Unanswered / Flagged filter pills.
class ExamGridNavigator extends StatefulWidget {
  final int totalQuestions;
  final int currentIndex;
  final Map<int, dynamic> answers;
  final Set<int> flaggedQuestions;
  final ValueChanged<int> onSelectQuestion;

  const ExamGridNavigator({
    super.key,
    required this.totalQuestions,
    required this.currentIndex,
    required this.answers,
    required this.flaggedQuestions,
    required this.onSelectQuestion,
  });

  @override
  State<ExamGridNavigator> createState() => _ExamGridNavigatorState();
}

class _ExamGridNavigatorState extends State<ExamGridNavigator> {
  String _filter = 'all'; // 'all' | 'unanswered' | 'flagged'

  bool _isAnswered(int index) {
    final v = widget.answers[index];
    return v != null && v.toString().trim().isNotEmpty;
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final surfaceAlt = isDark ? AppColors.darkElevatedBg : AppColors.lightCanvas;

    final indices = List<int>.generate(widget.totalQuestions, (i) => i).where((i) {
      if (_filter == 'unanswered') return !_isAnswered(i);
      if (_filter == 'flagged') return widget.flaggedQuestions.contains(i);
      return true;
    }).toList();

    final answeredCount = List<int>.generate(widget.totalQuestions, (i) => i)
        .where(_isAnswered)
        .length;

    return Container(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkDialogBg : Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey[400],
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          const SizedBox(height: 14),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Question Navigator',
                style: AppTextStyles.heading2(context).copyWith(fontSize: 18),
              ),
              Text(
                '$answeredCount / ${widget.totalQuestions} answered',
                style: AppTextStyles.caption(context),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              for (final entry in [
                ('all', 'All (${widget.totalQuestions})'),
                ('unanswered', 'Unanswered (${widget.totalQuestions - answeredCount})'),
                ('flagged', 'Flagged (${widget.flaggedQuestions.length})'),
              ])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    visualDensity: VisualDensity.compact,
                    label: Text(entry.$2, style: const TextStyle(fontSize: 12)),
                    selected: _filter == entry.$1,
                    onSelected: (_) => setState(() => _filter = entry.$1),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _buildLegend(accent, 'Current'),
              _buildLegend(teal, 'Answered'),
              _buildLegend(borderColor, 'Unanswered'),
              _buildLegend(const Color(0xFFD97706), 'Flagged'),
            ],
          ),
          const SizedBox(height: 14),
          if (indices.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 24),
              child: Text(
                'No questions match this filter.',
                style: AppTextStyles.caption(context),
              ),
            )
          else
            ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.of(context).size.height * 0.42,
              ),
              child: GridView.builder(
                shrinkWrap: true,
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 6,
                  crossAxisSpacing: 8,
                  mainAxisSpacing: 8,
                  childAspectRatio: 1,
                ),
                itemCount: indices.length,
                itemBuilder: (context, idx) {
                  final qIndex = indices[idx];
                  final isCurrent = qIndex == widget.currentIndex;
                  final isAnswered = _isAnswered(qIndex);
                  final isFlagged = widget.flaggedQuestions.contains(qIndex);

                  Color bgColor;
                  Color textColor;
                  Border? border;

                  if (isCurrent) {
                    bgColor = accent;
                    textColor =
                        isDark ? AppColors.darkAccentOnFill : Colors.white;
                  } else if (isFlagged) {
                    bgColor = const Color(0xFFD97706).withValues(alpha: 0.18);
                    textColor = isDark
                        ? const Color(0xFFFBBF24)
                        : const Color(0xFFB45309);
                    border = Border.all(
                      color: const Color(0xFFD97706),
                      width: 1.5,
                    );
                  } else if (isAnswered) {
                    bgColor = teal.withValues(alpha: 0.16);
                    textColor = teal;
                    border = Border.all(color: teal, width: 1);
                  } else {
                    bgColor = surfaceAlt;
                    textColor =
                        isDark ? AppColors.darkTextMuted : AppColors.gray;
                    border = Border.all(color: borderColor);
                  }

                  return InkWell(
                    onTap: () {
                      Navigator.pop(context);
                      widget.onSelectQuestion(qIndex);
                    },
                    borderRadius: BorderRadius.circular(8),
                    child: Container(
                      decoration: BoxDecoration(
                        color: bgColor,
                        borderRadius: BorderRadius.circular(8),
                        border: border,
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        '${qIndex + 1}',
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight:
                              isCurrent ? FontWeight.w800 : FontWeight.w600,
                          color: textColor,
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildLegend(Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 11,
          height: 11,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        const SizedBox(width: 4),
        Text(label, style: const TextStyle(fontSize: 11.5)),
      ],
    );
  }
}
