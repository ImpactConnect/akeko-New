import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../services/community_service.dart';

class AdminAssignMentorSheet extends StatefulWidget {
  final String hubId;

  const AdminAssignMentorSheet({Key? key, required this.hubId})
    : super(key: key);

  @override
  State<AdminAssignMentorSheet> createState() => _AdminAssignMentorSheetState();
}

class _AdminAssignMentorSheetState extends State<AdminAssignMentorSheet> {
  final CommunityService _communityService = CommunityService();
  final TextEditingController _searchController = TextEditingController();
  late final Stream<QuerySnapshot> _mentorsStream;
  String _query = '';
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    _mentorsStream = FirebaseFirestore.instance
        .collection('users')
        .where('role', whereIn: ['mentor', 'tutor'])
        .limit(100)
        .snapshots();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _assignMentor(String userId, String userName) async {
    setState(() => _isLoading = true);
    try {
      await _communityService.assignMentorToHub(widget.hubId, userId);
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Assigned $userName as Mentor')));
        Navigator.pop(context, true); // Return success
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
        setState(() => _isLoading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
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
                'Assign Mentor',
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
              labelText: 'Search Mentors',
              prefixIcon: Icon(Icons.search),
              border: OutlineInputBorder(),
              hintText: 'Name or Email',
            ),
            onChanged: (val) => setState(() => _query = val),
          ),
          const SizedBox(height: 16),
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: _mentorsStream,
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(
                    child: Text(
                      'Failed to load mentors: ${snapshot.error}',
                      style: const TextStyle(color: Colors.red),
                    ),
                  );
                }
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                  return const Center(child: Text('No mentors found'));
                }

                final mentors = snapshot.data!.docs.where((doc) {
                  if (_query.isEmpty) return true;
                  final data = doc.data() as Map<String, dynamic>;
                  final name = (data['fullName'] ?? '')
                      .toString()
                      .toLowerCase();
                  final email = (data['email'] ?? '').toString().toLowerCase();
                  final q = _query.toLowerCase();
                  return name.contains(q) || email.contains(q);
                }).toList();

                return ListView.builder(
                  itemCount: mentors.length,
                  itemBuilder: (context, index) {
                    final doc = mentors[index];
                    final data = doc.data() as Map<String, dynamic>;
                    final userId = doc.id;
                    final name = data['fullName'] ?? 'Unknown';
                    final email = data['email'] ?? '';
                    final expertise =
                        (data['expertise'] as List<dynamic>?)?.join(', ') ?? '';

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
                      subtitle: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(email),
                          if (expertise.isNotEmpty)
                            Text(
                              expertise,
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.grey[600],
                              ),
                            ),
                        ],
                      ),
                      trailing: ElevatedButton(
                        onPressed: _isLoading
                            ? null
                            : () => _assignMentor(userId, name),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Theme.of(context).primaryColor,
                          foregroundColor: Colors.white,
                        ),
                        child: const Text('Assign'),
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
