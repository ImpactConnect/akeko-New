import 'dart:async';
import 'package:flutter/material.dart';
import 'section_header.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/smart_learning_service.dart';
import '../../models/study_plan.dart';
import '../../models/study_task.dart';
import '../../routes/app_routes.dart';
import 'package:fl_chart/fl_chart.dart';

/// Enhanced widget with animated multi-plan carousel, progress reports, and action buttons
class LearningGoalsWidget extends StatefulWidget {
  const LearningGoalsWidget({super.key});

  @override
  State<LearningGoalsWidget> createState() => _LearningGoalsWidgetState();
}

class _LearningGoalsWidgetState extends State<LearningGoalsWidget> with AutomaticKeepAliveClientMixin {
  final SmartLearningService _service = SmartLearningService();
  List<StudyPlan> _plans = [];
  List<StudyTask> _todayTasks = [];
  List<StudyTask> _upcomingTasks = [];
  bool _isLoading = true;
  int _currentPlanIndex = 0;
  Timer? _rotationTimer;

  @override
  void initState() {
    super.initState();
    debugPrint('[LearningGoalsWidget] initState called');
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
      // Parallelize all Firestore queries for faster loading
      final start = DateTime.now().add(const Duration(days: 1));
      final end = DateTime.now().add(const Duration(days: 3));
      
      final results = await Future.wait([
        _service.getUserPlans(user.uid),
        _service.getTodaysTasks(user.uid),
        _service.getTasksForDateRange(user.uid, start, end),
      ]);
      
      final plans = results[0] as List<StudyPlan>;
      final todayTasks = results[1] as List<StudyTask>;
      final allUpcoming = results[2] as List<StudyTask>;
      
      final activePlans = plans.where((p) => p.status == 'active').toList();
      final upcoming = allUpcoming.where((t) => !t.isCompleted).take(3).toList();
      
      if (mounted) {
        setState(() {
          _plans = activePlans;
          _todayTasks = todayTasks;
          _upcomingTasks = upcoming;
          _isLoading = false;
        });

        // Start rotation timer for countdown text if multiple plans
        if (activePlans.length > 1) {
          _startRotationTimer();
        }
      }
    } catch (e) {
      debugPrint('[LearningGoalsWidget] Error loading learning data: $e');
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _startRotationTimer() {
    _rotationTimer?.cancel();
    _rotationTimer = Timer.periodic(const Duration(seconds: 4), (_) {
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
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    // Use AnimatedSwitcher for smooth transitions between states
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 300),
      switchInCurve: Curves.easeOut,
      switchOutCurve: Curves.easeIn,
      child: _isLoading
          ? _buildLoadingSkeleton(context, theme, isDark)
          : _plans.isEmpty
              ? _buildNoPlanWidget(context, theme, isDark)
              : _buildMultiPlanWidget(context, theme, isDark),
    );
  }

  // Loading skeleton with stable height to prevent flickering
  Widget _buildLoadingSkeleton(BuildContext context, ThemeData theme, bool isDark) {
    return Padding(
      key: const ValueKey('loading'),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Container(
        height: 180, // Fixed height to prevent layout shift
        decoration: BoxDecoration(
          color: isDark ? Colors.grey[850] : Colors.grey[200],
          borderRadius: BorderRadius.circular(16),
        ),
        child: Center(
          child: SizedBox(
            width: 24,
            height: 24,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              color: theme.colorScheme.primary.withOpacity(0.5),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildMultiPlanWidget(BuildContext context, ThemeData theme, bool isDark) {
    // Use current plan for countdown text
    final currentPlan = _plans.isNotEmpty ? _plans[_currentPlanIndex] : null;

    // Filter tasks: ONLY pending tasks are shown now
    final todaysPending = _todayTasks.where((t) => !t.isCompleted).toList();
    final todaysCompleted = _todayTasks.where((t) => t.isCompleted).toList(); // Define missing variable
    // We don't show completed tasks in the list anymore
    
    final displayTasks = [
      ...todaysPending,
      if (todaysPending.length < 3) ..._upcomingTasks.take(3 - todaysPending.length),
    ].take(3).toList();

    // Calculate Progress for Doughnut Chart
    // (Total for today)
    final totalToday = _todayTasks.length;
    final completedToday = _todayTasks.where((t) => t.isCompleted).length;
    // Prevent division by zero
    final progress = totalToday > 0 ? completedToday / totalToday : 0.0;

    return Column(
      children: [
        // External Section Header
        SectionHeader(
          title: 'Smart Study Planner',
          icon: Icons.auto_awesome,
          iconColor: const Color(0xFF10B981),
          iconBgColor: const Color(0xFF10B981).withOpacity(0.15),
          onViewAll: () => Navigator.pushNamed(context, AppRoutes.smartLearningHome),
        ),
        
        // Progress Bar (Outside Card)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
          child: Row(
            children: [
              Text(
                '$totalToday Goals Set', 
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                  color: isDark ? Colors.white70 : Colors.grey.shade700,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: progress,
                    minHeight: 6,
                    backgroundColor: isDark ? Colors.grey.shade800 : Colors.grey.shade200,
                    valueColor: AlwaysStoppedAnimation<Color>(
                      progress < 0.3
                          ? Colors.red
                          : progress < 0.7
                              ? Colors.orange
                              : Colors.green,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Text(
                '${(progress * 100).toInt()}% Done',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  color: theme.colorScheme.primary,
                ),
              ),
            ],
          ),
        ),
        
        // The Card
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Container(
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: isDark ? Colors.grey.shade800 : Colors.grey.shade200,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(isDark ? 0.2 : 0.05),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          children: [
            // Header with Doughnut Chart & Countdown
            if (currentPlan != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      Colors.deepPurple.shade600.withOpacity(0.12),
                      Colors.indigo.shade400.withOpacity(0.06),
                    ],
                    begin: Alignment.centerLeft,
                    end: Alignment.centerRight,
                  ),
                  borderRadius: const BorderRadius.only(
                    topLeft: Radius.circular(16),
                    topRight: Radius.circular(16),
                  ),
                ),
                child: Row(
                  children: [
                    // Icon instead of Doughnut Chart
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.primary.withOpacity(0.1),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.event,
                        size: 20,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    
                    const SizedBox(width: 12),

                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Upcoming events',
                            style: TextStyle(
                              color: isDark ? Colors.white70 : Colors.grey.shade600,
                              fontSize: 12, 
                              fontWeight: FontWeight.w500
                            ),
                          ),
                          AnimatedSwitcher(
                            duration: const Duration(milliseconds: 500),
                            transitionBuilder: (Widget child, Animation<double> animation) {
                              return FadeTransition(opacity: animation, child: child);
                            },
                            child: Text(
                              '${currentPlan.examType}: ${currentPlan.daysUntilExam ?? 0} days left',
                              key: ValueKey<String>(currentPlan.id),
                              style: TextStyle(
                                color: isDark ? Colors.white : Colors.grey.shade900, 
                                fontSize: 15, 
                                fontWeight: FontWeight.bold
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            
            // Task List Area
            Container(
              // Separator line
              decoration: BoxDecoration(
                border: Border(
                  top: BorderSide(
                    color: isDark ? Colors.grey.shade800 : Colors.grey.shade100,
                    width: 1,
                  ),
                ),
              ),
              child: Padding(
                 padding: const EdgeInsets.all(16),
                 child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                     // Section Title
                     Padding(
                       padding: const EdgeInsets.only(bottom: 12),
                       child: Row(
                         mainAxisAlignment: MainAxisAlignment.spaceBetween,
                         children: [
                           Text(
                             'My Tasks', // Fixed typo
                             style: TextStyle(
                               color: isDark ? Colors.white70 : Colors.grey.shade500,
                               fontSize: 12, 
                               fontWeight: FontWeight.w600
                             ),
                           ),
                           if (totalToday > 0)
                            Text(
                              '$completedToday/$totalToday Done',
                              style: TextStyle(
                                fontSize: 10,
                                color: isDark ? Colors.white30 : Colors.grey.shade400,
                              ),
                            ),
                         ],
                       ),
                     ),

                   if (displayTasks.isEmpty && todaysPending.isEmpty && todaysCompleted.isNotEmpty)
                     _buildAllDoneRow(isDark) // Use this if everything is done
                   else if (displayTasks.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(16.0),
                        child: Center(
                          child: Text(
                            'You do not have active task for this week, create new task for your plans',
                            textAlign: TextAlign.center,
                          ),
                        ),
                      )
                   else
                     ...displayTasks.map((task) {
                       final isToday = _todayTasks.contains(task);
                       return _buildTaskRow(context, task, isToday, isDark);
                     }).toList(),
                  
                  const SizedBox(height: 10),
                  
                  // Action buttons row (All Tasks / New Plan)
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => Navigator.pushNamed(context, AppRoutes.smartLearningHome),
                          icon: const Icon(Icons.list_alt, size: 14),
                          label: const Text('All Tasks', style: TextStyle(fontSize: 12)), // Renamed
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 0, horizontal: 8),
                            visualDensity: VisualDensity.compact,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: () => Navigator.pushNamed(context, AppRoutes.setupPlan),
                          icon: const Icon(Icons.add_circle_outline, size: 14),
                          label: const Text('New Goal', style: TextStyle(fontSize: 12)),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: theme.colorScheme.primary,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 0, horizontal: 8),
                             visualDensity: VisualDensity.compact,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          ],
        ),
      ),
    ),
      ],
    );
  }

  Widget _buildTaskRow(BuildContext context, StudyTask task, bool isToday, bool isDark) {
    return GestureDetector(
      onTap: () => _navigateToTask(task),
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: isToday 
              ? _getTaskColor(task.taskType).withOpacity(0.08)
              : (isDark ? Colors.grey[800] : Colors.grey[50]),
          borderRadius: BorderRadius.circular(10),
          border: isToday 
              ? Border.all(color: _getTaskColor(task.taskType).withOpacity(0.3))
              : null,
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: _getTaskColor(task.taskType).withOpacity(0.2),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(_getTaskIcon(task.taskType), color: _getTaskColor(task.taskType), size: 18),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      if (isToday)
                        Container(
                           padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                           margin: const EdgeInsets.only(right: 6),
                           decoration: BoxDecoration(
                             color: Colors.red.withOpacity(0.1),
                             borderRadius: BorderRadius.circular(4),
                           ),
                           child: const Text('TODAY', style: TextStyle(color: Colors.red, fontSize: 9, fontWeight: FontWeight.bold)),
                        ),
                      Text(
                        task.taskTypeDisplay,
                        style: TextStyle(color: isDark ? Colors.white54 : Colors.grey[600], fontSize: 11),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    task.subject,
                    style: TextStyle(
                        color: isDark ? Colors.white : Colors.black87, 
                        fontSize: 13, 
                        fontWeight: FontWeight.w600
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            if (isToday)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: _getTaskColor(task.taskType),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Text('Start', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
              )
            else
              const Icon(Icons.arrow_forward_ios, size: 14, color: Colors.grey),
          ],
        ),
      ),
    );
  }

  Widget _buildAllDoneRow(bool isDark) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.green.withOpacity(0.1),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          const Icon(Icons.check_circle, color: Colors.green, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              'All tasks done for today! Great job!',
              style: TextStyle(
                  color: isDark ? Colors.white : Colors.green[800], 
                  fontSize: 13, 
                  fontWeight: FontWeight.w600
              ),
            ),
          ),
        ],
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
