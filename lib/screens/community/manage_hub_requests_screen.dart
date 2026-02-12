import 'package:flutter/material.dart';
import '../../services/community_service.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class ManageHubRequestsScreen extends StatefulWidget {
  final String hubId;
  final String hubName;

  const ManageHubRequestsScreen({
    Key? key,
    required this.hubId,
    required this.hubName,
  }) : super(key: key);

  @override
  State<ManageHubRequestsScreen> createState() =>
      _ManageHubRequestsScreenState();
}

class _ManageHubRequestsScreenState extends State<ManageHubRequestsScreen> {
  final CommunityService _communityService = CommunityService();

  Future<void> _approve(String userId) async {
    try {
      await _communityService.approveJoinRequest(widget.hubId, userId);
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Request approved')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    }
  }

  Future<void> _reject(String userId) async {
    try {
      await _communityService.rejectJoinRequest(widget.hubId, userId);
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Request rejected')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Manage Requests: ${widget.hubName}')),
      body: StreamBuilder<QuerySnapshot>(
        stream: _communityService.getJoinRequestsStream(widget.hubId),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
            return const Center(child: Text('No pending requests'));
          }

          return ListView.builder(
            itemCount: snapshot.data!.docs.length,
            itemBuilder: (context, index) {
              final doc = snapshot.data!.docs[index];
              final userId = doc.id;
              // We need to fetch user details (name, email)
              // Ideally we store this in the request, but for now fetch it
              return FutureBuilder<DocumentSnapshot>(
                future: FirebaseFirestore.instance
                    .collection('users')
                    .doc(userId)
                    .get(),
                builder: (context, userSnapshot) {
                  if (!userSnapshot.hasData) return const SizedBox();

                  final userData =
                      userSnapshot.data!.data() as Map<String, dynamic>?;
                  final name = userData?['fullName'] ?? 'Unknown User';
                  final email = userData?['email'] ?? 'No email';

                  return ListTile(
                    leading: CircleAvatar(
                      child: Text(name.isNotEmpty ? name[0] : '?'),
                    ),
                    title: Text(name),
                    subtitle: Text(email),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          icon: const Icon(Icons.check, color: Colors.green),
                          onPressed: () => _approve(userId),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close, color: Colors.red),
                          onPressed: () => _reject(userId),
                        ),
                      ],
                    ),
                  );
                },
              );
            },
          );
        },
      ),
    );
  }
}
