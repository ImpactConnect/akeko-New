import 'dart:async';
import 'package:flutter/material.dart';
import '../../models/goal_task.dart';
import '../../services/study_goals_service.dart';
import '../exam_prep/exam_intro_page.dart';
import '../tutoring/ai_tutor_home.dart';
import '../exam_prep/upload_notes_page.dart';
import '../learning/weakness_areas_page.dart';

class TaskExecutionScreen extends StatefulWidget {
  final GoalTask task;
  final String goalTitle;

  const TaskExecutionScreen({
    super.key,
    required this.task,
    required this.goalTitle,
  });

  @override
  State<TaskExecutionScreen> createState() => _TaskExecutionScreenState();
}

class _TaskExecutionScreenState extends State<TaskExecutionScreen>
    with TickerProviderStateMixin {
  final _goalsService = StudyGoalsService();

  // Pomodoro state
  int _focusDuration = 25; // minutes
  int _breakDuration = 5; // minutes
  int _remainingSeconds = 25 * 60;
  bool _isRunning = false;
  bool _isBreak = false;
  bool _isCompleted = false;
  Timer? _timer;

  // Animation
  late AnimationController _pulseController;
  late Animation<double> _pulseAnimation;

  @override
  void initState() {
    super.initState();
    _focusDuration = widget.task.durationMinutes;
    _remainingSeconds = _focusDuration * 60;

    _pulseController = AnimationController(
      duration: const Duration(milliseconds: 1500),
      vsync: this,
    )..repeat(reverse: true);

    _pulseAnimation = Tween<double>(begin: 1.0, end: 1.1).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pulseController.dispose();
    super.dispose();
  }

  void _startTimer() {
    setState(() => _isRunning = true);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      setState(() {
        if (_remainingSeconds > 0) {
          _remainingSeconds--;
        } else {
          _timer?.cancel();
          _onTimerComplete();
        }
      });
    });
  }

  void _pauseTimer() {
    _timer?.cancel();
    setState(() => _isRunning = false);
  }

  void _resetTimer() {
    _timer?.cancel();
    setState(() {
      _isRunning = false;
      _isBreak = false;
      _remainingSeconds = _focusDuration * 60;
    });
  }

  void _onTimerComplete() {
    if (!_isBreak) {
      // Focus session complete
      setState(() {
        _isCompleted = true;
        _isBreak = true;
        _remainingSeconds = _breakDuration * 60;
      });
      _showCompletionDialog();
    } else {
      // Break complete
      setState(() => _isBreak = false);
      _showBreakCompleteDialog();
    }
  }

  void _showCompletionDialog() {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.celebration, color: Colors.amber),
            SizedBox(width: 8),
            Flexible(child: Text('Session Complete!')),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Great work! You studied ${widget.task.subject} for $_focusDuration minutes.'),
            const SizedBox(height: 16),
            const Text('Would you like to take a short break?'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              _markTaskComplete();
            },
            child: const Text('Skip Break'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(ctx);
              _startTimer(); // Start break timer
            },
            child: Text('$_breakDuration min Break'),
          ),
        ],
      ),
    );
  }

  void _showBreakCompleteDialog() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Break Over!'),
        content: const Text('Ready for another session or done for now?'),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              Navigator.pop(context, true); // Return to goal detail
            },
            child: const Text('Done'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(ctx);
              _resetTimer();
              _startTimer();
            },
            child: const Text('Continue Studying'),
          ),
        ],
      ),
    );
  }

  Future<void> _markTaskComplete() async {
    try {
      await _goalsService.completeTask(widget.task.goalId, widget.task.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Task completed! Keep up the great work! 🎉'),
            backgroundColor: Colors.green,
          ),
        );
        Navigator.pop(context, true);
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error completing task: $e')),
      );
    }
  }

  Future<void> _launchActivity() async {
    final activityType = widget.task.activityType;
    
    Widget? targetScreen;
    
    switch (activityType) {
      case GoalActivityType.pastQuestions:
        // Navigate to Exam Prep intro
        targetScreen = const ExamPrepIntroPage();
        break;
        
      case GoalActivityType.topicStudy:
        // Navigate to AI Tutor
        targetScreen = const AITutorHomePage();
        break;
        
      case GoalActivityType.weaknessFocus:
        // Navigate to Weakness Areas
        targetScreen = const WeaknessAreasPage();
        break;
        
      case GoalActivityType.notePractice:
        // Navigate to Upload Notes
        targetScreen = const ExamPrepUploadNotesPage();
        break;
    }

    if (targetScreen != null && mounted) {
      final result = await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => targetScreen!),
      );
      
      // If activity was completed, auto-mark task as done
      if (result == true) {
        _isCompleted = true;
        _markTaskComplete();
      }
    }
  }

  String _formatTime(int seconds) {
    final mins = seconds ~/ 60;
    final secs = seconds % 60;
    return '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    final progress = 1 - (_remainingSeconds / (_isBreak ? _breakDuration * 60 : _focusDuration * 60));

    return Scaffold(
      appBar: AppBar(
        title: Text(_isBreak ? 'Break Time' : 'Focus Session'),
        actions: [
          if (_isCompleted)
            TextButton.icon(
              onPressed: _markTaskComplete,
              icon: const Icon(Icons.check),
              label: const Text('Complete'),
            ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            // Task Info Card
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
                borderRadius: BorderRadius.circular(20),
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
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: primaryColor.withOpacity(0.1),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(
                          _getActivityIcon(widget.task.activityType),
                          color: primaryColor,
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              widget.task.subject,
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            Text(
                              widget.task.activityType.displayName,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: Colors.grey,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (widget.task.topics.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      children: widget.task.topics
                          .map((t) => Chip(
                                label: Text(t, style: const TextStyle(fontSize: 12)),
                                visualDensity: VisualDensity.compact,
                              ))
                          .toList(),
                    ),
                  ],
                ],
              ),
            ),

            const SizedBox(height: 40),

            // Timer Circle
            ScaleTransition(
              scale: _isRunning ? _pulseAnimation : const AlwaysStoppedAnimation(1.0),
              child: SizedBox(
                width: 250,
                height: 250,
                child: Stack(
                  children: [
                    // Background circle
                    SizedBox(
                      width: 250,
                      height: 250,
                      child: CircularProgressIndicator(
                        value: 1,
                        strokeWidth: 12,
                        backgroundColor: isDark ? Colors.white12 : Colors.grey[200],
                        valueColor: const AlwaysStoppedAnimation(Colors.transparent),
                      ),
                    ),
                    // Progress circle
                    SizedBox(
                      width: 250,
                      height: 250,
                      child: CircularProgressIndicator(
                        value: progress,
                        strokeWidth: 12,
                        backgroundColor: Colors.transparent,
                        valueColor: AlwaysStoppedAnimation(
                          _isBreak ? Colors.green : primaryColor,
                        ),
                      ),
                    ),
                    // Timer text
                    Center(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            _formatTime(_remainingSeconds),
                            style: theme.textTheme.displayLarge?.copyWith(
                              fontWeight: FontWeight.bold,
                              fontFeatures: [const FontFeature.tabularFigures()],
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            _isBreak ? 'Break Time' : 'Focus',
                            style: TextStyle(
                              color: _isBreak ? Colors.green : primaryColor,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 40),

            // Control Buttons
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                // Reset Button
                IconButton.outlined(
                  onPressed: _resetTimer,
                  icon: const Icon(Icons.refresh),
                  iconSize: 28,
                ),
                const SizedBox(width: 24),
                // Play/Pause Button
                FilledButton.icon(
                  onPressed: _isRunning ? _pauseTimer : _startTimer,
                  icon: Icon(_isRunning ? Icons.pause : Icons.play_arrow),
                  label: Text(_isRunning ? 'Pause' : 'Start'),
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
                    backgroundColor: _isBreak ? Colors.green : primaryColor,
                  ),
                ),
                const SizedBox(width: 24),
                // Skip Button
                IconButton.outlined(
                  onPressed: () {
                    _timer?.cancel();
                    _onTimerComplete();
                  },
                  icon: const Icon(Icons.skip_next),
                  iconSize: 28,
                ),
              ],
            ),

            const SizedBox(height: 40),

            // Launch Activity Button
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _launchActivity,
                icon: Icon(_getActivityIcon(widget.task.activityType)),
                label: Text('Open ${widget.task.activityType.displayName}'),
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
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
}
