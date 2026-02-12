import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import 'section_header.dart';
import '../../services/study_goals_service.dart';
import '../../models/study_goal.dart';
import '../../models/goal_task.dart';

/// Homepage widget showing Study Goals summary and upcoming tasks
class StudyGoalsSummaryWidget extends StatefulWidget {
  const StudyGoalsSummaryWidget({super.key});

  @override
  State<StudyGoalsSummaryWidget> createState() =>
      _StudyGoalsSummaryWidgetState();
}

class _StudyGoalsSummaryWidgetState extends State<StudyGoalsSummaryWidget>
    with AutomaticKeepAliveClientMixin {
  final _goalsService = StudyGoalsService();
  List<StudyGoal> _goals = [];
  List<GoalTask> _upcomingTasks = [];
  bool _isLoading = true;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    final userId = FirebaseAuth.instance.currentUser?.uid;
    if (userId == null) {
      setState(() => _isLoading = false);
      return;
    }

    try {
      final goals = await _goalsService.getActiveGoals(userId);
      final tasks = await _goalsService.getUpcomingTasksForUser(
        userId,
        limit: 3,
      );

      if (mounted) {
        setState(() {
          _goals = goals;
          _upcomingTasks = tasks;
          _isLoading = false;
        });
      }
    } catch (e) {
      debugPrint('Error loading study goals summary: $e');
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context); // Required for AutomaticKeepAliveClientMixin
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    // Don't show if no goals
    if (!_isLoading && _goals.isEmpty) {
      return const SizedBox.shrink();
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionHeader(
            title: 'Smart Study Planner',
            icon: Icons.flag_rounded,
            iconColor: Colors.green,
            iconBgColor: Colors.green.withOpacity(0.15),
          ),

          if (_isLoading)
            _buildLoadingState(isDark)
          else
            _buildContent(theme, isDark, primaryColor),
        ],
      ),
    );
  }

  Widget _buildLoadingState(bool isDark) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: isDark ? Colors.white10 : Colors.grey[200]!),
      ),
      child: const Center(
        child: SizedBox(
          height: 20,
          width: 20,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      ),
    );
  }

  Widget _buildContent(ThemeData theme, bool isDark, Color primaryColor) {
    // Calculate stats
    int totalTasks = 0;
    int completedTasks = 0;
    int activeGoalsCount = _goals.length;

    for (final goal in _goals) {
      totalTasks += goal.totalTasksCount;
      completedTasks += goal.completedTasksCount;
    }

    final progressPercent = totalTasks > 0
        ? (completedTasks > totalTasks
              ? 100
              : (completedTasks / totalTasks * 100).round())
        : 0;

    // Sanitize display value for "Completed" text
    final displayCompleted = completedTasks > totalTasks
        ? totalTasks
        : completedTasks;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: isDark ? Colors.white10 : Colors.grey[200]!),
        boxShadow: isDark
            ? null
            : [
                BoxShadow(
                  color: Colors.black.withOpacity(0.05),
                  blurRadius: 10,
                  offset: const Offset(0, 4),
                ),
              ],
      ),
      child: Column(
        children: [
          // Stats Row
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                _buildStatItem(
                  icon: Icons.flag,
                  label: 'Active Goals',
                  value: '$activeGoalsCount',
                  color: Colors.green,
                  theme: theme,
                ),
                Container(
                  width: 1,
                  height: 40,
                  color: isDark ? Colors.white10 : Colors.grey[200],
                ),
                _buildStatItem(
                  icon: Icons.trending_up,
                  label: 'Progress',
                  value: '$progressPercent%',
                  color: primaryColor,
                  theme: theme,
                ),
                Container(
                  width: 1,
                  height: 40,
                  color: isDark ? Colors.white10 : Colors.grey[200],
                ),
                _buildStatItem(
                  icon: Icons.check_circle,
                  label: 'Completed',
                  value: '$displayCompleted/$totalTasks',
                  color: Colors.blue,
                  theme: theme,
                ),
              ],
            ),
          ),

          // Divider
          Container(
            height: 1,
            color: isDark ? Colors.white10 : Colors.grey[200],
          ),

          // Upcoming Tasks
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Upcoming Tasks',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                if (_upcomingTasks.isEmpty)
                  _buildNoTasksMessage(theme, isDark)
                else
                  ..._upcomingTasks
                      .take(2)
                      .map(
                        (task) =>
                            _buildTaskItem(task, theme, isDark, primaryColor),
                      ),

                // View All link at bottom
                const SizedBox(height: 8),
                Center(
                  child: TextButton.icon(
                    onPressed: () =>
                        Navigator.pushNamed(context, '/study-goals'),
                    icon: const Icon(Icons.arrow_forward, size: 16),
                    label: const Text('View All Goals & Tasks'),
                    style: TextButton.styleFrom(foregroundColor: primaryColor),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatItem({
    required IconData icon,
    required String label,
    required String value,
    required Color color,
    required ThemeData theme,
  }) {
    return Expanded(
      child: Column(
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(height: 4),
          Text(
            value,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          Text(
            label,
            style: theme.textTheme.bodySmall?.copyWith(
              color: Colors.grey,
              fontSize: 10,
            ),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }

  Widget _buildNoTasksMessage(ThemeData theme, bool isDark) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Icon(Icons.info_outline, color: Colors.grey[400], size: 20),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              'No upcoming tasks. Add tasks to your goals!',
              style: theme.textTheme.bodySmall?.copyWith(
                color: Colors.grey[500],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTaskItem(
    GoalTask task,
    ThemeData theme,
    bool isDark,
    Color primaryColor,
  ) {
    final isToday = _isToday(task.date);

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
        borderRadius: BorderRadius.circular(12),
        border: isToday
            ? Border.all(color: primaryColor.withOpacity(0.5))
            : null,
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: primaryColor.withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(
              _getActivityIcon(task.activityType),
              color: primaryColor,
              size: 18,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  task.subject,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  '${task.activityType.displayName} • ${DateFormat('MMM d').format(task.date)}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: Colors.grey,
                    fontSize: 11,
                  ),
                ),
              ],
            ),
          ),
          if (isToday)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: primaryColor.withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                'Today',
                style: TextStyle(
                  color: primaryColor,
                  fontSize: 10,
                  fontWeight: FontWeight.bold,
                ),
              ),
            )
          else
            Text(
              task.displayTime,
              style: TextStyle(color: Colors.grey[500], fontSize: 11),
            ),
        ],
      ),
    );
  }

  bool _isToday(DateTime date) {
    final now = DateTime.now();
    return date.year == now.year &&
        date.month == now.month &&
        date.day == now.day;
  }

  IconData _getActivityIcon(GoalActivityType type) {
    switch (type) {
      case GoalActivityType.topicStudy:
        return Icons.school;
      case GoalActivityType.pastQuestions:
        return Icons.history_edu;
      case GoalActivityType.weaknessFocus:
        return Icons.track_changes;
      case GoalActivityType.notePractice:
        return Icons.note_alt;
    }
  }
}
