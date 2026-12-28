import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';

import '../../models/syllabus/syllabus_config.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../services/authenticated_http.dart';
import '../../utils/constants.dart';
import 'syllabus_preview_screen.dart';

class SyllabusWizardScreen extends StatefulWidget {
  const SyllabusWizardScreen({super.key});

  @override
  State<SyllabusWizardScreen> createState() => _SyllabusWizardScreenState();
}

class _SyllabusWizardScreenState extends State<SyllabusWizardScreen> {
  final SyllabusService _syllabusService = SyllabusService();
  final ImagePicker _picker = ImagePicker();

  int _currentStep = 0; // 0: Exam & Level, 1: Subject & Timeline, 2: Preferences & Generate

  // Step 1 State
  String _selectedExam = 'JAMB';
  String _selectedLevel = 'Senior Secondary';

  final List<String> _levelOptions = [
    'Junior Secondary',
    'Senior Secondary',
    'Undergraduate',
    'Postgraduate / Professional',
  ];

  // Step 2 State
  final _subjectCtrl = TextEditingController();
  DateTime? _targetExamDate;
  bool _noTargetDate = false;
  double _weeklyHours = 6;

  final List<String> _popularSubjects = [
    'Mathematics',
    'Physics',
    'Chemistry',
    'Biology',
    'English Language',
    'Economics',
    'Government',
    'Literature in English',
    'Commerce',
    'Financial Accounting',
  ];

  // Step 3 State
  final _additionalNotesCtrl = TextEditingController();
  File? _attachedImage;
  String? _documentText;
  bool _isExtractingOcr = false;

  // Generation State
  bool _isGenerating = false;
  String? _errorMessage;
  int _currentTipIndex = 0;
  Timer? _tipTimer;

  final List<String> _generationTips = [
    'Analyzing official exam historical question weightings...',
    'Organizing topics into progressive difficulty modules...',
    'Attaching learning objectives and revision checkpoints...',
    'Tagging high-yield topics frequently tested in past papers...',
    'Calibrating study pace according to your weekly availability...',
  ];

  @override
  void initState() {
    super.initState();
    // Default target date to 6 weeks from today
    _targetExamDate = DateTime.now().add(const Duration(days: 42));
  }

  @override
  void dispose() {
    _tipTimer?.cancel();
    _subjectCtrl.dispose();
    _additionalNotesCtrl.dispose();
    super.dispose();
  }

  void _startTipTimer() {
    _currentTipIndex = 0;
    _tipTimer?.cancel();
    _tipTimer = Timer.periodic(const Duration(milliseconds: 2400), (_) {
      if (mounted) {
        setState(() {
          _currentTipIndex = (_currentTipIndex + 1) % _generationTips.length;
        });
      }
    });
  }

  void _stopTipTimer() {
    _tipTimer?.cancel();
    _tipTimer = null;
  }

  Future<void> _pickImage(ImageSource source) async {
    try {
      final picked = await _picker.pickImage(
        source: source,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 85,
      );

      if (picked != null) {
        setState(() {
          _attachedImage = File(picked.path);
          _isExtractingOcr = true;
          _errorMessage = null;
        });

        // Run background OCR extraction
        await _extractTextFromImage(File(picked.path));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to pick image: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isExtractingOcr = false);
      }
    }
  }

  Future<void> _extractTextFromImage(File imageFile) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      // 1. Upload to Firebase Storage
      final storageRef = FirebaseStorage.instance
          .ref()
          .child('users/$uid/syllabus_uploads/doc_${DateTime.now().millisecondsSinceEpoch}.jpg');

      final uploadTask = await storageRef.putFile(
        imageFile,
        SettableMetadata(contentType: 'image/jpeg'),
      );
      final downloadUrl = await uploadTask.ref.getDownloadURL();

      // 2. Call OCR function
      final ocrEndpoint = '${Constants.functionsBaseUrl}${Constants.processImageForOcrEndpoint}';
      final response = await AuthenticatedHttp.postJson(
        Uri.parse(ocrEndpoint),
        {
          'uid': uid,
          'image_url': downloadUrl,
        },
        timeout: const Duration(seconds: 45),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final text = data['text'] as String?;
        if (text != null && text.trim().isNotEmpty) {
          setState(() {
            _documentText = text.trim();
          });
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Scheme of work content extracted successfully!'),
                backgroundColor: Colors.green,
              ),
            );
          }
        }
      }
    } catch (e) {
      debugPrint('[SyllabusWizard] OCR extraction failed: $e');
      // Non-fatal: wizard continues gracefully
    }
  }

  Future<void> _generateSyllabus() async {
    final subject = _subjectCtrl.text.trim();
    if (subject.isEmpty) {
      setState(() {
        _currentStep = 1;
        _errorMessage = 'Please enter or select a subject to continue';
      });
      return;
    }

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to generate a syllabus')),
      );
      return;
    }

    setState(() {
      _isGenerating = true;
      _errorMessage = null;
    });
    _startTipTimer();

    try {
      final generatedSyllabus = await _syllabusService.generateSyllabusFromAI(
        userId: user.uid,
        examType: _selectedExam,
        level: _selectedLevel,
        subject: subject,
        targetExamDate: _noTargetDate ? null : _targetExamDate,
        weeklyHours: _weeklyHours.round(),
        additionalNotes: _additionalNotesCtrl.text.trim(),
        documentText: _documentText ?? '',
      );

      _stopTipTimer();
      if (!mounted) return;

      setState(() => _isGenerating = false);

      // Navigate to Preview Screen
      final result = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
          builder: (_) => SyllabusPreviewScreen(initialSyllabus: generatedSyllabus),
        ),
      );

      // If user saved and started learning journey from preview, pop wizard
      if (result == true && mounted) {
        Navigator.pop(context, true);
      }
    } catch (e) {
      _stopTipTimer();
      debugPrint('[SyllabusWizard] Error generating syllabus: $e');
      if (mounted) {
        setState(() {
          _isGenerating = false;
          _errorMessage = 'Could not generate syllabus. Please check your connection and try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return StreamBuilder<SyllabusConfig>(
      stream: _syllabusService.streamAdminConfig(),
      builder: (context, configSnap) {
        final config = configSnap.data ?? SyllabusConfig.defaultConfig();
        final supportedExams = config.supportedExams.isNotEmpty
            ? config.supportedExams
            : ['JAMB', 'WAEC', 'NECO', 'POST-UTME', 'GCE', 'IGCSE', 'SAT', 'University / Custom'];

        if (!supportedExams.contains(_selectedExam)) {
          _selectedExam = supportedExams.first;
        }

        return Scaffold(
          backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
          appBar: AppBar(
            elevation: 0,
            backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
            leading: IconButton(
              icon: const Icon(Icons.arrow_back),
              onPressed: _isGenerating ? null : () => Navigator.pop(context),
            ),
            title: const Text(
              'Syllabus Generator',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
          ),
          body: _isGenerating
              ? _buildGeneratingState(isDark)
              : SafeArea(
                  child: Column(
                    children: [
                      _buildStepProgressIndicator(isDark),
                      if (_errorMessage != null) _buildErrorBanner(),
                      Expanded(
                        child: SingleChildScrollView(
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                          child: _buildStepContent(supportedExams, config, isDark),
                        ),
                      ),
                      _buildBottomNavButtons(isDark),
                    ],
                  ),
                ),
        );
      },
    );
  }

  // ========================== PROGRESS STEPPER ==========================

  Widget _buildStepProgressIndicator(bool isDark) {
    final stepLabels = ['Target Exam', 'Subject & Date', 'Preferences'];
    return Container(
      color: isDark ? const Color(0xFF1E293B) : Colors.white,
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      child: Column(
        children: [
          Row(
            children: List.generate(3, (index) {
              final isDone = index < _currentStep;
              final isCurrent = index == _currentStep;
              return Expanded(
                child: Row(
                  children: [
                    Expanded(
                      child: Container(
                        height: 4,
                        decoration: BoxDecoration(
                          color: isDone || isCurrent
                              ? AppColors.primaryBlue
                              : (isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0)),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    if (index < 2) const SizedBox(width: 6),
                  ],
                ),
              );
            }),
          ),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Step ${_currentStep + 1} of 3: ${stepLabels[_currentStep]}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.primaryBlue,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner() {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 12, 20, 0),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.red.shade50,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.red.shade200),
      ),
      child: Row(
        children: [
          Icon(Icons.error_outline, color: Colors.red.shade700, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              _errorMessage!,
              style: TextStyle(color: Colors.red.shade800, fontSize: 13),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.close, size: 16),
            color: Colors.red.shade700,
            onPressed: () => setState(() => _errorMessage = null),
          ),
        ],
      ),
    );
  }

  // ========================== STEP CONTENT ROUTER ==========================

  Widget _buildStepContent(List<String> supportedExams, SyllabusConfig config, bool isDark) {
    switch (_currentStep) {
      case 0:
        return _buildStep1ExamAndLevel(supportedExams, isDark);
      case 1:
        return _buildStep2SubjectAndTimeline(isDark);
      case 2:
      default:
        return _buildStep3Preferences(config, isDark);
    }
  }

  // ========================== STEP 1: EXAM & LEVEL ==========================

  Widget _buildStep1ExamAndLevel(List<String> supportedExams, bool isDark) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'What are you preparing for?',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        Text(
          'Select the official exam standard to align the syllabus with its test patterns.',
          style: TextStyle(
            fontSize: 13,
            color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
          ),
        ),
        const SizedBox(height: 20),

        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: supportedExams.map((exam) {
            final isSelected = _selectedExam == exam;
            return ChoiceChip(
              label: Text(
                exam,
                style: TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                  color: isSelected ? Colors.white : (isDark ? Colors.white70 : const Color(0xFF334155)),
                ),
              ),
              selected: isSelected,
              selectedColor: AppColors.primaryBlue,
              backgroundColor: isDark ? const Color(0xFF1E293B) : Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: BorderSide(
                  color: isSelected ? AppColors.primaryBlue : const Color(0xFFCBD5E1),
                ),
              ),
              onSelected: (val) {
                if (val) setState(() => _selectedExam = exam);
              },
            );
          }).toList(),
        ),
        const SizedBox(height: 28),

        const Text(
          'Academic Level',
          style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1E293B) : Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: const Color(0xFFCBD5E1)),
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              isExpanded: true,
              value: _selectedLevel,
              items: _levelOptions.map((lvl) {
                return DropdownMenuItem(value: lvl, child: Text(lvl));
              }).toList(),
              onChanged: (val) {
                if (val != null) setState(() => _selectedLevel = val);
              },
            ),
          ),
        ),
      ],
    );
  }

  // ========================== STEP 2: SUBJECT & TIMELINE ==========================

  Widget _buildStep2SubjectAndTimeline(bool isDark) {
    final remainingDays = _targetExamDate?.difference(DateTime.now()).inDays;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Which subject are you studying?',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        Text(
          'Enter the exact course or select from popular examination subjects.',
          style: TextStyle(
            fontSize: 13,
            color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
          ),
        ),
        const SizedBox(height: 16),

        TextField(
          controller: _subjectCtrl,
          decoration: InputDecoration(
            hintText: 'e.g. Mathematics, Chemistry, Corporate Law...',
            prefixIcon: const Icon(Icons.school_outlined, color: AppColors.primaryBlue),
            filled: true,
            fillColor: isDark ? const Color(0xFF1E293B) : Colors.white,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
            ),
          ),
          onChanged: (_) => setState(() => _errorMessage = null),
        ),
        const SizedBox(height: 12),

        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: _popularSubjects.map((s) {
            return ActionChip(
              label: Text(s, style: const TextStyle(fontSize: 12)),
              backgroundColor: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
              onPressed: () {
                setState(() {
                  _subjectCtrl.text = s;
                  _errorMessage = null;
                });
              },
            );
          }).toList(),
        ),
        const SizedBox(height: 28),

        // Target Date Picker
        const Text(
          'Target Examination Date',
          style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        InkWell(
          onTap: _noTargetDate
              ? null
              : () async {
                  final now = DateTime.now();
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: _targetExamDate ?? now.add(const Duration(days: 30)),
                    firstDate: now,
                    lastDate: now.add(const Duration(days: 730)),
                  );
                  if (picked != null) {
                    setState(() => _targetExamDate = picked);
                  }
                },
          borderRadius: BorderRadius.circular(10),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF1E293B) : Colors.white,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFCBD5E1)),
            ),
            child: Row(
              children: [
                const Icon(Icons.calendar_month_rounded, color: AppColors.primaryBlue),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    _noTargetDate
                        ? 'Self-Paced / No Specific Date'
                        : (_targetExamDate != null
                            ? '${DateFormat.yMMMd().format(_targetExamDate!)}${remainingDays != null ? ' ($remainingDays days left)' : ''}'
                            : 'Select Target Exam Date'),
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: _noTargetDate ? Colors.grey : (isDark ? Colors.white : const Color(0xFF1E293B)),
                    ),
                  ),
                ),
                if (!_noTargetDate)
                  const Icon(Icons.edit_calendar_outlined, size: 18, color: Color(0xFF64748B)),
              ],
            ),
          ),
        ),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('I do not have a fixed exam date (Self-paced study)', style: TextStyle(fontSize: 12)),
          value: _noTargetDate,
          activeColor: AppColors.primaryBlue,
          onChanged: (val) => setState(() => _noTargetDate = val ?? false),
        ),
        const SizedBox(height: 20),

        // Weekly Study Availability Slider
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'Weekly Study Availability',
              style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
            ),
            Text(
              '${_weeklyHours.round()} hrs/week',
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.primaryBlue),
            ),
          ],
        ),
        Slider(
          value: _weeklyHours,
          min: 2,
          max: 20,
          divisions: 18,
          activeColor: AppColors.primaryBlue,
          onChanged: (val) => setState(() => _weeklyHours = val),
        ),
        Text(
          '~${((_weeklyHours * 60) / 5).round()} mins/day across 5 study days per week.',
          style: TextStyle(fontSize: 12, color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
        ),
      ],
    );
  }

  // ========================== STEP 3: PREFERENCES & UPLOAD ==========================

  Widget _buildStep3Preferences(SyllabusConfig config, bool isDark) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Study Focus & Preferences',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 6),
        Text(
          'Optionally give AI instructions on your weak areas or attach your school syllabus.',
          style: TextStyle(
            fontSize: 13,
            color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
          ),
        ),
        const SizedBox(height: 20),

        const Text(
          'Target Focus / Areas You Struggle With (Optional)',
          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        TextField(
          controller: _additionalNotesCtrl,
          maxLines: 3,
          decoration: InputDecoration(
            hintText: 'e.g. I need extra emphasis on Calculus and Vectors. Make sure to cover WAEC section B questions...',
            filled: true,
            fillColor: isDark ? const Color(0xFF1E293B) : Colors.white,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
            ),
          ),
        ),
        const SizedBox(height: 24),

        // Optional Scheme of Work upload
        if (config.enableDocumentOcr) ...[
          const Text(
            'School Scheme of Work / Syllabus Handout (Optional)',
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            'Snap a photo of your school scheme of work and our AI will align the syllabus with it.',
            style: TextStyle(fontSize: 12, color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
          ),
          const SizedBox(height: 10),
          if (_attachedImage == null)
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _pickImage(ImageSource.camera),
                    icon: const Icon(Icons.camera_alt_outlined),
                    label: const Text('Snap Photo'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _pickImage(ImageSource.gallery),
                    icon: const Icon(Icons.photo_library_outlined),
                    label: const Text('Upload Image'),
                  ),
                ),
              ],
            )
          else
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1E293B) : Colors.white,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: Colors.green.shade400),
              ),
              child: Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(6),
                    child: Image.file(_attachedImage!, width: 44, height: 44, fit: BoxFit.cover),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Syllabus Document Attached', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                        Text(
                          _isExtractingOcr
                              ? 'Extracting curriculum text...'
                              : (_documentText != null ? 'Text extracted successfully' : 'Attached'),
                          style: TextStyle(fontSize: 12, color: _isExtractingOcr ? Color(0xFF005A9C) : Colors.green),
                        ),
                      ],
                    ),
                  ),
                  if (_isExtractingOcr)
                    const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                  else
                    IconButton(
                      icon: const Icon(Icons.delete_outline, color: Colors.red),
                      onPressed: () {
                        setState(() {
                          _attachedImage = null;
                          _documentText = null;
                        });
                      },
                    ),
                ],
              ),
            ),
        ],
      ],
    );
  }

  // ========================== BOTTOM ACTION BUTTONS ==========================

  Widget _buildBottomNavButtons(bool isDark) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : Colors.white,
        border: Border(top: BorderSide(color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0))),
      ),
      child: Row(
        children: [
          if (_currentStep > 0)
            OutlinedButton(
              onPressed: () => setState(() => _currentStep--),
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              ),
              child: const Text('Back'),
            ),
          const Spacer(),
          ElevatedButton(
            onPressed: () {
              if (_currentStep < 2) {
                if (_currentStep == 1 && _subjectCtrl.text.trim().isEmpty) {
                  setState(() => _errorMessage = 'Please enter a subject to continue');
                  return;
                }
                setState(() {
                  _errorMessage = null;
                  _currentStep++;
                });
              } else {
                _generateSyllabus();
              }
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.primaryBlue,
              padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            child: Text(
              _currentStep == 2 ? 'Generate AI Syllabus' : 'Next Step',
              style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }

  // ========================== GENERATION STATE WITH TIPS ==========================

  Widget _buildGeneratingState(bool isDark) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: AppColors.primaryBlue.withAlpha(25),
                shape: BoxShape.circle,
              ),
              child: const SizedBox(
                width: 48,
                height: 48,
                child: CircularProgressIndicator(
                  strokeWidth: 3.5,
                  valueColor: AlwaysStoppedAnimation<Color>(AppColors.primaryBlue),
                ),
              ),
            ),
            const SizedBox(height: 28),
            Text(
              'Crafting Your $_selectedExam Curriculum...',
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 400),
              child: Text(
                _generationTips[_currentTipIndex],
                key: ValueKey<int>(_currentTipIndex),
                style: TextStyle(
                  fontSize: 14,
                  color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                  fontStyle: FontStyle.italic,
                  height: 1.4,
                ),
                textAlign: TextAlign.center,
              ),
            ),
            const SizedBox(height: 32),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.bolt, color: Color(0xFF005A9C), size: 18),
                  const SizedBox(width: 8),
                  Text(
                    'Subject: ${_subjectCtrl.text.trim()} • ${_weeklyHours.round()} hrs/week',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
