import 'package:flutter/material.dart';
import '../../models/community_hub_model.dart';
import '../../services/community_service.dart';
import 'admin_hub_members_screen.dart';
import '../community/hub_detail_screen.dart';
import 'admin_posts_management_view.dart';

class AdminHubsScreen extends StatefulWidget {
  const AdminHubsScreen({super.key});

  @override
  State<AdminHubsScreen> createState() => _AdminHubsScreenState();
}

class _AdminHubsScreenState extends State<AdminHubsScreen> with SingleTickerProviderStateMixin {
  final CommunityService _communityService = CommunityService();
  bool _isLoading = true;
  List<CommunityHub> _hubs = [];
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadHubs();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadHubs() async {
    setState(() => _isLoading = true);
    try {
      final hubs = await _communityService.getHubs();
      if (mounted) {
        setState(() {
          _hubs = hubs;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error loading hubs: $e')));
      }
    }
  }

  void _showHubDialog([CommunityHub? hub]) {
    final isEditing = hub != null;
    final nameController = TextEditingController(text: hub?.name);
    final descController = TextEditingController(text: hub?.description);
    final iconController = TextEditingController(text: hub?.iconUrl);
    final coverController = TextEditingController(text: hub?.coverImageUrl);
    final topicsController = TextEditingController(
      text: hub?.topics.join(', '),
    );
    final formKey = GlobalKey<FormState>();

    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(isEditing ? 'Edit Hub' : 'Create Hub'),
        content: SingleChildScrollView(
          child: Form(
            key: formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextFormField(
                  controller: nameController,
                  decoration: const InputDecoration(labelText: 'Name'),
                  validator: (v) => v!.isEmpty ? 'Required' : null,
                ),
                TextFormField(
                  controller: descController,
                  decoration: const InputDecoration(labelText: 'Description'),
                  validator: (v) => v!.isEmpty ? 'Required' : null,
                  maxLines: 2,
                ),
                TextFormField(
                  controller: iconController,
                  decoration: const InputDecoration(labelText: 'Icon URL'),
                  validator: (v) => v!.isEmpty ? 'Required' : null,
                ),
                TextFormField(
                  controller: coverController,
                  decoration: const InputDecoration(
                    labelText: 'Cover Image URL',
                  ),
                  validator: (v) => v!.isEmpty ? 'Required' : null,
                ),
                TextFormField(
                  controller: topicsController,
                  decoration: const InputDecoration(
                    labelText: 'Topics (comma separated)',
                  ),
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () async {
              if (!formKey.currentState!.validate()) return;

              Navigator.pop(context);
              setState(() => _isLoading = true);

              final topics = topicsController.text
                  .split(',')
                  .map((e) => e.trim())
                  .where((e) => e.isNotEmpty)
                  .toList();

              try {
                if (isEditing) {
                  await _communityService.updateHub(
                    hubId: hub.id,
                    name: nameController.text,
                    description: descController.text,
                    iconUrl: iconController.text,
                    coverImageUrl: coverController.text,
                    topics: topics,
                  );
                } else {
                  await _communityService.createHub(
                    name: nameController.text,
                    description: descController.text,
                    iconUrl: iconController.text,
                    coverImageUrl: coverController.text,
                    topics: topics,
                  );
                }
                _loadHubs(); // Reload list
              } catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(
                    context,
                  ).showSnackBar(SnackBar(content: Text('Error: $e')));
                  setState(() => _isLoading = false);
                }
              }
            },
            child: Text(isEditing ? 'Save' : 'Create'),
          ),
        ],
      ),
    );
  }

  Future<void> _deleteHub(CommunityHub hub) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Hub'),
        content: Text('Are you sure you want to delete "${hub.name}"?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      setState(() => _isLoading = true);
      try {
        await _communityService.deleteHub(hub.id);
        _loadHubs();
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
    return Scaffold(
      appBar: AppBar(
        title: const Text('Community Management'),
        automaticallyImplyLeading: false,
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Hubs', icon: Icon(Icons.group_work)),
            Tab(text: 'Posts', icon: Icon(Icons.article)),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildHubsTab(),
          _buildPostsTab(),
        ],
      ),
      floatingActionButton: _tabController.index == 0
          ? FloatingActionButton(
              onPressed: () => _showHubDialog(),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  Widget _buildHubsTab() {
    if (_isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _hubs.length,
      itemBuilder: (context, index) {
        final hub = _hubs[index];
        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: ListTile(
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => HubDetailScreen(hub: hub)),
              );
            },
            leading: CircleAvatar(
              backgroundImage: NetworkImage(hub.iconUrl),
              onBackgroundImageError: (_, __) => const Icon(Icons.error),
            ),
            title: Text(
              hub.name,
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            subtitle: Text(
              '${hub.memberCount} members • ${hub.topics.length} topics',
            ),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton(
                  icon: const Icon(Icons.people, color: Colors.blue),
                  tooltip: 'Manage Members',
                  onPressed: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => AdminHubMembersScreen(hub: hub),
                      ),
                    );
                  },
                ),
                IconButton(
                  icon: const Icon(Icons.edit, color: Colors.orange),
                  tooltip: 'Edit',
                  onPressed: () => _showHubDialog(hub),
                ),
                IconButton(
                  icon: const Icon(Icons.delete, color: Colors.red),
                  tooltip: 'Delete',
                  onPressed: () => _deleteHub(hub),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildPostsTab() {
    return const AdminPostsManagementView();
  }
}
