import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../screens/tutoring/guided_tutor_session_screen.dart';
import '../../screens/tutoring/voice_tutor_page.dart';
import '../../services/syllabus_service.dart';

/// Mobile AI Tutor Command Center section:
/// 1) Daily-cached AI Progress Coach + Live Streak & Study Goals stats
/// 2) 4-Mode Study Session Launcher (From Syllabus, Open Tutor, Upload Note, Voice Mode)
class TutorCommandHubSection extends StatefulWidget {
  const TutorCommandHubSection({super.key});

  @override
  State<TutorCommandHubSection> createState() => _TutorCommandHubSectionState();
}

class _TutorCommandHubSectionState extends State<TutorCommandHubSection> {
  final SyllabusService _service = SyllabusService();
  Map<String, dynamic>? _coach;
  Map<String, dynamic>? _stats;
  bool _loadingCoach = true;
  bool _launching = false;

  @override
  void initState() {
    super.initState();
    _loadCoach();
  }

  Future<void> _loadCoach({bool forceRefresh = false}) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      if (mounted) setState(() => _loadingCoach = false);
      return;
    }
    setState(() => _loadingCoach = true);
    try {
      final res = await _service.fetchTutorProgressCoach(forceRefresh: forceRefresh);
      if (mounted) {
        setState(() {
          _coach = res['coach'] is Map ? Map<String, dynamic>.from(res['coach'] as Map) : null;
          _stats = res['stats'] is Map ? Map<String, dynamic>.from(res['stats'] as Map) : null;
        });
      }
    } catch (_) {
      // Silent graceful fallback
    } finally {
      if (mounted) setState(() => _loadingCoach = false);
    }
  }

  Future<void> _openModeDialog(String mode) async {
    final subjectCtrl = TextEditingController(text: 'Physics');
    final topicCtrl = TextEditingController();
    final noteCtrl = TextEditingController();

    final uid = FirebaseAuth.instance.currentUser?.uid;
    String studentLevel = 'Secondary';
    List<String> studentSubjects = [];
    if (uid != null) {
      try {
        final snap = await FirebaseFirestore.instance.collection('users').doc(uid).get();
        final d = snap.data() ?? {};
        final subjs = (d['currentSubjects'] as List<dynamic>?) ??
            (d['currentCourses'] as List<dynamic>?) ??
            const [];
        studentSubjects = subjs.map((s) => s.toString().trim()).where((s) => s.isNotEmpty).toList();
        if (studentSubjects.isNotEmpty) subjectCtrl.text = studentSubjects.first;
        final ed = (d['educationLevel'] ?? 'Secondary').toString();
        studentLevel = ed == 'Undergraduate'
            ? '${d['currentLevel'] ?? 'Undergraduate'} · ${d['discipline'] ?? ''}'
            : '${d['currentClass'] ?? 'Secondary'} ${d['academicStream'] ?? ''}'.trim();
      } catch (_) {}
    }

    final fallbackSubjects = [
      'Mathematics',
      'English Language',
      'Physics',
      'Chemistry',
      'Biology',
      'Economics',
    ];
    final combinedSubjects = <String>{...studentSubjects, ...fallbackSubjects}.toList();
    String selectedOption = combinedSubjects.contains(subjectCtrl.text)
        ? subjectCtrl.text
        : (combinedSubjects.isNotEmpty ? combinedSubjects.first : '__CUSTOM__');
    bool useCustomSubject = selectedOption == '__CUSTOM__';
    if (!useCustomSubject) subjectCtrl.text = selectedOption;
    bool extractingDoc = false;
    String? uploadedFileName;
    String? uploadedFileUrl;
    String? uploadError;

    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (dCtx, setDialogState) {
            return AlertDialog(
              title: Text(
                mode == 'free_topic'
                    ? 'Start Open Tutor (Outline-First)'
                    : mode == 'upload_note'
                        ? 'Upload / Paste Note Tutor'
                        : 'Start Voice Tutor',
              ),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Level: $studentLevel',
                      style: const TextStyle(fontSize: 12, color: Colors.grey),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: useCustomSubject ? '__CUSTOM__' : selectedOption,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Subject / Course *',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                      items: [
                        for (final s in combinedSubjects)
                          DropdownMenuItem(value: s, child: Text(s, overflow: TextOverflow.ellipsis)),
                        const DropdownMenuItem(
                          value: '__CUSTOM__',
                          child: Text('+ Type custom subject / course...'),
                        ),
                      ],
                      onChanged: (val) {
                        if (val == null) return;
                        setDialogState(() {
                          if (val == '__CUSTOM__') {
                            useCustomSubject = true;
                            subjectCtrl.clear();
                          } else {
                            useCustomSubject = false;
                            selectedOption = val;
                            subjectCtrl.text = val;
                          }
                        });
                      },
                    ),
                    if (useCustomSubject) ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: subjectCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Type Custom Subject / Course *',
                          hintText: 'e.g. Further Mathematics, CSC 201',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    TextField(
                      controller: topicCtrl,
                      decoration: InputDecoration(
                        labelText: mode == 'upload_note' ? 'Note Title (optional)' : 'Topic *',
                        hintText: 'e.g. Projectile Motion, Electrolysis',
                        border: const OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    if (mode == 'upload_note') ...[
                      const SizedBox(height: 12),
                      if (uploadError != null) ...[
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(8),
                          margin: const EdgeInsets.only(bottom: 8),
                          decoration: BoxDecoration(
                            color: Colors.red.withAlpha(25),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: Colors.red.withAlpha(90)),
                          ),
                          child: Text(
                            uploadError!,
                            style: TextStyle(fontSize: 11.5, color: Colors.red.shade700),
                          ),
                        ),
                      ],
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                            side: const BorderSide(color: Color(0xFF0A66C2)),
                            backgroundColor: const Color(0xFF0A66C2).withAlpha(18),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          onPressed: extractingDoc || uid == null
                              ? null
                              : () async {
                                  final picked = await FilePicker.platform.pickFiles(
                                    type: FileType.custom,
                                    allowedExtensions: ['pdf', 'docx', 'txt', 'md', 'png', 'jpg', 'jpeg'],
                                    withData: true,
                                  );
                                  if (picked == null || picked.files.isEmpty) return;
                                  final f = picked.files.first;
                                  const maxBytes = 5 * 1024 * 1024;
                                  if (f.size > maxBytes) {
                                    setDialogState(() {
                                      uploadError =
                                          'File "${f.name}" is over the 5 MB maximum limit.';
                                    });
                                    return;
                                  }
                                  setDialogState(() {
                                    extractingDoc = true;
                                    uploadError = null;
                                  });
                                  try {
                                    final safeName =
                                        '${DateTime.now().millisecondsSinceEpoch}_${f.name.replaceAll(RegExp(r"[^a-zA-Z0-9._-]"), "_")}';
                                    final storagePath =
                                        'users/$uid/tutor_sessions/note_${DateTime.now().millisecondsSinceEpoch}/$safeName';
                                    final ref = FirebaseStorage.instance.ref(storagePath);
                                    if (f.bytes != null) {
                                      await ref.putData(f.bytes!);
                                    } else if (f.path != null) {
                                      await ref.putFile(File(f.path!));
                                    } else {
                                      throw Exception('Could not read selected file bytes.');
                                    }
                                    final url = await ref.getDownloadURL();
                                    final ext = f.extension?.toLowerCase() ??
                                        (f.name.contains('.') ? f.name.split('.').last.toLowerCase() : '');
                                    final extracted = await _service.extractStudyDocumentText(
                                      fileUrl: url,
                                      storagePath: storagePath,
                                      fileName: f.name,
                                      fileType: ext,
                                      fileSize: f.size,
                                    );
                                    final text = (extracted['extractedText'] ?? '').toString();
                                    setDialogState(() {
                                      uploadedFileName = f.name;
                                      uploadedFileUrl = url;
                                      if (text.isNotEmpty) noteCtrl.text = text;
                                    });
                                  } catch (e) {
                                    setDialogState(() {
                                      uploadError = e.toString();
                                    });
                                  } finally {
                                    setDialogState(() => extractingDoc = false);
                                  }
                                },
                          icon: extractingDoc
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : Icon(
                                  uploadedFileName != null
                                      ? Icons.check_circle_rounded
                                      : Icons.upload_file_rounded,
                                  color: uploadedFileName != null
                                      ? const Color(0xFF059669)
                                      : const Color(0xFF0A66C2),
                                ),
                          label: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                extractingDoc
                                    ? 'Extracting document text...'
                                    : (uploadedFileName != null
                                        ? 'Uploaded: $uploadedFileName'
                                        : 'Upload Document (PDF, DOCX, TXT, Photo)'),
                                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                              ),
                              const Text(
                                'Accepted file size: not more than 5 MB',
                                style: TextStyle(fontSize: 10.5, color: Colors.grey),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: noteCtrl,
                        maxLines: 5,
                        decoration: const InputDecoration(
                          labelText: 'Extracted / Pasted Notes *',
                          hintText: 'Upload a file above or paste your notes here...',
                          border: OutlineInputBorder(),
                          alignLabelWithHint: true,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: _launching ? null : () => Navigator.pop(ctx),
                  child: const Text('Cancel'),
                ),
                ElevatedButton(
                  onPressed: _launching
                      ? null
                      : () async {
                          final subj = subjectCtrl.text.trim();
                          final top = topicCtrl.text.trim();
                          if (subj.isEmpty || (mode != 'upload_note' && top.isEmpty)) return;
                          if (mode == 'upload_note' && noteCtrl.text.trim().isEmpty) return;

                          if (mode == 'voice') {
                            Navigator.pop(ctx);
                            final sid = 'voice_${DateTime.now().millisecondsSinceEpoch}';
                            if (uid != null) {
                              await FirebaseFirestore.instance
                                  .collection('users')
                                  .doc(uid)
                                  .collection('tutor_sessions')
                                  .doc(sid)
                                  .set({
                                'sessionId': sid,
                                'mode': 'voice',
                                'subject': subj,
                                'topic': top,
                                'level': studentLevel,
                                'last_updated': FieldValue.serverTimestamp(),
                                'last_accessed': FieldValue.serverTimestamp(),
                              }, SetOptions(merge: true));
                            }
                            if (!mounted) return;
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => VoiceTutorPage(
                                  sessionId: sid,
                                  subject: subj,
                                  level: studentLevel,
                                  topic: top,
                                ),
                              ),
                            );
                            return;
                          }

                          setDialogState(() => _launching = true);
                          setState(() => _launching = true);
                          try {
                            final res = await _service.startGuidedTutorSession(
                              mode: mode,
                              subject: subj,
                              topic: top.isNotEmpty ? top : '$subj Notes',
                              level: studentLevel,
                              studentName: FirebaseAuth.instance.currentUser?.displayName,
                              noteText: mode == 'upload_note' ? noteCtrl.text.trim() : null,
                              fileName: uploadedFileName,
                              fileUrl: uploadedFileUrl,
                            );
                            final sessionId = res['sessionId']?.toString() ?? '';
                            if (ctx.mounted) Navigator.pop(ctx);
                            if (mounted && sessionId.isNotEmpty) {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => GuidedTutorSessionScreen(
                                    sessionId: sessionId,
                                    subject: subj,
                                    topic: top.isNotEmpty ? top : '$subj Notes',
                                    level: studentLevel,
                                    mode: mode,
                                  ),
                                ),
                              );
                            }
                          } catch (e) {
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text('Could not start session: $e')),
                              );
                            }
                          } finally {
                            if (mounted) setState(() => _launching = false);
                          }
                        },
                  child: Text(
                    _launching
                        ? 'Building Outline...'
                        : (mode == 'voice' ? 'Launch Voice' : 'Build Outline & Start'),
                  ),
                ),
              ],
            );
          },
        );
      },
    );

    subjectCtrl.dispose();
    topicCtrl.dispose();
    noteCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final streak = (_stats?['streakDays'] as num?)?.toInt() ?? 0;
    final sessionsCount = (_stats?['totalSessions'] as num?)?.toInt() ?? 0;
    final mastered = (_stats?['masteredTopics'] as num?)?.toInt() ?? 0;
    final goalAvg = (_stats?['avgGoalProgress'] as num?)?.toInt() ?? 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // 1. AI Progress Coach + Streak/Goals Card
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1A2338) : const Color(0xFFF0F7FF),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: const Color(0xFF0A66C2).withAlpha(70),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.auto_awesome, size: 16, color: Color(0xFF0A66C2)),
                  const SizedBox(width: 6),
                  const Text(
                    'AI Progress Coach',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF0A66C2),
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    constraints: const BoxConstraints(),
                    padding: EdgeInsets.zero,
                    icon: Icon(
                      Icons.refresh_rounded,
                      size: 18,
                      color: _loadingCoach ? Colors.grey : const Color(0xFF0A66C2),
                    ),
                    onPressed: _loadingCoach ? null : () => _loadCoach(forceRefresh: true),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (_loadingCoach && _coach == null)
                const LinearProgressIndicator()
              else ...[
                Text(
                  _coach?['headline']?.toString() ?? 'Keep building your study momentum!',
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 4),
                Text(
                  _coach?['report']?.toString() ??
                      'Start a guided syllabus or outline session today to track your mastery.',
                  style: const TextStyle(fontSize: 12.5, color: Colors.grey),
                ),
                if ((_coach?['motivation'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(
                    '“${_coach!['motivation']}”',
                    style: const TextStyle(fontSize: 12, fontStyle: FontStyle.italic),
                  ),
                ],
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  _statChip('🔥 $streak d', 'Streak', isDark),
                  const SizedBox(width: 8),
                  _statChip('$sessionsCount', 'Sessions', isDark),
                  const SizedBox(width: 8),
                  _statChip('$mastered', 'Mastered', isDark),
                  const SizedBox(width: 8),
                  _statChip('$goalAvg%', 'Goals', isDark),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // 2. Start a Study Session (4 Explicit Modes)
        Text(
          'Start a Study Session',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        GridView.count(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisCount: 2,
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.55,
          children: [
            _modeCard(
              icon: Icons.explore_outlined,
              color: const Color(0xFF059669),
              title: 'From Syllabus',
              subtitle: 'Curriculum & AI generator',
              isDark: isDark,
              onTap: () => Navigator.pushNamed(context, AppRoutes.syllabusJourney),
            ),
            _modeCard(
              icon: Icons.chat_bubble_outline_rounded,
              color: const Color(0xFF0A66C2),
              title: 'Open Tutor',
              subtitle: 'Subject + Topic outline',
              isDark: isDark,
              onTap: () => _openModeDialog('free_topic'),
            ),
            _modeCard(
              icon: Icons.upload_file_outlined,
              color: const Color(0xFF0891B2),
              title: 'Upload Note',
              subtitle: 'Summary + Outline',
              isDark: isDark,
              onTap: () => _openModeDialog('upload_note'),
            ),
            _modeCard(
              icon: Icons.mic_none_rounded,
              color: const Color(0xFF7C3AED),
              title: 'Voice Mode',
              subtitle: 'Course + Topic voice',
              isDark: isDark,
              onTap: () => _openModeDialog('voice'),
            ),
          ],
        ),
      ],
    );
  }

  Widget _statChip(String value, String label, bool isDark) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF0F172A) : Colors.white,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Column(
          children: [
            Text(value, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
            Text(label, style: const TextStyle(fontSize: 10, color: Colors.grey)),
          ],
        ),
      ),
    );
  }

  Widget _modeCard({
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required bool isDark,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF1E293B) : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: isDark ? Colors.white12 : const Color(0xFFE2E8F0)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(icon, color: color, size: 22),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.bold)),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11, color: Colors.grey),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
