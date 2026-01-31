import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_session.dart';
import '../../services/mentorship_session_service.dart';

class SessionApprovalScreen extends StatefulWidget {
  final MentorshipSession session;
  final String studentName;

  const SessionApprovalScreen({
    super.key,
    required this.session,
    required this.studentName,
  });

  @override
  State<SessionApprovalScreen> createState() => _SessionApprovalScreenState();
}

class _SessionApprovalScreenState extends State<SessionApprovalScreen> {
  final MentorshipSessionService _sessionService = MentorshipSessionService();
  final TextEditingController _commentController = TextEditingController();
  final TextEditingController _declineReasonController = TextEditingController();
  final TextEditingController _changeReasonController = TextEditingController();
  final TextEditingController _suggestionsController = TextEditingController();
  
  bool _isProcessing = false;

  @override
  void dispose() {
    _commentController.dispose();
    _declineReasonController.dispose();
    _changeReasonController.dispose();
    _suggestionsController.dispose();
    super.dispose();
  }

  Future<void> _approveSession() async {
    setState(() => _isProcessing = true);
    try {
      final mentorId = FirebaseAuth.instance.currentUser!.uid;
      
      await _sessionService.approveSession(
        sessionId: widget.session.id,
        mentorId: mentorId,
        mentorComment: _commentController.text.trim(),
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Session approved! Student will be notified.')),
        );
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to approve: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  void _showDeclineDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Decline Session Request'),
        content: TextField(
          controller: _declineReasonController,
          maxLines: 3,
          decoration: const InputDecoration(
            hintText: 'Please provide a reason for declining...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(context);
              _declineSession();
            },
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Decline'),
          ),
        ],
      ),
    );
  }

  Future<void> _declineSession() async {
    if (_declineReasonController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please provide a reason for declining')),
      );
      return;
    }

    setState(() => _isProcessing = true);
    try {
      final mentorId = FirebaseAuth.instance.currentUser!.uid;
      
      await _sessionService.declineSession(
        sessionId: widget.session.id,
        mentorId: mentorId,
        reason: _declineReasonController.text.trim(),
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Session declined. Student will be notified.')),
        );
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to decline: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  void _showRequestChangesDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Request Changes'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('What needs to be changed?'),
              const SizedBox(height: 8),
              TextField(
                controller: _changeReasonController,
                maxLines: 2,
                decoration: const InputDecoration(
                  hintText: 'e.g., Time conflict, need more details...',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 16),
              const Text('Suggestions (optional):'),
              const SizedBox(height: 8),
              TextField(
                controller: _suggestionsController,
                maxLines: 3,
                decoration: const InputDecoration(
                  hintText: 'Suggest alternative times or how to improve agenda...',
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
          ElevatedButton(
            onPressed: () {
              Navigator.pop(context);
              _requestChanges();
            },
            style: ElevatedButton.styleFrom(backgroundColor: Colors.orange),
            child: const Text('Request Changes'),
          ),
        ],
      ),
    );
  }

  Future<void> _requestChanges() async {
    if (_changeReasonController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please specify what needs to change')),
      );
      return;
    }

    setState(() => _isProcessing = true);
    try {
      final mentorId = FirebaseAuth.instance.currentUser!.uid;
      
      await _sessionService.requestSessionChanges(
        sessionId: widget.session.id,
        mentorId: mentorId,
        changeReason: _changeReasonController.text.trim(),
        suggestions: _suggestionsController.text.trim().isNotEmpty 
            ? _suggestionsController.text.trim() 
            : null,
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Change request sent to student.')),
        );
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to request changes: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Review Session Request'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
      ),
      body: _isProcessing
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Student Info Card
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 30,
                            backgroundColor: Colors.deepPurple.shade100,
                            child: Text(
                              widget.studentName[0].toUpperCase(),
                              style: const TextStyle(fontSize: 24),
                            ),
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  widget.studentName,
                                  style: const TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                const Text('Student'),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  const SizedBox(height: 16),

                  // Session Details
                  _buildSection(
                    'Session Details',
                    Icons.calendar_today,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _buildDetailRow('Date & Time', DateFormat('MMM dd, yyyy • hh:mm a').format(widget.session.scheduledAt)),
                        _buildDetailRow('Duration', '${widget.session.durationMinutes} minutes'),
                        _buildDetailRow('Goal', widget.session.goal),
                      ],
                    ),
                  ),

                  // Agenda
                  if (widget.session.agenda.isNotEmpty)
                    _buildSection(
                      'Session Agenda',
                      Icons.list_alt,
                      Text(widget.session.agenda),
                    ),

                  // Learning Objectives
                  if (widget.session.learningObjectives.isNotEmpty)
                    _buildSection(
                      'Learning Objectives',
                      Icons.check_circle_outline,
                      Column(
                        children: widget.session.learningObjectives.map((obj) {
                          return ListTile(
                            dense: true,
                            leading: const Icon(Icons.check_circle, color: Colors.green, size: 20),
                            title: Text(obj),
                            contentPadding: EdgeInsets.zero,
                          );
                        }).toList(),
                      ),
                    ),

                  // Challenges
                  if (widget.session.challenges.isNotEmpty)
                    _buildSection(
                      'Challenges',
                      Icons.warning_amber,
                      Text(widget.session.challenges),
                    ),

                  // Questions
                  if (widget.session.questions.isNotEmpty)
                    _buildSection(
                      'Questions to Discuss',
                      Icons.help_outline,
                      Column(
                        children: widget.session.questions.asMap().entries.map((entry) {
                          return ListTile(
                            dense: true,
                            leading: CircleAvatar(
                              radius: 12,
                              child: Text('${entry.key + 1}', style: const TextStyle(fontSize: 12)),
                            ),
                            title: Text(entry.value),
                            contentPadding: EdgeInsets.zero,
                          );
                        }).toList(),
                      ),
                    ),

                  const SizedBox(height: 16),

                  // Optional Comment
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Row(
                            children: [
                              Icon(Icons.comment, color: Colors.deepPurple),
                              SizedBox(width: 8),
                              Text(
                                'Add Comment (Optional)',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _commentController,
                            maxLines: 3,
                            decoration: const InputDecoration(
                              hintText: 'Share any thoughts, preparation materials, or expectations...',
                              border: OutlineInputBorder(),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  const SizedBox(height: 24),

                  // Action Buttons
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _showDeclineDialog,
                          icon: const Icon(Icons.cancel),
                          label: const Text('Decline'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.red,
                            minimumSize: const Size(0, 48),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _showRequestChangesDialog,
                          icon: const Icon(Icons.edit),
                          label: const Text('Request Changes'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.orange,
                            minimumSize: const Size(0, 48),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: _approveSession,
                      icon: const Icon(Icons.check_circle),
                      label: const Text('Approve Session'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.green,
                        foregroundColor: Colors.white,
                        minimumSize: const Size(0, 56),
                      ),
                    ),
                  ),
                ],
              ),
            ),
    );
  }

  Widget _buildSection(String title, IconData icon, Widget content) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: Colors.deepPurple),
                const SizedBox(width: 8),
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            content,
          ],
        ),
      ),
    );
  }

  Widget _buildDetailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 100,
            child: Text(
              label,
              style: const TextStyle(
                fontWeight: FontWeight.w500,
                color: Colors.grey,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}
