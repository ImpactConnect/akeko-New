import 'dart:async';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/smart_learning_service.dart';
import '../../models/study_plan.dart';
import '../../models/study_task.dart';
import '../../routes/app_routes.dart';

/// Enhanced widget with animated multi-plan carousel, progress reports, and action buttons
class LearningGoalsWidget extends StatefulWidget {
  const LearningGoalsWidget({super.key});

  @override
  State<LearningGoalsWidget> createState() => _LearningGoalsWidgetState();
}

class _LearningGoalsWidgetState extends State<LearningGoalsWidget> {
  final SmartLearningService _service = SmartLearningService();
  List<StudyPlan> _plans = [];
  List<StudyTask> _todayTasks = [];
  Map<String, int> _planTaskCounts = {}; // planId -> total tasks
  Map<String, int> _planCompletedCounts = {}; // planId -> completed tasks
  bool _isLoading = true;
  int _currentPlanIndex = 0;
  Timer? _rotationTimer;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _rotationTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadData() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      if (mounted) setState(() => _isLoading = false);
      return;
    }

    try {
      final plans = await _service.getUserPlans(user.uid);
      final activePlans = plans.where((p) => p.status == 'active').toList();
      final todayTasks = await _service.getTodaysTasks(user.uid);
      
      // Get task counts for each plan
      Map<String, int> taskCounts = {};
      Map<String, int> completedCounts = {};
      for (final plan in activePlans) {
        final tasks = await _service.getTasksForDateRange(
          user.uid, 
          plan.weekStart, 
          plan.weekEnd,
        );
        taskCounts[plan.id] = tasks.length;
        completedCounts[plan.id] = tasks.where((t) => t.isCompleted).length;
      }
      
      if (mounted) {
        setState(() {
          _plans = activePlans;
          _todayTasks = todayTasks;
          _planTaskCounts = taskCounts;
          _planCompletedCounts = completedCounts;
          _isLoading = false;
        });
        
        // Start rotation timer if multiple plans
        if (activePlans.length > 1) {
          _startRotationTimer();
        }
      }
    } catch (e) {
      debugPrint('Error loading learning data: $e');
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _startRotationTimer() {
    _rotationTimer?.cancel();
    _rotationTimer = Timer.periodic(const Duration(seconds: 3), (_) {
      if (mounted && _plans.isNotEmpty) {
        setState(() {
          _currentPlanIndex = (_currentPlanIndex + 1) % _plans.length;
        });
      }
    });
  }

  void _navigateToTask(StudyTask task) {
    final route = task.taskType.route;
    final arguments = <String, dynamic>{
      'subject': task.subject,
      'taskId': task.id,
    };
    Navigator.pushNamed(context, route, arguments: arguments);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    // Show no-plan widget while loading to prevent flickering
    // This ensures the section has stable height
    if (_isLoading || _plans.isEmpty) {
      return _buildNoPlanWidget(context, theme, isDark);
    }

    return _buildMultiPlanWidget(context, theme, isDark);
  }

  Widget _buildMultiPlanWidget(BuildContext context, ThemeData theme, bool isDark) {
    final currentPlan = _plans[_currentPlanIndex];
    final totalTasks = _planTaskCounts[currentPlan.id] ?? 0;
    final completedTasks = _planCompletedCounts[currentPlan.id] ?? 0;
    final progress = totalTasks > 0 ? completedTasks / totalTasks : 0.0;
    
    // Get next task (today's pending or first upcoming)
    final planTodayTasks = _todayTasks.where((t) => t.planId == currentPlan.id).toList();
    final pendingToday = planTodayTasks.where((t) => !t.isCompleted).toList();
    final nextTask = pendingToday.isNotEmpty ? pendingToday.first : null;
    final completedToday = planTodayTasks.where((t) => t.isCompleted).length;
    final totalToday = planTodayTasks.length;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: [const Color(0xFF059669), const Color(0xFF10B981)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF059669).withOpacity(0.3),
              blurRadius: 12,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Column(
          children: [
            // Header with animated plan switcher
            GestureDetector(
              onTap: () => Navigator.pushNamed(
                context, 
                AppRoutes.planDetail,
                arguments: {'planId': currentPlan.id},
              ),
              child: Container(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.white.withOpacity(0.2),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(Icons.auto_awesome, color: Colors.white, size: 20),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Text(
                                'Smart Study Plan',
                                style: TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w500),
                              ),
                              if (_plans.length > 1) ...[
                                const SizedBox(width: 8),
                                // Plan indicator dots
                                Row(
                                  children: List.generate(_plans.length, (i) => Container(
                                    margin: const EdgeInsets.only(right: 4),
                                    width: 6,
                                    height: 6,
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: i == _currentPlanIndex 
                                          ? Colors.white 
                                          : Colors.white.withOpacity(0.3),
                                    ),
                                  )),
                                ),
                              ],
                            ],
                          ),
                          AnimatedSwitcher(
                            duration: const Duration(milliseconds: 300),
                            child: Text(
                              '${currentPlan.examType} in ${currentPlan.daysUntilExam ?? 0} days',
                              key: ValueKey(currentPlan.id),
                              style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.bold),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Icon(Icons.arrow_forward_ios, color: Colors.white54, size: 16),
                  ],
                ),
              ),
            ),
            
            // Content area
            Container(
              margin: const EdgeInsets.fromLTRB(8, 0, 8, 8),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? Colors.grey[900] : Colors.white,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                children: [
                  // Progress Row
                  Row(
                    children: [
                      // Circular progress
                      SizedBox(
                        width: 54,
                        height: 54,
                        child: Stack(
                          alignment: Alignment.center,
                          children: [
                            SizedBox(
                              width: 48,
                              height: 48,
                              child: CircularProgressIndicator(
                                value: progress,
                                strokeWidth: 5,
                                backgroundColor: Colors.grey.withOpacity(0.2),
                                valueColor: AlwaysStoppedAnimation(const Color(0xFF10B981)),
                              ),
                            ),
                            Text(
                              '${(progress * 100).toInt()}%',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                color: isDark ? Colors.white : Colors.black87,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              totalToday > 0 ? "Today's Progress" : 'Weekly Progress',
                              style: TextStyle(
                                color: isDark ? Colors.white70 : Colors.grey[600],
                                fontSize: 11,
                              ),
                            ),
                            Text(
                              totalToday > 0 
                                  ? '$completedToday of $totalToday tasks done'
                                  : '$completedTasks of $totalTasks tasks done',
                              style: TextStyle(
                                color: isDark ? Colors.white : Colors.black87,
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                      // Streak badge
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.orange.withOpacity(0.15),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.local_fire_department, color: Colors.orange, size: 14),
                            const SizedBox(width: 2),
                            Text(
                              '${_plans.length}',
                              style: const TextStyle(color: Colors.orange, fontWeight: FontWeight.bold, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  
                  const SizedBox(height: 10),
                  
                  // Next Task or All Done
                  if (nextTask != null)
                    GestureDetector(
                      onTap: () => _navigateToTask(nextTask),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: _getTaskColor(nextTask.taskType).withOpacity(0.1),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: _getTaskColor(nextTask.taskType).withOpacity(0.3)),
                        ),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                color: _getTaskColor(nextTask.taskType).withOpacity(0.2),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Icon(_getTaskIcon(nextTask.taskType), color: _getTaskColor(nextTask.taskType), size: 16),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Up Next',
                                    style: TextStyle(color: isDark ? Colors.white54 : Colors.grey[500], fontSize: 10),
                                  ),
                                  Text(
                                    '${nextTask.subject} - ${nextTask.taskTypeDisplay}',
                                    style: TextStyle(color: isDark ? Colors.white : Colors.black87, fontSize: 12, fontWeight: FontWeight.w600),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                              decoration: BoxDecoration(
                                color: _getTaskColor(nextTask.taskType),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: const Text('Start', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
                            ),
                          ],
                        ),
                      ),
                    )
                  else if (totalToday > 0 && completedToday == totalToday)
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.green.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.check_circle, color: Colors.green, size: 18),
                          const SizedBox(width: 8),
                          Text(
                            'All tasks done for today! 🎉',
                            style: TextStyle(color: isDark ? Colors.white : Colors.green[700], fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    )
                  else
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.blue.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.coffee, color: Colors.blue, size: 18),
                          const SizedBox(width: 8),
                          Text(
                            'Rest day! Take a break and recharge.',
                            style: TextStyle(color: isDark ? Colors.white : Colors.blue[700], fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    ),
                  
                  const SizedBox(height: 10),
                  
                  // Action buttons row
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => Navigator.pushNamed(context, AppRoutes.smartLearningHome),
                          icon: const Icon(Icons.view_list, size: 16),
                          label: const Text('View All', style: TextStyle(fontSize: 12)),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            side: BorderSide(color: theme.colorScheme.primary.withOpacity(0.5)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: () => Navigator.pushNamed(context, AppRoutes.setupPlan),
                          icon: const Icon(Icons.add, size: 16),
                          label: const Text('New Plan', style: TextStyle(fontSize: 12)),
                          style: ElevatedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            backgroundColor: theme.colorScheme.primary,
                            foregroundColor: Colors.white,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNoPlanWidget(BuildContext context, ThemeData theme, bool isDark) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: GestureDetector(
        onTap: () => Navigator.pushNamed(context, AppRoutes.setupPlan),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [const Color(0xFF3B82F6), const Color(0xFF8B5CF6)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(16),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFF3B82F6).withOpacity(0.3),
                blurRadius: 12,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(Icons.calendar_month_rounded, color: Colors.white, size: 28),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    Text('Create Your Study Plan', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                    SizedBox(height: 4),
                    Text('Get personalized daily study tasks', style: TextStyle(color: Colors.white70, fontSize: 13)),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                child: const Text('Start', style: TextStyle(color: Color(0xFF3B82F6), fontWeight: FontWeight.bold, fontSize: 13)),
              ),
            ],
          ),
        ),
      ),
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

  IconData _getTaskIcon(StudyTaskType type) {
    switch (type) {
      case StudyTaskType.topicStudy: return Icons.school;
      case StudyTaskType.pastQuestions: return Icons.quiz;
      case StudyTaskType.revision: return Icons.replay;
      case StudyTaskType.weaknessFocus: return Icons.track_changes;
      case StudyTaskType.mockExam: return Icons.assignment;
      case StudyTaskType.notePractice: return Icons.note_alt;
    }
  }
}
