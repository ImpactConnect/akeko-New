import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_session.dart';
import '../../models/action_item.dart';
import '../../services/mentorship_session_service.dart';
import '../../theme/app_colors.dart';
import 'session_room_screen.dart';
import 'session_booking_screen.dart';
import 'mentorship_chat_screen.dart';

class MentorshipDashboardScreen extends StatefulWidget {
  final String mentorshipId;
  final String mentorId;
  final String mentorName;

  const MentorshipDashboardScreen({
    Key? key,
    required this.mentorshipId,
    required this.mentorId,
    required this.mentorName,
  }) : super(key: key);

  @override
  State<MentorshipDashboardScreen> createState() =>
      _MentorshipDashboardScreenState();
}

class _MentorshipDashboardScreenState extends State<MentorshipDashboardScreen> {
  final MentorshipSessionService _sessionService = MentorshipSessionService();
  final String? _currentUserId = FirebaseAuth.instance.currentUser?.uid;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    if (_currentUserId == null) {
      return const Scaffold(body: Center(child: Text('Please sign in')));
    }

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkGradientBottom : Colors.grey[100],
      appBar: AppBar(
        title: const Text('Mentorship Dashboard'),
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          setState(() {});
        },
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Header Card
            _buildHeaderCard(isDark),
            const SizedBox(height: 16),

            // Upcoming Session
            _buildUpcomingSessionSection(isDark),
            const SizedBox(height: 16),

            // Action Items
            _buildActionItemsSection(isDark),
            const SizedBox(height: 16),

            // Past Sessions
            _buildPastSessionsSection(isDark),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => SessionBookingScreen(
                mentorshipId: widget.mentorshipId,
                mentorId: widget.mentorId,
                mentorName: widget.mentorName,
              ),
            ),
          );
        },
        icon: const Icon(Icons.add),
        label: const Text('Book Session'),
        backgroundColor: Colors.deepPurple,
      ),
    );
  }

  // ==================== HEADER CARD ====================
  Widget _buildHeaderCard(bool isDark) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [Colors.deepPurple.shade700, Colors.deepPurple.shade500],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.deepPurple.withOpacity(0.3),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 30,
            backgroundColor: Colors.white.withOpacity(0.2),
            child: Text(
              widget.mentorName.isNotEmpty
                  ? widget.mentorName[0].toUpperCase()
                  : 'M',
              style: const TextStyle(
                fontSize: 28,
                fontWeight: FontWeight.bold,
                color: Colors.white,
              ),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'My Mentorship with',
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.8),
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  widget.mentorName,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => MentorshipChatScreen(
                    mentorshipId: widget.mentorshipId,
                    otherUserName: widget.mentorName,
                    otherUserId: widget.mentorId,
                  ),
                ),
              );
            },
            icon: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.2),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.chat_bubble_outline,
                color: Colors.white,
                size: 20,
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ==================== UPCOMING SESSION ====================
  Widget _buildUpcomingSessionSection(bool isDark) {
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('studentId', isEqualTo: _currentUserId)
          .where('mentorId', isEqualTo: widget.mentorId)
          .where('status', whereIn: ['scheduled', 'pending_approval'])
          .orderBy('scheduledAt', descending: false)
          .limit(1)
          .snapshots(),
      builder: (context, snapshot) {
        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: isDark ? AppColors.darkCardBg : Colors.white,
            borderRadius: BorderRadius.circular(12),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(0.05),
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
                    Icons.calendar_today,
                    color: Colors.blue.shade600,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'Next Session',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: isDark ? Colors.white : Colors.black87,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              _buildUpcomingSessionContent(snapshot, isDark),
            ],
          ),
        );
      },
    );
  }

  Widget _buildUpcomingSessionContent(
    AsyncSnapshot<QuerySnapshot> snapshot,
    bool isDark,
  ) {
    if (snapshot.connectionState == ConnectionState.waiting) {
      return const Center(child: CircularProgressIndicator());
    }

    if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: isDark ? Colors.grey[800] : Colors.grey[50],
          borderRadius: BorderRadius.circular(8),
        ),
        child: Column(
          children: [
            Icon(Icons.event_busy, size: 40, color: Colors.grey[400]),
            const SizedBox(height: 8),
            Text(
              'No upcoming sessions',
              style: TextStyle(color: Colors.grey[600], fontSize: 14),
            ),
            const SizedBox(height: 8),
            Text(
              'Book a session to get started!',
              style: TextStyle(color: Colors.grey[500], fontSize: 12),
            ),
          ],
        ),
      );
    }

    final doc = snapshot.data!.docs.first;
    final session = MentorshipSession.fromFirestore(doc);
    final isPending = session.status == 'pending_approval';

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark
            ? Colors.blue.shade900.withOpacity(0.3)
            : Colors.blue.shade50,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isDark ? Colors.blue.shade700 : Colors.blue.shade200,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      session.goal.isNotEmpty
                          ? session.goal
                          : 'Mentorship Session',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 16,
                        color: isDark ? Colors.white : Colors.black87,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Icon(
                          Icons.access_time,
                          size: 16,
                          color: Colors.blue.shade600,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          DateFormat(
                            'EEEE, MMM dd • HH:mm',
                          ).format(session.scheduledAt),
                          style: TextStyle(
                            color: isDark ? Colors.grey[300] : Colors.grey[700],
                            fontSize: 14,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(
                          Icons.timer,
                          size: 16,
                          color: Colors.blue.shade600,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          '${session.durationMinutes} minutes',
                          style: TextStyle(
                            color: isDark ? Colors.grey[300] : Colors.grey[700],
                            fontSize: 14,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: isPending ? Colors.orange : Colors.blue,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  isPending ? 'PENDING' : 'SCHEDULED',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  onPressed: isPending
                      ? null
                      : () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => SessionRoomScreen(
                                sessionId: doc.id,
                                mentorshipId: widget.mentorshipId,
                                isMentor: false,
                              ),
                            ),
                          );
                        },
                  icon: const Icon(Icons.play_arrow),
                  label: Text(isPending ? 'Awaiting Approval' : 'Join Session'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: isPending ? Colors.grey : Colors.blue,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // ==================== ACTION ITEMS ====================
  Widget _buildActionItemsSection(bool isDark) {
    return StreamBuilder<List<ActionItem>>(
      stream: _sessionService.getUserActionItems(
        _currentUserId!,
        completedOnly: false,
      ),
      builder: (context, snapshot) {
        final items = snapshot.data ?? [];
        final pendingItems = items
            .where((i) => !i.isCompleted)
            .take(5)
            .toList();

        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: isDark ? AppColors.darkCardBg : Colors.white,
            borderRadius: BorderRadius.circular(12),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(0.05),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Icon(
                        Icons.check_circle_outline,
                        color: Colors.green.shade600,
                        size: 20,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Action Items',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: isDark ? Colors.white : Colors.black87,
                        ),
                      ),
                    ],
                  ),
                  if (items.where((i) => !i.isCompleted).length > 5)
                    TextButton(
                      onPressed: () {
                        // Navigate to full action items list
                      },
                      child: const Text('View All'),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              if (snapshot.connectionState == ConnectionState.waiting)
                const Center(child: CircularProgressIndicator())
              else if (pendingItems.isEmpty)
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: isDark ? Colors.grey[800] : Colors.grey[50],
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Center(
                    child: Column(
                      children: [
                        Icon(
                          Icons.task_alt,
                          size: 40,
                          color: Colors.green[300],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'All caught up!',
                          style: TextStyle(color: Colors.grey[600]),
                        ),
                      ],
                    ),
                  ),
                )
              else
                ...pendingItems.map(
                  (item) => _buildActionItemTile(item, isDark),
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildActionItemTile(ActionItem item, bool isDark) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: isDark ? Colors.grey[800] : Colors.grey[50],
        borderRadius: BorderRadius.circular(8),
        border: item.isOverdue ? Border.all(color: Colors.red.shade300) : null,
      ),
      child: CheckboxListTile(
        value: item.isCompleted,
        onChanged: (value) {
          _sessionService.toggleActionItem(item.id, value ?? false);
        },
        title: Text(
          item.title,
          style: TextStyle(
            fontSize: 14,
            color: isDark ? Colors.white : Colors.black87,
            decoration: item.isCompleted ? TextDecoration.lineThrough : null,
          ),
        ),
        subtitle: item.dueDate != null
            ? Text(
                'Due: ${DateFormat('MMM dd').format(item.dueDate!)}',
                style: TextStyle(
                  fontSize: 12,
                  color: item.isOverdue ? Colors.red : Colors.grey[600],
                ),
              )
            : null,
        controlAffinity: ListTileControlAffinity.leading,
        contentPadding: const EdgeInsets.symmetric(horizontal: 8),
        dense: true,
      ),
    );
  }

  // ==================== PAST SESSIONS ====================
  Widget _buildPastSessionsSection(bool isDark) {
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('studentId', isEqualTo: _currentUserId)
          .where('mentorId', isEqualTo: widget.mentorId)
          .where('status', isEqualTo: 'completed')
          .orderBy('scheduledAt', descending: true)
          .limit(3)
          .snapshots(),
      builder: (context, snapshot) {
        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: isDark ? AppColors.darkCardBg : Colors.white,
            borderRadius: BorderRadius.circular(12),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(0.05),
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
                  Icon(Icons.history, color: Colors.grey.shade600, size: 20),
                  const SizedBox(width: 8),
                  Text(
                    'Past Sessions',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: isDark ? Colors.white : Colors.black87,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _buildPastSessionsContent(snapshot, isDark),
            ],
          ),
        );
      },
    );
  }

  Widget _buildPastSessionsContent(
    AsyncSnapshot<QuerySnapshot> snapshot,
    bool isDark,
  ) {
    if (snapshot.connectionState == ConnectionState.waiting) {
      return const Center(child: CircularProgressIndicator());
    }

    if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: isDark ? Colors.grey[800] : Colors.grey[50],
          borderRadius: BorderRadius.circular(8),
        ),
        child: Center(
          child: Column(
            children: [
              Icon(Icons.event_note, size: 40, color: Colors.grey[400]),
              const SizedBox(height: 8),
              Text(
                'No completed sessions yet',
                style: TextStyle(color: Colors.grey[600]),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      children: snapshot.data!.docs.map((doc) {
        final session = MentorshipSession.fromFirestore(doc);
        return Container(
          margin: const EdgeInsets.only(bottom: 8),
          decoration: BoxDecoration(
            color: isDark ? Colors.grey[800] : Colors.grey[50],
            borderRadius: BorderRadius.circular(8),
          ),
          child: ListTile(
            leading: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Colors.green.withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(
                Icons.check_circle,
                color: Colors.green,
                size: 20,
              ),
            ),
            title: Text(
              session.goal.isNotEmpty ? session.goal : 'Mentorship Session',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w500,
                color: isDark ? Colors.white : Colors.black87,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: Text(
              DateFormat('MMM dd, yyyy').format(session.scheduledAt),
              style: TextStyle(fontSize: 12, color: Colors.grey[600]),
            ),
            trailing: const Icon(Icons.chevron_right, color: Colors.grey),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => SessionRoomScreen(
                    sessionId: doc.id,
                    mentorshipId: widget.mentorshipId,
                    isMentor: false,
                  ),
                ),
              );
            },
          ),
        );
      }).toList(),
    );
  }
}
