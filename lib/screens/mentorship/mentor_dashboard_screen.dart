import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import 'mentorship_chat_screen.dart';
import 'session_room_screen.dart';
import 'voice_call_screen.dart';
import '../../services/mentorship_goals_service.dart';
import '../../models/mentorship_goal.dart';
import 'goal_details_screen.dart';
import 'monthly_review_screen.dart';
import '../learning/paths_browser_screen.dart';
import '../../models/mentorship_session.dart';
import '../../widgets/mentorship/session_card.dart';
import 'session_approval_screen.dart';
class MentorDashboardScreen extends StatefulWidget {
  const MentorDashboardScreen({Key? key}) : super(key: key);

  @override
  State<MentorDashboardScreen> createState() => _MentorDashboardScreenState();
}

class _MentorDashboardScreenState extends State<MentorDashboardScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 6, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _navigateToReviews(BuildContext context) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    // Get first mentee
    final mentorshipSnapshot = await FirebaseFirestore.instance
        .collection('mentorship_requests')
        .where('mentorId', isEqualTo: user.uid)
        .where('status', isEqualTo: 'approved')
        .limit(1)
        .get();

    if (mentorshipSnapshot.docs.isEmpty) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No active mentorships found')),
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
          mentorId: user.uid,
          studentId: mentorshipData['studentId'],
          isMentor: true,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mentor Dashboard'),
        bottom: TabBar(
          controller: _tabController,
          isScrollable: true,
          tabs: const [
            Tab(text: 'Overview'),
            Tab(text: 'Requests'),
            Tab(text: 'Sessions'),
            Tab(text: 'Mentees'),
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
          _OverviewTab(),
          _RequestsTab(),
          _SessionsTab(),
          _MenteesTab(),
          _GoalsTab(),
          const PathsBrowserScreen(),
        ],
      ),
    );
  }
}

class _OverviewTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return FutureBuilder<Map<String, dynamic>>(
      future: _fetchMentorStats(user.uid),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return Center(child: Text('Error: ${snapshot.error}'));
        }

        final stats = snapshot.data ?? {};
        final mentees = stats['totalMentees'] ?? 0;
        final sessionsCompleted = stats['sessionsCompleted'] ?? 0;
        final rating = stats['averageRating'] ?? 5.0;
        final reviews = stats['totalReviews'] ?? 0;

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _StatCard(title: 'Total Mentees', value: mentees.toString(), icon: Icons.people, color: Colors.blue),
            const SizedBox(height: 16),
            _StatCard(title: 'Sessions Completed', value: sessionsCompleted.toString(), icon: Icons.event_available, color: Colors.purple),
            const SizedBox(height: 16),
            _StatCard(title: 'Average Rating', value: rating.toStringAsFixed(1), icon: Icons.star, color: Colors.amber),
            const SizedBox(height: 16),
            _StatCard(title: 'Total Reviews', value: reviews.toString(), icon: Icons.rate_review, color: Colors.green),
          ],
        );
      },
    );
  }

  Future<Map<String, dynamic>> _fetchMentorStats(String mentorId) async {
    try {
      // Count total mentees (approved mentorship requests)
      final menteesSnapshot = await FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: mentorId)
          .where('status', isEqualTo: 'approved')
          .get();

      // Count completed sessions
      final sessionsSnapshot = await FirebaseFirestore.instance
          .collection('mentorshipSessions')
          .where('mentorId', isEqualTo: mentorId)
          .where('status', isEqualTo: 'completed')
          .get();

      // Get all reviews and calculate average
      final reviewsSnapshot = await FirebaseFirestore.instance
          .collection('mentor_reviews')
          .where('mentorId', isEqualTo: mentorId)
          .get();

      double avgRating = 5.0;
      if (reviewsSnapshot.docs.isNotEmpty) {
        final ratings = reviewsSnapshot.docs.map((doc) => 
          ((doc.data()['rating'] ?? 5) as num).toDouble()
        );
        avgRating = ratings.reduce((a, b) => a + b) / ratings.length;
      }

      return {
        'totalMentees': menteesSnapshot.docs.length,
        'sessionsCompleted': sessionsSnapshot.docs.length,
        'averageRating': avgRating,
        'totalReviews': reviewsSnapshot.docs.length,
      };
    } catch (e) {
      print('Error fetching mentor stats: $e');
      return {
        'totalMentees': 0,
        'sessionsCompleted': 0,
        'averageRating': 5.0,
        'totalReviews': 0,
      };
    }
  }
}

class _StatCard extends StatelessWidget {
  final String title;
  final String value;
  final IconData icon;
  final Color color;

  const _StatCard({required this.title, required this.value, required this.icon, required this.color});

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: color.withOpacity(0.1), shape: BoxShape.circle),
              child: Icon(icon, color: color, size: 32),
            ),
            const SizedBox(width: 20),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(value, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                Text(title, style: TextStyle(fontSize: 14, color: Colors.grey[600])),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _RequestsTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: user.uid)
          .where('status', isEqualTo: 'pending')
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
                Icon(Icons.inbox, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text('No pending requests', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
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
              margin: const EdgeInsets.only(bottom: 16),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(child: Text((data['studentName'] ?? 'S')[0].toUpperCase())),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(data['studentName'] ?? 'Unknown Student', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                              Text('Sent request', style: TextStyle(color: Colors.grey[600], fontSize: 12)),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(data['message'] ?? 'No message provided'),
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        OutlinedButton(onPressed: () => _handleRequest(context, doc.id, false), child: const Text('Decline')),
                        const SizedBox(width: 12),
                        FilledButton(onPressed: () => _handleRequest(context, doc.id, true), child: const Text('Accept')),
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

  Future<void> _handleRequest(BuildContext context, String requestId, bool accept) async {
    try {
      final firestore = FirebaseFirestore.instance;
      final batch = firestore.batch();
      final requestRef = firestore.collection('mentorship_requests').doc(requestId);
      
      batch.update(requestRef, {'status': accept ? 'approved' : 'rejected', 'reviewedAt': FieldValue.serverTimestamp()});

      if (accept) {
        final requestDoc = await requestRef.get();
        final requestData = requestDoc.data() as Map<String, dynamic>;
        
        final mentorshipRef = firestore.collection('mentorships').doc(requestId);
        batch.set(mentorshipRef, {
          'studentId': requestData['studentId'],
          'mentorId': requestData['mentorId'],
          'studentName': requestData['studentName'],
          'mentorName': requestData['mentorName'],
          'status': 'active',
          'createdAt': FieldValue.serverTimestamp(),
          'lastMessage': null,
          'lastMessageTime': null,
        });

        final user = FirebaseAuth.instance.currentUser;
        if (user != null) {
          batch.update(firestore.collection('mentors').doc(user.uid), {'totalMentees': FieldValue.increment(1)});
        }
      }

      await batch.commit();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(accept ? 'Request accepted' : 'Request declined')));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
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
          .where('mentorId', isEqualTo: user.uid)
          .orderBy('scheduledAt', descending: false)
          .snapshots(),
      builder: (context, snapshot) {
        print('=== SESSIONS TAB ===');
        print('Connection state: ${snapshot.connectionState}');
        print('Has data: ${snapshot.hasData}');
        print('Has error: ${snapshot.hasError}');
        if (snapshot.hasError) {
          print('Error: ${snapshot.error}');
        }
        
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          print('No sessions found');
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.calendar_today, size: 64, color: Colors.grey[300]),
                const SizedBox(height: 16),
                Text('No sessions scheduled', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
              ],
            ),
          );
        }

        final docs = snapshot.data!.docs;
        print('Total docs found: ${docs.length}');
        
        // Print all session statuses for debugging
        for (var doc in docs) {
          final data = doc.data() as Map<String, dynamic>;
          print('Session ${doc.id}: status=${data['status']}, scheduledAt=${data['scheduledAt']}');
        }
        
        // Filter by status
        final pending = docs.where((d) {
          final status = (d.data() as Map<String, dynamic>)['status'];
          return status == 'pending_approval';
        }).toList();
        
        // Upcoming sessions (scheduled or in_progress)
        final upcoming = docs.where((d) {
          final status = (d.data() as Map<String, dynamic>)['status'];
          return status == 'scheduled' || status == 'in_progress';
        }).toList();
        
        // Completed sessions
        final completed = docs.where((d) {
          final status = (d.data() as Map<String, dynamic>)['status'];
          return status == 'completed';
        }).toList();
        
        print('Pending: ${pending.length}, Upcoming: ${upcoming.length}, Completed: ${completed.length}');

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Pending Approvals Section
            if (pending.isNotEmpty) ...[
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: Colors.orange.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.orange.shade200),
                ),
                child: Row(
                  children: [
                    Icon(Icons.pending_actions, color: Colors.orange.shade700),
                    const SizedBox(width: 8),
                    Text(
                      'Pending Approvals (${pending.length})',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: Colors.orange.shade900,
                      ),
                    ),
                    const Spacer(),
                    Icon(Icons.arrow_forward, color: Colors.orange.shade700, size: 20),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              ...pending.map((doc) => _buildPendingSessionCard(doc)),
              const SizedBox(height: 24),
            ],
            
            if (upcoming.isNotEmpty) ...[
              Text('Upcoming Sessions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 12),
              ...upcoming.map((doc) => _buildNewSessionCard(doc)),
              const SizedBox(height: 24),
            ],
            if (completed.isNotEmpty) ...[
              Text('Completed Sessions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold, color: Colors.grey)),
              const SizedBox(height: 12),
              ...completed.map((doc) => _buildNewSessionCard(doc)),
            ],
          ],
        );
      },
    );
  }

  Widget _buildSessionCard(BuildContext context, DocumentSnapshot doc, bool isUpcoming) {
    final data = doc.data() as Map<String, dynamic>;
    final scheduledAt = (data['scheduledAt'] as Timestamp).toDate();
    final studentId = data['studentId'];
    final mentorshipId = data['mentorshipId'] ?? '';
    final goal = data['goal'] ?? '';

    // Fetch student name from users collection
    return FutureBuilder<DocumentSnapshot>(
      future: FirebaseFirestore.instance.collection('users').doc(studentId).get(),
      builder: (context, snapshot) {
        final studentData = snapshot.hasData && snapshot.data!.exists
            ? snapshot.data!.data() as Map<String, dynamic>?
            : null;
        final studentName = studentData?['fullName'] ?? data['studentName'] ?? 'Student';

        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          color: isUpcoming ? null : Colors.grey[100],
          child: InkWell(
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (context) => SessionRoomScreen(
                    sessionId: doc.id,
                    mentorshipId: mentorshipId,
                    isMentor: true,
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
                  Row(
                    children: [
                      CircleAvatar(
                        radius: 24,
                        backgroundColor: isUpcoming ? Colors.deepPurple.shade100 : Colors.grey.shade300,
                        child: Text(studentName[0].toUpperCase()),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              studentName,
                              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                            ),
                            Text(
                              '${scheduledAt.day}/${scheduledAt.month}/${scheduledAt.year} at ${scheduledAt.hour}:${scheduledAt.minute.toString().padLeft(2, '0')}',
                              style: TextStyle(color: Colors.grey[600], fontSize: 13),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: isUpcoming ? Colors.green.shade100 : Colors.grey.shade300,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          isUpcoming ? 'Upcoming' : 'Completed',
                          style: TextStyle(
                            fontSize: 11,
                            color: isUpcoming ? Colors.green.shade700 : Colors.grey.shade700,
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (goal.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Text('Goal: $goal', style: TextStyle(fontSize: 13, color: Colors.grey[700])),
                  ],
                  
                  // Join Call button for scheduled/in_progress sessions
                  if ((data['status'] == 'scheduled' || data['status'] == 'in_progress') && isUpcoming) ...[
                    const SizedBox(height: 12),
                    () {
                      // Check if session time has passed
                      final durationMinutes = data['durationMinutes'] ?? 60;
                      final sessionEndTime = scheduledAt.add(Duration(minutes: durationMinutes));
                      final canJoinCall = DateTime.now().isBefore(sessionEndTime);
                      
                      return SizedBox(
                        width: double.infinity,
                        child: ElevatedButton.icon(
                          onPressed: canJoinCall ? () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => VoiceCallScreen(
                                  session: MentorshipSession.fromFirestore(doc),
                                  otherUserName: 'Student',
                                  isMentor: true,
                                ),
                              ),
                            );
                          } : null,
                          icon: Icon(canJoinCall ? Icons.phone : Icons.phone_disabled, size: 18),
                          label: Text(
                            canJoinCall
                              ? (data['status'] == 'in_progress' ? 'Join Call' : 'Start Call')
                              : 'Session Time Passed'
                          ),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: canJoinCall ? Colors.green : Colors.grey,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 12),
                          ),
                        ),
                      );
                    }(),
                  ],
                  
                  if (isUpcoming) ...[
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        OutlinedButton.icon(
                          onPressed: () => _cancelSession(context, doc.id),
                          icon: const Icon(Icons.cancel, size: 16),
                          label: const Text('Cancel'),
                          style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton.icon(
                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => SessionRoomScreen(
                                  sessionId: doc.id,
                                  mentorshipId: mentorshipId,
                                  isMentor: true,
                                ),
                              ),
                            );
                          },
                          icon: const Icon(Icons.meeting_room, size: 16),
                          label: const Text('Open Session'),
                          style: ElevatedButton.styleFrom(backgroundColor: Colors.deepPurple),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  // New session card using SessionCard widget with voice calling
  Widget _buildNewSessionCard(DocumentSnapshot doc) {
    final session = MentorshipSession.fromFirestore(doc);
    
    // Fetch student name
    return FutureBuilder<DocumentSnapshot>(
      future: FirebaseFirestore.instance.collection('users').doc(session.studentId).get(),
      builder: (context, snapshot) {
        final studentData = snapshot.hasData && snapshot.data!.exists
            ? snapshot.data!.data() as Map<String, dynamic>?
            : null;
        final studentName = studentData?['fullName'] ?? 'Student';

        return SessionCard(
          session: session,
          otherUserName: studentName,
          isMentor: true,
        );
      },
    );
  }

  // Pending session card for approval
  Widget _buildPendingSessionCard(DocumentSnapshot doc) {
    final session = MentorshipSession.fromFirestore(doc);
    
    return FutureBuilder<DocumentSnapshot>(
      future: FirebaseFirestore.instance.collection('users').doc(session.studentId).get(),
      builder: (context, snapshot) {
        final studentData = snapshot.hasData && snapshot.data!.exists
            ? snapshot.data!.data() as Map<String, dynamic>?
            : null;
        final studentName = studentData?['fullName'] ?? 'Student';

        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: BorderSide(color: Colors.orange.shade300, width: 2),
          ),
          child: InkWell(
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (context) => SessionApprovalScreen(
                    session: session,
                    studentName: studentName,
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
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: Colors.orange.shade100,
                          shape: BoxShape.circle,
                        ),
                        child: Icon(Icons.schedule, color: Colors.orange.shade700),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              studentName,
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            Text(
                              session.goal.isNotEmpty ? session.goal : 'Session Request',
                              style: const TextStyle(
                                fontSize: 14,
                                color: Colors.grey,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                      ElevatedButton(
                        onPressed: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (context) => SessionApprovalScreen(
                                session: session,
                                studentName: studentName,
                              ),
                            ),
                          );
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.orange,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        child: const Text('Review'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Icon(Icons.access_time, size: 16, color: Colors.grey.shade600),
                      const SizedBox(width: 4),
                      Text(
                        DateFormat('MMM dd, yyyy • hh:mm a').format(session.scheduledAt),
                        style: const TextStyle(fontSize: 13),
                      ),
                      const SizedBox(width: 16),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.orange.shade50,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          '${session.durationMinutes} min',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.orange.shade700,
                            fontWeight: FontWeight.w500,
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
  }

  Future<void> _markComplete(BuildContext context, String sessionId) async {
    try {
      final user = FirebaseAuth.instance.currentUser;
      final batch = FirebaseFirestore.instance.batch();
      
      batch.update(FirebaseFirestore.instance.collection('mentorshipSessions').doc(sessionId), {'status': 'completed', 'completedAt': FieldValue.serverTimestamp()});
      
      if (user != null) {
        batch.update(FirebaseFirestore.instance.collection('mentors').doc(user.uid), {'sessionsCompleted': FieldValue.increment(1)});
      }
      
      await batch.commit();
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Session marked as complete'), backgroundColor: Colors.green));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }

  Future<void> _cancelSession(BuildContext context, String sessionId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel Session?'),
        content: const Text('Are you sure you want to cancel this session?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Yes, Cancel')),
        ],
      ),
    );
    
    if (confirm == true) {
      try {
        final userId = FirebaseAuth.instance.currentUser!.uid;
        await FirebaseFirestore.instance.collection('mentorshipSessions').doc(sessionId).update({
          'status': 'cancelled', 
          'cancelledBy': userId,
          'cancelledAt': FieldValue.serverTimestamp(),
          'cancellationReason': 'Cancelled from dashboard',
        });
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Session cancelled')));
      } catch (e) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    }
  }
}

class _MenteesTab extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const Center(child: Text('Please sign in'));

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorship_requests')
          .where('mentorId', isEqualTo: user.uid)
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
                Text('No active mentees yet', style: TextStyle(color: Colors.grey[500], fontSize: 16)),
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
              child: ListTile(
                leading: CircleAvatar(child: Text((data['studentName'] ?? 'S')[0].toUpperCase())),
                title: Text(data['studentName'] ?? 'Unknown Student'),
                subtitle: const Text('Active Mentee'),
                trailing: IconButton(
                  icon: const Icon(Icons.chat_bubble_outline),
                  onPressed: () {
                    Navigator.push(context, MaterialPageRoute(
                      builder: (_) => MentorshipChatScreen(
                        mentorshipId: doc.id,
                        otherUserName: data['studentName'] ?? 'Student',
                        otherUserId: data['studentId'],
                      ),
                    ));
                  },
                ),
              ),
            );
          },
        );
      },
    );
  }
}

// ==================== GOALS TAB ====================
class _GoalsTab extends StatelessWidget {
  final _goalsService = MentorshipGoalsService();

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;

    if (user == null) {
      return const Center(child: Text('Please sign in'));
    }

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('mentorshipGoals')
          .where('mentorId', isEqualTo: user.uid)
          .orderBy('createdAt', descending: true)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.emoji_events_outlined, size: 64, color: Colors.grey[400]),
                const SizedBox(height: 16),
                Text(
                  'No mentee goals yet',
                  style: TextStyle(fontSize: 16, color: Colors.grey[600]),
                ),
                const SizedBox(height: 8),
                Text(
                  'Goals will appear here when your mentees create them',
                  style: TextStyle(fontSize: 13, color: Colors.grey[500]),
                ),
              ],
            ),
          );
        }

        final goals = snapshot.data!.docs.map((doc) => MentorshipGoal.fromFirestore(doc)).toList();

        // Group goals by student
        final Map<String, List<MentorshipGoal>> goalsByStudent = {};
        for (var goal in goals) {
          if (!goalsByStudent.containsKey(goal.studentId)) {
            goalsByStudent[goal.studentId] = [];
          }
          goalsByStudent[goal.studentId]!.add(goal);
        }

        // Calculate stats
        final activeGoals = goals.where((g) => g.status == 'active').toList();
        final completedGoals = goals.where((g) => g.status == 'completed').toList();

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Stats cards
            Row(
              children: [
                Expanded(
                  child: _buildStatCard(
                    'Active Goals',
                    activeGoals.length.toString(),
                    Icons.flag,
                    Colors.blue,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _buildStatCard(
                    'Completed',
                    completedGoals.length.toString(),
                    Icons.check_circle,
                    Colors.green,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 24),

            // Goals grouped by student
            const Text(
              'Goals by Mentee',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            
            ...goalsByStudent.entries.map((entry) {
              final studentId = entry.key;
              final studentGoals = entry.value;
              return _buildStudentGoalsSection(context, studentId, studentGoals);
            }).toList(),
          ],
        );
      },
    );
  }

  Widget _buildStatCard(String label, String value, IconData icon, Color color) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Icon(icon, color: color, size: 32),
            const SizedBox(height: 8),
            Text(
              value,
              style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: color),
            ),
            Text(
              label,
              style: const TextStyle(fontSize: 12, color: Colors.grey),
            ),
          ],
        ),
      ),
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
              // Header
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: categoryColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(_getCategoryIcon(goal.category), color: categoryColor, size: 20),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          goal.title,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            decoration: isCompleted ? TextDecoration.lineThrough : null,
                          ),
                        ),
                        FutureBuilder<DocumentSnapshot>(
                          future: FirebaseFirestore.instance.collection('users').doc(goal.studentId).get(),
                          builder: (context, snapshot) {
                            final studentName = snapshot.hasData && snapshot.data!.exists
                                ? (snapshot.data!.data() as Map<String, dynamic>)['fullName'] ?? 'Student'
                                : 'Student';
                            return Text(
                              studentName,
                              style: const TextStyle(fontSize: 12, color: Colors.grey),
                            );
                          },
                        ),
                      ],
                    ),
                  ),
                  if (isCompleted)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.green.shade100,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.check_circle, size: 14, color: Colors.green.shade700),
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

              // Progress
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Progress', style: TextStyle(fontSize: 12, color: Colors.grey[600])),
                      Text(
                        '${goal.progressPercentage.toStringAsFixed(0)}%',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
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

              // Milestone count
              Row(
                children: [
                  Icon(Icons.check_circle_outline, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 6),
                  Text(
                    '${goal.completedMilestones}/${goal.totalMilestones} milestones completed',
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

  Widget _buildStudentGoalsSection(BuildContext context, String studentId, List<MentorshipGoal> goals) {
    final activeGoals = goals.where((g) => g.status == 'active').length;
    final completedGoals = goals.where((g) => g.status == 'completed').length;

    return FutureBuilder<DocumentSnapshot>(
      future: FirebaseFirestore.instance.collection('users').doc(studentId).get(),
      builder: (context, snapshot) {
        final studentName = snapshot.hasData && snapshot.data!.exists
            ? (snapshot.data!.data() as Map<String, dynamic>)['fullName'] ?? 'Student'
            : 'Loading...';

        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: ExpansionTile(
            leading: CircleAvatar(
              backgroundColor: Colors.deepPurple,
              child: Text(
                studentName[0].toUpperCase(),
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
              ),
            ),
            title: Text(
              studentName,
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            subtitle: Text(
              '$activeGoals active, $completedGoals completed',
              style: const TextStyle(fontSize: 13),
            ),
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                child: Column(
                  children: goals.map((goal) {
                    return _buildGoalCard(context, goal);
                  }).toList(),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
