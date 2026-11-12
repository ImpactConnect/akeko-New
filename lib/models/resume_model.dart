class ResumeModel {
  final String userId;
  final String fullName;
  final Map<String, String> contactInfo;
  final List<Map<String, String>> education;
  final List<Map<String, String>> experience;
  final List<String> skills;
  final List<String> achievements;
  final String summary;
  final String? pdfUrl;
  final String? profilePicture;

  ResumeModel({
    required this.userId,
    required this.fullName,
    required this.contactInfo,
    required this.education,
    required this.experience,
    required this.skills,
    required this.achievements,
    required this.summary,
    this.pdfUrl,
    this.profilePicture,
  });

  Map<String, dynamic> toMap() {
    return {
      'userId': userId,
      'fullName': fullName,
      'contactInfo': contactInfo,
      'education': education,
      'experience': experience,
      'skills': skills,
      'achievements': achievements,
      'summary': summary,
      'pdfUrl': pdfUrl,
      'profilePicture': profilePicture,
    };
  }

  factory ResumeModel.fromMap(Map<String, dynamic> map) {
    return ResumeModel(
      userId: map['userId'] ?? '',
      fullName: map['fullName'] ?? '',
      contactInfo: Map<String, String>.from(map['contactInfo'] ?? {}),
      education: List<Map<String, String>>.from((map['education'] as List?)?.map((x) => Map<String, String>.from(x)) ?? []),
      experience: List<Map<String, String>>.from((map['experience'] as List?)?.map((x) => Map<String, String>.from(x)) ?? []),
      skills: List<String>.from(map['skills'] ?? []),
      achievements: List<String>.from(map['achievements'] ?? []),
      summary: map['summary'] ?? '',
      pdfUrl: map['pdfUrl'],
      profilePicture: map['profilePicture'],
    );
  }
}
