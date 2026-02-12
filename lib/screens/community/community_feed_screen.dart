import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../widgets/appbar_global.dart';
import '../../services/community_service.dart';
import '../../models/community_hub_model.dart';
import '../../widgets/community/post_card.dart';

import '../../widgets/community/create_post_sheet.dart';
import 'hub_detail_screen.dart';
import 'create_hub_screen.dart';

class CommunityFeedScreen extends StatefulWidget {
  const CommunityFeedScreen({super.key});

  @override
  State<CommunityFeedScreen> createState() => _CommunityFeedScreenState();
}

class _CommunityFeedScreenState extends State<CommunityFeedScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  String? _userRole;
  String _selectedFilter = 'All';

  // Hub Search State
  final TextEditingController _hubSearchController = TextEditingController();
  String _hubSearchQuery = '';
  String _hubSelectedCategory = 'All';

  // Cache hubs to prevent reloading on every build
  List<CommunityHub> _allHubs = [];
  bool _isLoadingHubs = true;
  final CommunityService _communityService = CommunityService();

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) setState(() {});
    });
    _fetchUserRole();
    _fetchHubs();
  }

  Future<void> _fetchHubs() async {
    if (!mounted) return;
    setState(() => _isLoadingHubs = true);

    try {
      final hubs = await _communityService.getHubs();
      if (mounted) {
        setState(() {
          _allHubs = hubs;
          _isLoadingHubs = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoadingHubs = false);
        // Build error handling if needed, or just show empty
        debugPrint('Error fetching hubs: $e');
      }
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    _hubSearchController.dispose();
    super.dispose();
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
      backgroundColor: Colors.transparent,
      builder: (context) => CreatePostSheet(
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

      txn.update(ref, {'likedBy': likedBy, 'likeCount': likedBy.length});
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
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Post unsaved')));
      }
    } else {
      await savedRef.set({
        'postRef': ref,
        'savedAt': FieldValue.serverTimestamp(),
      });
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Post saved!')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool isMentorOrAdmin =
        _userRole == 'mentor' || _userRole == 'admin' || _userRole == 'tutor';

    return GradientScaffold(
      appBar: const AppbarGlobal(),
      body: Column(
        children: [
          Container(
            color: Theme.of(context).scaffoldBackgroundColor,
            child: TabBar(
              controller: _tabController,
              labelColor: Theme.of(context).primaryColor,
              unselectedLabelColor: Colors.grey,
              indicatorColor: Theme.of(context).primaryColor,
              tabs: const [
                Tab(text: 'Explore'),
                Tab(text: 'Hubs'),
              ],
            ),
          ),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [_buildFeedView(), _buildHubsView()],
            ),
          ),
        ],
      ),
      floatingActionButton: _buildFab(isMentorOrAdmin),
    );
  }

  Widget? _buildFab(bool isMentorOrAdmin) {
    if (_tabController.index == 0) {
      // Explore Tab - Create Post (Global)
      // Anyone signed in can technically post to global feed if rules allow?
      // Assuming 'mentor' check was for specific privilegs, but usually users can post.
      // If previous code restricted to mentor, we keep it or expand.
      // Previous code: _userRole == 'mentor' -> Create Post.
      // Let's keep it restricted if that was the intent, or relax it.
      // User request implies "post to global" might be restricted?
      // "Admin account ... can contribute or delete post"
      // Let's assume global feed is for everyone or just mentors?
      // Original code: _userRole == 'mentor' ? ... : null.
      // So only mentors could post.
      return isMentorOrAdmin
          ? FloatingActionButton.extended(
              onPressed: _startPost,
              icon: const Icon(Icons.create),
              label: const Text('Create Post'),
            )
          : null;
    } else {
      // Hubs Tab - Create Hub (Mentors/Admins only)
      return isMentorOrAdmin
          ? FloatingActionButton.extended(
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const CreateHubScreen()),
                );
              },
              icon: const Icon(Icons.add),
              label: const Text('Create Hub'),
            )
          : null;
    }
  }

  Widget _buildHubsView() {
    final CommunityService _communityService = CommunityService();

    return Column(
      children: [
        // Hub Search & Filter Section
        Container(
          color: Theme.of(context).cardColor,
          padding: const EdgeInsets.only(bottom: 8),
          child: Column(
            children: [
              // Search Bar
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                child: TextField(
                  controller: _hubSearchController,
                  decoration: InputDecoration(
                    hintText: 'Search hubs...',
                    prefixIcon: const Icon(Icons.search),
                    filled: true,
                    fillColor: Theme.of(context).scaffoldBackgroundColor,
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 0,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(24),
                      borderSide: BorderSide.none,
                    ),
                  ),
                  onChanged: (value) {
                    setState(() {
                      _hubSearchQuery = value;
                    });
                  },
                ),
              ),

              // Filter Chips
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  children: [
                    _FilterChip(
                      label: 'All',
                      isSelected: _hubSelectedCategory == 'All',
                      onTap: () => setState(() => _hubSelectedCategory = 'All'),
                    ),
                    const SizedBox(width: 8),
                    _FilterChip(
                      label: 'Tech',
                      isSelected: _hubSelectedCategory == 'Tech',
                      onTap: () =>
                          setState(() => _hubSelectedCategory = 'Tech'),
                    ),
                    const SizedBox(width: 8),
                    _FilterChip(
                      label: 'Career',
                      isSelected: _hubSelectedCategory == 'Career',
                      onTap: () =>
                          setState(() => _hubSelectedCategory = 'Career'),
                    ),
                    const SizedBox(width: 8),
                    _FilterChip(
                      label: 'Study',
                      isSelected: _hubSelectedCategory == 'Study',
                      onTap: () =>
                          setState(() => _hubSelectedCategory = 'Study'),
                    ),
                    const SizedBox(width: 8),
                    _FilterChip(
                      label: 'Mentorship',
                      isSelected: _hubSelectedCategory == 'Mentorship',
                      onTap: () =>
                          setState(() => _hubSelectedCategory = 'Mentorship'),
                    ),
                    const SizedBox(width: 8),
                    _FilterChip(
                      label: 'General',
                      isSelected: _hubSelectedCategory == 'General',
                      onTap: () =>
                          setState(() => _hubSelectedCategory = 'General'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        // Hubs Grid
        Expanded(
          child: Builder(
            builder: (context) {
              if (_isLoadingHubs) {
                return const Center(child: CircularProgressIndicator());
              }

              if (_allHubs.isEmpty) {
                return const Center(child: Text('No hubs available'));
              }

              // Client-side filtering
              final filteredHubs = _allHubs.where((hub) {
                // Name filter
                final nameMatches = hub.name.toLowerCase().contains(
                  _hubSearchQuery.toLowerCase(),
                );

                // Category filter
                final categoryMatches =
                    _hubSelectedCategory == 'All' ||
                    hub.topics.any(
                      (t) =>
                          t.toLowerCase() == _hubSelectedCategory.toLowerCase(),
                    );

                return nameMatches && categoryMatches;
              }).toList();

              if (filteredHubs.isEmpty) {
                return Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.search_off, size: 60, color: Colors.grey[400]),
                      const SizedBox(height: 16),
                      Text(
                        'No hubs found matching your criteria',
                        style: TextStyle(color: Colors.grey[600]),
                      ),
                    ],
                  ),
                );
              }

              final user = FirebaseAuth.instance.currentUser;

              return StreamBuilder<List<String>>(
                stream: user != null
                    ? _communityService.getUserJoinedHubIds(user.uid)
                    : Stream.value([]),
                builder: (context, joinedSnapshot) {
                  final joinedHubs = joinedSnapshot.data ?? [];

                  return GridView.builder(
                    padding: const EdgeInsets.all(16),
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          childAspectRatio: 0.72,
                          crossAxisSpacing: 16,
                          mainAxisSpacing: 16,
                        ),
                    itemCount: filteredHubs.length,
                    itemBuilder: (context, index) {
                      final hub = filteredHubs[index];
                      final isJoined = joinedHubs.contains(hub.id);

                      return GestureDetector(
                        onTap: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => HubDetailScreen(hub: hub),
                            ),
                          );
                        },
                        child: Container(
                          decoration: BoxDecoration(
                            color: Theme.of(context).cardColor,
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withOpacity(0.05),
                                blurRadius: 8,
                                offset: const Offset(0, 4),
                              ),
                            ],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(
                                flex: 3,
                                child: ClipRRect(
                                  borderRadius: const BorderRadius.vertical(
                                    top: Radius.circular(16),
                                  ),
                                  child: Image.network(
                                    hub.coverImageUrl,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) =>
                                        Container(color: Colors.grey[300]),
                                  ),
                                ),
                              ),
                              Expanded(
                                flex: 2,
                                child: Padding(
                                  padding: const EdgeInsets.all(8),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            hub.name,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.bold,
                                              fontSize: 16,
                                            ),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            '${hub.memberCount} members',
                                            style: TextStyle(
                                              fontSize: 12,
                                              color: Colors.grey[600],
                                            ),
                                          ),
                                        ],
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 4,
                                        ),
                                        decoration: BoxDecoration(
                                          color: isJoined
                                              ? Colors.green.withOpacity(0.1)
                                              : Theme.of(
                                                  context,
                                                ).primaryColor.withOpacity(0.1),
                                          borderRadius: BorderRadius.circular(
                                            12,
                                          ),
                                          border: isJoined
                                              ? Border.all(
                                                  color: Colors.green
                                                      .withOpacity(0.5),
                                                  width: 1,
                                                )
                                              : null,
                                        ),
                                        child: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: [
                                            if (isJoined)
                                              const Padding(
                                                padding: EdgeInsets.only(
                                                  right: 4,
                                                ),
                                                child: Icon(
                                                  Icons.check,
                                                  size: 14,
                                                  color: Colors.green,
                                                ),
                                              ),
                                            Text(
                                              isJoined ? 'Joined' : 'Join',
                                              style: TextStyle(
                                                color: isJoined
                                                    ? Colors.green
                                                    : Theme.of(
                                                        context,
                                                      ).primaryColor,
                                                fontSize: 12,
                                                fontWeight: FontWeight.bold,
                                              ),
                                              textAlign: TextAlign.center,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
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
            },
          ),
        ),
      ],
    );
  }

  Widget _buildFeedView() {
    return StreamBuilder<QuerySnapshot>(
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
        // Error state
        if (snapshot.hasError) {
          return Center(child: Text('Error: ${snapshot.error}'));
        }

        // Loading state
        if (!snapshot.hasData) {
          return Column(
            children: [
              _buildCreatePostInput(),
              _buildFilterChips(),
              const Expanded(child: Center(child: CircularProgressIndicator())),
            ],
          );
        }

        final posts = snapshot.data!.docs;
        final user = FirebaseAuth.instance.currentUser;
        final currentUserId = user?.uid;

        return CustomScrollView(
          physics: const BouncingScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(
              child: Column(
                children: [_buildCreatePostInput(), _buildFilterChips()],
              ),
            ),
            if (posts.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: Center(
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
                        style: TextStyle(fontSize: 18, color: Colors.grey[600]),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Be the first to share something!',
                        style: TextStyle(color: Colors.grey[500]),
                      ),
                    ],
                  ),
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate((context, index) {
                    final doc = posts[index];
                    final data = doc.data() as Map<String, dynamic>;

                    // Safely handle likedBy which might be Map or List
                    final likedByData = data['likedBy'];
                    List<String> likedBy;
                    if (likedByData is List) {
                      likedBy = List<String>.from(likedByData);
                    } else if (likedByData is Map) {
                      likedBy = (likedByData as Map).keys
                          .cast<String>()
                          .toList();
                    } else {
                      likedBy = [];
                    }

                    final isLiked =
                        currentUserId != null &&
                        likedBy.contains(currentUserId);

                    return PostCard(
                      data: data,
                      postId: doc.id,
                      postRef: doc.reference,
                      isLiked: isLiked,
                      currentUserId: currentUserId,
                      onLike: () => _toggleLike(doc.reference),
                      onSave: () => _toggleSave(doc.reference),
                      onTogglePin:
                          (_userRole == 'admin' || _userRole == 'mentor')
                          ? () async {
                              try {
                                await _communityService
                                    .toggleGlobalPostPinStatus(
                                      doc.id,
                                      data['isPinned'] == true,
                                    );
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        data['isPinned'] == true
                                            ? 'Post unpinned'
                                            : 'Post pinned to top',
                                      ),
                                    ),
                                  );
                                }
                              } catch (e) {
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(content: Text('Error: $e')),
                                  );
                                }
                              }
                            }
                          : null,
                    );
                  }, childCount: posts.length),
                ),
              ),
            const SliverPadding(padding: EdgeInsets.only(bottom: 80)),
          ],
        );
      },
    );
  }

  Widget _buildFilterChips() {
    return SingleChildScrollView(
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
        final borderColor = isDark
            ? Colors.grey.shade700
            : Colors.grey.shade400;
        final textColor = isDark ? Colors.grey.shade300 : Colors.grey.shade600;
        final dividerColor = isDark
            ? Colors.grey.shade800
            : Colors.grey.shade200;
        final avatarBgColor = isDark
            ? Colors.grey.shade800
            : Colors.grey.shade200;
        final avatarTextColor = isDark
            ? Colors.grey.shade300
            : Colors.grey.shade700;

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
                        backgroundImage: photoUrl != null
                            ? NetworkImage(photoUrl)
                            : null,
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
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(24),
                            border: Border.all(color: borderColor),
                          ),
                          child: Text(
                            'Start a post',
                            style: TextStyle(color: textColor, fontSize: 15),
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
      backgroundColor: Colors.transparent,
      builder: (context) => CreatePostSheet(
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
