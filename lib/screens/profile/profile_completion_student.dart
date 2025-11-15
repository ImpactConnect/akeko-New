import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../services/user_service.dart';
import '../../routes/app_routes.dart';

class ProfileCompletionStudent extends StatefulWidget {
  const ProfileCompletionStudent({super.key});

  @override
  State<ProfileCompletionStudent> createState() =>
      _ProfileCompletionStudentState();
}

class _ProfileCompletionStudentState extends State<ProfileCompletionStudent> {
  final _nameController = TextEditingController();
  final _stateCityController = TextEditingController();
  final _institutionController = TextEditingController();
  final _courseController = TextEditingController();
  final _bioController = TextEditingController();
  final _dobController = TextEditingController();
  final _otherInterestController = TextEditingController();

  String? _gender; // Male / Female
  String? _country;
  File? _profileImageFile;
  String? _educationLevel; // Secondary / Undergraduate / Graduate
  final Set<String> _careerInterests = {};
  DateTime? _dob;

  static const List<String> _countries = [
    'Nigeria',
    'Ghana',
    'Kenya',
    'South Africa',
    'United States',
    'Canada',
    'United Kingdom',
    'Germany',
    'France',
    'India',
    'China',
  ];

  static const List<String> _educationLevels = [
    'Secondary',
    'Undergraduate',
    'Graduate',
  ];

  static const List<String> _interestOptions = [
    'Science',
    'Technology',
    'Engineering',
    'Mathematics',
    'Arts',
    'Humanities',
    'Medicine',
    'Nursing',
    'Pharmacy',
    'Business',
    'Finance',
    'Accounting',
    'Economics',
    'Law',
    'Education',
    'Agriculture',
    'Architecture',
    'Environmental Science',
    'Social Sciences',
    'Sports',
    'Music',
    'Languages',
    'Other',
  ];

  @override
  void initState() {
    super.initState();
    _loadPrefill();
  }

  Future<void> _loadPrefill() async {
    final prefs = await SharedPreferences.getInstance();
    final name = prefs.getString('prefill_full_name');
    if (name != null && name.isNotEmpty) {
      _nameController.text = name;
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

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final initialDate = DateTime(now.year - 18, now.month, now.day);
    final firstDate = DateTime(1900);
    final lastDate = now;
    final date = await showDatePicker(
      context: context,
      initialDate: _dob ?? initialDate,
      firstDate: firstDate,
      lastDate: lastDate,
    );
    if (date != null) {
      setState(() {
        _dob = date;
        _dobController.text =
            '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
      });
    }
  }

  Future<void> _submit() async {
    final prefs = await SharedPreferences.getInstance();
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final email = prefs.getString('prefill_email');
    final role = prefs.getString('user_role') ?? 'student';
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Not signed in. Please sign in to save your profile.'),
        ),
      );
      return;
    }

    final interests = _careerInterests.isEmpty
        ? <String>[]
        : _careerInterests.map((e) => e).toList();
    if (interests.contains('Other') &&
        _otherInterestController.text.trim().isNotEmpty) {
      interests.remove('Other');
      interests.add(_otherInterestController.text.trim());
    }

    final data = {
      'fullName': _nameController.text.trim(),
      'email': email,
      'role': role,
      'gender': _gender,
      'country': _country,
      'state': _stateCityController.text.trim().isEmpty
          ? null
          : _stateCityController.text.trim(),
      'educationLevel': _educationLevel,
      'institution': _institutionController.text.trim().isEmpty
          ? null
          : _institutionController.text.trim(),
      'course': _courseController.text.trim().isEmpty
          ? null
          : _courseController.text.trim(),
      'skills': interests,
      'bio': _bioController.text.trim().isEmpty
          ? null
          : _bioController.text.trim(),
      'verified': false,
      'createdAt': FieldValue.serverTimestamp(),
    };

    try {
      await UserService().upsertUser(uid: uid, data: data);
      await prefs.setBool('profile_completed', true);
      if (!mounted) return;
      Navigator.pushReplacementNamed(context, AppRoutes.profilePage);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to save profile: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Student Profile')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            _Field(controller: _nameController, label: 'Full Name'),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              decoration: const InputDecoration(labelText: 'Gender'),
              value: _gender,
              items: const [
                DropdownMenuItem(value: 'Male', child: Text('Male')),
                DropdownMenuItem(value: 'Female', child: Text('Female')),
                DropdownMenuItem(
                  value: 'Prefer not to say',
                  child: Text('Prefer not to say'),
                ),
              ],
              onChanged: (v) => setState(() => _gender = v),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _dobController,
              readOnly: true,
              decoration: const InputDecoration(labelText: 'Date of Birth'),
              onTap: _pickDob,
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              decoration: const InputDecoration(labelText: 'Country'),
              value: _country,
              items: _countries
                  .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                  .toList(),
              onChanged: (v) => setState(() => _country = v),
            ),
            const SizedBox(height: 12),
            _Field(controller: _stateCityController, label: 'State / City'),
            const SizedBox(height: 12),
            _Field(controller: _institutionController, label: 'Institution'),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              decoration: const InputDecoration(labelText: 'Education Level'),
              value: _educationLevel,
              items: _educationLevels
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (v) => setState(() => _educationLevel = v),
            ),
            const SizedBox(height: 12),
            _Field(controller: _courseController, label: 'Course of Study'),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerLeft,
              child: Text(
                'Career Interests',
                style: Theme.of(context).textTheme.bodyLarge,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _interestOptions.map((i) {
                final selected = _careerInterests.contains(i);
                return FilterChip(
                  selected: selected,
                  label: Text(i),
                  onSelected: (sel) {
                    setState(() {
                      if (sel) {
                        _careerInterests.add(i);
                      } else {
                        _careerInterests.remove(i);
                      }
                    });
                  },
                );
              }).toList(),
            ),
            if (_careerInterests.contains('Other')) ...[
              const SizedBox(height: 12),
              _Field(
                controller: _otherInterestController,
                label: 'Other Interest',
              ),
            ],
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _pickImage,
                    icon: const Icon(Icons.photo_library_outlined),
                    label: const Text('Pick Profile Picture'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (_profileImageFile != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.file(
                  _profileImageFile!,
                  height: 150,
                  width: double.infinity,
                  fit: BoxFit.cover,
                ),
              ),
            const SizedBox(height: 12),
            TextField(
              controller: _bioController,
              minLines: 4,
              maxLines: 8,
              decoration: const InputDecoration(labelText: 'Bio'),
            ),
          ],
        ),
      ),
      bottomNavigationBar: Padding(
        padding: const EdgeInsets.all(16),
        child: ElevatedButton(onPressed: _submit, child: const Text('Submit')),
      ),
    );
  }
}

class _Field extends StatelessWidget {
  final String label;
  final TextEditingController controller;
  const _Field({required this.controller, required this.label});
  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    decoration: InputDecoration(labelText: label),
  );
}
