import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_session.dart';
import '../../models/action_item.dart';
import '../../services/mentorship_session_service.dart';
import 'voice_call_screen.dart';

class SessionDetailsScreen extends StatefulWidget {
  final MentorshipSession session;
  final String otherUserName; // Name of the other person (mentor or student)
  final bool isMentor; // True if current user is the mentor

  const SessionDetailsScreen({
    super.key,
    required this.session,
    required this.otherUserName,
    required this.isMentor,
  });

  @override
  State<SessionDetailsScreen> createState() => _SessionDetailsScreenState();
}

class _SessionDetailsScreenState extends State<SessionDetailsScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final MentorshipSessionService _sessionService = MentorshipSessionService();
  final TextEditingController _agendaController = TextEditingController();
  final TextEditingController _notesController = TextEditingController();
  final TextEditingController _objectiveController = TextEditingController();
  final TextEditingController _actionItemController = TextEditingController();
  
  List<String> _learningObjectives = [];
  bool _isEditing = false;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _agendaController.text = widget.session.agenda;
    _notesController.text = widget.session.sharedNotes;
    _learningObjectives = List.from(widget.session.learningObjectives);
  }

  @override
  void dispose() {
    _tabController.dispose();
    _agendaController.dispose();
    _notesController.dispose();
    _objectiveController.dispose();
    _actionItemController.dispose();
    super.dispose();
  }

  bool get _canJoinCall {
    // Allow joining if scheduled or already in progress
    if (widget.session.status != 'scheduled' && widget.session.status != 'in_progress') {
      return false;
    }
    
    final now = DateTime.now();
    final sessionTime = widget.session.scheduledAt;
    final sessionEnd = sessionTime.add(Duration(minutes: widget.session.durationMinutes));
    
    // Can join 15 minutes before to 15 minutes after end time
    final canJoinFrom = sessionTime.subtract(const Duration(minutes: 15));
    final canJoinUntil = sessionEnd.add(const Duration(minutes: 15));
    
    return now.isAfter(canJoinFrom) && now.isBefore(canJoinUntil);
  }

  Future<void> _joinVoiceCall() async {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => VoiceCallScreen(
          session: widget.session,
          otherUserName: widget.otherUserName,
          isMentor: widget.isMentor,
        ),
      ),
    );
  }

  Future<void> _saveAgenda() async {
    setState(() => _isSaving = true);
    try {
      final currentUserId = FirebaseAuth.instance.currentUser!.uid;
      
      await _sessionService.updateAgenda(
        sessionId: widget.session.id,
        agenda: _agendaController.text,
        learningObjectives: _learningObjectives,
        updatedBy: currentUserId,
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Agenda saved successfully')),
        );
        setState(() => _isEditing = false);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to save agenda: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _saveNotes() async {
    setState(() => _isSaving = true);
    try {
      final currentUserId = FirebaseAuth.instance.currentUser!.uid;
      
      await _sessionService.updateNotes(
        sessionId: widget.session.id,
        notes: _notesController.text,
        updatedBy: currentUserId,
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Notes saved successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to save notes: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  void _addObjective() {
    if (_objectiveController.text.trim().isEmpty) return;
    
    setState(() {
      _learningObjectives.add(_objectiveController.text.trim());
      _objectiveController.clear();
    });
  }

  void _removeObjective(int index) {
    setState(() => _learningObjectives.removeAt(index));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.session.goal.isNotEmpty ? widget.session.goal : 'Session Details'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
        actions: [
          if (_canJoinCall)
            Padding(
              padding: const EdgeInsets.only(right: 8.0),
              child: ElevatedButton.icon(
                onPressed: _joinVoiceCall,
                icon: const Icon(Icons.phone, size: 20),
                label: const Text('Join Call'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.green,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(20),
                  ),
                ),
              ),
            ),
        ],
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.white,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          tabs: const [
            Tab(icon: Icon(Icons.list_alt), text: 'Agenda'),
            Tab(icon: Icon(Icons.notes), text: 'Notes'),
            Tab(icon: Icon(Icons.attach_file), text: 'Resources'),
            Tab(icon: Icon(Icons.check_circle_outline), text: 'Actions'),
          ],
        ),
      ),
      body: Column(
        children: [
          // Session Info Header
          Container(
            padding: const EdgeInsets.all(16),
            color: Colors.grey.shade100,
            child: Row(
              children: [
                Icon(Icons.calendar_today, color: Colors.deepPurple, size: 20),
                const SizedBox(width: 8),
                Text(
                  DateFormat('MMM dd, yyyy • hh:mm a').format(widget.session.scheduledAt),
                  style: const TextStyle(fontWeight: FontWeight.w500),
                ),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: _getStatusColor(widget.session.status),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    widget.session.status.toUpperCase(),
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),

          // Tab Content
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildAgendaTab(),
                _buildNotesTab(),
                _buildResourcesTab(),
                _buildActionItemsTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAgendaTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Session Agenda',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              TextButton.icon(
                onPressed: () {
                  if (_isEditing) {
                    _saveAgenda();
                  } else {
                    setState(() => _isEditing = true);
                  }
                },
                icon: Icon(_isEditing ? Icons.save : Icons.edit),
                label: Text(_isEditing ? 'Save' : 'Edit'),
              ),
            ],
          ),
          const SizedBox(height: 16),

          if (_isEditing)
            TextField(
              controller: _agendaController,
              maxLines: 5,
              decoration: const InputDecoration(
                hintText: 'What will be covered in this session?',
                border: OutlineInputBorder(),
              ),
            )
          else
            Text(
              _agendaController.text.isEmpty 
                  ? 'No agenda set yet' 
                  : _agendaController.text,
              style: const TextStyle(fontSize: 16),
            ),

          const SizedBox(height: 24),
          const Text(
            'Learning Objectives',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),

          if (_isEditing) ...[
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _objectiveController,
                    decoration: const InputDecoration(
                      hintText: 'Add learning objective',
                      border: OutlineInputBorder(),
                    ),
                    onSubmitted: (_) => _addObjective(),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  onPressed: _addObjective,
                  icon: const Icon(Icons.add_circle),
                  color: Colors.deepPurple,
                ),
              ],
            ),
            const SizedBox(height: 8),
          ],

          ..._learningObjectives.asMap().entries.map((entry) {
            return ListTile(
              leading: const Icon(Icons.check_circle_outline, color: Colors.green),
              title: Text(entry.value),
              trailing: _isEditing
                  ? IconButton(
                      icon: const Icon(Icons.delete, color: Colors.red),
                      onPressed: () => _removeObjective(entry.key),
                    )
                  : null,
            );
          }).toList(),

          if (_learningObjectives.isEmpty && !_isEditing)
            const Padding(
              padding: EdgeInsets.all(16.0),
              child: Text(
                'No learning objectives set',
                style: TextStyle(color: Colors.grey),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildNotesTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Session Notes',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              if (_isSaving)
                const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _notesController,
            maxLines: 15,
            decoration: const InputDecoration(
              hintText: 'Take notes during the session...',
              border: OutlineInputBorder(),
            ),
            onChanged: (_) {
              // Auto-save after 2 seconds of no typing
              Future.delayed(const Duration(seconds: 2), () {
                if (mounted) _saveNotes();
              });
            },
          ),
          const SizedBox(height: 8),
          const Text(
            'Notes are shared between mentor and student',
            style: TextStyle(fontSize: 12, color: Colors.grey),
          ),
        ],
      ),
    );
  }

  Widget _buildResourcesTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'Session Resources',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 16),
        
        if (widget.session.resourceUrls.isEmpty)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(32.0),
              child: Column(
                children: [
                  Icon(Icons.attach_file, size: 64, color: Colors.grey),
                  SizedBox(height: 16),
                  Text(
                    'No resources added yet',
                    style: TextStyle(color: Colors.grey),
                  ),
                ],
              ),
            ),
          )
        else
          ...widget.session.resourceUrls.map((url) {
            return ListTile(
              leading: const Icon(Icons.link, color: Colors.deepPurple),
              title: Text(url),
              trailing: const Icon(Icons.open_in_new),
              onTap: () {
                // Open URL
              },
            );
          }).toList(),
      ],
    );
  }

  Widget _buildActionItemsTab() {
    return StreamBuilder<List<ActionItem>>(
      stream: _sessionService.getSessionActionItems(widget.session.id),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final actionItems = snapshot.data ?? [];

        return Column(
          children: [
            Expanded(
              child: actionItems.isEmpty
                  ? const Center(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.check_circle_outline, size: 64, color: Colors.grey),
                          SizedBox(height: 16),
                          Text(
                            'No action items yet',
                            style: TextStyle(color: Colors.grey),
                          ),
                        ],
                      ),
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: actionItems.length,
                      itemBuilder: (context, index) {
                        final item = actionItems[index];
                        return _buildActionItemCard(item);
                      },
                    ),
            ),
            
            // Add Action Item Button
            Padding(
              padding: const EdgeInsets.all(16.0),
              child: ElevatedButton.icon(
                onPressed: () => _showAddActionItemDialog(),
                icon: const Icon(Icons.add),
                label: const Text('Add Action Item'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.deepPurple,
                  foregroundColor: Colors.white,
                  minimumSize: const Size(double.infinity, 48),
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _buildActionItemCard(ActionItem item) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: ListTile(
        leading: Checkbox(
          value: item.isCompleted,
          onChanged: (value) {
            _sessionService.toggleActionItem(item.id, value ?? false);
          },
        ),
        title: Text(
          item.title,
          style: TextStyle(
            decoration: item.isCompleted ? TextDecoration.lineThrough : null,
          ),
        ),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (item.description.isNotEmpty)
              Text(item.description),
            const SizedBox(height: 4),
            Row(
              children: [
                Icon(
                  item.assignedTo == 'mentor' ? Icons.school : Icons.person,
                  size: 14,
                  color: Colors.deepPurple,
                ),
                const SizedBox(width: 4),
                Text(
                  item.assignedTo == 'mentor' ? 'Mentor' : 'Student',
                  style: const TextStyle(fontSize: 12),
                ),
                if (item.dueDate != null) ...[
                  const SizedBox(width: 16),
                  Icon(
                    Icons.calendar_today,
                    size: 14,
                    color: item.isOverdue ? Colors.red : Colors.grey,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    DateFormat('MMM dd').format(item.dueDate!),
                    style: TextStyle(
                      fontSize: 12,
                      color: item.isOverdue ? Colors.red : Colors.grey,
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

  void _showAddActionItemDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Add Action Item'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _actionItemController,
              decoration: const InputDecoration(
                labelText: 'Action Item',
                hintText: 'What needs to be done?',
              ),
            ),
            // Add more fields here for assignee, due date, etc.
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () async {
              if (_actionItemController.text.trim().isEmpty) return;
              
              try {
                await _sessionService.createActionItem(
                  sessionId: widget.session.id,
                  title: _actionItemController.text.trim(),
                  description: '',
                  assignedTo: 'student', // Default to student
                  createdBy: FirebaseAuth.instance.currentUser!.uid,
                );
                
                _actionItemController.clear();
                if (context.mounted) Navigator.pop(context);
              } catch (e) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Failed to add action item: $e')),
                );
              }
            },
            child: const Text('Add'),
          ),
        ],
      ),
    );
  }

  Color _getStatusColor(String status) {
    switch (status) {
      case 'scheduled':
        return Colors.blue;
      case 'in_progress':
        return Colors.green;
      case 'completed':
        return Colors.grey;
      case 'cancelled':
        return Colors.red;
      default:
        return Colors.grey;
    }
  }
}
