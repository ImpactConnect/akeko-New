import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/career_assessment_service.dart';
import '../../routes/app_routes.dart';

/// Assessment page for Graduates / Working Professionals / Career Switchers.
/// 7-Step Wizard:
/// 1. Background
/// 2. Skills & Competencies
/// 3. Motivation
/// 4. Target Clarity
/// 5. Capacity & Constraints
/// 6. Risk Tolerance
/// 7. Market Alignment
class AssessmentProfessionalPage extends StatefulWidget {
  final String assessmentId;
  const AssessmentProfessionalPage({super.key, required this.assessmentId});

  @override
  State<AssessmentProfessionalPage> createState() =>
      _AssessmentProfessionalPageState();
}

class _AssessmentProfessionalPageState
    extends State<AssessmentProfessionalPage> {
  final _pageController = PageController();
  int _currentStep = 0;
  final int _totalSteps = 7;
  bool _loading = false;

  // ─── 1. Background ───────────────────────────────────────
  final _jobTitleCtrl = TextEditingController();
  String? _industrySector;
  String? _yearsExperience;
  final _qualificationCtrl = TextEditingController();
  String? _qualificationLevel;

  static const _industryOptions = [
    'Banking / Finance',
    'Technology / IT',
    'Education',
    'Healthcare',
    'Oil & Gas',
    'Telecommunications',
    'Retail / Sales',
    'Media / Entertainment',
    'Government / Public Sector',
    'Manufacturing',
    'Agriculture',
    'Real Estate',
    'Consulting',
    'Logistics',
    'Legal',
    'Not Employed',
    'Other',
  ];

  static const _experienceOptions = [
    'Fresh Graduate (0-1 years)',
    'Entry Level (1-2 years)',
    'Mid Level (3-5 years)',
    'Senior (5-10 years)',
    'Veteran (10+ years)',
  ];

  static const _qualificationLevels = [
    'SSCE / WAEC',
    'OND / ND',
    'HND',
    'BSc / BA',
    'PGD',
    'MSc / MBA / MA',
    'PhD',
    'Professional (ICAN, ACCA, etc.)',
    'Other',
  ];

  // ─── 2. Skills & Competencies ────────────────────────────
  final _topSkills = <String>{};
  final _softSkills = <String>{};
  final _toolsCtrl = TextEditingController();
  final _tasksPerformedCtrl = TextEditingController();

  static const _hardSkillOptions = [
    'Project Management',
    'Sales / Negotiation',
    'Data Analysis',
    'Programming',
    'Accounting / Finance',
    'Marketing / SEO',
    'UI/UX Design',
    'Writing / Content',
    'Operations',
    'Customer Support',
    'HR / Recruitment',
    'Research',
    'Public Speaking',
    'Legal Compliance',
  ];

  static const _softSkillOptions = [
    'Leadership',
    'Communication',
    'Problem Solving',
    'Teamwork',
    'Adaptability',
    'Creativity',
    'Time Management',
    'Critical Thinking',
    'Empathy/EQ',
  ];

  // ─── 3. Motivation ───────────────────────────────────────
  final _switchReasons = <String>{};
  final _painPointsCtrl = TextEditingController();
  final _successDefinitionCtrl = TextEditingController();

  static const _reasonOptions = [
    'Higher Salary',
    'Remote / Flexible Work',
    'Work-Life Balance',
    'Passion / Fulfillment',
    'Better Growth Prospects',
    'Job Security',
    'Toxic Environment',
    'Relocation',
    'Curiosity / Boredom',
  ];

  // ─── 4. Target Clarity ───────────────────────────────────
  final _targetRoleCtrl = TextEditingController();
  double _targetKnowledgeLevel = 1; // 1-10
  final _expectationsCtrl = TextEditingController();
  String? _transitionPreference;
  String? _targetIndustry;
  String? _preferredCompanySize;
  String? _workEnvironmentPreference;

  static const _transitionOptions = [
    'Lateral Pivot (Use current skills)',
    'Complete Pivot (Start over completely)',
    'Vertical Growth (Advance in current field)',
  ];

  static const _companySizeOptions = [
    'Startup (Fast-paced, agile)',
    'Mid-size (Established, room to grow)',
    'Large Enterprise (Structured, corporate)',
    'No Preference',
  ];

  static const _workEnvironmentOptions = [
    'Highly Collaborative / Team-oriented',
    'Independent / Solo worker',
    'Client-facing / Customer-centric',
    'No Preference',
  ];

  // ─── 5. Capacity & Constraints ───────────────────────────
  String? _timeCommitment;
  String? _trainingDurationCommitment;
  String? _willingToTrain;
  String? _willingToGoBackToSchool;
  String? _willingToTakeOnlineCourse;
  String? _learningStylePreference;
  String? _budgetForTraining;

  static const _timeOptions = [
    '< 5 hours/week',
    '5-10 hours/week',
    '10-20 hours/week',
    '20+ hours/week (Full-time)',
  ];

  static const _trainingDurationOptions = [
    '< 3 months',
    '3-6 months',
    '6-12 months',
    '1-2 years',
    '2+ years (Long-term)',
  ];

  static const _yesNoMaybeOptions = ['Yes', 'No', 'Maybe'];

  static const _learningStyleOptions = [
    'Self-paced (I learn on my own time)',
    'Instructor-led (Structured classes)',
    'Hands-on / Bootcamp (Intensive, practical)',
    'Mentorship-driven (1-on-1 guidance)',
  ];

  static const _budgetOptions = [
    'Free resources only',
    'Up to ₦50,000 / \$30',
    'Up to ₦200,000 / \$120',
    'Bootcamp (₦500K+ / \$300+)',
    'Willing to invest in Degree/Masters (₦1M+ / \$1k+)',
    'Company sponsored',
  ];

  // ─── 6. Risk Tolerance ───────────────────────────────────
  String _willingToStartEntry = 'Maybe';
  String _willingSalaryCut = 'No';

  static const _yesNoMaybe = ['Yes', 'No', 'Maybe'];
  static const _salaryCutOptions = [
    'No',
    'Yes, small cut (<10%)',
    'Yes, significant cut',
    'Only for short term',
  ];

  // ─── 7. Market Alignment ─────────────────────────────────
  String _remotePreference = 'Hybrid';
  String _willingToRelocate = 'No';

  static const _remoteOptions = ['On-site', 'Remote', 'Hybrid', 'Any'];

  @override
  void initState() {
    super.initState();
    _loadSaved();
  }

  @override
  void dispose() {
    _jobTitleCtrl.dispose();
    _qualificationCtrl.dispose();
    _toolsCtrl.dispose();
    _tasksPerformedCtrl.dispose();
    _painPointsCtrl.dispose();
    _successDefinitionCtrl.dispose();
    _targetRoleCtrl.dispose();
    _expectationsCtrl.dispose();
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _loadSaved() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    try {
      final data = await CareerAssessmentService().getAssessment(
        uid: uid,
        assessmentId: widget.assessmentId,
      );
      if (!mounted || data == null) return;
      setState(() {
        _jobTitleCtrl.text = data['job_title'] ?? '';
        _industrySector = data['industry_sector'];
        _yearsExperience = data['years_experience'];
        _qualificationCtrl.text = data['qualification_field'] ?? '';
        _qualificationLevel = data['qualification_level'];
        _tasksPerformedCtrl.text = data['tasks_performed'] ?? '';

        _topSkills.addAll(
          ((data['top_skills'] as List?)?.cast<String>()) ?? [],
        );
        _softSkills.addAll(
          ((data['soft_skills'] as List?)?.cast<String>()) ?? [],
        );
        _toolsCtrl.text = data['tools_proficient'] ?? '';

        _switchReasons.addAll(
          ((data['switch_reasons'] as List?)?.cast<String>()) ?? [],
        );
        _painPointsCtrl.text = data['pain_points'] ?? '';
        _successDefinitionCtrl.text = data['success_definition'] ?? '';

        _targetRoleCtrl.text = data['target_role'] ?? '';
        if (data['target_knowledge_level'] != null) {
          _targetKnowledgeLevel =
              double.tryParse(data['target_knowledge_level'].toString()) ?? 1;
        }
        _expectationsCtrl.text = data['expectations_vs_reality'] ?? '';

        _transitionPreference =
            data['transition_type_preference'] ??
            'Lateral Pivot (Use current skills)';
        _targetIndustry = data['target_industry'];
        _preferredCompanySize = data['preferred_company_size'];
        _workEnvironmentPreference = data['work_environment_preference'];

        _timeCommitment = data['time_commitment'];
        _trainingDurationCommitment = data['training_duration_commitment'];
        _willingToTrain = data['willing_to_train'];
        _willingToGoBackToSchool = data['willing_to_go_back_to_school'];
        _willingToTakeOnlineCourse = data['willing_to_take_online_course'];
        _learningStylePreference = data['learning_style_preference'];
        _budgetForTraining = data['budget_for_training'];

        _willingToStartEntry = data['willing_to_start_entry'] ?? 'Maybe';
        _willingSalaryCut = data['willing_salary_cut'] ?? 'No';

        _remotePreference = data['remote_preference'] ?? 'Hybrid';
        _willingToRelocate = data['willing_to_relocate'] ?? 'No';
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    await CareerAssessmentService().saveSection(
      uid: uid,
      assessmentId: widget.assessmentId,
      data: {
        'job_title': _jobTitleCtrl.text.trim(),
        'industry_sector': _industrySector,
        'years_experience': _yearsExperience,
        'qualification_field': _qualificationCtrl.text.trim(),
        'qualification_level': _qualificationLevel,
        'tasks_performed': _tasksPerformedCtrl.text.trim(),
        'top_skills': _topSkills.toList(),
        'soft_skills': _softSkills.toList(),
        'tools_proficient': _toolsCtrl.text.trim(),
        'switch_reasons': _switchReasons.toList(),
        'pain_points': _painPointsCtrl.text.trim(),
        'success_definition': _successDefinitionCtrl.text.trim(),

        'target_role': _targetRoleCtrl.text.trim(),
        'target_knowledge_level': _targetKnowledgeLevel,
        'expectations_vs_reality': _expectationsCtrl.text.trim(),
        'transition_type_preference': _transitionPreference,
        'target_industry': _targetIndustry,
        'preferred_company_size': _preferredCompanySize,
        'work_environment_preference': _workEnvironmentPreference,

        'time_commitment': _timeCommitment,
        'training_duration_commitment': _trainingDurationCommitment,
        'willing_to_train': _willingToTrain,
        'willing_to_go_back_to_school': _willingToGoBackToSchool,
        'willing_to_take_online_course': _willingToTakeOnlineCourse,
        'learning_style_preference': _learningStylePreference,
        'budget_for_training': _budgetForTraining,

        'willing_to_start_entry': _willingToStartEntry,
        'willing_salary_cut': _willingSalaryCut,
        'remote_preference': _remotePreference,
        'willing_to_relocate': _willingToRelocate,
        'life_stage': 'professional', // Ensure prompt context knows this
      },
    );
  }

  void _nextStep() {
    if (_currentStep < _totalSteps - 1) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
      setState(() => _currentStep++);
    } else {
      _submit();
    }
  }

  void _prevStep() {
    if (_currentStep > 0) {
      _pageController.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
      setState(() => _currentStep--);
    } else {
      Navigator.pop(context);
    }
  }

  Future<void> _submit() async {
    setState(() => _loading = true);
    try {
      await _save();
      if (!mounted) return;
      // Navigate to Shortlist logic (handled by CareerShortlistScreen)
      // We push a "force" refresh to generate the customized shortlist
      await Navigator.pushNamed(
        context,
        AppRoutes.careerShortlist,
        arguments: {'assessmentId': widget.assessmentId, 'force': true},
      );
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error saving: $e')));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Career Switcher Profile',
              style: TextStyle(fontSize: 16),
            ),
            Text(
              'Step ${_currentStep + 1} of $_totalSteps',
              style: const TextStyle(fontSize: 12, color: Colors.grey),
            ),
          ],
        ),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: _prevStep,
        ),
        actions: [TextButton(onPressed: _save, child: const Text('Save'))],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(4),
          child: LinearProgressIndicator(
            value: (_currentStep + 1) / _totalSteps,
            backgroundColor: Colors.grey[200],
          ),
        ),
      ),
      body: PageView(
        controller: _pageController,
        physics: const NeverScrollableScrollPhysics(), // Prevent swipe
        children: [
          _buildStep1Background(),
          _buildStep2Skills(),
          _buildStep3Motivation(),
          _buildStep4Target(),
          _buildStep5Capacity(),
          _buildStep6Risk(),
          _buildStep7Market(),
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
                    onPressed: _prevStep,
                    child: const Text('Back'),
                  ),
                ),
              if (_currentStep > 0) const SizedBox(width: 16),
              Expanded(
                flex: 2,
                child: ElevatedButton(
                  onPressed: _loading ? null : _nextStep,
                  child: _loading
                      ? const SizedBox(
                          height: 20,
                          width: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Text(
                          _currentStep == _totalSteps - 1
                              ? 'Finish & Analyze'
                              : 'Next',
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ─── Step Builders ───────────────────────────────────────

  Widget _buildStep1Background() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Professional Background', 'Where are you coming from?'),
          _buildQuestionCard(
            title: 'Current Job Title',
            content: _TextField('e.g. Bank Teller, Developer', _jobTitleCtrl),
          ),
          _buildQuestionCard(
            title: 'Industry / Sector',
            content: _Dropdown(
              'Select Industry',
              _industryOptions,
              _industrySector,
              (v) => setState(() => _industrySector = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Years of Experience',
            content: _Dropdown(
              'Select Range',
              _experienceOptions,
              _yearsExperience,
              (v) => setState(() => _yearsExperience = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Education',
            content: Column(
              children: [
                _Dropdown(
                  'Qualification Level',
                  _qualificationLevels,
                  _qualificationLevel,
                  (v) => setState(() => _qualificationLevel = v),
                ),
                const SizedBox(height: 12),
                _TextField(
                  'Field of Study (e.g. Economics)',
                  _qualificationCtrl,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep2Skills() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Skills & Competencies', 'What can you bring to the table?'),
          _buildQuestionCard(
            title: 'Tasks you perform regularly',
            content: _TextField(
              'Briefly list key daily tasks...',
              _tasksPerformedCtrl,
              maxLines: 3,
            ),
          ),
          _buildQuestionCard(
            title: 'Hard Skills (Select all that apply)',
            content: _MultiSelect(_hardSkillOptions, _topSkills),
          ),
          _buildQuestionCard(
            title: 'Soft Skills (Transferable)',
            content: _MultiSelect(_softSkillOptions, _softSkills),
          ),
          _buildQuestionCard(
            title: 'Tools & Software proficient in',
            content: _TextField('e.g. Excel, Python, Jira', _toolsCtrl),
          ),
        ],
      ),
    );
  }

  Widget _buildStep3Motivation() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Motivation', 'Why the switch?'),
          _buildQuestionCard(
            title: 'Primary Reasons for Switching',
            content: _MultiSelect(_reasonOptions, _switchReasons),
          ),
          _buildQuestionCard(
            title: 'Pain Points in current role',
            content: _TextField(
              'What do you want to escape?',
              _painPointsCtrl,
              maxLines: 3,
            ),
          ),
          _buildQuestionCard(
            title: 'Success Definition',
            content: _TextField(
              'What does success look like to you now?',
              _successDefinitionCtrl,
              maxLines: 2,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep4Target() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Target Clarity', 'Do you have a specific destination?'),
          _buildQuestionCard(
            title: 'Target Role or Industry (Optional)',
            content: _TextField(
              'e.g. Data Analyst, or "Unsure"',
              _targetRoleCtrl,
            ),
          ),
          _buildQuestionCard(
            title: 'Knowledge of this target field (1-10)',
            content: Slider(
              value: _targetKnowledgeLevel,
              min: 1,
              max: 10,
              divisions: 9,
              label: _targetKnowledgeLevel.round().toString(),
              onChanged: (v) => setState(() => _targetKnowledgeLevel = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Transition Preference',
            content: _Dropdown(
              'Select Transition Type',
              _transitionOptions,
              _transitionPreference,
              (v) => setState(() => _transitionPreference = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Expectations vs Reality',
            content: _TextField(
              'What do you expect from this new career?',
              _expectationsCtrl,
              maxLines: 3,
            ),
          ),
          const SizedBox(height: 12),
          _buildQuestionCard(
            title: 'Target Industry / Sector',
            content: _Dropdown(
              'Select Industry',
              [..._industryOptions, 'Not Sure', 'Open to Any'],
              _targetIndustry,
              (v) => setState(() => _targetIndustry = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Preferred Company Size',
            content: _Dropdown(
              'Select Company Size',
              _companySizeOptions,
              _preferredCompanySize,
              (v) => setState(() => _preferredCompanySize = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Work Environment',
            content: _Dropdown(
              'Select Environment Preferences',
              _workEnvironmentOptions,
              _workEnvironmentPreference,
              (v) => setState(() => _workEnvironmentPreference = v),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep5Capacity() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Capacity & Constraints', 'What resources do you have?'),
          _buildQuestionCard(
            title: 'Weekly Time Commitment',
            content: _Dropdown(
              'Select Hours',
              _timeOptions,
              _timeCommitment,
              (v) => setState(() => _timeCommitment = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Training Duration Commitment',
            content: _Dropdown(
              'Select duration',
              _trainingDurationOptions,
              _trainingDurationCommitment,
              (v) => setState(() => _trainingDurationCommitment = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Willing to undergo new training?',
            content: _Dropdown(
              'Select Option',
              _yesNoMaybeOptions,
              _willingToTrain,
              (v) => setState(() => _willingToTrain = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Willing to go back to school (Degree/Masters)?',
            content: _Dropdown(
              'Select Option',
              _yesNoMaybeOptions,
              _willingToGoBackToSchool,
              (v) => setState(() => _willingToGoBackToSchool = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Willing to take online courses/certifications?',
            content: _Dropdown(
              'Select Option',
              _yesNoMaybeOptions,
              _willingToTakeOnlineCourse,
              (v) => setState(() => _willingToTakeOnlineCourse = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Preferred Learning Style',
            content: _Dropdown(
              'Select style',
              _learningStyleOptions,
              _learningStylePreference,
              (v) => setState(() => _learningStylePreference = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Financial Budget for Training',
            content: _Dropdown(
              'Select Budget',
              _budgetOptions,
              _budgetForTraining,
              (v) => setState(() => _budgetForTraining = v),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep6Risk() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Risk Tolerance', 'How big a leap can you take?'),
          _buildQuestionCard(
            title: 'Willing to start at Entry Level?',
            content: _ChipSelect(
              _yesNoMaybe,
              _willingToStartEntry,
              (v) => setState(() => _willingToStartEntry = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Willing to take a Salary Cut?',
            content: _ChipSelect(
              _salaryCutOptions,
              _willingSalaryCut,
              (v) => setState(() => _willingSalaryCut = v),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep7Market() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Header('Market Alignment', 'Where do you want to work?'),
          _buildQuestionCard(
            title: 'Work Environment Preference',
            content: _ChipSelect(
              _remoteOptions,
              _remotePreference,
              (v) => setState(() => _remotePreference = v),
            ),
          ),
          _buildQuestionCard(
            title: 'Willing to Relocate?',
            content: _ChipSelect(
              _yesNoMaybe,
              _willingToRelocate,
              (v) => setState(() => _willingToRelocate = v),
            ),
          ),
        ],
      ),
    );
  }

  // ─── Reusable Components ─────────────────────────────────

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

  Widget _TextField(
    String label,
    TextEditingController ctrl, {
    int maxLines = 1,
  }) {
    return TextField(
      controller: ctrl,
      maxLines: maxLines,
      decoration: InputDecoration(
        labelText: maxLines > 1 ? label : null,
        hintText: maxLines == 1 ? label : null,
        border: const OutlineInputBorder(),
        isDense: true,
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
      isExpanded: true,
      items: items
          .map((e) => DropdownMenuItem(value: e, child: Text(e)))
          .toList(),
      onChanged: onChanged,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 12,
          vertical: 12,
        ),
      ),
    );
  }

  Widget _MultiSelect(List<String> options, Set<String> selected) {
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

  Widget _ChipSelect(
    List<String> options,
    String selected,
    ValueChanged<String> onChanged,
  ) {
    return Wrap(
      spacing: 8,
      children: options.map((opt) {
        final isSel = selected == opt;
        return ChoiceChip(
          label: Text(opt),
          selected: isSel,
          onSelected: (v) => v ? onChanged(opt) : null,
        );
      }).toList(),
    );
  }
}
