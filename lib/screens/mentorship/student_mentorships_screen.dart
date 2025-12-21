import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import 'mentorship_chat_screen.dart';
import 'rate_mentor_screen.dart';
import 'session_booking_screen.dart';
import 'session_room_screen.dart';

class StudentMentorshipsScreen extends StatefulWidget {
  const StudentMentorshipsScreen({Key? key}) : super(key: key);

  @override
  State<StudentMentorshipsScreen> createState() => _StudentMentorshipsScreenState();
}

class _StudentMentorshipsScreenState extends State<StudentMentorshipsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My Mentorships'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.white,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          tabs: const [
            Tab(text: 'Mentors'),
            Tab(text: 'Sessions'),
            Tab(text: 'Tasks'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _MentorsTab(),
          _SessionsTab(),
          _TasksTab(),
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
                  style: ElevatedButton.styleFrom(backgroundColor: Colors.deepPurple),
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
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                              ),
                              const SizedBox(height: 4),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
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
                          icon: const Icon(Icons.rate_review, color: Colors.amber),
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
                                  builder: (_) => MentorshipChatScreen(
                                    mentorshipId: doc.id,
                                    otherUserName: data['mentorName'] ?? 'Mentor',
                                    otherUserId: data['mentorId'],
                                  ),
                                ),
                              );
                            },
                            icon: const Icon(Icons.chat_bubble_outline, size: 18),
                            label: const Text('Message'),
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
                                    mentorName: data['mentorName'] ?? 'Mentor',
                                  ),
                                ),
                              );
                            },
                            icon: const Icon(Icons.calendar_month, size: 18),
                            label: const Text('Book Session'),
                            style: ElevatedButton.styleFrom(backgroundColor: Colors.deepPurple),
                          ),
                        ),
                      ],
                    ),
                  ],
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
                Text('No sessions scheduled', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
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
        final upcoming = docs.where((d) => (d.data() as Map<String, dynamic>)['status'] == 'scheduled').toList();
        final inProgress = docs.where((d) => (d.data() as Map<String, dynamic>)['status'] == 'in_progress').toList();
        final completed = docs.where((d) => (d.data() as Map<String, dynamic>)['status'] == 'completed').toList();

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (inProgress.isNotEmpty) ...[
              Text('In Progress', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold, color: Colors.blue)),
              const SizedBox(height: 12),
              ...inProgress.map((doc) => _buildSessionCard(context, doc, 'in_progress')),
              const SizedBox(height: 24),
            ],
            if (upcoming.isNotEmpty) ...[
              Text('Upcoming Sessions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              ...upcoming.map((doc) => _buildSessionCard(context, doc, 'upcoming')),
              const SizedBox(height: 24),
            ],
            if (completed.isNotEmpty) ...[
              Text('Completed Sessions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold, color: Colors.grey)),
              const SizedBox(height: 12),
              ...completed.map((doc) => _buildSessionCard(context, doc, 'completed')),
            ],
          ],
        );
      },
    );
  }

  Widget _buildSessionCard(BuildContext context, DocumentSnapshot doc, String type) {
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
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: badgeColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: badgeColor.withOpacity(0.3)),
                    ),
                    child: Text(
                      badgeText,
                      style: TextStyle(fontSize: 11, color: badgeColor, fontWeight: FontWeight.w600),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.person, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(mentorName, style: TextStyle(fontSize: 13, color: Colors.grey[600])),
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
                  Text('${durationMinutes}min', style: TextStyle(fontSize: 13, color: Colors.grey[600])),
                ],
              ),
              if (type != 'completed') ...[
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    onPressed: () {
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
                    icon: const Icon(Icons.meeting_room, size: 18),
                    label: Text(type == 'in_progress' ? 'Join Session' : 'View Session'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: type == 'in_progress' ? Colors.blue : Colors.deepPurple,
                      foregroundColor: Colors.white,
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
                Text('No action items yet', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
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
        final sessionIds = sessionSnapshot.data!.docs.map((doc) => doc.id).toList();

        // Now query action items from these sessions that are assigned to student
        return StreamBuilder<QuerySnapshot>(
          stream: FirebaseFirestore.instance
              .collection('actionItems')
              .where('sessionId', whereIn: sessionIds.isEmpty ? ['none'] : sessionIds)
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
                    Text('No action items yet', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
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
            final pending = docs.where((d) => !(d.data() as Map<String, dynamic>)['isCompleted']).toList();
            final completed = docs.where((d) => (d.data() as Map<String, dynamic>)['isCompleted']).toList();

            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (pending.isNotEmpty) ...[
                  Text('To Do', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 12),
                  ...pending.map((doc) => _buildTaskCard(context, doc, false)),
                  const SizedBox(height: 24),
                ],
                if (completed.isNotEmpty) ...[
                  Text('Completed', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold, color: Colors.grey)),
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

  Widget _buildTaskCard(BuildContext context, DocumentSnapshot doc, bool isCompleted) {
    final data = doc.data() as Map<String, dynamic>;
    final title = data['title'] ?? 'Task';
    final description = data['description'] ?? '';
    final dueDate = data['dueDate'] != null ? (data['dueDate'] as Timestamp).toDate() : null;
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
              FirebaseFirestore.instance.collection('actionItems').doc(doc.id).update({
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
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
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
