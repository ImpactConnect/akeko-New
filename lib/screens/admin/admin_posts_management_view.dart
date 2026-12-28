import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';

class AdminPostsManagementView extends StatefulWidget {
  const AdminPostsManagementView({super.key});

  @override
  State<AdminPostsManagementView> createState() => _AdminPostsManagementViewState();
}

class _AdminPostsManagementViewState extends State<AdminPostsManagementView> {
  final _db = FirebaseFirestore.instance;
  String? _selectedHubId;
  List<Map<String, dynamic>> _hubs = [];
  bool _loadingHubs = true;
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _loadHubs();
  }

  Future<void> _loadHubs() async {
    try {
      final snapshot = await _db.collection('communityHubs').get();
      if (mounted) {
        setState(() {
          // Add "General Community" as first option
          _hubs = [
            {'id': '__general__', 'name': 'General Community (All Posts)'}
          ];
          _hubs.addAll(snapshot.docs.map((doc) => {'id': doc.id, ...doc.data()}).toList());
          _loadingHubs = false;
          _selectedHubId = '__general__'; // Default to general community
        });
      }
    } catch (e) {
      debugPrint('[AdminPosts] Error loading hubs: $e');
      if (mounted) {
        setState(() => _loadingHubs = false);
      }
    }
  }

  Future<void> _togglePinPost(String postId, bool currentlyPinned) async {
    if (_selectedHubId == null) return;
    try {
      final ref = _selectedHubId == '__general__'
          ? _db.collection('posts').doc(postId)
          : _db
              .collection('communityHubs')
              .doc(_selectedHubId)
              .collection('posts')
              .doc(postId);
      await ref.update({'isPinned': !currentlyPinned});
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(currentlyPinned ? 'Post unpinned' : 'Post pinned to top'),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to update pin: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _deletePost(String postId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Post'),
        content: const Text('Are you sure you want to delete this post? This action cannot be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true && _selectedHubId != null) {
      try {
        if (_selectedHubId == '__general__') {
          // Delete from general posts collection
          await _db.collection('posts').doc(postId).delete();
        } else {
          // Delete from hub posts subcollection
          await _db
              .collection('communityHubs')
              .doc(_selectedHubId)
              .collection('posts')
              .doc(postId)
              .delete();
        }

        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Post deleted successfully')),
          );
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error deleting post: $e'), backgroundColor: Colors.red),
          );
        }
      }
    }
  }

  void _showPostDetails(Map<String, dynamic> post) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(post['articleTitle'] ?? post['text'] ?? 'Post Details'),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (post['imageUrl'] != null) ...[
                Image.network(
                  post['imageUrl'],
                  height: 200,
                  width: double.infinity,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => const Icon(Icons.broken_image, size: 100),
                ),
                const SizedBox(height: 16),
              ],
              const Text(
                'Content:',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              Text(post['text']?.toString() ?? 'No content'),
              const SizedBox(height: 16),
              Text(
                'Author: ${post['authorName'] ?? post['userName'] ?? 'Unknown'}',
                style: TextStyle(color: Colors.grey.shade700),
              ),
              Text(
                'Posted: ${_formatTimestamp(post['createdAt'])}',
                style: TextStyle(color: Colors.grey.shade700),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.thumb_up, size: 16, color: Colors.grey.shade600),
                  const SizedBox(width: 4),
                  Text('${post['likeCount'] ?? post['likes']?.length ?? 0}'),
                  const SizedBox(width: 16),
                  Icon(Icons.comment, size: 16, color: Colors.grey.shade600),
                  const SizedBox(width: 4),
                  Text('${post['commentCount'] ?? post['comments']?.length ?? 0}'),
                ],
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(ctx);
              _deletePost(post['id']);
            },
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
  }

  String _formatTimestamp(dynamic timestamp) {
    if (timestamp == null) return 'Unknown';
    try {
      final date = (timestamp as Timestamp).toDate();
      return DateFormat('MMM d, y h:mm a').format(date);
    } catch (e) {
      return 'Unknown';
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loadingHubs) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_hubs.isEmpty) {
      return const Center(
        child: Text('No hubs available. Create a hub first.'),
      );
    }

    return Column(
      children: [
        // Hub selector & Search
        Container(
          padding: const EdgeInsets.all(16),
          color: Theme.of(context).colorScheme.surfaceContainerLowest,
          child: Row(
            children: [
              const Text('Select Hub:', style: TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(width: 12),
              Expanded(
                flex: 2,
                child: DropdownButton<String>(
                  value: _selectedHubId,
                  isExpanded: true,
                  items: _hubs.map<DropdownMenuItem<String>>((hub) {
                    return DropdownMenuItem<String>(
                      value: hub['id'] as String,
                      child: Text(hub['name'] ?? 'Unnamed Hub'),
                    );
                  }).toList(),
                  onChanged: (value) {
                    setState(() => _selectedHubId = value);
                  },
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                flex: 2,
                child: TextField(
                  decoration: const InputDecoration(
                    hintText: 'Search posts or author...',
                    prefixIcon: Icon(Icons.search, size: 18),
                    isDense: true,
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                ),
              ),
            ],
          ),
        ),

        // Posts list
        Expanded(
          child: _selectedHubId == null
              ? const Center(child: Text('Select a hub to view posts'))
              : StreamBuilder<QuerySnapshot>(
                  stream: _selectedHubId == '__general__'
                      ? _db
                          .collection('posts')
                          .orderBy('createdAt', descending: true)
                          .limit(100)
                          .snapshots()
                      : _db
                          .collection('communityHubs')
                          .doc(_selectedHubId)
                          .collection('posts')
                          .orderBy('createdAt', descending: true)
                          .limit(100)
                          .snapshots(),
                  builder: (context, snapshot) {
                    if (snapshot.hasError) {
                      return Center(child: Text('Error: ${snapshot.error}'));
                    }

                    if (snapshot.connectionState == ConnectionState.waiting) {
                      return const Center(child: CircularProgressIndicator());
                    }

                    final posts = (snapshot.data?.docs ?? []).where((doc) {
                      if (_searchQuery.isEmpty) return true;
                      final p = doc.data() as Map<String, dynamic>;
                      final text = (p['text'] ?? '').toString().toLowerCase();
                      final title = (p['articleTitle'] ?? '').toString().toLowerCase();
                      final author = (p['authorName'] ?? p['userName'] ?? '').toString().toLowerCase();
                      return text.contains(_searchQuery) ||
                          title.contains(_searchQuery) ||
                          author.contains(_searchQuery);
                    }).toList();

                    if (posts.isEmpty) {
                      return Center(
                        child: Text(_selectedHubId == '__general__' 
                            ? 'No general community posts yet'
                            : 'No posts in this hub yet'),
                      );
                    }

                    return ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: posts.length,
                      itemBuilder: (context, index) {
                        final doc = posts[index];
                        final post = {'id': doc.id, ...doc.data() as Map<String, dynamic>};

                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          child: ListTile(
                            leading: post['imageUrl'] != null
                                ? ClipRRect(
                                    borderRadius: BorderRadius.circular(8),
                                    child: Image.network(
                                      post['imageUrl'],
                                      width: 60,
                                      height: 60,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) => const Icon(Icons.broken_image),
                                    ),
                                  )
                                : const CircleAvatar(
                                    child: Icon(Icons.article),
                                  ),
                            title: Text(
                              (post['articleTitle'] ?? post['text']?.toString() ?? 'Untitled Post').split('\n').first,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.bold),
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  post['text']?.toString() ?? '',
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'By ${post['authorName'] ?? post['userName'] ?? 'Unknown'} • ${_formatTimestamp(post['createdAt'])}',
                                  style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                ),
                                const SizedBox(height: 4),
                                Row(
                                  children: [
                                    Icon(Icons.thumb_up, size: 14, color: Colors.grey.shade600),
                                    const SizedBox(width: 4),
                                    Text('${post['likeCount'] ?? post['likes']?.length ?? 0}', style: const TextStyle(fontSize: 12)),
                                    const SizedBox(width: 12),
                                    Icon(Icons.comment, size: 14, color: Colors.grey.shade600),
                                    const SizedBox(width: 4),
                                    Text('${post['commentCount'] ?? post['comments']?.length ?? 0}', style: const TextStyle(fontSize: 12)),
                                  ],
                                ),
                              ],
                            ),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                IconButton(
                                  icon: Icon(
                                    post['isPinned'] == true
                                        ? Icons.push_pin
                                        : Icons.push_pin_outlined,
                                    color: post['isPinned'] == true ? Colors.amber.shade800 : Colors.grey,
                                  ),
                                  tooltip: post['isPinned'] == true ? 'Unpin Post' : 'Pin Post',
                                  onPressed: () => _togglePinPost(post['id'], post['isPinned'] == true),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.visibility, color: Colors.blue),
                                  tooltip: 'View Details',
                                  onPressed: () => _showPostDetails(post),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete, color: Colors.red),
                                  tooltip: 'Delete',
                                  onPressed: () => _deletePost(post['id']),
                                ),
                              ],
                            ),
                            isThreeLine: true,
                          ),
                        );
                      },
                    );
                  },
                ),
        ),
      ],
    );
  }
}
