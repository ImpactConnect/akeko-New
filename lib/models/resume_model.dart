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
  });
}
