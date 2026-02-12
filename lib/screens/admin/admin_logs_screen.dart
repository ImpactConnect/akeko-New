import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import 'package:flutter/services.dart';

class AdminLogsScreen extends StatefulWidget {
  const AdminLogsScreen({super.key});

  @override
  State<AdminLogsScreen> createState() => _AdminLogsScreenState();
}

class _AdminLogsScreenState extends State<AdminLogsScreen> {
  final _searchController = TextEditingController();
  int _logLimit = 100;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('User Activity Logs'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => setState(() {}),
          ),
        ],
      ),
      body: Column(
        children: [
          // Search Bar
          Padding(
            padding: const EdgeInsets.all(16.0),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search by Name, Email, or User ID...',
                prefixIcon: const Icon(Icons.search),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              ),
              onChanged: (value) => setState(() {}),
            ),
          ),

          // List
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: FirebaseFirestore.instance
                  .collection('user_logs')
                  .orderBy('timestamp', descending: true)
                  .limit(_logLimit)
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(child: Text('Error: ${snapshot.error}'));
                }

                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                final docs = snapshot.data?.docs ?? [];
                if (docs.isEmpty) {
                  return const Center(child: Text('No logs found.'));
                }

                // Group logs by User
                final groupedLogs = _groupLogsByUser(docs);

                // Filter groups based on search
                final filteredGroups = groupedLogs.entries.where((entry) {
                  final query = _searchController.text.toLowerCase();
                  if (query.isEmpty) return true;

                  final userLogs = entry.value;
                  if (userLogs.isEmpty) return false;
                  final firstLog = userLogs.first;

                  final name = (firstLog['userName'] ?? '')
                      .toString()
                      .toLowerCase();
                  final email = (firstLog['userEmail'] ?? '')
                      .toString()
                      .toLowerCase();
                  final uid = entry.key.toLowerCase();

                  return name.contains(query) ||
                      email.contains(query) ||
                      uid.contains(query);
                }).toList();

                if (filteredGroups.isEmpty) {
                  return const Center(
                    child: Text('No users found matching search.'),
                  );
                }

                return ListView.builder(
                  itemCount: filteredGroups.length + 1, // +1 for "Load More"
                  padding: const EdgeInsets.only(bottom: 20),
                  itemBuilder: (context, index) {
                    if (index == filteredGroups.length) {
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 20),
                        child: Center(
                          child: TextButton(
                            onPressed: () => setState(() => _logLimit += 100),
                            child: const Text('Load More Logs'),
                          ),
                        ),
                      );
                    }

                    final entry = filteredGroups[index];
                    return _UserLogCard(userId: entry.key, logs: entry.value);
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Map<String, List<Map<String, dynamic>>> _groupLogsByUser(
    List<QueryDocumentSnapshot> docs,
  ) {
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (var doc in docs) {
      final data = doc.data() as Map<String, dynamic>;
      final userId = data['userId']?.toString() ?? 'Anonymous';
      // Add ID for potential use
      data['docId'] = doc.id;

      if (!grouped.containsKey(userId)) {
        grouped[userId] = [];
      }
      grouped[userId]!.add(data);
    }
    return grouped;
  }
}

class _UserLogCard extends StatelessWidget {
  final String userId;
  final List<Map<String, dynamic>> logs;

  const _UserLogCard({required this.userId, required this.logs});

  @override
  Widget build(BuildContext context) {
    if (logs.isEmpty) return const SizedBox.shrink();

    // extract latest user info
    final latestLog = logs.first;
    final userName = latestLog['userName'] as String? ?? 'No Name';
    final userEmail = latestLog['userEmail'] as String? ?? 'No Email';
    final deviceInfo = latestLog['deviceInfo'] as String? ?? 'Unknown Device';
    final appVersion = latestLog['appVersion'] as String?;

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: ExpansionTile(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              userName,
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            if (userEmail != 'No Email')
              Text(
                userEmail,
                style: TextStyle(fontSize: 14, color: Colors.grey[700]),
              ),
          ],
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 8.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _InfoRow(icon: Icons.phone_android, text: deviceInfo),
              if (appVersion != null)
                _InfoRow(icon: Icons.info_outline, text: 'v$appVersion'),
              const SizedBox(height: 4),
              Row(
                children: [
                  Text(
                    '${logs.length} Activities',
                    style: TextStyle(
                      color: Theme.of(context).primaryColor,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const Spacer(),
                  // Copy ID button
                  IconButton(
                    icon: const Icon(Icons.copy, size: 16),
                    tooltip: 'Copy User ID',
                    constraints: const BoxConstraints(),
                    padding: EdgeInsets.zero,
                    onPressed: () {
                      Clipboard.setData(ClipboardData(text: userId));
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('User ID copied')),
                      );
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
        children: [_UserActivityTimeline(logs: logs)],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String text;

  const _InfoRow({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(
        children: [
          Icon(icon, size: 14, color: Colors.grey),
          const SizedBox(width: 4),
          Expanded(
            child: Text(
              text,
              style: TextStyle(fontSize: 12, color: Colors.grey[600]),
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}

class _UserActivityTimeline extends StatelessWidget {
  final List<Map<String, dynamic>> logs;

  const _UserActivityTimeline({required this.logs});

  @override
  Widget build(BuildContext context) {
    // Group by Date
    final groupedByDate = <String, List<Map<String, dynamic>>>{};
    for (var log in logs) {
      final timestamp = (log['timestamp'] as Timestamp?)?.toDate();
      if (timestamp == null) continue;

      final dateStr = DateFormat('MMM d, yyyy').format(timestamp);
      if (!groupedByDate.containsKey(dateStr)) {
        groupedByDate[dateStr] = [];
      }
      groupedByDate[dateStr]!.add(log);
    }

    return Container(
      color: Theme.of(context).brightness == Brightness.dark
          ? Colors.black12
          : Colors.grey[50],
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: groupedByDate.entries.map((entry) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Date Header
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8.0),
                child: Text(
                  entry.key,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).primaryColor,
                  ),
                ),
              ),
              // Logs for this date
              ...entry.value.map((log) => _ActivityItem(log: log)),
              const Divider(),
            ],
          );
        }).toList(),
      ),
    );
  }
}

class _ActivityItem extends StatelessWidget {
  final Map<String, dynamic> log;

  const _ActivityItem({required this.log});

  @override
  Widget build(BuildContext context) {
    final timestamp = (log['timestamp'] as Timestamp?)?.toDate();
    final timeStr = timestamp != null
        ? DateFormat('h:mm a').format(timestamp)
        : '--:--';

    // Enhance message with critical details
    final rawMessage = log['message'] ?? '';
    final type = log['type'] ?? 'info';
    final details = log['details'] as Map<String, dynamic>?;

    String message = rawMessage;
    if (type == 'userAction' && details?['screenName'] != null) {
      message = '$rawMessage: ${details!['screenName']}';
    } else if (type == 'feedback' && details?['category'] != null) {
      message = 'Feedback (${details!['category']}): $rawMessage';
    } else if (type == 'network' && details?['endpoint'] != null) {
      message = 'Network: ${details!['endpoint']} ($rawMessage)';
    }

    IconData icon;
    Color color;

    switch (type) {
      case 'error':
        icon = Icons.error;
        color = Colors.red;
        break;
      case 'userAction':
        icon = Icons.touch_app;
        color = Colors.blue;
        break;
      case 'performance':
        icon = Icons.speed;
        color = Colors.orange;
        break;
      case 'network':
        icon = Icons.cloud_off;
        color = Colors.purple;
        break;
      default:
        icon = Icons.info;
        color = Colors.grey;
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 60,
            child: Text(
              timeStr,
              style: const TextStyle(fontSize: 12, color: Colors.grey),
            ),
          ),
          Icon(icon, size: 16, color: color),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SelectableText(message, style: const TextStyle(fontSize: 13)),
                // Optional: Show details if it's an error
                if (type == 'error' && log['details'] != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      log['details'].toString(),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 10,
                        fontFamily: 'monospace',
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
