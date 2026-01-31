import 'package:flutter/material.dart';
import '../../models/community_hub_model.dart';
import '../../services/community_service.dart';

class AdminHubMembersScreen extends StatefulWidget {
  final CommunityHub hub;
  const AdminHubMembersScreen({super.key, required this.hub});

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

  // Note: Adding a member by email is complex because we need to query users by email.
  // For now, we will focus on listing and removing. Adding can be done by user joining.

  @override
  Widget build(BuildContext context) {
    final filteredMembers = _members.where((m) {
      final name = m['fullName'].toString().toLowerCase();
      final email = m['email'].toString().toLowerCase();
      final query = _searchQuery.toLowerCase();
      return name.contains(query) || email.contains(query);
    }).toList();

    return Scaffold(
      appBar: AppBar(title: Text('Members: ${widget.hub.name}')),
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
                      return ListTile(
                        leading: CircleAvatar(
                          backgroundImage: member['photoUrl'] != null
                              ? NetworkImage(member['photoUrl'])
                              : null,
                          child: member['photoUrl'] == null
                              ? Text(member['fullName'][0].toUpperCase())
                              : null,
                        ),
                        title: Text(member['fullName']),
                        subtitle: Text(member['email']),
                        trailing: IconButton(
                          icon: const Icon(Icons.delete, color: Colors.grey),
                          onPressed: () => _removeMember(
                            member['userId'],
                            member['fullName'],
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
