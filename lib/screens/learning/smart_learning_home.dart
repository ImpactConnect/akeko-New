import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/smart_learning_service.dart';
import '../../models/study_task.dart';
import '../../models/study_plan.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../routes/app_routes.dart';

class SmartLearningHome extends StatefulWidget {
  const SmartLearningHome({super.key});

  @override
  State<SmartLearningHome> createState() => _SmartLearningHomeState();
}

class _SmartLearningHomeState extends State<SmartLearningHome> {
  final SmartLearningService _service = SmartLearningService();
  
  StudyPlan? _activePlan;
  List<StudyTask> _weekTasks = [];
  Map<String, dynamic>? _summary;
  Map<String, dynamic>? _extendedMetrics;
  List<Map<String, String>> _recommendations = [];
  bool _isLoading = true;
  int _selectedDayIndex = DateTime.now().weekday - 1;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() => _isLoading = true);

    try {
      final plan = await _service.getActivePlan(user.uid);
      
      if (plan != null) {
        final weekTasks = await _service.getTasksForDateRange(
          user.uid,
          plan.weekStart,
          plan.weekEnd,
        );
        final summary = await _service.getWeeklySummary(user.uid);
        final extendedMetrics = await _service.getExtendedMetrics(user.uid);
        final recommendations = await _service.getStudyRecommendations(user.uid);
        
        setState(() {
          _activePlan = plan;
          _weekTasks = weekTasks;
          _summary = summary;
          _extendedMetrics = extendedMetrics;
          _recommendations = recommendations;
        });
      }
    } catch (e) {
      debugPrint('Error loading smart learning data: $e');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _markTaskComplete(StudyTask task) async {
    try {
      await _service.markTaskComplete(taskId: task.id);
      _loadData();
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('✅ ${task.subject} marked complete!'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    }
  }

  void _startTask(StudyTask task) {
    // Navigate to appropriate feature based on task type
    switch (task.taskType) {
      case StudyTaskType.study:
        Navigator.pushNamed(
          context,
          AppRoutes.aiTutorHome,
          arguments: {'subject': task.subject, 'topic': task.topic},
        );
        break;
      case StudyTaskType.practice:
      case StudyTaskType.mock:
        Navigator.pushNamed(
          context,
          AppRoutes.examPrepIntro,
          arguments: {'subject': task.subject},
        );
        break;
      case StudyTaskType.review:
        Navigator.pushNamed(
          context,
          AppRoutes.examPrepIntro,
          arguments: {'subject': task.subject, 'mode': 'review'},
        );
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Smart Study Plan'),
        centerTitle: true,
        actions: [
          if (_activePlan != null)
            IconButton(
              icon: const Icon(Icons.settings_outlined),
              onPressed: () {
                // Navigate to edit plan
                Navigator.pushNamed(context, AppRoutes.setupPlan);
              },
            ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _activePlan == null
              ? _buildNoPlanState(theme, isDark)
              : _buildPlanDashboard(theme, isDark),
    );
  }

  Widget _buildNoPlanState(ThemeData theme, bool isDark) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.auto_awesome,
              size: 80,
              color: theme.colorScheme.primary.withOpacity(0.5),
            ),
            const SizedBox(height: 24),
            Text(
              'Create Your Study Plan',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            Text(
              'Get personalized daily tasks, track your progress, and prepare effectively for your exams.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.textTheme.bodySmall?.color,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 32),
            FilledButton.icon(
              onPressed: () {
                Navigator.pushNamed(context, AppRoutes.setupPlan);
              },
              icon: const Icon(Icons.add),
              label: const Text('Create Plan'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPlanDashboard(ThemeData theme, bool isDark) {
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Exam countdown card
          _buildExamCountdown(theme, isDark),
          const SizedBox(height: 16),
          
          // Streak and stats row
          _buildStreakStats(theme, isDark),
          const SizedBox(height: 16),
          
          // AI Recommendations
          if (_recommendations.isNotEmpty) ...[
            _buildRecommendations(theme, isDark),
            const SizedBox(height: 16),
          ],
          
          // Weekly progress
          _buildWeeklyProgress(theme, isDark),
          const SizedBox(height: 16),
          
          // Week calendar
          _buildWeekCalendar(theme, isDark),
          const SizedBox(height: 16),
          
          // Today's tasks header
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                _selectedDayIndex == DateTime.now().weekday - 1
                    ? "Today's Tasks"
                    : _getDayName(_selectedDayIndex),
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              if (_getTasksForDay(_selectedDayIndex).isNotEmpty)
                Text(
                  '${_getTasksForDay(_selectedDayIndex).where((t) => t.isCompleted).length}/${_getTasksForDay(_selectedDayIndex).length}',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: theme.colorScheme.primary,
                    fontWeight: FontWeight.bold,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),
          
          // Tasks list
          ..._buildTasksList(theme, isDark),
          
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _buildExamCountdown(ThemeData theme, bool isDark) {
    final daysLeft = _activePlan?.daysUntilExam ?? 0;
    final isUrgent = daysLeft <= 7;
    
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: isUrgent
              ? [Colors.orange.shade400, Colors.red.shade400]
              : [theme.colorScheme.primary, theme.colorScheme.secondary],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: (isUrgent ? Colors.orange : theme.colorScheme.primary)
                .withOpacity(0.3),
            blurRadius: 12,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _activePlan?.examType ?? 'Exam',
                  style: const TextStyle(
                    color: Colors.white70,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '$daysLeft days left',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white.withOpacity(0.2),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              isUrgent ? Icons.warning_amber_rounded : Icons.school,
              color: Colors.white,
              size: 32,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStreakStats(ThemeData theme, bool isDark) {
    final streak = _extendedMetrics?['currentStreak'] ?? 0;
    final daysStudied = _extendedMetrics?['daysStudied'] ?? 0;
    final daysMissed = _extendedMetrics?['daysMissed'] ?? 0;

    return Row(
      children: [
        Expanded(
          child: _buildStatCard(
            theme,
            isDark,
            icon: Icons.local_fire_department,
            value: '$streak',
            label: 'Day Streak',
            color: streak > 0 ? Colors.orange : Colors.grey,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildStatCard(
            theme,
            isDark,
            icon: Icons.check_circle,
            value: '$daysStudied',
            label: 'Days Studied',
            color: Colors.green,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildStatCard(
            theme,
            isDark,
            icon: Icons.cancel,
            value: '$daysMissed',
            label: 'Days Missed',
            color: daysMissed > 0 ? Colors.red : Colors.grey,
          ),
        ),
      ],
    );
  }

  Widget _buildStatCard(
    ThemeData theme,
    bool isDark, {
    required IconData icon,
    required String value,
    required String label,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100],
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: color.withOpacity(0.3),
        ),
      ),
      child: Column(
        children: [
          Icon(icon, color: color, size: 24),
          const SizedBox(height: 6),
          Text(
            value,
            style: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
          Text(
            label,
            style: theme.textTheme.bodySmall,
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }

  Widget _buildRecommendations(ThemeData theme, bool isDark) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.auto_awesome, color: theme.colorScheme.primary, size: 20),
            const SizedBox(width: 8),
            Text(
              'AI Insights',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        ...List.generate(_recommendations.length, (index) {
          final rec = _recommendations[index];
          return Container(
            margin: EdgeInsets.only(bottom: index < _recommendations.length - 1 ? 8 : 0),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey.shade200,
              ),
            ),
            child: Row(
              children: [
                Text(
                  rec['icon'] ?? '💡',
                  style: const TextStyle(fontSize: 24),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        rec['title'] ?? '',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        rec['description'] ?? '',
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        }),
      ],
    );
  }

  Widget _buildWeeklyProgress(ThemeData theme, bool isDark) {
    final completionRate = _summary?['completionRate'] ?? 0.0;
    final averageScore = _summary?['averageScore'] ?? 0.0;
    final totalMinutes = _summary?['totalStudyMinutes'] ?? 0;
    
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: theme.cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey.shade200,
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
              Expanded(
                child: _buildStatItem(
                  theme,
                  Icons.check_circle,
                  '${completionRate.toStringAsFixed(0)}%',
                  'Completed',
                  Colors.green,
                ),
              ),
              Expanded(
                child: _buildStatItem(
                  theme,
                  Icons.star,
                  averageScore > 0 ? '${averageScore.toStringAsFixed(0)}%' : '--',
                  'Avg Score',
                  Colors.orange,
                ),
              ),
              Expanded(
                child: _buildStatItem(
                  theme,
                  Icons.timer,
                  '${(totalMinutes / 60).toStringAsFixed(1)}h',
                  'Study Time',
                  Colors.blue,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildStatItem(
    ThemeData theme,
    IconData icon,
    String value,
    String label,
    Color color,
  ) {
    return Column(
      children: [
        Icon(icon, color: color, size: 24),
        const SizedBox(height: 8),
        Text(
          value,
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        Text(
          label,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.textTheme.bodySmall?.color,
          ),
        ),
      ],
    );
  }

  Widget _buildWeekCalendar(ThemeData theme, bool isDark) {
    const dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    final now = DateTime.now();
    final todayIndex = now.weekday - 1;

    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: List.generate(7, (index) {
        final isToday = index == todayIndex;
        final isSelected = index == _selectedDayIndex;
        final dayTasks = _getTasksForDay(index);
        final completedCount = dayTasks.where((t) => t.isCompleted).length;
        final hasIncomplete = dayTasks.any((t) => !t.isCompleted);
        
        return GestureDetector(
          onTap: () => setState(() => _selectedDayIndex = index),
          child: Container(
            width: 44,
            height: 60,
            decoration: BoxDecoration(
              color: isSelected
                  ? theme.colorScheme.primary
                  : (isToday
                      ? theme.colorScheme.primaryContainer.withOpacity(0.3)
                      : Colors.transparent),
              borderRadius: BorderRadius.circular(12),
              border: isToday && !isSelected
                  ? Border.all(color: theme.colorScheme.primary, width: 2)
                  : null,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  dayLabels[index],
                  style: TextStyle(
                    color: isSelected
                        ? Colors.white
                        : theme.textTheme.bodyMedium?.color,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 4),
                if (dayTasks.isEmpty)
                  Icon(
                    Icons.remove,
                    size: 12,
                    color: isSelected ? Colors.white54 : Colors.grey,
                  )
                else if (completedCount == dayTasks.length)
                  Icon(
                    Icons.check_circle,
                    size: 16,
                    color: isSelected ? Colors.white : Colors.green,
                  )
                else
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: isSelected
                          ? Colors.white
                          : (hasIncomplete ? Colors.orange : Colors.green),
                      shape: BoxShape.circle,
                    ),
                  ),
              ],
            ),
          ),
        );
      }),
    );
  }

  List<Widget> _buildTasksList(ThemeData theme, bool isDark) {
    final tasks = _getTasksForDay(_selectedDayIndex);
    
    if (tasks.isEmpty) {
      return [
        Container(
          padding: const EdgeInsets.all(32),
          decoration: BoxDecoration(
            color: theme.cardColor,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey.shade200,
            ),
          ),
          child: Column(
            children: [
              Icon(
                Icons.beach_access,
                size: 48,
                color: theme.colorScheme.primary.withOpacity(0.5),
              ),
              const SizedBox(height: 12),
              Text(
                'Rest Day',
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              Text(
                'Take a break and recharge!',
                style: theme.textTheme.bodySmall,
              ),
            ],
          ),
        ),
      ];
    }

    return tasks.map((task) => _buildTaskCard(task, theme, isDark)).toList();
  }

  Widget _buildTaskCard(StudyTask task, ThemeData theme, bool isDark) {
    final isCompleted = task.isCompleted;
    
    Color taskColor;
    IconData taskIcon;
    
    switch (task.taskType) {
      case StudyTaskType.study:
        taskColor = Colors.blue;
        taskIcon = Icons.school;
        break;
      case StudyTaskType.practice:
        taskColor = Colors.green;
        taskIcon = Icons.quiz;
        break;
      case StudyTaskType.review:
        taskColor = Colors.orange;
        taskIcon = Icons.history;
        break;
      case StudyTaskType.mock:
        taskColor = Colors.purple;
        taskIcon = Icons.assignment;
        break;
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isCompleted
            ? taskColor.withOpacity(0.1)
            : theme.cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isCompleted
              ? taskColor.withOpacity(0.3)
              : (isDark ? Colors.white.withOpacity(0.1) : Colors.grey.shade200),
        ),
      ),
      child: Row(
        children: [
          // Task type icon
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: taskColor.withOpacity(isCompleted ? 0.2 : 0.1),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              isCompleted ? Icons.check : taskIcon,
              color: taskColor,
            ),
          ),
          const SizedBox(width: 16),
          
          // Task info
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  task.subject,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    decoration: isCompleted ? TextDecoration.lineThrough : null,
                  ),
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: taskColor.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        task.taskTypeDisplay,
                        style: TextStyle(
                          fontSize: 11,
                          color: taskColor,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Icon(Icons.timer_outlined, size: 14, color: Colors.grey),
                    const SizedBox(width: 4),
                    Text(
                      '${task.durationMinutes} min',
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
                if (task.score != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Score: ${task.score}/${task.totalQuestions} (${task.scorePercentage?.toStringAsFixed(0)}%)',
                    style: TextStyle(
                      fontSize: 12,
                      color: Colors.green,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ],
              ],
            ),
          ),
          
          // Action buttons
          if (!isCompleted) ...[
            IconButton(
              icon: const Icon(Icons.play_arrow),
              color: theme.colorScheme.primary,
              onPressed: () => _startTask(task),
              tooltip: 'Start',
            ),
            IconButton(
              icon: const Icon(Icons.check_circle_outline),
              color: Colors.green,
              onPressed: () => _markTaskComplete(task),
              tooltip: 'Mark complete',
            ),
          ],
        ],
      ),
    );
  }

  List<StudyTask> _getTasksForDay(int dayIndex) {
    if (_activePlan == null) return [];
    
    final targetDate = _activePlan!.weekStart.add(Duration(days: dayIndex));
    return _weekTasks.where((t) {
      return t.date.year == targetDate.year &&
             t.date.month == targetDate.month &&
             t.date.day == targetDate.day;
    }).toList();
  }

  String _getDayName(int index) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    return days[index];
  }
}
