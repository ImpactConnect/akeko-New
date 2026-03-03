import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:intl/intl.dart';
import 'dart:io';
import 'dart:async';
import 'package:url_launcher/url_launcher.dart';
import '../../models/mentorship_session.dart';
import '../../models/action_item.dart';
import '../../services/mentorship_session_service.dart';
import 'voice_call_screen.dart';
import 'mentorship_chat_screen.dart';
import '../../utils/network_utils.dart';

class SessionRoomScreen extends StatefulWidget {
  final String sessionId;
  final String mentorshipId;
  final bool isMentor;

  const SessionRoomScreen({
    Key? key,
    required this.sessionId,
    required this.mentorshipId,
    required this.isMentor,
  }) : super(key: key);

  @override
  State<SessionRoomScreen> createState() => _SessionRoomScreenState();
}

class _SessionRoomScreenState extends State<SessionRoomScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _sessionService = MentorshipSessionService();
  final _notesController = TextEditingController();
  Timer? _notesAutoSaveTimer;
  bool _isSavingNotes = false;
  bool _isUploadingResource = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _setupNotesAutosave();
  }

  @override
  void dispose() {
    _notesAutoSaveTimer?.cancel();
    _notesController.dispose();
    _tabController.dispose();
    super.dispose();
  }

  void _setupNotesAutosave() {
    _notesController.addListener(() {
      _notesAutoSaveTimer?.cancel();
      _notesAutoSaveTimer = Timer(const Duration(seconds: 2), () {
        if (_notesController.text.isNotEmpty && !_isSavingNotes) {
          _saveNotes();
        }
      });
    });
  }

  Future<void> _saveNotes() async {
    setState(() => _isSavingNotes = true);
    try {
      await _sessionService.updateSessionNotes(
        widget.sessionId,
        _notesController.text,
      );
    } catch (e) {
      debugPrint('Error saving notes: $e');
    } finally {
      if (mounted) setState(() => _isSavingNotes = false);
    }
  }

  Future<void> _startSession() async {
    if (!await NetworkUtils.ensureOnline(context)) return;
    try {
      await _sessionService.startSession(widget.sessionId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Session started!'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error starting session: $e')));
      }
    }
  }

  Future<void> _completeSession() async {
    final summaryController = TextEditingController();
    int? rating;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Complete Session'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Session Summary',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: summaryController,
                  decoration: const InputDecoration(
                    hintText: 'What was accomplished in this session?',
                    border: OutlineInputBorder(),
                  ),
                  maxLines: 4,
                ),
                const SizedBox(height: 16),
                const Text(
                  'Rate this session',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: List.generate(5, (index) {
                    return IconButton(
                      icon: Icon(
                        rating != null && index < rating!
                            ? Icons.star
                            : Icons.star_border,
                        color: Colors.amber,
                        size: 32,
                      ),
                      onPressed: () {
                        setDialogState(() {
                          rating = index + 1;
                        });
                      },
                    );
                  }),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: summaryController.text.trim().isNotEmpty
                  ? () => Navigator.pop(ctx, true)
                  : null,
              style: ElevatedButton.styleFrom(backgroundColor: Colors.green),
              child: const Text('Complete'),
            ),
          ],
        ),
      ),
    );

    if (confirmed == true && mounted) {
      try {
        await _sessionService.completeSession(
          widget.sessionId,
          summary: summaryController.text.trim(),
          studentRating: widget.isMentor ? null : rating,
          mentorRating: widget.isMentor ? rating : null,
        );

        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Session completed! 🎉'),
              backgroundColor: Colors.green,
            ),
          );
          Navigator.pop(context);
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error completing session: $e')),
          );
        }
      }
    }

    summaryController.dispose();
  }

  Future<void> _cancelSession() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel Session?'),
        content: const Text('Are you sure you want to cancel this session?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('No'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Yes, Cancel'),
          ),
        ],
      ),
    );

    if (confirmed == true && mounted) {
      try {
        final userId = FirebaseAuth.instance.currentUser!.uid;
        await _sessionService.cancelSession(
          widget.sessionId,
          userId,
          reason: 'Cancelled by user',
        );
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Session cancelled')));
          Navigator.pop(context);
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error cancelling session: $e')),
          );
        }
      }
    }
  }

  Future<void> _shareResource() async {
    if (!await NetworkUtils.ensureOnline(context)) return;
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
          .child(widget.mentorshipId)
          .child('session_resources')
          .child('${DateTime.now().millisecondsSinceEpoch}_$fileName');

      await storageRef.putFile(file);
      final downloadUrl = await storageRef.getDownloadURL();

      // Add resource to session
      await _sessionService.addResource(widget.sessionId, downloadUrl);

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

  // Edit session dialog for changes_requested status
  void _showEditSessionDialog(MentorshipSession session) {
    DateTime selectedDate = session.scheduledAt;
    TimeOfDay selectedTime = TimeOfDay.fromDateTime(session.scheduledAt);
    final agendaController = TextEditingController(text: session.agenda);
    final objectivesController = TextEditingController(
      text: session.learningObjectives.join('\n'),
    );

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Edit Session & Resubmit'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Show mentor's feedback
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.amber.shade300),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(
                            Icons.info,
                            color: Colors.amber.shade700,
                            size: 20,
                          ),
                          const SizedBox(width: 8),
                          const Text(
                            'Mentor\'s Feedback',
                            style: TextStyle(fontWeight: FontWeight.bold),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        session.requestChangesReason ??
                            'Please update the session details.',
                        style: const TextStyle(fontSize: 13),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),

                // Date picker
                ListTile(
                  leading: const Icon(Icons.calendar_today),
                  title: const Text('Date'),
                  subtitle: Text(
                    DateFormat('MMM dd, yyyy').format(selectedDate),
                  ),
                  onTap: () async {
                    final date = await showDatePicker(
                      context: context,
                      initialDate: selectedDate,
                      firstDate: DateTime.now(),
                      lastDate: DateTime.now().add(const Duration(days: 90)),
                    );
                    if (date != null) {
                      setDialogState(() => selectedDate = date);
                    }
                  },
                  contentPadding: EdgeInsets.zero,
                ),

                // Time picker
                ListTile(
                  leading: const Icon(Icons.access_time),
                  title: const Text('Time'),
                  subtitle: Text(selectedTime.format(context)),
                  onTap: () async {
                    final time = await showTimePicker(
                      context: context,
                      initialTime: selectedTime,
                    );
                    if (time != null) {
                      setDialogState(() => selectedTime = time);
                    }
                  },
                  contentPadding: EdgeInsets.zero,
                ),

                const SizedBox(height: 16),

                // Agenda
                TextField(
                  controller: agendaController,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Session Agenda',
                    hintText: 'What do you want to cover?',
                    border: OutlineInputBorder(),
                  ),
                ),

                const SizedBox(height: 16),

                // Learning Objectives
                TextField(
                  controller: objectivesController,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Learning Objectives (one per line)',
                    hintText: 'What do you want to achieve?',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            ElevatedButton.icon(
              onPressed: () async {
                final newScheduledAt = DateTime(
                  selectedDate.year,
                  selectedDate.month,
                  selectedDate.day,
                  selectedTime.hour,
                  selectedTime.minute,
                );

                final objectives = objectivesController.text
                    .split('\n')
                    .where((s) => s.trim().isNotEmpty)
                    .toList();

                try {
                  await _sessionService.updateSessionAfterChanges(
                    sessionId: session.id,
                    newScheduledAt: newScheduledAt,
                    updatedAgenda: agendaController.text.trim(),
                    updatedObjectives: objectives,
                  );

                  if (mounted) {
                    Navigator.pop(context);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text(
                          'Session updated and resubmitted for approval!',
                        ),
                        backgroundColor: Colors.green,
                      ),
                    );
                  }
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(
                      context,
                    ).showSnackBar(SnackBar(content: Text('Error: $e')));
                  }
                }
              },
              icon: const Icon(Icons.send),
              label: const Text('Resubmit'),
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.amber,
                foregroundColor: Colors.white,
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showAddActionItemDialog() {
    final titleController = TextEditingController();
    final descController = TextEditingController();
    String assignTo = 'student';
    DateTime? dueDate;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Add Action Item'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleController,
                  decoration: const InputDecoration(
                    labelText: 'Title *',
                    hintText: 'e.g., Update resume',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descController,
                  decoration: const InputDecoration(
                    labelText: 'Description (optional)',
                    border: OutlineInputBorder(),
                  ),
                  maxLines: 2,
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: assignTo,
                  decoration: const InputDecoration(
                    labelText: 'Assign to',
                    border: OutlineInputBorder(),
                  ),
                  items: const [
                    DropdownMenuItem(value: 'student', child: Text('Student')),
                    DropdownMenuItem(value: 'mentor', child: Text('Mentor')),
                  ],
                  onChanged: (value) {
                    if (value != null) {
                      setDialogState(() => assignTo = value);
                    }
                  },
                ),
                const SizedBox(height: 12),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.calendar_today),
                  title: Text(
                    dueDate == null
                        ? 'Set due date (optional)'
                        : 'Due: ${DateFormat('MMM dd, yyyy').format(dueDate!)}',
                  ),
                  trailing: dueDate != null
                      ? IconButton(
                          icon: const Icon(Icons.clear),
                          onPressed: () => setDialogState(() => dueDate = null),
                        )
                      : null,
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: DateTime.now().add(const Duration(days: 7)),
                      firstDate: DateTime.now(),
                      lastDate: DateTime.now().add(const Duration(days: 365)),
                    );
                    if (picked != null) {
                      setDialogState(() => dueDate = picked);
                    }
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: titleController.text.trim().isEmpty
                  ? null
                  : () async {
                      try {
                        final currentUser = FirebaseAuth.instance.currentUser;
                        if (currentUser == null) return;

                        await _sessionService.createActionItem(
                          sessionId: widget.sessionId,
                          title: titleController.text.trim(),
                          description: descController.text.trim(),
                          dueDate: dueDate,
                          assignedTo: assignTo,
                          createdBy: currentUser.uid,
                        );

                        Navigator.pop(ctx);
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('Action item added!'),
                            backgroundColor: Colors.green,
                          ),
                        );
                      } catch (e) {
                        ScaffoldMessenger.of(
                          context,
                        ).showSnackBar(SnackBar(content: Text('Error: $e')));
                      }
                    },
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.deepPurple,
              ),
              child: const Text('Add'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNotesTab(MentorshipSession session) {
    // Initialize notes controller if not already set
    if (_notesController.text != session.sharedNotes &&
        session.sharedNotes.isNotEmpty) {
      _notesController.text = session.sharedNotes;
    }

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.notes, size: 20),
              const SizedBox(width: 8),
              const Text(
                'Shared Notes',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              if (_isSavingNotes)
                const Row(
                  children: [
                    SizedBox(
                      width: 12,
                      height: 12,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                    SizedBox(width: 8),
                    Text(
                      'Saving...',
                      style: TextStyle(fontSize: 12, color: Colors.grey),
                    ),
                  ],
                )
              else
                const Row(
                  children: [
                    Icon(Icons.check_circle, size: 14, color: Colors.green),
                    SizedBox(width: 4),
                    Text(
                      'Auto-saved',
                      style: TextStyle(fontSize: 12, color: Colors.grey),
                    ),
                  ],
                ),
            ],
          ),
          const SizedBox(height: 12),
          const Text(
            'Both mentor and student can edit these notes.',
            style: TextStyle(fontSize: 12, color: Colors.grey),
          ),
          const SizedBox(height: 16),
          Expanded(
            child: TextField(
              controller: _notesController,
              decoration: const InputDecoration(
                hintText:
                    'Write your notes here...\n\n• Key discussion points\n• Important insights\n• Resources mentioned',
                border: OutlineInputBorder(),
                contentPadding: EdgeInsets.all(16),
              ),
              maxLines: null,
              expands: true,
              textAlignVertical: TextAlignVertical.top,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActionItemsTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Icon(Icons.checklist, size: 20),
              const SizedBox(width: 8),
              const Text(
                'Action Items',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              ElevatedButton.icon(
                onPressed: _showAddActionItemDialog,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.deepPurple,
                  foregroundColor: Colors.white,
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: StreamBuilder<List<ActionItem>>(
            stream: _sessionService.getSessionActionItems(widget.sessionId),
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }

              if (!snapshot.hasData || snapshot.data!.isEmpty) {
                return Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.playlist_add_check,
                        size: 64,
                        color: Colors.grey[300],
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'No action items yet',
                        style: TextStyle(color: Colors.grey[500]),
                      ),
                      const SizedBox(height: 8),
                      ElevatedButton.icon(
                        onPressed: _showAddActionItemDialog,
                        icon: const Icon(Icons.add),
                        label: const Text('Add First Action Item'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.deepPurple,
                        ),
                      ),
                    ],
                  ),
                );
              }

              final items = snapshot.data!;
              return ListView.builder(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: items.length,
                itemBuilder: (context, index) {
                  final item = items[index];
                  final isOverdue = item.isOverdue;

                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    child: ListTile(
                      leading: Checkbox(
                        value: item.isCompleted,
                        onChanged: (completed) {
                          if (completed != null) {
                            _sessionService.toggleActionItem(
                              item.id,
                              completed,
                            );
                          }
                        },
                      ),
                      title: Text(
                        item.title,
                        style: TextStyle(
                          decoration: item.isCompleted
                              ? TextDecoration.lineThrough
                              : null,
                          color: item.isCompleted ? Colors.grey : null,
                        ),
                      ),
                      subtitle: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (item.description.isNotEmpty) ...[
                            const SizedBox(height: 4),
                            Text(
                              item.description,
                              style: const TextStyle(fontSize: 12),
                            ),
                          ],
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              Chip(
                                label: Text(
                                  item.assignedTo == 'student'
                                      ? 'Student'
                                      : 'Mentor',
                                  style: const TextStyle(fontSize: 10),
                                ),
                                visualDensity: VisualDensity.compact,
                                backgroundColor: item.assignedTo == 'student'
                                    ? Colors.blue.shade50
                                    : Colors.purple.shade50,
                              ),
                              if (item.dueDate != null) ...[
                                const SizedBox(width: 8),
                                Icon(
                                  Icons.calendar_today,
                                  size: 12,
                                  color: isOverdue ? Colors.red : Colors.grey,
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  DateFormat('MMM dd').format(item.dueDate!),
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: isOverdue ? Colors.red : Colors.grey,
                                    fontWeight: isOverdue
                                        ? FontWeight.bold
                                        : null,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ],
                      ),
                      trailing: IconButton(
                        icon: const Icon(
                          Icons.delete_outline,
                          color: Colors.red,
                        ),
                        onPressed: () async {
                          final confirm = await showDialog<bool>(
                            context: context,
                            builder: (ctx) => AlertDialog(
                              title: const Text('Delete Action Item?'),
                              content: const Text('This cannot be undone.'),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(ctx, false),
                                  child: const Text('Cancel'),
                                ),
                                TextButton(
                                  onPressed: () => Navigator.pop(ctx, true),
                                  child: const Text(
                                    'Delete',
                                    style: TextStyle(color: Colors.red),
                                  ),
                                ),
                              ],
                            ),
                          );

                          if (confirm == true) {
                            await _sessionService.deleteActionItem(item.id);
                          }
                        },
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildResourcesTab(MentorshipSession session) {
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
          child: session.resourceUrls.isEmpty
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
                  itemCount: session.resourceUrls.length,
                  itemBuilder: (context, index) {
                    final url = session.resourceUrls[index];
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

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<MentorshipSession?>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .doc(widget.sessionId)
          .snapshots()
          .map(
            (doc) => doc.exists ? MentorshipSession.fromFirestore(doc) : null,
          ),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }

        if (!snapshot.hasData || snapshot.data == null) {
          return Scaffold(
            appBar: AppBar(title: const Text('Session Not Found')),
            body: const Center(child: Text('Session not found')),
          );
        }

        final session = snapshot.data!;
        final isScheduled = session.status == 'scheduled';
        final isInProgress = session.status == 'in_progress';
        final isCompleted = session.status == 'completed';
        final isDark = Theme.of(context).brightness == Brightness.dark;

        return Scaffold(
          appBar: AppBar(
            title: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Session Room'),
                Text(
                  isScheduled
                      ? 'Scheduled'
                      : isInProgress
                      ? 'In Progress'
                      : 'Completed',
                  style: TextStyle(
                    fontSize: 12,
                    color: isCompleted
                        ? Colors.grey
                        : (isDark ? Colors.grey[400] : Colors.grey[600]),
                  ),
                ),
              ],
            ),
            backgroundColor: Colors.transparent,
            elevation: 0,
          ),
          body: Column(
            children: [
              // Session Info Card
              Container(
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF252536) : Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withOpacity(isDark ? 0.3 : 0.1),
                      blurRadius: 8,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          Icons.flag,
                          color: Theme.of(context).colorScheme.primary,
                          size: 20,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            session.goal.isNotEmpty
                                ? session.goal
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
                          ).format(session.scheduledAt),
                          style: TextStyle(
                            fontSize: 14,
                            color: Colors.grey[600],
                          ),
                        ),
                        const SizedBox(width: 16),
                        Icon(Icons.timer, size: 16, color: Colors.grey[600]),
                        const SizedBox(width: 4),
                        Text(
                          '${session.durationMinutes} min',
                          style: TextStyle(
                            fontSize: 14,
                            color: Colors.grey[600],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

              // Tabs
              TabBar(
                controller: _tabController,
                labelColor: Theme.of(context).colorScheme.primary,
                indicatorColor: Theme.of(context).colorScheme.primary,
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
                    _buildNotesTab(session),
                    _buildActionItemsTab(),
                    _buildResourcesTab(session),
                  ],
                ),
              ),

              // Bottom Action Bar
              if (!isCompleted)
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withOpacity(isDark ? 0.3 : 0.1),
                        blurRadius: 4,
                        offset: const Offset(0, -2),
                      ),
                    ],
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      // Join Call and Convo Room buttons in same row - Always show
                      () {
                        // Calculate session time window
                        final now = DateTime.now();
                        final sessionStart = session.scheduledAt;
                        final sessionEnd = session.scheduledAt.add(
                          Duration(minutes: session.durationMinutes),
                        );

                        // Session is active only during its scheduled window
                        final isSessionTimeActive =
                            now.isAfter(
                              sessionStart.subtract(const Duration(minutes: 5)),
                            ) &&
                            now.isBefore(sessionEnd);
                        final hasSessionEnded = now.isAfter(sessionEnd);

                        // For mentees - disable if session is not approved yet
                        final isApproved =
                            session.status == 'scheduled' ||
                            session.status == 'in_progress';
                        final canAccessSession = widget.isMentor || isApproved;

                        // Final button state: active only if session time is active AND approved
                        final canUseButtons =
                            isSessionTimeActive &&
                            canAccessSession &&
                            !isCompleted;

                        // Determine button label
                        String buttonLabel;
                        if (!canAccessSession) {
                          buttonLabel = 'Awaiting Approval';
                        } else if (hasSessionEnded) {
                          buttonLabel = 'Session Ended';
                        } else if (!isSessionTimeActive) {
                          buttonLabel = 'Not Yet Time';
                        } else {
                          buttonLabel = isInProgress
                              ? 'Join Call'
                              : 'Start Call';
                        }

                        return Column(
                          children: [
                            Row(
                              children: [
                                // Join Call button
                                Expanded(
                                  flex: 2,
                                  child: ElevatedButton.icon(
                                    onPressed: canUseButtons
                                        ? () async {
                                            // Fetch the other user's name
                                            String otherUserName = 'User';
                                            try {
                                              final userId = widget.isMentor
                                                  ? session.studentId
                                                  : session.mentorId;
                                              final userDoc =
                                                  await FirebaseFirestore
                                                      .instance
                                                      .collection('users')
                                                      .doc(userId)
                                                      .get();
                                              if (userDoc.exists) {
                                                final userData = userDoc
                                                    .data()!;
                                                otherUserName =
                                                    userData['fullName'] ??
                                                    userData['name'] ??
                                                    (widget.isMentor
                                                        ? 'Student'
                                                        : 'Mentor');
                                              }
                                            } catch (e) {
                                              print(
                                                'Error fetching user name: $e',
                                              );
                                            }

                                            Navigator.push(
                                              context,
                                              MaterialPageRoute(
                                                builder: (context) =>
                                                    VoiceCallScreen(
                                                      session: session,
                                                      otherUserName:
                                                          otherUserName,
                                                      isMentor: widget.isMentor,
                                                    ),
                                              ),
                                            );
                                          }
                                        : null,
                                    icon: Icon(
                                      canUseButtons
                                          ? Icons.phone
                                          : Icons.phone_disabled,
                                      size: 20,
                                    ),
                                    label: Text(
                                      buttonLabel,
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: canUseButtons
                                          ? Colors.green
                                          : (isDark
                                                ? Colors.grey[800]
                                                : Colors.grey[400]),
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 14,
                                      ),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                // Convo Room button - disabled for mentees if not approved
                                Expanded(
                                  child: OutlinedButton.icon(
                                    onPressed: canUseButtons
                                        ? () {
                                            Navigator.push(
                                              context,
                                              MaterialPageRoute(
                                                builder: (_) =>
                                                    MentorshipChatScreen(
                                                      mentorshipId:
                                                          widget.mentorshipId,
                                                      otherUserName:
                                                          widget.isMentor
                                                          ? 'Student'
                                                          : 'Mentor',
                                                      otherUserId:
                                                          widget.isMentor
                                                          ? session.studentId
                                                          : session.mentorId,
                                                    ),
                                              ),
                                            );
                                          }
                                        : null,
                                    icon: const Icon(
                                      Icons.chat_bubble_outline,
                                      size: 18,
                                    ),
                                    label: const Text('Convo'),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: canUseButtons
                                          ? Theme.of(
                                              context,
                                            ).colorScheme.primary
                                          : (isDark
                                                ? Colors.grey[600]
                                                : Colors.grey),
                                      side: BorderSide(
                                        color: canUseButtons
                                            ? Theme.of(
                                                context,
                                              ).colorScheme.primary
                                            : (isDark
                                                  ? Colors.grey[700]!
                                                  : Colors.grey[400]!),
                                      ),
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 14,
                                      ),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                          ],
                        );
                      }(),

                      // Bottom buttons row - styled more compactly
                      Row(
                        children: [
                          // Cancel button (smaller)
                          TextButton.icon(
                            onPressed: _cancelSession,
                            icon: const Icon(Icons.close, size: 18),
                            label: const Text('Cancel'),
                            style: TextButton.styleFrom(
                              foregroundColor: Colors.red[400],
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 8,
                              ),
                            ),
                          ),
                          const Spacer(),
                          if (isScheduled)
                            ElevatedButton.icon(
                              onPressed: _startSession,
                              icon: const Icon(Icons.play_arrow, size: 20),
                              label: const Text('Start Session'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Theme.of(
                                  context,
                                ).colorScheme.primary,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 20,
                                  vertical: 12,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                ),
                              ),
                            ),
                          if (isInProgress)
                            ElevatedButton.icon(
                              onPressed: _completeSession,
                              icon: const Icon(
                                Icons.check_circle_outline,
                                size: 20,
                              ),
                              label: const Text('Complete'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Colors.green,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 20,
                                  vertical: 12,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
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
        );
      },
    );
  }
}
