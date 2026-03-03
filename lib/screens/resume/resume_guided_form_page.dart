import 'dart:io';
import 'package:image_picker/image_picker.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'dart:ui' as ui;
import 'package:intl/intl.dart';
import '../../services/resume_service.dart';
import '../../routes/app_routes.dart';
import '../../utils/network_utils.dart';

class ResumeGuidedFormPage extends StatefulWidget {
  final String? resumeId;
  final Map<String, dynamic>? initialData;
  const ResumeGuidedFormPage({super.key, this.resumeId, this.initialData});

  @override
  State<ResumeGuidedFormPage> createState() => _ResumeGuidedFormPageState();
}

class _ResumeGuidedFormPageState extends State<ResumeGuidedFormPage> {
  final _db = FirebaseFirestore.instance;
  int _step = 0;
  final int _totalSteps = 6;
  bool _importFromProfile = true;
  String? _uid;
  bool _saving = false;

  // Step 1: Contact & Bio
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _location = TextEditingController();
  final _linkedin = TextEditingController();
  final _github = TextEditingController();
  final _portfolio = TextEditingController();
  final _summary = TextEditingController();

  // Step 2: Education
  List<Map<String, String>> _education = [];

  // Step 3: Experience
  List<Map<String, String>> _experience = [];

  // Step 4: Skills & Tools
  final _technicalSkills = <String>[];
  final _softSkills = <String>[];
  final _languages = <String>[];
  final _tools = <String>[]; // Separate tools field

  // Step 5: Certifications & Awards
  List<Map<String, String>> _certs = [];

  // Step 6: Target Role & Preferences
  final _targetTitles = <String>[];
  final _targetCompany = TextEditingController();
  final _industryKeywords = <String>[];
  final _roleRequirementsCtrl = TextEditingController();
  final _jobDescriptionCtrl = TextEditingController();
  String _seniority = 'entry';
  String _template = 'ats';

  // Profile picture
  String? _profileImage;
  final ImagePicker _picker = ImagePicker();

  // AI optimization toggle
  bool _useAiOptimization = true;

  @override
  void initState() {
    super.initState();
    _uid = FirebaseAuth.instance.currentUser?.uid;
    if (widget.initialData != null) {
      _loadInitialData();
    } else {
      _maybeImportProfile();
    }
  }

  void _loadInitialData() {
    final d = widget.initialData;
    if (d == null) return;
    setState(() {
      // Contact  info - safely handle null values
      _firstName.text = (d['contact']?['firstName'] ?? '').toString();
      _lastName.text = (d['contact']?['lastName'] ?? '').toString();
      _email.text = (d['contact']?['email'] ?? '').toString();
      _phone.text = (d['contact']?['phone'] ?? '').toString();
      _location.text = (d['contact']?['location'] ?? '').toString();
      _linkedin.text = (d['contact']?['linkedin'] ?? '').toString();
      _github.text = (d['contact']?['github'] ?? '').toString();
      _portfolio.text = (d['contact']?['portfolio'] ?? '').toString();
      _summary.text = (d['summary'] ?? '').toString();
      _profileImage = d['profilePicture']?.toString();

      // Education - safely convert with null checks
      if (d['education'] is List) {
        _education = (d['education'] as List).map((e) {
          if (e is Map) {
            // Convert all values to strings, handling nulls
            return Map<String, String>.from(
              e.map(
                (key, value) =>
                    MapEntry(key.toString(), (value ?? '').toString()),
              ),
            );
          }
          return <String, String>{};
        }).toList();
      }

      // Experience - safely convert with null checks
      if (d['experience'] is List) {
        _experience = (d['experience'] as List).map((e) {
          if (e is Map) {
            // Handle achievements array
            Map<String, dynamic> expMap = Map<String, dynamic>.from(e);
            if (expMap['achievements'] is List) {
              expMap['achievements'] = (expMap['achievements'] as List)
                  .map((a) => (a ?? '').toString())
                  .join('\n');
            }
            // Convert all values to strings
            return Map<String, String>.from(
              expMap.map(
                (key, value) =>
                    MapEntry(key.toString(), (value ?? '').toString()),
              ),
            );
          }
          return <String, String>{};
        }).toList();
      }

      // Skills - safely handle null arrays
      if (d['skills'] != null) {
        if (d['skills']['technical'] is List) {
          _technicalSkills.addAll(
            (d['skills']['technical'] as List).map((e) => (e ?? '').toString()),
          );
        }
        if (d['skills']['soft'] is List) {
          _softSkills.addAll(
            (d['skills']['soft'] as List).map((e) => (e ?? '').toString()),
          );
        }
        if (d['skills']['languages'] is List) {
          _languages.addAll(
            (d['skills']['languages'] as List).map((e) => (e ?? '').toString()),
          );
        }
        if (d['skills']['tools'] is List) {
          _tools.addAll(
            (d['skills']['tools'] as List).map((e) => (e ?? '').toString()),
          );
        }
      }

      // Certifications - safely convert with null checks
      if (d['certifications'] is List) {
        _certs = (d['certifications'] as List).map((e) {
          if (e is Map) {
            return Map<String, String>.from(
              e.map(
                (key, value) =>
                    MapEntry(key.toString(), (value ?? '').toString()),
              ),
            );
          }
          return <String, String>{};
        }).toList();
      }
      if (d['target'] != null) {
        _targetTitles.addAll(List<String>.from(d['target']['titles'] ?? []));
        _industryKeywords.addAll(
          List<String>.from(d['target']['industryKeywords'] ?? []),
        );
        _targetCompany.text = d['target']['company'] ?? '';
        _seniority = d['target']['seniority'] ?? 'entry';

        // Handle requirements - can be string or list
        final requirements = d['target']['requirements'];
        if (requirements is String) {
          _roleRequirementsCtrl.text = requirements;
        } else if (requirements is List) {
          _roleRequirementsCtrl.text = requirements.join('\n');
        }

        // Load job description
        _jobDescriptionCtrl.text = d['target']['jobDescription'] ?? '';
      }
      _template = d['template'] ?? 'ats';
    });
  }

  Future<void> _maybeImportProfile() async {
    if (!_importFromProfile || _uid == null) return;
    try {
      final snap = await _db.collection('users').doc(_uid).get();
      final data = snap.data();
      if (data != null) {
        setState(() {
          _firstName.text = (data['firstName'] ?? '').toString();
          _lastName.text = (data['lastName'] ?? '').toString();
          _email.text = (data['email'] ?? '').toString();
          _phone.text = (data['phone'] ?? '').toString();
          _location.text = (data['location'] ?? '').toString();
          _linkedin.text = (data['linkedin'] ?? '').toString();
          _github.text = (data['github'] ?? '').toString();
          _portfolio.text = (data['portfolio'] ?? '').toString();
        });
      }
    } catch (_) {}
  }

  Future<void> _pickImage() async {
    final XFile? image = await _picker.pickImage(source: ImageSource.gallery);
    if (image != null) {
      setState(() {
        _profileImage = image.path;
      });
    }
  }

  Future<void> _saveAll() async {
    if (!await NetworkUtils.ensureOnline(context)) return;
    setState(() => _saving = true);
    try {
      // Prepare raw data
      final rawData = {
        'summary': _summary.text.trim(),
        'experience': _experience,
        'skills': {
          'technical': _technicalSkills,
          'soft': _softSkills,
          'languages': _languages,
          'tools': _tools,
        },
      };

      final targetJob = {
        'titles': _targetTitles,
        'company': _targetCompany.text.trim(),
        'industryKeywords': _industryKeywords,
        'requirements': _roleRequirementsCtrl.text.trim(),
        'jobDescription': _jobDescriptionCtrl.text.trim(),
        'seniority': _seniority,
      };

      // Call AI Optimization only if enabled
      Map<String, dynamic>? optimized;
      if (_useAiOptimization) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Optimizing your resume with AI... this may take a minute',
              ),
              duration: Duration(seconds: 60),
            ),
          );
        }

        optimized = await ResumeService().optimizeResumeOnSubmit(
          resumeData: rawData,
          targetJob: targetJob,
        );

        if (optimized == null && mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('AI optimization failed. Saving original version.'),
              backgroundColor: Colors.orange,
            ),
          );
        }
      }

      // Use optimized data if available, otherwise fallback to raw
      final finalData = optimized ?? rawData;

      final docRef = widget.resumeId != null
          ? _db.collection('resumes').doc(widget.resumeId)
          : _db.collection('resumes').doc();
      final uid = _uid;

      await docRef
          .set({
            'userId': uid,
            'title': '${_firstName.text} ${_lastName.text} Resume',
            'contact': {
              'firstName': _firstName.text.trim(),
              'lastName': _lastName.text.trim(),
              'email': _email.text.trim(),
              'phone': _phone.text.trim(),
              'location': _location.text.trim(),
              'linkedin': _linkedin.text.trim(),
              'github': _github.text.trim(),
              'portfolio': _portfolio.text.trim(),
            },
            'summary': (finalData['summary'] ?? _summary.text).toString(),
            'education': _education,
            'experience': finalData['experience'] ?? _experience,
            'skills': finalData['skills'] ?? rawData['skills'],
            'certifications': _certs,
            'target': targetJob,
            'template': _template,
            'profilePicture': _profileImage,
            'updatedAt': FieldValue.serverTimestamp(),
            'createdAt': FieldValue.serverTimestamp(),
            'status': 'draft',
            'version': 1,
          }, SetOptions(merge: true))
          .timeout(const Duration(seconds: 15));

      if (mounted) {
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Resume optimized & saved!')),
        );
        Navigator.pushReplacementNamed(
          context,
          AppRoutes.portfolio,
          arguments: {'resumeId': docRef.id},
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error saving resume: $e')));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  void dispose() {
    _firstName.dispose();
    _lastName.dispose();
    _email.dispose();
    _phone.dispose();
    _location.dispose();
    _linkedin.dispose();
    _github.dispose();
    _portfolio.dispose();
    _summary.dispose();
    _targetCompany.dispose();
    _roleRequirementsCtrl.dispose();
    _jobDescriptionCtrl.dispose();
    super.dispose();
  }

  void _nextStep() {
    if (_step < _totalSteps - 1) {
      setState(() => _step++);
    } else {
      _saveAll();
    }
  }

  void _prevStep() {
    if (_step > 0) {
      setState(() => _step--);
    } else {
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final progress = (_step + 1) / _totalSteps;
    return Stack(
      children: [
        Scaffold(
          appBar: AppBar(
            title: Text('Step ${_step + 1} of $_totalSteps'),
            bottom: PreferredSize(
              preferredSize: const Size.fromHeight(4),
              child: LinearProgressIndicator(value: progress),
            ),
          ),
          body: Column(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: _buildCurrentStep(),
                ),
              ),
              _buildBottomBar(),
            ],
          ),
        ),
        if (_saving)
          Container(
            color: Colors.black.withOpacity(0.7),
            child: Center(
              child: Card(
                margin: const EdgeInsets.all(32),
                child: Padding(
                  padding: const EdgeInsets.all(32),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const CircularProgressIndicator(),
                      const SizedBox(height: 24),
                      Text(
                        _useAiOptimization
                            ? 'Optimizing your resume with AI...\nThis may take a minute'
                            : 'Saving your resume...',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildBottomBar() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 10,
            offset: const Offset(0, -5),
          ),
        ],
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          TextButton(
            onPressed: _prevStep,
            child: Text(_step == 0 ? 'Cancel' : 'Back'),
          ),
          ElevatedButton.icon(
            onPressed: _saving ? null : _nextStep,
            icon: _saving
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Icon(
                    _step == _totalSteps - 1
                        ? Icons.check
                        : Icons.arrow_forward,
                  ),
            label: Text(_step == _totalSteps - 1 ? 'Finish & Save' : 'Next'),
          ),
        ],
      ),
    );
  }

  Widget _buildCurrentStep() {
    switch (_step) {
      case 0:
        return _buildStepContact();
      case 1:
        return _buildStepEducation();
      case 2:
        return _buildStepExperience();
      case 3:
        return _buildStepSkills();
      case 4:
        return _buildStepCerts();
      case 5:
        return _buildStepTarget();
      default:
        return const SizedBox.shrink();
    }
  }

  Widget _buildStepContact() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Contact & Bio', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        const Text('Let\'s start with your basic information.'),
        const SizedBox(height: 24),
        Center(
          child: GestureDetector(
            onTap: _pickImage,
            child: CircleAvatar(
              radius: 50,
              backgroundColor: Colors.grey[200],
              backgroundImage: _profileImage != null
                  ? FileImage(File(_profileImage!))
                  : null,
              child: _profileImage == null
                  ? const Icon(Icons.add_a_photo, size: 40, color: Colors.grey)
                  : null,
            ),
          ),
        ),
        const SizedBox(height: 16),
        Center(
          child: Text(
            'Tap to add profile picture (for Modern template)',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
        const SizedBox(height: 24),
        Row(
          children: [
            Switch(
              value: _importFromProfile,
              onChanged: (v) {
                setState(() => _importFromProfile = v);
                _maybeImportProfile();
              },
            ),
            const SizedBox(width: 8),
            const Text('Import from profile'),
          ],
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _firstName,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'First Name',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _lastName,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'Last Name',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _email,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'Email',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _phone,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'Phone',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _location,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'Location',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _linkedin,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'LinkedIn URL (optional)',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _github,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'GitHub URL (optional)',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _portfolio,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          decoration: const InputDecoration(
            labelText: 'Portfolio URL (optional)',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _summary,
          textAlign: TextAlign.left,
          textDirection: ui.TextDirection.ltr,
          minLines: 5,
          maxLines: 8,
          decoration: const InputDecoration(
            labelText: 'Short bio / professional summary',
            hintText:
                'Example: Results-driven developer with 3+ years in Flutter...',
            border: OutlineInputBorder(),
          ),
        ),
      ],
    );
  }

  Widget _buildStepEducation() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Education', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        const Text('Add your educational background.'),
        const SizedBox(height: 24),
        if (_education.isEmpty)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(16.0),
              child: Text('No education added yet.'),
            ),
          ),
        ..._education.asMap().entries.map(
          (e) => _EduTile(
            index: e.key,
            data: e.value,
            onChanged: (d) {
              setState(() => _education[e.key] = d);
            },
            onDelete: () {
              setState(() => _education.removeAt(e.key));
            },
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () => setState(
            () => _education.add({
              'school': '',
              'degree': '',
              'field': '',
              'start': '',
              'end': '',
              'honors': '',
              'description': '',
            }),
          ),
          icon: const Icon(Icons.add),
          label: const Text('Add Education'),
        ),
      ],
    );
  }

  Widget _buildStepExperience() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Experience', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        const Text('Add your work experience and key achievements.'),
        const SizedBox(height: 24),
        if (_experience.isEmpty)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(16.0),
              child: Text('No experience added yet.'),
            ),
          ),
        ..._experience.asMap().entries.map(
          (e) => _ExpTile(
            index: e.key,
            data: e.value,
            onChanged: (d) {
              setState(() => _experience[e.key] = d);
            },
            onDelete: () {
              setState(() => _experience.removeAt(e.key));
            },
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () => setState(
            () => _experience.add({
              'title': '',
              'company': '',
              'start': '',
              'end': '',
              'responsibilities': '',
              'achievements': '',
              'metrics': '',
            }),
          ),
          icon: const Icon(Icons.add),
          label: const Text('Add Job'),
        ),
      ],
    );
  }

  Widget _buildStepSkills() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Skills & Tools',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        const Text('List your technical and soft skills.'),
        const SizedBox(height: 24),
        _TagEditor(
          label: 'Technical skills',
          tags: _technicalSkills,
          onChanged: (tags) {
            setState(() {
              _technicalSkills
                ..clear()
                ..addAll(tags);
            });
          },
        ),
        const SizedBox(height: 24),
        _TagEditor(
          label: 'Soft skills',
          tags: _softSkills,
          onChanged: (tags) {
            setState(() {
              _softSkills
                ..clear()
                ..addAll(tags);
            });
          },
        ),
        const SizedBox(height: 24),
        _TagEditor(
          label: 'Languages',
          tags: _languages,
          onChanged: (tags) {
            setState(() {
              _languages
                ..clear()
                ..addAll(tags);
            });
          },
        ),
        const SizedBox(height: 16),
        _TagEditor(
          label: 'Tools',
          tags: _tools,
          onChanged: (tags) {
            setState(() {
              _tools
                ..clear()
                ..addAll(tags);
            });
          },
        ),
      ],
    );
  }

  Widget _buildStepCerts() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Certifications',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        const Text('Add your certifications and awards.'),
        const SizedBox(height: 24),
        if (_certs.isEmpty)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(16.0),
              child: Text('No certifications added yet.'),
            ),
          ),
        ..._certs.asMap().entries.map(
          (e) => _CertTile(
            index: e.key,
            data: e.value,
            onChanged: (d) {
              setState(() => _certs[e.key] = d);
            },
            onDelete: () {
              setState(() => _certs.removeAt(e.key));
            },
          ),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () => setState(
            () =>
                _certs.add({'name': '', 'link': '', 'issuer': '', 'date': ''}),
          ),
          icon: const Icon(Icons.add),
          label: const Text('Add Certificate'),
        ),
      ],
    );
  }

  Widget _buildStepTarget() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Target Role', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 8),
        const Text('Define your target role and preferences.'),
        const SizedBox(height: 24),
        _TagEditor(
          label: 'Target job title(s)',
          tags: _targetTitles,
          onChanged: (t) {
            setState(() {
              _targetTitles
                ..clear()
                ..addAll(t);
            });
          },
        ),
        const SizedBox(height: 24),
        _TagEditor(
          label: 'Industry or role keywords',
          tags: _industryKeywords,
          onChanged: (t) {
            setState(() {
              _industryKeywords
                ..clear()
                ..addAll(t);
            });
          },
        ),
        const SizedBox(height: 24),
        const Text(
          'Role Requirements',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _roleRequirementsCtrl,
          minLines: 3,
          maxLines: 6,
          decoration: const InputDecoration(
            border: OutlineInputBorder(),
            hintText: 'Describe requirements for the target role',
          ),
        ),
        const SizedBox(height: 24),
        const Text('Role Level', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          value: _seniority,
          decoration: const InputDecoration(border: OutlineInputBorder()),
          items: const [
            DropdownMenuItem(value: 'internship', child: Text('Internship')),
            DropdownMenuItem(value: 'entry', child: Text('Entry')),
            DropdownMenuItem(value: 'junior', child: Text('Junior')),
            DropdownMenuItem(value: 'mid', child: Text('Mid')),
            DropdownMenuItem(value: 'senior', child: Text('Senior')),
          ],
          onChanged: (v) {
            if (v != null) setState(() => _seniority = v);
          },
        ),
        const SizedBox(height: 24),
        const Text(
          'Job Description (Optional)',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _jobDescriptionCtrl,
          minLines: 4,
          maxLines: 8,
          decoration: const InputDecoration(
            border: OutlineInputBorder(),
            hintText:
                'Paste the full job description here for better AI optimization and cover letter generation',
          ),
        ),
        const SizedBox(height: 24),
        Card(
          color: Theme.of(context).colorScheme.surfaceVariant.withOpacity(0.5),
          child: SwitchListTile(
            title: const Text('Enable AI Optimization'),
            subtitle: const Text('Use AI to enhance your resume content'),
            value: _useAiOptimization,
            onChanged: (value) {
              setState(() => _useAiOptimization = value);
            },
          ),
        ),
      ],
    );
  }
}

class _TagEditor extends StatefulWidget {
  final String label;
  final List<String> tags;
  final ValueChanged<List<String>> onChanged;
  const _TagEditor({
    required this.label,
    required this.tags,
    required this.onChanged,
  });
  @override
  State<_TagEditor> createState() => _TagEditorState();
}

class _TagEditorState extends State<_TagEditor> {
  final _ctrl = TextEditingController();
  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(widget.label, style: const TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: widget.tags
              .map(
                (t) => Chip(
                  label: Text(t),
                  onDeleted: () {
                    final copy = [...widget.tags];
                    copy.remove(t);
                    widget.onChanged(copy);
                  },
                ),
              )
              .toList(),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _ctrl,
                decoration: const InputDecoration(
                  hintText: 'Add a tag',
                  border: OutlineInputBorder(),
                ),
              ),
            ),
            const SizedBox(width: 8),
            ElevatedButton(
              onPressed: () {
                final v = _ctrl.text.trim();
                if (v.isEmpty) return;
                final copy = [...widget.tags, v];
                widget.onChanged(copy);
                _ctrl.clear();
              },
              child: const Text('Add'),
            ),
          ],
        ),
      ],
    );
  }
}

class _EduTile extends StatefulWidget {
  final int index;
  final Map<String, String> data;
  final ValueChanged<Map<String, String>> onChanged;
  final VoidCallback onDelete;

  const _EduTile({
    required this.index,
    required this.data,
    required this.onChanged,
    required this.onDelete,
  });

  @override
  State<_EduTile> createState() => _EduTileState();
}

class _EduTileState extends State<_EduTile> {
  late TextEditingController _schoolCtrl;
  late TextEditingController _degreeCtrl;
  late TextEditingController _fieldCtrl;
  late TextEditingController _startCtrl;
  late TextEditingController _endCtrl;
  late TextEditingController _honorsCtrl;
  late TextEditingController _descCtrl;

  @override
  void initState() {
    super.initState();
    _schoolCtrl = TextEditingController(text: widget.data['school']);
    _degreeCtrl = TextEditingController(text: widget.data['degree']);
    _fieldCtrl = TextEditingController(text: widget.data['field']);
    _startCtrl = TextEditingController(text: widget.data['start']);
    _endCtrl = TextEditingController(text: widget.data['end']);
    _honorsCtrl = TextEditingController(text: widget.data['honors']);
    _descCtrl = TextEditingController(text: widget.data['description']);
  }

  @override
  void didUpdateWidget(covariant _EduTile oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.data['school'] != _schoolCtrl.text)
      _schoolCtrl.text = widget.data['school'] ?? '';
    if (widget.data['degree'] != _degreeCtrl.text)
      _degreeCtrl.text = widget.data['degree'] ?? '';
    if (widget.data['field'] != _fieldCtrl.text)
      _fieldCtrl.text = widget.data['field'] ?? '';
    if (widget.data['start'] != _startCtrl.text)
      _startCtrl.text = widget.data['start'] ?? '';
    if (widget.data['end'] != _endCtrl.text)
      _endCtrl.text = widget.data['end'] ?? '';
    if (widget.data['honors'] != _honorsCtrl.text)
      _honorsCtrl.text = widget.data['honors'] ?? '';
    if (widget.data['description'] != _descCtrl.text)
      _descCtrl.text = widget.data['description'] ?? '';
  }

  @override
  void dispose() {
    _schoolCtrl.dispose();
    _degreeCtrl.dispose();
    _fieldCtrl.dispose();
    _startCtrl.dispose();
    _endCtrl.dispose();
    _honorsCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  void _updateData() {
    final newData = {
      'school': _schoolCtrl.text,
      'degree': _degreeCtrl.text,
      'field': _fieldCtrl.text,
      'start': _startCtrl.text,
      'end': _endCtrl.text,
      'honors': _honorsCtrl.text,
      'description': _descCtrl.text,
    };
    widget.onChanged(newData);
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Education #${widget.index + 1}',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                IconButton(
                  icon: const Icon(Icons.delete_outline, color: Colors.red),
                  onPressed: widget.onDelete,
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _schoolCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'School'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _degreeCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Degree'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _fieldCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Field'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _startCtrl,
                    textAlign: TextAlign.left,
                    textDirection: ui.TextDirection.ltr,
                    decoration: const InputDecoration(labelText: 'Start'),
                    readOnly: true,
                    onTap: () async {
                      final date = await pickDate(context, _startCtrl.text);
                      if (date != null) {
                        _startCtrl.text = date;
                        _updateData();
                      }
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _endCtrl,
                    textAlign: TextAlign.left,
                    textDirection: ui.TextDirection.ltr,
                    decoration: const InputDecoration(labelText: 'End'),
                    readOnly: true,
                    onTap: () async {
                      final date = await pickDate(context, _endCtrl.text);
                      if (date != null) {
                        _endCtrl.text = date;
                        _updateData();
                      }
                    },
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _honorsCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Honors'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _descCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(labelText: 'Description'),
              onChanged: (_) => _updateData(),
            ),
          ],
        ),
      ),
    );
  }
}

class _ExpTile extends StatefulWidget {
  final int index;
  final Map<String, String> data;
  final ValueChanged<Map<String, String>> onChanged;
  final VoidCallback onDelete;

  const _ExpTile({
    required this.index,
    required this.data,
    required this.onChanged,
    required this.onDelete,
  });

  @override
  State<_ExpTile> createState() => _ExpTileState();
}

class _ExpTileState extends State<_ExpTile> {
  late TextEditingController _titleCtrl;
  late TextEditingController _companyCtrl;
  late TextEditingController _startCtrl;
  late TextEditingController _endCtrl;
  late TextEditingController _respCtrl;
  late TextEditingController _achieveCtrl;
  late TextEditingController _metricsCtrl;

  @override
  void initState() {
    super.initState();
    _titleCtrl = TextEditingController(text: widget.data['title']);
    _companyCtrl = TextEditingController(text: widget.data['company']);
    _startCtrl = TextEditingController(text: widget.data['start']);
    _endCtrl = TextEditingController(text: widget.data['end']);
    _respCtrl = TextEditingController(text: widget.data['responsibilities']);
    _achieveCtrl = TextEditingController(text: widget.data['achievements']);
    _metricsCtrl = TextEditingController(text: widget.data['metrics']);
  }

  @override
  void didUpdateWidget(covariant _ExpTile oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.data['title'] != _titleCtrl.text)
      _titleCtrl.text = widget.data['title'] ?? '';
    if (widget.data['company'] != _companyCtrl.text)
      _companyCtrl.text = widget.data['company'] ?? '';
    if (widget.data['start'] != _startCtrl.text)
      _startCtrl.text = widget.data['start'] ?? '';
    if (widget.data['end'] != _endCtrl.text)
      _endCtrl.text = widget.data['end'] ?? '';
    if (widget.data['responsibilities'] != _respCtrl.text)
      _respCtrl.text = widget.data['responsibilities'] ?? '';
    if (widget.data['achievements'] != _achieveCtrl.text)
      _achieveCtrl.text = widget.data['achievements'] ?? '';
    if (widget.data['metrics'] != _metricsCtrl.text)
      _metricsCtrl.text = widget.data['metrics'] ?? '';
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _companyCtrl.dispose();
    _startCtrl.dispose();
    _endCtrl.dispose();
    _respCtrl.dispose();
    _achieveCtrl.dispose();
    _metricsCtrl.dispose();
    super.dispose();
  }

  void _updateData() {
    final newData = {
      'title': _titleCtrl.text,
      'company': _companyCtrl.text,
      'start': _startCtrl.text,
      'end': _endCtrl.text,
      'responsibilities': _respCtrl.text,
      'achievements': _achieveCtrl.text,
      'metrics': _metricsCtrl.text,
    };
    widget.onChanged(newData);
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Job #${widget.index + 1}',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                IconButton(
                  icon: const Icon(Icons.delete_outline, color: Colors.red),
                  onPressed: widget.onDelete,
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _titleCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Job Title'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _companyCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Company'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _startCtrl,
                    textAlign: TextAlign.left,
                    textDirection: ui.TextDirection.ltr,
                    decoration: const InputDecoration(labelText: 'Start'),
                    readOnly: true,
                    onTap: () async {
                      final date = await pickDate(context, _startCtrl.text);
                      if (date != null) {
                        _startCtrl.text = date;
                        _updateData();
                      }
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _endCtrl,
                    textAlign: TextAlign.left,
                    textDirection: ui.TextDirection.ltr,
                    decoration: const InputDecoration(labelText: 'End'),
                    readOnly: true,
                    onTap: () async {
                      final date = await pickDate(context, _endCtrl.text);
                      if (date != null) {
                        _endCtrl.text = date;
                        _updateData();
                      }
                    },
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _respCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(labelText: 'Responsibilities'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _achieveCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              minLines: 2,
              maxLines: 5,
              decoration: const InputDecoration(labelText: 'Achievements'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _metricsCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Metrics'),
              onChanged: (_) => _updateData(),
            ),
          ],
        ),
      ),
    );
  }
}

class _CertTile extends StatefulWidget {
  final int index;
  final Map<String, String> data;
  final ValueChanged<Map<String, String>> onChanged;
  final VoidCallback onDelete;

  const _CertTile({
    required this.index,
    required this.data,
    required this.onChanged,
    required this.onDelete,
  });

  @override
  State<_CertTile> createState() => _CertTileState();
}

class _CertTileState extends State<_CertTile> {
  late TextEditingController _nameCtrl;
  late TextEditingController _linkCtrl;
  late TextEditingController _issuerCtrl;
  late TextEditingController _dateCtrl;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController(text: widget.data['name']);
    _linkCtrl = TextEditingController(text: widget.data['link']);
    _issuerCtrl = TextEditingController(text: widget.data['issuer']);
    _dateCtrl = TextEditingController(text: widget.data['date']);
  }

  @override
  void didUpdateWidget(covariant _CertTile oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.data['name'] != _nameCtrl.text)
      _nameCtrl.text = widget.data['name'] ?? '';
    if (widget.data['link'] != _linkCtrl.text)
      _linkCtrl.text = widget.data['link'] ?? '';
    if (widget.data['issuer'] != _issuerCtrl.text)
      _issuerCtrl.text = widget.data['issuer'] ?? '';
    if (widget.data['date'] != _dateCtrl.text)
      _dateCtrl.text = widget.data['date'] ?? '';
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _linkCtrl.dispose();
    _issuerCtrl.dispose();
    _dateCtrl.dispose();
    super.dispose();
  }

  void _updateData() {
    final newData = {
      'name': _nameCtrl.text,
      'link': _linkCtrl.text,
      'issuer': _issuerCtrl.text,
      'date': _dateCtrl.text,
    };
    widget.onChanged(newData);
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Certificate #${widget.index + 1}',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                IconButton(
                  icon: const Icon(Icons.delete_outline, color: Colors.red),
                  onPressed: widget.onDelete,
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _nameCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Certificate Name'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _linkCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Link'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _issuerCtrl,
              textAlign: TextAlign.left,
              textDirection: ui.TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'Issuing Body'),
              onChanged: (_) => _updateData(),
            ),
            const SizedBox(height: 8),
            GestureDetector(
              onTap: () async {
                final date = await pickDate(context, _dateCtrl.text);
                if (date != null) {
                  setState(() {
                    _dateCtrl.text = date;
                    _updateData();
                  });
                }
              },
              child: AbsorbPointer(
                child: TextField(
                  controller: _dateCtrl,
                  textAlign: TextAlign.left,
                  textDirection: ui.TextDirection.ltr,
                  decoration: const InputDecoration(
                    labelText: 'Date',
                    suffixIcon: Icon(Icons.calendar_today),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Future<String?> pickDate(BuildContext context, String? initialDate) async {
  DateTime initial = DateTime.now();
  if (initialDate != null && initialDate.isNotEmpty) {
    try {
      initial = DateFormat('MMM yyyy').parse(initialDate);
    } catch (_) {}
  }
  final picked = await showDatePicker(
    context: context,
    initialDate: initial,
    firstDate: DateTime(1970),
    lastDate: DateTime.now(),
    initialDatePickerMode: DatePickerMode.year,
  );
  if (picked != null) {
    return DateFormat('MMM yyyy').format(picked);
  }
  return null;
}
