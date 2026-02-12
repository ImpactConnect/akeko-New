import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

import 'package:firebase_auth/firebase_auth.dart';
import '../../models/community_hub_model.dart';
import '../../services/community_service.dart';
import '../../widgets/community/post_card.dart';
import '../../widgets/community/create_post_sheet.dart';

import '../mentorship/mentor_profile_screen.dart';
import 'manage_hub_requests_screen.dart';
import 'create_hub_screen.dart';
import '../admin/admin_hub_members_screen.dart';
import '../../models/hub_resource_model.dart';
import '../../widgets/community/hub_resource_card.dart';
import '../../widgets/community/upload_resource_sheet.dart';
import '../../models/hub_event_model.dart';
import '../../widgets/community/hub_event_card.dart';

import '../../widgets/community/create_event_sheet.dart';
import '../../models/moderation_report_model.dart';
import '../../widgets/common/report_reason_sheet.dart';

class HubDetailScreen extends StatefulWidget {
  final CommunityHub hub;

  const HubDetailScreen({Key? key, required this.hub}) : super(key: key);

  @override
  State<HubDetailScreen> createState() => _HubDetailScreenState();
}

enum HubJoinStatus { notJoined, joined, pending }

class _HubDetailScreenState extends State<HubDetailScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  final CommunityService _communityService = CommunityService();
  HubJoinStatus _joinStatus = HubJoinStatus.notJoined;
  bool _isLoading = true;
  String? _userRole;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) {
        setState(() {}); // Rebuild FAB when tab changes settled
      }
    });
    _checkJoinStatus();
  }

  Future<void> _checkJoinStatus() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      final joined = await _communityService.isHubJoined(
        user.uid,
        widget.hub.id,
      );

      HubJoinStatus status = HubJoinStatus.notJoined;
      if (joined) {
        status = HubJoinStatus.joined;
      } else if (widget.hub.isPrivate) {
        // Check pending request
        final hasPending = await _communityService.hasPendingRequest(
          user.uid,
          widget.hub.id,
        );
        if (hasPending) status = HubJoinStatus.pending;
      }

      // Check user role
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();

      if (mounted) {
        setState(() {
          _joinStatus = status;
          _userRole = userDoc.data()?['role'];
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
      if (_joinStatus == HubJoinStatus.joined) {
        await _communityService.leaveHub(user.uid, widget.hub.id);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Left community hub')));
          setState(() => _joinStatus = HubJoinStatus.notJoined);
        }
      } else if (_joinStatus == HubJoinStatus.pending) {
        // Cancel request? For now just show message or implement cancel
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Request is already pending.')),
        );
      } else {
        // Not Joined
        if (widget.hub.isPrivate) {
          await _communityService.requestJoinHub(user.uid, widget.hub.id);
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Request sent! Waiting for approval.'),
              ),
            );
            setState(() => _joinStatus = HubJoinStatus.pending);
          }
        } else {
          await _communityService.joinHub(user.uid, widget.hub.id);
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Joined community hub!')),
            );
            setState(() => _joinStatus = HubJoinStatus.joined);
          }
        }
      }
    } catch (e) {
      debugPrint('Error toggling join: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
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
                                const SizedBox(height: 4),
                                Row(
                                  children: [
                                    Text(
                                      '${widget.hub.memberCount} members',
                                      style: const TextStyle(
                                        color: Colors.white70,
                                        fontSize: 14,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    GestureDetector(
                                      onTap: () {
                                        Navigator.push(
                                          context,
                                          MaterialPageRoute(
                                            builder: (_) =>
                                                AdminHubMembersScreen(
                                                  hub: widget.hub,
                                                  readOnly: !_canManageHub(),
                                                ),
                                          ),
                                        );
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: Colors.white.withOpacity(0.2),
                                          borderRadius: BorderRadius.circular(
                                            12,
                                          ),
                                        ),
                                        child: const Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Text(
                                              'View Members',
                                              style: TextStyle(
                                                color: Colors.white,
                                                fontSize: 12,
                                                fontWeight: FontWeight.bold,
                                              ),
                                            ),
                                            SizedBox(width: 4),
                                            Icon(
                                              Icons.arrow_forward_ios,
                                              size: 10,
                                              color: Colors.white,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: Colors.black.withOpacity(0.3),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(
                                      color: Colors.white.withOpacity(0.2),
                                    ),
                                  ),
                                  child: const Row(
                                    children: [
                                      Icon(
                                        Icons.info_outline,
                                        color: Colors.white70,
                                        size: 16,
                                      ),
                                      SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          'Please keep discussions relevant to the group.',
                                          style: TextStyle(
                                            color: Colors.white,
                                            fontSize: 12,
                                            fontStyle: FontStyle.italic,
                                          ),
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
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
                  ],
                ),
              ),
              actions: [
                PopupMenuButton<String>(
                  onSelected: (value) {
                    switch (value) {
                      case 'edit':
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) =>
                                CreateHubScreen(existingHub: widget.hub),
                          ),
                        );
                        break;
                      case 'members':
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) =>
                                AdminHubMembersScreen(hub: widget.hub),
                          ),
                        );
                        break;
                      case 'requests':
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => ManageHubRequestsScreen(
                              hubId: widget.hub.id,
                              hubName: widget.hub.name,
                            ),
                          ),
                        );
                        break;
                      case 'report':
                        _reportHub(context);
                        break;
                    }
                  },
                  itemBuilder: (BuildContext context) {
                    final List<PopupMenuEntry<String>> items = [];

                    if (_canManageHub()) {
                      items.add(
                        const PopupMenuItem<String>(
                          value: 'edit',
                          child: Row(
                            children: [
                              Icon(Icons.edit, size: 20, color: Colors.grey),
                              SizedBox(width: 8),
                              Text('Edit Hub Details'),
                            ],
                          ),
                        ),
                      );
                      items.add(
                        const PopupMenuItem<String>(
                          value: 'members',
                          child: Row(
                            children: [
                              Icon(Icons.people, size: 20, color: Colors.grey),
                              SizedBox(width: 8),
                              Text('Manage Members'),
                            ],
                          ),
                        ),
                      );
                      if (widget.hub.isPrivate) {
                        items.add(
                          const PopupMenuItem<String>(
                            value: 'requests',
                            child: Row(
                              children: [
                                Icon(
                                  Icons.person_add,
                                  size: 20,
                                  color: Colors.grey,
                                ),
                                SizedBox(width: 8),
                                Text('Join Requests'),
                              ],
                            ),
                          ),
                        );
                      }
                    }

                    items.add(
                      const PopupMenuItem<String>(
                        value: 'report',
                        child: Row(
                          children: [
                            Icon(Icons.flag, size: 20, color: Colors.red),
                            SizedBox(width: 8),
                            Text(
                              'Report Hub',
                              style: TextStyle(color: Colors.red),
                            ),
                          ],
                        ),
                      ),
                    );

                    return items;
                  },
                ),
                Padding(
                  padding: const EdgeInsets.only(right: 16),
                  child: Center(
                    child: ElevatedButton(
                      onPressed: _joinStatus == HubJoinStatus.pending
                          ? null
                          : _toggleJoin,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _joinStatus == HubJoinStatus.joined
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
                          : Text(_getJoinButtonText()),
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
                  indicatorColor: theme.primaryColor,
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
        body: _shouldShowContent()
            ? TabBarView(
                controller: _tabController,
                children: [
                  _buildFeedTab(context),
                  _buildResourcesTab(context),
                  _buildMentorsTab(context),
                  _buildEventsTab(context),
                ],
              )
            : _buildPrivateHubView(),
      ),

      floatingActionButton:
          _tabController.index == 0 && _joinStatus == HubJoinStatus.joined
          ? FloatingActionButton(
              onPressed: () => _showCreatePostSheet(context),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  bool _canManageHub() {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return false;
    // Admin, Creator, or Hub Admin/Mentor
    // Allow joined mentors to manage resources and members
    if (_userRole == 'admin' || widget.hub.creatorId == user.uid) return true;
    if (_userRole == 'mentor' && _joinStatus == HubJoinStatus.joined)
      return true;
    return false;
  }

  String _getJoinButtonText() {
    switch (_joinStatus) {
      case HubJoinStatus.joined:
        return 'Joined';
      case HubJoinStatus.pending:
        return 'Pending';
      case HubJoinStatus.notJoined:
        return widget.hub.isPrivate ? 'Request' : 'Join';
    }
  }

  bool _shouldShowContent() {
    if (!widget.hub.isPrivate) return true;
    if (_joinStatus == HubJoinStatus.joined) return true;
    // Also allow global admins to see content
    if (_userRole == 'admin') return true;
    return false;
  }

  Widget _buildPrivateHubView() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.lock_outline, size: 80, color: Colors.grey[400]),
          const SizedBox(height: 16),
          const Text(
            'This Hub is Private',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          const Text(
            'Join or request access to view content.',
            style: TextStyle(color: Colors.grey),
          ),
        ],
      ),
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
    // Note moved to header
    return StreamBuilder<QuerySnapshot>(
      stream: _communityService.getHubPostsStream(widget.hub.id),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        if (snapshot.hasError) {
          debugPrint('❌ Hub Feed Error: ${snapshot.error}');
          return Center(child: Text('Error loading posts: ${snapshot.error}'));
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
                if (_joinStatus == HubJoinStatus.joined)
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
              onTogglePin:
                  (_userRole == 'admin' ||
                      _userRole == 'mentor' ||
                      widget.hub.creatorId == currentUserId)
                  ? () async {
                      try {
                        await _communityService.togglePinStatus(
                          widget.hub.id,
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
                          ScaffoldMessenger.of(
                            context,
                          ).showSnackBar(SnackBar(content: Text('Error: $e')));
                        }
                      }
                    }
                  : null,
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
    return StreamBuilder<List<HubResource>>(
      stream: _communityService.getHubResourcesStream(widget.hub.id),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final resources = snapshot.data ?? [];
        final canManage = _canManageHub();

        if (resources.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.folder_off, size: 60, color: Colors.grey[400]),
                const SizedBox(height: 16),
                const Text('No resources available yet.'),
                if (canManage) ...[
                  const SizedBox(height: 16),
                  ElevatedButton.icon(
                    onPressed: () => _showUploadResourceSheet(context),
                    icon: const Icon(Icons.upload_file),
                    label: const Text('Upload Resource'),
                  ),
                ],
              ],
            ),
          );
        }

        return Stack(
          children: [
            ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 80),
              itemCount: resources.length,
              itemBuilder: (context, index) {
                final resource = resources[index];
                return HubResourceCard(
                  resource: resource,
                  canDelete: canManage,
                  onDelete: () => _confirmDeleteResource(resource),
                );
              },
            ),
            if (canManage)
              Positioned(
                bottom: 16,
                right: 16,
                child: FloatingActionButton.extended(
                  onPressed: () => _showUploadResourceSheet(context),
                  icon: const Icon(Icons.add),
                  label: const Text('Add Resource'),
                ),
              ),
          ],
        );
      },
    );
  }

  void _showUploadResourceSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => UploadResourceSheet(hubId: widget.hub.id),
    );
  }

  Future<void> _confirmDeleteResource(HubResource resource) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Resource'),
        content: Text('Are you sure you want to delete "${resource.title}"?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      try {
        await _communityService.deleteHubResource(widget.hub.id, resource);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Resource deleted')));
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('Error: $e')));
        }
      }
    }
  }

  Widget _buildMentorsTab(BuildContext context) {
    return StreamBuilder<List<Map<String, dynamic>>>(
      stream: _communityService.getHubMentorsStream(widget.hub.id),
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
                  backgroundImage: mentor['photoUrl'] != null
                      ? NetworkImage(mentor['photoUrl'])
                      : null,
                  child: mentor['photoUrl'] == null
                      ? Text(
                          (mentor['fullName'] as String).isNotEmpty
                              ? (mentor['fullName'] as String)[0]
                              : 'M',
                        )
                      : null,
                ),
                title: Text(mentor['fullName'] ?? 'Mentor'),
                subtitle: Text(
                  '${mentor['yearsExperience'] ?? 'N/A'} years exp • ${(mentor['expertise'] as List<dynamic>?)?.take(2).join(", ") ?? 'N/A'}',
                ),
                trailing: OutlinedButton(
                  onPressed: () {
                    // Navigate to mentor profile
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => MentorProfileScreen(
                          mentorId: mentor['userId'],
                          // We pass minimal data, the profile screen should likely fetch full details
                          // or we construct a map. Currently passing the map from stream.
                          mentorData: mentor,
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
    return StreamBuilder<List<HubEvent>>(
      stream: _communityService.getHubEventsStream(widget.hub.id),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final events = snapshot.data ?? [];
        final canManage = _canManageHub();

        if (events.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.event_busy, size: 60, color: Colors.grey[400]),
                const SizedBox(height: 16),
                const Text('No upcoming events.'),
                if (canManage) ...[
                  const SizedBox(height: 16),
                  ElevatedButton.icon(
                    onPressed: () => _showCreateEventSheet(context),
                    icon: const Icon(Icons.event),
                    label: const Text('Create Event'),
                  ),
                ],
              ],
            ),
          );
        }

        return Stack(
          children: [
            ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 80),
              itemCount: events.length,
              itemBuilder: (context, index) {
                final event = events[index];
                return HubEventCard(
                  event: event,
                  canDelete: canManage,
                  onDelete: () => _confirmDeleteEvent(event),
                );
              },
            ),
            if (canManage)
              Positioned(
                bottom: 16,
                right: 16,
                child: FloatingActionButton.extended(
                  onPressed: () => _showCreateEventSheet(context),
                  icon: const Icon(Icons.add),
                  label: const Text('Create Event'),
                ),
              ),
          ],
        );
      },
    );
  }

  void _showCreateEventSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => CreateEventSheet(hubId: widget.hub.id),
    );
  }

  Future<void> _confirmDeleteEvent(HubEvent event) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Event'),
        content: Text('Are you sure you want to delete "${event.title}"?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      try {
        await _communityService.deleteHubEvent(widget.hub.id, event.id);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('Event deleted')));
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('Error: $e')));
        }
      }
    }
  }

  void _reportHub(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => ReportReasonSheet(
        onSubmit: (reason, description) async {
          Navigator.pop(context); // Close sheet

          final user = FirebaseAuth.instance.currentUser;
          if (user == null) return;

          try {
            final report = ModerationReport(
              id: FirebaseFirestore.instance
                  .collection('moderation_reports')
                  .doc()
                  .id,
              reporterId: user.uid,
              reportedId: widget.hub.id,
              reportedType: 'hub',
              reason: reason,
              description: description,
              status: 'pending',
              createdAt: DateTime.now(),
              contentSnapshot: widget.hub.toMap(),
            );

            await _communityService.submitReport(report);

            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Report submitted. Thank you.')),
              );
            }
          } catch (e) {
            if (mounted) {
              ScaffoldMessenger.of(
                context,
              ).showSnackBar(SnackBar(content: Text('Failed to report: $e')));
            }
          }
        },
      ),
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
