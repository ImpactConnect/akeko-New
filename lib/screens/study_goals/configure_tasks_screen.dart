import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../models/goal_task.dart';
import '../../services/study_goals_service.dart';
import '../../services/exam_prep_service.dart';
import '../../services/smart_learning_service.dart';

class ConfigureTasksScreen extends StatefulWidget {
  final String goalId;
  final String examType;
  final String? customExamName;
  final Map<DateTime, TimeOfDay> selectedDays;

  const ConfigureTasksScreen({
    super.key,
    required this.goalId,
    required this.examType,
    this.customExamName,
    required this.selectedDays,
  });

  @override
  State<ConfigureTasksScreen> createState() => _ConfigureTasksScreenState();
}

class _ConfigureTasksScreenState extends State<ConfigureTasksScreen> {
  final _goalsService = StudyGoalsService();
  
  // Map: date -> activity configuration
  final Map<DateTime, _TaskConfig> _taskConfigs = {};
  
  List<String> _subjects = [];
  Map<String, List<String>> _weaknessAreas = {};
  bool _isLoadingSubjects = true;
  bool _isSaving = false;

  // Cache for available years per subject
  final Map<String, List<String>> _availableYears = {};
  final Set<String> _loadingYearsSubjects = {};

  @override
  void initState() {
    super.initState();
    // Initialize configs for each selected day
    for (final day in widget.selectedDays.keys) {
      _taskConfigs[day] = _TaskConfig();
    }
    _loadSubjects();
  }

  Future<void> _loadSubjects() async {
    try {
      if (widget.examType != 'custom') {
        final subjects = await ExamPrepService().getSubjectsForExam(widget.examType);
        if (mounted) {
          setState(() {
            _subjects = subjects;
            _isLoadingSubjects = false;
          });
        }
        
        // Load weakness areas for each subject
        final userId = FirebaseAuth.instance.currentUser?.uid;
        if (userId != null) {
          for (final subject in subjects) {
            final areas = await SmartLearningService().getWeaknessAreas(userId, subject);
            if (areas.isNotEmpty) {
              _weaknessAreas[subject] = areas;
            }
          }
          if (mounted) setState(() {});
        }
      } else {
        if (mounted) setState(() => _isLoadingSubjects = false);
      }
    } catch (e) {
      if (mounted) setState(() => _isLoadingSubjects = false);
    }
  }

  Future<void> _fetchYearsIfNeeded(String subject) async {
    if (_availableYears.containsKey(subject) || _loadingYearsSubjects.contains(subject)) return;
    
    if (widget.examType == 'custom') return;

    if (mounted) setState(() => _loadingYearsSubjects.add(subject));
    
    try {
      final years = await ExamPrepService().getAvailableYears(widget.examType, subject);
      if (mounted) {
        setState(() {
          _availableYears[subject] = years;
          _loadingYearsSubjects.remove(subject);
        });
      }
    } catch (e) {
      debugPrint('Error loading years: $e');
      if (mounted) {
        setState(() => _loadingYearsSubjects.remove(subject));
      }
    }
  }

  Future<void> _saveTasks() async {
    // Validate all configs
    for (final entry in _taskConfigs.entries) {
      if (entry.value.activityType == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Please select an activity for ${DateFormat('MMM d').format(entry.key)}'),
          ),
        );
        return;
      }
      if (entry.value.subject == null || entry.value.subject!.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Please enter a subject for ${DateFormat('MMM d').format(entry.key)}'),
          ),
        );
        return;
      }
    }

    setState(() => _isSaving = true);
    try {
      final userId = FirebaseAuth.instance.currentUser?.uid;
      if (userId == null) throw Exception('User not signed in');

      final tasks = <GoalTask>[];
      for (final entry in _taskConfigs.entries) {
        final date = entry.key;
        final config = entry.value;
        final time = widget.selectedDays[date]!;
        
        tasks.add(GoalTask(
          id: '', // Will be set by service
          goalId: widget.goalId,
          userId: userId,
          date: date,
          scheduledTime: '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}',
          activityType: config.activityType!,
          subject: config.subject!,
          topics: config.topics,
          weaknessAreas: config.weaknessAreas,
          year: config.year,
          durationMinutes: config.duration,
        ));
      }

      await _goalsService.addTasks(widget.goalId, tasks);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Added ${tasks.length} tasks to your goal!'),
            backgroundColor: Colors.green,
          ),
        );
        // Pop back to goal detail
        Navigator.of(context)
          ..pop() // ConfigureTasksScreen
          ..pop() // SelectDaysScreen
          ..pop(true); // SelectExamScreen -> return true to GoalDetailScreen
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error saving tasks: $e')),
      );
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    final sortedDays = widget.selectedDays.keys.toList()..sort();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Configure Activities'),
      ),
      body: Column(
        children: [
          // Header
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            color: isDark ? const Color(0xFF1E1E2E) : Colors.grey[50],
            child: Text(
              'Set up activities for each selected day',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: isDark ? Colors.grey[400] : Colors.grey[600],
              ),
              textAlign: TextAlign.center,
            ),
          ),

          // Days List
          Expanded(
            child: _isLoadingSubjects
                ? const Center(child: CircularProgressIndicator())
                : ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: sortedDays.length,
                    itemBuilder: (context, index) {
                      final day = sortedDays[index];
                      final time = widget.selectedDays[day]!;
                      return _buildDayConfigCard(
                        day, time, theme, isDark, primaryColor,
                      );
                    },
                  ),
          ),

          // Save Button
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
                  onPressed: _isSaving ? null : _saveTasks,
                  icon: _isSaving
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.check),
                  label: Text(_isSaving ? 'Saving...' : 'Save ${sortedDays.length} Tasks'),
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

  Widget _buildDayConfigCard(
    DateTime day,
    TimeOfDay time,
    ThemeData theme,
    bool isDark,
    Color primaryColor,
  ) {
    final config = _taskConfigs[day]!;

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF2A2A40) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isDark ? Colors.white12 : Colors.grey[200]!,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Day Header
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: primaryColor.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(Icons.calendar_today, color: primaryColor, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      DateFormat('EEEE').format(day),
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      '${DateFormat('MMM d').format(day)} at ${time.format(context)}',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: Colors.grey,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Activity Type Selection
          Text('Activity Type', style: theme.textTheme.labelMedium),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: GoalActivityType.values.map((type) {
              final isSelected = config.activityType == type;
              return ChoiceChip(
                label: Text(type.displayName),
                selected: isSelected,
                onSelected: (selected) {
                  setState(() {
                    config.activityType = selected ? type : null;
                    if (config.activityType == GoalActivityType.pastQuestions && config.subject != null) {
                      _fetchYearsIfNeeded(config.subject!);
                    }
                    // Reset type-specific fields
                    config.topics = [];
                    config.weaknessAreas = null;
                  });
                },
                selectedColor: primaryColor.withOpacity(0.3),
                avatar: Icon(
                  _getActivityIcon(type),
                  size: 18,
                  color: isSelected ? primaryColor : Colors.grey,
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 16),

          // Subject Field
          Text('Subject', style: theme.textTheme.labelMedium),
          const SizedBox(height: 8),
          if (_subjects.isNotEmpty)
            DropdownButtonFormField<String>(
              menuMaxHeight: 400,
              value: config.subject,
              decoration: InputDecoration(
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                filled: true,
                fillColor: isDark ? Colors.white10 : Colors.grey[100],
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              ),
              hint: const Text('Select subject'),
              items: _subjects.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
              onChanged: (value) {
                setState(() {
                  config.subject = value;
                  if (value != null && config.activityType == GoalActivityType.pastQuestions) {
                    _fetchYearsIfNeeded(value);
                  }
                });
              },
            )
          else
            TextFormField(
              decoration: InputDecoration(
                hintText: 'Enter subject name',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                filled: true,
                fillColor: isDark ? Colors.white10 : Colors.grey[100],
              ),
              onChanged: (value) => config.subject = value,
            ),
          const SizedBox(height: 12),

          // Type-specific fields
          if (config.activityType == GoalActivityType.topicStudy) ...[
            Text('Topics (optional)', style: theme.textTheme.labelMedium),
            const SizedBox(height: 8),
            TextFormField(
              decoration: InputDecoration(
                hintText: 'e.g., Algebra, Quadratic equations',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                filled: true,
                fillColor: isDark ? Colors.white10 : Colors.grey[100],
              ),
              onChanged: (value) {
                config.topics = value.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
              },
            ),
          ],

          if (config.activityType == GoalActivityType.pastQuestions && widget.examType != 'custom') ...[
            Text('Year (optional)', style: theme.textTheme.labelMedium),
            const SizedBox(height: 8),
            if (config.subject != null && _loadingYearsSubjects.contains(config.subject!))
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 8.0),
                child: LinearProgressIndicator(),
              )
            else if (config.subject != null && 
                     _availableYears.containsKey(config.subject!) && 
                     _availableYears[config.subject!]!.isNotEmpty)
              DropdownButtonFormField<String>(
                menuMaxHeight: 300,
                value: config.year,
                decoration: InputDecoration(
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  filled: true,
                  fillColor: isDark ? Colors.white10 : Colors.grey[100],
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                ),
                hint: const Text('Select year'),
                items: _availableYears[config.subject!]!.map((y) => DropdownMenuItem(value: y, child: Text(y))).toList(),
                onChanged: (value) => setState(() => config.year = value),
              )
            else
              TextFormField(
                decoration: InputDecoration(
                  hintText: 'e.g., 2023',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  filled: true,
                  fillColor: isDark ? Colors.white10 : Colors.grey[100],
                ),
                keyboardType: TextInputType.number,
                onChanged: (value) => config.year = value,
              ),
          ],

          if (config.activityType == GoalActivityType.weaknessFocus &&
              config.subject != null &&
              _weaknessAreas.containsKey(config.subject)) ...[
            const SizedBox(height: 12),
            Text('Focus Areas', style: theme.textTheme.labelMedium),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _weaknessAreas[config.subject]!.map((area) {
                final isSelected = config.weaknessAreas?.contains(area) ?? false;
                return FilterChip(
                  label: Text(area),
                  selected: isSelected,
                  onSelected: (selected) {
                    setState(() {
                      config.weaknessAreas ??= [];
                      if (selected) {
                        config.weaknessAreas!.add(area);
                      } else {
                        config.weaknessAreas!.remove(area);
                      }
                    });
                  },
                  selectedColor: Colors.orange.withOpacity(0.3),
                );
              }).toList(),
            ),
          ],

          // Duration
          const SizedBox(height: 12),
          Row(
            children: [
              Text('Duration: ', style: theme.textTheme.labelMedium),
              const SizedBox(width: 8),
              DropdownButton<int>(
                value: config.duration,
                items: [15, 30, 45, 60, 90, 120]
                    .map((d) => DropdownMenuItem(value: d, child: Text('$d min')))
                    .toList(),
                onChanged: (value) {
                  setState(() => config.duration = value ?? 30);
                },
              ),
            ],
          ),
        ],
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

class _TaskConfig {
  GoalActivityType? activityType;
  String? subject;
  List<String> topics = [];
  List<String>? weaknessAreas;
  String? year;
  int duration = 30;
}
