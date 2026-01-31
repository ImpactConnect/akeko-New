import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import 'mentorship_chat_screen.dart';
import 'rate_mentor_screen.dart';
import 'session_booking_screen.dart';
import 'session_room_screen.dart';
import 'session_edit_screen.dart';
import '../../models/mentorship_session.dart';
import '../../services/mentorship_goals_service.dart';
import '../../models/mentorship_goal.dart';
import 'goal_details_screen.dart';
import 'monthly_review_screen.dart';
import '../learning/paths_browser_screen.dart';
import 'mentorship_dashboard_screen.dart';

class StudentMentorshipsScreen extends StatefulWidget {
  const StudentMentorshipsScreen({Key? key}) : super(key: key);

  @override
  State<StudentMentorshipsScreen> createState() =>
      _StudentMentorshipsScreenState();
}

class _StudentMentorshipsScreenState extends State<StudentMentorshipsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 5, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _navigateToReviews(BuildContext context) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    // Get first mentorship
    final mentorshipSnapshot = await FirebaseFirestore.instance
        .collection('mentorship_requests')
        .where('studentId', isEqualTo: user.uid)
        .where('status', isEqualTo: 'approved')
        .limit(1)
        .get();

    if (mentorshipSnapshot.docs.isEmpty) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No active mentorship found')),
        );
      }
      return;
    }

    final mentorshipData = mentorshipSnapshot.docs.first.data();
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => MonthlyReviewScreen(
          mentorshipId: mentorshipSnapshot.docs.first.id,
          mentorId: mentorshipData['mentorId'],
          studentId: user.uid,
          isMentor: false,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: const Text('My Mentorships'),
        backgroundColor: Colors.transparent,
        elevation: 0,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.blue,
          labelColor: isDark ? Colors.white : Colors.black87,
          unselectedLabelColor: Colors.grey,
          tabs: const [
            Tab(text: 'Mentors'),
            Tab(text: 'Sessions'),
            Tab(text: 'Tasks'),
            Tab(text: 'Goals'),
            Tab(text: 'Learning'),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.rate_review),
            tooltip: 'Monthly Reviews',
            onPressed: () => _navigateToReviews(context),
          ),
        ],
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _MentorsTab(),
          _SessionsTab(),
          _TasksTab(),
          _GoalsTab(),
          const PathsBrowserScreen(),
        ],
      ),
    );
  }
}

// ==================== MENTORS TAB ====================
class _MentorsTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('studentId', isEqualTo: user.uid)
          .where('status', isEqualTo: 'approved')
          .orderBy('createdAt', descending: true)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.people_outline, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text(
                  'No active mentorships yet',
                  style: TextStyle(color: Colors.grey[500], fontSize: 16),
                ),
                const SizedBox(height: 8),
                ElevatedButton.icon(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.search),
                  label: const Text('Find a Mentor'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.deepPurple,
                  ),
                ),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: snapshot.data!.docs.length,
          itemBuilder: (context, index) {
            final doc = snapshot.data!.docs[index];
            final data = doc.data() as Map<String, dynamic>;

            return Card(
              elevation: 2,
              margin: const EdgeInsets.only(bottom: 12),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => MentorshipDashboardScreen(
                        mentorshipId: doc.id,
                        mentorId: data['mentorId'],
                        mentorName: data['mentorName'] ?? 'Mentor',
                      ),
                    ),
                  );
                },
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 30,
                            backgroundColor: Colors.deepPurple.shade100,
                            child: Text(
                              (data['mentorName'] ?? 'M')[0].toUpperCase(),
                              style: TextStyle(
                                color: Colors.deepPurple.shade900,
                                fontSize: 24,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  data['mentorName'] ?? 'Unknown Mentor',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 16,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: Colors.green.shade100,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(
                                    'Active',
                                    style: TextStyle(
                                      fontSize: 11,
                                      color: Colors.green.shade700,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            icon: const Icon(
                              Icons.rate_review,
                              color: Colors.amber,
                            ),
                            tooltip: 'Rate Mentor',
                            onPressed: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => RateMentorScreen(
                                    mentorId: data['mentorId'],
                                    mentorName: data['mentorName'] ?? 'Mentor',
                                    mentorshipId: doc.id,
                                  ),
                                ),
                              );
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => MentorshipDashboardScreen(
                                      mentorshipId: doc.id,
                                      mentorId: data['mentorId'],
                                      mentorName:
                                          data['mentorName'] ?? 'Mentor',
                                    ),
                                  ),
                                );
                              },
                              icon: const Icon(
                                Icons.dashboard_outlined,
                                size: 18,
                              ),
                              label: const Text('Dashboard'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: ElevatedButton.icon(
                              onPressed: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => SessionBookingScreen(
                                      mentorshipId: doc.id,
                                      mentorId: data['mentorId'],
                                      mentorName:
                                          data['mentorName'] ?? 'Mentor',
                                    ),
                                  ),
                                );
                              },
                              icon: const Icon(Icons.calendar_month, size: 18),
                              label: const Text('Book Session'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Colors.deepPurple,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

// ==================== SESSIONS TAB ====================
class _SessionsTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('studentId', isEqualTo: user.uid)
          .orderBy('scheduledAt', descending: false)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.calendar_today, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text(
                  'No sessions scheduled',
                  style: TextStyle(color: Colors.grey[500], fontSize: 16),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Book a session with your mentor!',
                  style: TextStyle(color: Colors.grey, fontSize: 14),
                ),
              ],
            ),
          );
        }

        final docs = snapshot.data!.docs;

        // Auto-complete expired sessions
        final now = DateTime.now();
        for (var doc in docs) {
          final data = doc.data() as Map<String, dynamic>;
          final status = data['status'];

          // Only check scheduled or in_progress sessions
          if (status == 'scheduled' || status == 'in_progress') {
            final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
            final durationMinutes = data['durationMinutes'] ?? 60;
            final sessionEndTime = scheduledAt.add(
              Duration(minutes: durationMinutes),
            );

            // If session time has passed, mark as completed
            if (now.isAfter(sessionEndTime)) {
              // Update to completed (you may want to do this via a service)
              FirebaseFirestore.instance
                  .collection('mentorshipSessions')
                  .doc(doc.id)
                  .update({'status': 'completed'});
            }
          }
        }

        // Filter sessions by status
        final pending = docs
            .where(
              (d) =>
                  (d.data() as Map<String, dynamic>)['status'] ==
                  'pending_approval',
            )
            .toList();
        final changesRequested = docs
            .where(
              (d) =>
                  (d.data() as Map<String, dynamic>)['status'] ==
                  'changes_requested',
            )
            .toList();

        // For upcoming and in_progress, check if time has passed
        final upcoming = docs.where((d) {
          final data = d.data() as Map<String, dynamic>;
          if (data['status'] != 'scheduled') return false;

          final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
          final durationMinutes = data['durationMinutes'] ?? 60;
          final sessionEndTime = scheduledAt.add(
            Duration(minutes: durationMinutes),
          );
          return now.isBefore(sessionEndTime);
        }).toList();

        final inProgress = docs.where((d) {
          final data = d.data() as Map<String, dynamic>;
          if (data['status'] != 'in_progress') return false;

          final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
          final durationMinutes = data['durationMinutes'] ?? 60;
          final sessionEndTime = scheduledAt.add(
            Duration(minutes: durationMinutes),
          );
          return now.isBefore(sessionEndTime);
        }).toList();

        final completed = docs
            .where(
              (d) =>
                  (d.data() as Map<String, dynamic>)['status'] == 'completed',
            )
            .toList();
        final isDark = Theme.of(context).brightness == Brightness.dark;

        return Container(
          color: isDark ? const Color(0xFF1E1E1E) : Colors.grey[50],
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Pending Approval Section
              if (pending.isNotEmpty) ...[
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.orange.shade50,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.orange.shade200),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.pending_actions,
                        color: Colors.orange.shade700,
                        size: 20,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Pending Mentor Approval (${pending.length})',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: Colors.orange.shade900,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                ...pending.map(
                  (doc) => _buildPendingSessionCard(context, doc, 'pending'),
                ),
                const SizedBox(height: 24),
              ],

              // Changes Requested Section
              if (changesRequested.isNotEmpty) ...[
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.amber.shade300),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.edit_note,
                        color: Colors.amber.shade700,
                        size: 20,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Changes Requested (${changesRequested.length})',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: Colors.amber.shade900,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                ...changesRequested.map(
                  (doc) => _buildPendingSessionCard(
                    context,
                    doc,
                    'changes_requested',
                  ),
                ),
                const SizedBox(height: 24),
              ],

              if (inProgress.isNotEmpty) ...[
                Text(
                  'In Progress',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: isDark ? Colors.white : Colors.black,
                  ),
                ),
                const SizedBox(height: 12),
                ...inProgress.map(
                  (doc) => _buildSessionCard(context, doc, 'in_progress'),
                ),
                const SizedBox(height: 24),
              ],
              if (upcoming.isNotEmpty) ...[
                Text(
                  'Upcoming Sessions',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: isDark ? Colors.white : Colors.black,
                  ),
                ),
                const SizedBox(height: 12),
                ...upcoming.map(
                  (doc) => _buildSessionCard(context, doc, 'upcoming'),
                ),
                const SizedBox(height: 24),
              ],
              if (completed.isNotEmpty) ...[
                const Text(
                  'Completed Sessions',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: Colors.grey,
                  ),
                ),
                const SizedBox(height: 12),
                ...completed.map(
                  (doc) => _buildSessionCard(context, doc, 'completed'),
                ),
              ],
            ],
          ),
        );
      },
    );
  }

  Future<String> _getMentorName(String storedName, dynamic mentorId) async {
    // If mentorName is generic, fetch actual name
    if (storedName == 'Mentor' && mentorId != null) {
      try {
        final mentorDoc = await FirebaseFirestore.instance
            .collection('users')
            .doc(mentorId as String)
            .get();
        if (mentorDoc.exists) {
          return (mentorDoc.data()?['name'] as String?) ?? storedName;
        }
      } catch (e) {
        return storedName;
      }
    }
    return storedName;
  }

  Widget _buildSessionCard(
    BuildContext context,
    DocumentSnapshot doc,
    String type,
  ) {
    final data = doc.data() as Map<String, dynamic>;
    final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
    final mentorName = data['mentorName'] ?? 'Mentor';
    final goal = data['goal'] ?? 'No goal set';
    final durationMinutes = data['durationMinutes'] ?? 60;
    final mentorshipId = data['mentorshipId'] ?? '';

    final isDark = Theme.of(context).brightness == Brightness.dark;

    Color badgeColor;
    String badgeText;
    IconData sessionIcon;

    switch (type) {
      case 'in_progress':
        badgeColor = Colors.green;
        badgeText = 'IN_PROGRESS';
        sessionIcon = Icons.campaign; // Megaphone icon
        break;
      case 'upcoming':
        badgeColor = Colors.blue;
        badgeText = 'SCHEDULED';
        sessionIcon = Icons.calendar_month;
        break;
      default: // completed
        badgeColor = Colors.grey;
        badgeText = 'COMPLETED';
        sessionIcon = Icons.check_circle;
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: isDark ? const Color(0xFF2D2D2D) : Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => SessionRoomScreen(
                sessionId: doc.id,
                mentorshipId: mentorshipId,
                isMentor: false,
              ),
            ),
          );
        },
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              // Session icon on left
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: badgeColor.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(sessionIcon, color: badgeColor, size: 24),
              ),
              const SizedBox(width: 16),

              // Session details
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Goal/Session name
                    Text(
                      goal,
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 16,
                        color: isDark ? Colors.white : Colors.black,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),

                    // Mentor name
                    FutureBuilder<String>(
                      future: _getMentorName(mentorName, data['mentorId']),
                      builder: (context, snapshot) {
                        final displayName = snapshot.data ?? mentorName;
                        return Row(
                          children: [
                            Icon(
                              Icons.person,
                              size: 14,
                              color: isDark ? Colors.grey : Colors.grey[600],
                            ),
                            const SizedBox(width: 4),
                            Flexible(
                              child: Text(
                                displayName,
                                style: TextStyle(
                                  fontSize: 13,
                                  color: isDark
                                      ? Colors.grey
                                      : Colors.grey[600],
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                    const SizedBox(height: 8),

                    // Date, time, and duration
                    Row(
                      children: [
                        Icon(
                          Icons.access_time,
                          size: 14,
                          color: isDark ? Colors.grey[400] : Colors.grey[600],
                        ),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            DateFormat(
                              'MMM dd, yyyy • HH:mm',
                            ).format(scheduledAt),
                            style: TextStyle(
                              fontSize: 12,
                              color: isDark
                                  ? Colors.grey[400]
                                  : Colors.grey[600],
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: isDark ? Colors.grey[700] : Colors.grey[300],
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            '$durationMinutes min',
                            style: TextStyle(
                              fontSize: 10,
                              color: isDark
                                  ? Colors.grey[300]
                                  : Colors.grey[700],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

              // Status badge on right
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: badgeColor,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  badgeText,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPendingSessionCard(
    BuildContext context,
    DocumentSnapshot doc,
    String type,
  ) {
    final data = doc.data() as Map<String, dynamic>;
    final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
    final mentorName = data['mentorName'] ?? 'Mentor';
    final goal = data['goal'] ?? 'No goal set';
    final durationMinutes = data['durationMinutes'] ?? 60;
    final mentorshipId = data['mentorshipId'] ?? '';

    Color cardColor;
    Color badgeColor;
    String badgeText;
    IconData statusIcon;

    switch (type) {
      case 'in_progress':
        cardColor = Colors.blue.shade50;
        badgeColor = Colors.blue;
        badgeText = 'In Progress';
        statusIcon = Icons.play_circle;
        break;
      case 'upcoming':
        cardColor = Colors.white;
        badgeColor = Colors.green;
        badgeText = 'Upcoming';
        statusIcon = Icons.access_time;
        break;
      default: // completed
        cardColor = Colors.grey.shade50;
        badgeColor = Colors.grey;
        badgeText = 'Completed';
        statusIcon = Icons.check_circle;
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: cardColor,
      child: InkWell(
        onTap: type != 'completed'
            ? () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => SessionRoomScreen(
                      sessionId: doc.id,
                      mentorshipId: mentorshipId,
                      isMentor: false,
                    ),
                  ),
                );
              }
            : null,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(statusIcon, color: badgeColor, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      goal,
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: badgeColor.withOpacity(0.3)),
                    ),
                    child: Text(
                      badgeText,
                      style: TextStyle(
                        fontSize: 11,
                        color: badgeColor,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.person, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(
                    mentorName,
                    style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                  ),
                  const SizedBox(width: 16),
                  Icon(Icons.calendar_today, size: 14, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(
                    DateFormat('MMM dd • HH:mm').format(scheduledAt),
                    style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                  ),
                  const SizedBox(width: 8),
                  Icon(Icons.timer, size: 14, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(
                    '${durationMinutes}min',
                    style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                  ),
                ],
              ),
              if (type != 'completed') ...[
                const SizedBox(height: 12),
                // Check if session time has passed
                () {
                  final sessionEndTime = scheduledAt.add(
                    Duration(minutes: durationMinutes),
                  );
                  final canJoinCall = DateTime.now().isBefore(sessionEndTime);

                  return Row(
                    children: [
                      Expanded(
                        child: FilledButton.icon(
                          onPressed:
                              (type != 'completed' &&
                                  (type != 'in_progress' || canJoinCall))
                              ? () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => SessionRoomScreen(
                                        sessionId: doc.id,
                                        mentorshipId: mentorshipId,
                                        isMentor: false,
                                      ),
                                    ),
                                  );
                                }
                              : null,
                          icon: Icon(
                            type == 'in_progress'
                                ? (canJoinCall
                                      ? Icons.phone
                                      : Icons.phone_disabled)
                                : Icons.visibility,
                          ),
                          label: Text(
                            type == 'in_progress'
                                ? (canJoinCall ? 'Join Call' : 'Time Passed')
                                : 'View Session',
                          ),
                          style: FilledButton.styleFrom(
                            backgroundColor: type == 'in_progress'
                                ? (canJoinCall ? Colors.green : Colors.grey)
                                : Colors.blue,
                            padding: const EdgeInsets.symmetric(vertical: 12),
                          ),
                        ),
                      ),
                      // Add Edit button for changes_requested
                      if (type == 'changes_requested') ...[
                        const SizedBox(width: 12),
                        Expanded(
                          child: FutureBuilder<DocumentSnapshot>(
                            future: FirebaseFirestore.instance
                                .collection('users')
                                .doc(data['mentorId'])
                                .get(),
                            builder: (context, mentorSnapshot) {
                              final mentorName =
                                  mentorSnapshot.hasData &&
                                      mentorSnapshot.data!.exists
                                  ? (mentorSnapshot.data!.data()
                                            as Map<
                                              String,
                                              dynamic
                                            >)['fullName'] ??
                                        'Mentor'
                                  : 'Mentor';

                              return OutlinedButton.icon(
                                onPressed: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => SessionEditScreen(
                                        session:
                                            MentorshipSession.fromFirestore(
                                              doc,
                                            ),
                                        mentorName: mentorName,
                                      ),
                                    ),
                                  );
                                },
                                icon: const Icon(Icons.edit),
                                label: const Text('Edit'),
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: Colors.amber,
                                  side: BorderSide(
                                    color: Colors.amber.shade300,
                                  ),
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 12,
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                      ],
                    ],
                  );
                }(),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

// ==================== TASKS TAB ====================
class _TasksTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    // First get all sessions for this student, then get action items from those sessions
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('studentId', isEqualTo: user.uid)
          .snapshots(),
      builder: (context, sessionSnapshot) {
        if (sessionSnapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (!sessionSnapshot.hasData || sessionSnapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.task_alt, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text(
                  'No action items yet',
                  style: TextStyle(color: Colors.grey[500], fontSize: 16),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Book a session first to get action items',
                  style: TextStyle(color: Colors.grey, fontSize: 14),
                ),
              ],
            ),
          );
        }

        // Get all session IDs for this student
        final sessionIds = sessionSnapshot.data!.docs
            .map((doc) => doc.id)
            .toList();

        // Now query action items from these sessions that are assigned to student
        return StreamBuilder<QuerySnapshot>(
          stream: FirebaseFirestore.instance
              .collection('actionItems')
              .where(
                'sessionId',
                whereIn: sessionIds.isEmpty ? ['none'] : sessionIds,
              )
              .where('assignedTo', isEqualTo: 'student')
              .orderBy('dueDate', descending: false)
              .snapshots(),
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }

            if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
              return Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.task_alt, size: 64, color: Colors.grey[300]),
                    const SizedBox(height: 16),
                    Text(
                      'No action items yet',
                      style: TextStyle(color: Colors.grey[500], fontSize: 16),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Action items from sessions will appear here',
                      style: TextStyle(color: Colors.grey, fontSize: 14),
                    ),
                  ],
                ),
              );
            }

            final docs = snapshot.data!.docs;
            final pending = docs
                .where(
                  (d) => !(d.data() as Map<String, dynamic>)['isCompleted'],
                )
                .toList();
            final completed = docs
                .where((d) => (d.data() as Map<String, dynamic>)['isCompleted'])
                .toList();

            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (pending.isNotEmpty) ...[
                  Text(
                    'To Do',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  ...pending.map((doc) => _buildTaskCard(context, doc, false)),
                  const SizedBox(height: 24),
                ],
                if (completed.isNotEmpty) ...[
                  Text(
                    'Completed',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: Colors.grey,
                    ),
                  ),
                  const SizedBox(height: 12),
                  ...completed.map((doc) => _buildTaskCard(context, doc, true)),
                ],
              ],
            );
          },
        );
      },
    );
  }

  Widget _buildTaskCard(
    BuildContext context,
    DocumentSnapshot doc,
    bool isCompleted,
  ) {
    final data = doc.data() as Map<String, dynamic>;
    final title = data['title'] ?? 'Task';
    final description = data['description'] ?? '';
    final dueDate = data['dueDate'] != null
        ? (data['dueDate'] as Timestamp).toDate()
        : null;
    final now = DateTime.now();
    final isOverdue = dueDate != null && now.isAfter(dueDate) && !isCompleted;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: isCompleted ? Colors.grey.shade50 : null,
      child: ListTile(
        leading: Checkbox(
          value: isCompleted,
          onChanged: (value) {
            if (value != null) {
              FirebaseFirestore.instance
                  .collection('actionItems')
                  .doc(doc.id)
                  .update({
                    'isCompleted': value,
                    'completedAt': value ? FieldValue.serverTimestamp() : null,
                  });
            }
          },
        ),
        title: Text(
          title,
          style: TextStyle(
            decoration: isCompleted ? TextDecoration.lineThrough : null,
            color: isCompleted ? Colors.grey : null,
            fontWeight: FontWeight.w500,
          ),
        ),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (description.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(description, style: const TextStyle(fontSize: 12)),
            ],
            if (dueDate != null) ...[
              const SizedBox(height: 4),
              Row(
                children: [
                  Icon(
                    Icons.calendar_today,
                    size: 12,
                    color: isOverdue ? Colors.red : Colors.grey,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    'Due: ${DateFormat('MMM dd, yyyy').format(dueDate)}',
                    style: TextStyle(
                      fontSize: 12,
                      color: isOverdue ? Colors.red : Colors.grey,
                      fontWeight: isOverdue ? FontWeight.bold : null,
                    ),
                  ),
                  if (isOverdue) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.red.shade100,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        'OVERDUE',
                        style: TextStyle(
                          fontSize: 9,
                          color: Colors.red.shade700,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// ==================== GOALS TAB ====================
class _GoalsTab extends StatelessWidget {
  final _goalsService = MentorshipGoalsService();

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryColor = Theme.of(context).colorScheme.primary;

    if (user == null) {
      return const Center(child: Text('Please sign in'));
    }

    return Column(
      children: [
        // Header with Add Goal button
        Container(
          padding: const EdgeInsets.all(16),
          color: isDark ? const Color(0xFF1E1E2E) : Colors.deepPurple.shade50,
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'My Goals',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Track your progress toward your mentorship goals',
                      style: TextStyle(
                        fontSize: 13,
                        color: isDark ? Colors.grey[400] : Colors.black54,
                      ),
                    ),
                  ],
                ),
              ),
              FilledButton.icon(
                onPressed: () => _showCreateGoalDialog(context, user.uid),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add Goal'),
                style: FilledButton.styleFrom(backgroundColor: primaryColor),
              ),
            ],
          ),
        ),

        // Goals List
        Expanded(
          child: StreamBuilder<QuerySnapshot>(
            stream: FirebaseFirestore.instance
                .collection('mentorship_requests')
                .where('studentId', isEqualTo: user.uid)
                .where('status', isEqualTo: 'approved')
                .snapshots(),
            builder: (context, mentorshipSnapshot) {
              if (mentorshipSnapshot.connectionState ==
                  ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }

              if (!mentorshipSnapshot.hasData ||
                  mentorshipSnapshot.data!.docs.isEmpty) {
                return Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.people_outline,
                        size: 64,
                        color: Colors.grey[400],
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'No active mentorships yet',
                        style: TextStyle(fontSize: 16, color: Colors.grey[600]),
                      ),
                    ],
                  ),
                );
              }

              // Get all mentorship IDs
              final mentorshipIds = mentorshipSnapshot.data!.docs
                  .map((doc) => doc.id)
                  .toList();

              // Stream goals for all mentorships
              return StreamBuilder<QuerySnapshot>(
                stream: FirebaseFirestore.instance
                    .collection('mentorshipGoals')
                    .where('studentId', isEqualTo: user.uid)
                    .orderBy('createdAt', descending: true)
                    .snapshots(),
                builder: (context, goalsSnapshot) {
                  if (goalsSnapshot.connectionState ==
                      ConnectionState.waiting) {
                    return const Center(child: CircularProgressIndicator());
                  }

                  if (!goalsSnapshot.hasData ||
                      goalsSnapshot.data!.docs.isEmpty) {
                    return Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.emoji_events_outlined,
                            size: 64,
                            color: Colors.grey[400],
                          ),
                          const SizedBox(height: 16),
                          Text(
                            'No goals yet',
                            style: TextStyle(
                              fontSize: 16,
                              color: Colors.grey[600],
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Create your first goal to start tracking progress',
                            style: TextStyle(
                              fontSize: 13,
                              color: Colors.grey[500],
                            ),
                          ),
                        ],
                      ),
                    );
                  }

                  final goals = goalsSnapshot.data!.docs;

                  return ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: goals.length,
                    itemBuilder: (context, index) {
                      final goal = MentorshipGoal.fromFirestore(goals[index]);
                      return _buildGoalCard(context, goal);
                    },
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildGoalCard(BuildContext context, MentorshipGoal goal) {
    final progress = goal.progressPercentage / 100;
    final isCompleted = goal.status == 'completed';
    final categoryColor = _getCategoryColor(goal.category);

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (context) => GoalDetailsScreen(goal: goal),
            ),
          );
        },
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header row
              Row(
                children: [
                  // Category icon
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: categoryColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(
                      _getCategoryIcon(goal.category),
                      color: categoryColor,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 12),
                  // Title and category
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          goal.title,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            decoration: isCompleted
                                ? TextDecoration.lineThrough
                                : null,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          goal.category.toUpperCase(),
                          style: TextStyle(
                            fontSize: 11,
                            color: categoryColor,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  // Status badge
                  if (isCompleted)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.green.shade100,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.check_circle,
                            size: 14,
                            color: Colors.green.shade700,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            'Completed',
                            style: TextStyle(
                              fontSize: 11,
                              color: Colors.green.shade700,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),

              // Progress bar
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Progress',
                        style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                      ),
                      Text(
                        '${goal.progressPercentage.toStringAsFixed(0)}%',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: LinearProgressIndicator(
                      value: progress,
                      minHeight: 8,
                      backgroundColor: Colors.grey[200],
                      valueColor: AlwaysStoppedAnimation<Color>(categoryColor),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Milestones and target date
              Row(
                children: [
                  Icon(
                    Icons.check_circle_outline,
                    size: 16,
                    color: Colors.grey[600],
                  ),
                  const SizedBox(width: 6),
                  Text(
                    '${goal.completedMilestones}/${goal.totalMilestones} milestones',
                    style: TextStyle(fontSize: 13, color: Colors.grey[700]),
                  ),
                  const Spacer(),
                  Icon(Icons.calendar_today, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 6),
                  Text(
                    _formatDate(goal.targetDate),
                    style: TextStyle(fontSize: 13, color: Colors.grey[700]),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Color _getCategoryColor(String category) {
    switch (category.toLowerCase()) {
      case 'career':
        return Colors.blue;
      case 'academic':
        return Colors.purple;
      case 'skill':
        return Colors.orange;
      case 'personal':
        return Colors.green;
      default:
        return Colors.grey;
    }
  }

  IconData _getCategoryIcon(String category) {
    switch (category.toLowerCase()) {
      case 'career':
        return Icons.work_outline;
      case 'academic':
        return Icons.school_outlined;
      case 'skill':
        return Icons.star_outline;
      case 'personal':
        return Icons.person_outline;
      default:
        return Icons.flag_outlined;
    }
  }

  String _formatDate(DateTime date) {
    return DateFormat('MMM d, yyyy').format(date);
  }

  void _showCreateGoalDialog(BuildContext context, String userId) {
    final titleController = TextEditingController();
    final descriptionController = TextEditingController();
    String selectedCategory = 'academic';
    DateTime targetDate = DateTime.now().add(const Duration(days: 90));

    showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) => AlertDialog(
          title: const Text('Create New Goal'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: titleController,
                  decoration: const InputDecoration(
                    labelText: 'Goal Title',
                    hintText: 'e.g., Complete Final Year Project',
                    border: OutlineInputBorder(),
                  ),
                  maxLength: 100,
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: descriptionController,
                  decoration: const InputDecoration(
                    labelText: 'Description',
                    hintText: 'Describe your goal...',
                    border: OutlineInputBorder(),
                  ),
                  maxLines: 3,
                  maxLength: 500,
                ),
                const SizedBox(height: 16),
                const Text(
                  'Category',
                  style: TextStyle(fontWeight: FontWeight.w500),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: ['academic', 'career', 'skill', 'personal'].map((
                    category,
                  ) {
                    final isSelected = category == selectedCategory;
                    return ChoiceChip(
                      label: Text(
                        category[0].toUpperCase() + category.substring(1),
                      ),
                      selected: isSelected,
                      onSelected: (selected) {
                        if (selected) {
                          setState(() => selectedCategory = category);
                        }
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 16),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.calendar_today),
                  title: const Text('Target Date'),
                  subtitle: Text(DateFormat('MMM d, yyyy').format(targetDate)),
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: targetDate,
                      firstDate: DateTime.now(),
                      lastDate: DateTime.now().add(
                        const Duration(days: 1095),
                      ), // 3 years
                    );
                    if (picked != null) {
                      setState(() => targetDate = picked);
                    }
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                if (titleController.text.trim().isEmpty) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Please enter a goal title')),
                  );
                  return;
                }

                // Get first mentorship
                final mentorshipSnapshot = await FirebaseFirestore.instance
                    .collection('mentorship_requests')
                    .where('studentId', isEqualTo: userId)
                    .where('status', isEqualTo: 'approved')
                    .limit(1)
                    .get();

                if (mentorshipSnapshot.docs.isEmpty) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('No active mentorship found')),
                  );
                  return;
                }

                final mentorshipData = mentorshipSnapshot.docs.first.data();
                final mentorshipId = mentorshipSnapshot.docs.first.id;

                try {
                  await _goalsService.createGoal(
                    mentorshipId: mentorshipId,
                    studentId: userId,
                    mentorId: mentorshipData['mentorId'],
                    title: titleController.text.trim(),
                    description: descriptionController.text.trim(),
                    targetDate: targetDate,
                    category: selectedCategory,
                    createdBy: 'student',
                  );

                  Navigator.pop(context);
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Goal created successfully!'),
                      backgroundColor: Colors.green,
                    ),
                  );
                } catch (e) {
                  ScaffoldMessenger.of(
                    context,
                  ).showSnackBar(SnackBar(content: Text('Error: $e')));
                }
              },
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
  }
}
