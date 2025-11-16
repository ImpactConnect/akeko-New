import 'dart:async';
import 'dart:typed_data';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter/material.dart';
import '../../utils/formatters.dart';
import 'package:flutter/foundation.dart';
import '../../routes/app_routes.dart';
import '../../services/scholarship_service.dart';

class HomePageBody extends StatefulWidget {
  const HomePageBody({super.key});

  @override
  State<HomePageBody> createState() => _HomePageBodyState();
}

class _HomePageBodyState extends State<HomePageBody> {
  final _bannerController = PageController(viewportFraction: 0.92);
  Timer? _bannerTimer;
  DocumentSnapshot<Map<String, dynamic>>? _lastRecentPost;

  @override
  void initState() {
    super.initState();
    _bannerTimer = Timer.periodic(const Duration(seconds: 6), (timer) {
      if (!mounted) return;
      if (!_bannerController.hasClients) return;
      final next = (_bannerController.page ?? 0).round() + 1;
      _bannerController.animateToPage(
        next,
        duration: const Duration(milliseconds: 400),
        curve: Curves.easeInOut,
      );
    });
  }

  Future<void> _voteOnPost(
    DocumentReference<Map<String, dynamic>> ref,
    int index,
  ) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to vote')));
      return;
    }
    await FirebaseFirestore.instance.runTransaction((tx) async {
      final snap = await tx.get(ref);
      final data = snap.data() ?? {};
      final options = List<Map<String, dynamic>>.from(data['options'] ?? []);
      final userVotes = Map<String, dynamic>.from(data['userVotes'] ?? {});
      if (userVotes.containsKey(uid)) return; // already voted
      if (index < 0 || index >= options.length) return;
      options[index]['votes'] = (options[index]['votes'] ?? 0) + 1;
      userVotes[uid] = index;
      tx.update(ref, {'options': options, 'userVotes': userVotes});
    });
  }

  // --- Post helpers ---
  String _truncateWords(String s, int maxWords) {
    final words = s.trim().split(RegExp(r'\s+'));
    if (words.length <= maxWords) return s;
    return words.take(maxWords).join(' ') + '…';
  }

  void _openPost(DocumentReference<Map<String, dynamic>> ref) {
    Navigator.pushNamed(context, AppRoutes.postDetail, arguments: ref);
  }

  Future<void> _toggleLike(DocumentReference<Map<String, dynamic>> ref) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to like')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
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

  Future<void> _repostPost(
    DocumentReference<Map<String, dynamic>> ref,
    Map<String, dynamic> data,
  ) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to repost')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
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

  Future<void> _toggleSave(DocumentReference<Map<String, dynamic>> ref) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Sign in to save')));
      Navigator.pushNamed(context, AppRoutes.signIn);
      return;
    }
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

  Widget _roleBadge(String? role) {
    final r = (role ?? 'student').toString().toLowerCase();
    Color c;
    switch (r) {
      case 'mentor':
        c = Colors.purple;
        break;
      case 'tutor':
        c = Colors.teal;
        break;
      default:
        c = Colors.blueGrey;
    }
    final label = r.isNotEmpty ? r[0].toUpperCase() + r.substring(1) : 'Role';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: c.withOpacity(0.15),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.withOpacity(0.3)),
      ),
      child: Text(label, style: const TextStyle(fontSize: 11)),
    );
  }

  @override
  void dispose() {
    _bannerTimer?.cancel();
    _bannerController.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    // Firestore streams auto-update; add a small delay to show indicator.
    await Future<void>.delayed(const Duration(milliseconds: 450));
  }

  Future<void> _seedMockData() async {
    if (!kDebugMode) return;
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Sign in to seed mock posts')),
        );
      }
      return;
    }

    // Resolve author's display details (best effort)
    String authorName = 'Akeko User';
    String authorRole = 'student';
    try {
      final u = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();
      final data = u.data();
      if (data != null) {
        authorName = (data['fullName'] ?? data['name'] ?? authorName)
            .toString();
        authorRole = (data['role'] ?? authorRole).toString();
      }
    } catch (_) {}

    try {
      final batch = FirebaseFirestore.instance.batch();
      const int count = 8; // create 8 posts for quick UI testing
      for (int i = 0; i < count; i++) {
        final doc = FirebaseFirestore.instance.collection('posts').doc();
        batch.set(doc, {
          'authorId': user.uid,
          'authorName': authorName,
          'authorRole': authorRole,
          'type': 'text',
          'text': 'Seed post #${i + 1} — quick demo content.',
          'link': '',
          'createdAt': FieldValue.serverTimestamp(),
          'likeCount': 0,
          'commentCount': 0,
          'visibility': 'public',
        });
      }
      await batch.commit();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Seeded 8 mock posts for current user')),
        );
      }
    } on FirebaseException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Seeding failed: ${e.message ?? e.code}')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Seeding failed: $e')));
      }
    }
  }

  Future<void> _startPost() async {
    final controller = TextEditingController();
    final linkController = TextEditingController();
    final picker = ImagePicker();
    XFile? pickedImage;
    Uint8List? pickedBytes;
    String postType = 'text';
    final optionControllers = <TextEditingController>[
      TextEditingController(),
      TextEditingController(),
      TextEditingController(),
      TextEditingController(),
    ];
    int? correctIndex;
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 16,
                right: 16,
                top: 16,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Create post',
                      style: Theme.of(ctx).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        ChoiceChip(
                          label: const Text('Text'),
                          selected: postType == 'text',
                          onSelected: (_) =>
                              setSheetState(() => postType = 'text'),
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: const Text('Poll'),
                          selected: postType == 'poll',
                          onSelected: (_) =>
                              setSheetState(() => postType = 'poll'),
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: const Text('Quiz'),
                          selected: postType == 'quiz',
                          onSelected: (_) =>
                              setSheetState(() => postType = 'quiz'),
                        ),
                        const Spacer(),
                        IconButton(
                          tooltip: 'Attach image',
                          icon: const Icon(Icons.image_outlined),
                          onPressed: () async {
                            try {
                              final img = await picker.pickImage(
                                source: ImageSource.gallery,
                                imageQuality: 85,
                              );
                              if (img != null) {
                                final bytes = await img.readAsBytes();
                                setSheetState(() {
                                  pickedImage = img;
                                  pickedBytes = bytes;
                                });
                              }
                            } catch (_) {}
                          },
                        ),
                        IconButton(
                          tooltip: 'Insert emoji',
                          icon: const Icon(Icons.emoji_emotions_outlined),
                          onPressed: () {
                            controller.text += ' 🙂';
                          },
                        ),
                      ],
                    ),
                    if (pickedBytes != null) ...[
                      const SizedBox(height: 8),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: Image.memory(
                          pickedBytes!,
                          height: 140,
                          fit: BoxFit.cover,
                        ),
                      ),
                    ],
                    TextField(
                      controller: controller,
                      maxLines: 4,
                      decoration: const InputDecoration(
                        hintText: 'Share your thoughts, links, or updates...',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (postType != 'text') ...[
                      Text(
                        postType == 'poll' ? 'Poll options' : 'Quiz options',
                        style: Theme.of(ctx).textTheme.bodyMedium,
                      ),
                      const SizedBox(height: 8),
                      for (int i = 0; i < optionControllers.length; i++) ...[
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: optionControllers[i],
                                decoration: InputDecoration(
                                  hintText: 'Option ${i + 1}',
                                  border: const OutlineInputBorder(),
                                ),
                              ),
                            ),
                            if (postType == 'quiz')
                              IconButton(
                                tooltip: 'Mark correct',
                                icon: Icon(
                                  correctIndex == i
                                      ? Icons.check_circle
                                      : Icons.radio_button_unchecked,
                                  color: correctIndex == i
                                      ? Theme.of(ctx).colorScheme.primary
                                      : null,
                                ),
                                onPressed: () =>
                                    setSheetState(() => correctIndex = i),
                              ),
                          ],
                        ),
                        const SizedBox(height: 8),
                      ],
                    ],
                    const SizedBox(height: 12),
                    TextField(
                      controller: linkController,
                      decoration: const InputDecoration(
                        hintText: 'Optional link (YouTube, blog, PDF)',
                        prefixIcon: Icon(Icons.link_outlined),
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () async {
                              // Immediately close the editor to prevent UI overflow/stuck state
                              Navigator.pop(ctx);
                              final uid =
                                  FirebaseAuth.instance.currentUser?.uid;
                              final text = controller.text.trim();
                              if (text.isEmpty) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Post text is empty'),
                                  ),
                                );
                                return;
                              }
                              if (uid == null) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text(
                                      'Sign in required to publish',
                                    ),
                                  ),
                                );
                                Navigator.pushNamed(context, AppRoutes.signIn);
                                return;
                              }
                              try {
                                String role = 'student';
                                try {
                                  final userSnap = await FirebaseFirestore
                                      .instance
                                      .collection('users')
                                      .doc(uid)
                                      .get();
                                  role = userSnap.data()?['role'] ?? role;
                                } catch (_) {}

                                String? imageUrl;
                                if (pickedBytes != null) {
                                  final ref = FirebaseStorage.instance.ref(
                                    'post_images/$uid/${DateTime.now().millisecondsSinceEpoch}-${pickedImage?.name ?? 'image'}.jpg',
                                  );
                                  await ref.putData(
                                    pickedBytes!,
                                    SettableMetadata(contentType: 'image/jpeg'),
                                  );
                                  imageUrl = await ref.getDownloadURL();
                                }

                                List<Map<String, dynamic>> options = [];
                                for (final oc in optionControllers) {
                                  final v = oc.text.trim();
                                  if (v.isNotEmpty) {
                                    options.add({'text': v, 'votes': 0});
                                  }
                                }

                                final data = {
                                  'authorId': uid,
                                  'authorName':
                                      FirebaseAuth
                                          .instance
                                          .currentUser
                                          ?.displayName ??
                                      'User',
                                  'authorRole': role,
                                  'text': text,
                                  'link': linkController.text.trim(),
                                  'createdAt': FieldValue.serverTimestamp(),
                                  'likeCount': 0,
                                  'commentCount': 0,
                                  'repostCount': 0,
                                  'likedBy': {},
                                  'visibility': 'public',
                                  'type': postType,
                                  if (imageUrl != null) 'imageUrl': imageUrl,
                                  if (postType != 'text') 'options': options,
                                  if (postType == 'quiz')
                                    'correctIndex': correctIndex,
                                };
                                await FirebaseFirestore.instance
                                    .collection('posts')
                                    .add(data);
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Post published'),
                                  ),
                                );
                              } on FirebaseException catch (e) {
                                String msg = 'Failed to post';
                                if (e.code == 'unavailable') {
                                  msg =
                                      'Network unavailable. Please check your internet connection.';
                                } else if (e.code == 'permission-denied') {
                                  msg =
                                      'Permission denied. Please ensure you are signed in.';
                                } else if (e.code == 'unauthorized' ||
                                    e.code == 'security-rules') {
                                  msg =
                                      'Storage permission denied. Please update Firebase Storage rules.';
                                }
                                ScaffoldMessenger.of(
                                  context,
                                ).showSnackBar(SnackBar(content: Text(msg)));
                              } catch (e) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Failed to post: $e')),
                                );
                              }
                            },
                            icon: const Icon(Icons.send_outlined),
                            label: const Text('Publish'),
                          ),
                        ),
                      ],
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

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    const radius = 16.0;
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Start a Post CTA comes first; banners moved below

          // Start a Post CTA (entire card is tappable)
          InkWell(
            onTap: _startPost,
            child: Card(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(radius),
              ),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: LayoutBuilder(
                  builder: (ctx, constraints) {
                    final showTextSeed =
                        kDebugMode && constraints.maxWidth >= 360;
                    return Row(
                      children: [
                        const Icon(Icons.edit_outlined),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Start a post...',
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                        ),
                        if (kDebugMode)
                          (showTextSeed
                              ? TextButton(
                                  onPressed: _seedMockData,
                                  child: const Text('Seed mock data'),
                                )
                              : IconButton(
                                  tooltip: 'Seed mock data',
                                  onPressed: _seedMockData,
                                  icon: const Icon(Icons.bug_report_outlined),
                                )),
                        FilledButton(
                          onPressed: _startPost,
                          child: const Text('Post'),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
          ),

          const SizedBox(height: 16),

          // Trending Opportunities (based on viewCount)
          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: FirebaseFirestore.instance
                .collection('opportunities')
                .where('status', isEqualTo: 'active')
                .orderBy('viewCount', descending: true)
                .limit(6)
                .snapshots(),
            builder: (context, snapshot) {
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const SizedBox.shrink();
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Trending Opportunities',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    height: 180,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: docs.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 12),
                      itemBuilder: (ctx, i) {
                        final d = docs[i];
                        final data = d.data();
                        final title = data['title']?.toString() ?? 'Untitled';
                        final org =
                            data['organization']?.toString() ??
                            data['institution']?.toString() ??
                            '';
                        final thumb = data['thumbnailUrl']?.toString();
                        return InkWell(
                          onTap: () {
                            ScholarshipService().incrementView(
                              opportunityId: d.id,
                            );
                            Navigator.pushNamed(
                              context,
                              AppRoutes.scholarshipDetail,
                              arguments: {'id': d.id, 'data': data},
                            );
                          },
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            width: 260,
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: Theme.of(
                                  context,
                                ).colorScheme.outlineVariant,
                              ),
                            ),
                            child: Row(
                              children: [
                                if (thumb != null && thumb.isNotEmpty)
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(8),
                                    child: Image.network(
                                      thumb,
                                      width: 64,
                                      height: 64,
                                      fit: BoxFit.cover,
                                    ),
                                  )
                                else
                                  const Icon(Icons.photo_outlined, size: 40),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Text(
                                        title,
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: Theme.of(
                                          context,
                                        ).textTheme.bodyMedium,
                                      ),
                                      if (org.isNotEmpty) ...[
                                        const SizedBox(height: 4),
                                        Text(
                                          org,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: Theme.of(
                                            context,
                                          ).textTheme.bodySmall,
                                        ),
                                      ],
                                      const SizedBox(height: 8),
                                      Align(
                                        alignment: Alignment.centerLeft,
                                        child: FilledButton.tonal(
                                          onPressed: () {
                                            ScholarshipService().incrementView(
                                              opportunityId: d.id,
                                            );
                                            Navigator.pushNamed(
                                              context,
                                              AppRoutes.scholarshipDetail,
                                              arguments: {
                                                'id': d.id,
                                                'data': data,
                                              },
                                            );
                                          },
                                          child: const Text('View'),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ],
              );
            },
          ),

          // Scholarship / Career Banners (moved below Start a post)
          SizedBox(
            height: 140,
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: FirebaseFirestore.instance
                  .collection('scholarships')
                  .where('featured', isEqualTo: true)
                  .orderBy('createdAt', descending: true)
                  .limit(5)
                  .snapshots(),
              builder: (context, snapshot) {
                final docs = snapshot.data?.docs ?? [];
                if (docs.isEmpty) {
                  return const SizedBox.shrink();
                }
                return PageView.builder(
                  controller: _bannerController,
                  itemCount: docs.length,
                  itemBuilder: (ctx, i) {
                    final d = docs[i].data();
                    return GestureDetector(
                      onTap: () => Navigator.pushNamed(
                        context,
                        AppRoutes.scholarshipList,
                      ),
                      child: Card(
                        color: isDark
                            ? Colors.blueGrey.shade900
                            : Colors.blue.shade50,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(radius),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      d['title'] ?? 'Featured opportunity',
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: Theme.of(
                                        context,
                                      ).textTheme.titleMedium,
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'Tap to explore scholarships',
                                      style: Theme.of(
                                        context,
                                      ).textTheme.bodySmall,
                                    ),
                                  ],
                                ),
                              ),
                              const Icon(Icons.chevron_right),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                );
              },
            ),
          ),

          // Recent posts snippet (header shown inside when items exist)
          const SizedBox.shrink(),
          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: FirebaseFirestore.instance
                .collection('posts')
                .orderBy('createdAt', descending: true)
                .limit(3)
                .snapshots(),
            builder: (context, snapshot) {
              final docs = snapshot.data?.docs ?? [];
              if (docs.isNotEmpty) {
                final latest = docs.last;
                if (_lastRecentPost == null ||
                    _lastRecentPost!.id != latest.id) {
                  WidgetsBinding.instance.addPostFrameCallback((_) {
                    if (!mounted) return;
                    _lastRecentPost = latest;
                    setState(() {});
                  });
                }
              }
              if (docs.isEmpty) {
                return const SizedBox.shrink();
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Recent posts',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  ...docs.map((d) {
                    final data = d.data();
                    return Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(radius),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Mentors card: no repost tag here; remove invalid reference
                            Row(
                              children: [
                                const CircleAvatar(
                                  radius: 16,
                                  child: Icon(Icons.person_outline),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          (data['authorName'] ?? 'Anonymous')
                                              as String,
                                          style: Theme.of(
                                            context,
                                          ).textTheme.labelLarge,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      _roleBadge(data['authorRole'] as String?),
                                    ],
                                  ),
                                ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      Formatters.timeAgoFrom(data['createdAt']),
                                      style: Theme.of(
                                        context,
                                      ).textTheme.bodySmall,
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            InkWell(
                              onTap: () => _openPost(d.reference),
                              child: Text(
                                _truncateWords(
                                  (data['text'] ?? '') as String,
                                  15,
                                ),
                              ),
                            ),
                            if ((data['imageUrl'] ?? '')
                                .toString()
                                .isNotEmpty) ...[
                              const SizedBox(height: 8),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: Image.network(
                                  data['imageUrl'],
                                  height: 160,
                                  fit: BoxFit.cover,
                                ),
                              ),
                            ],
                            if ((data['link'] ?? '').toString().isNotEmpty) ...[
                              const SizedBox(height: 8),
                              InkWell(
                                onTap: () {},
                                child: Row(
                                  children: [
                                    const Icon(Icons.link_outlined, size: 16),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        data['link'],
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.primary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            // Poll/Quiz widget
                            if ((data['type'] ?? 'text') != 'text' &&
                                (data['options'] ?? []).isNotEmpty) ...[
                              const SizedBox(height: 8),
                              Builder(
                                builder: (context) {
                                  final type =
                                      (data['type'] ?? 'poll') as String;
                                  final options =
                                      List<Map<String, dynamic>>.from(
                                        data['options'] as List,
                                      );
                                  final userVotes = Map<String, dynamic>.from(
                                    (data['userVotes'] ?? {}) as Map,
                                  );
                                  final uid =
                                      FirebaseAuth.instance.currentUser?.uid;
                                  final selected = uid != null
                                      ? userVotes[uid]
                                      : null;
                                  final total = options.fold<int>(
                                    0,
                                    (sum, o) =>
                                        sum + ((o['votes'] ?? 0) as int),
                                  );
                                  return Column(
                                    children: [
                                      for (
                                        int i = 0;
                                        i < options.length;
                                        i++
                                      ) ...[
                                        InkWell(
                                          onTap: selected == null
                                              ? () =>
                                                    _voteOnPost(d.reference, i)
                                              : null,
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 12,
                                              vertical: 10,
                                            ),
                                            decoration: BoxDecoration(
                                              border: Border.all(
                                                color: Colors.grey.shade300,
                                              ),
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                            ),
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        options[i]['text'] ??
                                                            'Option',
                                                      ),
                                                    ),
                                                    if (selected != null)
                                                      Text(
                                                        '${options[i]['votes'] ?? 0}',
                                                      ),
                                                  ],
                                                ),
                                                if (selected != null)
                                                  Padding(
                                                    padding:
                                                        const EdgeInsets.only(
                                                          top: 6,
                                                        ),
                                                    child: LinearProgressIndicator(
                                                      value: total > 0
                                                          ? ((options[i]['votes'] ??
                                                                        0)
                                                                    as int) /
                                                                total
                                                          : 0,
                                                    ),
                                                  ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                      ],
                                      if (type == 'quiz' && selected != null)
                                        Align(
                                          alignment: Alignment.centerLeft,
                                          child: Text(
                                            (data['correctIndex'] == selected)
                                                ? 'You selected the correct answer'
                                                : 'Your answer is incorrect',
                                            style: Theme.of(
                                              context,
                                            ).textTheme.bodySmall,
                                          ),
                                        ),
                                    ],
                                  );
                                },
                              ),
                            ],
                            const SizedBox(height: 8),
                            // Counters
                            Row(
                              children: [
                                Text(
                                  '${(data['likeCount'] ?? 0)} likes',
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                                const SizedBox(width: 12),
                                Text(
                                  '${(data['commentCount'] ?? 0)} comments',
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                                const SizedBox(width: 12),
                                Text(
                                  '${(data['repostCount'] ?? 0)} reposts',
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
                                    onTap: () => _toggleLike(d.reference),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.thumb_up_alt_outlined,
                                          size: 18,
                                        ),
                                        SizedBox(height: 4),
                                        Text(
                                          'Like',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: InkWell(
                                    onTap: () => _openPost(d.reference),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.mode_comment_outlined,
                                          size: 18,
                                        ),
                                        SizedBox(height: 4),
                                        Text(
                                          'Comment',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: InkWell(
                                    onTap: () => _repostPost(d.reference, data),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.repeat, size: 18),
                                        SizedBox(height: 4),
                                        Text(
                                          'Repost',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: InkWell(
                                    onTap: () => _toggleSave(d.reference),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.bookmark_border, size: 18),
                                        SizedBox(height: 4),
                                        Text(
                                          'Save',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ],
              );
            },
          ),

          const SizedBox(height: 16),
          const SizedBox.shrink(),
          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: FirebaseFirestore.instance
                .collection('forums')
                .orderBy('memberCount', descending: true)
                .limit(5)
                .snapshots(),
            builder: (context, snapshot) {
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const SizedBox.shrink();
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Trending forums',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  ...docs.map((d) {
                    final data = d.data();
                    return Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(radius),
                      ),
                      child: ListTile(
                        leading: const Icon(Icons.forum_outlined),
                        title: Text(data['name'] ?? 'Forum'),
                        subtitle: Text(data['description'] ?? ''),
                        trailing: FilledButton(
                          onPressed: () {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Joining forum soon...'),
                              ),
                            );
                          },
                          child: const Text('Join'),
                        ),
                      ),
                    );
                  }).toList(),
                ],
              );
            },
          ),

          const SizedBox(height: 16),
          const SizedBox.shrink(),
          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: FirebaseFirestore.instance
                .collection('classrooms')
                .orderBy('studentCount', descending: true)
                .limit(5)
                .snapshots(),
            builder: (context, snapshot) {
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const SizedBox.shrink();
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Active classrooms',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  ...docs.map((d) {
                    final data = d.data();
                    return Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(radius),
                      ),
                      child: ListTile(
                        leading: const Icon(Icons.class_outlined),
                        title: Text(data['subject'] ?? 'Classroom'),
                        subtitle: Text('Tutor: ${data['tutorName'] ?? '—'}'),
                        trailing: FilledButton(
                          onPressed: () {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Joining classroom soon...'),
                              ),
                            );
                          },
                          child: const Text('Join'),
                        ),
                      ),
                    );
                  }).toList(),
                ],
              );
            },
          ),

          const SizedBox(height: 16),
          const SizedBox.shrink(),
          SizedBox(
            height: 120,
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: FirebaseFirestore.instance
                  .collection('mentors')
                  .orderBy('featured', descending: true)
                  .limit(10)
                  .snapshots(),
              builder: (context, snapshot) {
                final docs = snapshot.data?.docs ?? [];
                if (docs.isEmpty) {
                  return const SizedBox.shrink();
                }
                return ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemBuilder: (ctx, i) {
                    final d = docs[i].data();
                    return Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(radius),
                      ),
                      child: Container(
                        width: 220,
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Mentors card does not use post data; remove repost tag
                            Row(
                              children: [
                                const CircleAvatar(
                                  radius: 16,
                                  child: Icon(Icons.person_outline),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    d['name'] ?? 'Mentor',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              d['field'] ?? '—',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                            const Spacer(),
                            Align(
                              alignment: Alignment.bottomRight,
                              child: FilledButton(
                                onPressed: () {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text('Connect request sent'),
                                    ),
                                  );
                                },
                                child: const Text('Connect'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                  separatorBuilder: (_, __) => const SizedBox(width: 12),
                  itemCount: docs.length,
                );
              },
            ),
          ),

          const SizedBox(height: 16),
          // Full posts feed at the end — only render if items exist
          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: (_lastRecentPost == null
                ? FirebaseFirestore.instance
                      .collection('posts')
                      .orderBy('createdAt', descending: true)
                      .limit(50)
                      .snapshots()
                : FirebaseFirestore.instance
                      .collection('posts')
                      .orderBy('createdAt', descending: true)
                      .startAfterDocument(_lastRecentPost!)
                      .limit(50)
                      .snapshots()),
            builder: (context, snapshot) {
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) return const SizedBox.shrink();
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'All posts',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  ...docs.map((d) {
                    final data = d.data();
                    return Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(radius),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const CircleAvatar(
                                  radius: 16,
                                  child: Icon(Icons.person_outline),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          (data['authorName'] ?? 'Anonymous')
                                              as String,
                                          style: Theme.of(
                                            context,
                                          ).textTheme.labelLarge,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      _roleBadge(data['authorRole'] as String?),
                                    ],
                                  ),
                                ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      Formatters.timeAgoFrom(data['createdAt']),
                                      style: Theme.of(
                                        context,
                                      ).textTheme.bodySmall,
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            InkWell(
                              onTap: () => _openPost(d.reference),
                              child: Text(
                                _truncateWords(
                                  (data['text'] ?? '') as String,
                                  15,
                                ),
                              ),
                            ),
                            if ((data['imageUrl'] ?? '')
                                .toString()
                                .isNotEmpty) ...[
                              const SizedBox(height: 8),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: Image.network(
                                  data['imageUrl'],
                                  height: 160,
                                  fit: BoxFit.cover,
                                ),
                              ),
                            ],
                            if ((data['link'] ?? '').toString().isNotEmpty) ...[
                              const SizedBox(height: 8),
                              InkWell(
                                onTap: () {},
                                child: Row(
                                  children: [
                                    const Icon(Icons.link_outlined, size: 16),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        data['link'],
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.primary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            if ((data['type'] ?? 'text') != 'text' &&
                                (data['options'] ?? []).isNotEmpty) ...[
                              const SizedBox(height: 8),
                              Builder(
                                builder: (context) {
                                  final type =
                                      (data['type'] ?? 'poll') as String;
                                  final options =
                                      List<Map<String, dynamic>>.from(
                                        data['options'] as List,
                                      );
                                  final userVotes = Map<String, dynamic>.from(
                                    (data['userVotes'] ?? {}) as Map,
                                  );
                                  final uid =
                                      FirebaseAuth.instance.currentUser?.uid;
                                  final selected = uid != null
                                      ? userVotes[uid]
                                      : null;
                                  final total = options.fold<int>(
                                    0,
                                    (sum, o) =>
                                        sum + ((o['votes'] ?? 0) as int),
                                  );
                                  return Column(
                                    children: [
                                      for (
                                        int i = 0;
                                        i < options.length;
                                        i++
                                      ) ...[
                                        InkWell(
                                          onTap: selected == null
                                              ? () =>
                                                    _voteOnPost(d.reference, i)
                                              : null,
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 12,
                                              vertical: 10,
                                            ),
                                            decoration: BoxDecoration(
                                              border: Border.all(
                                                color: Colors.grey.shade300,
                                              ),
                                              borderRadius:
                                                  BorderRadius.circular(12),
                                            ),
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        options[i]['text'] ??
                                                            'Option',
                                                      ),
                                                    ),
                                                    if (selected != null)
                                                      Text(
                                                        '${options[i]['votes'] ?? 0}',
                                                      ),
                                                  ],
                                                ),
                                                if (selected != null)
                                                  Padding(
                                                    padding:
                                                        const EdgeInsets.only(
                                                          top: 6,
                                                        ),
                                                    child: LinearProgressIndicator(
                                                      value: total > 0
                                                          ? ((options[i]['votes'] ??
                                                                        0)
                                                                    as int) /
                                                                total
                                                          : 0,
                                                    ),
                                                  ),
                                              ],
                                            ),
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                      ],
                                      if (type == 'quiz' && selected != null)
                                        Align(
                                          alignment: Alignment.centerLeft,
                                          child: Text(
                                            (data['correctIndex'] == selected)
                                                ? 'You selected the correct answer'
                                                : 'Your answer is incorrect',
                                            style: Theme.of(
                                              context,
                                            ).textTheme.bodySmall,
                                          ),
                                        ),
                                    ],
                                  );
                                },
                              ),
                            ],
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Text(
                                  '${(data['likeCount'] ?? 0)} likes',
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                                const SizedBox(width: 12),
                                Text(
                                  '${(data['commentCount'] ?? 0)} comments',
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                                const SizedBox(width: 12),
                                Text(
                                  '${(data['repostCount'] ?? 0)} reposts',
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
                                    onTap: () => _toggleLike(d.reference),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.thumb_up_alt_outlined,
                                          size: 18,
                                        ),
                                        SizedBox(height: 4),
                                        Text(
                                          'Like',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: InkWell(
                                    onTap: () => _openPost(d.reference),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.mode_comment_outlined,
                                          size: 18,
                                        ),
                                        SizedBox(height: 4),
                                        Text(
                                          'Comment',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: InkWell(
                                    onTap: () => _repostPost(d.reference, data),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.repeat, size: 18),
                                        SizedBox(height: 4),
                                        Text(
                                          'Repost',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: InkWell(
                                    onTap: () => _toggleSave(d.reference),
                                    child: const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.bookmark_border, size: 18),
                                        SizedBox(height: 4),
                                        Text(
                                          'Save',
                                          style: TextStyle(fontSize: 11),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
