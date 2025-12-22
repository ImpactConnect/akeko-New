import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_session.dart';
import '../../services/mentorship_session_service.dart';

class SessionEditScreen extends StatefulWidget {
  final MentorshipSession session;
  final String mentorName;

  const SessionEditScreen({
    Key? key,
    required this.session,
    required this.mentorName,
  }) : super(key: key);

  @override
  State<SessionEditScreen> createState() => _SessionEditScreenState();
}

class _SessionEditScreenState extends State<SessionEditScreen> {
  final _sessionService = MentorshipSessionService();
  final _formKey = GlobalKey<FormState>();
  
  late DateTime _selectedDate;
  late TimeOfDay _selectedTime;
  late int _selectedDuration;
  late TextEditingController _goalController;
  late TextEditingController _agendaController;
  late TextEditingController _challengesController;
  late List<TextEditingController> _questionControllers;
  late List<TextEditingController> _objectiveControllers;
  
  bool _isSubmitting = false;

  @override
  void initState() {
    super.initState();
    
    // Pre-fill with current session data
    _selectedDate = widget.session.scheduledAt;
    _selectedTime = TimeOfDay.fromDateTime(widget.session.scheduledAt);
    _selectedDuration = widget.session.durationMinutes;
    _goalController = TextEditingController(text: widget.session.goal);
    _agendaController = TextEditingController(text: widget.session.agenda);
    _challengesController = TextEditingController(text: widget.session.challenges);
    
    // Pre-fill questions
    _questionControllers = widget.session.questions
        .map((q) => TextEditingController(text: q))
        .toList();
    if (_questionControllers.isEmpty) {
      _questionControllers.add(TextEditingController());
    }
    
    // Pre-fill learning objectives
    _objectiveControllers = widget.session.learningObjectives
        .map((obj) => TextEditingController(text: obj))
        .toList();
    if (_objectiveControllers.isEmpty) {
      _objectiveControllers.add(TextEditingController());
    }
  }

  @override
  void dispose() {
    _goalController.dispose();
    _agendaController.dispose();
    _challengesController.dispose();
    for (var controller in _questionControllers) {
      controller.dispose();
    }
    for (var controller in _objectiveControllers) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _selectDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 90)),
    );
    if (picked != null) {
      setState(() => _selectedDate = picked);
    }
  }

  Future<void> _selectTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: _selectedTime,
    );
    if (picked != null) {
      setState(() => _selectedTime = picked);
    }
  }

  void _addQuestion() {
    setState(() => _questionControllers.add(TextEditingController()));
  }

  void _removeQuestion(int index) {
    if (_questionControllers.length > 1) {
      setState(() {
        _questionControllers[index].dispose();
        _questionControllers.removeAt(index);
      });
    }
  }

  void _addObjective() {
    setState(() => _objectiveControllers.add(TextEditingController()));
  }

  void _removeObjective(int index) {
    if (_objectiveControllers.length > 1) {
      setState(() {
        _objectiveControllers[index].dispose();
        _objectiveControllers.removeAt(index);
      });
    }
  }

  Future<void> _submitUpdatedSession() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSubmitting = true);

    try {
      final newScheduledAt = DateTime(
        _selectedDate.year,
        _selectedDate.month,
        _selectedDate.day,
        _selectedTime.hour,
        _selectedTime.minute,
      );

      final objectives = _objectiveControllers
          .map((c) => c.text.trim())
          .where((s) => s.isNotEmpty)
          .toList();

      await _sessionService.updateSessionAfterChanges(
        sessionId: widget.session.id,
        newScheduledAt: newScheduledAt,
        updatedAgenda: _agendaController.text.trim(),
        updatedObjectives: objectives,
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Session updated and resubmitted for approval!'),
            backgroundColor: Colors.green,
          ),
        );
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Edit Session'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Mentor Feedback Card
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.amber.shade300, width: 2),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.feedback, color: Colors.amber.shade700, size: 24),
                      const SizedBox(width: 12),
                      Text(
                        'Mentor\'s Feedback',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: Colors.amber.shade900,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.session.requestChangesReason ??
                              'Please update the session details.',
                          style: const TextStyle(fontSize: 15),
                        ),
                        if (widget.session.mentorComment.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          const Divider(),
                          const SizedBox(height: 8),
                          Text(
                            'Suggestion:',
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: Colors.grey[700],
                              fontSize: 14,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            widget.session.mentorComment,
                            style: const TextStyle(
                              fontSize: 14,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Date & Time Section
            Text(
              'When would you like to meet?',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 12),

            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _selectDate,
                    icon: const Icon(Icons.calendar_today),
                    label: Text(DateFormat('MMM dd, yyyy').format(_selectedDate)),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _selectTime,
                    icon: const Icon(Icons.access_time),
                    label: Text(_selectedTime.format(context)),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 16),

            // Duration
            DropdownButtonFormField<int>(
              value: _selectedDuration,
              decoration: const InputDecoration(
                labelText: 'Session Duration',
                prefixIcon: Icon(Icons.timer),
                border: OutlineInputBorder(),
              ),
              items: [30, 60, 90, 120].map((mins) {
                return DropdownMenuItem(
                  value: mins,
                  child: Text('$mins minutes'),
                );
              }).toList(),
              onChanged: (value) {
                if (value != null) setState(() => _selectedDuration = value);
              },
            ),

            const SizedBox(height: 24),

            // Session Goal
            TextFormField(
              controller: _goalController,
              decoration: const InputDecoration(
                labelText: 'Session Goal',
                hintText: 'What do you want to achieve?',
                prefixIcon: Icon(Icons.flag),
                border: OutlineInputBorder(),
              ),
              validator: (val) =>
                  val?.trim().isEmpty ?? true ? 'Please enter a goal' : null,
            ),

            const SizedBox(height: 16),

            // Agenda
            TextFormField(
              controller: _agendaController,
              maxLines: 4,
              decoration: const InputDecoration(
                labelText: 'Session Agenda',
                hintText: 'What topics do you want to cover?',
                border: OutlineInputBorder(),
              ),
            ),

            const SizedBox(height: 24),

            // Learning Objectives
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Learning Objectives',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                ),
                TextButton.icon(
                  onPressed: _addObjective,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Add'),
                ),
              ],
            ),
            const SizedBox(height: 8),

            ..._objectiveControllers.asMap().entries.map((entry) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: TextFormField(
                  controller: entry.value,
                  decoration: InputDecoration(
                    hintText: 'Objective ${entry.key + 1}',
                    border: const OutlineInputBorder(),
                    suffixIcon: _objectiveControllers.length > 1
                        ? IconButton(
                            icon: const Icon(Icons.remove_circle, color: Colors.red),
                            onPressed: () => _removeObjective(entry.key),
                          )
                        : null,
                  ),
                ),
              );
            }).toList(),

            const SizedBox(height: 16),

            // Challenges
            TextFormField(
              controller: _challengesController,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Challenges (optional)',
                hintText: 'What are you struggling with?',
                border: OutlineInputBorder(),
              ),
            ),

            const SizedBox(height: 24),

            // Questions
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Questions to Discuss',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                ),
                TextButton.icon(
                  onPressed: _addQuestion,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Add'),
                ),
              ],
            ),
            const SizedBox(height: 8),

            ..._questionControllers.asMap().entries.map((entry) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: TextFormField(
                  controller: entry.value,
                  decoration: InputDecoration(
                    hintText: 'Question ${entry.key + 1}',
                    border: const OutlineInputBorder(),
                    suffixIcon: _questionControllers.length > 1
                        ? IconButton(
                            icon: const Icon(Icons.remove_circle, color: Colors.red),
                            onPressed: () => _removeQuestion(entry.key),
                          )
                        : null,
                  ),
                ),
              );
            }).toList(),

            const SizedBox(height: 32),

            // Submit Button
            SizedBox(
              height: 56,
              child: ElevatedButton.icon(
                onPressed: _isSubmitting ? null : _submitUpdatedSession,
                icon: _isSubmitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          valueColor: AlwaysStoppedAnimation(Colors.white),
                        ),
                      )
                    : const Icon(Icons.send),
                label: Text(_isSubmitting ? 'Resubmitting...' : 'Resubmit for Approval'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.deepPurple,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              ),
            ),

            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}
