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
}
