import 'package:flutter/foundation.dart';

class CareerAssessmentProvider extends ChangeNotifier {
  String? assessmentId;
  Map<String, dynamic> _data = {};

  Map<String, dynamic> get data => _data;

  void setAssessmentId(String id) {
    assessmentId = id;
    notifyListeners();
  }

  void updateSection(Map<String, dynamic> sectionData) {
    _data.addAll(sectionData);
    notifyListeners();
  }
}
