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
import '../../widgets/dialogs/celebration_dialogs.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../utils/error_messages.dart';

class ProfileCompletionStudent extends StatefulWidget {
  const ProfileCompletionStudent({super.key});

  @override
  State<ProfileCompletionStudent> createState() =>
      _ProfileCompletionStudentState();
}

class _ProfileCompletionStudentState extends State<ProfileCompletionStudent> {
  final PageController _pageController = PageController();
  int _currentStep = 0;
  final int _totalSteps = 4;

  // Controllers
  final _nameController = TextEditingController();
  final _stateCityController = TextEditingController();
  final _institutionController = TextEditingController();
  final _courseController = TextEditingController();
  final _bioController = TextEditingController();
  final _dobController = TextEditingController();
  final _otherInterestController = TextEditingController();

  // State variables
  String? _gender;
  String? _country;
  File? _profileImageFile;
  String?
  _existingProfileImageUrl; // For displaying existing profile pic when editing
  String? _educationLevel;
  final Set<String> _careerInterests = {};
  DateTime? _dob;
  bool _isUploading = false;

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
    _loadDraft();
  }

  @override
  void dispose() {
    _pageController.dispose();
    _nameController.dispose();
    _stateCityController.dispose();
    _institutionController.dispose();
    _courseController.dispose();
    _bioController.dispose();
    _dobController.dispose();
    _otherInterestController.dispose();
    super.dispose();
  }

  Future<void> _loadPrefill() async {
    final prefs = await SharedPreferences.getInstance();
    final name = prefs.getString('prefill_full_name');
    if (name != null && name.isNotEmpty) {
      _nameController.text = name;
    }
  }

  void _loadFromUserDoc(Map<String, dynamic> userData) {
    setState(() {
      // Basic Info - load directly from flat structure
      if (userData['fullName'] != null) {
        _nameController.text = userData['fullName'].toString();
        print('📝 Set fullName controller to: ${_nameController.text}');
      }
      if (userData['gender'] != null) {
        _gender = userData['gender'].toString();
        print('📝 Set _gender to: $_gender');
      }
      if (userData['country'] != null) {
        _country = userData['country'].toString();
        print('📝 Set _country to: $_country');
      }
      if (userData['state'] != null) {
        _stateCityController.text = userData['state'].toString();
        print('📝 Set state controller to: ${_stateCityController.text}');
      }
      // Date of birth - could be stored as 'dateOfBirth' or 'dob'
      final dob = userData['dateOfBirth'] ?? userData['dob'];
      if (dob != null) {
        _dobController.text = dob.toString();
        _parseDob(dob.toString());
      }

      // Education - load directly
      if (userData['educationLevel'] != null) {
        _educationLevel = userData['educationLevel'].toString();
        print('📝 Set _educationLevel to: $_educationLevel');
      }
      if (userData['institution'] != null) {
        _institutionController.text = userData['institution'].toString();
        print(
          '📝 Set institution controller to: ${_institutionController.text}',
        );
      }
      if (userData['course'] != null) {
        _courseController.text = userData['course'].toString();
        print('📝 Set course controller to: ${_courseController.text}');
      }

      // Skills/Interests - load directly
      final skills = userData['skills'];
      if (skills is List) {
        _careerInterests.clear();
        _careerInterests.addAll(skills.map((e) => e.toString()));
        print('📝 Set _careerInterests to: $_careerInterests');
      }

      // Bio
      if (userData['bio'] != null) {
        _bioController.text = userData['bio'].toString();
      }

      // Profile image URL
      if (userData['profileImageUrl'] != null &&
          (userData['profileImageUrl'] as String).isNotEmpty) {
        _existingProfileImageUrl = userData['profileImageUrl'] as String;
        print('📝 Set _existingProfileImageUrl to: $_existingProfileImageUrl');
      } else if (userData['photoUrl'] != null &&
          (userData['photoUrl'] as String).isNotEmpty) {
        _existingProfileImageUrl = userData['photoUrl'] as String;
        print(
          '📝 Set _existingProfileImageUrl from photoUrl: $_existingProfileImageUrl',
        );
      }
    });

    print('📝 Form pre-filled with existing user data');
    print(
      '📝 Final state: _educationLevel=$_educationLevel, institution=${_institutionController.text}, course=${_courseController.text}',
    );
  }

  Future<void> _loadDraft() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      // First check if user has completed profile - if so, load from user doc, not draft
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get();

      final bool profileComplete =
          userDoc.exists && (userDoc.data()?['profileCompleted'] == true);

      if (profileComplete) {
        // Profile is complete - load directly from user document (ignore stale drafts)
        print('📝 Profile is marked complete - loading from user document');

        // Delete any stale draft
        await FirebaseFirestore.instance
            .collection('users')
            .doc(uid)
            .collection('profile_draft')
            .doc('student')
            .delete()
            .catchError((e) => print('📝 No draft to delete: $e'));

        if (mounted) {
          _loadFromUserDoc(userDoc.data()!);
        }
        return;
      }

      // Profile not complete - try loading from draft first (for incomplete flows)
      final draftDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('student')
          .get();

      if (draftDoc.exists) {
        // Load from draft document
        final data = draftDoc.data()!;
        if (mounted) {
          setState(() {
            _currentStep = data['step'] ?? 0;

            // Load basic info from draft
            if (data['basicInfo'] != null) {
              final basic = data['basicInfo'] as Map<String, dynamic>;
              if (basic['fullName'] != null)
                _nameController.text = basic['fullName'];
              _gender = basic['gender'];
              _country = basic['country'];
              if (basic['state'] != null)
                _stateCityController.text = basic['state'];
              if (basic['dob'] != null) {
                _dobController.text = basic['dob'];
                _parseDob(basic['dob']);
              }
            }

            // Load education from draft
            if (data['education'] != null) {
              final edu = data['education'] as Map<String, dynamic>;
              _educationLevel = edu['level'];
              if (edu['institution'] != null)
                _institutionController.text = edu['institution'];
              if (edu['course'] != null) _courseController.text = edu['course'];
            }

            // Load interests from draft
            if (data['interests'] != null) {
              if (data['interests'] is Map) {
                final interestsMap = data['interests'] as Map<String, dynamic>;
                final career = interestsMap['career'];
                if (career is List) {
                  _careerInterests.clear();
                  _careerInterests.addAll(career.map((e) => e.toString()));
                }
                if (interestsMap['bio'] != null) {
                  _bioController.text = interestsMap['bio'];
                }
              } else if (data['interests'] is List) {
                _careerInterests.clear();
                _careerInterests.addAll(
                  (data['interests'] as List).map((e) => e.toString()),
                );
              }
            }
          });

          // Navigate to saved step
          if (_currentStep > 0 && _currentStep < _totalSteps) {
            _pageController.jumpToPage(_currentStep);
          }
        }
        print('📝 Form pre-filled from draft');
        return; // Exit early, draft loaded
      }

      // No draft exists and profile not complete - load from existing user document if exists
      if (userDoc.exists && mounted) {
        _loadFromUserDoc(userDoc.data()!);
      }
    } catch (e) {
      print('Error loading draft/user data: $e');
    }
  }

  void _parseDob(String dobString) {
    try {
      final parts = dobString.split('-');
      if (parts.length == 3) {
        _dob = DateTime(
          int.parse(parts[0]),
          int.parse(parts[1]),
          int.parse(parts[2]),
        );
      }
    } catch (e) {
      print('Error parsing DOB: $e');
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
          'country': _country,
          'state': _stateCityController.text.trim(),
          'dob': _dobController.text,
        },
        'education': {
          'level': _educationLevel,
          'institution': _institutionController.text.trim(),
          'course': _courseController.text.trim(),
        },
        'interests': {
          'career': _careerInterests.toList(),
          'bio': _bioController.text.trim(),
        },
        'updatedAt': FieldValue.serverTimestamp(),
      };

      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('student')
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
      final downloadUrl = await snapshot.ref.getDownloadURL();

      return downloadUrl;
    } catch (e) {
      print('Upload error: $e');
      return null;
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

  void _nextStep() {
    if (_currentStep < _totalSteps - 1) {
      _saveDraft(); // Save before moving to next step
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

    // Get current user data to preserve role
    String role = 'student'; // Default for new users
    try {
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get();
      if (userDoc.exists) {
        // Preserve existing role when editing
        role = userDoc.data()?['role'] as String? ?? 'student';
        print('📝 Editing existing profile, preserving role: $role');
      } else {
        // New user - use role from SharedPreferences or default to student
        role = prefs.getString('user_role') ?? 'student';
        print('📝 New profile, using role: $role');
      }
    } catch (e) {
      print('📝 Error checking existing role, defaulting to student: $e');
      role = 'student';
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
      'role': role, // Now correctly preserves existing role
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
      // Upload profile picture if selected
      if (_profileImageFile != null) {
        final imageUrl = await _uploadProfilePicture(_profileImageFile!, uid);
        if (imageUrl != null) {
          data['profileImageUrl'] = imageUrl;
        }
      }

      await UserService().upsertUser(uid: uid, data: data);

      // Delete draft after successful submission
      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('profile_draft')
          .doc('student')
          .delete();

      await prefs.setBool('profile_completed', true);
      await prefs.remove('profile_skipped');

      if (!mounted) return;

      // Show success dialog
      await showDialog(
        context: context,
        barrierDismissible: false,
        builder: (_) => SuccessDialog(
          title: 'Profile Complete!',
          message:
              'Welcome to Akeko! You can now explore all features and connect with mentors.',
          onDismiss: () {
            Navigator.pushReplacementNamed(context, AppRoutes.home);
          },
        ),
      );
    } on FirebaseException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(FirebaseErrorMessages.getFirestoreError(e.code)),
          backgroundColor: Colors.red,
        ),
      );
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
    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Complete Your Profile'),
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
            stepLabels: const ['Basic', 'Education', 'Interests', 'Photo'],
          ),
          Expanded(
            child: PageView(
              controller: _pageController,
              physics: const NeverScrollableScrollPhysics(),
              onPageChanged: (index) => setState(() => _currentStep = index),
              children: [
                _buildStep1BasicInfo(),
                _buildStep2Education(),
                _buildStep3Interests(),
                _buildStep4Photo(),
              ],
            ),
          ),
          _buildNavigationButtons(),
        ],
      ),
    );
  }

  Widget _buildStep1BasicInfo() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Basic Information',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 8),
          Text(
            'Tell us about yourself',
            style: Theme.of(context).textTheme.bodyMedium,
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
                value: 'Prefer not to say',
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
              labelText: 'Country *',
              prefixIcon: Icon(Icons.public),
            ),
            value: _country,
            items: _countries
                .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                .toList(),
            onChanged: (v) => setState(() => _country = v),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _stateCityController,
            decoration: const InputDecoration(
              labelText: 'State / City',
              prefixIcon: Icon(Icons.location_city),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep2Education() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Education', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Text(
            'Your academic background',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 24),
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Education Level *',
              prefixIcon: Icon(Icons.school),
            ),
            value: _educationLevel,
            items: _educationLevels
                .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                .toList(),
            onChanged: (v) => setState(() => _educationLevel = v),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _institutionController,
            decoration: const InputDecoration(
              labelText: 'Institution *',
              prefixIcon: Icon(Icons.account_balance),
              hintText: 'University or School name',
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _courseController,
            decoration: const InputDecoration(
              labelText: 'Course of Study',
              prefixIcon: Icon(Icons.menu_book),
              hintText: 'Major or field of study',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep3Interests() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Interests & Goals',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 8),
          Text(
            'What are you passionate about? (Optional)',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 24),
          Text(
            'Career Interests',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 12),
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
            const SizedBox(height: 16),
            TextField(
              controller: _otherInterestController,
              decoration: const InputDecoration(
                labelText: 'Specify Other Interest',
                prefixIcon: Icon(Icons.edit),
              ),
            ),
          ],
          const SizedBox(height: 24),
          TextField(
            controller: _bioController,
            minLines: 4,
            maxLines: 8,
            decoration: const InputDecoration(
              labelText: 'Bio',
              hintText:
                  'Tell us about yourself, your goals, and aspirations...',
              alignLabelWithHint: true,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStep4Photo() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Profile Picture',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 8),
          Text(
            'Add a photo to personalize your profile (Optional)',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 32),
          Center(
            child: Column(
              children: [
                if (_profileImageFile != null)
                  ClipOval(
                    child: Image.file(
                      _profileImageFile!,
                      height: 200,
                      width: 200,
                      fit: BoxFit.cover,
                    ),
                  )
                else if (_existingProfileImageUrl != null &&
                    _existingProfileImageUrl!.isNotEmpty)
                  ClipOval(
                    child: Image.network(
                      _existingProfileImageUrl!,
                      height: 200,
                      width: 200,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => _buildDefaultAvatar(),
                    ),
                  )
                else
                  _buildDefaultAvatar(),
                const SizedBox(height: 24),
                OutlinedButton.icon(
                  onPressed: _pickImage,
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text(
                    (_profileImageFile != null ||
                            _existingProfileImageUrl != null)
                        ? 'Change Photo'
                        : 'Choose Photo',
                  ),
                ),
                if (_profileImageFile != null ||
                    _existingProfileImageUrl != null) ...[
                  const SizedBox(height: 12),
                  TextButton.icon(
                    onPressed: () => setState(() {
                      _profileImageFile = null;
                      _existingProfileImageUrl = null;
                    }),
                    icon: const Icon(Icons.delete_outline, color: Colors.red),
                    label: const Text(
                      'Remove Photo',
                      style: TextStyle(color: Colors.red),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDefaultAvatar() {
    return Container(
      height: 200,
      width: 200,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.grey.shade200,
        border: Border.all(color: Colors.grey.shade400, width: 2),
      ),
      child: Icon(Icons.person, size: 100, color: Colors.grey.shade400),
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
