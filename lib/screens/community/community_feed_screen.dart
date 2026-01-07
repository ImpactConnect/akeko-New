import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../screens/home/post_detail_page.dart';
import '../../widgets/common/bottom_nav_global.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../widgets/appbar_global.dart';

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

    // Build proper display name from fullName
    final data = userData.data();
    final fullName = (data?['fullName'] ?? '').toString().trim();
    String displayName;
    
    if (fullName.isNotEmpty) {
      // If more than 2 words, use only first 2
      final nameParts = fullName.split(' ');
      if (nameParts.length > 2) {
        displayName = '${nameParts[0]} ${nameParts[1]}';
      } else {
        displayName = fullName;
      }
    } else if (user.displayName != null && user.displayName!.isNotEmpty) {
      displayName = user.displayName!;
    } else if (user.email != null && user.email!.isNotEmpty) {
      displayName = user.email!.split('@').first;
    } else {
      displayName = 'User';
    }

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) => _CreatePostSheet(
        userId: user.uid,
        userName: displayName,
        userRole: data?['role'],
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
    
    return GradientScaffold(
      appBar: const AppbarGlobal(),
      body: Column(
        children: [
          // "What's on your mind?" Input Section
          _buildCreatePostInput(),
          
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
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Mentorship',
                  isSelected: _selectedFilter == 'Mentorship',
                  onTap: () => setState(() => _selectedFilter = 'Mentorship'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Motivation',
                  isSelected: _selectedFilter == 'Motivation',
                  onTap: () => setState(() => _selectedFilter = 'Motivation'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Events',
                  isSelected: _selectedFilter == 'Events',
                  onTap: () => setState(() => _selectedFilter = 'Events'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Opportunities',
                  isSelected: _selectedFilter == 'Opportunities',
                  onTap: () => setState(() => _selectedFilter = 'Opportunities'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'General',
                  isSelected: _selectedFilter == 'General',
                  onTap: () => setState(() => _selectedFilter = 'General'),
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
                  padding: const EdgeInsets.symmetric(horizontal: 16),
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

  Widget _buildCreatePostInput() {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return const SizedBox.shrink();

    return StreamBuilder<DocumentSnapshot>(
      stream: FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .snapshots(),
      builder: (context, snapshot) {
        final userData = snapshot.data?.data() as Map<String, dynamic>?;
        final photoUrl = userData?['photoUrl'] as String?;
        final fullName = (userData?['fullName'] ?? '').toString().trim();
        final initial = fullName.isNotEmpty ? fullName[0].toUpperCase() : 'U';
        
        final isDark = Theme.of(context).brightness == Brightness.dark;
        final cardColor = Theme.of(context).cardColor;
        final borderColor = isDark ? Colors.grey.shade700 : Colors.grey.shade400;
        final textColor = isDark ? Colors.grey.shade300 : Colors.grey.shade600;
        final dividerColor = isDark ? Colors.grey.shade800 : Colors.grey.shade200;
        final avatarBgColor = isDark ? Colors.grey.shade800 : Colors.grey.shade200;
        final avatarTextColor = isDark ? Colors.grey.shade300 : Colors.grey.shade700;

        return Container(
          color: cardColor,
          child: Column(
            children: [
              // Top row with avatar and input
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
                child: Row(
                  children: [
                    // Avatar with green border
                    Container(
                      padding: const EdgeInsets.all(2),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.green, width: 2),
                      ),
                      child: CircleAvatar(
                        radius: 22,
                        backgroundColor: avatarBgColor,
                        backgroundImage: photoUrl != null ? NetworkImage(photoUrl) : null,
                        child: photoUrl == null
                            ? Text(
                                initial,
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  color: avatarTextColor,
                                  fontSize: 16,
                                ),
                              )
                            : null,
                      ),
                    ),
                    const SizedBox(width: 12),
                    // Input field
                    Expanded(
                      child: GestureDetector(
                        onTap: _startPost,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(24),
                            border: Border.all(color: borderColor),
                          ),
                          child: Text(
                            'Start a post',
                            style: TextStyle(
                              color: textColor,
                              fontSize: 15,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              
              // Divider
              Divider(height: 1, color: dividerColor),
              
              // Action buttons row
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    _PostActionButton(
                      icon: Icons.videocam,
                      label: 'Video',
                      color: Colors.green,
                      onTap: () => _startPostWithType('video'),
                    ),
                    _PostActionButton(
                      icon: Icons.photo,
                      label: 'Photo',
                      color: Colors.blue,
                      onTap: () => _startPostWithType('image'),
                    ),
                    _PostActionButton(
                      icon: Icons.article,
                      label: 'Write article',
                      color: Colors.orange,
                      onTap: _startPost,
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _startPostWithType(String type) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    final userData = await FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .get();

    if (!mounted) return;

    final data = userData.data();
    final fullName = (data?['fullName'] ?? '').toString().trim();
    String displayName;
    
    if (fullName.isNotEmpty) {
      final nameParts = fullName.split(' ');
      if (nameParts.length > 2) {
        displayName = '${nameParts[0]} ${nameParts[1]}';
      } else {
        displayName = fullName;
      }
    } else if (user.displayName != null && user.displayName!.isNotEmpty) {
      displayName = user.displayName!;
    } else if (user.email != null && user.email!.isNotEmpty) {
      displayName = user.email!.split('@').first;
    } else {
      displayName = 'User';
    }

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) => _CreatePostSheet(
        userId: user.uid,
        userName: displayName,
        userRole: data?['role'],
        initialPostType: type,
      ),
    );
  }
}

class _PostActionButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _PostActionButton({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: color, size: 20),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: Colors.grey[700],
                fontSize: 12,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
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
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final inactiveColor = isDark ? Colors.grey.shade600 : Colors.grey.shade300;
    final textColor = isDark ? Colors.grey.shade300 : Colors.grey[700];
    
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        decoration: BoxDecoration(
          color: isSelected
              ? Theme.of(context).primaryColor
              : Colors.transparent,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: isSelected ? Theme.of(context).primaryColor : inactiveColor,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: isSelected ? Colors.white : textColor,
            fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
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
    final authorName = data['authorName'] ?? 'Anonymous';
    final initial = authorName.isNotEmpty ? authorName[0].toUpperCase() : '?';
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final borderColor = isDark ? Colors.white.withOpacity(0.1) : Colors.grey.shade200;

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: borderColor),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.2 : 0.03),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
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
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Author Row
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Fetch author's photo
                  StreamBuilder<DocumentSnapshot>(
                    stream: data['authorId'] != null
                        ? FirebaseFirestore.instance
                            .collection('users')
                            .doc(data['authorId'])
                            .snapshots()
                        : null,
                    builder: (context, snapshot) {
                      final authorData = snapshot.data?.data() as Map<String, dynamic>?;
                      final photoUrl = authorData?['photoUrl'] as String?;
                      
                      return CircleAvatar(
                        radius: 20,
                        backgroundColor: Colors.blue.shade100,
                        backgroundImage: photoUrl != null ? NetworkImage(photoUrl) : null,
                        child: photoUrl == null
                            ? Text(
                                initial,
                                style: TextStyle(
                                  color: Colors.blue.shade900,
                                  fontWeight: FontWeight.bold,
                                ),
                              )
                            : null,
                      );
                    },
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text(
                                authorName,
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 15,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            // Role Badge
                            if (data['authorRole'] != null) ...[ 
                              const SizedBox(width: 6),
                              _buildRoleBadge(data['authorRole']),
                            ],
                          ],
                        ),
                        const SizedBox(height: 2),
                        Text(
                          createdAt != null ? timeago.format(createdAt) : 'Just now',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey[500],
                          ),
                        ),
                      ],
                    ),
                  ),
                  // Save Button
                  IconButton(
                    icon: const Icon(Icons.bookmark_border),
                    onPressed: onSave,
                    color: Colors.grey[500],
                    constraints: const BoxConstraints(),
                    padding: EdgeInsets.zero,
                  ),
                ],
              ),
              const SizedBox(height: 12),
              
              // Post Content based on type
              ..._buildPostContent(context, data, postId),
              
              const SizedBox(height: 12),
              
              // Tags/Category
              if (data['category'] != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: isDark ? Colors.white.withOpacity(0.1) : Colors.grey[100],
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    '#${data['category']}',
                    style: TextStyle(
                      fontSize: 12,
                      color: isDark ? Colors.white70 : Colors.grey[700],
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
                
              const SizedBox(height: 16),
              
              // Action Bar
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  _ActionButton(
                    icon: isLiked ? Icons.favorite : Icons.favorite_border,
                    label: '${data['likeCount'] ?? 0}',
                    color: isLiked ? Colors.red : Colors.grey[600],
                    onTap: onLike,
                  ),
                  _ActionButton(
                    icon: Icons.chat_bubble_outline,
                    label: '${data['commentCount'] ?? 0}',
                    color: Colors.grey[600],
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => const PostDetailPage(),
                          settings: RouteSettings(arguments: postRef),
                        ),
                      );
                    },
                  ),
                  _ActionButton(
                    icon: Icons.share_outlined,
                    label: 'Share',
                    color: Colors.grey[600],
                    onTap: () {},
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _buildPostContent(BuildContext context, Map<String, dynamic> data, String postId) {
    final postType = data['postType'] ?? 'text';

    switch (postType) {
      case 'image':
        return [
          if (data['imageUrl'] != null)
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.network(
                data['imageUrl'],
                width: double.infinity,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => Container(
                  height: 200,
                  color: Colors.grey[300],
                  child: const Icon(Icons.broken_image, size: 50),
                ),
              ),
            ),
          if (data['text'] != null && data['text'].toString().isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              data['text'],
              style: const TextStyle(fontSize: 15, height: 1.4),
            ),
          ],
        ];

      case 'poll':
        return [_PollContent(data: data, postId: postId, currentUserId: currentUserId)];

      case 'quiz':
        return [_QuizContent(data: data, postId: postId, currentUserId: currentUserId)];

      case 'article':
        return [
          if (data['articleTitle'] != null) ...[
            Text(
              data['articleTitle'],
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                height: 1.3,
              ),
            ),
            const SizedBox(height: 8),
          ],
          Text(
            data['text'] ?? '',
            style: TextStyle(
              fontSize: 15,
              height: 1.5,
              color: Theme.of(context).textTheme.bodyLarge?.color,
            ),
            maxLines: 6,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Icon(Icons.article_outlined, size: 14, color: Colors.grey[500]),
              const SizedBox(width: 4),
              Text(
                'Article • Tap to read more',
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.grey[500],
                  fontStyle: FontStyle.italic,
                ),
              ),
            ],
          ),
        ];

      case 'text':
      default:
        return [
          Text(
            data['text'] ?? '',
            style: TextStyle(
              fontSize: 15,
              height: 1.4,
              color: Theme.of(context).textTheme.bodyLarge?.color,
            ),
          ),
        ];
    }
  }

  Widget _buildRoleBadge(String role) {
    Color backgroundColor;
    Color textColor;
    String label;

    switch (role.toLowerCase()) {
      case 'mentor':
        backgroundColor = Colors.blue.shade50;
        textColor = Colors.blue.shade700;
        label = 'MENTOR';
        break;
      case 'tutor':
        backgroundColor = Colors.orange.shade50;
        textColor = Colors.orange.shade700;
        label = 'TUTOR';
        break;
      case 'student':
      default:
        backgroundColor = Colors.green.shade50;
        textColor = Colors.green.shade700;
        label = 'STUDENT';
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: textColor.withOpacity(0.3)),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: textColor,
          fontSize: 9,
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }
}

class _ActionButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color? color;
  final VoidCallback onTap;

  const _ActionButton({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          children: [
            Icon(icon, size: 20, color: color),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: color,
                fontSize: 13,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CreatePostSheet extends StatefulWidget {
  final String userId;
  final String userName;
  final String? userRole;
  final String? initialPostType;

  const _CreatePostSheet({
    required this.userId,
    required this.userName,
    this.userRole,
    this.initialPostType,
  });

  @override
  State<_CreatePostSheet> createState() => _CreatePostSheetState();
}

class _CreatePostSheetState extends State<_CreatePostSheet> {
  final _textController = TextEditingController();
  String? _selectedCategory;
  bool _isPosting = false;
  
  // Post type selection
  late String _postType;
  
  // Image post
  dynamic _selectedImage; // XFile from image_picker
  
  // Article post
  final _articleTitleController = TextEditingController();
  
  // Poll
  final _pollQuestionController = TextEditingController();
  final List<TextEditingController> _pollOptionControllers = [
    TextEditingController(),
    TextEditingController(),
  ];
  
  // Quiz
  final _quizQuestionController = TextEditingController();
  final List<TextEditingController> _quizOptionControllers = [
    TextEditingController(),
    TextEditingController(),
  ];
  int _correctAnswerIndex = 0;
  final _quizExplanationController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _postType = widget.initialPostType ?? 'text';
    // If starting with image type, trigger image picker
    if (_postType == 'image') {
      WidgetsBinding.instance.addPostFrameCallback((_) => _pickImage());
    }
  }

  @override
  void dispose() {
    _textController.dispose();
    _articleTitleController.dispose();
    _pollQuestionController.dispose();
    _quizQuestionController.dispose();
    _quizExplanationController.dispose();
    for (var controller in _pollOptionControllers) {
      controller.dispose();
    }
    for (var controller in _quizOptionControllers) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _pickImage() async {
    try {
      final ImagePicker picker = ImagePicker();
      final XFile? image = await picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1920,
        maxHeight: 1920,
        imageQuality: 85,
      );
      
      if (image != null) {
        // Check file size (5MB limit)
        final bytes = await image.readAsBytes();
        if (bytes.length > 5 * 1024 * 1024) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Image too large. Max 5MB allowed.')),
            );
          }
          return;
        }
        setState(() => _selectedImage = image);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to pick image: $e')),
        );
      }
    }
  }

  Future<String?> _uploadImage() async {
    if (_selectedImage == null) return null;
    
    try {
      final bytes = await _selectedImage!.readAsBytes();
      final fileName = 'posts/${widget.userId}/${DateTime.now().millisecondsSinceEpoch}.jpg';
      final ref = FirebaseStorage.instance.ref().child(fileName);
      await ref.putData(bytes);
      return await ref.getDownloadURL();
    } catch (e) {
      debugPrint('Image upload failed: $e');
      return null;
    }
  }

  Future<void> _createPost() async {
    setState(() => _isPosting = true);

    try {
      Map<String, dynamic> postData = {
        'authorId': widget.userId,
        'authorName': widget.userName,
        'authorRole': widget.userRole,
        'category': _selectedCategory,
        'createdAt': FieldValue.serverTimestamp(),
        'likeCount': 0,
        'likedBy': [],
        'commentCount': 0,
        'postType': _postType,
      };

      // Handle different post types
      switch (_postType) {
        case 'text':
          if (_textController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please write something')),
            );
            setState(() => _isPosting = false);
            return;
          }
          // Check word limit for text posts (100 words max)
          final wordCount = _textController.text.trim().split(RegExp(r'\s+')).length;
          if (wordCount > 100) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Text posts are limited to 100 words. Use Article for longer content.')),
            );
            setState(() => _isPosting = false);
            return;
          }
          postData['text'] = _textController.text.trim();
          break;

        case 'article':
          if (_articleTitleController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please add an article title')),
            );
            setState(() => _isPosting = false);
            return;
          }
          if (_textController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please write your article content')),
            );
            setState(() => _isPosting = false);
            return;
          }
          postData['articleTitle'] = _articleTitleController.text.trim();
          postData['text'] = _textController.text.trim();
          break;

        case 'image':
          if (_selectedImage == null) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please select an image')),
            );
            setState(() => _isPosting = false);
            return;
          }
          
          final imageUrl = await _uploadImage();
          if (imageUrl == null) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Failed to upload image')),
            );
            setState(() => _isPosting = false);
            return;
          }
          
          postData['imageUrl'] = imageUrl;
          postData['text'] = _textController.text.trim(); // Caption
          break;

        case 'poll':
          if (_pollQuestionController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please enter poll question')),
            );
            setState(() => _isPosting = false);
            return;
          }
          
          final options = _pollOptionControllers
              .map((c) => c.text.trim())
              .where((t) => t.isNotEmpty)
              .toList();
          
          if (options.length < 2) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please add at least 2 options')),
            );
            setState(() => _isPosting = false);
            return;
          }
          
          postData['pollQuestion'] = _pollQuestionController.text.trim();
          postData['pollOptions'] = options.asMap().entries.map((e) => {
            'id': e.key.toString(),
            'text': e.value,
            'votes': 0,
          }).toList();
          postData['pollDuration'] = 168; // 1 week in hours
          postData['pollExpiresAt'] = Timestamp.fromDate(
            DateTime.now().add(const Duration(days: 7)),
          );
          postData['text'] = _pollQuestionController.text.trim();
          break;

        case 'quiz':
          if (_quizQuestionController.text.trim().isEmpty) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please enter quiz question')),
            );
            setState(() => _isPosting = false);
            return;
          }
          
          final quizOptions = _quizOptionControllers
              .map((c) => c.text.trim())
              .where((t) => t.isNotEmpty)
              .toList();
          
          if (quizOptions.length < 2) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please add at least 2 options')),
            );
            setState(() => _isPosting = false);
            return;
          }
          
          postData['quizQuestion'] = _quizQuestionController.text.trim();
          postData['quizOptions'] = quizOptions.asMap().entries.map((e) => {
            'id': e.key.toString(),
            'text': e.value,
          }).toList();
          postData['correctAnswerId'] = _correctAnswerIndex.toString();
          postData['quizExplanation'] = _quizExplanationController.text.trim();
          postData['text'] = _quizQuestionController.text.trim();
          break;
      }

      await FirebaseFirestore.instance.collection('posts').add(postData);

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
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Create Post',
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              
              // Post Type Selector
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    _PostTypeChip(
                      icon: Icons.text_fields,
                      label: 'Text',
                      isSelected: _postType == 'text',
                      onTap: () => setState(() => _postType = 'text'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.article_outlined,
                      label: 'Article',
                      isSelected: _postType == 'article',
                      onTap: () => setState(() => _postType = 'article'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.image,
                      label: 'Image',
                      isSelected: _postType == 'image',
                      onTap: () => setState(() => _postType = 'image'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.poll,
                      label: 'Poll',
                      isSelected: _postType == 'poll',
                      onTap: () => setState(() => _postType = 'poll'),
                    ),
                    const SizedBox(width: 8),
                    _PostTypeChip(
                      icon: Icons.quiz,
                      label: 'Quiz',
                      isSelected: _postType == 'quiz',
                      onTap: () => setState(() => _postType = 'quiz'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              
              // Content based on post type
              if (_postType == 'text') ..._buildTextPostUI(),
              if (_postType == 'article') ..._buildArticlePostUI(),
              if (_postType == 'image') ..._buildImagePostUI(),
              if (_postType == 'poll') ..._buildPollPostUI(),
              if (_postType == 'quiz') ..._buildQuizPostUI(),
              
              const SizedBox(height: 16),
              
              // Category selection
              const Text('Category (optional)', style: TextStyle(fontWeight: FontWeight.w500)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: ['Career', 'Tech', 'Study Tips', 'Mentorship', 'Motivation', 'Events', 'Opportunities', 'General']
                    .map((cat) => ChoiceChip(
                          label: Text(cat),
                          selected: _selectedCategory == cat,
                          onSelected: (selected) {
                            setState(() => _selectedCategory = selected ? cat : null);
                          },
                        ))
                    .toList(),
              ),
              const SizedBox(height: 16),
              
              // Post button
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
      ),
    );
  }

  List<Widget> _buildTextPostUI() {
    final text = _textController.text;
    final wordCount = text.trim().isEmpty ? 0 : text.trim().split(RegExp(r'\s+')).length;
    final maxWords = 100;
    final isOverLimit = wordCount > maxWords;
    
    return [
      TextField(
        controller: _textController,
        maxLines: 4,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(
          hintText: 'Share a quick thought (max $maxWords words)...',
          border: const OutlineInputBorder(),
          counterText: '$wordCount / $maxWords words',
          counterStyle: TextStyle(
            color: isOverLimit ? Colors.red : Colors.grey,
            fontWeight: isOverLimit ? FontWeight.bold : FontWeight.normal,
          ),
        ),
        autofocus: true,
      ),
      if (isOverLimit)
        const Padding(
          padding: EdgeInsets.only(top: 8),
          child: Text(
            'Text posts are limited to 100 words. Use Article for longer content.',
            style: TextStyle(color: Colors.red, fontSize: 12),
          ),
        ),
    ];
  }

  List<Widget> _buildArticlePostUI() {
    final text = _textController.text;
    final wordCount = text.trim().isEmpty ? 0 : text.trim().split(RegExp(r'\s+')).length;
    
    return [
      // Title field
      TextField(
        controller: _articleTitleController,
        decoration: const InputDecoration(
          hintText: 'Article Title',
          border: OutlineInputBorder(),
          labelText: 'Title',
        ),
        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
      ),
      const SizedBox(height: 12),
      // Body field
      TextField(
        controller: _textController,
        maxLines: 12,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(
          hintText: 'Write your article content here... (no word limit)',
          border: const OutlineInputBorder(),
          alignLabelWithHint: true,
          counterText: '$wordCount words',
          counterStyle: const TextStyle(color: Colors.grey),
        ),
        autofocus: false,
      ),
      const SizedBox(height: 8),
      const Text(
        '💡 Tip: Articles support detailed explanations, tutorials, and long-form content.',
        style: TextStyle(color: Colors.grey, fontSize: 12, fontStyle: FontStyle.italic),
      ),
    ];
  }


  List<Widget> _buildImagePostUI() {
    return [
      if (_selectedImage != null) ...[
        Stack(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: FutureBuilder<Uint8List>(
                future: _selectedImage!.readAsBytes(),
                builder: (context, snapshot) {
                  if (snapshot.data != null) {
                    return Image.memory(
                      snapshot.data!,
                      height: 200,
                      width: double.infinity,
                      fit: BoxFit.cover,
                    );
                  }
                  return Container(
                    height: 200,
                    color: Colors.grey[300],
                    child: const CircularProgressIndicator(),
                  );
                },
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                style: IconButton.styleFrom(backgroundColor: Colors.black54),
                onPressed: () => setState(() => _selectedImage = null),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
      ],
      if (_selectedImage == null)
        OutlinedButton.icon(
          onPressed: _pickImage,
          icon: const Icon(Icons.image),
          label: const Text('Select Image'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(double.infinity, 50),
          ),
        ),
      const SizedBox(height: 12),
      TextField(
        controller: _textController,
        maxLines: 3,
        decoration: const InputDecoration(
          hintText: 'Add a caption (optional)...',
          border: OutlineInputBorder(),
        ),
      ),
    ];
  }

  List<Widget> _buildPollPostUI() {
    return [
      TextField(
        controller: _pollQuestionController,
        decoration: const InputDecoration(
          hintText: 'Ask a question...',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 12),
      const Text('Options:', style: TextStyle(fontWeight: FontWeight.w500)),
      const SizedBox(height: 8),
      ...List.generate(_pollOptionControllers.length, (index) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _pollOptionControllers[index],
                  decoration: InputDecoration(
                    hintText: 'Option ${index + 1}',
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
              if (_pollOptionControllers.length > 2)
                IconButton(
                  icon: const Icon(Icons.remove_circle, color: Colors.red),
                  onPressed: () {
                    setState(() {
                      _pollOptionControllers[index].dispose();
                      _pollOptionControllers.removeAt(index);
                    });
                  },
                ),
            ],
          ),
        );
      }),
      if (_pollOptionControllers.length < 4)
        TextButton.icon(
          onPressed: () {
            setState(() => _pollOptionControllers.add(TextEditingController()));
          },
          icon: const Icon(Icons.add),
          label: const Text('Add Option'),
        ),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.blue[50],
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            const Icon(Icons.info_outline, size: 16, color: Colors.blue),
            const SizedBox(width: 8),
            Text(
              'Poll will run for 1 week',
              style: TextStyle(fontSize: 12, color: Colors.blue[900]),
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _buildQuizPostUI() {
    return [
      TextField(
        controller: _quizQuestionController,
        decoration: const InputDecoration(
          hintText: 'Enter quiz question...',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 12),
      const Text('Options:', style: TextStyle(fontWeight: FontWeight.w500)),
      const SizedBox(height: 8),
      ...List.generate(_quizOptionControllers.length, (index) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(
            children: [
              Radio<int>(
                value: index,
                groupValue: _correctAnswerIndex,
                onChanged: (val) => setState(() => _correctAnswerIndex = val!),
              ),
              Expanded(
                child: TextField(
                  controller: _quizOptionControllers[index],
                  decoration: InputDecoration(
                    hintText: 'Option ${index + 1}',
                    border: const OutlineInputBorder(),
                    suffixIcon: index == _correctAnswerIndex
                        ? const Icon(Icons.check_circle, color: Colors.green)
                        : null,
                  ),
                ),
              ),
              if (_quizOptionControllers.length > 2)
                IconButton(
                  icon: const Icon(Icons.remove_circle, color: Colors.red),
                  onPressed: () {
                    setState(() {
                      _quizOptionControllers[index].dispose();
                      _quizOptionControllers.removeAt(index);
                      if (_correctAnswerIndex >= _quizOptionControllers.length) {
                        _correctAnswerIndex = 0;
                      }
                    });
                  },
                ),
            ],
          ),
        );
      }),
      if (_quizOptionControllers.length < 4)
        TextButton.icon(
          onPressed: () {
            setState(() => _quizOptionControllers.add(TextEditingController()));
          },
          icon: const Icon(Icons.add),
          label: const Text('Add Option'),
        ),
      const SizedBox(height: 12),
      TextField(
        controller: _quizExplanationController,
        maxLines: 2,
        decoration: const InputDecoration(
          hintText: 'Explanation (optional)...',
          border: OutlineInputBorder(),
        ),
      ),
      const SizedBox(height: 8),
      Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.green[50],
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          children: [
            const Icon(Icons.lightbulb_outline, size: 16, color: Colors.green),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Mark the correct answer with the radio button',
                style: TextStyle(fontSize: 12, color: Colors.green[900]),
              ),
            ),
          ],
        ),
      ),
    ];
  }
}

class _PostTypeChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isSelected;
  final VoidCallback onTap;

  const _PostTypeChip({
    required this.icon,
    required this.label,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: isSelected ? Theme.of(context).primaryColor : Colors.grey[200],
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          children: [
            Icon(
              icon,
              size: 18,
              color: isSelected ? Colors.white : Colors.grey[700],
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: isSelected ? Colors.white : Colors.grey[700],
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// Poll Content Widget
class _PollContent extends StatefulWidget {
  final Map<String, dynamic> data;
  final String postId;
  final String? currentUserId;

  const _PollContent({
    required this.data,
    required this.postId,
    required this.currentUserId,
  });

  @override
  State<_PollContent> createState() => _PollContentState();
}

class _PollContentState extends State<_PollContent> {
  String? _userVote;
  bool _hasVoted = false;

  @override
  void initState() {
    super.initState();
    _checkUserVote();
  }

  Future<void> _checkUserVote() async {
    if (widget.currentUserId == null) return;

    try {
      final voteDoc = await FirebaseFirestore.instance
          .collection('posts')
          .doc(widget.postId)
          .collection('pollVotes')
          .doc(widget.currentUserId)
          .get();

      if (voteDoc.exists && mounted) {
        setState(() {
          _userVote = voteDoc.data()?['optionId'];
          _hasVoted = true;
        });
      }
    } catch (e) {
      debugPrint('Error checking vote: $e');
    }
  }

  Future<void> _vote(String optionId) async {
    if (widget.currentUserId == null || _hasVoted) return;

    try {
      final postRef = FirebaseFirestore.instance.collection('posts').doc(widget.postId);
      
      await FirebaseFirestore.instance.runTransaction((transaction) async {
        final postSnapshot = await transaction.get(postRef);
        if (!postSnapshot.exists) return;

        final data = postSnapshot.data() as Map<String, dynamic>;
        final options = List<Map<String, dynamic>>.from(data['pollOptions'] ?? []);

        // Update vote count
        final optionIndex = options.indexWhere((opt) => opt['id'] == optionId);
        if (optionIndex != -1) {
          options[optionIndex]['votes'] = (options[optionIndex]['votes'] ?? 0) + 1;
          transaction.update(postRef, {'pollOptions': options});
        }

        // Record user's vote
        transaction.set(
          postRef.collection('pollVotes').doc(widget.currentUserId),
          {'optionId': optionId, 'votedAt': FieldValue.serverTimestamp()},
        );
      });

      if (mounted) {
        setState(() {
          _userVote = optionId;
          _hasVoted = true;
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to vote: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final pollQuestion = widget.data['pollQuestion'] ?? '';
    final options = List<Map<String, dynamic>>.from(widget.data['pollOptions'] ?? []);
    final totalVotes = options.fold<int>(0, (sum, opt) => sum + ((opt['votes'] ?? 0) as int));
    
    final expiresAt = widget.data['pollExpiresAt'] as Timestamp?;
    final isExpired = expiresAt != null && expiresAt.toDate().isBefore(DateTime.now());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          pollQuestion,
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        ...options.map((option) {
          final optionId = option['id'].toString();
          final optionText = option['text'] ?? '';
          final votes = option['votes'] ?? 0;
          final percentage = totalVotes > 0 ? (votes / totalVotes * 100).toStringAsFixed(0) : '0';
          final isUserVote = _userVote == optionId;

          if (_hasVoted || isExpired) {
            // Show results
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          optionText,
                          style: TextStyle(
                            fontWeight: isUserVote ? FontWeight.bold : FontWeight.normal,
                          ),
                        ),
                      ),
                      Text(
                        '$percentage%',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: isUserVote ? Theme.of(context).primaryColor : null,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  LinearProgressIndicator(
                    value: totalVotes > 0 ? votes / totalVotes : 0,
                    backgroundColor: Colors.grey[200],
                    valueColor: AlwaysStoppedAnimation(
                      isUserVote ? Theme.of(context).primaryColor : Colors.grey[400],
                    ),
                  ),
                ],
              ),
            );
          } else {
            // Show voting options
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              child: OutlinedButton(
                onPressed: () => _vote(optionId),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(double.infinity, 45),
                  alignment: Alignment.centerLeft,
                ),
                child: Text(optionText),
              ),
            );
          }
        }).toList(),
        const SizedBox(height: 8),
        Text(
          '$totalVotes vote${totalVotes != 1 ? 's' : ''}${isExpired ? ' • Ended' : ''}',
          style: TextStyle(fontSize: 12, color: Colors.grey[600]),
        ),
      ],
    );
  }
}

// Quiz Content Widget
class _QuizContent extends StatefulWidget {
  final Map<String, dynamic> data;
  final String postId;
  final String? currentUserId;

  const _QuizContent({
    required this.data,
    required this.postId,
    required this.currentUserId,
  });

  @override
  State<_QuizContent> createState() => _QuizContentState();
}

class _QuizContentState extends State<_QuizContent> {
  String? _selectedAnswer;
  String? _userAnswer;
  bool _hasAnswered = false;

  @override
  void initState() {
    super.initState();
    _checkUserAnswer();
  }

  Future<void> _checkUserAnswer() async {
    if (widget.currentUserId == null) return;

    try {
      final answerDoc = await FirebaseFirestore.instance
          .collection('posts')
          .doc(widget.postId)
          .collection('quizAnswers')
          .doc(widget.currentUserId)
          .get();

      if (answerDoc.exists && mounted) {
        setState(() {
          _userAnswer = answerDoc.data()?['answerId'];
          _selectedAnswer = _userAnswer;
          _hasAnswered = true;
        });
      }
    } catch (e) {
      debugPrint('Error checking answer: $e');
    }
  }

  Future<void> _submitAnswer() async {
    if (widget.currentUserId == null || _selectedAnswer == null || _hasAnswered) return;

    try {
      await FirebaseFirestore.instance
          .collection('posts')
          .doc(widget.postId)
          .collection('quizAnswers')
          .doc(widget.currentUserId)
          .set({
        'answerId': _selectedAnswer,
        'answeredAt': FieldValue.serverTimestamp(),
      });

      if (mounted) {
        setState(() {
          _userAnswer = _selectedAnswer;
          _hasAnswered = true;
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to submit: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final quizQuestion = widget.data['quizQuestion'] ?? '';
    final options = List<Map<String, dynamic>>.from(widget.data['quizOptions'] ?? []);
    final correctAnswerId = widget.data['correctAnswerId'];
    final explanation = widget.data['quizExplanation'] ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.quiz, color: Colors.orange[700], size: 20),
            const SizedBox(width: 8),
            const Text(
              'Quiz',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: Colors.orange,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          quizQuestion,
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        ...options.map((option) {
          final optionId = option['id'].toString();
          final optionText = option['text'] ?? '';
          final isCorrect = optionId == correctAnswerId;
          final isUserAnswer = _userAnswer == optionId;
          final isSelected = _selectedAnswer == optionId;

          Color? backgroundColor;
          Color? borderColor;
          IconData? icon;

          if (_hasAnswered) {
            if (isCorrect) {
              backgroundColor = Colors.green[50];
              borderColor = Colors.green;
              icon = Icons.check_circle;
            } else if (isUserAnswer) {
              backgroundColor = Colors.red[50];
              borderColor = Colors.red;
              icon = Icons.cancel;
            }
          }

          return Container(
            margin: const EdgeInsets.only(bottom: 8),
            decoration: BoxDecoration(
              color: backgroundColor,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color: borderColor ?? (isSelected ? Theme.of(context).primaryColor : Colors.grey.shade300),
                width: borderColor != null ? 2 : 1,
              ),
            ),
            child: RadioListTile<String>(
              value: optionId,
              groupValue: _selectedAnswer,
              onChanged: _hasAnswered ? null : (val) => setState(() => _selectedAnswer = val),
              title: Row(
                children: [
                  Expanded(child: Text(optionText)),
                  if (icon != null)
                    Icon(
                      icon,
                      color: isCorrect ? Colors.green : Colors.red,
                      size: 20,
                    ),
                ],
              ),
              controlAffinity: ListTileControlAffinity.trailing,
            ),
          );
        }).toList(),
        if (!_hasAnswered && _selectedAnswer != null) ...[
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _submitAnswer,
              child: const Text('Submit Answer'),
            ),
          ),
        ],
        if (_hasAnswered && explanation.isNotEmpty) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.blue[50],
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.lightbulb_outline, size: 16, color: Colors.blue[700]),
                    const SizedBox(width: 6),
                    Text(
                      'Explanation',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Colors.blue[700],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  explanation,
                  style: TextStyle(color: Colors.blue[900]),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
