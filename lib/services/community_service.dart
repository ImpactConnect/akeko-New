import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/community_hub_model.dart';
import 'package:flutter/foundation.dart';

class CommunityService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  // Mock Data for seeding
  final List<CommunityHub> _seedHubs = [
    CommunityHub(
      id: 'software-engineering',
      name: 'Software Engineering',
      description: 'Discuss code, architecture, and tech careers.',
      iconUrl: 'https://cdn-icons-png.flaticon.com/512/1005/1005141.png',
      coverImageUrl:
          'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?ixlib=rb-1.2.1&auto=format&fit=crop&w=1350&q=80',
      memberCount: 1250,
      topics: ['Web Dev', 'Mobile', 'DevOps', 'System Design'],
      createdAt: DateTime.now(),
    ),
    CommunityHub(
      id: 'data-analytics',
      name: 'Data Analytics',
      description: 'Big data, visualization, and insights.',
      iconUrl: 'https://cdn-icons-png.flaticon.com/512/2779/2779775.png',
      coverImageUrl:
          'https://images.unsplash.com/photo-1551288049-bebda4e38f71?ixlib=rb-1.2.1&auto=format&fit=crop&w=1350&q=80',
      memberCount: 840,
      topics: ['Python', 'SQL', 'Tableau', 'Machine Learning'],
      createdAt: DateTime.now(),
    ),
    CommunityHub(
      id: 'scholarships',
      name: 'Scholarship Seekers',
      description: 'Share opportunities and essay tips.',
      iconUrl: 'https://cdn-icons-png.flaticon.com/512/2232/2232688.png',
      coverImageUrl:
          'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?ixlib=rb-1.2.1&auto=format&fit=crop&w=1350&q=80',
      memberCount: 3200,
      topics: ['Study Abroad', 'Funding', 'Application Tips'],
      createdAt: DateTime.now(),
    ),
    CommunityHub(
      id: 'product-design',
      name: 'Product Design',
      description: 'UI/UX discussion and portfolio reviews.',
      iconUrl: 'https://cdn-icons-png.flaticon.com/512/1260/1260111.png',
      coverImageUrl:
          'https://images.unsplash.com/photo-1561070791-2526d30994b5?ixlib=rb-1.2.1&auto=format&fit=crop&w=1350&q=80',
      memberCount: 650,
      topics: ['Figma', 'User Research', 'Prototyping'],
      createdAt: DateTime.now(),
    ),
  ];

  /// Fetch hubs from Firestore. Seeds if empty.
  Future<List<CommunityHub>> getHubs() async {
    try {
      final snapshot = await _firestore.collection('communityHubs').get();

      if (snapshot.docs.isEmpty) {
        await _seedFirestore();
        return _seedHubs;
      }

      return snapshot.docs.map((doc) {
        return CommunityHub(
          id: doc.id,
          name: doc['name'],
          description: doc['description'],
          iconUrl: doc['iconUrl'],
          coverImageUrl: doc['coverImageUrl'],
          memberCount: doc['memberCount'] ?? 0,
          topics: List<String>.from(doc['topics'] ?? []),
          createdAt: (doc['createdAt'] as Timestamp).toDate(),
        );
      }).toList();
    } catch (e) {
      debugPrint('Error fetching hubs: $e');
      return [];
    }
  }

  Future<void> _seedFirestore() async {
    debugPrint('Seeding community hubs...');
    final batch = _firestore.batch();
    for (final hub in _seedHubs) {
      final docRef = _firestore.collection('communityHubs').doc(hub.id);
      batch.set(docRef, {
        'name': hub.name,
        'description': hub.description,
        'iconUrl': hub.iconUrl,
        'coverImageUrl': hub.coverImageUrl,
        'memberCount': hub.memberCount,
        'topics': hub.topics,
        'createdAt': FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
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

  /// Get resources for a hub
  Future<List<Map<String, dynamic>>> getHubResources(String hubId) async {
    try {
      final snapshot = await _firestore
          .collection('communityHubs')
          .doc(hubId)
          .collection('resources')
          .get();

      if (snapshot.docs.isEmpty) {
        // Do not auto-seed for users as it requires admin permissions
        return [];
      }

      return snapshot.docs.map((doc) => doc.data()).toList();
    } catch (e) {
      debugPrint('Error fetching resources: $e');
      return [];
    }
  }

  // ==================== ADMIN METHODS ====================

  /// Create a new hub
  Future<void> createHub({
    required String name,
    required String description,
    required String iconUrl,
    required String coverImageUrl,
    required List<String> topics,
  }) async {
    final docRef = _firestore.collection('communityHubs').doc();
    await docRef.set({
      'name': name,
      'description': description,
      'iconUrl': iconUrl,
      'coverImageUrl': coverImageUrl,
      'memberCount': 0,
      'topics': topics,
      'createdAt': FieldValue.serverTimestamp(),
    });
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

  /// Get posts for a specific hub (Enclosed Discussion)
  Stream<QuerySnapshot> getHubPostsStream(String hubId) {
    return _firestore
        .collection('communityHubs')
        .doc(hubId)
        .collection('posts')
        .orderBy('createdAt', descending: true)
        .snapshots();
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
}
