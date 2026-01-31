import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/learning_path.dart';
import '../models/path_module.dart';
import '../models/lesson.dart';
import '../models/student_progress.dart';

class LearningPathsService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  // Collection references
  CollectionReference get _pathsCollection => _firestore.collection('learningPaths');
  CollectionReference get _modulesCollection => _firestore.collection('pathModules');
  CollectionReference get _lessonsCollection => _firestore.collection('lessons');
  CollectionReference get _progressCollection => _firestore.collection('studentProgress');

  // ==================== LEARNING PATHS ====================

  /// Create a new learning path
  Future<String> createPath({
    required String title,
    required String description,
    required String category,
    required String difficulty,
    required int estimatedHours,
    required String createdBy,
    bool isPublic = true,
    List<String> tags = const [],
  }) async {
    try {
      final path = LearningPath(
        id: '',
        title: title,
        description: description,
        category: category,
        difficulty: difficulty,
        estimatedHours: estimatedHours,
        createdBy: createdBy,
        isPublic: isPublic,
        tags: tags,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

      final docRef = await _pathsCollection.add(path.toFirestore());
      return docRef.id;
    } catch (e) {
      throw Exception('Failed to create learning path: $e');
    }
  }

  /// Update learning path
  Future<void> updatePath(String pathId, Map<String, dynamic> updates) async {
    try {
      updates['updatedAt'] = Timestamp.fromDate(DateTime.now());
      await _pathsCollection.doc(pathId).update(updates);
    } catch (e) {
      throw Exception('Failed to update path: $e');
    }
  }

  /// Delete learning path and all related data
  Future<void> deletePath(String pathId) async {
    try {
      // Delete all modules
      final modules = await _modulesCollection.where('pathId', isEqualTo: pathId).get();
      for (var doc in modules.docs) {
        await deleteModule(doc.id);
      }

      // Delete path
      await _pathsCollection.doc(pathId).delete();
    } catch (e) {
      throw Exception('Failed to delete path: $e');
    }
  }

  /// Get all public paths
  Stream<List<LearningPath>> getPublicPaths() {
    return _pathsCollection
        .where('isPublic', isEqualTo: true)
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => LearningPath.fromFirestore(doc)).toList());
  }

  /// Get paths by category
  Stream<List<LearningPath>> getPathsByCategory(String category) {
    return _pathsCollection
        .where('category', isEqualTo: category)
        .where('isPublic', isEqualTo: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => LearningPath.fromFirestore(doc)).toList());
  }

  /// Get paths created by specific mentor
  Stream<List<LearningPath>> getPathsByMentor(String mentorId) {
    return _pathsCollection
        .where('createdBy', isEqualTo: mentorId)
        .orderBy('createdAt', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => LearningPath.fromFirestore(doc)).toList());
  }

  /// Get single path
  Future<LearningPath?> getPath(String pathId) async {
    try {
      final doc = await _pathsCollection.doc(pathId).get();
      if (!doc.exists) return null;
      return LearningPath.fromFirestore(doc);
    } catch (e) {
      throw Exception('Failed to get path: $e');
    }
  }

  /// Get single path with real-time updates
  Stream<LearningPath?> getPathStream(String pathId) {
    return _pathsCollection.doc(pathId).snapshots().map((doc) {
      if (!doc.exists) return null;
      return LearningPath.fromFirestore(doc);
    });
  }

  // ==================== MODULES ====================

  /// Add module to path
  Future<String> addModule({
    required String pathId,
    required String title,
    required String description,
    required int order,
    int estimatedHours = 0,
  }) async {
    try {
      final module = PathModule(
        id: '',
        pathId: pathId,
        title: title,
        description: description,
        order: order,
        estimatedHours: estimatedHours,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

      final docRef = await _modulesCollection.add(module.toFirestore());

      // Update path module count
      await _updatePathModuleCount(pathId);

      return docRef.id;
    } catch (e) {
      throw Exception('Failed to add module: $e');
    }
  }

  /// Update module
  Future<void> updateModule(String moduleId, Map<String, dynamic> updates) async {
    try {
      updates['updatedAt'] = Timestamp.fromDate(DateTime.now());
      await _modulesCollection.doc(moduleId).update(updates);
    } catch (e) {
      throw Exception('Failed to update module: $e');
    }
  }

  /// Delete module and all lessons
  Future<void> deleteModule(String moduleId) async {
    try {
      final moduleDoc = await _modulesCollection.doc(moduleId).get();
      final pathId = (moduleDoc.data() as Map<String, dynamic>)['pathId'];

      // Delete all lessons
      final lessons = await _lessonsCollection.where('moduleId', isEqualTo: moduleId).get();
      for (var doc in lessons.docs) {
        await _lessonsCollection.doc(doc.id).delete();
      }

      // Delete module
      await _modulesCollection.doc(moduleId).delete();

      // Update path module count
      await _updatePathModuleCount(pathId);
    } catch (e) {
      throw Exception('Failed to delete module: $e');
    }
  }

  /// Get modules for a path
  Stream<List<PathModule>> getPathModules(String pathId) {
    return _modulesCollection
        .where('pathId', isEqualTo: pathId)
        .orderBy('order', descending: false)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => PathModule.fromFirestore(doc)).toList());
  }

  // ==================== LESSONS ====================

  /// Add lesson to module
  Future<String> addLesson({
    required String moduleId,
    required String pathId,
    required String title,
    required String content,
    String type = 'reading',
    required int order,
    List<String> resourceIds = const [],
    int durationMinutes = 0,
  }) async {
    try {
      final lesson = Lesson(
        id: '',
        moduleId: moduleId,
        pathId: pathId,
        title: title,
        content: content,
        type: type,
        order: order,
        resourceIds: resourceIds,
        durationMinutes: durationMinutes,
        createdAt: DateTime.now(),
        updatedAt: DateTime.now(),
      );

      final docRef = await _lessonsCollection.add(lesson.toFirestore());

      // Update module lesson count
      await _updateModuleLessonCount(moduleId);

      return docRef.id;
    } catch (e) {
      throw Exception('Failed to add lesson: $e');
    }
  }

  /// Update lesson
  Future<void> updateLesson(String lessonId, Map<String, dynamic> updates) async {
    try {
      updates['updatedAt'] = Timestamp.fromDate(DateTime.now());
      await _lessonsCollection.doc(lessonId).update(updates);
    } catch (e) {
      throw Exception('Failed to update lesson: $e');
    }
  }

  /// Delete lesson
  Future<void> deleteLesson(String lessonId) async {
    try {
      final lessonDoc = await _lessonsCollection.doc(lessonId).get();
      final moduleId = (lessonDoc.data() as Map<String, dynamic>)['moduleId'];

      await _lessonsCollection.doc(lessonId).delete();

      // Update module lesson count
      await _updateModuleLessonCount(moduleId);
    } catch (e) {
      throw Exception('Failed to delete lesson: $e');
    }
  }

  /// Get lessons for a module
  Stream<List<Lesson>> getModuleLessons(String moduleId) {
    return _lessonsCollection
        .where('moduleId', isEqualTo: moduleId)
        .orderBy('order', descending: false)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => Lesson.fromFirestore(doc)).toList());
  }

  /// Get all lessons for a path
  Stream<List<Lesson>> getPathLessons(String pathId) {
    return _lessonsCollection
        .where('pathId', isEqualTo: pathId)
        .orderBy('order', descending: false)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => Lesson.fromFirestore(doc)).toList());
  }

  // ==================== STUDENT PROGRESS ====================

  /// Enroll student in path
  Future<String> enrollStudent(String studentId, String pathId) async {
    try {
      // Check if already enrolled
      final existing = await _progressCollection
          .where('studentId', isEqualTo: studentId)
          .where('pathId', isEqualTo: pathId)
          .limit(1)
          .get();

      if (existing.docs.isNotEmpty) {
        return existing.docs.first.id;
      }

      // Create new progress record
      final progress = StudentProgress(
        id: '',
        studentId: studentId,
        pathId: pathId,
        enrolledAt: DateTime.now(),
      );

      final docRef = await _progressCollection.add(progress.toFirestore());

      // Increment enrollment count
      await _pathsCollection.doc(pathId).update({
        'enrollmentCount': FieldValue.increment(1),
      });

      return docRef.id;
    } catch (e) {
      throw Exception('Failed to enroll student: $e');
    }
  }

  /// Mark lesson as complete
  Future<void> markLessonComplete(String studentId, String pathId, String lessonId) async {
    try {
      final progressDocs = await _progressCollection
          .where('studentId', isEqualTo: studentId)
          .where('pathId', isEqualTo: pathId)
          .limit(1)
          .get();

      if (progressDocs.docs.isEmpty) {
        throw Exception('Student not enrolled in this path');
      }

      final progressDoc = progressDocs.docs.first;
      final progress = StudentProgress.fromFirestore(progressDoc);

      if (!progress.completedLessons.contains(lessonId)) {
        await _progressCollection.doc(progressDoc.id).update({
          'completedLessons': FieldValue.arrayUnion([lessonId]),
          'currentLessonId': lessonId,
          'lastAccessedAt': Timestamp.fromDate(DateTime.now()),
        });

        // Recalculate progress
        await _updateStudentProgress(studentId, pathId);
      }
    } catch (e) {
      throw Exception('Failed to mark lesson complete: $e');
    }
  }

  /// Get student progress for a path
  Future<StudentProgress?> getStudentProgress(String studentId, String pathId) async {
    try {
      final docs = await _progressCollection
          .where('studentId', isEqualTo: studentId)
          .where('pathId', isEqualTo: pathId)
          .limit(1)
          .get();

      if (docs.docs.isEmpty) return null;
      return StudentProgress.fromFirestore(docs.docs.first);
    } catch (e) {
      throw Exception('Failed to get student progress: $e');
    }
  }

  /// Get all enrolled paths for student
  Stream<List<StudentProgress>> getStudentEnrolledPaths(String studentId) {
    return _progressCollection
        .where('studentId', isEqualTo: studentId)
        .orderBy('lastAccessedAt', descending: true)
        .snapshots()
        .map((snapshot) =>
            snapshot.docs.map((doc) => StudentProgress.fromFirestore(doc)).toList());
  }

  // ==================== HELPER METHODS ====================

  /// Update path module count
  Future<void> _updatePathModuleCount(String pathId) async {
    try {
      final modules = await _modulesCollection.where('pathId', isEqualTo: pathId).get();
      await _pathsCollection.doc(pathId).update({
        'moduleCount': modules.docs.length,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });
    } catch (e) {
      // Silent fail
    }
  }

  /// Update module lesson count
  Future<void> _updateModuleLessonCount(String moduleId) async {
    try {
      final lessons = await _lessonsCollection.where('moduleId', isEqualTo: moduleId).get();
      await _modulesCollection.doc(moduleId).update({
        'lessonCount': lessons.docs.length,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });
    } catch (e) {
      // Silent fail
    }
  }

  /// Recalculate student progress percentage
  Future<void> _updateStudentProgress(String studentId, String pathId) async {
    try {
      final progressDocs = await _progressCollection
          .where('studentId', isEqualTo: studentId)
          .where('pathId', isEqualTo: pathId)
          .limit(1)
          .get();

      if (progressDocs.docs.isEmpty) return;

      final progress = StudentProgress.fromFirestore(progressDocs.docs.first);
      final totalLessons = await _lessonsCollection.where('pathId', isEqualTo: pathId).get();

      if (totalLessons.docs.isEmpty) return;

      final percentage = (progress.completedLessons.length / totalLessons.docs.length) * 100;

      await _progressCollection.doc(progressDocs.docs.first.id).update({
        'overallProgress': percentage,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      });
    } catch (e) {
      // Silent fail
    }
  }
}
