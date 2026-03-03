import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';

/// Assessment page for Tertiary Institution Students.
/// Refactored into a Multi-Step Wizard for Specialization Advisor.
class AssessmentTertiaryPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentTertiaryPage({super.key, required this.assessmentId});

  @override
  State<AssessmentTertiaryPage> createState() => _AssessmentTertiaryPageState();
}

class _AssessmentTertiaryPageState extends State<AssessmentTertiaryPage> {
  final _pageCtrl = PageController();
  int _currentStep = 0;
  bool _saving = false;

  // ─── 1. Academic Performance Mapping ───
  final _institutionCtrl = TextEditingController();
  final _courseCtrl = TextEditingController();
  String? _currentLevel;
  String? _cgpaRange;
  String? _institutionType;

  // New Fields
  final List<String> _coreCourses = [];
  final List<String> _enjoyedCourses =
      []; // "Highest grades" implied overlap or separate? User asked for "Courses enjoyed most vs least"
  final List<String> _hatedCourses = [];
  final List<String> _highGradeCourses = [];
  final List<String> _lowGradeCourses = [];
  final List<String> _intuitiveTopics = [];
  final List<String> _confusingTopics = [];

  // ─── 2. Interest & Curiosity Signals ───
  final List<String> _voluntaryReading = [];
  final _projectsEnjoyedCtrl = TextEditingController();
  final List<String> _curiosityAreas = []; // Areas they ask questions about
  String? _problemTypePref; // Theory, Calculation, Design, Applied

  // ─── 3. Practical Exposure & Skills ───
  final List<String> _practicalExperiences = []; // Labs, Internships, etc.
  final List<String> _toolsUsed = [];
  double _handsOnComfort = 5; // 1-10

  // ─── 4. Career Awareness Check ───
  final List<String> _knownCareers = [];
  final _consideringVsUnsureCtrl = TextEditingController();
  String? _pathwayPref; // Industry, Academic, Entrepreneurship

  // ─── 5. Learning Style & Work Preference ───
  double _theoryVsPractical = 5; // 1 (Theory) - 10 (Practical)
  String? _structurePref; // Structured vs Open-ended
  String? _teamPref; // Team vs Solo
  String? _learningCurveTolerance; // Low / High

  // ─── 6. Constraints & Reality Factors ───
  final List<String> _accessToResources = []; // Labs, Mentors
  String? _financialAbility; // Low, Medium, High
  String? _timeAvailability; // Limited, Moderate, High

  // ─── 7. Readiness for Upskilling ───
  String? _upskillWillingness; // Yes, Maybe, No
  String? _selfLearnComfort; // Low, Medium, High

  // ─── Options ───
  static const _levelOptions = [
    '100L',
    '200L',
    '300L',
    '400L',
    '500L',
    'Final Year',
    'MSc',
    'PhD',
    'HND 1',
    'HND 2',
    'ND 1',
    'ND 2',
    'NCE 1',
    'NCE 2',
    'NCE 3',
  ];
  static const _institutionTypes = [
    'University',
    'Polytechnic',
    'College of Education',
    'Other',
  ];
  static const _problemTypes = [
    'Theory-heavy',
    'Calculation-based',
    'Design-oriented',
    'Applied/Hands-on',
  ];
  static const _pathways = [
    'Industry/Corporate',
    'Academic/Research',
    'Entrepreneurship',
    'Undecided',
  ];
  static const _structureOptions = [
    'Structured Tasks',
    'Open-ended Problems',
    'Mix of both',
  ];
  static const _teamOptions = ['Solo Work', 'Teamwork', 'No Preference'];
  static const _financialOptions = [
    'Low (Free resources only)',
    'Medium (Can afford some)',
    'High (Can pay for certs)',
  ];
  static const _timeOptions = [
    'Limited (<5 hrs/wk)',
    'Moderate (5-15 hrs/wk)',
    'High (20+ hrs/wk)',
  ];
  static const _comfortOptions = ['Low', 'Medium', 'High'];
  static const _yesNoMaybe = ['Yes', 'Maybe', 'No'];

  @override
  void initState() {
    super.initState();
    _loadSaved();
  }

  Future<void> _loadSaved() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final data = await CareerAssessmentService().getAssessment(
      uid: uid,
      assessmentId: widget.assessmentId,
    );
    if (!mounted || data == null) return;

    setState(() {
      _institutionCtrl.text = data['institution_name'] ?? '';
      _courseCtrl.text = data['current_course'] ?? '';
      _currentLevel = data['current_level'];
      _cgpaRange = data['cgpa_range'];
      _institutionType = data['institution_type'];

      _restoreList(data['core_courses'], _coreCourses);
      _restoreList(data['enjoyed_courses'], _enjoyedCourses);
      _restoreList(data['hated_courses'], _hatedCourses);
      _restoreList(data['high_grade_courses'], _highGradeCourses);
      _restoreList(data['low_grade_courses'], _lowGradeCourses);
      _restoreList(data['intuitive_topics'], _intuitiveTopics);
      _restoreList(data['confusing_topics'], _confusingTopics);

      _restoreList(data['voluntary_reading'], _voluntaryReading);
      _projectsEnjoyedCtrl.text = data['projects_enjoyed'] ?? '';
      _restoreList(data['curiosity_areas'], _curiosityAreas);
      _problemTypePref = data['problem_type_pref'];

      _restoreList(data['practical_experiences'], _practicalExperiences);
      _restoreList(data['tools_used'], _toolsUsed);
      _handsOnComfort = (data['hands_on_comfort'] as num?)?.toDouble() ?? 5;

      _restoreList(data['known_careers'], _knownCareers);
      _consideringVsUnsureCtrl.text = data['considering_vs_unsure'] ?? '';
      _pathwayPref = data['pathway_pref'];

      _theoryVsPractical =
          (data['theory_vs_practical'] as num?)?.toDouble() ?? 5;
      _structurePref = data['structure_pref'];
      _teamPref = data['team_pref'];
      _learningCurveTolerance = data['learning_curve_tolerance'];

      _restoreList(data['access_resources'], _accessToResources);
      _financialAbility = data['financial_ability'];
      _timeAvailability = data['time_availability'];

      _upskillWillingness = data['upskill_willingness'];
      _selfLearnComfort = data['self_learn_comfort'];
    });
  }

  void _restoreList(dynamic source, List<String> target) {
    if (source is List) {
      target.clear();
      target.addAll(source.map((e) => e.toString()));
    }
  }

  Future<void> _save({bool submit = false}) async {
    setState(() => _saving = true);
    final uid = FirebaseAuth.instance.currentUser!.uid;

    final payload = {
      // 1. Academic
      'institution_name': _institutionCtrl.text.trim(),
      'current_course': _courseCtrl.text.trim(),
      'current_level': _currentLevel,
      'cgpa_range': _cgpaRange,
      'institution_type': _institutionType,
      'core_courses': _coreCourses,
      'enjoyed_courses': _enjoyedCourses,
      'hated_courses': _hatedCourses,
      'high_grade_courses': _highGradeCourses,
      'low_grade_courses': _lowGradeCourses,
      'intuitive_topics': _intuitiveTopics,
      'confusing_topics': _confusingTopics,

      // 2. Interest
      'voluntary_reading': _voluntaryReading,
      'projects_enjoyed': _projectsEnjoyedCtrl.text.trim(),
      'curiosity_areas': _curiosityAreas,
      'problem_type_pref': _problemTypePref,

      // 3. Practical
      'practical_experiences': _practicalExperiences,
      'tools_used': _toolsUsed,
      'hands_on_comfort': _handsOnComfort,

      // 4. Awareness
      'known_careers': _knownCareers,
      'considering_vs_unsure': _consideringVsUnsureCtrl.text.trim(),
      'pathway_pref': _pathwayPref,

      // 5. Style
      'theory_vs_practical': _theoryVsPractical,
      'structure_pref': _structurePref,
      'team_pref': _teamPref,
      'learning_curve_tolerance': _learningCurveTolerance,

      // 6. Constraints
      'access_resources': _accessToResources,
      'financial_ability': _financialAbility,
      'time_availability': _timeAvailability,

      // 7. Readiness
      'upskill_willingness': _upskillWillingness,
      'self_learn_comfort': _selfLearnComfort,
    };

    try {
      if (submit) {
        await CareerAssessmentService().saveSection(
          uid: uid,
          assessmentId: widget.assessmentId,
          data: payload,
        );
        await CareerAssessmentService().submit(
          uid: uid,
          assessmentId: widget.assessmentId,
        );
      } else {
        await CareerAssessmentService().saveSection(
          uid: uid,
          assessmentId: widget.assessmentId,
          data: payload,
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _nextPage() {
    if (_currentStep < 6) {
      _pageCtrl.nextPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
      setState(() => _currentStep++);
      _save(); // Autosave between steps
    } else {
      _submit();
    }
  }

  void _prevPage() {
    if (_currentStep > 0) {
      _pageCtrl.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
      setState(() => _currentStep--);
    } else {
      Navigator.pop(context);
    }
  }

  Future<void> _submit() async {
    try {
      await _save(submit: true);
      if (mounted) {
        Navigator.pushReplacementNamed(
          context,
          AppRoutes.careerShortlist,
          arguments: {'assessmentId': widget.assessmentId},
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error submitting: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Step ${_currentStep + 1} of 7'),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(4),
          child: LinearProgressIndicator(
            value: (_currentStep + 1) / 7,
            backgroundColor: Colors.grey[200],
          ),
        ),
      ),
      body: PageView(
        controller: _pageCtrl,
        physics: const NeverScrollableScrollPhysics(), // Disable swipe
        children: [
          _buildStep1Academic(),
          _buildStep2Interest(),
          _buildStep3Practical(),
          _buildStep4Awareness(),
          _buildStep5Style(),
          _buildStep6Constraints(),
          _buildStep7Readiness(),
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16.0),
          child: Row(
            children: [
              if (_currentStep > 0)
                Expanded(
                  child: OutlinedButton(
                    onPressed: _prevPage,
                    child: const Text('Back'),
                  ),
                )
              else
                const Expanded(child: SizedBox()),
              const SizedBox(width: 16),
              Expanded(
                child: ElevatedButton(
                  onPressed: _nextPage,
                  child: Text(
                    _currentStep == 6 ? 'Submit & Get Results' : 'Next',
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ─── Step Builders ───

  Widget _buildStep1Academic() {
    // Academic Performance Mapping
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(
            'Academic Performance Mapping',
            'Help us find your natural strengths.',
          ),
          _buildQuestionCard(
            title: 'Institution Type',
            content: _Dropdown(
              'Select Type',
              _institutionTypes,
              _institutionType,
              (v) => setState(() => _institutionType = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Institution Name',
            content: _TextField('Enter name', _institutionCtrl),
          ),
          _buildQuestionCard(
            title: 'Course of Study',
            content: _TextField('Enter course', _courseCtrl),
          ),
          _buildQuestionCard(
            title: 'Current Level',
            content: _Dropdown(
              'Select Level',
              _levelOptions,
              _currentLevel,
              (v) => setState(() => _currentLevel = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Core courses taken so far',
            content: _TagInput('', _coreCourses),
          ),
          _buildQuestionCard(
            title: 'Courses you Enjoyed most',
            content: _TagInput('', _enjoyedCourses),
          ),
          _buildQuestionCard(
            title: 'Courses you Hated/Enjoyed least',
            content: _TagInput('', _hatedCourses),
          ),
          _buildQuestionCard(
            title: 'Courses with Highest Grades',
            content: _TagInput('', _highGradeCourses),
          ),
          _buildQuestionCard(
            title: 'Courses with Lowest Grades',
            content: _TagInput('', _lowGradeCourses),
          ),
          _buildQuestionCard(
            title: 'Topics that feel Intuitive',
            content: _TagInput('', _intuitiveTopics),
          ),
          _buildQuestionCard(
            title: 'Topics that are Confusing',
            content: _TagInput('', _confusingTopics),
          ),
        ],
      ),
    );
  }

  Widget _buildStep2Interest() {
    // Interest & Curiosity
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(
            'Interest & Curiosity',
            'Separating "Good at" from "Actually like".',
          ),
          _buildQuestionCard(
            title: 'Topics you read about voluntarily',
            content: _TagInput('', _voluntaryReading),
          ),
          _buildQuestionCard(
            title: 'Projects/Assignments you enjoyed',
            content: _TextField(
              'Describe briefly',
              _projectsEnjoyedCtrl,
              maxLines: 3,
            ),
          ),
          _buildQuestionCard(
            title: 'Areas you ask questions about most',
            content: _TagInput('', _curiosityAreas),
          ),
          _buildQuestionCard(
            title: 'Preferred type of problems',
            content: Wrap(
              spacing: 8,
              children: _problemTypes
                  .map(
                    (e) => ChoiceChip(
                      label: Text(e),
                      selected: _problemTypePref == e,
                      onSelected: (v) =>
                          setState(() => _problemTypePref = v ? e : null),
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep3Practical() {
    // Practical Exposure
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(
            'Practical Exposure & Skills',
            'What have you actually done?',
          ),
          _buildQuestionCard(
            title: 'Labs, workshops, internships done',
            content: _MultiSelect([
              'Lab Work',
              'Workshop',
              'Internship',
              'Fieldwork',
              'Design Project',
              'Research',
            ], _practicalExperiences),
          ),
          _buildQuestionCard(
            title: 'Tools/Software used',
            content: _TagInput('', _toolsUsed),
          ),
          _buildQuestionCard(
            title: 'Comfort level with hands-on work (1-10)',
            content: Slider(
              value: _handsOnComfort,
              min: 1,
              max: 10,
              divisions: 9,
              label: _handsOnComfort.round().toString(),
              onChanged: (v) => setState(() => _handsOnComfort = v),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep4Awareness() {
    // Career Awareness
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(
            'Career Awareness',
            'Bridges school choices with real-world outcomes.',
          ),
          _buildQuestionCard(
            title: 'Possible careers you know from your course',
            content: _TagInput('', _knownCareers),
          ),
          _buildQuestionCard(
            title: 'Careers you are considering vs Unsure about',
            content: _TextField(
              'Describe briefly',
              _consideringVsUnsureCtrl,
              maxLines: 3,
            ),
          ),
          _buildQuestionCard(
            title: 'Preferred Pathway',
            content: Column(
              children: _pathways
                  .map(
                    (e) => RadioListTile<String>(
                      title: Text(e),
                      value: e,
                      groupValue: _pathwayPref,
                      onChanged: (v) => setState(() => _pathwayPref = v),
                      contentPadding: EdgeInsets.zero,
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep5Style() {
    // Learning Style
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Learning Style & Work Preference', 'Matching work style.'),
          _buildQuestionCard(
            title: 'Preference: Theory vs Practical Application',
            content: Row(
              children: [
                const Text('Theory'),
                Expanded(
                  child: Slider(
                    value: _theoryVsPractical,
                    min: 1,
                    max: 10,
                    divisions: 9,
                    onChanged: (v) => setState(() => _theoryVsPractical = v),
                  ),
                ),
                const Text('Practical'),
              ],
            ),
          ),
          _buildQuestionCard(
            title: 'Structure Preference',
            content: Wrap(
              spacing: 8,
              children: _structureOptions
                  .map(
                    (e) => ChoiceChip(
                      label: Text(e),
                      selected: _structurePref == e,
                      onSelected: (v) =>
                          setState(() => _structurePref = v ? e : null),
                    ),
                  )
                  .toList(),
            ),
          ),
          _buildQuestionCard(
            title: 'Team Preference',
            content: Wrap(
              spacing: 8,
              children: _teamOptions
                  .map(
                    (e) => ChoiceChip(
                      label: Text(e),
                      selected: _teamPref == e,
                      onSelected: (v) =>
                          setState(() => _teamPref = v ? e : null),
                    ),
                  )
                  .toList(),
            ),
          ),
          _buildQuestionCard(
            title: 'Tolerance for long learning curves',
            content: Row(
              children: ['Low', 'High']
                  .map(
                    (e) => Padding(
                      padding: const EdgeInsets.only(right: 16),
                      child: ChoiceChip(
                        label: Text(e),
                        selected: _learningCurveTolerance == e,
                        onSelected: (v) => setState(
                          () => _learningCurveTolerance = v ? e : null,
                        ),
                      ),
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep6Constraints() {
    // Constraints
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(
            'Constraints & Reality Factors',
            'Keeping recommendations realistic.',
          ),
          _buildQuestionCard(
            title: 'Access to resources in school',
            content: _MultiSelect([
              'Labs',
              'Workshops',
              'Mentors',
              'Reliable Internet',
              'Library',
            ], _accessToResources),
          ),
          _buildQuestionCard(
            title: 'Financial Ability for Extra Certs',
            content: Column(
              children: _financialOptions
                  .map(
                    (e) => RadioListTile(
                      title: Text(e),
                      value: e,
                      groupValue: _financialAbility,
                      onChanged: (v) => setState(() => _financialAbility = v),
                      contentPadding: EdgeInsets.zero,
                    ),
                  )
                  .toList(),
            ),
          ),
          _buildQuestionCard(
            title: 'Time Availability alongside coursework',
            content: Column(
              children: _timeOptions
                  .map(
                    (e) => RadioListTile(
                      title: Text(e),
                      value: e,
                      groupValue: _timeAvailability,
                      onChanged: (v) => setState(() => _timeAvailability = v),
                      contentPadding: EdgeInsets.zero,
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep7Readiness() {
    // Readiness
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header(
            'Readiness for Upskilling',
            'Suggesting complementary skills.',
          ),
          _buildQuestionCard(
            title: 'Willingness to learn tools outside school',
            content: Wrap(
              spacing: 8,
              children: _yesNoMaybe
                  .map(
                    (e) => ChoiceChip(
                      label: Text(e),
                      selected: _upskillWillingness == e,
                      onSelected: (v) =>
                          setState(() => _upskillWillingness = v ? e : null),
                    ),
                  )
                  .toList(),
            ),
          ),
          _buildQuestionCard(
            title: 'Comfort with Self-learning (Online/Docs)',
            content: Wrap(
              spacing: 8,
              children: _comfortOptions
                  .map(
                    (e) => ChoiceChip(
                      label: Text(e),
                      selected: _selfLearnComfort == e,
                      onSelected: (v) =>
                          setState(() => _selfLearnComfort = v ? e : null),
                    ),
                  )
                  .toList(),
            ),
          ),
        ],
      ),
    );
  }

  // ─── Reusable Widgets ───

  Widget _Header(String title, String subtitle) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 4),
        Text(subtitle, style: TextStyle(fontSize: 14, color: Colors.grey[600])),
        const SizedBox(height: 20),
      ],
    );
  }

  Widget _TextField(
    String label,
    TextEditingController ctrl, {
    int maxLines = 1,
  }) {
    return TextField(
      controller: ctrl,
      maxLines: maxLines,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
    );
  }

  Widget _Dropdown(
    String label,
    List<String> items,
    String? value,
    ValueChanged<String?> onChanged,
  ) {
    return DropdownButtonFormField<String>(
      value: value,
      items: items
          .map((e) => DropdownMenuItem(value: e, child: Text(e)))
          .toList(),
      onChanged: onChanged,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
    );
  }

  // Custom Tag Input
  Widget _TagInput(String label, List<String> tags) {
    final ctrl = TextEditingController();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Label handled by card
        Wrap(
          spacing: 8,
          children: tags
              .map(
                (t) => Chip(
                  label: Text(t),
                  onDeleted: () => setState(() => tags.remove(t)),
                ),
              )
              .toList(),
        ),
        TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            hintText: 'Type and press Enter/Comma',
            isDense: true,
            border: OutlineInputBorder(),
          ),
          onSubmitted: (v) => _addTag(ctrl, tags),
          onChanged: (v) {
            if (v.endsWith(',') || v.endsWith(';')) {
              _addTag(ctrl, tags);
            }
          },
        ),
      ],
    );
  }

  void _addTag(TextEditingController ctrl, List<String> tags) {
    var txt = ctrl.text.replaceAll(',', '').replaceAll(';', '').trim();
    if (txt.isNotEmpty && !tags.contains(txt)) {
      setState(() => tags.add(txt));
      ctrl.clear();
    }
  }

  Widget _MultiSelect(List<String> options, List<String> selected) {
    return Wrap(
      spacing: 8,
      children: options.map((opt) {
        final isSel = selected.contains(opt);
        return FilterChip(
          label: Text(opt),
          selected: isSel,
          onSelected: (v) =>
              setState(() => v ? selected.add(opt) : selected.remove(opt)),
        );
      }).toList(),
    );
  }

  Widget _buildQuestionCard({required String title, required Widget content}) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: SizedBox(
          width: double.infinity,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 16,
                ),
              ),
              const SizedBox(height: 12),
              content,
            ],
          ),
        ),
      ),
    );
  }
}
