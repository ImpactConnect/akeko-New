import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_session.dart';
import '../../screens/mentorship/session_details_screen.dart';
import '../../screens/mentorship/voice_call_screen.dart';

class SessionCard extends StatelessWidget {
  final MentorshipSession session;
  final String otherUserName;
  final bool isMentor;

  const SessionCard({
    super.key,
    required this.session,
    required this.otherUserName,
    required this.isMentor,
  });

  bool get _canJoinCall {
    // Allow joining if scheduled or already in progress
    if (session.status != 'scheduled' && session.status != 'in_progress') {
      return false;
    }
    
    final now = DateTime.now();
    final sessionTime = session.scheduledAt;
    final sessionEnd = sessionTime.add(Duration(minutes: session.durationMinutes));
    
    // Can join 15 minutes before to 15 minutes after end time
    final canJoinFrom = sessionTime.subtract(const Duration(minutes: 15));
    final canJoinUntil = sessionEnd.add(const Duration(minutes: 15));
    
    return now.isAfter(canJoinFrom) && now.isBefore(canJoinUntil);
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

  String _getStatusIcon(String status) {
    switch (status) {
      case 'scheduled':
        return '📅';
      case 'in_progress':
        return '🔊';
      case 'completed':
        return '✅';
      case 'cancelled':
        return '❌';
      default:
        return '📝';
    }
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 2,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: _canJoinCall ? Colors.green : Colors.transparent,
          width: 2,
        ),
      ),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (context) => SessionDetailsScreen(
                session: session,
                otherUserName: otherUserName,
                isMentor: isMentor,
              ),
            ),
          );
        },
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header Row
              Row(
                children: [
                  Text(
                    _getStatusIcon(session.status),
                    style: const TextStyle(fontSize: 20),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          session.goal.isNotEmpty ? session.goal : 'Mentorship Session',
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Icon(
                              isMentor ? Icons.person : Icons.school,
                              size: 14,
                              color: Colors.grey,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              otherUserName,
                              style: const TextStyle(
                                fontSize: 14,
                                color: Colors.grey,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: _getStatusColor(session.status),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      session.status.toUpperCase(),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 12),

              // Time & Duration
              Row(
                children: [
                  const Icon(Icons.access_time, size: 16, color: Colors.deepPurple),
                  const SizedBox(width: 6),
                  Text(
                    DateFormat('MMM dd, yyyy • hh:mm a').format(session.scheduledAt),
                    style: const TextStyle(fontSize: 14),
                  ),
                  const SizedBox(width: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: Colors.deepPurple.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      '${session.durationMinutes} min',
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.deepPurple.shade700,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              ),

              // Join Call Button
              if (_canJoinCall) ...[
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (context) => VoiceCallScreen(
                            session: session,
                            otherUserName: otherUserName,
                            isMentor: isMentor,
                          ),
                        ),
                      );
                    },
                    icon: const Icon(Icons.phone, size: 20),
                    label: const Text('Join Voice Call'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.green,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8),
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
