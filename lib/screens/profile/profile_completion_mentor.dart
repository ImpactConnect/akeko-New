import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image/image.dart' as img;
import '../../routes/app_routes.dart';
import '../../services/user_service.dart';
import '../../widgets/profile/step_progress_indicator.dart';

class ProfileCompletionMentor extends StatefulWidget {
  const ProfileCompletionMentor({super.key});

  @override
  State<ProfileCompletionMentor> createState() =>
      _ProfileCompletionMentorState();
}

class _ProfileCompletionMentorState extends State<ProfileCompletionMentor> {
  final PageController _pageController = PageController();
  int _currentStep = 0;
  final int _totalSteps = 4;

  // Controllers
  final _nameController = TextEditingController();
  final _professionalBackgroundController = TextEditingController();
  final _bioController = TextEditingController();
  final _linkedInController = TextEditingController();
  final _otherExpertiseController = TextEditingController();
  final _dobController = TextEditingController();
  final _achievementsController = TextEditingController();

  // State variables
  String? _gender;
  String? _experienceRange;
  String? _qualification;
  String? _careerLevel;
  String? _preferredTime;
  File? _profileImageFile;
  DateTime? _dob;
  bool _isSubmitting = false;

  final Set<String> _selectedMentorshipFocus = {};
  final Set<String> _availableDays = {};
  final Set<String> _communicationModes = {};
  final Set<String> _selectedExpertise = {};
  String? _selectedProfessionalField;

  // Professional fields/industries
  final List<String> _professionalFieldOptions = const [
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

  // Expertise options
  final List<String> _expertiseOptions = const [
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

  final List<String> _mentorshipFocusOptions = const [
    'Career Guidance',
    'Academic Support',
    'Exam Preparation',
    'University Admission',
    'Scholarship Guidance',
  ];

  final List<String> _careerLevelOptions = const [
    'Student',
    'Graduate',
    'Professional',
    'Senior Professional',
  ];

  final List<String> _daysOfWeek = const [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  static const List<String> _experienceOptions = [
    '1-2 years',
    '3-4 years',
    '5-10 years',
    '10+ years',
    '20+ years',
  ];

  static const List<String> _qualificationOptions = [
    'High School Diploma',
    "Bachelor's",
    "Master's",
    'PhD',
    'Professional Certification',
    'Postgraduate Diploma',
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
    _loadPrefill();
    _loadInitialData();
  }

  @override
  void dispose() {
    _pageController.dispose();
    _nameController.dispose();
    _professionalBackgroundController.dispose();
    _bioController.dispose();
    _linkedInController.dispose();
    _otherExpertiseController.dispose();
    _dobController.dispose();
    _achievementsController.dispose();
    super.dispose();
  }

  Future<void> _loadPrefill() async {
    final prefs = await SharedPreferences.getInstance();
    final name = prefs.getString('prefill_full_name');
    if (name != null && name.isNotEmpty) {
      _nameController.text = name;
    }
  }

  Future<void> _loadInitialData() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      // 1. Try loading from draft first
      final draftDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('mentor')
          .get();

      if (draftDoc.exists && mounted) {
        _populateFromData(draftDoc.data()!);
        return;
      }

      // 2. If no draft, load from existing user profile (for editing)
      final userDoc = await UserService().fetchUser(uid);

      // Check if userDoc has the mentor fields we need. If not, try mentor_applications.
      // A simple check is if 'fieldsOfExpertise' or 'expertise' exists.
      bool hasMentorData =
          userDoc != null &&
          (userDoc['fieldsOfExpertise'] != null ||
              userDoc['expertise'] != null);

      Map<String, dynamic>? dataToLoad = userDoc;

      if (!hasMentorData) {
        // Fallback: Try loading from mentor_applications (for users who applied but profile wasn't updated)
        final appDoc = await FirebaseFirestore.instance
            .collection('mentor_applications')
            .doc(uid)
            .get();
        if (appDoc.exists) {
          dataToLoad = appDoc.data();
        }
      }

      if (dataToLoad != null && mounted) {
        // Map flat user profile data to the structure expected by _populateFromData
        // or populate directly. Let's populate directly for simplicity and robustness.
        setState(() {
          _nameController.text = dataToLoad!['fullName'] ?? '';
          _gender = dataToLoad['gender'];
          _dobController.text = dataToLoad['dateOfBirth'] ?? '';
          _professionalBackgroundController.text =
              dataToLoad['professionalBackground'] ?? '';

          _qualification = dataToLoad['qualification'];
          _experienceRange = dataToLoad['yearsOfExperience'];
          _careerLevel = dataToLoad['careerLevel'];
          _selectedProfessionalField = dataToLoad['professionalField'];
          _professionalBackgroundController.text =
              dataToLoad['professionalBackground'] ?? '';

          // Handle both flat and nested (if any) - application is flat
          if (dataToLoad['fieldsOfExpertise'] is List) {
            _selectedExpertise.addAll(
              (dataToLoad['fieldsOfExpertise'] as List).cast<String>(),
            );
          }
          if (dataToLoad['mentorshipFocus'] is List) {
            _selectedMentorshipFocus.addAll(
              (dataToLoad['mentorshipFocus'] as List).cast<String>(),
            );
          }

          if (dataToLoad['availableDays'] is List) {
            _availableDays.addAll(
              (dataToLoad['availableDays'] as List).cast<String>(),
            );
          }
          _preferredTime = dataToLoad['preferredTime'];
          if (dataToLoad['communicationPreferences'] is List) {
            _communicationModes.addAll(
              (dataToLoad['communicationPreferences'] as List).cast<String>(),
            );
          }

          _bioController.text = dataToLoad['bio'] ?? '';
          _achievementsController.text = dataToLoad['achievements'] ?? '';
          _linkedInController.text = dataToLoad['linkedInProfile'] ?? '';
        });
      }
    } catch (e) {
      print('Error loading initial data: $e');
    }
  }

  void _populateFromData(Map<String, dynamic> data) {
    setState(() {
      _currentStep = data['step'] ?? 0;

      // Load basic info
      if (data['basicInfo'] != null) {
        final basic = data['basicInfo'] as Map<String, dynamic>;
        if (basic['fullName'] != null) _nameController.text = basic['fullName'];
        _gender = basic['gender'];
        if (basic['dob'] != null) _dobController.text = basic['dob'];
        if (basic['professionalBackground'] != null) {
          _professionalBackgroundController.text =
              basic['professionalBackground'];
        }
        _selectedProfessionalField = basic['professionalField'];
      }

      // Load expertise
      if (data['expertise'] != null) {
        final exp = data['expertise'] as Map<String, dynamic>;
        _qualification = exp['qualification'];
        _experienceRange = exp['experience'];
        _careerLevel = exp['careerLevel'];
        if (exp['fields'] != null) {
          _selectedExpertise.addAll((exp['fields'] as List).cast<String>());
        }
        if (exp['focus'] != null) {
          _selectedMentorshipFocus.addAll(
            (exp['focus'] as List).cast<String>(),
          );
        }
      }

      // Load availability
      if (data['availability'] != null) {
        final avail = data['availability'] as Map<String, dynamic>;
        if (avail['days'] != null) {
          _availableDays.addAll((avail['days'] as List).cast<String>());
        }
        _preferredTime = avail['time'];
        if (avail['communication'] != null) {
          _communicationModes.addAll(
            (avail['communication'] as List).cast<String>(),
          );
        }
      }

      // Load bio
      if (data['bio'] != null) {
        final bioData = data['bio'] as Map<String, dynamic>;
        if (bioData['bio'] != null) _bioController.text = bioData['bio'];
        if (bioData['achievements'] != null) {
          _achievementsController.text = bioData['achievements'];
        }
        if (bioData['linkedIn'] != null) {
          _linkedInController.text = bioData['linkedIn'];
        }
      }
    });

    if (_currentStep > 0 && _currentStep < _totalSteps) {
      _pageController.jumpToPage(_currentStep);
    }
  }

  Future<void> _saveDraft() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      final draftData = {
        'step': _currentStep,
        'basicInfo': {
          'fullName': _nameController.text.trim(),
          'gender': _gender,
          'dob': _dobController.text,
          'professionalBackground': _professionalBackgroundController.text
              .trim(),
          'professionalField': _selectedProfessionalField,
        },
        'expertise': {
          'qualification': _qualification,
          'experience': _experienceRange,
          'careerLevel': _careerLevel,
          'fields': _selectedExpertise.toList(),
          'focus': _selectedMentorshipFocus.toList(),
        },
        'availability': {
          'days': _availableDays.toList(),
          'time': _preferredTime,
          'communication': _communicationModes.toList(),
        },
        'bio': {
          'bio': _bioController.text.trim(),
          'achievements': _achievementsController.text.trim(),
          'linkedIn': _linkedInController.text.trim(),
        },
        'updatedAt': FieldValue.serverTimestamp(),
      };

      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('mentor')
          .set(draftData);
    } catch (e) {
      print('Error saving draft: $e');
    }
  }

  Future<void> _pickImage() async {
    final ImagePicker picker = ImagePicker();
    final XFile? image = await picker.pickImage(source: ImageSource.gallery);
    if (image != null) {
      setState(() {
        _profileImageFile = File(image.path);
      });
    }
  }

  Future<String?> _uploadProfilePicture(File imageFile, String uid) async {
    try {
      final bytes = await imageFile.readAsBytes();
      final decodedImage = img.decodeImage(bytes);
      if (decodedImage == null) return null;

      final resized = img.copyResize(decodedImage, width: 800);
      final compressed = img.encodeJpg(resized, quality: 85);

      final storageRef = FirebaseStorage.instance
          .ref()
          .child('profile_pictures')
          .child(uid)
          .child('profile.jpg');

      final uploadTask = storageRef.putData(
        Uint8List.fromList(compressed),
        SettableMetadata(contentType: 'image/jpeg'),
      );

      final snapshot = await uploadTask;
      return await snapshot.ref.getDownloadURL();
    } catch (e) {
      print('Upload error: $e');
      return null;
    }
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final initialDate = DateTime(now.year - 25, now.month, now.day);
    final date = await showDatePicker(
      context: context,
      initialDate: _dob ?? initialDate,
      firstDate: DateTime(1950),
      lastDate: now,
    );
    if (date != null) {
      setState(() {
        _dob = date;
        _dobController.text =
            '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
      });
    }
  }

  void _nextStep() {
    if (_currentStep < _totalSteps - 1) {
      _saveDraft();
      setState(() => _currentStep++);
      _pageController.nextPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    }
  }

  void _previousStep() {
    if (_currentStep > 0) {
      setState(() => _currentStep--);
      _pageController.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeInOut,
      );
    }
  }

  Future<void> _completeLater() async {
    await _saveDraft();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('profile_skipped', true);
    if (!mounted) return;
    Navigator.pushReplacementNamed(context, AppRoutes.home);
  }

  Future<void> _submit() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Not signed in')));
      return;
    }

    setState(() => _isSubmitting = true);

    try {
      String? profileImageUrl;
      if (_profileImageFile != null) {
        profileImageUrl = await _uploadProfilePicture(_profileImageFile!, uid);
      }

      final expertise = _selectedExpertise.toList();
      if (expertise.contains('Other') &&
          _otherExpertiseController.text.trim().isNotEmpty) {
        expertise.remove('Other');
        expertise.add(_otherExpertiseController.text.trim());
      }

      final applicationData = {
        'userId': uid,
        'fullName': _nameController.text.trim(),
        'gender': _gender,
        'dateOfBirth': _dobController.text,
        'email': FirebaseAuth.instance.currentUser?.email,
        'qualification': _qualification,
        'yearsOfExperience': _experienceRange,
        'careerLevel': _careerLevel,
        'fieldsOfExpertise': expertise,
        'professionalBackground': _professionalBackgroundController.text.trim(),
        'professionalField': _selectedProfessionalField,
        'achievements': _achievementsController.text.trim(),
        'mentorshipFocus': _selectedMentorshipFocus.toList(),
        'availableDays': _availableDays.toList(),
        'preferredTime': _preferredTime,
        'communicationPreferences': _communicationModes.toList(),
        'bio': _bioController.text.trim(),
        'linkedInProfile': _linkedInController.text.trim(),
        if (profileImageUrl != null) 'profileImageUrl': profileImageUrl,
        'status': 'pending',
        'appliedAt': FieldValue.serverTimestamp(),
      };

      await FirebaseFirestore.instance
          .collection('mentor_applications')
          .doc(uid)
          .set(applicationData);

      // ALSO update the main user profile so changes are reflected immediately
      // This is crucial for "Edit Profile" flow and for users who are already mentors
      await UserService().upsertUser(
        uid: uid,
        data: {
          'fullName': _nameController.text.trim(),
          'gender': _gender,
          'dateOfBirth': _dobController.text,
          'qualification': _qualification,
          'yearsOfExperience':
              _experienceRange, // Flat structure matches ProfilePage fallback
          'careerLevel': _careerLevel,
          'fieldsOfExpertise': expertise,
          'professionalBackground': _professionalBackgroundController.text
              .trim(),
          'professionalField': _selectedProfessionalField,
          'achievements': _achievementsController.text.trim(),
          'mentorshipFocus': _selectedMentorshipFocus.toList(),
          'availableDays': _availableDays.toList(),
          'preferredTime': _preferredTime,
          'communicationPreferences': _communicationModes.toList(),
          'bio': _bioController.text.trim(),
          'linkedInProfile': _linkedInController.text.trim(),
          if (profileImageUrl != null) 'photoUrl': profileImageUrl,
          // We don't auto-update role to 'mentor' here; that's for admin approval.
          // But if they are already a mentor, this updates their display data.
        },
      );

      // Delete draft
      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('mentor')
          .delete();

      final prefs = await SharedPreferences.getInstance();
      await prefs.remove('profile_skipped');

      if (!mounted) return;

      showDialog(
        context: context,
        barrierDismissible: false,
        builder: (_) => AlertDialog(
          title: const Text('Application Submitted!'),
          content: const Text(
            'Thank you for applying to be a mentor! Your application is under review. '
            'You will be notified once an admin approves your application.',
          ),
          actions: [
            TextButton(
              onPressed: () {
                Navigator.of(context).pop();
                Navigator.pushReplacementNamed(context, AppRoutes.home);
              },
              child: const Text('OK'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to submit: $e')));
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mentor Application'),
        actions: [
          if (_currentStep < _totalSteps - 1)
            TextButton(
              onPressed: _isSubmitting ? null : _completeLater,
              child: const Text('Later'),
            ),
        ],
      ),
      body: Column(
        children: [
          StepProgressIndicator(
            currentStep: _currentStep,
            totalSteps: _totalSteps,
            stepLabels: const ['Basic', 'Expertise', 'Availability', 'Profile'],
          ),
          Expanded(
            child: PageView(
              controller: _pageController,
              physics: const NeverScrollableScrollPhysics(),
              onPageChanged: (index) => setState(() => _currentStep = index),
              children: [
                _buildStep1Basic(),
                _buildStep2Expertise(),
                _buildStep3Availability(),
                _buildStep4Profile(),
              ],
            ),
          ),
          _buildNavigationButtons(),
        ],
      ),
    );
  }

  Widget _buildStep1Basic() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Basic Information',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _nameController,
            decoration: const InputDecoration(
              labelText: 'Full Name *',
              prefixIcon: Icon(Icons.person_outline),
            ),
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Gender *',
              prefixIcon: Icon(Icons.wc),
            ),
            value: _gender,
            items: const [
              DropdownMenuItem(value: 'Male', child: Text('Male')),
              DropdownMenuItem(value: 'Female', child: Text('Female')),
              DropdownMenuItem(
                value: 'Other',
                child: Text('Prefer not to say'),
              ),
            ],
            onChanged: (v) => setState(() => _gender = v),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _dobController,
            readOnly: true,
            decoration: const InputDecoration(
              labelText: 'Date of Birth *',
              prefixIcon: Icon(Icons.calendar_today),
              suffixIcon: Icon(Icons.arrow_drop_down),
            ),
            onTap: _pickDob,
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Professional Field/Industry *',
              prefixIcon: Icon(Icons.business),
            ),
            value: _selectedProfessionalField,
            isExpanded: true,
            items: _professionalFieldOptions
                .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                .toList(),
            onChanged: (v) => setState(() => _selectedProfessionalField = v),
          ),
          if (_selectedProfessionalField == 'Other') ...[
            const SizedBox(height: 16),
            TextField(
              controller: _professionalBackgroundController,
              decoration: const InputDecoration(
                labelText: 'Specify Your Field/Industry *',
                hintText: 'e.g., Gaming Industry, Aerospace, etc.',
                prefixIcon: Icon(Icons.edit),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildStep2Expertise() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Your Expertise', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 24),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Qualification *',
              prefixIcon: Icon(Icons.school),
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
              labelText: 'Years of Experience *',
              prefixIcon: Icon(Icons.work_outline),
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
              labelText: 'Career Level *',
              prefixIcon: Icon(Icons.trending_up),
            ),
            value: _careerLevel,
            items: _careerLevelOptions
                .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                .toList(),
            onChanged: (v) => setState(() => _careerLevel = v),
          ),
          const SizedBox(height: 24),
          Text(
            'Fields of Expertise *',
            style: Theme.of(context).textTheme.titleMedium,
          ),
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
          if (_selectedExpertise.contains('Other')) ...[
            const SizedBox(height: 16),
            TextField(
              controller: _otherExpertiseController,
              decoration: const InputDecoration(
                labelText: 'Specify Other Expertise',
              ),
            ),
          ],
          const SizedBox(height: 24),
          Text(
            'Mentorship Focus',
            style: Theme.of(context).textTheme.titleMedium,
          ),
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
        ],
      ),
    );
  }

  Widget _buildStep3Availability() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Availability', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 24),
          Text(
            'Available Days *',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 12),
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
          const SizedBox(height: 24),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Preferred Time *',
              prefixIcon: Icon(Icons.access_time),
            ),
            value: _preferredTime,
            items: _preferredTimeOptions
                .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                .toList(),
            onChanged: (v) => setState(() => _preferredTime = v),
          ),
          const SizedBox(height: 24),
          Text(
            'Communication Preferences',
            style: Theme.of(context).textTheme.titleMedium,
          ),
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
        ],
      ),
    );
  }

  Widget _buildStep4Profile() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Complete Your Profile',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 24),
          Center(
            child: Column(
              children: [
                if (_profileImageFile != null)
                  ClipOval(
                    child: Image.file(
                      _profileImageFile!,
                      height: 150,
                      width: 150,
                      fit: BoxFit.cover,
                    ),
                  )
                else
                  Container(
                    height: 150,
                    width: 150,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.grey.shade200,
                    ),
                    child: Icon(
                      Icons.person,
                      size: 80,
                      color: Colors.grey.shade400,
                    ),
                  ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: _pickImage,
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text(
                    _profileImageFile != null ? 'Change Photo' : 'Add Photo',
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          TextField(
            controller: _bioController,
            minLines: 4,
            maxLines: 8,
            decoration: const InputDecoration(
              labelText: 'Bio *',
              hintText:
                  'Tell us about yourself, your experience, and what you can offer as a mentor',
              alignLabelWithHint: true,
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _achievementsController,
            minLines: 3,
            maxLines: 6,
            decoration: const InputDecoration(
              labelText: 'Key Achievements',
              hintText: 'Awards, publications, notable projects...',
              alignLabelWithHint: true,
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _linkedInController,
            decoration: const InputDecoration(
              labelText: 'LinkedIn Profile (Optional)',
              prefixIcon: Icon(Icons.link),
              hintText: 'https://linkedin.com/in/yourprofile',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNavigationButtons() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).scaffoldBackgroundColor,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.1),
            blurRadius: 4,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: Row(
        children: [
          if (_currentStep > 0)
            Expanded(
              child: OutlinedButton.icon(
                onPressed: _isSubmitting ? null : _previousStep,
                icon: const Icon(Icons.arrow_back),
                label: const Text('Back'),
              ),
            ),
          if (_currentStep > 0) const SizedBox(width: 12),
          Expanded(
            flex: _currentStep > 0 ? 1 : 2,
            child: ElevatedButton.icon(
              onPressed: _isSubmitting
                  ? null
                  : (_currentStep < _totalSteps - 1 ? _nextStep : _submit),
              icon: _isSubmitting
                  ? const SizedBox(
                      height: 20,
                      width: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(
                      _currentStep < _totalSteps - 1
                          ? Icons.arrow_forward
                          : Icons.check,
                    ),
              label: Text(
                _isSubmitting
                    ? 'Submitting...'
                    : _currentStep < _totalSteps - 1
                    ? 'Next'
                    : 'Submit Application',
              ),
            ),
          ),
        ],
      ),
    );
  }
}
