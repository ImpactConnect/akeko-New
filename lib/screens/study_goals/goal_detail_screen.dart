import 'package:flutter/material.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../../models/study_goal.dart';
import '../../models/goal_task.dart';
import '../../services/study_goals_service.dart';
import 'select_exam_screen.dart';
import 'task_execution_screen.dart';
import 'weekly_report_screen.dart';

class GoalDetailScreen extends StatefulWidget {
  final String goalId;

  const GoalDetailScreen({super.key, required this.goalId});

  @override
  State<GoalDetailScreen> createState() => _GoalDetailScreenState();
}

class _GoalDetailScreenState extends State<GoalDetailScreen> {
  final _goalsService = StudyGoalsService();
  StudyGoal? _goal;
  List<GoalTask> _tasks = [];
  Map<String, dynamic> _weeklyStats = {};
  bool _isLoading = true;
  
  // AI Coach state
  String? _aiCoachInsight;
  bool _loadingAIInsight = false;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    try {
      final goal = await _goalsService.getGoalById(widget.goalId);
      final tasks = await _goalsService.getTasksForGoal(widget.goalId);
      final weeklyStats = await _goalsService.getWeeklyStats(widget.goalId);

      setState(() {
        _goal = goal;
        _tasks = tasks;
        _weeklyStats = weeklyStats;
        _isLoading = false;
      });
      
      // Fetch AI Coach insight
      _fetchAICoachInsight();
    } catch (e) {
      debugPrint('Error loading goal details: $e');
      setState(() => _isLoading = false);
    }
  }

  Future<void> _fetchAICoachInsight() async {
    if (_loadingAIInsight) return;
    
    setState(() => _loadingAIInsight = true);
    try {
      final result = await FirebaseFunctions.instance
          .httpsCallable('getGoalDetailCoachInsight')
          .call({'goalId': widget.goalId});
      
      final insight = result.data['insight'] as String?;
      if (mounted && insight != null) {
        setState(() {
          _aiCoachInsight = insight;
          _loadingAIInsight = false;
        });
      }
    } catch (e) {
      debugPrint('Error fetching AI Coach insight: $e');
      if (mounted) setState(() => _loadingAIInsight = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    if (_isLoading) {
      return Scaffold(
        appBar: AppBar(),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (_goal == null) {
      return Scaffold(
        appBar: AppBar(),
        body: const Center(child: Text('Goal not found')),
      );
    }

    final goal = _goal!;

    return Scaffold(
      appBar: AppBar(
        title: Text(goal.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          PopupMenuButton<String>(
            onSelected: (value) => _handleMenuAction(value),
            itemBuilder: (context) => [
              const PopupMenuItem(value: 'pause', child: Text('Pause Goal')),
              const PopupMenuItem(value: 'complete', child: Text('Mark Complete')),
              const PopupMenuItem(
                value: 'delete',
                child: Text('Delete Goal', style: TextStyle(color: Colors.red)),
              ),
            ],
          ),
        ],
      ),
      body: SingleChildScrollView(
        physics: const BouncingScrollPhysics(),
        padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Progress Header
              _buildProgressHeader(goal, theme, isDark, primaryColor),
              const SizedBox(height: 24),

              // AI Coach Section (always show with dynamic recommendations)
              _buildAICoachCard(goal, theme, isDark, primaryColor),
              const SizedBox(height: 24),

              // Weekly Stats
              _buildWeeklyStatsCard(theme, isDark, primaryColor),
              const SizedBox(height: 24),

              // Objectives
              _buildObjectivesSection(goal, theme, isDark, primaryColor),
              const SizedBox(height: 24),

              // Tasks Section
              _buildTasksSection(theme, isDark, primaryColor),
            ],
          ),
        ),

      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final result = await Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => SelectExamScreen(
                goalId: widget.goalId,
                examType: goal.examType,
                customExamName: goal.customExamName,
              ),
            ),
          );
          if (result == true) {
            _loadData();
          }
        },
        icon: const Icon(Icons.add),
        label: const Text('Add Tasks'),
      ),
    );
  }

  Widget _buildProgressHeader(StudyGoal goal, ThemeData theme, bool isDark, Color primaryColor) {
    final progress = goal.progressPercentage;
    final daysLeft = goal.daysRemaining;

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: isDark
              ? [primaryColor.withOpacity(0.3), primaryColor.withOpacity(0.1)]
              : [primaryColor.withOpacity(0.15), primaryColor.withOpacity(0.05)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        children: [
          Row(
            children: [
              // Progress Circle
              SizedBox(
                width: 80,
                height: 80,
                child: Stack(
                  children: [
                    SizedBox(
                      width: 80,
                      height: 80,
                      child: CircularProgressIndicator(
                        value: progress / 100,
                        strokeWidth: 8,
                        backgroundColor: isDark ? Colors.white12 : Colors.grey[300],
                        valueColor: AlwaysStoppedAnimation(primaryColor),
                      ),
                    ),
                    Center(
                      child: Text(
                        '${progress.round()}%',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 20),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      goal.examDisplayName,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: primaryColor,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Deadline: ${DateFormat('MMM d, yyyy').format(goal.deadline)}',
                      style: theme.textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      daysLeft >= 0 ? '$daysLeft days remaining' : 'Overdue by ${-daysLeft} days',
                      style: TextStyle(
                        color: daysLeft < 0
                            ? Colors.red
                            : (daysLeft <= 7 ? Colors.orange : Colors.green),
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          // Stats Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _buildMiniStat('Completed', '${goal.completedTasksCount}', Icons.check_circle, Colors.green),
              _buildMiniStat('Total', '${goal.totalTasksCount}', Icons.list_alt, Colors.blue),
              _buildMiniStat('Streak', '${goal.currentStreak}', Icons.local_fire_department, Colors.orange),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildMiniStat(String label, String value, IconData icon, Color color) {
    return Column(
      children: [
        Icon(icon, color: color, size: 24),
        const SizedBox(height: 4),
        Text(value, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
        Text(label, style: TextStyle(fontSize: 12, color: Colors.grey[600])),
      ],
    );
  }

  Widget _buildAICoachCard(StudyGoal goal, ThemeData theme, bool isDark, Color primaryColor) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            Colors.purple.withOpacity(isDark ? 0.3 : 0.15),
            Colors.blue.withOpacity(isDark ? 0.2 : 0.08),
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: Colors.purple.withOpacity(0.3),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.purple.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.psychology, color: Colors.purple, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'AI Study Coach',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              if (_loadingAIInsight)
                const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
            ],
          ),
          const SizedBox(height: 12),
          if (_loadingAIInsight && _aiCoachInsight == null)
            Text(
              'Analyzing your goal progress...',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: Colors.grey,
                fontStyle: FontStyle.italic,
              ),
            )
          else if (_aiCoachInsight != null)
            Text(
              _aiCoachInsight!,
              style: theme.textTheme.bodyMedium?.copyWith(
                height: 1.5,
              ),
            )
          else
            Text(
              '🎯 Keep up the consistent effort with your goal!',
              style: theme.textTheme.bodyMedium?.copyWith(
                height: 1.4,
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildWeeklyStatsCard(ThemeData theme, bool isDark, Color primaryColor) {
    final completed = _weeklyStats['completed'] ?? 0;
    final missed = _weeklyStats['missed'] ?? 0;
    final pending = _weeklyStats['pending'] ?? 0;
    final total = completed + missed + pending;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isDark ? Colors.white12 : Colors.grey[200]!,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'This Week',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _buildWeekStatItem('Completed', completed, Colors.green, total),
              _buildWeekStatItem('Missed', missed, Colors.red, total),
              _buildWeekStatItem('Pending', pending, Colors.orange, total),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildWeekStatItem(String label, int value, Color color, int total) {
    final percent = total > 0 ? (value / total * 100).round() : 0;
    return Expanded(
      child: Column(
        children: [
          Text(
            '$value',
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
          Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey)),
          const SizedBox(height: 4),
          LinearProgressIndicator(
            value: total > 0 ? value / total : 0,
            backgroundColor: Colors.grey[300],
            valueColor: AlwaysStoppedAnimation(color),
          ),
        ],
      ),
    );
  }

  Widget _buildObjectivesSection(StudyGoal goal, ThemeData theme, bool isDark, Color primaryColor) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Objectives',
          style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        ...goal.objectives.map((obj) => Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Icon(Icons.flag, color: primaryColor, size: 20),
                  const SizedBox(width: 12),
                  Expanded(child: Text(obj)),
                ],
              ),
            )),
      ],
    );
  }

  Widget _buildTasksSection(ThemeData theme, bool isDark, Color primaryColor) {
    final upcomingTasks = _tasks.where((t) => t.status == 'pending').toList();
    final completedTasks = _tasks.where((t) => t.status == 'completed').toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Tasks',
          style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),

        if (_tasks.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: isDark ? Colors.white12 : Colors.grey[300]!,
                style: BorderStyle.solid,
              ),
            ),
            child: Column(
              children: [
                Icon(Icons.task_alt, size: 48, color: Colors.grey[400]),
                const SizedBox(height: 12),
                Text(
                  'No tasks yet',
                  style: theme.textTheme.titleMedium,
                ),
                const SizedBox(height: 4),
                Text(
                  'Tap "Add Tasks" to schedule study activities',
                  style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey),
                ),
              ],
            ),
          )
        else ...[
          if (upcomingTasks.isNotEmpty) ...[
            Text('Upcoming (${upcomingTasks.length})',
                style: TextStyle(color: Colors.grey[600], fontWeight: FontWeight.w500)),
            const SizedBox(height: 8),
            ...upcomingTasks.take(5).map((task) => _buildTaskCard(task, theme, isDark, primaryColor)),
          ],
          if (completedTasks.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('Completed (${completedTasks.length})',
                style: TextStyle(color: Colors.grey[600], fontWeight: FontWeight.w500)),
            const SizedBox(height: 8),
            ...completedTasks.take(3).map((task) => _buildTaskCard(task, theme, isDark, primaryColor)),
          ],
        ],
      ],
    );
  }

  Widget _buildTaskCard(GoalTask task, ThemeData theme, bool isDark, Color primaryColor) {
    final isCompleted = task.status == 'completed';
    final isMissed = task.status == 'missed';
    final isPending = task.status == 'pending';

    Color statusColor = primaryColor;
    if (isCompleted) statusColor = Colors.green;
    if (isMissed) statusColor = Colors.red;

    return GestureDetector(
      onTap: isPending
          ? () async {
              final result = await Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => TaskExecutionScreen(
                    task: task,
                    goalTitle: _goal?.title ?? '',
                  ),
                ),
              );
              if (result == true) {
                _loadData();
              }
            }
          : null,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
          borderRadius: BorderRadius.circular(12),
          border: isCompleted
              ? Border.all(color: Colors.green.withOpacity(0.3))
              : null,
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: statusColor.withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(
                isCompleted
                    ? Icons.check_circle
                    : _getActivityIcon(task.activityType),
                color: statusColor,
                size: 20,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    task.subject,
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      decoration: isCompleted ? TextDecoration.lineThrough : null,
                    ),
                  ),
                  Text(
                    '${task.activityType.displayName} • ${DateFormat('MMM d').format(task.date)}',
                    style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey),
                  ),
                ],
              ),
            ),
            if (isPending)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: primaryColor.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.play_arrow, size: 14, color: primaryColor),
                    const SizedBox(width: 2),
                    Text(
                      'Start',
                      style: TextStyle(
                        color: primaryColor,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              )
            else
              Text(
                task.displayTime,
                style: TextStyle(
                  color: statusColor,
                  fontWeight: FontWeight.w600,
                  fontSize: 12,
                ),
              ),
          ],
        ),
      ),
    );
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

  void _handleMenuAction(String action) async {
    switch (action) {
      case 'pause':
        await _goalsService.updateGoalStatus(widget.goalId, 'paused');
        if (mounted) Navigator.pop(context, true);
        break;
      case 'complete':
        await _goalsService.updateGoalStatus(widget.goalId, 'completed');
        if (mounted) Navigator.pop(context, true);
        break;
      case 'delete':
        final confirm = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Delete Goal?'),
            content: const Text('This will delete all tasks associated with this goal.'),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancel'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Delete', style: TextStyle(color: Colors.red)),
              ),
            ],
          ),
        );
        if (confirm == true) {
          await _goalsService.deleteGoal(widget.goalId);
          if (mounted) Navigator.pop(context, true);
        }
        break;
    }
  }
}
