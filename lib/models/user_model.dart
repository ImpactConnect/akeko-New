class UserModel {
  final String uid;
  final String fullName;
  final String email;
  final String role;
  final String? gender;
  final String? country;
  final String? state;
  final String? educationLevel;
  final String? institution;
  final String? course;
  final List<String>? skills;
  final String? bio;
  final String? profileImage;
  final bool verified;
  final DateTime createdAt;

  UserModel({
    required this.uid,
    required this.fullName,
    required this.email,
    required this.role,
    this.gender,
    this.country,
    this.state,
    this.educationLevel,
    this.institution,
    this.course,
    this.skills,
    this.bio,
    this.profileImage,
    this.verified = false,
    required this.createdAt,
  });
}
