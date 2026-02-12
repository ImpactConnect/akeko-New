import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../services/community_service.dart';

class AddMemberSheet extends StatefulWidget {
  final String hubId;

  const AddMemberSheet({Key? key, required this.hubId}) : super(key: key);

  @override
  State<AddMemberSheet> createState() => _AddMemberSheetState();
}

class _AddMemberSheetState extends State<AddMemberSheet> {
  final CommunityService _communityService = CommunityService();
  final TextEditingController _searchController = TextEditingController();
  String _query = '';
  bool _isLoading = false;

  Future<void> _addMember(String userId, String userName) async {
    setState(() => _isLoading = true);
    try {
      await _communityService.addMemberToHub(widget.hubId, userId);
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Added $userName as Member')));
        // We don't necessarily pop, to allow adding multiple
        // But maybe we should for better UX? Let's keep it open for now
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Only search if query has at least 3 chars to avoid loading everyone
    final shouldSearch = _query.length >= 3;

    return Container(
      padding: const EdgeInsets.all(16),
      height: MediaQuery.of(context).size.height * 0.8,
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Add Member',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              ),
              IconButton(
                icon: const Icon(Icons.close),
                onPressed: () => Navigator.pop(context),
              ),
            ],
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _searchController,
            decoration: const InputDecoration(
              labelText: 'Search Users',
              prefixIcon: Icon(Icons.search),
              border: OutlineInputBorder(),
              hintText: 'Enter name or email (min 3 chars)',
            ),
            onChanged: (val) => setState(() => _query = val),
          ),
          const SizedBox(height: 16),
          Expanded(
            child: !shouldSearch
                ? Center(
                    child: Text(
                      'Type at least 3 characters to search',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  )
                : StreamBuilder<QuerySnapshot>(
                    stream: FirebaseFirestore.instance
                        .collection('users')
                        .limit(20) // Limit results
                        .snapshots(),
                    builder: (context, snapshot) {
                      if (snapshot.connectionState == ConnectionState.waiting) {
                        return const Center(child: CircularProgressIndicator());
                      }

                      if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                        return const Center(child: Text('No users found'));
                      }

                      // Client-side filtering because Firestore can't do partial text search easily without dedicated fields
                      // In production, use Algolia/Elasticsearch or exact match on email
                      final users = snapshot.data!.docs.where((doc) {
                        final data = doc.data() as Map<String, dynamic>;
                        final name = (data['fullName'] ?? '')
                            .toString()
                            .toLowerCase();
                        final email = (data['email'] ?? '')
                            .toString()
                            .toLowerCase();
                        final q = _query.toLowerCase();
                        return name.contains(q) || email.contains(q);
                      }).toList();

                      if (users.isEmpty) {
                        return const Center(
                          child: Text('No matching users found'),
                        );
                      }

                      return ListView.builder(
                        itemCount: users.length,
                        itemBuilder: (context, index) {
                          final doc = users[index];
                          final data = doc.data() as Map<String, dynamic>;
                          final userId = doc.id;
                          final name = data['fullName'] ?? 'Unknown';
                          final email = data['email'] ?? '';
                          // Maybe verify existing membership here?
                          // _communityService.isHubJoined(userId, widget.hubId) requires async check
                          // For simplicity, we just show "Add". If already added, service handles it (idempotent-ish)

                          return ListTile(
                            leading: CircleAvatar(
                              backgroundImage: data['photoUrl'] != null
                                  ? NetworkImage(data['photoUrl'])
                                  : null,
                              child: data['photoUrl'] == null
                                  ? Text(name.isNotEmpty ? name[0] : '?')
                                  : null,
                            ),
                            title: Text(name),
                            subtitle: Text(email),
                            trailing: ElevatedButton(
                              onPressed: _isLoading
                                  ? null
                                  : () => _addMember(userId, name),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: Theme.of(context).primaryColor,
                                foregroundColor: Colors.white,
                              ),
                              child: const Text('Add'),
                            ),
                          );
                        },
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
