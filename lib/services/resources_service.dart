import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/resource.dart';

class ResourcesService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  
  CollectionReference get _resourcesCollection => _firestore.collection('resources');

  /// Add a new resource
  Future<String> addResource({
    required String title,
    required String description,
    required String type,
    required String url,
    String? thumbnailUrl,
    String category = 'General',
    List<String> tags = const [],
    required String addedBy,
    bool isPublic = true,
  }) async {
    try {
      final resource = Resource(
        id: '',
        title: title,
        description: description,
        type: type,
        url: url,
        thumbnailUrl: thumbnailUrl,
        category: category,
        tags: tags,
        addedBy: addedBy,
        isPublic: isPublic,
        createdAt: DateTime.now(),
      );

      final docRef = await _resourcesCollection.add(resource.toFirestore());
      return docRef.id;
    } catch (e) {
      throw Exception('Failed to add resource: $e');
    }
  }

  /// Update resource
  Future<void> updateResource(String resourceId, Map<String, dynamic> updates) async {
    try {
      await _resourcesCollection.doc(resourceId).update(updates);
    } catch (e) {
      throw Exception('Failed to update resource: $e');
    }
  }

  /// Delete resource
  Future<void> deleteResource(String resourceId) async {
    try {
      await _resourcesCollection.doc(resourceId).delete();
    } catch (e) {
      throw Exception('Failed to delete resource: $e');
    }
  }

  /// Get all public resources
  Stream<List<Resource>> getPublicResources() {
    return _resourcesCollection
        .where('isPublic', isEqualTo: true)
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => Resource.fromFirestore(doc)).toList());
  }

  /// Get resources by type
  Stream<List<Resource>> getResourcesByType(String type) {
    return _resourcesCollection
        .where('type', isEqualTo: type)
        .where('isPublic', isEqualTo: true)
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => Resource.fromFirestore(doc)).toList());
  }

  /// Get resources by category
  Stream<List<Resource>> getResourcesByCategory(String category) {
    return _resourcesCollection
        .where('category', isEqualTo: category)
        .where('isPublic', isEqualTo: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => Resource.fromFirestore(doc)).toList());
  }

  /// Search resources by title
  Future<List<Resource>> searchResources(String query) async {
    try {
      final snapshot = await _resourcesCollection
          .where('isPublic', isEqualTo: true)
          .get();

      final resources = snapshot.docs
          .map((doc) => Resource.fromFirestore(doc))
          .where((resource) =>
              resource.title.toLowerCase().contains(query.toLowerCase()) ||
              resource.description.toLowerCase().contains(query.toLowerCase()))
          .toList();

      return resources;
    } catch (e) {
      throw Exception('Failed to search resources: $e');
    }
  }
}
