import 'package:flutter/material.dart';
import '../../models/community_hub_model.dart';
import '../../services/community_service.dart';
import '../../widgets/community/add_member_sheet.dart';
import 'admin_assign_mentor_sheet.dart';

class AdminHubMembersScreen extends StatefulWidget {
  final CommunityHub hub;
  final bool readOnly;

  const AdminHubMembersScreen({
    super.key,
    required this.hub,
    this.readOnly = false,
  });

  @override
  State<AdminHubMembersScreen> createState() => _AdminHubMembersScreenState();
}

class _AdminHubMembersScreenState extends State<AdminHubMembersScreen> {
  final CommunityService _communityService = CommunityService();
  bool _isLoading = true;
  List<Map<String, dynamic>> _members = [];
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _loadMembers();
  }

  Future<void> _loadMembers() async {
    setState(() => _isLoading = true);
    try {
      final members = await _communityService.getHubMembers(widget.hub.id);
      if (mounted) {
        setState(() {
          _members = members;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error loading members: $e')));
      }
    }
  }

  Future<void> _removeMember(String userId, String userName) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Remove Member'),
        content: Text(
          'Are you sure you want to remove "$userName" from the hub?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      setState(() => _isLoading = true);
      try {
        await _communityService.removeMember(widget.hub.id, userId);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Member removed successfully')),
          );
          _loadMembers();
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
  }

  @override
  Widget build(BuildContext context) {
    final filteredMembers = _members.where((m) {
      final name = m['fullName'].toString().toLowerCase();
      final email = m['email'].toString().toLowerCase();
      final query = _searchQuery.toLowerCase();
      return name.contains(query) || email.contains(query);
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text('Members: ${widget.hub.name}'),
        actions: [
          if (!widget.readOnly)
            IconButton(
              icon: const Icon(Icons.school),
              tooltip: 'Assign Mentor',
              onPressed: () {
                showModalBottomSheet(
                  context: context,
                  isScrollControlled: true,
                  backgroundColor: Colors.transparent,
                  builder: (context) =>
                      AdminAssignMentorSheet(hubId: widget.hub.id),
                ).then((result) {
                  if (result == true) {
                    _loadMembers();
                  }
                });
              },
            ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              decoration: const InputDecoration(
                labelText: 'Search Members',
                prefixIcon: Icon(Icons.search),
                border: OutlineInputBorder(),
              ),
              onChanged: (val) => setState(() => _searchQuery = val),
            ),
          ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : filteredMembers.isEmpty
                ? const Center(child: Text('No members found'))
                : ListView.builder(
                    itemCount: filteredMembers.length,
                    itemBuilder: (context, index) {
                      final member = filteredMembers[index];
                      final fullName = (member['fullName'] ?? 'Member').toString().trim();
                      final initial = fullName.isNotEmpty ? fullName[0].toUpperCase() : '?';
                      final email = (member['email'] ?? '').toString();
                      return ListTile(
                        leading: CircleAvatar(
                          backgroundImage: member['photoUrl'] != null &&
                                  member['photoUrl'].toString().isNotEmpty
                              ? NetworkImage(member['photoUrl'].toString())
                              : null,
                          child: member['photoUrl'] == null ||
                                  member['photoUrl'].toString().isEmpty
                              ? Text(initial)
                              : null,
                        ),
                        title: Text(fullName.isNotEmpty ? fullName : 'Unnamed Member'),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(email),
                            if (member['role'] != null &&
                                member['role'] != 'member')
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: member['role'] == 'admin'
                                        ? Colors.red.withOpacity(0.1)
                                        : member['role'] == 'mentor'
                                        ? Colors.purple.withOpacity(0.1)
                                        : Colors.blue.withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                      color: member['role'] == 'admin'
                                          ? Colors.red
                                          : member['role'] == 'mentor'
                                          ? Colors.purple
                                          : Colors.blue,
                                      width: 1,
                                    ),
                                  ),
                                  child: Text(
                                    member['role'].toUpperCase(),
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: member['role'] == 'admin'
                                          ? Colors.red
                                          : member['role'] == 'mentor'
                                          ? Colors.purple
                                          : Colors.blue,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                        trailing: !widget.readOnly
                            ? IconButton(
                                icon: const Icon(
                                  Icons.delete,
                                  color: Colors.grey,
                                ),
                                onPressed: () => _removeMember(
                                  member['userId'],
                                  member['fullName'],
                                ),
                              )
                            : null,
                      );
                    },
                  ),
          ),
        ],
      ),

      floatingActionButton: !widget.readOnly
          ? FloatingActionButton.extended(
              onPressed: () {
                showModalBottomSheet(
                  context: context,
                  isScrollControlled: true,
                  backgroundColor: Colors.transparent,
                  builder: (context) => AddMemberSheet(hubId: widget.hub.id),
                ).then((result) {
                  _loadMembers(); // Refresh list always on close/success
                });
              },
              icon: const Icon(Icons.person_add),
              label: const Text('Add Member'),
            )
          : null,
    );
  }
}
