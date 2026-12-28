import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image/image.dart' as img;
import '../../services/user_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/profile/step_progress_indicator.dart';

class ProfileCompletionTutor extends StatefulWidget {
  const ProfileCompletionTutor({super.key});

  @override
  State<ProfileCompletionTutor> createState() => _ProfileCompletionTutorState();
}

class _ProfileCompletionTutorState extends State<ProfileCompletionTutor> {
  final PageController _pageController = PageController();
  int _currentStep = 0;
  final int _totalSteps = 4;

  // Controllers
  final _nameController = TextEditingController();
  final _institutionController = TextEditingController();
  final _bioController = TextEditingController();
  final _otherSubjectController = TextEditingController();
  final _dobController = TextEditingController();

  // State variables
  String? _gender;
  String? _experienceRange;
  String? _qualification;
  File? _profileImageFile;
  DateTime? _dob;
  bool _isUploading = false;

  final Set<String> _selectedSubjects = {};

  // Options
  final List<String> _subjects = const [
    'Mathematics',
    'Biology',
    'Chemistry',
    'Physics',
    'English',
    'Computer Science',
    'Economics',
    'Accounting',
    'History',
    'Geography',
    'Literature',
    'Arts',
    'Other',
  ];

  static const List<String> _experienceOptions = [
    '1-2 years',
    '3-4 years',
    '5-10 years',
    '10+ years',
  ];

  static const List<String> _qualificationOptions = [
    'High School Diploma',
    "Bachelor's",
    "Master's",
    'PhD',
    'Professional Certification',
  ];

  @override
  void initState() {
    super.initState();
    _loadPrefill();
    _loadDraft();
  }

  @override
  void dispose() {
    _pageController.dispose();
    _nameController.dispose();
    _institutionController.dispose();
    _bioController.dispose();
    _otherSubjectController.dispose();
    _dobController.dispose();
    super.dispose();
  }

  Future<void> _loadPrefill() async {
    final prefs = await SharedPreferences.getInstance();
    final name = prefs.getString('prefill_full_name');
    if (name != null && name.isNotEmpty) {
      _nameController.text = name;
    }
  }

  Future<void> _loadDraft() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('tutor')
          .get();

      if (doc.exists && mounted) {
        final data = doc.data()!;
        setState(() {
          _currentStep = data['step'] ?? 0;

          if (data['basicInfo'] != null) {
            final basic = data['basicInfo'] as Map<String, dynamic>;
            if (basic['fullName'] != null)
              _nameController.text = basic['fullName'];
            _gender = basic['gender'];
            if (basic['dob'] != null) _dobController.text = basic['dob'];
          }

          if (data['expertise'] != null) {
            final exp = data['expertise'] as Map<String, dynamic>;
            _qualification = exp['qualification'];
            _experienceRange = exp['experience'];
            if (exp['subjects'] != null) {
              _selectedSubjects.addAll(
                (exp['subjects'] as List).cast<String>(),
              );
            }
            if (exp['institution'] != null) {
              _institutionController.text = exp['institution'];
            }
          }

          if (data['bio'] != null) {
            final bioData = data['bio'] as Map<String, dynamic>;
            if (bioData['bio'] != null) _bioController.text = bioData['bio'];
          }
        });

        if (_currentStep > 0 && _currentStep < _totalSteps) {
          _pageController.jumpToPage(_currentStep);
        }
      }
    } catch (e) {
      print('Error loading draft: $e');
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
        },
        'expertise': {
          'qualification': _qualification,
          'experience': _experienceRange,
          'subjects': _selectedSubjects.toList(),
          'institution': _institutionController.text.trim(),
        },
        'bio': {'bio': _bioController.text.trim()},
        'updatedAt': FieldValue.serverTimestamp(),
      };

      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('tutor')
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
          .child('user_avatars/avatar_${uid}_${DateTime.now().millisecondsSinceEpoch}.jpg');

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
    final initialDate = DateTime(now.year - 18, now.month, now.day);
    final date = await showDatePicker(
      context: context,
      initialDate: _dob ?? initialDate,
      firstDate: DateTime(1900),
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
    final prefs = await SharedPreferences.getInstance();
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final email = prefs.getString('prefill_email');
    final role = prefs.getString('user_role') ?? 'tutor';

    if (uid == null) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Not signed in. Please sign in to save your profile.'),
        ),
      );
      return;
    }

    setState(() => _isUploading = true);

    final subjects = _selectedSubjects.toList();
    if (subjects.contains('Other') &&
        _otherSubjectController.text.trim().isNotEmpty) {
      subjects.remove('Other');
      subjects.add(_otherSubjectController.text.trim());
    }

    final existingUser = await FirebaseFirestore.instance.collection('users').doc(uid).get();
    final data = <String, dynamic>{
      'fullName': _nameController.text.trim(),
      'email': email,
      if (!existingUser.exists) 'role': role == 'tutor' ? 'student' : role,
      'gender': _gender,
      'institution': _institutionController.text.trim().isEmpty
          ? null
          : _institutionController.text.trim(),
      'skills': subjects,
      'bio': _bioController.text.trim().isEmpty
          ? null
          : _bioController.text.trim(),
      'qualification': _qualification,
      'experienceRange': _experienceRange,
      'profileCompleted': true,
      if (!existingUser.exists) 'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    };

    try {
      // Upload profile picture if selected
      if (_profileImageFile != null) {
        final imageUrl = await _uploadProfilePicture(_profileImageFile!, uid);
        if (imageUrl != null) {
          data['photoUrl'] = imageUrl;
        }
      }

      await UserService().upsertUser(uid: uid, data: data);

      // Delete draft
      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('tutor')
          .delete();

      await prefs.setBool('profile_completed', true);
      await prefs.remove('profile_skipped');

      if (!mounted) return;
      Navigator.pushReplacementNamed(context, AppRoutes.home);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to save profile: $e')));
    } finally {
      if (mounted) setState(() => _isUploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Tutor Profile'),
        actions: [
          if (_currentStep < _totalSteps - 1)
            TextButton(
              onPressed: _isUploading ? null : _completeLater,
              child: const Text('Later'),
            ),
        ],
      ),
      body: Column(
        children: [
          StepProgressIndicator(
            currentStep: _currentStep,
            totalSteps: _totalSteps,
            stepLabels: const ['Basic', 'Subjects', 'Experience', 'Profile'],
          ),
          Expanded(
            child: PageView(
              controller: _pageController,
              physics: const NeverScrollableScrollPhysics(),
              onPageChanged: (index) => setState(() => _currentStep = index),
              children: [
                _buildStep1Basic(),
                _buildStep2Subjects(),
                _buildStep3Experience(),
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
        ],
      ),
    );
  }

  Widget _buildStep2Subjects() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Subject Expertise',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 8),
          Text(
            'Select the subjects you can teach',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 24),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _subjects.map((s) {
              final selected = _selectedSubjects.contains(s);
              return FilterChip(
                selected: selected,
                label: Text(s),
                onSelected: (isSelected) {
                  setState(() {
                    if (isSelected) {
                      _selectedSubjects.add(s);
                    } else {
                      _selectedSubjects.remove(s);
                    }
                  });
                },
              );
            }).toList(),
          ),
          if (_selectedSubjects.contains('Other')) ...[
            const SizedBox(height: 16),
            TextField(
              controller: _otherSubjectController,
              decoration: const InputDecoration(
                labelText: 'Specify Other Subject',
                prefixIcon: Icon(Icons.edit),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildStep3Experience() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Teaching Experience',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 24),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Qualification *',
              prefixIcon: Icon(Icons.school),
            ),
            value: _qualification,
            items: _qualificationOptions
                .map((q) => DropdownMenuItem(value: q, child: Text(q)))
                .toList(),
            onChanged: (v) => setState(() => _qualification = v),
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Teaching Experience *',
              prefixIcon: Icon(Icons.work_outline),
            ),
            value: _experienceRange,
            items: _experienceOptions
                .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                .toList(),
            onChanged: (v) => setState(() => _experienceRange = v),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _institutionController,
            decoration: const InputDecoration(
              labelText: 'Institution',
              prefixIcon: Icon(Icons.account_balance),
              hintText: 'School or University',
            ),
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
              labelText: 'Bio',
              hintText:
                  'Tell us about your teaching experience and approach...',
              alignLabelWithHint: true,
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
                onPressed: _isUploading ? null : _previousStep,
                icon: const Icon(Icons.arrow_back),
                label: const Text('Back'),
              ),
            ),
          if (_currentStep > 0) const SizedBox(width: 12),
          Expanded(
            flex: _currentStep > 0 ? 1 : 2,
            child: ElevatedButton.icon(
              onPressed: _isUploading
                  ? null
                  : (_currentStep < _totalSteps - 1 ? _nextStep : _submit),
              icon: _isUploading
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
                _isUploading
                    ? 'Uploading...'
                    : _currentStep < _totalSteps - 1
                    ? 'Next'
                    : 'Complete Profile',
              ),
            ),
          ),
        ],
      ),
    );
  }
}
