import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../../services/study_goals_service.dart';
import '../../services/exam_prep_service.dart';

class CreateGoalScreen extends StatefulWidget {
  const CreateGoalScreen({super.key});

  @override
  State<CreateGoalScreen> createState() => _CreateGoalScreenState();
}

class _CreateGoalScreenState extends State<CreateGoalScreen> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _objectiveController = TextEditingController();
  final _customExamController = TextEditingController();
  
  final _goalsService = StudyGoalsService();
  
  String? _selectedExamType;
  List<String> _examTypes = [];
  bool _isCustomExam = false;
  DateTime? _deadline;
  final List<String> _objectives = [];
  bool _isLoading = false;
  bool _isLoadingExams = true;

  @override
  void initState() {
    super.initState();
    _loadExamTypes();
  }

  Future<void> _loadExamTypes() async {
    try {
      final types = await ExamPrepService().getExamTypes();
      setState(() {
        _examTypes = types;
        _isLoadingExams = false;
      });
    } catch (e) {
      setState(() => _isLoadingExams = false);
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _objectiveController.dispose();
    _customExamController.dispose();
    super.dispose();
  }

  void _addObjective() {
    final objective = _objectiveController.text.trim();
    if (objective.isNotEmpty) {
      setState(() {
        _objectives.add(objective);
        _objectiveController.clear();
      });
    }
  }

  void _removeObjective(int index) {
    setState(() => _objectives.removeAt(index));
  }

  Future<void> _pickDeadline() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _deadline ?? DateTime.now().add(const Duration(days: 30)),
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (picked != null) {
      setState(() => _deadline = picked);
    }
  }

  Future<void> _createGoal() async {
    if (!_formKey.currentState!.validate()) return;
    if (_deadline == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select a deadline')),
      );
      return;
    }
    if (_objectives.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please add at least one objective')),
      );
      return;
    }
    if (_selectedExamType == null && !_isCustomExam) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select an exam type')),
      );
      return;
    }

    setState(() => _isLoading = true);
    try {
      final userId = FirebaseAuth.instance.currentUser?.uid;
      if (userId == null) throw Exception('User not signed in');

      final goalId = await _goalsService.createGoal(
        userId: userId,
        title: _titleController.text.trim(),
        objectives: _objectives,
        examType: _isCustomExam ? 'custom' : _selectedExamType!,
        customExamName: _isCustomExam ? _customExamController.text.trim() : null,
        deadline: _deadline!,
      );

      // Call AI to analyze goal and generate insights (fire and forget)
      FirebaseFunctions.instance.httpsCallable('analyzeStudyGoal').call({
        'goalId': goalId,
      }).then((_) => debugPrint('Goal analysis complete')).catchError((e) {
        debugPrint('Goal analysis error: $e');
      });

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Goal created! AI is analyzing your objectives...'),
            backgroundColor: Colors.green,
          ),
        );
        Navigator.pop(context, true);
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error creating goal: $e')),
      );
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final primaryColor = theme.colorScheme.primary;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Create Study Goal'),
      ),
      body: Form(
        key: _formKey,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Goal Title
              Text('Goal Title', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              TextFormField(
                controller: _titleController,
                decoration: InputDecoration(
                  hintText: 'e.g., Master WAEC Mathematics',
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  prefixIcon: const Icon(Icons.flag),
                  filled: true,
                  fillColor: isDark ? const Color(0xFF2A2A40) : Colors.grey[50],
                ),
                validator: (value) {
                  if (value == null || value.trim().isEmpty) {
                    return 'Please enter a goal title';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 24),

              // Exam Type
              Text('Exam Type', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              if (_isLoadingExams)
                const Center(child: CircularProgressIndicator())
              else
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ..._examTypes.map((type) {
                      final isSelected = _selectedExamType == type && !_isCustomExam;
                      return ChoiceChip(
                        label: Text(type),
                        selected: isSelected,
                        onSelected: (selected) {
                          setState(() {
                            _isCustomExam = false;
                            _selectedExamType = selected ? type : null;
                          });
                        },
                        selectedColor: primaryColor.withOpacity(0.3),
                      );
                    }),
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
                          if (selected) _selectedExamType = null;
                        });
                      },
                      selectedColor: Colors.orange.withOpacity(0.3),
                    ),
                  ],
                ),
              if (_isCustomExam) ...[
                const SizedBox(height: 12),
                TextFormField(
                  controller: _customExamController,
                  decoration: InputDecoration(
                    labelText: 'Custom Exam Name',
                    hintText: 'e.g., GRE, University Finals',
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    filled: true,
                    fillColor: isDark ? const Color(0xFF2A2A40) : Colors.grey[50],
                  ),
                  validator: (value) {
                    if (_isCustomExam && (value == null || value.trim().isEmpty)) {
                      return 'Please enter custom exam name';
                    }
                    return null;
                  },
                ),
              ],
              const SizedBox(height: 24),

              // Deadline
              Text('Deadline', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              InkWell(
                onTap: _pickDeadline,
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF2A2A40) : Colors.grey[50],
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: _deadline != null
                          ? primaryColor
                          : (isDark ? Colors.white24 : Colors.grey[300]!),
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.calendar_today, color: primaryColor),
                      const SizedBox(width: 12),
                      Text(
                        _deadline != null
                            ? DateFormat('EEEE, MMMM d, yyyy').format(_deadline!)
                            : 'Select deadline date',
                        style: TextStyle(
                          color: _deadline != null
                              ? null
                              : (isDark ? Colors.grey[400] : Colors.grey[600]),
                        ),
                      ),
                      const Spacer(),
                      if (_deadline != null)
                        Text(
                          '${_deadline!.difference(DateTime.now()).inDays} days',
                          style: TextStyle(
                            color: primaryColor,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),

              // Objectives
              Text('Objectives', style: theme.textTheme.titleMedium),
              const SizedBox(height: 4),
              Text(
                'What do you want to achieve?',
                style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _objectiveController,
                      decoration: InputDecoration(
                        hintText: 'e.g., Complete all algebra topics',
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        filled: true,
                        fillColor: isDark ? const Color(0xFF2A2A40) : Colors.grey[50],
                      ),
                      onFieldSubmitted: (_) => _addObjective(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _addObjective,
                    icon: const Icon(Icons.add),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (_objectives.isEmpty)
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: isDark ? Colors.white.withOpacity(0.05) : Colors.grey[100],
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isDark ? Colors.white12 : Colors.grey[300]!,
                      style: BorderStyle.solid,
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.lightbulb_outline, color: Colors.orange[300]),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          'Add objectives like "Complete 100 past questions" or "Master trigonometry"',
                          style: theme.textTheme.bodySmall,
                        ),
                      ),
                    ],
                  ),
                )
              else
                ...List.generate(_objectives.length, (index) {
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(
                      color: primaryColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.check_circle, color: primaryColor, size: 20),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(_objectives[index]),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, size: 18),
                          onPressed: () => _removeObjective(index),
                          visualDensity: VisualDensity.compact,
                        ),
                      ],
                    ),
                  );
                }),
              
              const SizedBox(height: 32),

              // Create Button
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _isLoading ? null : _createGoal,
                  icon: _isLoading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.rocket_launch),
                  label: Text(_isLoading ? 'Creating...' : 'Create Goal'),
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
