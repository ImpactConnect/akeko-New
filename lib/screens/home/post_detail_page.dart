import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../widgets/community/create_post_sheet.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/gradient_scaffold.dart';

class PostDetailPage extends StatefulWidget {
  const PostDetailPage({super.key});

  @override
  State<PostDetailPage> createState() => _PostDetailPageState();
}

class _PostDetailPageState extends State<PostDetailPage> {
  DocumentReference<Map<String, dynamic>>? _postRef;
  final TextEditingController _commentController = TextEditingController();
  final FocusNode _commentFocus = FocusNode();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final args = ModalRoute.of(context)?.settings.arguments;
    if (args is DocumentReference<Map<String, dynamic>>) {
      _postRef = args;
    }
  }

  @override
  void dispose() {
    _commentController.dispose();
    _commentFocus.dispose();
    super.dispose();
  }

  void _navigateToProfile(String userId) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => _UserProfileSheet(userId: userId),
    );
  }

  Future<void> _addComment() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to comment')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
    final text = _commentController.text.trim();
    if (text.isEmpty || _postRef == null) return;

    try {
      final userSnap = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get();
      final userData = userSnap.data();
      final authorName = (userData?['fullName'] ?? 'User').toString();
      final authorRole = userData?['role'] ?? 'student';

      final batch = FirebaseFirestore.instance.batch();
      final commentsCol = _postRef!.collection('comments');
      batch.set(commentsCol.doc(), {
        'authorId': uid,
        'authorName': authorName,
        'authorRole': authorRole,
        'text': text,
        'createdAt': FieldValue.serverTimestamp(),
      });
      batch.update(_postRef!, {'commentCount': FieldValue.increment(1)});
      await batch.commit();
      _commentController.clear();
      _commentFocus.unfocus();
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to comment: $e')));
    }
  }

  Future<void> _toggleCommentLike(DocumentReference commentRef) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    await FirebaseFirestore.instance.runTransaction((txn) async {
      final snapshot = await txn.get(commentRef);
      if (!snapshot.exists) return;

      final data = snapshot.data() as Map<String, dynamic>;
      final likedBy = List<String>.from(data['likedBy'] ?? []);
      final isLiked = likedBy.contains(uid);

      if (isLiked) {
        likedBy.remove(uid);
      } else {
        likedBy.add(uid);
      }

      txn.update(commentRef, {'likedBy': likedBy, 'likeCount': likedBy.length});
    });
  }

  Future<void> _toggleLike() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to like')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
    final ref = _postRef;
    if (ref == null) return;

    await FirebaseFirestore.instance.runTransaction((tx) async {
      final snap = await tx.get(ref);
      final data = snap.data() ?? {};

      // Handle both Map and List formats for likedBy
      List<String> likedBy;
      final likedByData = data['likedBy'];
      if (likedByData is List) {
        likedBy = List<String>.from(likedByData);
      } else if (likedByData is Map) {
        likedBy = (likedByData).keys.cast<String>().toList();
      } else {
        likedBy = [];
      }

      final liked = likedBy.contains(uid);
      if (liked) {
        likedBy.remove(uid);
      } else {
        likedBy.add(uid);
      }

      tx.update(ref, {'likedBy': likedBy, 'likeCount': likedBy.length});
    });
  }

  Future<void> _repost(Map<String, dynamic> data) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to repost')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
    final ref = _postRef;
    if (ref == null) return;

    try {
      final userSnap = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get();
      final userData = userSnap.data();
      final role = userData?['role'] ?? 'student';
      final fullName = userData?['fullName'] ?? 'User';

      await FirebaseFirestore.instance.collection('posts').add({
        'authorId': uid,
        'authorName': fullName,
        'authorRole': role,
        'text': data['text'] ?? '',
        'imageUrl': data['imageUrl'],
        'type': 'repost',
        'originalId': ref.id,
        'createdAt': FieldValue.serverTimestamp(),
        'likeCount': 0,
        'commentCount': 0,
        'repostCount': 0,
      });
      await ref.update({'repostCount': FieldValue.increment(1)});
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Reposted successfully!')));
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to repost: $e')));
    }
  }

  Future<void> _toggleSave() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to save')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
    final ref = _postRef;
    if (ref == null) return;

    final saveDoc = FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('savedPosts')
        .doc(ref.id);

    final snap = await saveDoc.get();
    if (snap.exists) {
      await saveDoc.delete();
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Removed from saved')));
    } else {
      await saveDoc.set({
        'postId': ref.id,
        'savedAt': FieldValue.serverTimestamp(),
      });
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Saved post')));
    }
  }

  Widget _buildRoleBadge(String? role) {
    if (role == null || role.isEmpty) return const SizedBox.shrink();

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

  @override
  Widget build(BuildContext context) {
    final ref = _postRef;
    if (ref == null) {
      return const Scaffold(body: Center(child: Text('Post not found')));
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;

    final cardColor = isDark ? Colors.transparent : Colors.white;
    final appBarBg = isDark ? Colors.transparent : Colors.white;
    final appBarFg = isDark ? Colors.white : Colors.black87;

    return GradientScaffold(
      // backgroundColor: scaffoldBg, // Managed by GradientScaffold
      appBar: AppBar(
        title: const Text('Post'),
        backgroundColor: appBarBg,
        foregroundColor: appBarFg,
        elevation: 0,
        actions: [
          StreamBuilder<DocumentSnapshot>(
            stream: ref.snapshots(),
            builder: (context, snapshot) {
              if (!snapshot.hasData) return const SizedBox.shrink();
              final data = snapshot.data!.data() as Map<String, dynamic>?;
              if (data == null) return const SizedBox.shrink();

              final authorId = data['authorId'];
              final uid = FirebaseAuth.instance.currentUser?.uid;

              if (authorId == uid) {
                return PopupMenuButton<String>(
                  onSelected: (value) async {
                    if (value == 'delete') {
                      final confirm = await showDialog<bool>(
                        context: context,
                        builder: (context) => AlertDialog(
                          title: const Text('Delete Post?'),
                          content: const Text('This action cannot be undone.'),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(context, false),
                              child: const Text('Cancel'),
                            ),
                            TextButton(
                              onPressed: () => Navigator.pop(context, true),
                              style: TextButton.styleFrom(
                                foregroundColor: Colors.red,
                              ),
                              child: const Text('Delete'),
                            ),
                          ],
                        ),
                      );

                      if (confirm == true && mounted) {
                        try {
                          await ref.delete();
                          if (mounted)
                            Navigator.pop(context); // Go back to feed
                        } catch (e) {
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('Failed to delete: $e')),
                            );
                          }
                        }
                      }
                    } else if (value == 'edit') {
                      await showModalBottomSheet(
                        context: context,
                        isScrollControlled: true,
                        backgroundColor: Colors.transparent,
                        builder: (context) => CreatePostSheet(
                          userId: uid!,
                          userName: data['authorName'] ?? 'User',
                          userRole: data['authorRole'],
                          postId: ref.id, // ID for updating
                          initialPostType: data['postType'] ?? data['type'],
                          initialData: data, // Pass existing data
                        ),
                      );
                    }
                  },
                  itemBuilder: (context) => [
                    const PopupMenuItem(
                      value: 'edit',
                      child: Row(
                        children: [
                          Icon(Icons.edit, color: Colors.blue),
                          SizedBox(width: 8),
                          Text(
                            'Edit Post',
                            style: TextStyle(color: Colors.blue),
                          ),
                        ],
                      ),
                    ),
                    const PopupMenuItem(
                      value: 'delete',
                      child: Row(
                        children: [
                          Icon(Icons.delete, color: Colors.red),
                          SizedBox(width: 8),
                          Text(
                            'Delete Post',
                            style: TextStyle(color: Colors.red),
                          ),
                        ],
                      ),
                    ),
                  ],
                );
              }
              return const SizedBox.shrink();
            },
          ),
        ],
      ),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: ref.snapshots(),
        builder: (context, snapshot) {
          final data = snapshot.data?.data();
          if (data == null) {
            return const Center(child: CircularProgressIndicator());
          }

          final authorId = data['authorId'] as String?;
          final authorName = (data['authorName'] ?? 'Anonymous') as String;
          final authorRole = data['authorRole'] as String?;
          final createdAt = (data['createdAt'] as Timestamp?)?.toDate();
          final initial = authorName.isNotEmpty
              ? authorName[0].toUpperCase()
              : 'U';

          final uid = FirebaseAuth.instance.currentUser?.uid;
          final likedByData = data['likedBy'];
          List<String> likedBy;
          if (likedByData is List) {
            likedBy = List<String>.from(likedByData);
          } else if (likedByData is Map) {
            likedBy = (likedByData).keys.cast<String>().toList();
          } else {
            likedBy = [];
          }
          final isLiked = uid != null && likedBy.contains(uid);
          final postType = data['postType'] ?? data['type'];

          return Column(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Main Post Card
                      Container(
                        color: cardColor,
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Repost indicator
                            if (data['type'] == 'repost') ...[
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                margin: const EdgeInsets.only(bottom: 12),
                                decoration: BoxDecoration(
                                  color: isDark
                                      ? Colors.grey[800]
                                      : Colors.grey[100],
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.repeat,
                                      size: 14,
                                      color: Colors.grey[600],
                                    ),
                                    const SizedBox(width: 4),
                                    Text(
                                      'Reposted',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.grey[600],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],

                            // Author row - clickable
                            GestureDetector(
                              onTap: authorId != null
                                  ? () => _navigateToProfile(authorId)
                                  : null,
                              child: Row(
                                children: [
                                  // Fetch author's photo
                                  StreamBuilder<DocumentSnapshot>(
                                    stream: authorId != null
                                        ? FirebaseFirestore.instance
                                              .collection('users')
                                              .doc(authorId)
                                              .snapshots()
                                        : null,
                                    builder: (context, authorSnapshot) {
                                      final authorData =
                                          authorSnapshot.data?.data()
                                              as Map<String, dynamic>?;
                                      final photoUrl =
                                          authorData?['photoUrl'] as String?;

                                      return CircleAvatar(
                                        radius: 24,
                                        backgroundColor: Colors.blue.shade100,
                                        backgroundImage: photoUrl != null
                                            ? NetworkImage(photoUrl)
                                            : null,
                                        child: photoUrl == null
                                            ? Text(
                                                initial,
                                                style: TextStyle(
                                                  fontSize: 18,
                                                  fontWeight: FontWeight.bold,
                                                  color: Colors.blue.shade900,
                                                ),
                                              )
                                            : null,
                                      );
                                    },
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Flexible(
                                              child: Text(
                                                authorName,
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.bold,
                                                  fontSize: 16,
                                                ),
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            _buildRoleBadge(authorRole),
                                          ],
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          createdAt != null
                                              ? timeago.format(createdAt)
                                              : 'Just now',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: Colors.grey[600],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 16),

                            // Post content
                            if (postType == 'article') ...[
                              Text(
                                data['articleTitle'] ?? 'Untitled',
                                style: const TextStyle(
                                  fontSize: 24,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.5,
                                ),
                              ),
                              const SizedBox(height: 16),
                            ] else if (postType == 'poll') ...[
                              // TODO: Add Poll Detail View
                              const SizedBox.shrink(),
                            ] else if (postType == 'quiz') ...[
                              // TODO: Add Quiz Detail View
                              const SizedBox.shrink(),
                            ],

                            if ((data['text'] ?? '').toString().isNotEmpty)
                              Text(
                                data['text'],
                                style: const TextStyle(
                                  fontSize: 16,
                                  height: 1.6,
                                ),
                              ),

                            // Image
                            if ((data['imageUrl'] ?? '')
                                .toString()
                                .isNotEmpty) ...[
                              const SizedBox(height: 16),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(12),
                                child: Image.network(
                                  data['imageUrl'],
                                  width: double.infinity,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => Container(
                                    height: 200,
                                    color: Colors.grey[300],
                                    child: const Icon(
                                      Icons.broken_image,
                                      size: 50,
                                    ),
                                  ),
                                ),
                              ),
                            ],

                            const SizedBox(height: 16),

                            // Stats row
                            Row(
                              children: [
                                Icon(
                                  Icons.favorite,
                                  size: 16,
                                  color: Colors.grey[500],
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  '${data['likeCount'] ?? 0}',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 13,
                                  ),
                                ),
                                const SizedBox(width: 16),
                                Icon(
                                  Icons.chat_bubble_outline,
                                  size: 16,
                                  color: Colors.grey[500],
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  '${data['commentCount'] ?? 0}',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 13,
                                  ),
                                ),
                                const SizedBox(width: 16),
                                Icon(
                                  Icons.repeat,
                                  size: 16,
                                  color: Colors.grey[500],
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  '${data['repostCount'] ?? 0}',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 1),

                      // Action buttons
                      Container(
                        color: cardColor,
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            _ActionButton(
                              icon: isLiked
                                  ? Icons.favorite
                                  : Icons.favorite_border,
                              label: 'Like',
                              color: isLiked ? Colors.red : null,
                              onTap: _toggleLike,
                            ),
                            _ActionButton(
                              icon: Icons.chat_bubble_outline,
                              label: 'Comment',
                              onTap: () => _commentFocus.requestFocus(),
                            ),
                            _ActionButton(
                              icon: Icons.repeat,
                              label: 'Repost',
                              onTap: () => _repost(data),
                            ),
                            _ActionButton(
                              icon: Icons.bookmark_border,
                              label: 'Save',
                              onTap: _toggleSave,
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 8),

                      // Comments section
                      Container(
                        color: cardColor,
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Comments',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: isDark ? Colors.white : Colors.grey[800],
                              ),
                            ),
                            const SizedBox(height: 16),
                            StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                              stream: ref
                                  .collection('comments')
                                  .orderBy('createdAt', descending: false)
                                  .snapshots(),
                              builder: (context, commentsSnap) {
                                final comments = commentsSnap.data?.docs ?? [];
                                if (comments.isEmpty) {
                                  return Container(
                                    padding: const EdgeInsets.all(24),
                                    alignment: Alignment.center,
                                    child: Column(
                                      children: [
                                        Icon(
                                          Icons.chat_bubble_outline,
                                          size: 48,
                                          color: Colors.grey[400],
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          'No comments yet',
                                          style: TextStyle(
                                            color: Colors.grey[600],
                                            fontSize: 14,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'Be the first to comment!',
                                          style: TextStyle(
                                            color: Colors.grey[500],
                                            fontSize: 12,
                                          ),
                                        ),
                                      ],
                                    ),
                                  );
                                }
                                return Column(
                                  children: comments.map((c) {
                                    final cd = c.data();
                                    final commentAuthorId =
                                        cd['authorId'] as String?;
                                    final commentAuthorName =
                                        (cd['authorName'] ?? 'User').toString();
                                    final commentAuthorRole =
                                        cd['authorRole'] as String?;
                                    final commentCreatedAt =
                                        (cd['createdAt'] as Timestamp?)
                                            ?.toDate();
                                    final commentInitial =
                                        commentAuthorName.isNotEmpty
                                        ? commentAuthorName[0].toUpperCase()
                                        : 'U';

                                    // Comment like data
                                    final commentLikedBy = List<String>.from(
                                      cd['likedBy'] ?? [],
                                    );
                                    final isCommentLiked = commentLikedBy
                                        .contains(
                                          FirebaseAuth
                                              .instance
                                              .currentUser
                                              ?.uid,
                                        );
                                    final commentLikeCount =
                                        commentLikedBy.length;

                                    return Container(
                                      margin: const EdgeInsets.only(bottom: 16),
                                      child: Row(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          GestureDetector(
                                            onTap: commentAuthorId != null
                                                ? () => _navigateToProfile(
                                                    commentAuthorId,
                                                  )
                                                : null,
                                            child: StreamBuilder<DocumentSnapshot>(
                                              stream: commentAuthorId != null
                                                  ? FirebaseFirestore.instance
                                                        .collection('users')
                                                        .doc(commentAuthorId)
                                                        .snapshots()
                                                  : null,
                                              builder: (context, commentAuthorSnapshot) {
                                                final commentAuthorData =
                                                    commentAuthorSnapshot.data
                                                            ?.data()
                                                        as Map<
                                                          String,
                                                          dynamic
                                                        >?;
                                                final commentPhotoUrl =
                                                    commentAuthorData?['photoUrl']
                                                        as String?;

                                                return CircleAvatar(
                                                  radius: 18,
                                                  backgroundColor: isDark
                                                      ? Colors.grey.shade700
                                                      : Colors.grey.shade200,
                                                  backgroundImage:
                                                      commentPhotoUrl != null
                                                      ? NetworkImage(
                                                          commentPhotoUrl,
                                                        )
                                                      : null,
                                                  child: commentPhotoUrl == null
                                                      ? Text(
                                                          commentInitial,
                                                          style: TextStyle(
                                                            fontWeight:
                                                                FontWeight.bold,
                                                            color: isDark
                                                                ? Colors
                                                                      .grey[300]
                                                                : Colors
                                                                      .grey[700],
                                                            fontSize: 14,
                                                          ),
                                                        )
                                                      : null,
                                                );
                                              },
                                            ),
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Container(
                                                  padding: const EdgeInsets.all(
                                                    12,
                                                  ),
                                                  decoration: BoxDecoration(
                                                    color: isDark
                                                        ? Colors.grey[800]
                                                        : Colors.grey[100],
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                          12,
                                                        ),
                                                  ),
                                                  child: Column(
                                                    crossAxisAlignment:
                                                        CrossAxisAlignment
                                                            .start,
                                                    children: [
                                                      Row(
                                                        children: [
                                                          GestureDetector(
                                                            onTap:
                                                                commentAuthorId !=
                                                                    null
                                                                ? () => _navigateToProfile(
                                                                    commentAuthorId,
                                                                  )
                                                                : null,
                                                            child: Text(
                                                              commentAuthorName,
                                                              style: const TextStyle(
                                                                fontWeight:
                                                                    FontWeight
                                                                        .bold,
                                                                fontSize: 13,
                                                              ),
                                                            ),
                                                          ),
                                                          const SizedBox(
                                                            width: 6,
                                                          ),
                                                          _buildRoleBadge(
                                                            commentAuthorRole,
                                                          ),
                                                          const Spacer(),
                                                          Text(
                                                            commentCreatedAt !=
                                                                    null
                                                                ? timeago.format(
                                                                    commentCreatedAt,
                                                                  )
                                                                : '',
                                                            style: TextStyle(
                                                              fontSize: 11,
                                                              color: Colors
                                                                  .grey[500],
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                      const SizedBox(height: 6),
                                                      Text(
                                                        (cd['text'] ?? '')
                                                            .toString(),
                                                        style: const TextStyle(
                                                          fontSize: 14,
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                                // Like button for comment
                                                Padding(
                                                  padding:
                                                      const EdgeInsets.only(
                                                        left: 8,
                                                        top: 4,
                                                      ),
                                                  child: InkWell(
                                                    onTap: () =>
                                                        _toggleCommentLike(
                                                          c.reference,
                                                        ),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                          4,
                                                        ),
                                                    child: Padding(
                                                      padding:
                                                          const EdgeInsets.symmetric(
                                                            horizontal: 4,
                                                            vertical: 2,
                                                          ),
                                                      child: Row(
                                                        mainAxisSize:
                                                            MainAxisSize.min,
                                                        children: [
                                                          Icon(
                                                            isCommentLiked
                                                                ? Icons.favorite
                                                                : Icons
                                                                      .favorite_border,
                                                            size: 16,
                                                            color:
                                                                isCommentLiked
                                                                ? Colors.red
                                                                : Colors
                                                                      .grey[600],
                                                          ),
                                                          const SizedBox(
                                                            width: 4,
                                                          ),
                                                          Text(
                                                            commentLikeCount > 0
                                                                ? '$commentLikeCount'
                                                                : 'Like',
                                                            style: TextStyle(
                                                              fontSize: 12,
                                                              color:
                                                                  isCommentLiked
                                                                  ? Colors.red
                                                                  : Colors
                                                                        .grey[600],
                                                              fontWeight:
                                                                  isCommentLiked
                                                                  ? FontWeight
                                                                        .w600
                                                                  : FontWeight
                                                                        .normal,
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ],
                                      ),
                                    );
                                  }).toList(),
                                );
                              },
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              // Comment input
              Container(
                color: cardColor,
                padding: EdgeInsets.only(
                  left: 16,
                  right: 16,
                  top: 12,
                  bottom: MediaQuery.of(context).viewInsets.bottom > 0
                      ? 12
                      : MediaQuery.of(context).padding.bottom + 12,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Container(
                        decoration: BoxDecoration(
                          color: isDark ? Colors.grey[800] : Colors.grey[100],
                          borderRadius: BorderRadius.circular(24),
                        ),
                        child: TextField(
                          controller: _commentController,
                          focusNode: _commentFocus,
                          decoration: const InputDecoration(
                            hintText: 'Write a comment...',
                            border: InputBorder.none,
                            contentPadding: EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 12,
                            ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Container(
                      decoration: BoxDecoration(
                        color: Theme.of(context).primaryColor,
                        shape: BoxShape.circle,
                      ),
                      child: IconButton(
                        onPressed: _addComment,
                        icon: const Icon(
                          Icons.send,
                          color: Colors.white,
                          size: 20,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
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
    this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 20, color: color ?? Colors.grey[600]),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  color: color ?? Colors.grey[600],
                  fontSize: 13,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// User Profile Sheet Widget
class _UserProfileSheet extends StatelessWidget {
  final String userId;

  const _UserProfileSheet({required this.userId});

  Widget _buildRoleBadge(String? role) {
    if (role == null || role.isEmpty) return const SizedBox.shrink();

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
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: textColor,
          fontSize: 11,
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return DraggableScrollableSheet(
      initialChildSize: 0.5,
      minChildSize: 0.3,
      maxChildSize: 0.85,
      expand: false,
      builder: (context, scrollController) {
        return FutureBuilder<DocumentSnapshot>(
          future: FirebaseFirestore.instance
              .collection('users')
              .doc(userId)
              .get(),
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }

            if (!snapshot.hasData || !snapshot.data!.exists) {
              return Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.person_off, size: 48, color: Colors.grey[400]),
                    const SizedBox(height: 16),
                    Text(
                      'User not found',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  ],
                ),
              );
            }

            final data = snapshot.data!.data() as Map<String, dynamic>;
            final fullName = (data['fullName'] ?? 'Unknown User').toString();
            final role = data['role'] as String?;
            final bio = data['bio'] as String?;
            final institution = data['institution'] as String?;
            final course = data['course'] as String?;
            final photoUrl = data['photoUrl'] as String?;
            final initial = fullName.isNotEmpty
                ? fullName[0].toUpperCase()
                : 'U';

            // Get skills
            final skillsRaw = data['skills'];
            List<String> skills = [];
            if (skillsRaw is List) {
              skills = skillsRaw.map((e) => e.toString()).toList();
            }

            final isDark = Theme.of(context).brightness == Brightness.dark;
            final sheetColor = isDark ? const Color(0xFF1E1E1E) : Colors.white;

            return Container(
              decoration: BoxDecoration(
                color: sheetColor,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(20),
                ),
              ),
              child: SingleChildScrollView(
                controller: scrollController,
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    // Handle bar
                    Container(
                      width: 40,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 20),
                      decoration: BoxDecoration(
                        color: isDark ? Colors.grey[600] : Colors.grey[300],
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),

                    // Avatar
                    CircleAvatar(
                      radius: 50,
                      backgroundColor: Colors.blue.shade100,
                      backgroundImage: photoUrl != null
                          ? NetworkImage(photoUrl)
                          : null,
                      child: photoUrl == null
                          ? Text(
                              initial,
                              style: TextStyle(
                                fontSize: 36,
                                fontWeight: FontWeight.bold,
                                color: Colors.blue.shade900,
                              ),
                            )
                          : null,
                    ),
                    const SizedBox(height: 16),

                    // Name
                    Text(
                      fullName,
                      style: const TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.bold,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 8),

                    // Role badge
                    _buildRoleBadge(role),

                    if (institution != null || course != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        [
                          course,
                          institution,
                        ].where((e) => e != null).join(' • '),
                        style: TextStyle(color: Colors.grey[600], fontSize: 14),
                        textAlign: TextAlign.center,
                      ),
                    ],

                    if (bio != null && bio.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: isDark ? Colors.grey[800] : Colors.grey[100],
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          bio,
                          style: const TextStyle(fontSize: 14, height: 1.5),
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ],

                    if (skills.isNotEmpty) ...[
                      const SizedBox(height: 20),
                      const Text(
                        'Skills & Interests',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        alignment: WrapAlignment.center,
                        spacing: 8,
                        runSpacing: 8,
                        children: skills.take(8).map((skill) {
                          return Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.blue.shade50,
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Text(
                              skill,
                              style: TextStyle(
                                color: Colors.blue.shade700,
                                fontSize: 13,
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ],

                    const SizedBox(height: 24),

                    // View Full Profile button
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: () {
                          Navigator.pop(context);

                          print('>>> COMMUNITY POST PROFILE CLICK <<<');
                          print('User ID: $userId');
                          print('Role: $role');

                          // Navigate to MentorProfileScreen for mentors/admins
                          final userRole = (role ?? '').toLowerCase();
                          if (userRole == 'mentor' || userRole == 'admin') {
                            print('>>> Navigating to: /mentor/profile');
                            Navigator.pushNamed(
                              context,
                              '/mentor/profile',
                              arguments: {
                                'mentorId': userId,
                                'mentorData': data,
                              },
                            );
                          } else {
                            print('>>> Navigating to: /profile/view');
                            // For students/tutors, use ProfileViewPage
                            Navigator.pushNamed(
                              context,
                              '/profile/view',
                              arguments: userId,
                            );
                          }
                        },
                        icon: const Icon(Icons.person),
                        label: const Text('View Full Profile'),
                        style: ElevatedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}
