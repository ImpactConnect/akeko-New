import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class MentorProfileEditScreen extends StatefulWidget {
  final String mentorId;
  final Map<String, dynamic> mentorData;
  final String? focusSection;

  const MentorProfileEditScreen({
    super.key,
    required this.mentorId,
    required this.mentorData,
    this.focusSection,
  });

  @override
  State<MentorProfileEditScreen> createState() => _MentorProfileEditScreenState();
}

class _MentorProfileEditScreenState extends State<MentorProfileEditScreen> {
  final _formKey = GlobalKey<FormState>();
  
  // Controllers
  late TextEditingController _bioController;
  late TextEditingController _professionalBackgroundController;
  late TextEditingController _achievementsController;
  late TextEditingController _linkedInController;
  late TextEditingController _currentJobTitleController;
  late TextEditingController _currentCompanyController;
  
  // Dropdown values
  String? _qualification;
  String? _careerLevel;
  String? _experienceRange;
  String? _preferredTime;
  
  // Multi-select sets
  Set<String> _selectedExpertise = {};
  Set<String> _selectedMentorshipFocus = {};
  Set<String> _availableDays = {};
  Set<String> _communicationModes = {};
  String? _selectedProfessionalField;
  
  bool _isLoading = false;

  // Professional fields/industries (must match registration options)
  static const List<String> _professionalFieldOptions = [
    'Technology & Software',
    'Finance & Banking',
    'Healthcare & Medicine',
    'Education & Academia',
    'Business & Consulting',
    'Marketing & Advertising',
    'Law & Legal Services',
    'Engineering & Manufacturing',
    'Creative Arts & Design',
    'Media & Entertainment',
    'Government & Public Service',
    'Real Estate & Construction',
    'Agriculture & Environment',
    'Non-Profit & Social Impact',
    'Entrepreneurship & Startups',
    'Other',
  ];

  // Options (matching onboarding form)
  static const List<String> _qualificationOptions = [
    'High School Diploma',
    "Bachelor's",
    "Master's",
    'PhD',
    'Professional Certification',
    'Postgraduate Diploma',
  ];

  static const List<String> _careerLevelOptions = [
    'Student',
    'Graduate',
    'Professional',
    'Senior Professional',
  ];

  static const List<String> _experienceOptions = [
    '1-2 years',
    '3-4 years',
    '5-10 years',
    '10+ years',
    '20+ years',
  ];

  static const List<String> _expertiseOptions = [
    'Software Engineering',
    'Data Science',
    'Business',
    'Finance',
    'Marketing',
    'Design',
    'Healthcare',
    'Education',
    'Law',
    'Entrepreneurship',
    'Product Management',
    'Other',
  ];

  static const List<String> _mentorshipFocusOptions = [
    'Career Guidance',
    'Academic Support',
    'Exam Preparation',
    'University Admission',
    'Scholarship Guidance',
  ];

  static const List<String> _daysOfWeek = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  static const List<String> _preferredTimeOptions = [
    'Morning',
    'Afternoon',
    'Evening',
    'Flexible',
  ];

  @override
  void initState() {
    super.initState();
    
    // Initialize text controllers
    _bioController = TextEditingController(text: widget.mentorData['bio'] ?? '');
    _professionalBackgroundController = TextEditingController(text: widget.mentorData['professionalBackground'] ?? '');
    _achievementsController = TextEditingController(text: widget.mentorData['achievements'] ?? '');
    _linkedInController = TextEditingController(text: widget.mentorData['linkedInProfile'] ?? '');
    _currentJobTitleController = TextEditingController(text: widget.mentorData['currentJobTitle'] ?? '');
    _currentCompanyController = TextEditingController(text: widget.mentorData['currentCompany'] ?? '');
    
    // Initialize dropdown values
    _qualification = widget.mentorData['qualification']?.toString();
    _careerLevel = widget.mentorData['careerLevel']?.toString();
    _experienceRange = widget.mentorData['experience']?.toString();
    _preferredTime = widget.mentorData['preferredTime']?.toString();
    
    // Initialize multi-select sets
    final skills = widget.mentorData['skills'] as List?;
    if (skills != null) _selectedExpertise = Set<String>.from(skills.map((e) => e.toString()));
    
    final focus = widget.mentorData['mentorshipFocus'] as List?;
    if (focus != null) _selectedMentorshipFocus = Set<String>.from(focus.map((e) => e.toString()));
    
    final days = widget.mentorData['availableDays'] as List?;
    if (days != null) _availableDays = Set<String>.from(days.map((e) => e.toString()));
    
    final commPrefs = widget.mentorData['communicationPreferences'] as List?;
    if (commPrefs != null) _communicationModes = Set<String>.from(commPrefs.map((e) => e.toString()));
    
    // Initialize professional field
    _selectedProfessionalField = widget.mentorData['professionalField']?.toString();
  }

  @override
  void dispose() {
    _bioController.dispose();
    _professionalBackgroundController.dispose();
    _achievementsController.dispose();
    _linkedInController.dispose();
    _currentJobTitleController.dispose();
    _currentCompanyController.dispose();
    super.dispose();
  }

  Future<void> _saveProfile() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isLoading = true);

    try {
      final updates = {
        'bio': _bioController.text.trim(),
        'professionalBackground': _professionalBackgroundController.text.trim(),
        'achievements': _achievementsController.text.trim(),
        'linkedInProfile': _linkedInController.text.trim(),
        'currentJobTitle': _currentJobTitleController.text.trim(),
        'currentCompany': _currentCompanyController.text.trim(),
        'qualification': _qualification,
        'careerLevel': _careerLevel,
        'experience': _experienceRange,
        'skills': _selectedExpertise.toList(),
        'mentorshipFocus': _selectedMentorshipFocus.toList(),
        'availableDays': _availableDays.toList(),
        'preferredTime': _preferredTime,
        'communicationPreferences': _communicationModes.toList(),
        'professionalField': _selectedProfessionalField,
        'updatedAt': FieldValue.serverTimestamp(),
      };

      // Update both users and mentors collections
      await Future.wait([
        FirebaseFirestore.instance.collection('users').doc(widget.mentorId).update(updates),
        FirebaseFirestore.instance.collection('mentors').doc(widget.mentorId).update(updates),
      ]);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Profile updated successfully!')),
        );
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.focusSection != null ? 'Edit ${widget.focusSection}' : 'Edit Profile'),
        backgroundColor: Colors.blue,
        foregroundColor: Colors.white,
        actions: [
          if (!_isLoading)
            TextButton(
              onPressed: _saveProfile,
              child: const Text('Save', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            ),
          if (_isLoading)
            const Padding(
              padding: EdgeInsets.all(16),
              child: SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
              ),
            ),
        ],
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Professional Details Section
            if (widget.focusSection == null || widget.focusSection == 'Professional Details')
              ...[
                _buildSectionHeader('Professional Details', isDark),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Qualification',
                    prefixIcon: Icon(Icons.school),
                    border: OutlineInputBorder(),
                  ),
                  value: _qualification,
                  items: _qualificationOptions
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) => setState(() => _qualification = v),
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Years of Experience',
                    prefixIcon: Icon(Icons.work_outline),
                    border: OutlineInputBorder(),
                  ),
                  value: _experienceRange,
                  items: _experienceOptions
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) => setState(() => _experienceRange = v),
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Career Level',
                    prefixIcon: Icon(Icons.trending_up),
                    border: OutlineInputBorder(),
                  ),
                  value: _careerLevel,
                  items: _careerLevelOptions
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) => setState(() => _careerLevel = v),
                ),
                const SizedBox(height: 12),
                _buildTextField(
                  controller: _currentJobTitleController,
                  label: 'Current Job Title',
                  icon: Icons.work,
                  isDark: isDark,
                ),
                const SizedBox(height: 12),
                _buildTextField(
                  controller: _currentCompanyController,
                  label: 'Current Company',
                  icon: Icons.business,
                  isDark: isDark,
                ),
                const SizedBox(height: 12),
                _buildTextField(
                  controller: _linkedInController,
                  label: 'LinkedIn Profile',
                  icon: Icons.link,
                  isDark: isDark,
                  keyboardType: TextInputType.url,
                ),
                const SizedBox(height: 24),
              ],

            // About Section
            if (widget.focusSection == null || widget.focusSection == 'About')
              ...[
                _buildSectionHeader('About', isDark),
                const SizedBox(height: 12),
                _buildTextField(
                  controller: _bioController,
                  label: 'Bio',
                  icon: Icons.person,
                  isDark: isDark,
                  maxLines: 4,
                  required: true,
                ),
                const SizedBox(height: 24),
              ],

            // Professional Background Section
            if (widget.focusSection == null || widget.focusSection == 'Professional Background')
              ...[
                _buildSectionHeader('Professional Field/Industry', isDark),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Professional Field/Industry',
                    prefixIcon: Icon(Icons.business),
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedProfessionalField,
                  isExpanded: true,
                  items: _professionalFieldOptions
                      .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                      .toList(),
                  onChanged: (v) => setState(() => _selectedProfessionalField = v),
                ),
                if (_selectedProfessionalField == 'Other') ...[
                  const SizedBox(height: 12),
                  _buildTextField(
                    controller: _professionalBackgroundController,
                    label: 'Specify Your Field/Industry',
                    icon: Icons.edit,
                    isDark: isDark,
                    required: true,
                  ),
                ],
                const SizedBox(height: 24),
              ],

            // Expertise Section
            if (widget.focusSection == null || widget.focusSection == 'Expertise')
              ...[
                _buildSectionHeader('Fields of Expertise', isDark),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _expertiseOptions.map((e) {
                    final selected = _selectedExpertise.contains(e);
                    return FilterChip(
                      selected: selected,
                      label: Text(e),
                      onSelected: (sel) {
                        setState(() {
                          if (sel) {
                            _selectedExpertise.add(e);
                          } else {
                            _selectedExpertise.remove(e);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 24),
              ],

            // Mentorship Focus Section
            if (widget.focusSection == null || widget.focusSection == 'Mentorship Focus')
              ...[
                _buildSectionHeader('Mentorship Focus', isDark),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _mentorshipFocusOptions.map((f) {
                    final selected = _selectedMentorshipFocus.contains(f);
                    return FilterChip(
                      selected: selected,
                      label: Text(f),
                      onSelected: (sel) {
                        setState(() {
                          if (sel) {
                            _selectedMentorshipFocus.add(f);
                          } else {
                            _selectedMentorshipFocus.remove(f);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 24),
              ],

            // Availability Section
            if (widget.focusSection == null || widget.focusSection == 'Availability')
              ...[
                _buildSectionHeader('Availability', isDark),
                const SizedBox(height: 12),
                Text('Available Days', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _daysOfWeek.map((day) {
                    final selected = _availableDays.contains(day);
                    return FilterChip(
                      selected: selected,
                      label: Text(day),
                      onSelected: (sel) {
                        setState(() {
                          if (sel) {
                            _availableDays.add(day);
                          } else {
                            _availableDays.remove(day);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Preferred Time',
                    prefixIcon: Icon(Icons.access_time),
                    border: OutlineInputBorder(),
                  ),
                  value: _preferredTime,
                  items: _preferredTimeOptions
                      .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                      .toList(),
                  onChanged: (v) => setState(() => _preferredTime = v),
                ),
                const SizedBox(height: 24),
              ],

            // Communication Preferences Section
            if (widget.focusSection == null || widget.focusSection == 'Communication Preferences')
              ...[
                _buildSectionHeader('Communication Preferences', isDark),
                const SizedBox(height: 12),
                CheckboxListTile(
                  title: const Text('Text Chat'),
                  value: _communicationModes.contains('text'),
                  onChanged: (val) {
                    setState(() {
                      if (val == true) {
                        _communicationModes.add('text');
                      } else {
                        _communicationModes.remove('text');
                      }
                    });
                  },
                ),
                CheckboxListTile(
                  title: const Text('Voice Notes'),
                  value: _communicationModes.contains('voice'),
                  onChanged: (val) {
                    setState(() {
                      if (val == true) {
                        _communicationModes.add('voice');
                      } else {
                        _communicationModes.remove('voice');
                      }
                    });
                  },
                ),
                const SizedBox(height: 24),
              ],

            // Achievements Section
            if (widget.focusSection == null || widget.focusSection == 'Achievements')
              ...[
                _buildSectionHeader('Achievements', isDark),
                const SizedBox(height: 12),
                _buildTextField(
                  controller: _achievementsController,
                  label: 'Awards & Achievements',
                  icon: Icons.emoji_events,
                  isDark: isDark,
                  maxLines: 4,
                ),
                const SizedBox(height: 24),
              ],

            const SizedBox(height: 40),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionHeader(String title, bool isDark) {
    return Text(
      title,
      style: TextStyle(
        fontSize: 18,
        fontWeight: FontWeight.bold,
        color: isDark ? Colors.white : Colors.black87,
      ),
    );
  }

  Widget _buildTextField({
    required TextEditingController controller,
    required String label,
    required IconData icon,
    required bool isDark,
    int maxLines = 1,
    bool required = false,
    TextInputType? keyboardType,
  }) {
    return TextFormField(
      controller: controller,
      maxLines: maxLines,
      keyboardType: keyboardType,
      style: TextStyle(color: isDark ? Colors.white : Colors.black87),
      decoration: InputDecoration(
        labelText: label,
        prefixIcon: Icon(icon, color: isDark ? Colors.blue.shade400 : Colors.blue.shade700),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: isDark ? Colors.grey.shade700 : Colors.grey.shade300),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: isDark ? Colors.blue.shade400 : Colors.blue.shade700, width: 2),
        ),
        filled: true,
        fillColor: isDark ? Colors.grey.shade900 : Colors.grey.shade50,
      ),
      validator: required ? (value) {
        if (value == null || value.trim().isEmpty) {
          return 'This field is required';
        }
        return null;
      } : null,
    );
  }
}
