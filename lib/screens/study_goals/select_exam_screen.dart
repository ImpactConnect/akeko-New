import 'package:flutter/material.dart';
import 'select_days_screen.dart';

class SelectExamScreen extends StatefulWidget {
  final String goalId;
  final String examType;
  final String? customExamName;

  const SelectExamScreen({
    super.key,
    required this.goalId,
    required this.examType,
    this.customExamName,
  });

  @override
  State<SelectExamScreen> createState() => _SelectExamScreenState();
}

class _SelectExamScreenState extends State<SelectExamScreen> {
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    // Display the exam type that was selected when creating the goal
    final examName = widget.examType == 'custom'
        ? widget.customExamName ?? 'Custom Exam'
        : widget.examType;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Add Study Tasks'),
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Header
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: isDark
                      ? [primaryColor.withOpacity(0.3), primaryColor.withOpacity(0.1)]
                      : [primaryColor.withOpacity(0.15), primaryColor.withOpacity(0.05)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Column(
                children: [
                  Icon(Icons.school, size: 48, color: primaryColor),
                  const SizedBox(height: 12),
                  Text(
                    'Preparing for $examName',
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Schedule study activities for the upcoming week',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: isDark ? Colors.grey[400] : Colors.grey[600],
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
            
            const SizedBox(height: 32),
            
            Text(
              'How to add tasks:',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 16),
            
            _buildStepItem(
              number: '1',
              title: 'Select Days',
              description: 'Choose which days of the week you want to study',
              icon: Icons.calendar_today,
              primaryColor: primaryColor,
              theme: theme,
              isDark: isDark,
            ),
            _buildStepItem(
              number: '2',
              title: 'Set Times',
              description: 'Pick a time for each study session',
              icon: Icons.access_time,
              primaryColor: primaryColor,
              theme: theme,
              isDark: isDark,
            ),
            _buildStepItem(
              number: '3',
              title: 'Choose Activities',
              description: 'Select what to study: topics, past questions, or focus areas',
              icon: Icons.task_alt,
              primaryColor: primaryColor,
              theme: theme,
              isDark: isDark,
            ),
            
            const Spacer(),
            
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => SelectDaysScreen(
                        goalId: widget.goalId,
                        examType: widget.examType,
                        customExamName: widget.customExamName,
                      ),
                    ),
                  );
                },
                icon: const Icon(Icons.arrow_forward),
                label: const Text('Select Days'),
                style: FilledButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStepItem({
    required String number,
    required String title,
    required String description,
    required IconData icon,
    required Color primaryColor,
    required ThemeData theme,
    required bool isDark,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: primaryColor.withOpacity(0.1),
              shape: BoxShape.circle,
            ),
            child: Center(
              child: Text(
                number,
                style: TextStyle(
                  color: primaryColor,
                  fontWeight: FontWeight.bold,
                  fontSize: 18,
                ),
              ),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
                Text(
                  description,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: isDark ? Colors.grey[400] : Colors.grey[600],
                  ),
                ),
              ],
            ),
          ),
          Icon(icon, color: primaryColor.withOpacity(0.5)),
        ],
      ),
    );
  }
}
