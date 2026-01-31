import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

import 'package:firebase_auth/firebase_auth.dart';
import '../../models/community_hub_model.dart';
import '../../services/community_service.dart';
import '../../widgets/community/post_card.dart';
import '../../widgets/community/create_post_sheet.dart';
import '../../services/mentor_service.dart';
import '../../models/mentor_model.dart';
import '../mentorship/mentor_profile_screen.dart';

class HubDetailScreen extends StatefulWidget {
  final CommunityHub hub;

  const HubDetailScreen({Key? key, required this.hub}) : super(key: key);

  @override
  State<HubDetailScreen> createState() => _HubDetailScreenState();
}

class _HubDetailScreenState extends State<HubDetailScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final MentorService _mentorService = MentorService();
  final CommunityService _communityService = CommunityService(); // Use service
  bool _isJoined = false;
  bool _isLoading = true; // Add loading state

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _checkJoinStatus();
  }

  Future<void> _checkJoinStatus() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      final joined = await _communityService.isHubJoined(
        user.uid,
        widget.hub.id,
      );
      if (mounted) {
        setState(() {
          _isJoined = joined;
          _isLoading = false;
        });
      }
    } else {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _toggleJoin() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to join hubs.')),
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      if (_isJoined) {
        await _communityService.leaveHub(user.uid, widget.hub.id);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Left community hub')));
        }
      } else {
        await _communityService.joinHub(user.uid, widget.hub.id);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Joined community hub!')),
          );
        }
      }

      if (mounted) {
        setState(() {
          _isJoined = !_isJoined;
          _isLoading = false;
        });
      }
    } catch (e) {
      debugPrint('Error toggling join: $e');
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: NestedScrollView(
        headerSliverBuilder: (context, innerBoxIsScrolled) {
          return [
            SliverAppBar(
              expandedHeight: 200,
              pinned: true,
              flexibleSpace: FlexibleSpaceBar(
                background: Stack(
                  fit: StackFit.expand,
                  children: [
                    Image.network(
                      widget.hub.coverImageUrl,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) =>
                          Container(color: Colors.grey),
                    ),
                    Container(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                          colors: [
                            Colors.transparent,
                            Colors.black.withOpacity(0.7),
                          ],
                        ),
                      ),
                    ),
                    Positioned(
                      bottom: 16,
                      left: 16,
                      right: 16,
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(4),
                            decoration: const BoxDecoration(
                              color: Colors.white,
                              shape: BoxShape.circle,
                            ),
                            child: CircleAvatar(
                              radius: 24,
                              backgroundImage: NetworkImage(widget.hub.iconUrl),
                              onBackgroundImageError: (_, __) {},
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  widget.hub.name,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                Text(
                                  '${widget.hub.memberCount} members',
                                  style: const TextStyle(
                                    color: Colors.white70,
                                    fontSize: 14,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                Padding(
                  padding: const EdgeInsets.only(right: 16),
                  child: Center(
                    child: ElevatedButton(
                      onPressed: _toggleJoin,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _isJoined
                            ? Colors.grey[800]
                            : theme.primaryColor,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(20),
                        ),
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        elevation: 0,
                      ),
                      child: _isLoading
                          ? const SizedBox(
                              height: 20,
                              width: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : Text(_isJoined ? 'Joined' : 'Join'),
                    ),
                  ),
                ),
              ],
            ),

            SliverPersistentHeader(
              delegate: _SliverAppBarDelegate(
                TabBar(
                  controller: _tabController,
                  labelColor: theme.primaryColor,
                  unselectedLabelColor: Colors.grey,
                  indicatorColor: theme
                      .primaryColor, // Ensure this property exists on TabBar
                  tabs: const [
                    Tab(text: 'Feed'),
                    Tab(text: 'Resources'),
                    Tab(text: 'Mentors'),
                    Tab(text: 'Events'),
                  ],
                ),
              ),
              pinned: true,
            ),
          ];
        },
        body: TabBarView(
          controller: _tabController,
          children: [
            _buildFeedTab(context),
            _buildResourcesTab(context),
            _buildMentorsTab(context),
            _buildEventsTab(context),
          ],
        ),
      ),
      floatingActionButton: _tabController.index == 0 && _isJoined
          ? FloatingActionButton(
              onPressed: () => _showCreatePostSheet(context),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  void _showCreatePostSheet(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => CreatePostSheet(
        userId: user.uid,
        userName: user.displayName ?? 'User',
        hubId: widget.hub.id,
      ),
    );
  }

  Widget _buildFeedTab(BuildContext context) {
    return StreamBuilder<QuerySnapshot>(
      stream: _communityService.getHubPostsStream(widget.hub.id),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.forum_outlined, size: 60, color: Colors.grey[400]),
                const SizedBox(height: 16),
                Text(
                  'No discussions in ${widget.hub.name} yet.',
                  style: TextStyle(color: Colors.grey[600]),
                ),
                if (_isJoined)
                  TextButton.icon(
                    onPressed: () => _showCreatePostSheet(context),
                    icon: const Icon(Icons.add),
                    label: const Text('Start a discussion'),
                  ),
              ],
            ),
          );
        }

        final user = FirebaseAuth.instance.currentUser;
        final currentUserId = user?.uid;

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: snapshot.data!.docs.length,
          itemBuilder: (context, index) {
            final doc = snapshot.data!.docs[index];
            final data = doc.data() as Map<String, dynamic>;
            final isLiked =
                (data['likedBy'] as List<dynamic>?)?.contains(currentUserId) ??
                false;

            return PostCard(
              data: data,
              postId: doc.id,
              postRef: doc.reference,
              isLiked: isLiked,
              currentUserId: currentUserId,
              onLike: () => _handleLike(doc.reference, isLiked, currentUserId),
              onSave: () {}, // TODO: Implement save
            );
          },
        );
      },
    );
  }

  Future<void> _handleLike(
    DocumentReference postRef,
    bool isLiked,
    String? userId,
  ) async {
    if (userId == null) return;

    final batch = FirebaseFirestore.instance.batch();
    if (isLiked) {
      batch.update(postRef, {
        'likeCount': FieldValue.increment(-1),
        'likedBy': FieldValue.arrayRemove([userId]),
      });
    } else {
      batch.update(postRef, {
        'likeCount': FieldValue.increment(1),
        'likedBy': FieldValue.arrayUnion([userId]),
      });
    }
    await batch.commit();
  }

  Widget _buildResourcesTab(BuildContext context) {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _communityService.getHubResources(widget.hub.id),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final resources = snapshot.data ?? [];

        if (resources.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.folder_off, size: 60, color: Colors.grey[400]),
                const SizedBox(height: 16),
                const Text('No resources available yet.'),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: resources.length,
          itemBuilder: (context, index) {
            final res = resources[index];
            return Card(
              elevation: 0,
              margin: const EdgeInsets.only(bottom: 12),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: Colors.grey.withOpacity(0.2)),
              ),
              child: ListTile(
                leading: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: Colors.blue.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(
                    _getResourceIcon(res['type']),
                    color: Colors.blue,
                  ),
                ),
                title: Text(
                  res['title'] ?? 'Untitled',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                subtitle: Text(
                  '${res['type']} • ${res['size'] ?? res['source']}',
                ),
                trailing: const Icon(
                  Icons.download_rounded,
                  color: Colors.grey,
                ),
                onTap: () {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Downloading resource...')),
                  );
                },
              ),
            );
          },
        );
      },
    );
  }

  IconData _getResourceIcon(String? type) {
    switch (type) {
      case 'PDF':
        return Icons.picture_as_pdf;
      case 'Link':
        return Icons.link;
      case 'Video':
        return Icons.play_circle_outline;
      default:
        return Icons.description;
    }
  }

  Widget _buildMentorsTab(BuildContext context) {
    return FutureBuilder<List<MentorModel>>(
      future: _mentorService.getMentorsByTopics(widget.hub.topics),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final mentors = snapshot.data ?? [];

        if (mentors.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.person_off, size: 60, color: Colors.grey[400]),
                const SizedBox(height: 16),
                const Text('No mentors found for this hub yet.'),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: mentors.length,
          itemBuilder: (context, index) {
            final mentor = mentors[index];
            return Card(
              elevation: 0,
              margin: const EdgeInsets.only(bottom: 12),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: Colors.grey.withOpacity(0.2)),
              ),
              child: ListTile(
                leading: CircleAvatar(
                  child: Text(
                    mentor.userId.isNotEmpty ? mentor.userId[0] : 'M',
                  ), // Fallback if no name
                ),
                title: Text(
                  'Mentor ${mentor.id.substring(0, 5)}',
                ), // Use ID/Name
                subtitle: Text(
                  '${mentor.yearsExperience} years exp • ${mentor.expertise.take(2).join(", ")}',
                ),
                trailing: OutlinedButton(
                  onPressed: () {
                    // Navigate to mentor profile
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => MentorProfileScreen(
                          mentorId: mentor.id,
                          mentorData: mentor.toMap(),
                        ),
                      ),
                    );
                  },
                  child: const Text('View'),
                ),
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildEventsTab(BuildContext context) {
    // MOCK DATA for Events
    final events = [
      {
        'title': 'Weekly AMA Session',
        'date': 'Fri, Oct 24 • 6:00 PM',
        'attendees': '120',
      },
      {
        'title': 'Portfolio Review',
        'date': 'Sat, Oct 25 • 2:00 PM',
        'attendees': '45',
      },
    ];

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: events.length,
      itemBuilder: (context, index) {
        final event = events[index];
        return Card(
          elevation: 0,
          margin: const EdgeInsets.only(bottom: 12),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: BorderSide(color: Colors.grey.withOpacity(0.2)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  event['date']!.toUpperCase(),
                  style: TextStyle(
                    color: Theme.of(context).primaryColor,
                    fontWeight: FontWeight.bold,
                    fontSize: 12,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  event['title']!,
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 18,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Icon(Icons.people, size: 16, color: Colors.grey[600]),
                    const SizedBox(width: 4),
                    Text(
                      '${event['attendees']} attending',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                    const Spacer(),
                    ElevatedButton(
                      onPressed: () {},
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size(80, 36),
                      ),
                      child: const Text('RSVP'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _SliverAppBarDelegate extends SliverPersistentHeaderDelegate {
  final TabBar _tabBar;

  _SliverAppBarDelegate(this._tabBar);

  @override
  double get minExtent => _tabBar.preferredSize.height + 1; // +1 for border
  @override
  double get maxExtent => _tabBar.preferredSize.height + 1;

  @override
  Widget build(
    BuildContext context,
    double shrinkOffset,
    bool overlapsContent,
  ) {
    final theme = Theme.of(context);
    return Container(
      color: theme.scaffoldBackgroundColor,
      child: Column(
        children: [
          _tabBar,
          Divider(height: 1, color: Colors.grey.withOpacity(0.2)),
        ],
      ),
    );
  }

  @override
  bool shouldRebuild(_SliverAppBarDelegate oldDelegate) {
    return false;
  }
}

// Removed _SimplePostCard
