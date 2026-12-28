import 'dart:math';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../services/exam_prep_service.dart';

class _AdminTargetInst {
  final String id;
  final String name;
  final String shortCode;
  final String institutionType;

  const _AdminTargetInst({
    required this.id,
    required this.name,
    required this.shortCode,
    required this.institutionType,
  });
}

class _AdminTargetStudent {
  final String uid;
  final String fullName;
  final String email;
  final String educationLevel;
  final String currentClass;
  final String academicStream;
  final String institutionId;

  const _AdminTargetStudent({
    required this.uid,
    required this.fullName,
    required this.email,
    required this.educationLevel,
    required this.currentClass,
    required this.academicStream,
    required this.institutionId,
  });

  String get sublabel {
    final parts = <String>[
      if (currentClass.isNotEmpty) currentClass,
      if (academicStream.isNotEmpty) academicStream,
      if (currentClass.isEmpty && educationLevel.isNotEmpty) educationLevel,
    ];
    return parts.isEmpty ? email : parts.join(' • ');
  }
}

class _MonitorParticipantRow {
  final String uid;
  final String name;
  final String status; // 'submitted' | 'in_progress' | 'invited'
  final int? rank;
  final int? percent;
  final String scoreText;
  final String elapsedText;
  final int tabSwitches;
  final int sortScore;
  final int sortElapsed;

  const _MonitorParticipantRow({
    required this.uid,
    required this.name,
    required this.status,
    this.rank,
    this.percent,
    required this.scoreText,
    required this.elapsedText,
    required this.tabSwitches,
    required this.sortScore,
    required this.sortElapsed,
  });
}

/// Platform-Wide Admin Peer & Class Challenge Command Studio.
/// Moved from the Next.js student web app into the Flutter Admin App.
class AdminChallengesStudioView extends StatefulWidget {
  const AdminChallengesStudioView({super.key});

  @override
  State<AdminChallengesStudioView> createState() =>
      _AdminChallengesStudioViewState();
}

class _AdminChallengesStudioViewState extends State<AdminChallengesStudioView> {
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseFunctions _functions =
      FirebaseFunctions.instanceFor(region: 'us-central1');
  final ExamPrepService _examService = ExamPrepService();

  // Directory & Exam Config
  List<_AdminTargetInst> _institutions = [];
  List<_AdminTargetStudent> _students = [];
  List<String> _boards = ['JAMB', 'WAEC', 'NECO'];
  List<String> _boardSubjects = [
    'Mathematics',
    'English',
    'Biology',
    'Chemistry',
    'Physics',
  ];
  bool _loadingDirectory = true;

  // Challenge List
  List<Map<String, dynamic>> _challenges = [];
  bool _loadingChallenges = true;
  bool _showAllPlatformChallenges = false;
  String? _selectedCode;

  // Create Form Controllers & State
  final TextEditingController _titleCtrl = TextEditingController();
  final TextEditingController _instructionsCtrl = TextEditingController();
  final TextEditingController _aiSubjectCtrl =
      TextEditingController(text: 'Mathematics');
  final TextEditingController _aiLevelCtrl = TextEditingController(text: 'SS3');
  final TextEditingController _aiTopicsCtrl = TextEditingController();
  final TextEditingController _studentSearchCtrl = TextEditingController();

  String _qSource = 'national'; // 'national' | 'ai'
  String _selectedBoard = 'JAMB';
  String _selectedSubject = 'Mathematics';
  int _qCount = 15;
  String _qType = 'MCQ'; // 'MCQ' | 'Theory' | 'all'

  // Rules & Flow
  String _pacingMode = 'timed_cbt'; // 'timed_cbt' | 'practice'
  int _durationMinutes = 20;
  int _maxAttempts = 1;
  String _leaderboardVis = 'live'; // 'live' | 'after_window' | 'coordinator_only'
  bool _allowAiTools = false;
  bool _showInstantFeedback = false;
  bool _shuffleQuestions = true;
  bool _shuffleOptions = false;
  bool _lockNavigation = false;
  bool _enforceFocusMode = true;
  DateTime _availableFrom = DateTime.now();
  DateTime _availableUntil = DateTime.now().add(const Duration(days: 3));

  // Target Audience
  String _adminScope =
      'segment'; // 'segment' | 'institution' | 'selected' | 'public_code'
  String _eduFilter = 'all';
  String _classFilter = 'all';
  String _streamFilter = 'all';
  String? _targetInstitutionId;
  final Set<String> _selectedStudentUids = <String>{};
  bool _allowPublicCodeJoin = true;

  bool _creating = false;
  String? _actionBusy;

  @override
  void initState() {
    super.initState();
    _initStudio();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _instructionsCtrl.dispose();
    _aiSubjectCtrl.dispose();
    _aiLevelCtrl.dispose();
    _aiTopicsCtrl.dispose();
    _studentSearchCtrl.dispose();
    super.dispose();
  }

  Future<void> _initStudio() async {
    await Future.wait([
      _loadAdminDirectory(),
      _loadBoards(),
      _loadChallenges(),
    ]);
  }

  Future<void> _loadBoards() async {
    try {
      final types = await _examService.getExamTypes();
      if (types.isNotEmpty) {
        final first = types.contains('JAMB') ? 'JAMB' : types.first;
        final subs = await _examService.getSubjectsForExam(first);
        if (!mounted) return;
        setState(() {
          _boards = types;
          _selectedBoard = first;
          if (subs.isNotEmpty) {
            _boardSubjects = subs;
            _selectedSubject = subs.first;
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _onBoardChanged(String board) async {
    setState(() => _selectedBoard = board);
    try {
      final subs = await _examService.getSubjectsForExam(board);
      if (!mounted) return;
      if (subs.isNotEmpty) {
        setState(() {
          _boardSubjects = subs;
          if (!subs.contains(_selectedSubject)) {
            _selectedSubject = subs.first;
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _loadAdminDirectory() async {
    setState(() => _loadingDirectory = true);
    try {
      final res = await _functions
          .httpsCallable('fetchAdminChallengeTargets')
          .call(<String, dynamic>{});
      final data = Map<String, dynamic>.from(res.data as Map? ?? {});
      final instRaw = (data['institutions'] as List?) ?? [];
      final stuRaw = (data['students'] as List?) ?? [];

      final insts = instRaw.map((item) {
        final m = Map<String, dynamic>.from(item as Map? ?? {});
        return _AdminTargetInst(
          id: (m['id'] ?? '').toString(),
          name: (m['name'] ?? 'School').toString(),
          shortCode: (m['shortCode'] ?? '').toString(),
          institutionType: (m['institutionType'] ?? 'School').toString(),
        );
      }).where((i) => i.id.isNotEmpty).toList();

      final stus = stuRaw.map((item) {
        final m = Map<String, dynamic>.from(item as Map? ?? {});
        return _AdminTargetStudent(
          uid: (m['uid'] ?? '').toString(),
          fullName: (m['fullName'] ?? 'Student').toString(),
          email: (m['email'] ?? '').toString(),
          educationLevel: (m['educationLevel'] ?? '').toString(),
          currentClass: (m['currentClass'] ?? '').toString(),
          academicStream: (m['academicStream'] ?? '').toString(),
          institutionId: (m['institutionId'] ?? '').toString(),
        );
      }).where((s) => s.uid.isNotEmpty).toList();

      if (!mounted) return;
      setState(() {
        _institutions = insts;
        _students = stus;
        if (_targetInstitutionId == null && insts.isNotEmpty) {
          _targetInstitutionId = insts.first.id;
        }
        _loadingDirectory = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingDirectory = false);
    }
  }

  Future<void> _loadChallenges() async {
    setState(() => _loadingChallenges = true);
    try {
      Query<Map<String, dynamic>> q = _db.collection('exam_challenges');
      if (!_showAllPlatformChallenges) {
        q = q.where('sourceType', isEqualTo: 'admin');
      }
      QuerySnapshot<Map<String, dynamic>> snap;
      try {
        snap = await q.orderBy('createdAt', descending: true).limit(60).get();
      } catch (_) {
        snap = await q.limit(60).get();
      }
      final list = snap.docs.map((d) {
        final data = d.data();
        return <String, dynamic>{
          ...data,
          'code': (data['code'] ?? d.id).toString(),
        };
      }).toList();

      list.sort((a, b) {
        final aMs = _timestampMs(a['createdAt']);
        final bMs = _timestampMs(b['createdAt']);
        return bMs.compareTo(aMs);
      });

      if (!mounted) return;
      setState(() {
        _challenges = list;
        _loadingChallenges = false;
        if (_selectedCode == null && list.isNotEmpty) {
          _selectedCode = list.first['code']?.toString();
        } else if (_selectedCode != null &&
            !list.any((c) => c['code'] == _selectedCode)) {
          _selectedCode = list.isNotEmpty ? list.first['code']?.toString() : null;
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingChallenges = false);
    }
  }

  int _timestampMs(dynamic val) {
    if (val is Timestamp) return val.millisecondsSinceEpoch;
    if (val is int) return val;
    if (val is String) return DateTime.tryParse(val)?.millisecondsSinceEpoch ?? 0;
    return 0;
  }

  int get _estimatedAudienceCount {
    if (_adminScope == 'public_code') return 0;
    if (_adminScope == 'selected') return _selectedStudentUids.length;
    if (_adminScope == 'institution') {
      if (_targetInstitutionId == null) return 0;
      return _students
          .where((s) => s.institutionId == _targetInstitutionId)
          .length;
    }
    return _students.where((s) {
      if (_eduFilter != 'all') {
        final uEdu = s.educationLevel.toLowerCase();
        final cls = s.currentClass.toLowerCase();
        if (_eduFilter == 'jss' && !cls.startsWith('jss')) return false;
        if (_eduFilter == 'ss' &&
            (!uEdu.contains('second') || cls.startsWith('jss'))) {
          return false;
        }
        if (_eduFilter != 'jss' &&
            _eduFilter != 'ss' &&
            !uEdu.contains(_eduFilter)) {
          return false;
        }
      }
      if (_classFilter != 'all' &&
          s.currentClass.toLowerCase() != _classFilter.toLowerCase()) {
        return false;
      }
      if (_streamFilter != 'all' &&
          s.academicStream.toLowerCase() != _streamFilter.toLowerCase()) {
        return false;
      }
      return true;
    }).length;
  }

  Future<List<Map<String, dynamic>>> _fetchNationalPastQuestions({
    required String board,
    required String subject,
    required int count,
  }) async {
    final res = await _functions.httpsCallable('manageAdminOperations').call({
      'action': 'sample_challenge_questions',
      'examType': board,
      'subject': subject,
      'count': count,
    });
    final data = Map<String, dynamic>.from(res.data as Map? ?? {});
    final rawList = (data['questions'] as List?) ?? [];
    return rawList.map((raw) {
      final q = Map<String, dynamic>.from(raw as Map);
      final rawOpts = (q['options'] as List?) ?? [];
      final opts = rawOpts.map((o) => o.toString()).toList();
      final rawType = (q['type'] ?? 'mcq').toString().toLowerCase();
      final rawAns = (q['correctAnswer'] ?? q['correct_answer'] ?? '').toString().trim();
      return <String, dynamic>{
        'id': q['id'],
        'question': (q['question'] ?? q['question_text'] ?? '').toString(),
        'options': opts,
        if (rawAns.isNotEmpty) 'correctAnswer': rawAns,
        'explanation': (q['explanation'] ?? '').toString(),
        'topic': (q['topic'] ?? subject).toString(),
        'subject': subject,
        'type': rawType.contains('theory') ? 'theory' : 'mcq',
        if (q['passage'] != null) 'passage': q['passage'],
        if (q['instruction'] != null) 'instruction': q['instruction'],
        if (q['media_url'] != null) 'media_url': q['media_url'],
        if (q['stimulus_id'] != null) 'stimulus_id': q['stimulus_id'],
        if (q['year'] != null) 'year': q['year'],
      };
    }).toList();
  }

  Future<List<Map<String, dynamic>>> _generateAiChallengeQuestions({
    required String subject,
    required String level,
    required List<String> topics,
    required int count,
    required String questionType,
  }) async {
    final res = await _functions.httpsCallable('examPrepAssistant').call({
      'action': 'generate_custom_exam',
      'subject': subject,
      'level': level,
      'topics': topics,
      'count': count,
      'questionType': questionType,
    });
    final data = Map<String, dynamic>.from(res.data as Map? ?? {});
    final rawList = (data['questions'] as List?) ?? [];
    return rawList.asMap().entries.map((entry) {
      final idx = entry.key;
      final q = Map<String, dynamic>.from(entry.value as Map? ?? {});
      final opts = ((q['options'] as List?) ?? []).map((o) => o.toString()).toList();
      final rawType = (q['type'] ?? 'mcq').toString().toLowerCase();
      return <String, dynamic>{
        'id': (q['id'] ?? 'ai_q_${idx + 1}').toString(),
        'question': (q['question'] ?? q['question_text'] ?? '').toString(),
        'options': opts,
        'correctAnswer':
            (q['correctAnswer'] ?? q['correct_answer'] ?? 'A').toString(),
        'explanation': (q['explanation'] ?? '').toString(),
        'topic': (q['topic'] ?? subject).toString(),
        'subject': subject,
        'type': rawType.contains('theory') ? 'theory' : 'mcq',
      };
    }).where((q) => (q['question'] as String).trim().isNotEmpty).toList();
  }

  Future<void> _handleCreateChallenge() async {
    final title = _titleCtrl.text.trim();
    if (title.isEmpty) {
      _toast('Enter a Challenge Title.', isError: true);
      return;
    }

    setState(() => _creating = true);
    try {
      List<Map<String, dynamic>> questions = [];
      String resolvedSubject = _selectedSubject;
      String resolvedExamType = _selectedBoard;

      if (_qSource == 'national') {
        resolvedSubject = _selectedSubject;
        resolvedExamType = _selectedBoard;
        questions = await _fetchNationalPastQuestions(
          board: _selectedBoard,
          subject: _selectedSubject,
          count: _qCount,
        );
      } else {
        resolvedSubject = _aiSubjectCtrl.text.trim().isEmpty
            ? 'General'
            : _aiSubjectCtrl.text.trim();
        resolvedExamType = 'AI_CHALLENGE';
        final topics = _aiTopicsCtrl.text
            .split(',')
            .map((s) => s.trim())
            .where((s) => s.isNotEmpty)
            .toList();
        questions = await _generateAiChallengeQuestions(
          subject: resolvedSubject,
          level: _aiLevelCtrl.text.trim().isEmpty
              ? 'SS3'
              : _aiLevelCtrl.text.trim(),
          topics: topics.isEmpty ? [resolvedSubject] : topics,
          count: _qCount,
          questionType: _qType,
        );
      }

      if (questions.length < 3) {
        _toast(
          'Could not load at least 3 questions for this subject. Try AI Generated Mock or another subject.',
          isError: true,
        );
        setState(() => _creating = false);
        return;
      }

      final payload = <String, dynamic>{
        'title': title,
        'subject': resolvedSubject,
        'examType': resolvedExamType,
        'durationMinutes': _durationMinutes,
        'questions': questions,
        'sourceType': 'admin',
        'institutionId':
            _adminScope == 'institution' ? _targetInstitutionId : null,
        'targetScope': _adminScope,
        'targetUids':
            _adminScope == 'selected' ? _selectedStudentUids.toList() : null,
        'educationLevel': _adminScope == 'segment' ? _eduFilter : null,
        'currentClass': _adminScope == 'segment' ? _classFilter : null,
        'academicStream': _adminScope == 'segment' ? _streamFilter : null,
        'allowPublicCodeJoin':
            _adminScope == 'public_code' ? true : _allowPublicCodeJoin,
        'availableFromIso': _availableFrom.toUtc().toIso8601String(),
        'availableUntilIso': _availableUntil.toUtc().toIso8601String(),
        'rules': <String, dynamic>{
          'pacingMode': _pacingMode,
          'allowAiTools': _allowAiTools,
          'showInstantFeedback':
              _pacingMode == 'practice' ? _showInstantFeedback : false,
          'shuffleQuestions': _shuffleQuestions,
          'shuffleOptions': _shuffleOptions,
          'lockNavigation': _lockNavigation,
          'enforceFocusMode': _enforceFocusMode,
          'maxAttempts': _maxAttempts,
          'leaderboardVisibility': _leaderboardVis,
          'customInstructions': _instructionsCtrl.text.trim(),
        },
      };

      final res =
          await _functions.httpsCallable('createPeerChallenge').call(payload);
      final data = Map<String, dynamic>.from(res.data as Map? ?? {});
      final createdCode = (data['code'] ?? '').toString();
      final notified = data['targetCount'] ?? 0;

      _titleCtrl.clear();
      _instructionsCtrl.clear();
      _selectedStudentUids.clear();

      await _loadChallenges();
      if (!mounted) return;
      setState(() {
        if (createdCode.isNotEmpty) _selectedCode = createdCode;
        _creating = false;
      });
      _toast(
        'Challenge $createdCode launched! $notified student(s) notified.',
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _creating = false);
      _toast('Failed to launch challenge: $e', isError: true);
    }
  }

  Future<void> _updateChallengeStatus(String code, String status) async {
    setState(() => _actionBusy = status);
    try {
      await _functions.httpsCallable('managePeerChallenge').call({
        'code': code,
        'action': 'update_status',
        'status': status,
      });
      await _loadChallenges();
      _toast('Challenge $code marked ${status.toUpperCase()}.');
    } catch (e) {
      _toast('Status update failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _actionBusy = null);
    }
  }

  Future<void> _updateChallengeRules(
    String code, {
    Map<String, dynamic>? rulesPatch,
    bool? allowPublicCodeJoin,
  }) async {
    setState(() => _actionBusy = 'rules');
    try {
      await _functions.httpsCallable('managePeerChallenge').call({
        'code': code,
        'action': 'update_rules',
        if (rulesPatch != null) 'rules': rulesPatch,
        if (allowPublicCodeJoin != null)
          'allowPublicCodeJoin': allowPublicCodeJoin,
      });
      _toast('Live challenge rules updated.');
    } catch (e) {
      _toast('Rule update failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _actionBusy = null);
    }
  }

  Future<void> _remindPending(String code) async {
    setState(() => _actionBusy = 'remind');
    try {
      final res = await _functions.httpsCallable('managePeerChallenge').call({
        'code': code,
        'action': 'remind_pending',
      });
      final data = Map<String, dynamic>.from(res.data as Map? ?? {});
      _toast('Reminder sent to ${data['remindedCount'] ?? 0} pending student(s).');
    } catch (e) {
      _toast('Reminder failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _actionBusy = null);
    }
  }

  Future<void> _showInviteMoreDialog(
    String code,
    Set<String> alreadyInvited,
  ) async {
    final selected = <String>{};
    String search = '';

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final candidates = _students.where((s) {
            if (alreadyInvited.contains(s.uid)) return false;
            if (search.trim().isEmpty) return true;
            final q = search.toLowerCase();
            return s.fullName.toLowerCase().contains(q) ||
                s.email.toLowerCase().contains(q) ||
                s.sublabel.toLowerCase().contains(q);
          }).toList();

          return AlertDialog(
            title: Text('Invite Students to $code'),
            content: SizedBox(
              width: 480,
              height: 380,
              child: Column(
                children: [
                  TextField(
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.search),
                      hintText: 'Search uninvited students...',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                    onChanged: (v) => setDialogState(() => search = v),
                  ),
                  const SizedBox(height: 10),
                  Expanded(
                    child: candidates.isEmpty
                        ? const Center(
                            child: Text('No uninvited students match your filter.'),
                          )
                        : ListView.builder(
                            itemCount: candidates.length,
                            itemBuilder: (_, idx) {
                              final st = candidates[idx];
                              final checked = selected.contains(st.uid);
                              return CheckboxListTile(
                                dense: true,
                                value: checked,
                                title: Text(
                                  st.fullName,
                                  style: const TextStyle(fontWeight: FontWeight.w600),
                                ),
                                subtitle: Text(st.sublabel),
                                onChanged: (val) {
                                  setDialogState(() {
                                    if (val == true) {
                                      selected.add(st.uid);
                                    } else {
                                      selected.remove(st.uid);
                                    }
                                  });
                                },
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancel'),
              ),
              ElevatedButton.icon(
                onPressed: selected.isEmpty
                    ? null
                    : () => Navigator.pop(ctx, true),
                icon: const Icon(Icons.send, size: 16),
                label: Text('Invite & Notify (${selected.length})'),
              ),
            ],
          );
        },
      ),
    );

    if (confirmed == true && selected.isNotEmpty) {
      setState(() => _actionBusy = 'invite');
      try {
        final res = await _functions.httpsCallable('managePeerChallenge').call({
          'code': code,
          'action': 'invite_students',
          'targetUids': selected.toList(),
        });
        final data = Map<String, dynamic>.from(res.data as Map? ?? {});
        _toast(
          'Added ${data['addedCount'] ?? selected.length} student(s) and sent notifications.',
        );
      } catch (e) {
        _toast('Failed to invite students: $e', isError: true);
      } finally {
        if (mounted) setState(() => _actionBusy = null);
      }
    }
  }

  Future<void> _pickDateTime({required bool isStart}) async {
    final initial = isStart ? _availableFrom : _availableUntil;
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime.now().subtract(const Duration(days: 7)),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(initial),
    );
    if (time == null || !mounted) return;
    final combined = DateTime(
      date.year,
      date.month,
      date.day,
      time.hour,
      time.minute,
    );
    setState(() {
      if (isStart) {
        _availableFrom = combined;
        if (_availableUntil.isBefore(combined)) {
          _availableUntil = combined.add(const Duration(hours: 24));
        }
      } else {
        _availableUntil = combined;
      }
    });
  }

  void _copyText(String label, String value) {
    Clipboard.setData(ClipboardData(text: value));
    _toast('$label copied to clipboard.');
  }

  void _exportCsv(
    String code,
    String title,
    List<_MonitorParticipantRow> rows,
  ) {
    final lines = <String>[
      'Challenge Code,Title,Rank,Student Name,UID,Status,Percent,Score,Elapsed,Tab Switches',
      ...rows.map((r) {
        final safeTitle = title.replaceAll('"', '""');
        final safeName = r.name.replaceAll('"', '""');
        return '$code,"$safeTitle",${r.rank ?? ""},'
            '"$safeName",${r.uid},${r.status},'
            '${r.percent ?? ""},${r.scoreText},${r.elapsedText},${r.tabSwitches}';
      }),
    ];
    Clipboard.setData(ClipboardData(text: lines.join('\n')));
    _toast('CSV report (${rows.length} rows) copied to clipboard.');
  }

  void _toast(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : Colors.indigo.shade800,
      ),
    );
  }

  String _formatDateTime(DateTime dt) {
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    final h = dt.hour.toString().padLeft(2, '0');
    final min = dt.minute.toString().padLeft(2, '0');
    return '${dt.year}-$m-$d $h:$min';
  }

  @override
  Widget build(BuildContext context) {
    final activeCount =
        _challenges.where((c) => (c['status'] ?? 'active') == 'active').length;
    final totalInvited = _challenges.fold<int>(
      0,
      (acc, c) => acc + ((c['invitedCount'] as num?)?.toInt() ?? 0),
    );
    final totalSubmissions = _challenges.fold<int>(
      0,
      (acc, c) {
        final entries = c['entries'];
        if (entries is Map) return acc + entries.length;
        if (entries is List) return acc + entries.length;
        return acc;
      },
    );

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: Column(
        children: [
          Container(
            color: Colors.white,
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.indigo.shade50,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    Icons.emoji_events,
                    color: Colors.indigo.shade700,
                    size: 24,
                  ),
                ),
                const SizedBox(width: 14),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Peer & Class Challenge Command Console',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        'Launch platform-wide or targeted challenges, dictate CBT proctoring rules, and monitor live rankings.',
                        style: TextStyle(fontSize: 12, color: Colors.black54),
                      ),
                    ],
                  ),
                ),
                _headerStatChip('Total', '${_challenges.length}', Colors.blueGrey),
                const SizedBox(width: 8),
                _headerStatChip('Active', '$activeCount', Colors.green),
                const SizedBox(width: 8),
                _headerStatChip('Invited', '$totalInvited', Colors.indigo),
                const SizedBox(width: 8),
                _headerStatChip('Submitted', '$totalSubmissions', Colors.teal),
                const SizedBox(width: 12),
                OutlinedButton.icon(
                  onPressed: _initStudio,
                  icon: const Icon(Icons.refresh, size: 16),
                  label: const Text('Refresh'),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final wide = constraints.maxWidth >= 1020;
                if (wide) {
                  return Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 5,
                        child: SingleChildScrollView(
                          padding: const EdgeInsets.all(18),
                          child: _buildCreatorCard(),
                        ),
                      ),
                      const VerticalDivider(width: 1),
                      Expanded(
                        flex: 6,
                        child: SingleChildScrollView(
                          padding: const EdgeInsets.all(18),
                          child: _buildMonitorColumn(),
                        ),
                      ),
                    ],
                  );
                }
                return SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      _buildCreatorCard(),
                      const SizedBox(height: 18),
                      _buildMonitorColumn(),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _headerStatChip(String label, String value, MaterialColor color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.shade50,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.shade200),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            '$label: ',
            style: TextStyle(fontSize: 11, color: color.shade700),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              color: color.shade900,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCreatorCard() {
    final query = _studentSearchCtrl.text.trim().toLowerCase();
    final filteredStudents = _students.where((s) {
      if (query.isEmpty) return true;
      return s.fullName.toLowerCase().contains(query) ||
          s.email.toLowerCase().contains(query) ||
          s.sublabel.toLowerCase().contains(query);
    }).take(80).toList();

    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: Colors.grey.shade300),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.bolt, color: Colors.indigo.shade700, size: 20),
                const SizedBox(width: 6),
                const Text(
                  'Create & Dictate Peer / Class Challenge',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(
                labelText: 'Challenge Title *',
                hintText: 'e.g. National Friday SS3 Physics Showdown',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _instructionsCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Student Instructions (Optional)',
                hintText:
                    'e.g. Single attempt only. Do not switch tabs once timer starts.',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 16),

            // 1. Question Bank & Content
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.shade300),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    '1. Question Source',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 10),
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(
                        value: 'national',
                        icon: Icon(Icons.library_books, size: 16),
                        label: Text('National Past Questions'),
                      ),
                      ButtonSegment(
                        value: 'ai',
                        icon: Icon(Icons.auto_awesome, size: 16),
                        label: Text('AI Generated Mock'),
                      ),
                    ],
                    selected: {_qSource},
                    onSelectionChanged: (s) =>
                        setState(() => _qSource = s.first),
                  ),
                  const SizedBox(height: 12),
                  if (_qSource == 'national')
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _boards.contains(_selectedBoard)
                                ? _selectedBoard
                                : _boards.first,
                            decoration: const InputDecoration(
                              labelText: 'Board',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: _boards
                                .map((b) => DropdownMenuItem(
                                      value: b,
                                      child: Text(b),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) _onBoardChanged(v);
                            },
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          flex: 2,
                          child: DropdownButtonFormField<String>(
                            value: _boardSubjects.contains(_selectedSubject)
                                ? _selectedSubject
                                : _boardSubjects.first,
                            decoration: const InputDecoration(
                              labelText: 'Subject',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: _boardSubjects
                                .map((s) => DropdownMenuItem(
                                      value: s,
                                      child: Text(
                                        s,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) {
                                setState(() => _selectedSubject = v);
                              }
                            },
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: DropdownButtonFormField<int>(
                            value: _qCount,
                            decoration: const InputDecoration(
                              labelText: 'Count',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: const [5, 10, 15, 20, 30, 40]
                                .map((c) => DropdownMenuItem(
                                      value: c,
                                      child: Text('$c Qs'),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) setState(() => _qCount = v);
                            },
                          ),
                        ),
                      ],
                    )
                  else
                    Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              flex: 2,
                              child: TextField(
                                controller: _aiSubjectCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Subject *',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _aiLevelCtrl,
                                decoration: const InputDecoration(
                                  labelText: 'Level',
                                  hintText: 'SS3',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: DropdownButtonFormField<int>(
                                value: [5, 10, 15, 20, 30, 40].contains(_qCount)
                                    ? _qCount
                                    : 15,
                                decoration: const InputDecoration(
                                  labelText: 'Count',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                                items: const [5, 10, 15, 20, 30, 40]
                                    .map((c) => DropdownMenuItem(
                                          value: c,
                                          child: Text('$c Qs'),
                                        ))
                                    .toList(),
                                onChanged: (v) {
                                  if (v != null) setState(() => _qCount = v);
                                },
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                value: _qType,
                                decoration: const InputDecoration(
                                  labelText: 'Format',
                                  border: OutlineInputBorder(),
                                  isDense: true,
                                ),
                                items: const [
                                  DropdownMenuItem(
                                      value: 'MCQ', child: Text('MCQ')),
                                  DropdownMenuItem(
                                      value: 'Theory', child: Text('Theory')),
                                  DropdownMenuItem(
                                      value: 'all', child: Text('Mixed')),
                                ],
                                onChanged: (v) {
                                  if (v != null) setState(() => _qType = v);
                                },
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _aiTopicsCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Focus Topics (comma-separated, optional)',
                            hintText: 'e.g. Electrolysis, Stoichiometry',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // 2. Exam Flow & Proctoring Rules
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.indigo.shade50.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.indigo.shade100),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    '2. Exam Flow & Competition Rules',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 10),
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(
                        value: 'timed_cbt',
                        icon: Icon(Icons.timer, size: 16),
                        label: Text('Timed Competition (CBT)'),
                      ),
                      ButtonSegment(
                        value: 'practice',
                        icon: Icon(Icons.school, size: 16),
                        label: Text('Guided Practice'),
                      ),
                    ],
                    selected: {_pacingMode},
                    onSelectionChanged: (s) {
                      setState(() {
                        _pacingMode = s.first;
                        if (_pacingMode == 'timed_cbt') {
                          _allowAiTools = false;
                        }
                      });
                    },
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          value: _durationMinutes,
                          decoration: const InputDecoration(
                            labelText: 'Duration',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [10, 15, 20, 30, 45, 60, 90, 120]
                              .map((m) => DropdownMenuItem(
                                    value: m,
                                    child: Text('$m mins'),
                                  ))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) {
                              setState(() => _durationMinutes = v);
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          value: _maxAttempts,
                          decoration: const InputDecoration(
                            labelText: 'Attempts',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(value: 1, child: Text('1 Strict')),
                            DropdownMenuItem(
                                value: 2, child: Text('Up to 2')),
                            DropdownMenuItem(
                                value: 0, child: Text('Unlimited')),
                          ],
                          onChanged: (v) {
                            if (v != null) setState(() => _maxAttempts = v);
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _leaderboardVis,
                          decoration: const InputDecoration(
                            labelText: 'Leaderboard',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(
                                value: 'live', child: Text('Live Ranking')),
                            DropdownMenuItem(
                                value: 'after_window',
                                child: Text('After Window')),
                            DropdownMenuItem(
                                value: 'coordinator_only',
                                child: Text('Admin Only')),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setState(() => _leaderboardVis = v);
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      FilterChip(
                        label: const Text('Shuffle Questions'),
                        selected: _shuffleQuestions,
                        onSelected: (v) =>
                            setState(() => _shuffleQuestions = v),
                      ),
                      FilterChip(
                        label: const Text('Shuffle Options'),
                        selected: _shuffleOptions,
                        onSelected: (v) => setState(() => _shuffleOptions = v),
                      ),
                      FilterChip(
                        label: const Text('Forward-Only Lock'),
                        selected: _lockNavigation,
                        onSelected: (v) => setState(() => _lockNavigation = v),
                      ),
                      FilterChip(
                        label: const Text('Proctored Tab Tracking'),
                        selected: _enforceFocusMode,
                        onSelected: (v) =>
                            setState(() => _enforceFocusMode = v),
                      ),
                      FilterChip(
                        label: const Text('Allow AI Hints'),
                        selected: _allowAiTools,
                        onSelected: (v) => setState(() => _allowAiTools = v),
                      ),
                      if (_pacingMode == 'practice')
                        FilterChip(
                          label: const Text('Instant Feedback'),
                          selected: _showInstantFeedback,
                          onSelected: (v) =>
                              setState(() => _showInstantFeedback = v),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pickDateTime(isStart: true),
                          icon: const Icon(Icons.schedule, size: 16),
                          label: Text(
                            'From: ${_formatDateTime(_availableFrom)}',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pickDateTime(isStart: false),
                          icon: const Icon(Icons.event_busy, size: 16),
                          label: Text(
                            'Until: ${_formatDateTime(_availableUntil)}',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // 3. Target Audience
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.grey.shade300),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        '3. Target Audience & Notifications',
                        style: TextStyle(
                            fontWeight: FontWeight.bold, fontSize: 13),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: Colors.green.shade100,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Text(
                          _loadingDirectory
                              ? 'Loading directory...'
                              : '$_estimatedAudienceCount student(s) notified',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: Colors.green.shade900,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ChoiceChip(
                        label: const Text('Segment (Stage / Class)'),
                        selected: _adminScope == 'segment',
                        onSelected: (_) =>
                            setState(() => _adminScope = 'segment'),
                      ),
                      ChoiceChip(
                        label: const Text('Specific School'),
                        selected: _adminScope == 'institution',
                        onSelected: (_) =>
                            setState(() => _adminScope = 'institution'),
                      ),
                      ChoiceChip(
                        label: const Text('Pick Students'),
                        selected: _adminScope == 'selected',
                        onSelected: (_) =>
                            setState(() => _adminScope = 'selected'),
                      ),
                      ChoiceChip(
                        label: const Text('Code-Only (Open)'),
                        selected: _adminScope == 'public_code',
                        onSelected: (_) =>
                            setState(() => _adminScope = 'public_code'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (_adminScope == 'segment')
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _eduFilter,
                            decoration: const InputDecoration(
                              labelText: 'Stage',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: const [
                              DropdownMenuItem(
                                  value: 'all', child: Text('All Stages')),
                              DropdownMenuItem(
                                  value: 'jss', child: Text('JSS 1-3')),
                              DropdownMenuItem(
                                  value: 'ss', child: Text('SS 1-3')),
                              DropdownMenuItem(
                                  value: 'undergrad',
                                  child: Text('Undergraduate')),
                              DropdownMenuItem(
                                  value: 'grad', child: Text('Graduate')),
                            ],
                            onChanged: (v) {
                              if (v != null) setState(() => _eduFilter = v);
                            },
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _classFilter,
                            decoration: const InputDecoration(
                              labelText: 'Class / Level',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: const [
                              'all',
                              'JSS1',
                              'JSS2',
                              'JSS3',
                              'SS1',
                              'SS2',
                              'SS3',
                              '100 Level',
                              '200 Level',
                              '300 Level',
                              '400 Level',
                            ]
                                .map((c) => DropdownMenuItem(
                                      value: c,
                                      child: Text(c == 'all' ? 'All Levels' : c),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) setState(() => _classFilter = v);
                            },
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _streamFilter,
                            decoration: const InputDecoration(
                              labelText: 'Stream',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: const [
                              'all',
                              'Science',
                              'Commercial',
                              'Art',
                              'Humanities',
                            ]
                                .map((s) => DropdownMenuItem(
                                      value: s,
                                      child:
                                          Text(s == 'all' ? 'All Streams' : s),
                                    ))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) setState(() => _streamFilter = v);
                            },
                          ),
                        ),
                      ],
                    ),
                  if (_adminScope == 'institution')
                    _institutions.isEmpty
                        ? const Text(
                            'No registered schools found yet.',
                            style: TextStyle(fontSize: 12, color: Colors.grey),
                          )
                        : DropdownButtonFormField<String>(
                            value: _targetInstitutionId ??
                                _institutions.first.id,
                            decoration: const InputDecoration(
                              labelText: 'Select Registered School',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: _institutions
                                .map((inst) => DropdownMenuItem(
                                      value: inst.id,
                                      child: Text(
                                          '${inst.name} (${inst.institutionType})'),
                                    ))
                                .toList(),
                            onChanged: (v) =>
                                setState(() => _targetInstitutionId = v),
                          ),
                  if (_adminScope == 'selected') ...[
                    TextField(
                      controller: _studentSearchCtrl,
                      decoration: const InputDecoration(
                        prefixIcon: Icon(Icons.search, size: 18),
                        hintText: 'Search students by name, email, or class...',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                      onChanged: (_) => setState(() {}),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      height: 160,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.grey.shade300),
                      ),
                      child: ListView.builder(
                        itemCount: filteredStudents.length,
                        itemBuilder: (_, idx) {
                          final st = filteredStudents[idx];
                          final checked =
                              _selectedStudentUids.contains(st.uid);
                          return CheckboxListTile(
                            dense: true,
                            value: checked,
                            title: Text(
                              st.fullName,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            subtitle: Text(
                              st.sublabel,
                              style: const TextStyle(fontSize: 11),
                            ),
                            onChanged: (val) {
                              setState(() {
                                if (val == true) {
                                  _selectedStudentUids.add(st.uid);
                                } else {
                                  _selectedStudentUids.remove(st.uid);
                                }
                              });
                            },
                          );
                        },
                      ),
                    ),
                  ],
                  if (_adminScope != 'public_code')
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      value: _allowPublicCodeJoin,
                      title: const Text(
                        'Allow any student with the 6-character code to join',
                        style: TextStyle(fontSize: 12),
                      ),
                      onChanged: (v) =>
                          setState(() => _allowPublicCodeJoin = v ?? true),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: 44,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.indigo.shade700,
                  foregroundColor: Colors.white,
                ),
                onPressed: _creating ? null : _handleCreateChallenge,
                icon: _creating
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.rocket_launch, size: 18),
                label: Text(
                  _creating
                      ? 'Launching Challenge & Notifying Students...'
                      : 'Launch Challenge & Send Notifications',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMonitorColumn() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: Colors.grey.shade300),
          ),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      'Active & Past Challenges (${_challenges.length})',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const Spacer(),
                    FilterChip(
                      label: Text(
                        _showAllPlatformChallenges
                            ? 'Showing: All Platform'
                            : 'Showing: Admin Only',
                        style: const TextStyle(fontSize: 11),
                      ),
                      selected: _showAllPlatformChallenges,
                      onSelected: (v) {
                        setState(() => _showAllPlatformChallenges = v);
                        _loadChallenges();
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                if (_loadingChallenges)
                  const Padding(
                    padding: EdgeInsets.all(20),
                    child: Center(child: CircularProgressIndicator()),
                  )
                else if (_challenges.isEmpty)
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: Colors.grey.shade50,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Text(
                      'No challenges created yet. Launch a challenge from the left panel.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.black54, fontSize: 12),
                    ),
                  )
                else
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 220),
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: _challenges.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 6),
                      itemBuilder: (_, idx) {
                        final ch = _challenges[idx];
                        final code = (ch['code'] ?? '').toString();
                        final selected = code == _selectedCode;
                        final status =
                            (ch['status'] ?? 'active').toString().toLowerCase();
                        final entriesCount = ch['entries'] is Map
                            ? (ch['entries'] as Map).length
                            : 0;
                        final invitedCount =
                            (ch['invitedCount'] as num?)?.toInt() ?? 0;
                        final sourceType =
                            (ch['sourceType'] ?? 'admin').toString();

                        return InkWell(
                          onTap: () => setState(() => _selectedCode = code),
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 10),
                            decoration: BoxDecoration(
                              color: selected
                                  ? Colors.indigo.shade50
                                  : Colors.grey.shade50,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: selected
                                    ? Colors.indigo.shade500
                                    : Colors.grey.shade300,
                              ),
                            ),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: Colors.indigo.shade700,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    code,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontFamily: 'monospace',
                                      fontWeight: FontWeight.bold,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (ch['title'] ?? 'Challenge').toString(),
                                        style: const TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 13,
                                        ),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      Text(
                                        '${ch['subject'] ?? 'General'} • ${ch['targetLabel'] ?? sourceType} • $entriesCount submitted / $invitedCount invited',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          color: Colors.black54,
                                        ),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ],
                                  ),
                                ),
                                _statusBadge(status),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
              ],
            ),
          ),
        ),
        if (_selectedCode != null) ...[
          const SizedBox(height: 14),
          _buildLiveChallengeMonitor(_selectedCode!),
        ],
      ],
    );
  }

  Widget _statusBadge(String status) {
    Color bg = Colors.grey.shade200;
    Color fg = Colors.grey.shade800;
    if (status == 'active') {
      bg = Colors.green.shade100;
      fg = Colors.green.shade900;
    } else if (status == 'paused') {
      bg = Colors.amber.shade100;
      fg = Colors.amber.shade900;
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        status.toUpperCase(),
        style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: fg),
      ),
    );
  }

  Widget _buildLiveChallengeMonitor(String code) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: _db.collection('exam_challenges').doc(code).snapshots(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                'Failed to stream challenge $code: ${snapshot.error}',
                style: const TextStyle(color: Colors.red),
              ),
            ),
          );
        }
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Card(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            ),
          );
        }
        if (!snapshot.hasData || !snapshot.data!.exists) {
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text('Challenge $code no longer exists.'),
            ),
          );
        }

        final data = snapshot.data!.data()!;
        final title = (data['title'] ?? 'Challenge').toString();
        final subject = (data['subject'] ?? 'General').toString();
        final status = (data['status'] ?? 'active').toString().toLowerCase();
        final qCount = (data['questionCount'] as num?)?.toInt() ?? 0;
        final duration = (data['durationMinutes'] as num?)?.toInt() ?? 15;
        final allowPublic = data['allowPublicCodeJoin'] == true;
        final invitedUids = ((data['targetUids'] as List?) ?? [])
            .map((e) => e.toString())
            .toList();
        final invitedCount =
            (data['invitedCount'] as num?)?.toInt() ?? invitedUids.length;
        final rules = Map<String, dynamic>.from(data['rules'] as Map? ?? {});
        final lockNav = rules['lockNavigation'] == true;
        final allowAi = rules['allowAiTools'] == true;
        final focusMode = rules['enforceFocusMode'] != false;
        final boardVis = (rules['leaderboardVisibility'] ?? 'live').toString();

        // Build participant rows
        final studentNameMap = <String, String>{
          for (final s in _students) s.uid: s.fullName,
        };
        final entriesMap =
            Map<String, dynamic>.from(data['entries'] as Map? ?? {});
        final activeMap =
            Map<String, dynamic>.from(data['activeParticipants'] as Map? ?? {});

        final submittedRows = <_MonitorParticipantRow>[];
        entriesMap.forEach((uid, raw) {
          final e = Map<String, dynamic>.from(raw as Map? ?? {});
          final pct = (e['scorePercent'] as num?)?.round() ?? 0;
          final score = (e['score'] as num?)?.toInt() ?? 0;
          final total = (e['total'] as num?)?.toInt() ?? qCount;
          final elapsed = (e['elapsedSeconds'] as num?)?.toInt() ?? 0;
          final mins = elapsed ~/ 60;
          final secs = (elapsed % 60).toString().padLeft(2, '0');
          submittedRows.add(
            _MonitorParticipantRow(
              uid: uid,
              name: (e['name'] ?? studentNameMap[uid] ?? 'Scholar').toString(),
              status: 'submitted',
              percent: pct,
              scoreText: '$score/$total',
              elapsedText: '$mins:$secs',
              tabSwitches: (e['tabSwitches'] as num?)?.toInt() ?? 0,
              sortScore: pct,
              sortElapsed: elapsed,
            ),
          );
        });

        submittedRows.sort((a, b) {
          if (b.sortScore != a.sortScore) {
            return b.sortScore.compareTo(a.sortScore);
          }
          return a.sortElapsed.compareTo(b.sortElapsed);
        });

        final rankedSubmitted = <_MonitorParticipantRow>[
          for (int i = 0; i < submittedRows.length; i++)
            _MonitorParticipantRow(
              uid: submittedRows[i].uid,
              name: submittedRows[i].name,
              status: 'submitted',
              rank: i + 1,
              percent: submittedRows[i].percent,
              scoreText: submittedRows[i].scoreText,
              elapsedText: submittedRows[i].elapsedText,
              tabSwitches: submittedRows[i].tabSwitches,
              sortScore: submittedRows[i].sortScore,
              sortElapsed: submittedRows[i].sortElapsed,
            ),
        ];

        final submittedSet = entriesMap.keys.toSet();
        final inProgressRows = <_MonitorParticipantRow>[];
        activeMap.forEach((uid, raw) {
          if (submittedSet.contains(uid)) return;
          final p = Map<String, dynamic>.from(raw as Map? ?? {});
          inProgressRows.add(
            _MonitorParticipantRow(
              uid: uid,
              name: (p['name'] ?? studentNameMap[uid] ?? 'Scholar').toString(),
              status: 'in_progress',
              scoreText: 'Taking now',
              elapsedText: 'Live',
              tabSwitches: (p['tabSwitches'] as num?)?.toInt() ?? 0,
              sortScore: -1,
              sortElapsed: 0,
            ),
          );
        });

        final activeSet = activeMap.keys.toSet();
        final pendingRows = invitedUids
            .where((u) => !submittedSet.contains(u) && !activeSet.contains(u))
            .map((uid) => _MonitorParticipantRow(
                  uid: uid,
                  name: studentNameMap[uid] ??
                      'Invited Student (${uid.substring(0, min(6, uid.length))})',
                  status: 'invited',
                  scoreText: 'Not started',
                  elapsedText: '-',
                  tabSwitches: 0,
                  sortScore: -2,
                  sortElapsed: 0,
                ))
            .toList();

        final allRows = [
          ...rankedSubmitted,
          ...inProgressRows,
          ...pendingRows,
        ];

        final avgPct = rankedSubmitted.isEmpty
            ? null
            : (rankedSubmitted.fold<int>(
                        0, (s, r) => s + (r.percent ?? 0)) /
                    rankedSubmitted.length)
                .round();

        return Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: Colors.grey.shade300),
          ),
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.indigo.shade700,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        code,
                        style: const TextStyle(
                          color: Colors.white,
                          fontFamily: 'monospace',
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          Text(
                            '$subject • $qCount Qs • ${duration}m • ${allowPublic ? "Open Code Join" : "Invite-Only"}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Colors.black54,
                            ),
                          ),
                        ],
                      ),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => _copyText('Challenge code', code),
                      icon: const Icon(Icons.copy, size: 15),
                      label: const Text('Code'),
                    ),
                    const SizedBox(width: 6),
                    OutlinedButton.icon(
                      onPressed: () => _copyText(
                        'Challenge invite link',
                        'https://akekoapp.web.app/exam-prep?challenge=$code',
                      ),
                      icon: const Icon(Icons.link, size: 15),
                      label: const Text('Invite Link'),
                    ),
                  ],
                ),
                const Divider(height: 24),

                // 4 Live KPI boxes
                Row(
                  children: [
                    Expanded(
                      child: _kpiTile(
                        'INVITED',
                        '$invitedCount',
                        Colors.blueGrey,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _kpiTile(
                        'TAKING NOW',
                        '${inProgressRows.length}',
                        Colors.amber,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _kpiTile(
                        'SUBMITTED',
                        '${rankedSubmitted.length}',
                        Colors.green,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _kpiTile(
                        'COHORT AVG',
                        avgPct != null ? '$avgPct%' : '—',
                        Colors.indigo,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),

                // Coordinator Action Toolbar
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (status == 'active')
                      OutlinedButton.icon(
                        onPressed: _actionBusy != null
                            ? null
                            : () => _updateChallengeStatus(code, 'paused'),
                        icon: const Icon(Icons.pause_circle_outline, size: 16),
                        label: const Text('Pause'),
                      )
                    else if (status == 'paused')
                      OutlinedButton.icon(
                        onPressed: _actionBusy != null
                            ? null
                            : () => _updateChallengeStatus(code, 'active'),
                        icon: const Icon(Icons.play_circle_outline, size: 16),
                        label: const Text('Resume'),
                      ),
                    if (status != 'closed')
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.red.shade700,
                        ),
                        onPressed: _actionBusy != null
                            ? null
                            : () => _updateChallengeStatus(code, 'closed'),
                        icon: const Icon(Icons.cancel_outlined, size: 16),
                        label: const Text('Close Early'),
                      ),
                    OutlinedButton.icon(
                      onPressed: _actionBusy != null
                          ? null
                          : () => _showInviteMoreDialog(
                                code,
                                invitedUids.toSet(),
                              ),
                      icon: const Icon(Icons.person_add_alt_1, size: 16),
                      label: const Text('Invite More'),
                    ),
                    if (pendingRows.isNotEmpty)
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.indigo.shade700,
                          foregroundColor: Colors.white,
                        ),
                        onPressed: _actionBusy != null
                            ? null
                            : () => _remindPending(code),
                        icon: const Icon(Icons.notifications_active, size: 16),
                        label: Text('Remind Pending (${pendingRows.length})'),
                      ),
                    OutlinedButton.icon(
                      onPressed: () => _exportCsv(code, title, allRows),
                      icon: const Icon(Icons.download, size: 16),
                      label: const Text('Copy CSV'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                // Live Rule Toggles
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.grey.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.grey.shade200),
                  ),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      const Text(
                        'Live Rules:',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      FilterChip(
                        label: Text(
                            'Forward-Only: ${lockNav ? "ON" : "OFF"}'),
                        selected: lockNav,
                        onSelected: (v) => _updateChallengeRules(
                          code,
                          rulesPatch: {'lockNavigation': v},
                        ),
                      ),
                      FilterChip(
                        label: Text(
                            'Proctored Focus: ${focusMode ? "ON" : "OFF"}'),
                        selected: focusMode,
                        onSelected: (v) => _updateChallengeRules(
                          code,
                          rulesPatch: {'enforceFocusMode': v},
                        ),
                      ),
                      FilterChip(
                        label: Text('AI Hints: ${allowAi ? "ON" : "OFF"}'),
                        selected: allowAi,
                        onSelected: (v) => _updateChallengeRules(
                          code,
                          rulesPatch: {'allowAiTools': v},
                        ),
                      ),
                      FilterChip(
                        label: Text(
                            'Access: ${allowPublic ? "Open Code" : "Invite-Only"}'),
                        selected: allowPublic,
                        onSelected: (v) => _updateChallengeRules(
                          code,
                          allowPublicCodeJoin: v,
                        ),
                      ),
                      DropdownButton<String>(
                        value: ['live', 'after_window', 'coordinator_only']
                                .contains(boardVis)
                            ? boardVis
                            : 'live',
                        isDense: true,
                        underline: const SizedBox.shrink(),
                        items: const [
                          DropdownMenuItem(
                              value: 'live',
                              child: Text('Board: Live',
                                  style: TextStyle(fontSize: 12))),
                          DropdownMenuItem(
                              value: 'after_window',
                              child: Text('Board: After Window',
                                  style: TextStyle(fontSize: 12))),
                          DropdownMenuItem(
                              value: 'coordinator_only',
                              child: Text('Board: Admin Only',
                                  style: TextStyle(fontSize: 12))),
                        ],
                        onChanged: (v) {
                          if (v != null) {
                            _updateChallengeRules(
                              code,
                              rulesPatch: {'leaderboardVisibility': v},
                            );
                          }
                        },
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),

                // Participant Roster & Proctoring Monitor
                Container(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.grey.shade300),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: Colors.grey.shade100,
                          borderRadius: const BorderRadius.vertical(
                              top: Radius.circular(9)),
                        ),
                        child: Text(
                          'Live Participant & Proctoring Monitor (${allRows.length})',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      if (allRows.isEmpty)
                        Padding(
                          padding: const EdgeInsets.all(20),
                          child: Text(
                            'Waiting for students to join with code $code.',
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                                fontSize: 12, color: Colors.black54),
                          ),
                        )
                      else
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxHeight: 300),
                          child: ListView.separated(
                            shrinkWrap: true,
                            itemCount: allRows.length,
                            separatorBuilder: (_, __) =>
                                const Divider(height: 1),
                            itemBuilder: (_, idx) {
                              final r = allRows[idx];
                              return ListTile(
                                dense: true,
                                leading: CircleAvatar(
                                  radius: 14,
                                  backgroundColor: r.rank != null
                                      ? Colors.indigo.shade100
                                      : Colors.grey.shade200,
                                  child: Text(
                                    r.rank != null ? '#${r.rank}' : '•',
                                    style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.indigo.shade900,
                                    ),
                                  ),
                                ),
                                title: Text(
                                  r.name,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w600),
                                ),
                                subtitle: Wrap(
                                  spacing: 8,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Text(
                                      r.status == 'submitted'
                                          ? 'Submitted'
                                          : r.status == 'in_progress'
                                              ? 'In Progress'
                                              : 'Invited (Pending)',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.bold,
                                        color: r.status == 'submitted'
                                            ? Colors.green.shade700
                                            : r.status == 'in_progress'
                                                ? Colors.amber.shade800
                                                : Colors.grey.shade600,
                                      ),
                                    ),
                                    if (r.tabSwitches > 0)
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 6, vertical: 1),
                                        decoration: BoxDecoration(
                                          color: Colors.red.shade100,
                                          borderRadius:
                                              BorderRadius.circular(4),
                                        ),
                                        child: Text(
                                          '${r.tabSwitches} tab switch${r.tabSwitches == 1 ? "" : "es"}',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.bold,
                                            color: Colors.red.shade900,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                trailing: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      r.percent != null
                                          ? '${r.percent}%'
                                          : r.scoreText,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 13,
                                      ),
                                    ),
                                    if (r.percent != null)
                                      Text(
                                        '${r.scoreText} • ${r.elapsedText}',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          color: Colors.black54,
                                        ),
                                      ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _kpiTile(String label, String value, MaterialColor color) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
      decoration: BoxDecoration(
        color: color.shade50,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.shade200),
      ),
      child: Column(
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.bold,
              color: color.shade700,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: color.shade900,
            ),
          ),
        ],
      ),
    );
  }
}
