class ScholarshipModel {
  final String id;
  final String title;
  final String description;
  final String country;
  final List<String> fieldOfStudy;
  final String degreeLevel;
  final String fundingType;
  final DateTime deadline;
  final String link;

  ScholarshipModel({
    required this.id,
    required this.title,
    required this.description,
    required this.country,
    required this.fieldOfStudy,
    required this.degreeLevel,
    required this.fundingType,
    required this.deadline,
    required this.link,
  });
}
