import 'package:flutter/material.dart';

/**
 * ExamGridNavigator
 * Grid navigation sheet for jump-to-question in exam prep sessions.
 * Displays answered, unanswered, flagged, and active questions with a clear legend.
 */
class ExamGridNavigator extends StatelessWidget {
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
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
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
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Question Navigator',
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              Text(
                '${answers.length} of $totalQuestions answered',
                style: TextStyle(fontSize: 12, color: Colors.grey[600]),
              ),
            ],
          ),
          const SizedBox(height: 14),
          // Legend
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _buildLegend(colorScheme.primary, 'Current'),
              _buildLegend(Colors.green[600]!, 'Answered'),
              _buildLegend(Colors.grey[300]!, 'Unanswered', isBorderOnly: isDark),
              _buildLegend(Colors.amber[700]!, 'Flagged'),
            ],
          ),
          const SizedBox(height: 16),
          ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.of(context).size.height * 0.45,
            ),
            child: GridView.builder(
              shrinkWrap: true,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 6,
                crossAxisSpacing: 8,
                mainAxisSpacing: 8,
                childAspectRatio: 1,
              ),
              itemCount: totalQuestions,
              itemBuilder: (context, index) {
                final isCurrent = index == currentIndex;
                final isAnswered = answers.containsKey(index) &&
                    answers[index] != null &&
                    answers[index].toString().trim().isNotEmpty;
                final isFlagged = flaggedQuestions.contains(index);

                Color bgColor;
                Color textColor;
                Border? border;

                if (isCurrent) {
                  bgColor = colorScheme.primary;
                  textColor = Colors.white;
                } else if (isFlagged) {
                  bgColor = Colors.amber[100]!;
                  textColor = Colors.amber[900]!;
                  border = Border.all(color: Colors.amber[700]!, width: 1.5);
                } else if (isAnswered) {
                  bgColor = Colors.green[100]!;
                  textColor = Colors.green[900]!;
                  border = Border.all(color: Colors.green[600]!, width: 1);
                } else {
                  bgColor = isDark ? const Color(0xFF2C2C2E) : Colors.grey[100]!;
                  textColor = isDark ? Colors.grey[300]! : Colors.grey[700]!;
                  border = Border.all(color: Colors.grey[300]!);
                }

                return InkWell(
                  onTap: () {
                    Navigator.pop(context);
                    onSelectQuestion(index);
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
                      '${index + 1}',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: isCurrent ? FontWeight.bold : FontWeight.w500,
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

  Widget _buildLegend(Color color, String label, {bool isBorderOnly = false}) {
    return Row(
      children: [
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(
            color: isBorderOnly ? Colors.transparent : color,
            borderRadius: BorderRadius.circular(3),
            border: Border.all(color: color, width: 1.5),
          ),
        ),
        const SizedBox(width: 4),
        Text(label, style: const TextStyle(fontSize: 11)),
      ],
    );
  }
}
