import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/mentor_model.dart';

class MentorService {
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  Future<List<MentorModel>> getMentorsByTopics(List<String> topics) async {
    try {
      // Note: `array-contains-any` allows searching if the document's array contains ANY of the provided values.
      // However, Firestore limits 'array-contains-any' to 10 values maximum.
      if (topics.isEmpty) return [];

      // We limit to 10 topics to satisfy Firestore constraints
      final searchTopics = topics.take(10).toList();

      final snapshot = await _db
          .collection('mentors')
          .where('expertise', arrayContainsAny: searchTopics)
          .where('verified', isEqualTo: true)
          .limit(20)
          .get();

      return snapshot.docs
          .map((doc) => MentorModel.fromFirestore(doc))
          .toList();
    } catch (e) {
      print('Error fetching mentors: $e');
      return [];
    }
  }
}
