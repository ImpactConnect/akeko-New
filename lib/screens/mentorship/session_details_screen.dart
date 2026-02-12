import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:file_picker/file_picker.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:intl/intl.dart';
import 'dart:io';
import '../../models/mentorship_session.dart';
import '../../models/action_item.dart';
import '../../services/mentorship_session_service.dart';
import 'voice_call_screen.dart';
import 'mentorship_chat_screen.dart';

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

class _SessionDetailsScreenState extends State<SessionDetailsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final MentorshipSessionService _sessionService = MentorshipSessionService();
  final TextEditingController _agendaController = TextEditingController();
  final TextEditingController _notesController = TextEditingController();
  final TextEditingController _objectiveController = TextEditingController();
  final TextEditingController _actionItemController = TextEditingController();

  List<String> _learningObjectives = [];
  bool _isEditing = false;
  bool _isSaving = false;
  bool _isUploadingResource = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 3,
      vsync: this,
    ); // Changed from 4 to 3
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
    if (widget.session.status != 'scheduled' &&
        widget.session.status != 'in_progress') {
      return false;
    }

    // Check if session time has passed
    final sessionEndTime = widget.session.scheduledAt.add(
      Duration(minutes: widget.session.durationMinutes),
    );
    return DateTime.now().isBefore(sessionEndTime);
  }

  Future<void> _joinVoiceCall() async {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Call feature coming soon'),
        duration: Duration(seconds: 2),
      ),
    );
  }

  Future<void> _shareResource() async {
    setState(() => _isUploadingResource = true);

    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: [
          'pdf',
          'doc',
          'docx',
          'xls',
          'xlsx',
          'jpg',
          'jpeg',
          'png',
        ],
      );

      if (result == null) {
        setState(() => _isUploadingResource = false);
        return;
      }

      final file = File(result.files.single.path!);
      final fileName = result.files.single.name;

      // Upload to Firebase Storage
      final storageRef = FirebaseStorage.instance
          .ref()
          .child('mentorships')
          .child(widget.session.mentorshipId)
          .child('session_resources')
          .child('${DateTime.now().millisecondsSinceEpoch}_$fileName');

      await storageRef.putFile(file);
      final downloadUrl = await storageRef.getDownloadURL();

      // Add resource to session
      await _sessionService.addResource(widget.session.id, downloadUrl);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('$fileName shared successfully!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error sharing resource: $e')));
      }
    } finally {
      if (mounted) setState(() => _isUploadingResource = false);
    }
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
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to save agenda: $e')));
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
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to save notes: $e')));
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
    final isScheduled = widget.session.status == 'scheduled';
    final isInProgress = widget.session.status == 'in_progress';
    final isCompleted = widget.session.status == 'completed';

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.session.status == 'pending_approval' ||
                      widget.session.status == 'changes_requested'
                  ? 'Session Review'
                  : 'Session Details',
            ),
            Text(
              isScheduled
                  ? 'Scheduled'
                  : isInProgress
                  ? 'In Progress'
                  : widget.session.status == 'pending_approval'
                  ? 'Pending Approval'
                  : widget.session.status == 'changes_requested'
                  ? 'Changes Requested'
                  : 'Completed',
              style: TextStyle(
                fontSize: 12,
                color: isCompleted ? Colors.grey : Colors.white70,
              ),
            ),
          ],
        ),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
      ),
      body: Column(
        children: [
          // Session Info Card
          Container(
            color: Colors.deepPurple.shade50,
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.flag, color: Colors.deepPurple, size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        widget.session.goal.isNotEmpty
                            ? widget.session.goal
                            : 'No goal set',
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 16,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Icon(
                      Icons.calendar_today,
                      size: 16,
                      color: Colors.grey[600],
                    ),
                    const SizedBox(width: 4),
                    Text(
                      DateFormat(
                        'MMM dd, yyyy • HH:mm',
                      ).format(widget.session.scheduledAt),
                      style: TextStyle(fontSize: 14, color: Colors.grey[600]),
                    ),
                    const SizedBox(width: 16),
                    Icon(Icons.timer, size: 16, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Text(
                      '${widget.session.durationMinutes} min',
                      style: TextStyle(fontSize: 14, color: Colors.grey[600]),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // Tabs
          TabBar(
            controller: _tabController,
            labelColor: Colors.deepPurple,
            indicatorColor: Colors.deepPurple,
            tabs: const [
              Tab(text: 'Notes'),
              Tab(text: 'Action Items'),
              Tab(text: 'Resources'),
            ],
          ),

          // Tab Views
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildNotesTab(),
                _buildActionItemsTab(),
                _buildResourcesTab(),
              ],
            ),
          ),

          // Bottom Action Bar
          if (!isCompleted)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.1),
                    blurRadius: 4,
                    offset: const Offset(0, -2),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Join Call and Convo Room buttons in same row - Always show
                  Row(
                    children: [
                      // Join Call button
                      Expanded(
                        flex: 2,
                        child: ElevatedButton.icon(
                          onPressed: _canJoinCall ? _joinVoiceCall : null,
                          icon: Icon(
                            _canJoinCall ? Icons.phone : Icons.phone_disabled,
                            size: 20,
                          ),
                          label: Text(
                            _canJoinCall
                                ? (isInProgress ? 'Join Call' : 'Start Call')
                                : 'Session Ended',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: _canJoinCall
                                ? Colors.green
                                : Colors.grey,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      // Convo Room button - Always accessible
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => MentorshipChatScreen(
                                  mentorshipId: widget.session.mentorshipId,
                                  otherUserName: widget.otherUserName,
                                  otherUserId: widget.isMentor
                                      ? widget.session.studentId
                                      : widget.session.mentorId,
                                ),
                              ),
                            );
                          },
                          icon: const Icon(Icons.chat_bubble_outline, size: 18),
                          label: const Text('Convo'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.deepPurple,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),

                  const SizedBox(height: 12),

                  // Bottom buttons row - only for mentors
                  if (widget.isMentor)
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () {
                              // Cancel session logic
                            },
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.red,
                              padding: const EdgeInsets.symmetric(vertical: 12),
                            ),
                            child: const Text('Cancel Session'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        if (isScheduled)
                          Expanded(
                            flex: 2,
                            child: ElevatedButton(
                              onPressed: () async {
                                await MentorshipSessionService().startSession(
                                  widget.session.id,
                                );
                              },
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Colors.deepPurple,
                                padding: const EdgeInsets.symmetric(
                                  vertical: 12,
                                ),
                              ),
                              child: const Text('Mark In Progress'),
                            ),
                          ),
                        if (isInProgress)
                          Expanded(
                            flex: 2,
                            child: ElevatedButton(
                              onPressed: () {
                                // Navigate back - completion happens in parent screen
                                Navigator.pop(context);
                              },
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Colors.green,
                                padding: const EdgeInsets.symmetric(
                                  vertical: 12,
                                ),
                              ),
                              child: const Text('Mark Complete'),
                            ),
                          ),
                      ],
                    ),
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
              leading: const Icon(
                Icons.check_circle_outline,
                color: Colors.green,
              ),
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
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Icon(Icons.folder_open, size: 20, color: Colors.deepPurple),
              const SizedBox(width: 8),
              const Text(
                'Shared Resources',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              ElevatedButton.icon(
                onPressed: _isUploadingResource ? null : _shareResource,
                icon: _isUploadingResource
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.upload_file, size: 18),
                label: Text(_isUploadingResource ? 'Uploading...' : 'Share'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.deepPurple,
                  foregroundColor: Colors.white,
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: widget.session.resourceUrls.isEmpty
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.cloud_upload,
                        size: 64,
                        color: Colors.grey[300],
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'No resources shared yet',
                        style: TextStyle(color: Colors.grey[500]),
                      ),
                      const SizedBox(height: 8),
                      ElevatedButton.icon(
                        onPressed: _shareResource,
                        icon: const Icon(Icons.add),
                        label: const Text('Share First Resource'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.deepPurple,
                        ),
                      ),
                    ],
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: widget.session.resourceUrls.length,
                  itemBuilder: (context, index) {
                    final url = widget.session.resourceUrls[index];
                    final fileName = url
                        .split('/')
                        .last
                        .split('_')
                        .skip(1)
                        .join('_');

                    return Card(
                      margin: const EdgeInsets.only(bottom: 12),
                      child: ListTile(
                        leading: const Icon(
                          Icons.insert_drive_file,
                          color: Colors.deepPurple,
                        ),
                        title: Text(Uri.decodeComponent(fileName)),
                        trailing: const Icon(Icons.download),
                        onTap: () async {
                          try {
                            final uri = Uri.parse(url);
                            if (await canLaunchUrl(uri)) {
                              await launchUrl(
                                uri,
                                mode: LaunchMode.externalApplication,
                              );
                            } else {
                              if (context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Could not open resource'),
                                  ),
                                );
                              }
                            }
                          } catch (e) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('Error opening resource: $e'),
                                ),
                              );
                            }
                          }
                        },
                      ),
                    );
                  },
                ),
        ),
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
                          Icon(
                            Icons.check_circle_outline,
                            size: 64,
                            color: Colors.grey,
                          ),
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
            if (item.description.isNotEmpty) Text(item.description),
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
