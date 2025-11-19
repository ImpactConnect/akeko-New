import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../utils/formatters.dart';

class PostDetailPage extends StatefulWidget {
  const PostDetailPage({super.key});

  @override
  State<PostDetailPage> createState() => _PostDetailPageState();
}

class _PostDetailPageState extends State<PostDetailPage> {
  DocumentReference<Map<String, dynamic>>? _postRef;
  final TextEditingController _commentController = TextEditingController();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final args = ModalRoute.of(context)?.settings.arguments;
    if (args is DocumentReference<Map<String, dynamic>>) {
      _postRef = args;
    }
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
      final authorName = (userSnap.data()?['fullName'] ?? 'User').toString();
      final batch = FirebaseFirestore.instance.batch();
      final commentsCol = _postRef!.collection('comments');
      batch.set(commentsCol.doc(), {
        'authorId': uid,
        'authorName': authorName,
        'text': text,
        'createdAt': FieldValue.serverTimestamp(),
      });
      batch.update(_postRef!, {'commentCount': FieldValue.increment(1)});
      await batch.commit();
      _commentController.clear();
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to comment: $e')));
    }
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
      final likedBy = Map<String, dynamic>.from(data['likedBy'] ?? {});
      final liked = likedBy.containsKey(uid);
      if (liked) {
        likedBy.remove(uid);
        tx.update(ref, {
          'likedBy': likedBy,
          'likeCount': (data['likeCount'] ?? 1) - 1,
        });
      } else {
        likedBy[uid] = true;
        tx.update(ref, {
          'likedBy': likedBy,
          'likeCount': (data['likeCount'] ?? 0) + 1,
        });
      }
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
      String role = 'student';
      try {
        final userSnap = await FirebaseFirestore.instance
            .collection('users')
            .doc(uid)
            .get();
        role = userSnap.data()?['role'] ?? role;
      } catch (_) {}
      await FirebaseFirestore.instance.collection('posts').add({
        'authorId': uid,
        'authorName': FirebaseAuth.instance.currentUser?.displayName ?? 'User',
        'authorRole': role,
        'text': data['text'] ?? '',
        'imageUrl': data['imageUrl'],
        'link': data['link'] ?? '',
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
      ).showSnackBar(const SnackBar(content: Text('Reposted')));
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

  @override
  Widget build(BuildContext context) {
    final ref = _postRef;
    if (ref == null) {
      return const Scaffold(body: Center(child: Text('Post not found')));
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Post')),
      body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
        stream: ref.snapshots(),
        builder: (context, snapshot) {
          final data = snapshot.data?.data();
          if (data == null) {
            return const Center(child: CircularProgressIndicator());
          }
          return Column(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (((data['type'] ?? 'text') as String) == 'repost') ...[
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.grey.withOpacity(0.12),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            'Reposted by ${(data['authorName'] ?? 'User') as String}',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ),
                        const SizedBox(height: 8),
                      ],
                      Row(
                        children: [
                          const CircleAvatar(
                            radius: 18,
                            child: Icon(Icons.person_outline),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (data['authorName'] ?? 'Anonymous') as String,
                                  style: Theme.of(context).textTheme.labelLarge,
                                ),
                                Text(
                                  Formatters.timeAgoFrom(data['createdAt']),
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text((data['text'] ?? '') as String),
                      if ((data['imageUrl'] ?? '').toString().isNotEmpty) ...[
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Image.network(
                            data['imageUrl'],
                            height: 200,
                            fit: BoxFit.cover,
                          ),
                        ),
                      ],
                      if ((data['link'] ?? '').toString().isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            const Icon(Icons.link_outlined, size: 16),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                data['link'],
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Text(
                            '${data['likeCount'] ?? 0} likes',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          const SizedBox(width: 12),
                          Text(
                            '${data['commentCount'] ?? 0} comments',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          const SizedBox(width: 12),
                          Text(
                            '${data['repostCount'] ?? 0} reposts',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Divider(height: 1, color: Colors.grey.shade300),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: InkWell(
                              onTap: _toggleLike,
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(
                                    Icons.thumb_up_alt_outlined,
                                    size: 18,
                                  ),
                                  const SizedBox(height: 4),
                                  const Text(
                                    'Like',
                                    style: TextStyle(fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          Expanded(
                            child: InkWell(
                              onTap: () => _repost(data),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(Icons.repeat, size: 18),
                                  const SizedBox(height: 4),
                                  const Text(
                                    'Repost',
                                    style: TextStyle(fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          Expanded(
                            child: InkWell(
                              onTap: _toggleSave,
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(Icons.bookmark_border, size: 18),
                                  const SizedBox(height: 4),
                                  const Text(
                                    'Save',
                                    style: TextStyle(fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(
                        'Comments',
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                      const SizedBox(height: 8),
                      StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                        stream: ref
                            .collection('comments')
                            .orderBy('createdAt', descending: false)
                            .snapshots(),
                        builder: (context, commentsSnap) {
                          final comments = commentsSnap.data?.docs ?? [];
                          if (comments.isEmpty) {
                            return Text(
                              'No comments yet',
                              style: Theme.of(context).textTheme.bodySmall,
                            );
                          }
                          return Column(
                            children: comments.map((c) {
                              final cd = c.data();
                              return Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 8,
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const CircleAvatar(
                                      radius: 14,
                                      child: Icon(
                                        Icons.person_outline,
                                        size: 14,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            (cd['authorName'] ?? 'User')
                                                .toString(),
                                            style: Theme.of(
                                              context,
                                            ).textTheme.labelMedium,
                                          ),
                                          const SizedBox(height: 2),
                                          Text((cd['text'] ?? '').toString()),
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
              ),
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _commentController,
                          decoration: const InputDecoration(
                            hintText: 'Write a comment...',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        onPressed: _addComment,
                        child: const Text('Post'),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
