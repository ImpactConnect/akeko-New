import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import '../models/community_hub_model.dart';
import '../models/hub_resource_model.dart'; // [NEW]
import '../models/hub_event_model.dart';
import '../models/moderation_report_model.dart'; // [NEW]
import 'package:flutter/foundation.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:file_picker/file_picker.dart';
import 'dart:io';

class CommunityService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  final FirebaseStorage _storage = FirebaseStorage.instance;

  /// Fetch public hubs + user's own joined private hubs safely under hardened rules.
  Future<List<CommunityHub>> getHubs() async {
    try {
      final currentUser = FirebaseAuth.instance.currentUser;
      final publicSnap = await _firestore
          .collection('communityHubs')
          .where('isPrivate', isEqualTo: false)
          .get();

      final Map<String, CommunityHub> merged = {};
      for (final doc in publicSnap.docs) {
        merged[doc.id] = CommunityHub.fromFirestore(doc);
      }

      if (currentUser != null) {
        try {
          final joinedSnap = await _firestore
              .collection('users')
              .doc(currentUser.uid)
              .collection('joinedHubs')
              .get();
          for (final jDoc in joinedSnap.docs) {
            if (merged.containsKey(jDoc.id)) continue;
            final hubSnap = await _firestore
                .collection('communityHubs')
                .doc(jDoc.id)
                .get();
            if (hubSnap.exists) {
              merged[hubSnap.id] = CommunityHub.fromFirestore(hubSnap);
            }
          }
        } catch (e) {
          debugPrint('[CommunityService] Joined private hubs lookup warning: $e');
        }
      }

      return merged.values.toList();
    } catch (e, stackTrace) {
      debugPrint('[CommunityService] Failed to fetch hubs: $e');
      debugPrint('StackTrace: $stackTrace');
      return [];
    }
  }

  /// Join a Study Group via Group Invite Code or Sponsor Code (`joinStudyGroupByCode`)
  Future<Map<String, dynamic>> joinStudyGroupByCode(String code) async {
    final fn = FirebaseFunctions.instance.httpsCallable('joinStudyGroupByCode');
    final res = await fn.call({'code': code.trim().toUpperCase()});
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  /// Fact-check a Study Group Doubt Q&A post with AI Tutor (`verifyGroupDoubtWithAI`)
  Future<Map<String, dynamic>> verifyGroupDoubtWithAI({
    required String hubId,
    required String postId,
  }) async {
    final fn = FirebaseFunctions.instance.httpsCallable(
      'verifyGroupDoubtWithAI',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 60)),
    );
    final res = await fn.call({'hubId': hubId, 'postId': postId});
    return Map<String, dynamic>.from(res.data as Map? ?? const {});
  }

  /// Join a hub
  Future<void> joinHub(String userId, String hubId) async {
    final userHubRef = _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .doc(hubId);
    final hubRef = _firestore.collection('communityHubs').doc(hubId);
    final hubMemberRef = hubRef.collection('members').doc(userId);

    // Check if already joined to avoid double counting
    final doc = await userHubRef.get();
    if (doc.exists) return;

    final batch = _firestore.batch();

    // 1. Add to user's joined hubs
    batch.set(userHubRef, {'joinedAt': FieldValue.serverTimestamp()});

    // 2. Add to hub's members
    batch.set(hubMemberRef, {
      'joinedAt': FieldValue.serverTimestamp(),
      'role': 'member',
    });

    // 3. Increment member count
    batch.update(hubRef, {'memberCount': FieldValue.increment(1)});

    await batch.commit();
  }

  /// Leave a hub
  Future<void> leaveHub(String userId, String hubId) async {
    final userHubRef = _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .doc(hubId);
    final hubRef = _firestore.collection('communityHubs').doc(hubId);
    final hubMemberRef = hubRef.collection('members').doc(userId);

    // Check if actually joined
    final doc = await userHubRef.get();
    if (!doc.exists) return;

    final batch = _firestore.batch();

    batch.delete(userHubRef);
    batch.delete(hubMemberRef);
    batch.update(hubRef, {'memberCount': FieldValue.increment(-1)});

    await batch.commit();
  }

  /// Check if user is a member of a hub
  Future<bool> isHubJoined(String userId, String hubId) async {
    final doc = await _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .doc(hubId)
        .get();
    return doc.exists;
  }

  /// Get resources stream for a hub
  Stream<List<HubResource>> getHubResourcesStream(String hubId) {
    return _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('resources')
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map(
          (snapshot) => snapshot.docs
              .map((doc) => HubResource.fromFirestore(doc))
              .toList(),
        );
  }

  /// Upload a file resource to a Hub
  Future<void> uploadHubResource(
    String hubId,
    String title,
    PlatformFile file,
    String userId,
  ) async {
    try {
      String? downloadUrl;
      String? storagePath;
      String? fileSize; // e.g. "2.5 MB"

      // 1. Upload file to Storage
      // Path: community_hubs/{hubId}/resources/{timestamp}_{filename}
      final timestamp = DateTime.now().millisecondsSinceEpoch;
      storagePath = 'community_hubs/$hubId/resources/${timestamp}_${file.name}';
      final ref = _storage.ref().child(storagePath);

      if (kIsWeb) {
        if (file.bytes != null) {
          await ref.putData(file.bytes!);
          fileSize = _formatBytes(file.bytes!.length);
        } else {
          throw Exception('File bytes are null on web');
        }
      } else {
        if (file.path != null) {
          final ioFile = File(file.path!);
          await ref.putFile(ioFile);
          fileSize = _formatBytes(await ioFile.length());
        } else {
          throw Exception('File path is null on mobile');
        }
      }

      downloadUrl = await ref.getDownloadURL();

      // 2. Determine type
      ResourceType type = ResourceType.other;
      final ext = file.extension?.toLowerCase();
      if (['pdf'].contains(ext)) {
        type = ResourceType.pdf;
      } else if (['png', 'jpg', 'jpeg', 'gif'].contains(ext)) {
        type = ResourceType.image;
      } else if (['mp4', 'mov'].contains(ext)) {
        type = ResourceType.video;
      }

      // 3. Create Resource Document
      final docRef = _firestore
          .collection('communityHubs')
          .doc(hubId)
          .collection('resources')
          .doc();

      final resource = HubResource(
        id: docRef.id,
        title: title,
        type: type,
        url: downloadUrl,
        storagePath: storagePath,
        uploadedBy: userId,
        size: fileSize,
        createdAt: DateTime.now(),
      );

      await docRef.set(resource.toMap());
    } catch (e) {
      debugPrint('❌ FAILED TO UPLOAD RESOURCE: $e');
      rethrow;
    }
  }

  /// Add a Link Resource
  Future<void> addHubLinkResource(
    String hubId,
    String title,
    String url,
    String userId,
  ) async {
    final docRef = _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('resources')
        .doc();

    ResourceType type = ResourceType.link;

    // Simple check for YouTube/Vimeo
    final lowerUrl = url.toLowerCase();
    if (lowerUrl.contains('youtube.com') ||
        lowerUrl.contains('youtu.be') ||
        lowerUrl.contains('vimeo.com')) {
      type = ResourceType.video;
    }

    final resource = HubResource(
      id: docRef.id,
      title: title,
      type: type,
      url: url,
      uploadedBy: userId,
      createdAt: DateTime.now(),
    );

    await docRef.set(resource.toMap());
  }

  /// Delete a Resource
  Future<void> deleteHubResource(String hubId, HubResource resource) async {
    try {
      // 1. Delete from Storage if it has a path
      if (resource.storagePath != null) {
        await _storage.ref().child(resource.storagePath!).delete();
      }

      // 2. Delete document
      await _firestore
          .collection('communityHubs')
          .doc(hubId)
          .collection('resources')
          .doc(resource.id)
          .delete();
    } catch (e) {
      debugPrint('❌ FAILED TO DELETE RESOURCE: $e');
      rethrow;
    }
  }

  String _formatBytes(int bytes, {int decimals = 2}) {
    if (bytes <= 0) return "0 B";
    const suffixes = ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
    // more accurate log10
    // i = (log(bytes) / log(1024)).floor();
    // But simple loop is fine or math lib
    // Simple implementation:
    double size = bytes.toDouble();
    int suffixIndex = 0;
    while (size >= 1024 && suffixIndex < suffixes.length - 1) {
      size /= 1024;
      suffixIndex++;
    }
    return '${size.toStringAsFixed(decimals)} ${suffixes[suffixIndex]}';
  }

  // ==================== EVENTS METHODS ====================

  /// Get events stream for a hub
  Stream<List<HubEvent>> getHubEventsStream(String hubId) {
    return _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('events')
        .orderBy(
          'startTime',
          descending: false,
        ) // Upcoming first (needs filter)
        .snapshots()
        .map(
          (snapshot) =>
              snapshot.docs.map((doc) => HubEvent.fromFirestore(doc)).toList(),
        );
  }

  /// Create a Hub Event
  Future<void> createHubEvent(String hubId, HubEvent event) async {
    await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('events')
        .add(event.toMap());
  }

  /// Delete a Hub Event
  Future<void> deleteHubEvent(String hubId, String eventId) async {
    await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('events')
        .doc(eventId)
        .delete();
  }

  // ==================== ADMIN METHODS ====================

  /// Create a new hub
  Future<void> createHub({
    required String name,
    required String description,
    required String iconUrl,
    required String coverImageUrl,
    required List<String> topics,
    bool isPrivate = false,
    String? creatorId,
  }) async {
    try {
      final docRef = _firestore.collection('communityHubs').doc();
      await docRef.set({
        'name': name,
        'description': description,
        'iconUrl': iconUrl,
        'coverImageUrl': coverImageUrl,
        'memberCount': 0,
        'topics': topics,
        'createdAt': FieldValue.serverTimestamp(),
        'isPrivate': isPrivate,
        'creatorId': creatorId,
      });

      // If there is a creator, add them as a member immediately with 'admin' role
      if (creatorId != null) {
        // We manually add them to members subcollection and user's joinedHubs
        // Similar to joinHub but with 'admin' role
        final batch = _firestore.batch();
        final userHubRef = _firestore
            .collection('users')
            .doc(creatorId)
            .collection('joinedHubs')
            .doc(docRef.id);
        final hubMemberRef = docRef.collection('members').doc(creatorId);

        batch.set(userHubRef, {'joinedAt': FieldValue.serverTimestamp()});
        batch.set(hubMemberRef, {
          'joinedAt': FieldValue.serverTimestamp(),
          'role': 'admin', // Creator is an admin of the hub
        });
        batch.update(docRef, {'memberCount': FieldValue.increment(1)});
        await batch.commit();
      }
    } catch (e) {
      debugPrint('❌ FAILED TO CREATE HUB: $e');
      debugPrint('User ID: ${FirebaseAuth.instance.currentUser?.uid}');
      rethrow;
    }
  }

  /// Update an existing hub
  Future<void> updateHub({
    required String hubId,
    String? name,
    String? description,
    String? iconUrl,
    String? coverImageUrl,
    List<String>? topics,
  }) async {
    final data = <String, dynamic>{
      if (name != null) 'name': name,
      if (description != null) 'description': description,
      if (iconUrl != null) 'iconUrl': iconUrl,
      if (coverImageUrl != null) 'coverImageUrl': coverImageUrl,
      if (topics != null) 'topics': topics,
    };

    if (data.isNotEmpty) {
      await _firestore.collection('communityHubs').doc(hubId).update(data);
    }
  }

  /// Delete a hub
  Future<void> deleteHub(String hubId) async {
    await _firestore.collection('communityHubs').doc(hubId).delete();
  }

  /// Add a member to a Hub (Admin override)
  Future<void> addMember(String hubId, String userId) async {
    await joinHub(userId, hubId);
  }

  /// Remove a member from a Hub (Admin override)
  Future<void> removeMember(String hubId, String userId) async {
    final userHubRef = _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .doc(hubId);
    final hubRef = _firestore.collection('communityHubs').doc(hubId);
    final hubMemberRef = hubRef.collection('members').doc(userId);

    // Force remove regardless of join status (admin power)
    final batch = _firestore.batch();
    batch.delete(userHubRef);
    batch.delete(hubMemberRef);
    // Only decrement if we think they were a member, but to be safe we might just want to decrement
    // However, blindly decrementing could lead to negative counts if they weren't members.
    // So we'll check first.
    final doc = await userHubRef.get();
    if (doc.exists) {
      batch.update(hubRef, {'memberCount': FieldValue.increment(-1)});
    }
    await batch.commit();
  }

  /// Get all members for a hub
  Future<List<Map<String, dynamic>>> getHubMembers(String hubId) async {
    final snapshot = await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('members')
        .get();

    final members = <Map<String, dynamic>>[];

    for (var doc in snapshot.docs) {
      final userId = doc.id;
      // Fetch user profile details
      final userDoc = await _firestore.collection('users').doc(userId).get();
      if (userDoc.exists) {
        final userData = userDoc.data()!;
        members.add({
          'userId': userId,
          'fullName': userData['fullName'] ?? 'Unknown',
          'email': userData['email'] ?? '',
          'role': doc['role'] ?? 'member',
          'photoUrl': userData['photoUrl'],
          'joinedAt': (doc['joinedAt'] as Timestamp?)?.toDate(),
        });
      }
    }
    return members;
  }

  /// Get aggregated posts for a Hub (Subcollection)
  Stream<List<Map<String, dynamic>>> getHubMentorsStream(String hubId) {
    return _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('members')
        .where('role', isEqualTo: 'mentor')
        .snapshots()
        .asyncMap((snapshot) async {
          final mentors = <Map<String, dynamic>>[];
          for (var doc in snapshot.docs) {
            final userId = doc.id;
            // Fetch user profile
            final userDoc = await _firestore
                .collection('users')
                .doc(userId)
                .get();
            if (userDoc.exists) {
              final userData = userDoc.data()!;
              mentors.add({
                ...userData, // key fix: Include all user data
                'userId': userId,
                'role': 'mentor',
                // Ensure specific fields key names if they differ, but spread operator should cover most
                'yearsExperience':
                    userData['yearsOfExperience'] ??
                    userData['yearsExperience'],
              });
            }
          }
          return mentors;
        });
  }

  /// Get a stream of hub IDs the user has joined
  Stream<List<String>> getUserJoinedHubIds(String userId) {
    return _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .snapshots()
        .map((snapshot) => snapshot.docs.map((doc) => doc.id).toList());
  }

  /// Get stream of joined hubs (fully resolved)
  Stream<List<CommunityHub>> getJoinedHubsStream(String userId) {
    return _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .orderBy('joinedAt', descending: true)
        .snapshots()
        .asyncMap((snapshot) async {
          final hubIds = snapshot.docs.map((doc) => doc.id).toList();
          if (hubIds.isEmpty) return [];

          final hubs = <CommunityHub>[];
          // Note: For production with many hubs, consider caching or optimized queries
          for (final id in hubIds) {
            final hubDoc = await _firestore
                .collection('communityHubs')
                .doc(id)
                .get();
            if (hubDoc.exists) {
              final data = hubDoc.data()!;
              hubs.add(
                CommunityHub(
                  id: hubDoc.id,
                  name: data['name'],
                  description: data['description'],
                  iconUrl: data['iconUrl'],
                  coverImageUrl: data['coverImageUrl'],
                  memberCount: data['memberCount'] ?? 0,
                  topics: List<String>.from(data['topics'] ?? []),
                  createdAt: (data['createdAt'] as Timestamp).toDate(),
                  isPrivate: data['isPrivate'] ?? false,
                  creatorId: data['creatorId'],
                ),
              );
            }
          }
          return hubs;
        });
  }
  // ==================== JOIN REQUESTS (Private Hubs) ====================

  /// Request to join a private hub
  Future<void> requestJoinHub(String userId, String hubId) async {
    // Check if already joined or requested
    final isJoined = await isHubJoined(userId, hubId);
    if (isJoined) return;

    final requestRef = _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('joinRequests')
        .doc(userId);

    await requestRef.set({
      'requestedAt': FieldValue.serverTimestamp(),
      'status': 'pending',
    });
  }

  /// Check if user has a pending request
  Future<bool> hasPendingRequest(String userId, String hubId) async {
    final doc = await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('joinRequests')
        .doc(userId)
        .get();
    return doc.exists;
  }

  /// Get pending join requests for a hub
  Stream<QuerySnapshot> getJoinRequestsStream(String hubId) {
    return _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('joinRequests')
        .orderBy('requestedAt', descending: true)
        .snapshots();
  }

  /// Approve a join request
  Future<void> approveJoinRequest(String hubId, String userId) async {
    // 1. Add to members (using existing joinHub logic but we need to bypass checks if possible, or just call it)
    await joinHub(userId, hubId);

    // 2. Delete the request
    await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('joinRequests')
        .doc(userId)
        .delete();
  }

  /// Reject a join request
  Future<void> rejectJoinRequest(String hubId, String userId) async {
    await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('joinRequests')
        .doc(userId)
        .delete();
  }

  /// Assign a Mentor to a Hub (Admin Action)
  /// This adds the mentor as a member with 'mentor' role (or 'admin' if desired, but 'mentor' implies specific duties)
  Future<void> assignMentorToHub(String hubId, String mentorId) async {
    // Logic similar to joinHub but sets role to 'mentor'
    final userHubRef = _firestore
        .collection('users')
        .doc(mentorId)
        .collection('joinedHubs')
        .doc(hubId);
    final hubRef = _firestore.collection('communityHubs').doc(hubId);
    final hubMemberRef = hubRef.collection('members').doc(mentorId);

    // Check if already member
    final doc = await hubMemberRef.get();

    final batch = _firestore.batch();

    if (!doc.exists) {
      // New join logic
      batch.set(userHubRef, {'joinedAt': FieldValue.serverTimestamp()});
      batch.set(hubMemberRef, {
        'joinedAt': FieldValue.serverTimestamp(),
        'role': 'mentor', // Assigned role
      });
      batch.update(hubRef, {'memberCount': FieldValue.increment(1)});
    } else {
      // Just update role if already member
      batch.update(hubMemberRef, {'role': 'mentor'});
    }

    await batch.commit();
  }

  /// Add a Member to a Hub (Admin/Mentor Action)
  Future<void> addMemberToHub(String hubId, String userId) async {
    final userHubRef = _firestore
        .collection('users')
        .doc(userId)
        .collection('joinedHubs')
        .doc(hubId);
    final hubRef = _firestore.collection('communityHubs').doc(hubId);
    final hubMemberRef = hubRef.collection('members').doc(userId);

    // Check if already member
    final doc = await hubMemberRef.get();
    if (doc.exists) return; // Already a member

    final batch = _firestore.batch();

    // 1. Add to user's joined hubs
    batch.set(userHubRef, {'joinedAt': FieldValue.serverTimestamp()});
    // 2. Add to hub's members
    batch.set(hubMemberRef, {
      'joinedAt': FieldValue.serverTimestamp(),
      'role': 'member',
    });
    // 3. Increment member count
    batch.update(hubRef, {'memberCount': FieldValue.increment(1)});

    await batch.commit();
  }

  /// Get aggregated posts for a Hub (Subcollection)
  Stream<QuerySnapshot> getHubPostsStream(String hubId) {
    return _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('posts')
        .orderBy('isPinned', descending: true)
        .orderBy('createdAt', descending: true)
        .snapshots();
  }

  /// Toggle Pin Status of a Post (Admin/Mentor)
  Future<void> togglePinStatus(
    String hubId,
    String postId,
    bool currentStatus,
  ) async {
    await _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('posts')
        .doc(postId)
        .update({'isPinned': !currentStatus});
  }

  /// Toggle Pin Status of a Global Post (Admin/Mentor)
  Future<void> toggleGlobalPostPinStatus(
    String postId,
    bool currentStatus,
  ) async {
    await _firestore.collection('posts').doc(postId).update({
      'isPinned': !currentStatus,
    });
  }

  // ==================== MODERATION METHODS ====================

  /// Submit a moderation report
  Future<void> submitReport(ModerationReport report) async {
    await _firestore
        .collection('moderation_reports')
        .doc(report.id)
        .set(report.toMap());
  }

  /// Get reports (filtered by status)
  Stream<List<ModerationReport>> getReportsStream({String status = 'pending'}) {
    return _firestore
        .collection('moderation_reports')
        .where('status', isEqualTo: status)
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map(
          (snapshot) => snapshot.docs
              .map((doc) => ModerationReport.fromFirestore(doc))
              .toList(),
        );
  }

  /// Resolve a report
  Future<void> resolveReport(
    String reportId,
    String action,
    String adminId, {
    String? adminNotes,
  }) async {
    await _firestore.collection('moderation_reports').doc(reportId).update({
      'status': 'resolved',
      'resolvedBy': adminId,
      'resolvedAt': FieldValue.serverTimestamp(),
      'adminNotes': adminNotes, // Could log the action taken here
    });
  }

  /// Delete content (General purpose delete for posts/hubs primarily)
  /// Note: identifying hubId for a post is tricky if not stored in report.
  /// For now, we assume reported content info includes necessary parent IDs if applicable.
  Future<void> adminDeleteContent(
    String type,
    String id, {
    String? hubId,
  }) async {
    if (type == 'post') {
      if (hubId != null) {
        // Delete post from hub
        await _firestore
            .collection('communityHubs')
            .doc(hubId)
            .collection('posts')
            .doc(id)
            .delete();
      } else {
        // Global post
        await _firestore.collection('posts').doc(id).delete();
      }
    } else if (type == 'hub') {
      await deleteHub(id);
    }
  }
}
