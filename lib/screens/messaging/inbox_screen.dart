import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:timeago/timeago.dart' as timeago;

class InboxScreen extends StatelessWidget {
  const InboxScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final currentUserId = FirebaseAuth.instance.currentUser?.uid;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    if (currentUserId == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Inbox')),
        body: const Center(child: Text('Please sign in to view messages')),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Messages'),
        elevation: 0,
      ),
      body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance
            .collection('conversations')
            .where('participants', arrayContains: currentUserId)
            .orderBy('lastMessageAt', descending: true)
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          final conversations = snapshot.data?.docs ?? [];

          if (conversations.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.inbox_outlined, size: 80, color: Colors.grey[400]),
                  const SizedBox(height: 16),
                  Text(
                    'No messages yet',
                    style: TextStyle(fontSize: 18, color: Colors.grey[600], fontWeight: FontWeight.w500),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Start a conversation from someone\'s profile',
                    style: TextStyle(fontSize: 14, color: Colors.grey[500]),
                  ),
                ],
              ),
            );
          }

          return ListView.builder(
            itemCount: conversations.length,
            itemBuilder: (context, index) {
              final conv = conversations[index].data();
              final participants = List<String>.from(conv['participants'] ?? []);
              final otherUserId = participants.firstWhere(
                (id) => id != currentUserId,
                orElse: () => '',
              );
              
              final participantNames = conv['participantNames'] as Map<String, dynamic>? ?? {};
              final otherUserName = participantNames[otherUserId]?.toString() ?? 'User';
              final initial = otherUserName.isNotEmpty ? otherUserName[0].toUpperCase() : 'U';
              
              final lastMessage = conv['lastMessage'] as String? ?? '';
              final lastMessageAt = (conv['lastMessageAt'] as Timestamp?)?.toDate();
              final unreadCount = (conv['unreadCount'] as Map<String, dynamic>?)?[currentUserId] ?? 0;

              return ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                leading: Stack(
                  children: [
                    CircleAvatar(
                      radius: 28,
                      backgroundColor: Theme.of(context).primaryColor.withOpacity(0.2),
                      child: Text(
                        initial,
                        style: TextStyle(
                          color: Theme.of(context).primaryColor,
                          fontWeight: FontWeight.bold,
                          fontSize: 18,
                        ),
                      ),
                    ),
                    if (unreadCount > 0)
                      Positioned(
                        right: 0,
                        top: 0,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: const BoxDecoration(
                            color: Colors.red,
                            shape: BoxShape.circle,
                          ),
                          child: Text(
                            unreadCount > 9 ? '9+' : '$unreadCount',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                title: Text(
                  otherUserName,
                  style: TextStyle(
                    fontWeight: unreadCount > 0 ? FontWeight.bold : FontWeight.w500,
                    fontSize: 16,
                  ),
                ),
                subtitle: Text(
                  lastMessage.isNotEmpty ? lastMessage : 'No messages yet',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: unreadCount > 0 
                        ? (isDark ? Colors.white70 : Colors.black87)
                        : Colors.grey[600],
                    fontWeight: unreadCount > 0 ? FontWeight.w500 : FontWeight.normal,
                  ),
                ),
                trailing: lastMessageAt != null
                    ? Text(
                        timeago.format(lastMessageAt, locale: 'en_short'),
                        style: TextStyle(
                          fontSize: 12,
                          color: unreadCount > 0 ? Theme.of(context).primaryColor : Colors.grey[500],
                          fontWeight: unreadCount > 0 ? FontWeight.w600 : FontWeight.normal,
                        ),
                      )
                    : null,
                onTap: () async {
                  // Mark as read
                  await FirebaseFirestore.instance
                      .collection('conversations')
                      .doc(conversations[index].id)
                      .update({'unreadCount.$currentUserId': 0});
                  
                  if (context.mounted) {
                    Navigator.pushNamed(
                      context,
                      '/dm/chat',
                      arguments: {
                        'otherUserId': otherUserId,
                        'otherUserName': otherUserName,
                      },
                    );
                  }
                },
              );
            },
          );
        },
      ),
    );
  }
}
