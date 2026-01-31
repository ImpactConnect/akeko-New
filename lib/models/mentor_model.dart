import 'package:cloud_firestore/cloud_firestore.dart';

class MentorModel {
  final String id;
  final String userId;
  final List<String> expertise;
  final int yearsExperience;
  final String bio;
  final String? linkedIn;
  final bool verified;

  MentorModel({
    required this.id,
    required this.userId,
    required this.expertise,
    required this.yearsExperience,
    required this.bio,
    this.linkedIn,
    this.verified = false,
  });

  factory MentorModel.fromFirestore(DocumentSnapshot doc) {
    final data = doc.data() as Map<String, dynamic>;
    return MentorModel(
      id: doc.id,
      userId: data['userId'] ?? '',
      expertise: List<String>.from(data['expertise'] ?? []),
      yearsExperience: data['yearsExperience'] ?? 0,
      bio: data['bio'] ?? '',
      linkedIn: data['linkedIn'],
      verified: data['verified'] ?? false,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'userId': userId,
      'expertise': expertise,
      'yearsExperience': yearsExperience,
      'bio': bio,
      'linkedIn': linkedIn,
      'verified': verified,
    };
  }
}
