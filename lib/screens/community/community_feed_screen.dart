import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../screens/home/post_detail_page.dart';
import '../../widgets/common/bottom_nav_global.dart';

class CommunityFeedScreen extends StatefulWidget {
  const CommunityFeedScreen({super.key});

  @override
  State<CommunityFeedScreen> createState() => _CommunityFeedScreenState();
}

class _CommunityFeedScreenState extends State<CommunityFeedScreen> {
  String? _userRole;
  String _selectedFilter = 'All';

  @override
  void initState() {
    super.initState();
    _fetchUserRole();
  }

  Future<void> _fetchUserRole() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();
      if (mounted) {
        setState(() {
          _userRole = doc.data()?['role'];
        });
      }
    }
  }

  Future<void> _startPost() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    final userData = await FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .get();

    if (!mounted) return;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) =>  _CreatePostSheet(
        userId: user.uid,
        userName: userData.data()?['firstName'] ?? 'User',
        userRole: userData.data()?['role'],
      ),
    );
  }

  Future<void> _toggleLike(DocumentReference ref) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    await FirebaseFirestore.instance.runTransaction((txn) async {
      final snapshot = await txn.get(ref);
      if (!snapshot.exists) return;

      final data = snapshot.data() as Map<String, dynamic>;
      final likedBy = List<String>.from(data['likedBy'] ?? []);
      final isLiked = likedBy.contains(user.uid);

      if (isLiked) {
        likedBy.remove(user.uid);
      } else {
        likedBy.add(user.uid);
      }

      txn.update(ref, {
        'likedBy': likedBy,
        'likeCount': likedBy.length,
      });
    });
  }

  Future<void> _toggleSave(DocumentReference ref) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    final savedRef = FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .collection('savedPosts')
        .doc(ref.id);

    final doc = await savedRef.get();
    if (doc.exists) {
      await savedRef.delete();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Post unsaved')),
        );
      }
    } else {
      await savedRef.set({'postRef': ref, 'savedAt': FieldValue.serverTimestamp()});
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Post saved!')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: const Text('Community'),
        actions: [
          if (_userRole == 'mentor')
            IconButton(
              icon: const Icon(Icons.add_circle_outline),
              onPressed: _startPost,
              tooltip: 'Create Post',
            ),
        ],
      ),
      body: Column(
        children: [
          // Filter chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                _FilterChip(
                  label: 'All',
                  isSelected: _selectedFilter == 'All',
                  onTap: () => setState(() => _selectedFilter = 'All'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Career',
                  isSelected: _selectedFilter == 'Career',
                  onTap: () => setState(() => _selectedFilter = 'Career'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Tech',
                  isSelected: _selectedFilter == 'Tech',
                  onTap: () => setState(() => _selectedFilter = 'Tech'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Study Tips',
                  isSelected: _selectedFilter == 'Study Tips',
                  onTap: () => setState(() => _selectedFilter = 'Study Tips'),
                ),
              ],
            ),
          ),
          // Posts list
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: _selectedFilter == 'All'
                  ? FirebaseFirestore.instance
                      .collection('posts')
                      .orderBy('createdAt', descending: true)
                      .snapshots()
                  : FirebaseFirestore.instance
                      .collection('posts')
                      .where('category', isEqualTo: _selectedFilter)
                      .orderBy('createdAt', descending: true)
                      .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(child: Text('Error: ${snapshot.error}'));
                }

                if (!snapshot.hasData) {
                  return const Center(child: CircularProgressIndicator());
                }

                final posts = snapshot.data!.docs;

                if (posts.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.forum_outlined,
                          size: 80,
                          color: Colors.grey[400],
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'No posts yet',
                          style: TextStyle(
                            fontSize: 18,
                            color: Colors.grey[600],
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Be the first to share something!',
                          style: TextStyle(
                            color: Colors.grey[500],
                          ),
                        ),
                      ],
                    ),
                  );
                }

                return ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: posts.length,
                  itemBuilder: (context, index) {
                    final doc = posts[index];
                    final data = doc.data() as Map<String, dynamic>;
                    
                    // Safely handle likedBy which might be Map or List
                    final likedByData = data['likedBy'];
                    List<String> likedBy;
                    if (likedByData is List) {
                      likedBy = List<String>.from(likedByData);
                    } else if (likedByData is Map) {
                      likedBy = (likedByData as Map).keys.cast<String>().toList();
                    } else {
                      likedBy = [];
                    }
                    
                    final isLiked = user != null && likedBy.contains(user.uid);

                    return _PostCard(
                      data: data,
                      postId: doc.id,
                      postRef: doc.reference,
                      isLiked: isLiked,
                      currentUserId: user?.uid,
                      onLike: () => _toggleLike(doc.reference),
                      onSave: () => _toggleSave(doc.reference),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
      floatingActionButton: _userRole == 'mentor'
          ? FloatingActionButton.extended(
              onPressed: _startPost,
              icon: const Icon(Icons.create),
              label: const Text('Create Post'),
            )
          : null,
      bottomNavigationBar: const BottomNavGlobal(currentIndex: 4),
    );
  }
}

class _FilterChip extends StatelessWidget {
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  const _FilterChip({
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        decoration: BoxDecoration(
          color: isSelected
              ? Theme.of(context).primaryColor
              : Colors.grey[200],
          borderRadius: BorderRadius.circular(20),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: isSelected ? Colors.white : Colors.grey[800],
            fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
          ),
        ),
      ),
    );
  }
}

class _PostCard extends StatelessWidget {
  final Map<String, dynamic> data;
  final String postId;
  final DocumentReference postRef;
  final bool isLiked;
  final String? currentUserId;
  final VoidCallback onLike;
  final VoidCallback onSave;

  const _PostCard({
    required this.data,
    required this.postId,
    required this.postRef,
    required this.isLiked,
    required this.currentUserId,
    required this.onLike,
    required this.onSave,
  });

  @override
  Widget build(BuildContext context) {
    final createdAt = (data['createdAt'] as Timestamp?)?.toDate();
    
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => const PostDetailPage(),
              settings: RouteSettings(arguments: postRef),
            ),
          );
        },
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Author info
              Row(
                children: [
                  CircleAvatar(
                    radius: 20,
                    backgroundColor: Theme.of(context).primaryColor,
                    child: Text(
                      (data['authorName'] ?? 'A')[0].toUpperCase(),
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              data['authorName'] ?? 'Anonymous',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 15,
                              ),
                            ),
                            if (data['authorRole'] == 'mentor') ...[
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF6B46C1),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: const Text(
                                  'MENTOR',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        if (createdAt != null)
                          Text(
                            timeago.format(createdAt),
                            style: TextStyle(
                              fontSize: 13,
                              color: Colors.grey[600],
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (currentUserId != null)
                    IconButton(
                      icon: const Icon(Icons.bookmark_border),
                      onPressed: onSave,
                      iconSize: 20,
                    ),
                ],
              ),
              const SizedBox(height: 12),
              // Post content
              Text(
                data['text'] ?? '',
                style: const TextStyle(fontSize: 15),
              ),
              const SizedBox(height: 12),
              // Category tag
              if (data['category'] != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.blue[50],
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '#${data['category']}',
                    style: TextStyle(
                      fontSize: 12,
                      color: Colors.blue[700],
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              const SizedBox(height: 12),
              const Divider(),
              // Actions
              Row(
                children: [
                  IconButton(
                    icon: Icon(
                      isLiked ? Icons.favorite : Icons.favorite_border,
                      color: isLiked ? Colors.red : null,
                    ),
                    onPressed: onLike,
                  ),
                  Text('${data['likeCount'] ?? 0}'),
                  const SizedBox(width: 16),
                  const Icon(Icons.comment_outlined),
                  const SizedBox(width: 4),
                  Text('${data['commentCount'] ?? 0}'),
                  const Spacer(),
                  IconButton(
                    icon: const Icon(Icons.share_outlined),
                    onPressed: () {
                      // TODO: Implement share
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CreatePostSheet extends StatefulWidget {
  final String userId;
  final String userName;
  final String? userRole;

  const _CreatePostSheet({
    required this.userId,
    required this.userName,
    this.userRole,
  });

  @override
  State<_CreatePostSheet> createState() => _CreatePostSheetState();
}

class _CreatePostSheetState extends State<_CreatePostSheet> {
  final _textController = TextEditingController();
  String? _selectedCategory;
  bool _isPosting = false;

  Future<void> _createPost() async {
    if (_textController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please write something')),
      );
      return;
    }

    setState(() => _isPosting = true);

    try {
      await FirebaseFirestore.instance.collection('posts').add({
        'text': _textController.text.trim(),
        'authorId': widget.userId,
        'authorName': widget.userName,
        'authorRole': widget.userRole,
        'category': _selectedCategory,
        'createdAt': FieldValue.serverTimestamp(),
        'likeCount': 0,
        'likedBy': [],
        'commentCount': 0,
      });

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Post created!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isPosting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: const BoxDecoration(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text(
                  'Create Post',
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _textController,
              maxLines: 6,
              decoration: const InputDecoration(
                hintText: 'Share your insights, tips, or experiences...',
                border: OutlineInputBorder(),
              ),
              autofocus: true,
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 8,
              children: [
                ChoiceChip(
                  label: const Text('Career'),
                  selected: _selectedCategory == 'Career',
                  onSelected: (selected) {
                    setState(() => _selectedCategory = selected ? 'Career' : null);
                  },
                ),
                ChoiceChip(
                  label: const Text('Tech'),
                  selected: _selectedCategory == 'Tech',
                  onSelected: (selected) {
                    setState(() => _selectedCategory = selected ? 'Tech' : null);
                  },
                ),
                ChoiceChip(
                  label: const Text('Study Tips'),
                  selected: _selectedCategory == 'Study Tips',
                  onSelected: (selected) {
                    setState(() => _selectedCategory = selected ? 'Study Tips' : null);
                  },
                ),
              ],
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _isPosting ? null : _createPost,
                style: ElevatedButton.styleFrom(
                  padding: const EdgeInsets.all(16),
                ),
                child: _isPosting
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Post'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
