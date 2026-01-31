import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../services/smart_learning_service.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../routes/app_routes.dart';
import '../../models/study_task.dart';
import '../../models/study_plan.dart';

class SetupPlanScreen extends StatefulWidget {
  final StudyPlan? planToEdit;
  
  const SetupPlanScreen({super.key, this.planToEdit});

  @override
  State<SetupPlanScreen> createState() => _SetupPlanScreenState();
}

class _SetupPlanScreenState extends State<SetupPlanScreen> {
  final PageController _pageController = PageController();
  int _currentStep = 0;
  bool _isLoading = false;
  bool _isEditing = false;
  
  // Step 1: Exam
  String? _selectedExamType;
  List<String> _examTypes = [];
  DateTime? _examDate;
  bool _isCustomExam = false;
  final TextEditingController _customExamController = TextEditingController();
  final TextEditingController _customSubjectController = TextEditingController();
  
  // Step 2: Subjects
  List<String> _availableSubjects = [];
  final Set<String> _selectedSubjects = {};
  final Set<String> _prioritySubjects = {};
  
  // Step 3: Availability
  // Stores hours available for each date (Key: yyyy-MM-dd)
  final Map<String, int> _availableDays = {};
  String _preferredTime = 'afternoon';

  // Step 4: Daily Activities
  // Stores selected activities for each date (Key: yyyy-MM-dd)
  final Map<String, Set<StudyTaskType>> _dailyActivities = {};
  
  // Configuration for specific activities (Key: "Day_TaskType")
  final Map<String, Map<String, dynamic>> _activityConfigs = {};

  @override
  void initState() {
    super.initState();
    _initializeDates();
    _loadExamTypes();
    
    if (widget.planToEdit != null) {
      _initializeEditMode();
    }
  }

  Future<void> _initializeEditMode() async {
    final plan = widget.planToEdit!;
    _isEditing = true;
    _selectedExamType = plan.examType;
    _examDate = plan.examDate;
    _selectedSubjects.addAll(plan.subjects);
    _prioritySubjects.addAll(plan.prioritySubjects);
    _preferredTime = plan.preferredTime;
    
    // Handle old plans that use day names (e.g., 'Monday') vs new plans with date keys (e.g., '2026-01-15')
    // Check if the plan's availableDays keys are valid dates or day names
    final planDays = plan.availableDays;
    bool hasOldFormat = false;
    
    if (planDays.isNotEmpty) {
      final firstKey = planDays.keys.first;
      // Try to parse first key as date - if it fails, it's the old format
      try {
        DateTime.parse(firstKey);
      } catch (e) {
        hasOldFormat = true;
      }
    }
    
    if (hasOldFormat) {
      // Old format with day names - initialize fresh dates for the plan's week
      _availableDays.clear();
      _dailyActivities.clear();
      
      // Use the plan's weekStart as reference
      for (int i = 0; i < 7; i++) {
        final date = plan.weekStart.add(Duration(days: i));
        final dateKey = DateFormat('yyyy-MM-dd').format(date);
        final dayName = DateFormat('EEEE').format(date); // Monday, Tuesday, etc.
        
        // Try to match old day name to get the hours
        _availableDays[dateKey] = planDays[dayName] ?? 0;
        _dailyActivities[dateKey] = {};
      }
    } else {
      // New format with date keys - use directly
      _availableDays.addAll(planDays);
      // Ensure dailyActivities has entries for all days
      for (final key in planDays.keys) {
        _dailyActivities[key] ??= {};
      }
    }
    
    // Load existing tasks to reconstruct _dailyActivities and _activityConfigs
    // This prevents tasks from being deleted when editing the plan
    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user != null) {
        final existingTasks = await SmartLearningService().getTasksForDateRange(
          user.uid,
          plan.weekStart,
          plan.weekEnd,
          planId: plan.id,
        );
        
        // Group tasks by day and extract their types
        for (final task in existingTasks) {
            final dateKey = DateFormat('yyyy-MM-dd').format(task.date);
            
            // Use dateKey if it exists in our initialized keys
            if (_dailyActivities.containsKey(dateKey)) {
             _dailyActivities[dateKey]!.add(task.taskType);
             
              // Preserve config
              final configKey = '${dateKey}_${task.taskType.name}';
               if (!_activityConfigs.containsKey(configKey)) {
                _activityConfigs[configKey] = {
                  'topic': task.topic,
                  'subject': task.subject,
                  if (task.metadata != null) ...task.metadata!,
                };
              }
            }
        }
        
        if (mounted) setState(() {});
      }
    } catch (e) {
      debugPrint('Error loading existing tasks for edit: $e');
    }
  }

  void _initializeDates() {
    if (_isEditing) return; // Will be handled in _initializeEditMode
    
    final now = DateTime.now();
    // Start from Today to match "Rolling Plan" logic
    final weekStart = DateTime(now.year, now.month, now.day);
    
    _availableDays.clear();
    _dailyActivities.clear();
    
    for (int i = 0; i < 7; i++) {
      final date = weekStart.add(Duration(days: i));
      final key = DateFormat('yyyy-MM-dd').format(date);
      _availableDays[key] = 0;
      _dailyActivities[key] = {};
    }
  }

  Future<void> _loadExamTypes() async {
    setState(() => _isLoading = true);
    try {
      final types = await ExamPrepService().getExamTypes();
      setState(() {
        _examTypes = types;
        _isLoading = false;
      });
    } catch (e) {
      setState(() => _isLoading = false);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to load exam types: $e')),
        );
      }
    }
  }

  Future<void> _loadSubjects() async {
    if (_selectedExamType == null && !_isCustomExam) return;
    
    // For custom exams, skip loading from service
    if (_isCustomExam) {
      setState(() {
        _availableSubjects = [];
        _isLoading = false;
      });
      return;
    }
    
    setState(() => _isLoading = true);
    try {
      final subjects = await ExamPrepService().getSubjectsForExam(_selectedExamType!);
      setState(() {
        _availableSubjects = subjects;
        _isLoading = false;
      });
    } catch (e) {
      setState(() => _isLoading = false);
      // Fallback for demo/dev if service fails
      setState(() {
         _availableSubjects = ['Mathematics', 'English', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Government', 'Literature'];
      });
    }
  }

  void _addCustomSubject() {
    final subject = _customSubjectController.text.trim();
    if (subject.isNotEmpty && !_availableSubjects.contains(subject)) {
      setState(() {
        _availableSubjects.add(subject);
        _selectedSubjects.add(subject);
      });
      _customSubjectController.clear();
    }
  }

  Future<void> _pickExamDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _examDate ?? now.add(const Duration(days: 30)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
      helpText: 'Select your exam date',
    );
    
    if (picked != null) {
      setState(() => _examDate = picked);
    }
  }

  void _nextStep() {
    if (_currentStep < 3) {
      if (_currentStep == 0) {
        _loadSubjects();
      }
      setState(() => _currentStep++);
      _pageController.nextPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    } else {
      _savePlan();
    }
  }

  void _previousStep() {
    if (_currentStep > 0) {
      setState(() => _currentStep--);
      _pageController.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    }
  }

  bool get _canProceed {
    switch (_currentStep) {
      case 0:
        final hasExam = _isCustomExam 
            ? _customExamController.text.trim().isNotEmpty 
            : _selectedExamType != null;
        return hasExam && _examDate != null;
      case 1:
        return _selectedSubjects.isNotEmpty;
      case 2:
        return _availableDays.values.any((h) => h > 0);
      case 3:
        // At least one activity selected for days with hours
        return _dailyActivities.entries.any((e) => 
          (_availableDays[e.key] ?? 0) > 0 && e.value.isNotEmpty
        );
      default:
        return false;
    }
  }

  Future<void> _savePlan() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() => _isLoading = true);

    try {
      final examType = _isCustomExam 
          ? _customExamController.text.trim() 
          : _selectedExamType!;
          
      if (_isEditing) {
        // Update existing plan
        await SmartLearningService().updatePlan(
          planId: widget.planToEdit!.id,
          userId: user.uid,
          examType: examType,
          examDate: _examDate!,
          subjects: _selectedSubjects.toList(),
          prioritySubjects: _prioritySubjects.toList(),
          availableDays: _availableDays,
          preferredTime: _preferredTime,
          dailyActivities: _dailyActivities.map((k, v) => MapEntry(k, v.toList())),
          activityConfigs: _activityConfigs,
        );
      } else {
        // Create new plan
        await SmartLearningService().createPlan(
          userId: user.uid,
          examType: examType,
          examDate: _examDate!,
          subjects: _selectedSubjects.toList(),
          prioritySubjects: _prioritySubjects.toList(),
          availableDays: _availableDays,
          preferredTime: _preferredTime,
          dailyActivities: _dailyActivities.map((k, v) => MapEntry(k, v.toList())),
          activityConfigs: _activityConfigs,
        );
      }

      if (mounted) {
        // Return to previous screen with success indicator
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error saving plan: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }
  
  Future<void> _configureActivity(String day, StudyTaskType type) async {
    final configKey = '${day}_${type.name}';
    final currentConfig = _activityConfigs[configKey] ?? {};
    final user = FirebaseAuth.instance.currentUser;
    
    // Determine context for the dialog
    final examType = _isCustomExam ? _customExamController.text : _selectedExamType ?? '';
    
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) => ActivityConfigDialog(
        taskType: type,
        day: day,
        initialConfig: currentConfig,
        userId: user?.uid ?? '',
        examType: examType,
        subjects: _selectedSubjects.toList(),
      ),
    );
     
    if (result != null && mounted) {
      setState(() {
        _activityConfigs[configKey] = result;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return GradientScaffold(
      appBar: AppBar(
        title: Text(_isEditing ? 'Edit Study Plan' : 'Create Study Plan'),
        centerTitle: true,
      ),
      body: Column(
        children: [
          // Progress indicator
          _buildProgressIndicator(theme),
          
          // Step content
          Expanded(
            child: PageView(
              controller: _pageController,
              physics: const NeverScrollableScrollPhysics(),
              children: [
                _buildExamStep(theme, isDark),
                _buildSubjectsStep(theme, isDark),
                _buildAvailabilityStep(theme, isDark),
                _buildActivitiesStep(theme, isDark),
              ],
            ),
          ),
          
          // Navigation buttons
          _buildNavigationButtons(theme),
        ],
      ),
    );
  }

  Widget _buildProgressIndicator(ThemeData theme) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Row(
        children: List.generate(4, (index) {
          final isActive = index <= _currentStep;
          
          return Expanded(
            child: Row(
              children: [
                Expanded(
                  child: Container(
                    height: 4,
                    decoration: BoxDecoration(
                      color: isActive 
                          ? theme.colorScheme.primary 
                          : theme.colorScheme.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                if (index < 3) const SizedBox(width: 8),
              ],
            ),
          );
        }),
      ),
    );
  }

  Widget _buildExamStep(ThemeData theme, bool isDark) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'What are you preparing for?',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Select your exam type and set your target date',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.textTheme.bodySmall?.color,
            ),
          ),
          const SizedBox(height: 24),
          
          // Exam Type Selection
          Text('Exam Type', style: theme.textTheme.titleMedium),
          const SizedBox(height: 12),
          
          if (_isLoading && _examTypes.isEmpty)
            const Center(child: CircularProgressIndicator())
          else
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                // Standard exam types
                ..._examTypes.map((type) {
                  final isSelected = _selectedExamType == type && !_isCustomExam;
                  return ChoiceChip(
                    label: Text(type),
                    selected: isSelected,
                    onSelected: (selected) {
                      setState(() {
                        _isCustomExam = false;
                        _selectedExamType = selected ? type : null;
                        _selectedSubjects.clear();
                        _prioritySubjects.clear();
                      });
                    },
                    selectedColor: theme.colorScheme.primaryContainer,
                    labelStyle: TextStyle(
                      color: isSelected 
                          ? theme.colorScheme.onPrimaryContainer 
                          : null,
                      fontWeight: isSelected ? FontWeight.bold : null,
                    ),
                  );
                }),
                // Custom exam chip
                ChoiceChip(
                  label: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.add, size: 16),
                      SizedBox(width: 4),
                      Text('Custom'),
                    ],
                  ),
                  selected: _isCustomExam,
                  onSelected: (selected) {
                    setState(() {
                      _isCustomExam = selected;
                      if (selected) {
                        _selectedExamType = null;
                        _selectedSubjects.clear();
                        _prioritySubjects.clear();
                        _availableSubjects = [];
                      }
                    });
                  },
                  selectedColor: Colors.orange.shade100,
                  labelStyle: TextStyle(
                    color: _isCustomExam ? Colors.orange.shade800 : null,
                    fontWeight: _isCustomExam ? FontWeight.bold : null,
                  ),
                ),
              ],
            ),
          
          // Custom exam name input
          if (_isCustomExam) ...[
            const SizedBox(height: 16),
            TextField(
              controller: _customExamController,
              decoration: InputDecoration(
                labelText: 'Exam Name',
                hintText: 'e.g., GRE, SAT, University Finals',
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                prefixIcon: const Icon(Icons.edit),
              ),
              onChanged: (_) => setState(() {}),
            ),
          ],
          
          const SizedBox(height: 32),
          
          // Exam Date Picker
          Text('Exam Date', style: theme.textTheme.titleMedium),
          const SizedBox(height: 12),
          
          InkWell(
            onTap: _pickExamDate,
            borderRadius: BorderRadius.circular(12),
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100],
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: _examDate != null 
                      ? theme.colorScheme.primary 
                      : Colors.transparent,
                  width: 2,
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    Icons.calendar_today,
                    color: theme.colorScheme.primary,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      _examDate != null
                          ? '${_examDate!.day}/${_examDate!.month}/${_examDate!.year}'
                          : 'Select exam date',
                      style: theme.textTheme.bodyLarge?.copyWith(
                        color: _examDate != null ? null : theme.hintColor,
                      ),
                    ),
                  ),
                  if (_examDate != null) ...[
                    Text(
                      '${_examDate!.difference(DateTime.now()).inDays} days left',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.primary,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSubjectsStep(ThemeData theme, bool isDark) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _isCustomExam ? 'Add your subjects' : 'Which subjects are you taking?',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            _isCustomExam
                ? 'Add the subjects you want to study for your custom exam'
                : 'Select all subjects and mark priority ones for extra focus',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.textTheme.bodySmall?.color,
            ),
          ),
          const SizedBox(height: 24),
          
          // Custom subject input (always shown for custom exams, optional for others)
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _customSubjectController,
                  decoration: InputDecoration(
                    labelText: 'Add Subject',
                    hintText: 'e.g., Mathematics, Physics',
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    prefixIcon: const Icon(Icons.add),
                  ),
                  onSubmitted: (_) => _addCustomSubject(),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed: _addCustomSubject,
                child: const Text('Add'),
              ),
            ],
          ),
          
          const SizedBox(height: 16),
          
          if (_isLoading)
            const Center(child: CircularProgressIndicator())
          else if (_availableSubjects.isEmpty && !_isCustomExam)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100],
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                children: [
                  Icon(
                    Icons.info_outline,
                    color: theme.colorScheme.primary,
                    size: 32,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'No subjects found for ${_selectedExamType ?? 'this exam'}',
                    style: theme.textTheme.bodyMedium,
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Add custom subjects above',
                    style: theme.textTheme.bodySmall,
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            )
          else if (_availableSubjects.isEmpty && _isCustomExam)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.orange.withOpacity(0.1),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.orange.withOpacity(0.3)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.lightbulb_outline, color: Colors.orange),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'Add the subjects you want to include in your study plan',
                      style: theme.textTheme.bodySmall,
                    ),
                  ),
                ],
              ),
            )
          else
            ...List.generate(_availableSubjects.length, (index) {
              final subject = _availableSubjects[index];
              final isSelected = _selectedSubjects.contains(subject);
              final isPriority = _prioritySubjects.contains(subject);
              
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                decoration: BoxDecoration(
                  color: isSelected 
                      ? theme.colorScheme.primaryContainer.withOpacity(0.3)
                      : (isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100]),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isPriority 
                        ? Colors.orange 
                        : (isSelected ? theme.colorScheme.primary : Colors.transparent),
                    width: 2,
                  ),
                ),
                child: ListTile(
                  title: Text(
                    subject,
                    style: TextStyle(
                      fontWeight: isSelected ? FontWeight.bold : null,
                    ),
                  ),
                  leading: Checkbox(
                    value: isSelected,
                    onChanged: (selected) {
                      setState(() {
                        if (selected == true) {
                          _selectedSubjects.add(subject);
                        } else {
                          _selectedSubjects.remove(subject);
                          _prioritySubjects.remove(subject);
                        }
                      });
                    },
                  ),
                  trailing: isSelected
                      ? IconButton(
                          icon: Icon(
                            isPriority ? Icons.star : Icons.star_border,
                            color: isPriority ? Colors.orange : Colors.grey,
                          ),
                          onPressed: () {
                            setState(() {
                              if (isPriority) {
                                _prioritySubjects.remove(subject);
                              } else {
                                _prioritySubjects.add(subject);
                              }
                            });
                          },
                          tooltip: 'Mark as priority',
                        )
                      : null,
                ),
              );
            }),
          
          if (_prioritySubjects.isNotEmpty) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.orange.withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Colors.orange.withOpacity(0.3)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.star, color: Colors.orange, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Priority subjects get extra practice time',
                      style: theme.textTheme.bodySmall,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildAvailabilityStep(ThemeData theme, bool isDark) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const times = [
      ('morning', 'Morning', Icons.wb_sunny_outlined),
      ('afternoon', 'Afternoon', Icons.wb_cloudy_outlined),
      ('evening', 'Evening', Icons.nightlight_outlined),
    ];

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'When can you study?',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Set hours per day (0 = rest day)',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.textTheme.bodySmall?.color,
            ),
          ),
          const SizedBox(height: 24),
          
          // Days selection (Date based)
          ..._availableDays.keys.map((dateKey) {
            final date = DateTime.parse(dateKey);
            final dayName = DateFormat('E, MMM d').format(date); // Mon, Oct 23
            final hours = _availableDays[dateKey] ?? 0;
            final isActive = hours > 0;
            final isPast = date.isBefore(DateTime(DateTime.now().year, DateTime.now().month, DateTime.now().day));
            
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(
                color: isActive 
                    ? theme.colorScheme.primaryContainer.withOpacity(0.3)
                    : (isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100]),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  SizedBox(
                    width: 100,
                    child: Text(
                      dayName,
                      style: TextStyle(
                        fontWeight: isActive ? FontWeight.bold : null,
                        color: isPast ? Colors.grey : null,
                        fontSize: 13,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Slider(
                      value: hours.toDouble(),
                      min: 0,
                      onChanged: isPast ? null : (value) { // Disable past dates
                        setState(() {
                          _availableDays[dateKey] = value.toInt();
                        });
                      },
                      max: 4,
                      divisions: 4,
                      label: hours == 0 ? 'Rest' : '$hours hr${hours > 1 ? 's' : ''}',
                    ),
                  ),
                  SizedBox(
                    width: 50,
                    child: Text(
                      hours == 0 ? 'Rest' : '$hours hr',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: hours == 0 ? Colors.grey : theme.colorScheme.primary,
                      ),
                      textAlign: TextAlign.right,
                    ),
                  ),
                ],
              ),
            );
          }),
          
          const SizedBox(height: 24),
          
          // Preferred time
          Text('Preferred Study Time', style: theme.textTheme.titleMedium),
          const SizedBox(height: 12),
          
          Wrap(
            spacing: 8,
            runSpacing: 12,
            children: times.map((time) {
              final isSelected = _preferredTime == time.$1;
              return ChoiceChip(
                label: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(time.$3, size: 16),
                    const SizedBox(width: 4),
                    Text(time.$2),
                  ],
                ),
                selected: isSelected,
                onSelected: (selected) {
                  if (selected) {
                    setState(() => _preferredTime = time.$1);
                  }
                },
                selectedColor: theme.colorScheme.primaryContainer,
              );
            }).toList(),
          ),
          
          const SizedBox(height: 24),
          
          // Summary
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: theme.colorScheme.primaryContainer.withOpacity(0.2),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Weekly Summary',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  '${_availableDays.values.where((h) => h > 0).length} study days • '
                  '${_availableDays.values.fold(0, (a, b) => a + b)} hours/week',
                  style: theme.textTheme.bodyMedium,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActivitiesStep(ThemeData theme, bool isDark) {
    final studyDays = _availableDays.entries.where((e) => e.value > 0).toList();

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'What activities would you like to do?',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Select the study activities for each day',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.textTheme.bodySmall?.color,
            ),
          ),
          const SizedBox(height: 24),

          if (studyDays.isEmpty)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.orange.withOpacity(0.1),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                children: [
                  Icon(Icons.warning, color: Colors.orange),
                  SizedBox(width: 12),
                  Expanded(child: Text('No study days selected. Go back and set your availability.')),
                ],
              ),
            )
          else
            ...studyDays.map((dayEntry) {
              final day = dayEntry.key;
              final selectedActivities = _dailyActivities[day] ?? {};

              return Container(
                margin: const EdgeInsets.only(bottom: 16),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[50],
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: selectedActivities.isNotEmpty
                        ? theme.colorScheme.primary.withOpacity(0.5)
                        : Colors.grey.withOpacity(0.3),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          Icons.calendar_today,
                          size: 18,
                          color: theme.colorScheme.primary,
                        ),
                        const SizedBox(width: 8),
                        Text(
                          DateFormat('EEE, MMM d').format(DateTime.parse(day)),
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const Spacer(),
                        Text(
                          '${dayEntry.value} hr${dayEntry.value > 1 ? 's' : ''}',
                          style: TextStyle(
                            color: theme.colorScheme.primary,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: StudyTaskType.values.map((type) {
                        final isSelected = selectedActivities.contains(type);
                        return InputChip(
                          label: Text(type.displayName),
                          selected: isSelected,
                          showCheckmark: false,
                          onPressed: () {
                            if (!isSelected) {
                              setState(() => _dailyActivities[day]!.add(type));
                            }
                            _configureActivity(day, type);
                          },
                          onDeleted: isSelected 
                              ? () {
                                  setState(() {
                                    _dailyActivities[day]!.remove(type);
                                    _activityConfigs.remove('${day}_${type.name}');
                                  });
                                }
                              : null,
                          selectedColor: theme.colorScheme.primaryContainer,
                          deleteIcon: const Icon(Icons.close, size: 16),
                          avatar: isSelected 
                              ? Icon(Icons.edit, size: 16, color: theme.colorScheme.onPrimaryContainer)
                              : Icon(
                                  _getIconForTaskType(type),
                                  size: 16,
                                  color: theme.colorScheme.primary,
                                ),
                        );
                      }).toList(),
                    ),
                  ],
                ),
              );
            }),

          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.blue.withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              children: [
                const Icon(Icons.info_outline, color: Colors.blue, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Tasks will be generated based on your selections',
                    style: theme.textTheme.bodySmall,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  IconData _getIconForTaskType(StudyTaskType type) {
    switch (type) {
      case StudyTaskType.topicStudy:
        return Icons.school;
      case StudyTaskType.pastQuestions:
        return Icons.history_edu;
      case StudyTaskType.revision:
        return Icons.replay;
      case StudyTaskType.weaknessFocus:
        return Icons.track_changes;
      case StudyTaskType.mockExam:
        return Icons.assignment;
      case StudyTaskType.notePractice:
        return Icons.note_alt;
    }
  }

  Widget _buildNavigationButtons(ThemeData theme) {
    return Container(
      padding: const EdgeInsets.all(16),
      child: Row(
        children: [
          if (_currentStep > 0)
            Expanded(
              child: OutlinedButton(
                onPressed: _previousStep,
                child: const Text('Back'),
              ),
            ),
          if (_currentStep > 0) const SizedBox(width: 16),
          Expanded(
            flex: _currentStep == 0 ? 1 : 2,
            child: FilledButton(
              onPressed: _canProceed && !_isLoading ? _nextStep : null,
              child: _isLoading
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(_currentStep == 3 ? 'Create Plan' : 'Continue'),
            ),
          ),
        ],
      ),
    );
  }
}

class ActivityConfigDialog extends StatefulWidget {
  final StudyTaskType taskType;
  final String day;
  final Map<String, dynamic> initialConfig;
  final String userId;
  final String examType;
  final List<String> subjects;

  const ActivityConfigDialog({
    super.key,
    required this.taskType,
    required this.day,
    required this.initialConfig,
    required this.userId,
    required this.examType,
    required this.subjects,
  });

  @override
  State<ActivityConfigDialog> createState() => _ActivityConfigDialogState();
}

class _ActivityConfigDialogState extends State<ActivityConfigDialog> {
  late Map<String, dynamic> _config;
  final Map<String, TextEditingController> _subjectTopicsControllers = {};
  final TextEditingController _topicsController = TextEditingController();
  
  bool _isLoading = false;
  List<String> _availableYears = [];
  Map<String, List<String>> _weaknessAreas = {}; // Subject -> Areas
  String? _statusMessage;
  String? _selectedSubject;
  TimeOfDay? _selectedTime;

  @override
  void initState() {
    super.initState();
    _config = Map.from(widget.initialConfig);
    
    // Initialize scheduled time if present
    if (_config.containsKey('scheduledTime') && _config['scheduledTime'] != null) {
      final timeParts = (_config['scheduledTime'] as String).split(':');
      if (timeParts.length == 2) {
        _selectedTime = TimeOfDay(
          hour: int.tryParse(timeParts[0]) ?? 9,
          minute: int.tryParse(timeParts[1]) ?? 0,
        );
      }
    }
    
    // Initialize per-subject config if multiple subjects
    if (widget.subjects.length > 1) {
      _selectedSubject = widget.subjects.first;
      // Initialize per-subject topics controllers
      for (final subject in widget.subjects) {
        _subjectTopicsControllers[subject] = TextEditingController(
          text: (_config['subjectTopics'] as Map?)?[subject] ?? '',
        );
      }
      // Ensure subjectTopics map exists in config
      _config['subjectTopics'] ??= <String, String>{};
    } else if (_config.containsKey('topic')) {
      _topicsController.text = _config['topic'];
    }
    
    _loadData();
  }
  
  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    try {
      if (widget.taskType == StudyTaskType.pastQuestions) {
        // Load years (just use first subject or general)
        final years = await ExamPrepService().getAvailableYears(widget.examType, widget.subjects.firstOrNull ?? '');
        setState(() => _availableYears = years);
      } else if (widget.taskType == StudyTaskType.weaknessFocus) {
        // Load weaknesses for all subjects
        final weaknesses = <String, List<String>>{};
        for (final subject in widget.subjects) {
          final areas = await SmartLearningService().getWeaknessAreas(widget.userId, subject);
          if (areas.isNotEmpty) {
            weaknesses[subject] = areas;
          }
        }
        setState(() {
          _weaknessAreas = weaknesses;
          if (weaknesses.isEmpty) {
            _statusMessage = 'No weakness assessment report yet.';
          }
        });
      }
    } catch (e) {
      // ignore
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Row(
        children: [
          Icon(widget.taskType.iconName == 'school' ? Icons.school : Icons.assignment),
          const SizedBox(width: 8),
          Expanded(child: Text('${widget.taskType.displayName} Settings')),
        ],
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Details for ${widget.day}'),
            const SizedBox(height: 16),
            
            // Time picker for scheduling notifications
            InkWell(
              onTap: () async {
                final time = await showTimePicker(
                  context: context,
                  initialTime: _selectedTime ?? const TimeOfDay(hour: 9, minute: 0),
                );
                if (time != null) {
                  setState(() {
                    _selectedTime = time;
                    _config['scheduledTime'] = '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';
                  });
                }
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 16),
                decoration: BoxDecoration(
                  border: Border.all(color: Colors.grey.shade400),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.access_time, size: 20),
                    const SizedBox(width: 12),
                    Text(
                      _selectedTime != null
                          ? 'Scheduled: ${_selectedTime!.format(context)}'
                          : 'Set Study Time (optional)',
                      style: TextStyle(
                        color: _selectedTime != null ? null : Colors.grey.shade600,
                      ),
                    ),
                    const Spacer(),
                    if (_selectedTime != null)
                      IconButton(
                        icon: const Icon(Icons.clear, size: 18),
                        onPressed: () {
                          setState(() {
                            _selectedTime = null;
                            _config.remove('scheduledTime');
                          });
                        },
                        padding: EdgeInsets.zero,
                        constraints: const BoxConstraints(),
                      )
                    else
                      const Icon(Icons.chevron_right, size: 20),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Set a time for notification reminders',
              style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
            ),
            const SizedBox(height: 16),
            
            if (_isLoading)
              const Center(child: CircularProgressIndicator())
            else
              _buildSpecificFields(),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, _config),
          child: const Text('Save'),
        ),
      ],
    );
  }

  Widget _buildSpecificFields() {
    switch (widget.taskType) {
      case StudyTaskType.topicStudy:
      case StudyTaskType.revision:
        return _buildSubjectBasedConfig();
      case StudyTaskType.pastQuestions:
        return _buildPastQuestionsConfig();
        
      case StudyTaskType.weaknessFocus:
        if (_statusMessage != null) {
          return Text(_statusMessage!, style: const TextStyle(fontStyle: FontStyle.italic));
        }
        if (_weaknessAreas.isEmpty) return const SizedBox.shrink();
        
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Select Focus Areas'),
            const SizedBox(height: 12),
            ..._weaknessAreas.entries.map((entry) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(entry.key, style: const TextStyle(fontWeight: FontWeight.bold)), // Subject
                  Wrap(
                    spacing: 8,
                    children: entry.value.map((area) {
                      final selected = (_config['weaknessAreas'] as List?)?.contains(area) ?? false;
                      return FilterChip(
                        label: Text(area),
                        selected: selected,
                        onSelected: (val) {
                          setState(() {
                            final list = List<String>.from(_config['weaknessAreas'] ?? []);
                            if (val) {
                              list.add(area);
                            } else {
                              list.remove(area);
                            }
                            _config['weaknessAreas'] = list;
                          });
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 8),
                ],
              );
            }),
          ],
        );
        
      case StudyTaskType.notePractice:
        return const Text(
          'You will be asked to upload or select a note when you start this task.',
          style: TextStyle(fontStyle: FontStyle.italic),
        );
        
      case StudyTaskType.mockExam:
         return const Text(
          'Mock exams are full-length timed tests.',
          style: TextStyle(fontStyle: FontStyle.italic),
        );

      default:
        return const Text('No specific configuration needed.');
    }
  }

  Widget _buildSubjectBasedConfig({bool showTutorOption = false}) {
    // Single subject - simple config
    if (widget.subjects.length <= 1) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (widget.subjects.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(
                'Subject: ${widget.subjects.first}',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
          const Text('Focus Topics'),
          const SizedBox(height: 8),
          TextField(
            controller: _topicsController,
            decoration: const InputDecoration(
              hintText: 'Enter topics (e.g. Algebra, Matrix)',
              border: OutlineInputBorder(),
            ),
            maxLines: 2,
            onChanged: (val) => _config['topic'] = val,
          ),
          const SizedBox(height: 8),
          const Text('Enter specific topics you want to cover.', style: TextStyle(fontSize: 12, color: Colors.grey)),
          if (showTutorOption) ...[
            const SizedBox(height: 16),
            CheckboxListTile(
              value: _config['needsTutor'] ?? false,
              onChanged: (val) => setState(() => _config['needsTutor'] = val),
              title: const Text('Request tutor session'),
              subtitle: const Text('Find a tutor for this subject'),
              dense: true,
              contentPadding: EdgeInsets.zero,
            ),
          ],
        ],
      );
    }

    // Multiple subjects - show subject selector with per-subject config
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Configure each subject:', style: TextStyle(fontWeight: FontWeight.w500)),
        const SizedBox(height: 12),
        
        // Subject chips
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: widget.subjects.map((subject) {
            final isSelected = _selectedSubject == subject;
            final hasConfig = (_subjectTopicsControllers[subject]?.text.isNotEmpty ?? false);
            return FilterChip(
              label: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(subject),
                  if (hasConfig) ...[
                    const SizedBox(width: 4),
                    const Icon(Icons.check_circle, size: 14, color: Colors.green),
                  ],
                ],
              ),
              selected: isSelected,
              onSelected: (_) => setState(() => _selectedSubject = subject),
              selectedColor: Theme.of(context).colorScheme.primary.withOpacity(0.2),
            );
          }).toList(),
        ),
        
        const SizedBox(height: 16),
        const Divider(),
        const SizedBox(height: 12),
        
        // Config for selected subject
        if (_selectedSubject != null) ...[
          Text(
            _selectedSubject!,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          const Text('Focus Topics'),
          const SizedBox(height: 8),
          TextField(
            controller: _subjectTopicsControllers[_selectedSubject],
            decoration: InputDecoration(
              hintText: 'Enter topics for $_selectedSubject',
              border: const OutlineInputBorder(),
            ),
            maxLines: 2,
            onChanged: (val) {
              final subjectTopics = Map<String, String>.from(_config['subjectTopics'] ?? {});
              subjectTopics[_selectedSubject!] = val;
              _config['subjectTopics'] = subjectTopics;
            },
          ),
          const SizedBox(height: 8),
          Text('e.g. Algebra, Trigonometry for $_selectedSubject', style: const TextStyle(fontSize: 12, color: Colors.grey)),
          
          if (showTutorOption) ...[
            const SizedBox(height: 12),
            CheckboxListTile(
              value: (_config['subjectTutor'] as Map?)?[_selectedSubject] ?? false,
              onChanged: (val) {
                setState(() {
                  final tutorMap = Map<String, bool>.from(_config['subjectTutor'] ?? {});
                  tutorMap[_selectedSubject!] = val ?? false;
                  _config['subjectTutor'] = tutorMap;
                });
              },
              title: Text('Request tutor for $_selectedSubject'),
              dense: true,
              contentPadding: EdgeInsets.zero,
            ),
          ],
        ],
      ],
    );
  }

  Widget _buildPastQuestionsConfig() {
    // Subject selector for past questions
    if (widget.subjects.length > 1) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Select Subject'),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: _config['subject'],
            decoration: const InputDecoration(border: OutlineInputBorder()),
            items: widget.subjects
                .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                .toList(),
            onChanged: (val) => setState(() => _config['subject'] = val),
            hint: const Text('Select Subject'),
          ),
          const SizedBox(height: 16),
          const Text('Select Year'),
          const SizedBox(height: 8),
          if (_availableYears.isEmpty)
            const Text('No past questions available yet.', style: TextStyle(fontStyle: FontStyle.italic))
          else
            DropdownButtonFormField<String>(
              value: _config['year'],
              decoration: const InputDecoration(border: OutlineInputBorder()),
              items: _availableYears
                  .map((y) => DropdownMenuItem(value: y, child: Text(y)))
                  .toList(),
              onChanged: (val) => setState(() => _config['year'] = val),
              hint: const Text('Select Year'),
            ),
        ],
      );
    }

    // Single subject
    if (_availableYears.isEmpty) {
      return const Text('No past questions available yet.');
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (widget.subjects.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              'Subject: ${widget.subjects.first}',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
          ),
        const Text('Select Year'),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          value: _config['year'],
          decoration: const InputDecoration(border: OutlineInputBorder()),
          items: _availableYears
              .map((y) => DropdownMenuItem(value: y, child: Text(y)))
              .toList(),
          onChanged: (val) => setState(() => _config['year'] = val),
          hint: const Text('Select Year'),
        ),
      ],
    );
  }
}

