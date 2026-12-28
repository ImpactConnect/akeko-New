import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../../models/study_goal.dart';
import '../../models/goal_task.dart';
import '../../services/study_goals_service.dart';
import 'create_goal_screen.dart';
import 'goal_detail_screen.dart';

class GoalsHomeScreen extends StatefulWidget {
  const GoalsHomeScreen({super.key});

  @override
  State<GoalsHomeScreen> createState() => _GoalsHomeScreenState();
}

class _GoalsHomeScreenState extends State<GoalsHomeScreen> {
  final _goalsService = StudyGoalsService();
  List<StudyGoal> _goals = [];
  List<GoalTask> _todaysTasks = [];
  bool _isLoading = true;
  String? _userId;
  
  // AI Coach & Smart Planner actions state
  String? _aiCoachInsight;
  bool _loadingAIInsight = false;
  bool _rebalancing = false;
  bool _generatingAdaptive = false;
  bool _togglingCrunch = false;

  @override
  void initState() {
    super.initState();
    _userId = FirebaseAuth.instance.currentUser?.uid;
    _loadData();
  }

  Future<void> _loadData() async {
    if (_userId == null) return;
    
    setState(() => _isLoading = true);
    try {
      final goals = await _goalsService.getActiveGoals(_userId!);
      final todaysTasks = await _goalsService.getTodaysTasks(_userId!);
      
      setState(() {
        _goals = goals;
        _todaysTasks = todaysTasks;
        _isLoading = false;
      });
      
      // Fetch AI Coach insight (after main data loads)
      if (goals.isNotEmpty) {
        _fetchAICoachInsight();
      }
    } catch (e) {
      debugPrint('Error loading goals: $e');
      setState(() => _isLoading = false);
    }
  }

  Future<void> _fetchAICoachInsight() async {
    if (_loadingAIInsight) return;
    
    setState(() => _loadingAIInsight = true);
    try {
      final result = await FirebaseFunctions.instance
          .httpsCallable('getStudyGoalsCoachInsight')
          .call();
      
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

  Future<void> _rebalanceOverdue() async {
    if (_rebalancing) return;
    setState(() => _rebalancing = true);
    try {
      final res = await FirebaseFunctions.instance
          .httpsCallable('rebalanceOverdueStudyTasks')
          .call();
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      await _loadData();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            (data['summary'] ?? 'Overdue study tasks rebalanced.').toString(),
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not rebalance schedule: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _rebalancing = false);
    }
  }

  Future<void> _toggleExamCrunchMode(StudyGoal goal) async {
    if (_togglingCrunch) return;
    setState(() => _togglingCrunch = true);
    try {
      final res = await FirebaseFunctions.instance
          .httpsCallable('activateExamCrunchMode')
          .call({'goalId': goal.id, 'enabled': true});
      final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
      await _loadData();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Exam Crunch Mode enabled (${data['upgradedTasks'] ?? 0} high-yield drill tasks boosted).',
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not enable Crunch Mode: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _togglingCrunch = false);
    }
  }

  Future<void> _openAdaptiveScheduleDialog() async {
    final titleCtrl = TextEditingController(text: 'JAMB / WAEC Readiness Sprint');
    final subjectsCtrl = TextEditingController(text: 'Mathematics, English, Physics');
    String examType = 'JAMB';
    int dailyMins = 45;
    int daysAhead = 30;

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (dCtx, setDState) => AlertDialog(
          title: const Text('Adaptive AI Study Schedule'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Goal Title',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: subjectsCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Subjects (comma separated)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  value: examType,
                  decoration: const InputDecoration(
                    labelText: 'Target Exam',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: const ['JAMB', 'WAEC', 'NECO', 'BECE', 'University', 'Custom']
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setDState(() => examType = v);
                  },
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: Text('Daily study: $dailyMins min',
                          style: const TextStyle(fontSize: 12.5)),
                    ),
                    Expanded(
                      child: Slider(
                        min: 20,
                        max: 120,
                        divisions: 10,
                        value: dailyMins.toDouble(),
                        onChanged: (v) => setDState(() => dailyMins = v.round()),
                      ),
                    ),
                  ],
                ),
                Row(
                  children: [
                    Expanded(
                      child: Text('Target window: $daysAhead days',
                          style: const TextStyle(fontSize: 12.5)),
                    ),
                    Expanded(
                      child: Slider(
                        min: 7,
                        max: 90,
                        divisions: 12,
                        value: daysAhead.toDouble(),
                        onChanged: (v) => setDState(() => daysAhead = v.round()),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dCtx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: _generatingAdaptive
                  ? null
                  : () async {
                      final subjects = subjectsCtrl.text
                          .split(',')
                          .map((s) => s.trim())
                          .where((s) => s.isNotEmpty)
                          .toList();
                      if (titleCtrl.text.trim().isEmpty || subjects.isEmpty) return;
                      setDState(() => _generatingAdaptive = true);
                      try {
                        final deadline = DateTime.now().add(Duration(days: daysAhead));
                        await FirebaseFunctions.instance
                            .httpsCallable(
                              'generateAdaptiveStudySchedule',
                              options: HttpsCallableOptions(
                                timeout: const Duration(seconds: 60),
                              ),
                            )
                            .call({
                          'title': titleCtrl.text.trim(),
                          'examType': examType,
                          'subjects': subjects,
                          'dailyMinutes': dailyMins,
                          'deadline': deadline.toIso8601String(),
                        });
                        if (dCtx.mounted) Navigator.pop(dCtx, true);
                      } catch (e) {
                        setDState(() => _generatingAdaptive = false);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Schedule error: $e')),
                          );
                        }
                      }
                    },
              child: Text(_generatingAdaptive ? 'Building...' : 'Build Schedule'),
            ),
          ],
        ),
      ),
    );
    _generatingAdaptive = false;
    if (created == true) {
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Adaptive AI study schedule created!')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Study Planner'),
        actions: [
          IconButton(
            icon: const Icon(Icons.auto_awesome_outlined),
            tooltip: 'Build Adaptive AI Schedule',
            onPressed: _openAdaptiveScheduleDialog,
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _loadData,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadData,
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Welcome Card
                    _buildWelcomeCard(theme, isDark, primaryColor),
                    const SizedBox(height: 12),

                    // Unified Study Planner Power Actions (Adaptive Schedule, Rebalance, Crunch Mode)
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        ActionChip(
                          avatar: Icon(Icons.auto_awesome_outlined, size: 16, color: primaryColor),
                          label: const Text('Adaptive AI Schedule'),
                          onPressed: _openAdaptiveScheduleDialog,
                        ),
                        ActionChip(
                          avatar: Icon(Icons.sync_rounded, size: 16, color: primaryColor),
                          label: Text(_rebalancing ? 'Rebalancing...' : 'Rebalance Overdue'),
                          onPressed: _rebalancing ? null : _rebalanceOverdue,
                        ),
                        if (_goals.isNotEmpty)
                          ActionChip(
                            avatar: Icon(Icons.local_fire_department_outlined,
                                size: 16, color: theme.colorScheme.error),
                            label: Text(_togglingCrunch ? 'Boosting...' : 'Exam Crunch Mode'),
                            onPressed: _togglingCrunch
                                ? null
                                : () => _toggleExamCrunchMode(_goals.first),
                          ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    // AI Coach Section
                    if (_goals.isNotEmpty)
                      _buildAICoachSection(theme, isDark, primaryColor),
                    const SizedBox(height: 16),

                    // Today's Tasks Section
                    if (_todaysTasks.isNotEmpty) ...[
                      _buildTodaysTasksSection(theme, isDark, primaryColor),
                      const SizedBox(height: 24),
                    ],

                    // Active Goals Section
                    _buildActiveGoalsSection(theme, isDark, primaryColor),
                  ],
                ),
              ),
            ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final result = await Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const CreateGoalScreen()),
          );
          if (result == true) {
            _loadData();
          }
        },
        icon: const Icon(Icons.add),
        label: const Text('New Goal'),
      ),
    );
  }

  Widget _buildWelcomeCard(ThemeData theme, bool isDark, Color primaryColor) {
    // Calculate overall stats
    int totalCompleted = 0;
    int totalTasks = 0;
    int bestStreak = 0;

    for (final goal in _goals) {
      totalCompleted += goal.completedTasksCount;
      totalTasks += goal.totalTasksCount;
      if (goal.longestStreak > bestStreak) {
        bestStreak = goal.longestStreak;
      }
    }

    final progressPercent = totalTasks > 0
        ? (totalCompleted / totalTasks * 100).round()
        : 0;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: theme.colorScheme.outlineVariant,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: primaryColor.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.emoji_events,
                  color: primaryColor,
                  size: 28,
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _getGreeting(),
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      _goals.isEmpty
                          ? 'Set your first study goal to get started!'
                          : '${_goals.length} active goal${_goals.length > 1 ? 's' : ''} • Keep it up!',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: isDark ? Colors.grey[400] : Colors.grey[600],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (_goals.isNotEmpty) ...[
            const SizedBox(height: 20),
            // Progress Stats Row
            Row(
              children: [
                _buildStatItem(
                  icon: Icons.check_circle,
                  label: 'Completed',
                  value: '$totalCompleted',
                  color: Colors.green,
                  theme: theme,
                ),
                _buildStatItem(
                  icon: Icons.local_fire_department,
                  label: 'Best Streak',
                  value: '$bestStreak',
                  color: Color(0xFF005A9C),
                  theme: theme,
                ),
                _buildStatItem(
                  icon: Icons.trending_up,
                  label: 'Progress',
                  value: '$progressPercent%',
                  color: primaryColor,
                  theme: theme,
                ),
              ],
            ),
          ],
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
          Icon(icon, color: color, size: 24),
          const SizedBox(height: 8),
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
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTodaysTasksSection(ThemeData theme, bool isDark, Color primaryColor) {
    final pendingTasks = _todaysTasks.where((t) => t.status == 'pending').toList();
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              "Today's Tasks",
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            Text(
              '${pendingTasks.length} pending',
              style: theme.textTheme.bodySmall?.copyWith(
                color: primaryColor,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        ...pendingTasks.take(3).map((task) => _buildTaskCard(task, theme, isDark, primaryColor)),
        if (pendingTasks.length > 3)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: TextButton(
              onPressed: () {
                // TODO: Navigate to full tasks view
              },
              child: Text('View all ${pendingTasks.length} tasks'),
            ),
          ),
      ],
    );
  }

  Widget _buildTaskCard(GoalTask task, ThemeData theme, bool isDark, Color primaryColor) {
    final activityIcon = _getActivityIcon(task.activityType);
    
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey[200]!,
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: primaryColor.withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(activityIcon, color: primaryColor, size: 20),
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
                ),
                Text(
                  task.activityType.displayName,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: Colors.grey,
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: primaryColor.withOpacity(0.1),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Text(
              task.displayTime,
              style: TextStyle(
                color: primaryColor,
                fontWeight: FontWeight.w600,
                fontSize: 12,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActiveGoalsSection(ThemeData theme, bool isDark, Color primaryColor) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Active Goals',
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        if (_goals.isEmpty)
          _buildEmptyGoalsState(theme, isDark, primaryColor)
        else
          ..._goals.map((goal) => _buildGoalCard(goal, theme, isDark, primaryColor)),
      ],
    );
  }

  Widget _buildEmptyGoalsState(ThemeData theme, bool isDark, Color primaryColor) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(32),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey[200]!,
          style: BorderStyle.solid,
        ),
      ),
      child: Column(
        children: [
          Icon(
            Icons.flag_outlined,
            size: 64,
            color: isDark ? Colors.grey[600] : Colors.grey[400],
          ),
          const SizedBox(height: 16),
          Text(
            'No active goals yet',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Create your first study goal to start your journey!',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: isDark ? Colors.grey[500] : Colors.grey[600],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildGoalCard(StudyGoal goal, ThemeData theme, bool isDark, Color primaryColor) {
    final progress = goal.progressPercentage;
    final daysLeft = goal.daysRemaining;
    
    Color statusColor;
    String statusText;
    
    if (goal.isOverdue) {
      statusColor = Colors.red;
      statusText = 'Overdue';
    } else if (daysLeft <= 3) {
      statusColor = Color(0xFF005A9C);
      statusText = '$daysLeft day${daysLeft == 1 ? '' : 's'} left';
    } else {
      statusColor = Colors.green;
      statusText = '$daysLeft days left';
    }

    return GestureDetector(
      onTap: () async {
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => GoalDetailScreen(goalId: goal.id),
          ),
        );
        _loadData();
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey[200]!,
          ),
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
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    goal.title,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: statusColor.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    statusText,
                    style: TextStyle(
                      color: statusColor,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(Icons.school, size: 14, color: Colors.grey[500]),
                const SizedBox(width: 4),
                Text(
                  goal.examDisplayName,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: Colors.grey[500],
                  ),
                ),
                const SizedBox(width: 16),
                Icon(Icons.calendar_today, size: 14, color: Colors.grey[500]),
                const SizedBox(width: 4),
                Text(
                  DateFormat('MMM d, yyyy').format(goal.deadline),
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: Colors.grey[500],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            // Progress bar
            Row(
              children: [
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: progress / 100,
                      minHeight: 8,
                      backgroundColor: isDark
                          ? Colors.white.withOpacity(0.1)
                          : Colors.grey[200],
                      valueColor: AlwaysStoppedAnimation(primaryColor),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Text(
                  '${progress.round()}%',
                  style: theme.textTheme.bodySmall?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: primaryColor,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            // Bottom stats
            Row(
              children: [
                Icon(Icons.check_circle, size: 16, color: Colors.green[400]),
                const SizedBox(width: 4),
                Text(
                  '${goal.completedTasksCount}/${goal.totalTasksCount} tasks',
                  style: theme.textTheme.bodySmall,
                ),
                const Spacer(),
                if (goal.currentStreak > 0) ...[
                  Icon(Icons.local_fire_department, size: 16, color: Color(0xFF005A9C)),
                  const SizedBox(width: 4),
                  Text(
                    '${goal.currentStreak} day streak',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: Color(0xFF005A9C),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ],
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

  String _getGreeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning!';
    if (hour < 17) return 'Good afternoon!';
    return 'Good evening!';
  }

  Widget _buildAICoachSection(ThemeData theme, bool isDark, Color primaryColor) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.purple.withOpacity(isDark ? 0.3 : 0.15),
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
              'Analyzing your goals...',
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
              '🎯 Keep up the consistent effort with your studies!',
              style: theme.textTheme.bodyMedium?.copyWith(
                height: 1.4,
              ),
            ),
        ],
      ),
    );
  }
}
