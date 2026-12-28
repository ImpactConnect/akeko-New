import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import 'tutor_response_parser.dart';

class TutorLaunchResult {
  final String mode; // 'free_topic' | 'upload_note' | 'voice'
  final String subject;
  final String topic;
  final String level;
  final String educationLevel;
  final String language;
  final String diagramMode; // 'auto_inline' | 'text_only'
  final String voice; // 'female_01' | 'male_01'
  final String? noteText;
  final String? fileName;
  final String? fileUrl;

  const TutorLaunchResult({
    required this.mode,
    required this.subject,
    required this.topic,
    required this.level,
    required this.educationLevel,
    required this.language,
    required this.diagramMode,
    required this.voice,
    this.noteText,
    this.fileName,
    this.fileUrl,
  });
}

/// Unified, full-width, keyboard-aware mobile bottom sheet for launching
/// Open Tutor, Note & PDF Lab (Camera / Gallery / File), and Voice Tutor.
class TutorLaunchSheet extends StatefulWidget {
  final String mode; // 'free_topic' | 'upload_note' | 'voice'
  final String? initialSubject;
  final String? initialTopic;
  final String initialLanguage;
  final SyllabusService service;

  const TutorLaunchSheet({
    super.key,
    required this.mode,
    required this.service,
    this.initialSubject,
    this.initialTopic,
    this.initialLanguage = 'en',
  });

  static Future<TutorLaunchResult?> show(
    BuildContext context, {
    required String mode,
    required SyllabusService service,
    String? initialSubject,
    String? initialTopic,
    String initialLanguage = 'en',
  }) {
    return showModalBottomSheet<TutorLaunchResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkDialogBg
          : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => TutorLaunchSheet(
        mode: mode,
        service: service,
        initialSubject: initialSubject,
        initialTopic: initialTopic,
        initialLanguage: initialLanguage,
      ),
    );
  }

  @override
  State<TutorLaunchSheet> createState() => _TutorLaunchSheetState();
}

class _TutorLaunchSheetState extends State<TutorLaunchSheet> {
  static const int _maxStudyDocBytes = 5 * 1024 * 1024;
  static const List<String> _fallbackSubjects = [
    'Mathematics',
    'English Language',
    'Physics',
    'Chemistry',
    'Biology',
    'Economics',
    'Government',
    'Literature in English',
  ];

  final _topicController = TextEditingController();
  final _customSubjectController = TextEditingController();
  final _noteController = TextEditingController();

  List<String> _subjects = List<String>.from(_fallbackSubjects);
  String _selectedSubject = 'Mathematics';
  bool _useCustomSubject = false;
  String _studentLevel = 'Senior Secondary';
  String _educationLevel = 'secondary';
  String _language = 'en';
  String _voice = 'female_01';
  bool _includeDiagrams = true;
  bool _isProUnlimited = false;
  int _diagramCreditCost = 3;
  int _proDailyLimit = 8;
  int _proUsedToday = 0;

  bool _extractingDoc = false;
  String? _uploadedFileName;
  String? _uploadedFileUrl;
  String? _docError;

  @override
  void initState() {
    super.initState();
    _language = widget.initialLanguage;
    if (widget.initialTopic != null && widget.initialTopic!.isNotEmpty) {
      _topicController.text = widget.initialTopic!;
    }
    _hydrateProfileAndPricing();
  }

  @override
  void dispose() {
    _topicController.dispose();
    _customSubjectController.dispose();
    _noteController.dispose();
    super.dispose();
  }

  Future<void> _hydrateProfileAndPricing() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    try {
      final results = await Future.wait([
        FirebaseFirestore.instance.collection('users').doc(uid).get(),
        widget.service.fetchVisualPricingAndUsage(uid),
      ]);

      final profileSnap = results[0] as DocumentSnapshot<Map<String, dynamic>>;
      final pricing = results[1] as Map<String, dynamic>;
      final profile = profileSnap.data() ?? const <String, dynamic>{};

      final userSubjects = <String>[];
      final rawSubjects =
          profile['currentSubjects'] ?? profile['currentCourses'];
      if (rawSubjects is List) {
        for (final item in rawSubjects) {
          final s = item.toString().trim();
          if (s.isNotEmpty && !userSubjects.contains(s)) {
            userSubjects.add(s);
          }
        }
      }

      final merged = <String>[
        ...userSubjects,
        ..._fallbackSubjects.where((s) => !userSubjects.contains(s)),
      ];

      final edLevel = (profile['educationLevel'] ?? 'secondary').toString();
      final cls =
          (profile['currentClass'] ?? profile['currentLevel'] ?? '').toString();
      final stream =
          (profile['academicStream'] ?? profile['discipline'] ?? '').toString();
      final computedLevel = [cls, stream]
          .where((e) => e.trim().isNotEmpty)
          .join(' • ');

      final prefsMap = profile['tutorPreferences'];
      final savedDiagramMode = prefsMap is Map
          ? prefsMap['diagramMode']?.toString()
          : null;
      final savedVoice = profile['preferred_voice']?.toString();

      if (!mounted) return;
      setState(() {
        _subjects = merged;
        if (widget.initialSubject != null &&
            widget.initialSubject!.trim().isNotEmpty) {
          final initSubj = widget.initialSubject!.trim();
          if (merged.contains(initSubj)) {
            _selectedSubject = initSubj;
          } else {
            _useCustomSubject = true;
            _customSubjectController.text = initSubj;
          }
        } else if (merged.isNotEmpty) {
          _selectedSubject = merged.first;
        }
        _educationLevel = edLevel;
        if (computedLevel.isNotEmpty) _studentLevel = computedLevel;
        if (savedDiagramMode != null) {
          _includeDiagrams =
              savedDiagramMode != 'off' && savedDiagramMode != 'text_only';
        }
        if (savedVoice == 'male_01' || savedVoice == 'female_01') {
          _voice = savedVoice!;
        }
        _isProUnlimited = pricing['isUnlimited'] == true;
        _diagramCreditCost = (pricing['creditCost'] as num?)?.toInt() ?? 3;
        _proDailyLimit = (pricing['proDailyLimit'] as num?)?.toInt() ?? 8;
        _proUsedToday = (pricing['usedToday'] as num?)?.toInt() ?? 0;
      });
    } catch (e) {
      debugPrint('[TutorLaunchSheet] Profile hydration failed: $e');
    }
  }

  Future<void> _pickImage(ImageSource source) async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: source,
        imageQuality: 85,
        maxWidth: 2048,
      );
      if (picked == null) return;
      final file = File(picked.path);
      final size = await file.length();
      await _uploadAndExtractFile(
        file: file,
        fileName: picked.name,
        ext: picked.name.split('.').last.toLowerCase(),
        size: size,
      );
    } catch (e) {
      if (mounted) {
        setState(() => _docError = 'Could not capture image: $e');
      }
    }
  }

  Future<void> _pickDocument() async {
    try {
      final res = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['pdf', 'docx', 'txt', 'md', 'png', 'jpg', 'jpeg'],
      );
      if (res == null || res.files.isEmpty) return;
      final picked = res.files.first;
      if (picked.path == null) return;
      final file = File(picked.path!);
      await _uploadAndExtractFile(
        file: file,
        fileName: picked.name,
        ext: (picked.extension ?? '').toLowerCase(),
        size: picked.size,
      );
    } catch (e) {
      if (mounted) {
        setState(() => _docError = 'Could not select document: $e');
      }
    }
  }

  Future<void> _uploadAndExtractFile({
    required File file,
    required String fileName,
    required String ext,
    required int size,
  }) async {
    if (size > _maxStudyDocBytes) {
      final mb = (size / (1024 * 1024)).toStringAsFixed(1);
      setState(() {
        _docError = 'File is $mb MB. Maximum supported size is 5 MB.';
      });
      return;
    }

    setState(() {
      _extractingDoc = true;
      _docError = null;
    });

    try {
      if (ext == 'txt' || ext == 'md') {
        final rawText = (await file.readAsString()).trim();
        if (rawText.isEmpty) {
          throw Exception('This text file is empty.');
        }
        if (!mounted) return;
        setState(() {
          _uploadedFileName = fileName;
          _uploadedFileUrl = null;
          _noteController.text =
              rawText.length > 14000 ? rawText.substring(0, 14000) : rawText;
          if (_topicController.text.trim().isEmpty) {
            _topicController.text =
                fileName.replaceAll(RegExp(r'\.[^.]+$'), '');
          }
        });
        return;
      }

      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) throw Exception('Please sign in first.');

      final safeName =
          '${DateTime.now().millisecondsSinceEpoch}_${fileName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_')}';
      final storagePath =
          'users/$uid/tutor_sessions/note_${DateTime.now().millisecondsSinceEpoch}/$safeName';
      final ref = FirebaseStorage.instance.ref(storagePath);
      await ref.putFile(file);
      final fileUrl = await ref.getDownloadURL();

      final extracted = await widget.service.extractStudyDocumentText(
        fileUrl: fileUrl,
        storagePath: storagePath,
        fileName: fileName,
        fileType: ext,
        fileSize: size,
      );
      final text = (extracted['extractedText'] ?? '').toString().trim();
      if (!mounted) return;
      setState(() {
        _uploadedFileName = fileName;
        _uploadedFileUrl = fileUrl;
        _noteController.text =
            text.length > 14000 ? text.substring(0, 14000) : text;
        if (_topicController.text.trim().isEmpty) {
          _topicController.text = fileName.replaceAll(RegExp(r'\.[^.]+$'), '');
        }
      });
    } catch (e) {
      if (mounted) {
        setState(() => _docError = TutorResponseParser.cleanErrorMessage('$e'));
      }
    } finally {
      if (mounted) setState(() => _extractingDoc = false);
    }
  }

  void _submit() {
    final subject = _useCustomSubject
        ? _customSubjectController.text.trim()
        : _selectedSubject.trim();
    if (subject.isEmpty) {
      setState(() => _docError = 'Please choose or enter a subject.');
      return;
    }

    var topic = _topicController.text.trim();
    if (widget.mode == 'free_topic' && topic.isEmpty) {
      setState(() => _docError = 'Please enter a topic to study.');
      return;
    }
    if (widget.mode == 'upload_note' && _noteController.text.trim().isEmpty) {
      setState(() {
        _docError = 'Upload a photo/document or paste your study notes first.';
      });
      return;
    }
    if (topic.isEmpty) {
      topic = widget.mode == 'voice'
          ? '$subject Voice Session'
          : (_uploadedFileName ?? '$subject Notes');
    }

    final diagramMode = _includeDiagrams ? 'auto_inline' : 'text_only';
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid != null && widget.mode != 'voice') {
      widget.service.saveDiagramModePreference(
        uid,
        _includeDiagrams ? 'auto_expand' : 'off',
      );
    }

    Navigator.pop(
      context,
      TutorLaunchResult(
        mode: widget.mode,
        subject: subject,
        topic: topic,
        level: _studentLevel,
        educationLevel: _educationLevel,
        language: _language,
        diagramMode: diagramMode,
        voice: _voice,
        noteText: widget.mode == 'upload_note'
            ? _noteController.text.trim()
            : null,
        fileName: _uploadedFileName,
        fileUrl: _uploadedFileUrl,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final surfaceAlt = isDark ? AppColors.darkSurface : AppColors.lightCanvas;

    final title = widget.mode == 'upload_note'
        ? 'Note & PDF Lab'
        : widget.mode == 'voice'
            ? 'Start Live Voice Tutor'
            : 'Start Open Tutor Session';

    final ctaLabel = widget.mode == 'upload_note'
        ? 'Summarize & Start Tutor'
        : widget.mode == 'voice'
            ? 'Connect Voice Tutor'
            : 'Build Outline & Start';

    final proRemaining = (_proDailyLimit - _proUsedToday).clamp(0, _proDailyLimit);
    final diagramSubtitle = _isProUnlimited
        ? 'Included in Pro ($proRemaining/$_proDailyLimit free today)'
        : '$_diagramCreditCost AI Credits per new diagram';

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(title, style: AppTextStyles.heading2(context)),
            const SizedBox(height: 4),
            Text(
              'Tailored to $_studentLevel',
              style: AppTextStyles.caption(context),
            ),
            const SizedBox(height: 16),

            // Subject selector
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Subject / Course',
                  style: AppTextStyles.caption(context).copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                TextButton(
                  onPressed: () =>
                      setState(() => _useCustomSubject = !_useCustomSubject),
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: EdgeInsets.zero,
                  ),
                  child: Text(
                    _useCustomSubject ? 'Choose from list' : '+ Custom subject',
                    style: TextStyle(fontSize: 12.5, color: accent),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            if (_useCustomSubject)
              TextField(
                controller: _customSubjectController,
                decoration: const InputDecoration(
                  hintText: 'e.g. Organic Chemistry, Further Maths',
                  border: OutlineInputBorder(),
                ),
              )
            else
              DropdownButtonFormField<String>(
                initialValue: _subjects.contains(_selectedSubject)
                    ? _selectedSubject
                    : _subjects.first,
                isExpanded: true,
                decoration: const InputDecoration(
                  border: OutlineInputBorder(),
                  contentPadding:
                      EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                ),
                items: _subjects
                    .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setState(() => _selectedSubject = v);
                },
              ),

            const SizedBox(height: 14),

            // Topic input
            Text(
              widget.mode == 'free_topic'
                  ? 'Topic to Study *'
                  : 'Topic / Focus Title (Optional)',
              style: AppTextStyles.caption(context).copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            TextField(
              controller: _topicController,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                hintText: widget.mode == 'voice'
                    ? 'e.g. Projectile Motion or leave blank for general chat'
                    : 'e.g. Quadratic Equations, Electrolysis, Cell Division',
                border: const OutlineInputBorder(),
              ),
            ),

            const SizedBox(height: 14),

            // Language picker
            Text(
              'Tutor Language',
              style: AppTextStyles.caption(context).copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: kTutorLanguages.map((lang) {
                final selected = _language == lang.code;
                return ChoiceChip(
                  label: Text(lang.label),
                  selected: selected,
                  onSelected: (_) => setState(() => _language = lang.code),
                );
              }).toList(),
            ),

            // Voice persona selector (Voice mode only)
            if (widget.mode == 'voice') ...[
              const SizedBox(height: 14),
              Text(
                'Voice Persona',
                style: AppTextStyles.caption(context).copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(
                    value: 'female_01',
                    label: Text('Female Tutor'),
                    icon: Icon(Icons.record_voice_over_outlined, size: 16),
                  ),
                  ButtonSegment(
                    value: 'male_01',
                    label: Text('Male Tutor'),
                    icon: Icon(Icons.mic_none_rounded, size: 16),
                  ),
                ],
                selected: {_voice},
                onSelectionChanged: (set) {
                  if (set.isNotEmpty) setState(() => _voice = set.first);
                },
              ),
            ],

            // Note upload source bar + extracted text (Note mode only)
            if (widget.mode == 'upload_note') ...[
              const SizedBox(height: 16),
              Text(
                'Add Study Material (Max 5 MB)',
                style: AppTextStyles.caption(context).copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _extractingDoc
                          ? null
                          : () => _pickImage(ImageSource.camera),
                      icon: const Icon(Icons.camera_alt_outlined, size: 17),
                      label: const Text('Camera'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _extractingDoc
                          ? null
                          : () => _pickImage(ImageSource.gallery),
                      icon: const Icon(Icons.photo_outlined, size: 17),
                      label: const Text('Photo'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _extractingDoc ? null : _pickDocument,
                      icon: const Icon(Icons.description_outlined, size: 17),
                      label: const Text('File'),
                    ),
                  ),
                ],
              ),
              if (_extractingDoc) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: accent,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Text(
                      'Extracting text from your study material...',
                      style: AppTextStyles.caption(context),
                    ),
                  ],
                ),
              ] else if (_uploadedFileName != null) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.check_circle_outline, size: 16, color: accent),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Loaded: $_uploadedFileName',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTextStyles.caption(context).copyWith(
                            color: accent,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 10),
              TextField(
                controller: _noteController,
                minLines: 4,
                maxLines: 6,
                decoration: const InputDecoration(
                  hintText:
                      'Paste your class notes here, or upload a photo/PDF above...',
                  border: OutlineInputBorder(),
                ),
              ),
            ],

            // Diagram toggle (Open Tutor & Note Lab modes)
            if (widget.mode != 'voice') ...[
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: surfaceAlt,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  border: Border.all(color: borderColor),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.auto_awesome_mosaic_outlined,
                      size: 20,
                      color: accent,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Include Textbook Diagrams',
                            style: AppTextStyles.body(context).copyWith(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          Text(
                            diagramSubtitle,
                            style: AppTextStyles.caption(context).copyWith(
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Switch.adaptive(
                      value: _includeDiagrams,
                      onChanged: (v) => setState(() => _includeDiagrams = v),
                    ),
                  ],
                ),
              ),
            ],

            if (_docError != null) ...[
              const SizedBox(height: 10),
              Text(
                _docError!,
                style: AppTextStyles.caption(context).copyWith(
                  color: isDark ? AppColors.errorRedDark : AppColors.errorRed,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],

            const SizedBox(height: 18),
            FilledButton(
              onPressed: _extractingDoc ? null : _submit,
              style: FilledButton.styleFrom(
                backgroundColor: accent,
                foregroundColor:
                    isDark ? AppColors.darkAccentOnFill : Colors.white,
                minimumSize: const Size(double.infinity, 48),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
              ),
              child: Text(
                ctaLabel,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
