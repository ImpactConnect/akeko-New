import 'package:flutter/material.dart';

/**
 * TutorAreaChips
 * Horizontal scrollable chips for selecting topic focus areas in AI tutoring.
 */
class TutorAreaChips extends StatelessWidget {
  final List<String> areas;
  final ValueChanged<String> onAreaSelected;
  final String? selectedArea;

  const TutorAreaChips({
    super.key,
    required this.areas,
    required this.onAreaSelected,
    this.selectedArea,
  });

  @override
  Widget build(BuildContext context) {
    if (areas.isEmpty) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      height: 48,
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: areas.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final area = areas[index];
          final isSelected = area == selectedArea;

          return FilterChip(
            label: Text(
              area,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                color: isSelected
                    ? colorScheme.primary
                    : (isDark ? Colors.grey[300] : Colors.grey[800]),
              ),
            ),
            selected: isSelected,
            onSelected: (_) => onAreaSelected(area),
            backgroundColor: isDark ? const Color(0xFF2C2C2E) : Colors.grey[100],
            selectedColor: colorScheme.primary.withOpacity(0.18),
            side: BorderSide(
              color: isSelected ? colorScheme.primary : Colors.transparent,
              width: 1.2,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
            ),
            padding: const EdgeInsets.symmetric(horizontal: 4),
          );
        },
      ),
    );
  }
}
