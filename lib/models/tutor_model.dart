class TutorModel {
  final String id;
  final String userId;
  final List<String> subjectExpertise;
  final int experienceYears;
  final String qualification;
  final String bio;
  final bool verified;

  TutorModel({
    required this.id,
    required this.userId,
    required this.subjectExpertise,
    required this.experienceYears,
    required this.qualification,
    required this.bio,
    this.verified = false,
  });
}
