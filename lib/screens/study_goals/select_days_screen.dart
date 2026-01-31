import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'configure_tasks_screen.dart';

class SelectDaysScreen extends StatefulWidget {
  final String goalId;
  final String examType;
  final String? customExamName;

  const SelectDaysScreen({
    super.key,
    required this.goalId,
    required this.examType,
    this.customExamName,
  });

  @override
  State<SelectDaysScreen> createState() => _SelectDaysScreenState();
}

class _SelectDaysScreenState extends State<SelectDaysScreen> {
  final Map<DateTime, TimeOfDay> _selectedDays = {};
  late List<DateTime> _weekDays;

  @override
  void initState() {
    super.initState();
    _initializeWeekDays();
  }

  void _initializeWeekDays() {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    
    // Get remaining days of this week + next week
    _weekDays = [];
    for (int i = 0; i < 14; i++) {
      final day = today.add(Duration(days: i));
      _weekDays.add(day);
    }
  }

  void _toggleDay(DateTime day) {
    setState(() {
      if (_selectedDays.containsKey(day)) {
        _selectedDays.remove(day);
      } else {
        // Default to 9:00 AM
        _selectedDays[day] = const TimeOfDay(hour: 9, minute: 0);
      }
    });
  }

  Future<void> _pickTime(DateTime day) async {
    final currentTime = _selectedDays[day] ?? const TimeOfDay(hour: 9, minute: 0);
    final picked = await showTimePicker(
      context: context,
      initialTime: currentTime,
    );
    if (picked != null) {
      setState(() {
        _selectedDays[day] = picked;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Select Study Days'),
      ),
      body: Column(
        children: [
          // Header
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            color: isDark ? const Color(0xFF1E1E2E) : Colors.grey[50],
            child: Column(
              children: [
                Text(
                  'Tap days to select, then set a study time',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: isDark ? Colors.grey[400] : Colors.grey[600],
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  '${_selectedDays.length} days selected',
                  style: TextStyle(
                    color: primaryColor,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),

          // Days List
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _weekDays.length,
              itemBuilder: (context, index) {
                final day = _weekDays[index];
                final isSelected = _selectedDays.containsKey(day);
                final time = _selectedDays[day];
                final isToday = day.day == DateTime.now().day &&
                    day.month == DateTime.now().month &&
                    day.year == DateTime.now().year;

                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  decoration: BoxDecoration(
                    color: isSelected
                        ? primaryColor.withOpacity(0.1)
                        : (isDark ? const Color(0xFF2A2A40) : Colors.white),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isSelected
                          ? primaryColor
                          : (isDark ? Colors.white12 : Colors.grey[300]!),
                      width: isSelected ? 2 : 1,
                    ),
                  ),
                  child: ListTile(
                    onTap: () => _toggleDay(day),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 4,
                    ),
                    leading: Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: isSelected
                            ? primaryColor
                            : (isDark ? Colors.white12 : Colors.grey[100]),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            DateFormat('d').format(day),
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 18,
                              color: isSelected
                                  ? Colors.white
                                  : (isDark ? Colors.white : Colors.black87),
                            ),
                          ),
                          Text(
                            DateFormat('EEE').format(day),
                            style: TextStyle(
                              fontSize: 10,
                              color: isSelected
                                  ? Colors.white70
                                  : (isDark ? Colors.grey : Colors.grey[600]),
                            ),
                          ),
                        ],
                      ),
                    ),
                    title: Row(
                      children: [
                        Text(
                          DateFormat('EEEE').format(day),
                          style: TextStyle(
                            fontWeight: FontWeight.w600,
                            color: isSelected ? primaryColor : null,
                          ),
                        ),
                        if (isToday) ...[
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.orange,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Text(
                              'Today',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    subtitle: Text(
                      DateFormat('MMMM d, yyyy').format(day),
                      style: theme.textTheme.bodySmall,
                    ),
                    trailing: isSelected
                        ? InkWell(
                            onTap: () => _pickTime(day),
                            borderRadius: BorderRadius.circular(8),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: primaryColor.withOpacity(0.2),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.access_time,
                                      size: 16, color: primaryColor),
                                  const SizedBox(width: 4),
                                  Text(
                                    time!.format(context),
                                    style: TextStyle(
                                      color: primaryColor,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          )
                        : Icon(
                            Icons.add_circle_outline,
                            color: isDark ? Colors.grey : Colors.grey[400],
                          ),
                  ),
                );
              },
            ),
          ),

          // Bottom Button
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withOpacity(0.1),
                  blurRadius: 10,
                  offset: const Offset(0, -4),
                ),
              ],
            ),
            child: SafeArea(
              child: SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _selectedDays.isEmpty
                      ? null
                      : () {
                          // Convert to sorted list
                          final sortedDays = _selectedDays.entries.toList()
                            ..sort((a, b) => a.key.compareTo(b.key));

                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => ConfigureTasksScreen(
                                goalId: widget.goalId,
                                examType: widget.examType,
                                customExamName: widget.customExamName,
                                selectedDays: Map.fromEntries(sortedDays),
                              ),
                            ),
                          );
                        },
                  icon: const Icon(Icons.arrow_forward),
                  label: Text(
                    _selectedDays.isEmpty
                        ? 'Select at least one day'
                        : 'Configure ${_selectedDays.length} day${_selectedDays.length > 1 ? 's' : ''}',
                  ),
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
