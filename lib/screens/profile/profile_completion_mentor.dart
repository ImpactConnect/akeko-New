import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../services/user_service.dart';
import '../../routes/app_routes.dart';

class ProfileCompletionMentor extends StatefulWidget {
  const ProfileCompletionMentor({super.key});

  @override
  State<ProfileCompletionMentor> createState() =>
      _ProfileCompletionMentorState();
}

class _ProfileCompletionMentorState extends State<ProfileCompletionMentor> {
  final _nameController = TextEditingController();
  final _professionalBackgroundController = TextEditingController();
  final _bioController = TextEditingController();
  final _linkedInController = TextEditingController();
  final _otherExpertiseController = TextEditingController();
  final _dobController = TextEditingController();

  String? _gender; // Male / Female
  String? _experienceRange; // 1,2,3,4,5-10,10+,20+
  String? _qualification; // selectable
  File? _profileImageFile;
  DateTime? _dob;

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

  final Set<String> _selectedExpertise = {};

  static const List<String> _experienceOptions = [
    '1',
    '2',
    '3',
    '4',
    '5-10',
    '10+',
    '20+',
  ];

  static const List<String> _qualificationOptions = [
    'High School Diploma',
    "Bachelor's",
    "Master's",
    'PhD',
    'Professional Certification',
    'Postgraduate Diploma',
    'Vocational Training',
    'Others',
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
    final role = prefs.getString('user_role') ?? 'mentor';
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Not signed in. Please sign in to save your profile.'),
        ),
      );
      return;
    }

    final expertise = _selectedExpertise.isEmpty
        ? <String>[]
        : _selectedExpertise.map((e) => e).toList();
    if (expertise.contains('Other') &&
        _otherExpertiseController.text.trim().isNotEmpty) {
      expertise.remove('Other');
      expertise.add(_otherExpertiseController.text.trim());
    }

    final data = {
      'fullName': _nameController.text.trim(),
      'email': email,
      'role': role,
      'gender': _gender,
      'skills': expertise,
      'bio': _bioController.text.trim().isNotEmpty
          ? _bioController.text.trim()
          : null,
      'linkedIn': _linkedInController.text.trim().isNotEmpty
          ? _linkedInController.text.trim()
          : null,
      'professionalBackground':
          _professionalBackgroundController.text.trim().isNotEmpty
          ? _professionalBackgroundController.text.trim()
          : null,
      'qualification': _qualification,
      'experienceRange': _experienceRange,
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
      appBar: AppBar(title: const Text('Mentor Profile')),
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
            Align(
              alignment: Alignment.centerLeft,
              child: Text(
                'Field of Expertise',
                style: Theme.of(context).textTheme.bodyLarge,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _expertiseOptions.map((e) {
                final selected = _selectedExpertise.contains(e);
                return FilterChip(
                  selected: selected,
                  label: Text(e),
                  onSelected: (isSelected) {
                    setState(() {
                      if (isSelected) {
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
              const SizedBox(height: 12),
              _Field(
                controller: _otherExpertiseController,
                label: 'Other Expertise',
              ),
            ],
            const SizedBox(height: 12),
            _Field(
              controller: _professionalBackgroundController,
              label: 'Professional Background',
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              decoration: const InputDecoration(
                labelText: 'Years of Experience',
              ),
              value: _experienceRange,
              items: _experienceOptions
                  .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                  .toList(),
              onChanged: (v) => setState(() => _experienceRange = v),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              decoration: const InputDecoration(labelText: 'Qualification'),
              value: _qualification,
              items: _qualificationOptions
                  .map((q) => DropdownMenuItem(value: q, child: Text(q)))
                  .toList(),
              onChanged: (v) => setState(() => _qualification = v),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _bioController,
              minLines: 6,
              maxLines: 10,
              decoration: const InputDecoration(labelText: 'Bio'),
            ),
            const SizedBox(height: 12),
            _Field(
              controller: _linkedInController,
              label: 'LinkedIn Profile (URL)',
            ),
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
