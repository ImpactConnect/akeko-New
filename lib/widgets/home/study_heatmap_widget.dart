import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class StudyHeatmapWidget extends StatefulWidget {
  final Map<DateTime, int> activityData;
  final String title;
  final VoidCallback? onTap;

  const StudyHeatmapWidget({
    super.key,
    required this.activityData,
    this.title = 'Study Consistency',
    this.onTap,
  });

  @override
  State<StudyHeatmapWidget> createState() => _StudyHeatmapWidgetState();
}

class _StudyHeatmapWidgetState extends State<StudyHeatmapWidget> {
  String _selectedFilter = 'Last 3 months';
  final _filters = [
    'This Week',
    'This Month',
    'Last Month',
    'Last 3 months',
    'Last 6 months',
    'Last 1 year',
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    // Determine Date Range based on Filter
    final now = DateTime.now();
    DateTime startDate;
    DateTime endDate = DateTime(now.year, now.month, now.day);
    
    if (_selectedFilter == 'This Week') {
      // Find previous Monday
      startDate = endDate.subtract(Duration(days: endDate.weekday - 1));
      // End date is today (or end of week? Let's show up to today)
    } else if (_selectedFilter == 'This Month') {
      startDate = DateTime(now.year, now.month, 1);
    } else if (_selectedFilter == 'Last Month') {
      final lastMonth = DateTime(now.year, now.month - 1, 1);
      startDate = lastMonth;
      endDate = DateTime(now.year, now.month, 0); // Last day of last month
    } else if (_selectedFilter == 'Last 6 months') {
      startDate = endDate.subtract(const Duration(days: 180));
    } else if (_selectedFilter == 'Last 1 year') {
      startDate = endDate.subtract(const Duration(days: 365));
    } else {
      // Default: Last 3 months (91 days)
      startDate = endDate.subtract(const Duration(days: 91));
    }

    // Prepare Grid Data
    // We want columns to be Days if "This Month" (Vertical list?) or Standard Heatmap?
    // Standard Heatmap: Columns = Weeks, Rows = Days (Mon-Sun).
    // User asked for "date under each column". 
    // Let's stick to Week Columns for longer ranges, Day Columns for short ranges?
    // User image shows a grid. Let's keep standard heatmap but adjustable.
    
    final weeks = <Map<String, dynamic>>[]; // {days: List<DateTime?>, label: String}
    
    // Align start date to Monday for consistent grid
    var current = startDate;
    while (current.weekday != DateTime.monday) {
      current = current.subtract(const Duration(days: 1));
    }

    List<DateTime?> currentWeekDays = [];
    
    while (current.isBefore(endDate) || current.isAtSameMomentAs(endDate)) {
      if (currentWeekDays.length == 7) {
        weeks.add({
          'days': currentWeekDays,
          'label': DateFormat('MMM d').format(currentWeekDays.first!),
        });
        currentWeekDays = [];
      }
      currentWeekDays.add(current);
      current = current.add(const Duration(days: 1));
    }
    // Add trailing week
    if (currentWeekDays.isNotEmpty) {
      // Pad with nulls
      final weekStart = currentWeekDays.first!;
      while (currentWeekDays.length < 7) {
        currentWeekDays.add(null);
      }
      weeks.add({
        'days': currentWeekDays,
        'label': DateFormat('MMM d').format(weekStart),
      });
    }

    return Card(
      elevation: 0,
      color: theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: theme.colorScheme.outlineVariant.withOpacity(0.5),
        ),
      ),
      child: InkWell(
        onTap: widget.onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header & Filter
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                   Row(
                    children: [
                      Icon(
                        Icons.local_fire_department_rounded,
                        color: Colors.orange.shade400,
                        size: 20,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        widget.title,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                  // Filter Dropdown
                  Container(
                    height: 32,
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.surfaceContainerHighest.withOpacity(0.5),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                        value: _selectedFilter,
                        icon: const Icon(Icons.arrow_drop_down, size: 18),
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontWeight: FontWeight.w600,
                          color: theme.textTheme.bodyMedium?.color,
                        ),
                        onChanged: (val) {
                          if (val != null) setState(() => _selectedFilter = val);
                        },
                        items: _filters.map((f) => DropdownMenuItem(
                          value: f,
                          child: Text(f),
                        )).toList(),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              
              // Heatmap Content
              LayoutBuilder(
                builder: (context, constraints) {
                  // Calculate square size to fill width?
                  // Or just use fixed size and verify it fits. 
                  // If "Last 3 months", that's ~13 weeks. 
                  // Available width ~350px. 350 / 13 = 26px per column.
                  // Default size 12px + 4px margin = 16px. It fits easily.
                  // We can make them bigger!
                  
                  final availableWidth = constraints.maxWidth;
                  final numCols = weeks.length;
                  final itemWidth = (availableWidth / numCols).clamp(16.0, 30.0);
                  final squareSize = itemWidth - 4; // 2px margin each side

                  return SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    reverse: true, // Show newest on right
                    physics: const BouncingScrollPhysics(),
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minWidth: constraints.maxWidth),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween, // Spread out to fill
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: weeks.map((weekData) {
                          final days = weekData['days'] as List<DateTime?>;
                          final label = weekData['label'] as String;
                          
                          return Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              ...List.generate(7, (dayIndex) {
                                final date = days[dayIndex];
                                if (date == null) {
                                  return SizedBox(width: squareSize + 4, height: squareSize + 4);
                                }
                                
                                // Hide days before start date (padding)
                                if (date.isBefore(startDate)) {
                                   return Container(
                                     width: squareSize, 
                                     height: squareSize, 
                                     margin: const EdgeInsets.all(2),
                                   );
                                }

                                final count = widget.activityData[date] ?? 0;
                                return Tooltip(
                                  message: '${DateFormat('MMM d').format(date)}: $count activities',
                                  child: Container(
                                    width: squareSize,
                                    height: squareSize,
                                    margin: const EdgeInsets.all(2),
                                    decoration: BoxDecoration(
                                      color: _getColorForCount(count, isDark, theme),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                  ),
                                );
                              }),
                              const SizedBox(height: 6),
                              // Date Label (Show only every 2nd or 3rd to avoid clutter if tight?)
                              // Or show month abbr if it changes?
                              // User asked for "date under each column".
                              Text(
                                label,
                                style: theme.textTheme.labelSmall?.copyWith(
                                  fontSize: 9,
                                  color: theme.textTheme.bodySmall?.color?.withOpacity(0.7),
                                ),
                              ),
                            ],
                          );
                        }).toList(),
                      ),
                    ),
                  );
                }
              ),
              
              const SizedBox(height: 12),
              // Legend
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text('Less', style: theme.textTheme.bodySmall?.copyWith(fontSize: 10)),
                  const SizedBox(width: 4),
                  _buildLegendBox(0, isDark, theme),
                  _buildLegendBox(2, isDark, theme),
                  _buildLegendBox(4, isDark, theme),
                  _buildLegendBox(6, isDark, theme),
                  const SizedBox(width: 4),
                  Text('More', style: theme.textTheme.bodySmall?.copyWith(fontSize: 10)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLegendBox(int level, bool isDark, ThemeData theme) {
    return Container(
      width: 10,
      height: 10,
      margin: const EdgeInsets.symmetric(horizontal: 1.5),
      decoration: BoxDecoration(
        color: _getColorForCount(level, isDark, theme),
        borderRadius: BorderRadius.circular(2),
      ),
    );
  }

  Color _getColorForCount(int count, bool isDark, ThemeData theme) {
    if (count == 0) {
      return isDark ? const Color(0xFF2D2D2D).withOpacity(0.5) : const Color(0xFFEBEDF0);
    }
    final baseColor = theme.colorScheme.primary; 
    
    if (count <= 1) return baseColor.withOpacity(0.3);
    if (count <= 3) return baseColor.withOpacity(0.5);
    if (count <= 5) return baseColor.withOpacity(0.7);
    return baseColor;
  }
}
