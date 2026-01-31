import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/smart_learning_service.dart';
import '../../models/study_task.dart';
import '../../models/study_plan.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../routes/app_routes.dart';

/// Detail screen for a single study plan
class StudyPlanDetailScreen extends StatefulWidget {
  final String planId;
  
  const StudyPlanDetailScreen({super.key, required this.planId});

  @override
  State<StudyPlanDetailScreen> createState() => _StudyPlanDetailScreenState();
}

class _StudyPlanDetailScreenState extends State<StudyPlanDetailScreen> with AutomaticKeepAliveClientMixin {
  final SmartLearningService _service = SmartLearningService();
  
  StudyPlan? _plan;
  List<StudyTask> _weekTasks = [];
  Map<String, dynamic>? _extendedMetrics;
  List<Map<String, String>> _recommendations = [];
  Map<String, dynamic>? _aiInsights;
  bool _isLoadingInsights = false;
  bool _isLoading = true;
  bool _hasLoadedOnce = false;
  int _selectedDayIndex = DateTime.now().weekday - 1;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    // Skip reload if already loaded (preserves state on back navigation)
    if (_hasLoadedOnce && !_isLoading) return;
    
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    if (mounted) setState(() => _isLoading = true);

    try {
      final plan = await _service.getPlanById(widget.planId);
      
      if (plan != null && mounted) {
        final weekTasks = await _service.getTasksForDateRange(
          user.uid,
          plan.weekStart,
          plan.weekEnd,
          planId: plan.id,
        );
        final extendedMetrics = await _service.getExtendedMetrics(user.uid);
        final recommendations = await _service.getStudyRecommendations(user.uid);
        
        if (mounted) {
          setState(() {
            _plan = plan;
            _weekTasks = weekTasks;
            _extendedMetrics = extendedMetrics;
            _recommendations = recommendations;
            _hasLoadedOnce = true;
          });
        }
        
        // Load AI insights in background (don't block initial render)
        _loadAIInsights(user.uid, plan.id);
      }
    } catch (e) {
      debugPrint('Error loading plan data: $e');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _loadAIInsights(String userId, String planId) async {
    if (_isLoadingInsights) return;
    
    setState(() => _isLoadingInsights = true);
    
    try {
      // Use smart caching - returns cached if fresh, else regenerates
      final insights = await _service.getSmartInsights(userId, planId);
      if (mounted) {
        setState(() => _aiInsights = insights);
      }
    } catch (e) {
      debugPrint('Error loading AI insights: $e');
    } finally {
      if (mounted) setState(() => _isLoadingInsights = false);
    }
  }

  void _startTask(StudyTask task) {
    // Get route from task type extension
    final route = task.taskType.route;
    
    // Build arguments based on task type
    Map<String, dynamic> arguments = {
      'subject': task.subject,
      'topic': task.topic,
      'examType': _plan?.examType,
    };

    // Add task-specific arguments
    switch (task.taskType) {
      case StudyTaskType.topicStudy:
        arguments['studyMode'] = 'learn';
        break;
      case StudyTaskType.pastQuestions:
        arguments['mode'] = 'practice';
        if (task.metadata != null && task.metadata!['year'] != null) {
          arguments['year'] = task.metadata!['year'];
        }
        break;
      case StudyTaskType.revision:
        arguments['studyMode'] = 'revise';
        break;
      case StudyTaskType.weaknessFocus:
        arguments['mode'] = 'practice';
        if (task.metadata != null && task.metadata!['weaknessAreas'] != null) {
          arguments['focusAreas'] = task.metadata!['weaknessAreas'];
        }
        break;
      case StudyTaskType.mockExam:
        arguments['mode'] = 'simulation';
        break;
      case StudyTaskType.notePractice:
        break;
    }



    Navigator.pushNamed(context, route, arguments: arguments);
  }

  Future<void> _markTaskComplete(StudyTask task) async {
    try {
      await _service.markTaskComplete(taskId: task.id);
      _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('✅ ${task.subject} marked complete!')),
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

  List<StudyTask> _getTasksForDay(int dayIndex) {
    if (_plan == null) return [];
    final targetDate = _plan!.weekStart.add(Duration(days: dayIndex));
    return _weekTasks.where((task) =>
      task.date.year == targetDate.year &&
      task.date.month == targetDate.month &&
      task.date.day == targetDate.day
    ).toList();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context); // Required for AutomaticKeepAliveClientMixin
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return GradientScaffold(
      appBar: AppBar(
        title: Text(_plan?.examType ?? 'Study Plan'),
        centerTitle: true,
        actions: [
          IconButton(
            icon: const Icon(Icons.edit_outlined),
            onPressed: () => Navigator.pushNamed(
              context, 
              AppRoutes.setupPlan,
              arguments: {'plan': _plan},
            ).then((_) => _loadData()),
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _plan == null
              ? const Center(child: Text('Plan not found'))
              : _buildContent(theme, isDark),
    );
  }

  Widget _buildContent(ThemeData theme, bool isDark) {
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildExamCountdown(theme, isDark),
          const SizedBox(height: 16),
          _buildStreakStats(theme, isDark),
          const SizedBox(height: 16),
          if (_aiInsights != null || _isLoadingInsights) ...[
            _buildAIInsights(theme, isDark),
            const SizedBox(height: 16),
          ],
          _buildWeekCalendar(theme, isDark),
          const SizedBox(height: 16),
          _buildTasksList(theme, isDark),
          const SizedBox(height: 24),
          _buildUpcomingTasks(theme, isDark),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _buildExamCountdown(ThemeData theme, bool isDark) {
    final daysLeft = _plan?.daysUntilExam ?? 0;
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
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _plan?.examType ?? '',
                  style: const TextStyle(color: Colors.white70, fontSize: 14),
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
              color: Colors.white.withAlpha(50),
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
        _buildStatCard(theme, isDark, Icons.local_fire_department, '$streak', 'Streak',
            streak > 0 ? Colors.orange : Colors.grey),
        const SizedBox(width: 12),
        _buildStatCard(theme, isDark, Icons.check_circle, '$daysStudied', 'Studied',
            Colors.green),
        const SizedBox(width: 12),
        _buildStatCard(theme, isDark, Icons.cancel, '$daysMissed', 'Missed',
            daysMissed > 0 ? Colors.red : Colors.grey),
      ],
    );
  }

  Widget _buildStatCard(ThemeData theme, bool isDark, IconData icon, String value, String label, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: isDark ? Colors.white.withAlpha(13) : Colors.grey[100],
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: color.withAlpha(75)),
        ),
        child: Column(
          children: [
            Icon(icon, color: color, size: 24),
            const SizedBox(height: 4),
            Text(value, style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold, color: color)),
            Text(label, style: theme.textTheme.bodySmall),
          ],
        ),
      ),
    );
  }

  Widget _buildAIInsights(ThemeData theme, bool isDark) {
    if (_isLoadingInsights && _aiInsights == null) {
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: [
              theme.colorScheme.primary.withAlpha(25),
              theme.colorScheme.secondary.withAlpha(25),
            ],
          ),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: theme.colorScheme.primary.withAlpha(50)),
        ),
        child: Row(
          children: [
            SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: theme.colorScheme.primary,
              ),
            ),
            const SizedBox(width: 12),
            Text('Generating AI insights...', style: theme.textTheme.bodyMedium),
          ],
        ),
      );
    }

    if (_aiInsights == null) return const SizedBox.shrink();

    final summary = _aiInsights!['summary'] ?? '';
    final strengths = List<String>.from(_aiInsights!['strengths'] ?? []);
    final focusAreas = List<String>.from(_aiInsights!['focusAreas'] ?? []);
    final tip = _aiInsights!['tip'] ?? '';
    final motivationScore = _aiInsights!['motivationScore'] ?? 5;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            theme.colorScheme.primary.withAlpha(25),
            theme.colorScheme.secondary.withAlpha(25),
          ],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: theme.colorScheme.primary.withAlpha(50)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.auto_awesome, color: theme.colorScheme.primary, size: 20),
              const SizedBox(width: 8),
              Text('AI Weekly Insights', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
              const Spacer(),
              if (_isLoadingInsights)
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: theme.colorScheme.primary.withAlpha(127),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 12),
          
          // Summary
          Text(summary, style: theme.textTheme.bodyMedium),
          const SizedBox(height: 12),
          
          // Strengths
          if (strengths.isNotEmpty) ...[
            Row(
              children: [
                const Icon(Icons.thumb_up, size: 16, color: Colors.green),
                const SizedBox(width: 6),
                Text('Strengths', style: theme.textTheme.labelMedium?.copyWith(color: Colors.green, fontWeight: FontWeight.bold)),
              ],
            ),
            const SizedBox(height: 4),
            ...strengths.map((s) => Padding(
              padding: const EdgeInsets.only(left: 22, bottom: 2),
              child: Text('• $s', style: theme.textTheme.bodySmall),
            )),
            const SizedBox(height: 8),
          ],
          
          // Focus Areas
          if (focusAreas.isNotEmpty) ...[
            Row(
              children: [
                const Icon(Icons.track_changes, size: 16, color: Colors.orange),
                const SizedBox(width: 6),
                Text('Focus Areas', style: theme.textTheme.labelMedium?.copyWith(color: Colors.orange, fontWeight: FontWeight.bold)),
              ],
            ),
            const SizedBox(height: 4),
            ...focusAreas.map((a) => Padding(
              padding: const EdgeInsets.only(left: 22, bottom: 2),
              child: Text('• $a', style: theme.textTheme.bodySmall),
            )),
            const SizedBox(height: 8),
          ],
          
          // Tip
          if (tip.isNotEmpty)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? Colors.white.withAlpha(13) : Colors.white,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  const Text('💡', style: TextStyle(fontSize: 18)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(tip, style: theme.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic)),
                  ),
                ],
              ),
            ),
          
          // Motivation indicator
          const SizedBox(height: 12),
          Row(
            children: [
              Text('Motivation:', style: theme.textTheme.labelSmall),
              const SizedBox(width: 8),
              ...List.generate(5, (i) => Icon(
                i < (motivationScore / 2).round() ? Icons.star : Icons.star_border,
                size: 16,
                color: Colors.amber,
              )),
            ],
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
            Text('AI Insights', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
          ],
        ),
        const SizedBox(height: 12),
        ...List.generate(_recommendations.length, (index) {
          final rec = _recommendations[index];
          return Container(
            margin: EdgeInsets.only(bottom: index < _recommendations.length - 1 ? 8 : 0),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isDark ? Colors.white.withAlpha(13) : Colors.grey[50],
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                Text(rec['icon'] ?? '💡', style: const TextStyle(fontSize: 24)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(rec['title'] ?? '', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.bold)),
                      Text(rec['description'] ?? '', style: theme.textTheme.bodySmall),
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

  Widget _buildWeekCalendar(ThemeData theme, bool isDark) {
    const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    final today = DateTime.now().weekday - 1;

    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: List.generate(7, (index) {
        final isSelected = _selectedDayIndex == index;
        final isToday = index == today;
        final tasksForDay = _getTasksForDay(index);
        final hasCompletedAll = tasksForDay.isNotEmpty && tasksForDay.every((t) => t.isCompleted);

        return GestureDetector(
          onTap: () => setState(() => _selectedDayIndex = index),
          child: Container(
            width: 40,
            height: 60,
            decoration: BoxDecoration(
              color: isSelected ? theme.colorScheme.primary : (isDark ? Colors.white.withAlpha(13) : Colors.grey[100]),
              borderRadius: BorderRadius.circular(12),
              border: isToday ? Border.all(color: theme.colorScheme.primary, width: 2) : null,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(days[index], style: TextStyle(color: isSelected ? Colors.white : null, fontWeight: FontWeight.bold)),
                const SizedBox(height: 4),
                if (hasCompletedAll) Icon(Icons.check_circle, size: 16, color: isSelected ? Colors.white : Colors.green)
                else if (tasksForDay.isNotEmpty) Container(width: 6, height: 6, decoration: BoxDecoration(color: isSelected ? Colors.white : theme.colorScheme.primary, shape: BoxShape.circle)),
              ],
            ),
          ),
        );
      }),
    );
  }

  Widget _buildTasksList(ThemeData theme, bool isDark) {
    final tasks = _getTasksForDay(_selectedDayIndex);
    final dayName = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][_selectedDayIndex];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(_selectedDayIndex == DateTime.now().weekday - 1 ? "Today's Tasks" : dayName, style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
        const SizedBox(height: 12),
        if (tasks.isEmpty)
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(color: isDark ? Colors.white.withAlpha(13) : Colors.grey[50], borderRadius: BorderRadius.circular(12)),
            child: const Center(child: Text('No tasks for this day')),
          )
        else
          ...tasks.map((task) => _buildTaskCard(task, theme, isDark)),
      ],
    );
  }

  Widget _buildTaskCard(StudyTask task, ThemeData theme, bool isDark) {
    final isCompleted = task.isCompleted;
    Color taskColor;
    IconData taskIcon;

    switch (task.taskType) {
      case StudyTaskType.topicStudy: taskColor = Colors.blue; taskIcon = Icons.school; break;
      case StudyTaskType.pastQuestions: taskColor = Colors.green; taskIcon = Icons.quiz; break;
      case StudyTaskType.revision: taskColor = Colors.orange; taskIcon = Icons.replay; break;
      case StudyTaskType.weaknessFocus: taskColor = Colors.red; taskIcon = Icons.track_changes; break;
      case StudyTaskType.mockExam: taskColor = Colors.purple; taskIcon = Icons.assignment; break;
      case StudyTaskType.notePractice: taskColor = Colors.teal; taskIcon = Icons.note_alt; break;
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isCompleted ? taskColor.withAlpha(25) : (isDark ? Colors.white.withAlpha(13) : Colors.white),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: isCompleted ? taskColor : Colors.grey.withAlpha(75)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(color: taskColor.withAlpha(50), borderRadius: BorderRadius.circular(8)),
            child: Icon(taskIcon, color: taskColor, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(task.subject, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold, decoration: isCompleted ? TextDecoration.lineThrough : null)),
                Text('${task.taskTypeDisplay} • ${task.durationMinutes} min', style: theme.textTheme.bodySmall),
              ],
            ),
          ),
          if (!isCompleted) ...[
            IconButton(icon: Icon(Icons.play_arrow, color: taskColor), onPressed: () => _startTask(task)),
            IconButton(icon: const Icon(Icons.check, color: Colors.green), onPressed: () => _markTaskComplete(task)),
          ] else
            const Icon(Icons.check_circle, color: Colors.green),
        ],
      ),
    );
  }

  Widget _buildUpcomingTasks(ThemeData theme, bool isDark) {
    final todayWeekday = DateTime.now().weekday;
    final upcomingDays = <int>[];
    
    // Get next 5 days (excluding today)
    for (int i = 1; i <= 5 && upcomingDays.length < 4; i++) {
      final dayIndex = (todayWeekday - 1 + i) % 7;
      if (dayIndex < 7) {
        upcomingDays.add(dayIndex);
      }
    }
    
    // Check if there are any upcoming tasks
    bool hasUpcomingTasks = false;
    for (final dayIndex in upcomingDays) {
      if (_getTasksForDay(dayIndex).isNotEmpty) {
        hasUpcomingTasks = true;
        break;
      }
    }
    
    if (!hasUpcomingTasks) return const SizedBox.shrink();
    
    final dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.upcoming, color: theme.colorScheme.primary, size: 20),
            const SizedBox(width: 8),
            Text(
              'Upcoming Tasks',
              style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
          ],
        ),
        const SizedBox(height: 12),
        ...upcomingDays.map((dayIndex) {
          final tasks = _getTasksForDay(dayIndex);
          if (tasks.isEmpty) return const SizedBox.shrink();
          
          final dayName = dayNames[dayIndex];
          final targetDate = _plan!.weekStart.add(Duration(days: dayIndex));
          final dayNum = targetDate.day;
          
          return GestureDetector(
            onTap: () => setState(() => _selectedDayIndex = dayIndex),
            child: Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? Colors.white.withAlpha(13) : Colors.grey[50],
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.withAlpha(50)),
              ),
              child: Row(
                children: [
                  // Date badge
                  Container(
                    width: 50,
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.primary.withAlpha(25),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      children: [
                        Text(
                          dayName,
                          style: TextStyle(
                            color: theme.colorScheme.primary,
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                        Text(
                          '$dayNum',
                          style: TextStyle(
                            color: theme.colorScheme.primary,
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  // Tasks preview
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${tasks.length} task${tasks.length > 1 ? 's' : ''}',
                          style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: tasks.take(3).map((task) {
                            return Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: _getTaskColor(task.taskType).withAlpha(30),
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                task.subject,
                                style: TextStyle(
                                  fontSize: 11,
                                  color: _getTaskColor(task.taskType),
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      ],
                    ),
                  ),
                  Icon(Icons.chevron_right, color: Colors.grey[400]),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }

  Color _getTaskColor(StudyTaskType type) {
    switch (type) {
      case StudyTaskType.topicStudy: return Colors.blue;
      case StudyTaskType.pastQuestions: return Colors.green;
      case StudyTaskType.revision: return Colors.orange;
      case StudyTaskType.weaknessFocus: return Colors.red;
      case StudyTaskType.mockExam: return Colors.purple;
      case StudyTaskType.notePractice: return Colors.teal;
    }
  }
}
