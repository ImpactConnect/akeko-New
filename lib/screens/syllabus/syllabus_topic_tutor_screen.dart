import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../models/syllabus/syllabus.dart';
import '../../models/syllabus/syllabus_module.dart';
import '../../models/syllabus/syllabus_topic.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../widgets/math_markdown_body.dart';
import 'flashcards_review_screen.dart';

class _TutorMessage {
  final String sender; // 'user' | 'assistant'
  final String content;

  const _TutorMessage({required this.sender, required this.content});
}

/// Distraction-free native mobile Syllabus Lesson Canvas powered by `syllabusTopicTutor` & `generateTopicMasteryQuiz`.
/// Persists cross-device lesson threads in `users/{uid}/syllabuses/{syllabusId}/topic_chats/{topicId}`,
/// surfaces contextual Next-Step coaching, and auto-saves flashcards on quiz completion.
class SyllabusTopicTutorScreen extends StatefulWidget {
  final Syllabus syllabus;
  final SyllabusModule module;
  final SyllabusTopic topic;
  final String? initialAction; // 'teach' | 'prerequisite_rescue' | 'quiz'

  const SyllabusTopicTutorScreen({
    super.key,
    required this.syllabus,
    required this.module,
    required this.topic,
    this.initialAction,
  });

  @override
  State<SyllabusTopicTutorScreen> createState() => _SyllabusTopicTutorScreenState();
}

class _SyllabusTopicTutorScreenState extends State<SyllabusTopicTutorScreen> {
  final SyllabusService _service = SyllabusService();
  final TextEditingController _inputCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();

  late Syllabus _syllabus;
  late SyllabusModule _module;
  late SyllabusTopic _topic;

  final List<_TutorMessage> _messages = [];
  String _language = 'en';
  bool _loadingHistory = true;
  bool _busy = false;
  bool _showObjectives = false;

  static const List<Map<String, String>> _languages = [
    {'code': 'en', 'label': 'English'},
    {'code': 'yo', 'label': 'Yoruba'},
    {'code': 'ig', 'label': 'Igbo'},
    {'code': 'ha', 'label': 'Hausa'},
    {'code': 'pidgin', 'label': 'Pidgin'},
  ];

  @override
  void initState() {
    super.initState();
    _syllabus = widget.syllabus;
    _module = widget.module;
    _topic = widget.topic;
    _loadPersistedTopicChat(runInitialAction: true);
  }

  @override
  void dispose() {
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadPersistedTopicChat({bool runInitialAction = false}) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    setState(() {
      _loadingHistory = true;
      _messages.clear();
    });

    if (uid != null) {
      final saved = await _service.fetchTopicChatHistory(
        userId: uid,
        syllabusId: _syllabus.id,
        topicId: _topic.id,
      );
      if (mounted && saved.isNotEmpty) {
        _messages.addAll(
          saved.map((m) => _TutorMessage(sender: m['sender']!, content: m['content']!)),
        );
      }
    }

    if (!mounted) return;
    setState(() => _loadingHistory = false);

    if (runInitialAction) {
      if (widget.initialAction == 'quiz') {
        _openMasteryQuiz();
      } else if (widget.initialAction == 'prerequisite_rescue') {
        _runAction('prerequisite_rescue');
      } else if (widget.initialAction == 'teach' && _messages.isEmpty) {
        _runAction('teach');
      }
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  ({SyllabusModule mod, SyllabusTopic top})? get _nextTopicInSequence {
    final flat = <({SyllabusModule mod, SyllabusTopic top})>[];
    for (final m in _syllabus.modules) {
      for (final t in m.topics) {
        flat.add((mod: m, top: t));
      }
    }
    final idx = flat.indexWhere((e) => e.mod.id == _module.id && e.top.id == _topic.id);
    if (idx >= 0 && idx + 1 < flat.length) return flat[idx + 1];
    return null;
  }

  Future<void> _switchTopic(SyllabusModule mod, SyllabusTopic top) async {
    if (_syllabus.strictSequential && top.isLocked) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pass the current topic checkpoint to unlock this topic.')),
      );
      return;
    }
    setState(() {
      _module = mod;
      _topic = top;
      _showObjectives = false;
    });
    await _loadPersistedTopicChat();
  }

  void _openRoadmapSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.65,
          maxChildSize: 0.9,
          builder: (_, scrollController) {
            return Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 14, 12, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${_syllabus.subject} Roadmap',
                              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                            ),
                            Text(
                              '${_syllabus.masteredTopics}/${_syllabus.totalTopics} topics mastered (${_syllabus.progressPercentage}%)',
                              style: const TextStyle(fontSize: 12, color: Colors.grey),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(ctx),
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1),
                Expanded(
                  child: ListView(
                    controller: scrollController,
                    padding: const EdgeInsets.all(14),
                    children: [
                      for (final mod in _syllabus.modules) ...[
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: Text(
                            mod.title,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: Colors.grey,
                            ),
                          ),
                        ),
                        for (final top in mod.topics)
                          ListTile(
                            dense: true,
                            selected: mod.id == _module.id && top.id == _topic.id,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            leading: Icon(
                              top.isMastered
                                  ? Icons.check_circle_rounded
                                  : (_syllabus.strictSequential && top.isLocked)
                                      ? Icons.lock_outline
                                      : top.needsRevision
                                          ? Icons.warning_amber_rounded
                                          : Icons.play_circle_outline,
                              size: 20,
                              color: top.isMastered
                                  ? const Color(0xFF059669)
                                  : top.needsRevision
                                      ? Colors.amber.shade700
                                      : const Color(0xFF0A66C2),
                            ),
                            title: Text(
                              top.title,
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                            ),
                            trailing: top.mockScore != null
                                ? Text(
                                    '${top.mockScore}%',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  )
                                : top.weekNumber != null
                                    ? Text(
                                        'Wk ${top.weekNumber}',
                                        style: const TextStyle(fontSize: 11, color: Colors.grey),
                                      )
                                    : null,
                            onTap: () {
                              Navigator.pop(ctx);
                              _switchTopic(mod, top);
                            },
                          ),
                      ],
                    ],
                  ),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Future<void> _runAction(
    String action, {
    String? userMessage,
    List<String>? missedConcepts,
  }) async {
    if (_busy) return;
    final trimmed = (userMessage ?? '').trim();
    if (action == 'reply' && trimmed.isEmpty) return;

    final bubbleText = action == 'teach'
        ? 'Teach me "${_topic.title}" step-by-step.'
        : action == 'prerequisite_rescue'
            ? 'Refresh the prerequisite basics I need before "${_topic.title}".'
            : action == 'remediate'
                ? 'Walk me through a quick remedial lesson on what I missed in "${_topic.title}".'
                : trimmed;

    final historyPayload = _messages
        .take(8)
        .map((m) => {'sender': m.sender, 'content': m.content})
        .toList();

    setState(() {
      _busy = true;
      _messages.add(_TutorMessage(sender: 'user', content: bubbleText));
      if (action == 'reply') _inputCtrl.clear();
    });
    _scrollToBottom();

    try {
      final reply = await _service.callSyllabusTopicTutor(
        subject: _syllabus.subject,
        examType: _syllabus.term ?? _syllabus.examType,
        level: _syllabus.level,
        moduleTitle: _module.title,
        topicTitle: _topic.title,
        objectives: _topic.objectives,
        language: _language,
        action: action,
        history: historyPayload,
        userMessage: trimmed.isNotEmpty ? trimmed : null,
        missedConcepts: missedConcepts,
      );
      if (!mounted) return;
      setState(() {
        _messages.add(_TutorMessage(
          sender: 'assistant',
          content: reply.isNotEmpty
              ? reply
              : 'I could not generate an explanation right now. Please try again.',
        ));
      });
      _scrollToBottom();

      // Persist cross-device in Firestore (`topic_chats`)
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid != null) {
        await _service.saveTopicChatHistory(
          userId: uid,
          syllabusId: _syllabus.id,
          topicId: _topic.id,
          messages: _messages
              .map((m) => {'sender': m.sender, 'content': m.content})
              .toList(),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Tutor error: $e'), backgroundColor: Colors.red.shade700),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openMasteryQuiz() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _MasteryQuizSheet(
        service: _service,
        uid: uid,
        syllabus: _syllabus,
        module: _module,
        topic: _topic,
        onCompleted: (updatedSyllabus, passed, missedConcepts, runRescue) {
          setState(() {
            _syllabus = updatedSyllabus;
            final updatedMod = updatedSyllabus.modules.firstWhere(
              (m) => m.id == _module.id,
              orElse: () => _module,
            );
            _module = updatedMod;
            _topic = updatedMod.topics.firstWhere(
              (t) => t.id == _topic.id,
              orElse: () => _topic,
            );
          });

          if (runRescue) {
            _runAction('prerequisite_rescue');
          } else if (!passed && missedConcepts.isNotEmpty) {
            _runAction('remediate', missedConcepts: missedConcepts);
          } else if (passed) {
            final next = _nextTopicInSequence;
            if (next != null) {
              _switchTopic(next.mod, next.top);
            }
          }
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final nextMeta = _nextTopicInSequence;

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
      appBar: AppBar(
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _topic.title,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              '${_syllabus.subject} · ${_syllabus.progressPercentage}% mastered',
              style: const TextStyle(fontSize: 11, color: Colors.grey),
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.list_alt_rounded),
            tooltip: 'Switch Topic / Roadmap',
            onPressed: _openRoadmapSheet,
          ),
          PopupMenuButton<String>(
            icon: const Icon(Icons.translate_rounded),
            tooltip: 'Tutor Language',
            initialValue: _language,
            onSelected: (val) => setState(() => _language = val),
            itemBuilder: (_) => _languages
                .map((l) => PopupMenuItem(value: l['code'], child: Text(l['label']!)))
                .toList(),
          ),
          IconButton(
            icon: const Icon(Icons.style_outlined),
            tooltip: 'Flashcards',
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const FlashcardsReviewScreen()),
              );
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // Slim collapsible Objectives bar (collapsed by default!)
          if (_topic.objectives.isNotEmpty)
            Container(
              color: isDark ? const Color(0xFF151C2C) : Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  InkWell(
                    onTap: () => setState(() => _showObjectives = !_showObjectives),
                    child: Row(
                      children: [
                        Text(
                          '${_module.title}${_topic.weekNumber != null ? ' · Week ${_topic.weekNumber}' : ''}',
                          style: const TextStyle(fontSize: 11, color: Colors.grey),
                        ),
                        const Spacer(),
                        Text(
                          'Objectives (${_topic.objectives.length})',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF0A66C2),
                          ),
                        ),
                        Icon(
                          _showObjectives ? Icons.expand_less : Icons.expand_more,
                          size: 16,
                          color: const Color(0xFF0A66C2),
                        ),
                      ],
                    ),
                  ),
                  if (_showObjectives)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: _topic.objectives
                            .map((o) => Padding(
                                  padding: const EdgeInsets.only(bottom: 3),
                                  child: Text('• $o', style: const TextStyle(fontSize: 12)),
                                ))
                            .toList(),
                      ),
                    ),
                ],
              ),
            ),
          const Divider(height: 1),

          // Distraction-Free Lesson Stream
          Expanded(
            child: _loadingHistory
                ? const Center(child: CircularProgressIndicator())
                : _messages.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF0A66C2).withAlpha(25),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.school_rounded,
                                  size: 36,
                                  color: Color(0xFF0A66C2),
                                ),
                              ),
                              const SizedBox(height: 12),
                              Text(
                                _topic.title,
                                textAlign: TextAlign.center,
                                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'Get a clear step-by-step explanation with worked examples, then prove mastery with a quick 5-question quiz.',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 12.5, color: Colors.grey),
                              ),
                              const SizedBox(height: 18),
                              ElevatedButton.icon(
                                onPressed: _busy ? null : () => _runAction('teach'),
                                icon: const Icon(Icons.menu_book_rounded, size: 18),
                                label: const Text('Start Guided Lesson'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFF0A66C2),
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
                                ),
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 8,
                                alignment: WrapAlignment.center,
                                children: [
                                  TextButton(
                                    onPressed: _busy ? null : () => _runAction('prerequisite_rescue'),
                                    child: const Text('Refresh basics first'),
                                  ),
                                  TextButton(
                                    onPressed: _openMasteryQuiz,
                                    child: const Text('Skip to 5-Q Quiz'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      )
                    : ListView.builder(
                        controller: _scrollCtrl,
                        padding: const EdgeInsets.all(14),
                        itemCount: _messages.length + (_busy ? 1 : 0),
                        itemBuilder: (_, idx) {
                          if (idx == _messages.length) {
                            return const Padding(
                              padding: EdgeInsets.symmetric(vertical: 10),
                              child: Row(
                                children: [
                                  SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(strokeWidth: 2),
                                  ),
                                  SizedBox(width: 10),
                                  Text(
                                    'Akeko Tutor is writing your explanation...',
                                    style: TextStyle(fontSize: 12, color: Colors.grey),
                                  ),
                                ],
                              ),
                            );
                          }

                          final msg = _messages[idx];
                          final isUser = msg.sender == 'user';
                          return Align(
                            alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              padding: const EdgeInsets.all(12),
                              constraints: BoxConstraints(
                                maxWidth: MediaQuery.of(context).size.width * 0.88,
                              ),
                              decoration: BoxDecoration(
                                color: isUser
                                    ? const Color(0xFF0A66C2)
                                    : (isDark ? const Color(0xFF1E293B) : Colors.white),
                                borderRadius: BorderRadius.circular(14),
                                border: isUser
                                    ? null
                                    : Border.all(
                                        color: isDark ? Colors.white12 : const Color(0xFFE2E8F0),
                                      ),
                              ),
                              child: isUser
                                  ? Text(
                                      msg.content,
                                      style: const TextStyle(color: Colors.white, fontSize: 13.5),
                                    )
                                  : Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        MathMarkdownBody(data: msg.content),
                                        const Divider(height: 16),
                                        InkWell(
                                          onTap: _busy
                                              ? null
                                              : () => _runAction('prerequisite_rescue'),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Icon(
                                                Icons.help_outline_rounded,
                                                size: 14,
                                                color: Colors.amber.shade700,
                                              ),
                                              const SizedBox(width: 4),
                                              Text(
                                                'Confused? Refresh basics',
                                                style: TextStyle(
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w600,
                                                  color: Colors.amber.shade800,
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
                      ),
          ),

          // Contextual Single Next-Step Coaching Strip
          if (_messages.isNotEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              color: isDark ? const Color(0xFF1A2438) : const Color(0xFFF1F5F9),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _topic.isMastered
                          ? 'Topic Mastered ✓'
                          : 'Ready to check your understanding?',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: _topic.isMastered ? const Color(0xFF059669) : Colors.grey.shade700,
                      ),
                    ),
                  ),
                  if (_topic.isMastered && nextMeta != null)
                    ElevatedButton(
                      onPressed: () => _switchTopic(nextMeta.mod, nextMeta.top),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF059669),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                      ),
                      child: const Text('Next Topic →'),
                    )
                  else
                    ElevatedButton.icon(
                      onPressed: _openMasteryQuiz,
                      icon: const Icon(Icons.verified_rounded, size: 15),
                      label: const Text('Take 5-Q Quiz'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF059669),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                      ),
                    ),
                ],
              ),
            ),

          // Clean Composer
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF151C2C) : Colors.white,
                border: Border(
                  top: BorderSide(color: isDark ? Colors.white12 : const Color(0xFFE2E8F0)),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _inputCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (val) => _runAction('reply', userMessage: val),
                      decoration: InputDecoration(
                        hintText: 'Ask a follow-up or answer check-in...',
                        isDense: true,
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _busy
                        ? null
                        : () => _runAction('reply', userMessage: _inputCtrl.text),
                    icon: const Icon(Icons.send_rounded, size: 18),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MasteryQuizSheet extends StatefulWidget {
  final SyllabusService service;
  final String uid;
  final Syllabus syllabus;
  final SyllabusModule module;
  final SyllabusTopic topic;
  final void Function(
    Syllabus updated,
    bool passed,
    List<String> missedConcepts,
    bool runRescue,
  ) onCompleted;

  const _MasteryQuizSheet({
    required this.service,
    required this.uid,
    required this.syllabus,
    required this.module,
    required this.topic,
    required this.onCompleted,
  });

  @override
  State<_MasteryQuizSheet> createState() => _MasteryQuizSheetState();
}

class _MasteryQuizSheetState extends State<_MasteryQuizSheet> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _questions = [];
  int _passMark = 70;
  int _realCount = 0;
  final Map<String, int> _answers = {};
  bool _submitted = false;
  bool _submitting = false;
  int _scorePercent = 0;
  bool _passed = false;
  Syllabus? _updatedSyllabus;
  List<String> _missedConcepts = [];

  @override
  void initState() {
    super.initState();
    _loadQuiz();
  }

  Future<void> _loadQuiz() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.service.generateTopicMasteryQuiz(
        examType: widget.syllabus.term ?? widget.syllabus.examType,
        subject: widget.syllabus.subject,
        level: widget.syllabus.level,
        moduleTitle: widget.module.title,
        topicTitle: widget.topic.title,
        objectives: widget.topic.objectives,
        count: 5,
      );
      final rawQs = (res['questions'] as List<dynamic>?) ?? const [];
      setState(() {
        _questions = rawQs
            .whereType<Map>()
            .map((m) => Map<String, dynamic>.from(m))
            .toList();
        _passMark = (res['passMarkPercentage'] as num?)?.toInt() ?? 70;
        _realCount = (res['realPastQuestionCount'] as num?)?.toInt() ?? 0;
      });
    } catch (e) {
      setState(() => _error = 'Could not generate mastery quiz: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submitQuiz() async {
    if (_questions.isEmpty || _submitting) return;
    setState(() => _submitting = true);
    try {
      int correct = 0;
      final missed = <String>[];
      for (final q in _questions) {
        final qid = q['id'].toString();
        final correctIdx = (q['correctIndex'] as num?)?.toInt() ?? 0;
        if (_answers[qid] == correctIdx) {
          correct++;
        } else {
          missed.add('${q['conceptTag'] ?? widget.topic.title}: ${q['question'] ?? ''}');
        }
      }
      final score = ((correct / _questions.length) * 100).round();
      final passed = score >= _passMark;

      final updated = await widget.service.updateTopicStatus(
        userId: widget.uid,
        syllabusId: widget.syllabus.id,
        topicId: widget.topic.id,
        newStatus: passed ? TopicStatus.mastered : TopicStatus.needsRevision,
        mockScore: score,
      );

      // Silently auto-save deduplicated flashcards
      widget.service
          .saveFlashcardDeck(
            userId: widget.uid,
            syllabusId: widget.syllabus.id,
            subject: widget.syllabus.subject,
            topicId: widget.topic.id,
            topicTitle: widget.topic.title,
            questions: _questions,
          )
          .catchError((_) {});

      if (!mounted) return;
      setState(() {
        _scorePercent = score;
        _passed = passed;
        _missedConcepts = missed;
        _updatedSyllabus = updated;
        _submitted = true;
      });
    } catch (e) {
      setState(() => _error = 'Failed to save result: $e');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      height: MediaQuery.of(context).size.height * 0.88,
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF151C2C) : Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 10, 10),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Mastery Quiz: ${widget.topic.title}',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                      ),
                      Text(
                        'Pass mark: $_passMark%${_realCount > 0 ? ' · $_realCount verified past questions' : ''}',
                        style: const TextStyle(fontSize: 11, color: Colors.grey),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Text(_error!, style: TextStyle(color: Colors.red.shade700)),
                        ),
                      )
                    : ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (_submitted)
                            Container(
                              margin: const EdgeInsets.only(bottom: 14),
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: _passed
                                    ? const Color(0xFF059669).withAlpha(24)
                                    : Colors.amber.withAlpha(32),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: _passed ? const Color(0xFF059669) : Colors.amber.shade700,
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    _passed
                                        ? 'Topic Mastered! Score: $_scorePercent%'
                                        : 'Score: $_scorePercent% (Need $_passMark% to pass)',
                                    style: const TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  const Text(
                                    'Key cards were automatically saved to your Flashcards.',
                                    style: TextStyle(fontSize: 11.5, color: Colors.grey),
                                  ),
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      ElevatedButton(
                                        onPressed: () {
                                          Navigator.pop(context);
                                          if (_updatedSyllabus != null) {
                                            widget.onCompleted(
                                              _updatedSyllabus!,
                                              _passed,
                                              _missedConcepts,
                                              false,
                                            );
                                          }
                                        },
                                        style: ElevatedButton.styleFrom(
                                          backgroundColor: _passed
                                              ? const Color(0xFF059669)
                                              : const Color(0xFF0A66C2),
                                          foregroundColor: Colors.white,
                                        ),
                                        child: Text(
                                          _passed ? 'Continue Next Topic →' : 'Fix Missed Concepts',
                                        ),
                                      ),
                                      if (!_passed)
                                        OutlinedButton(
                                          onPressed: () {
                                            Navigator.pop(context);
                                            if (_updatedSyllabus != null) {
                                              widget.onCompleted(
                                                _updatedSyllabus!,
                                                false,
                                                _missedConcepts,
                                                true,
                                              );
                                            }
                                          },
                                          child: const Text('Refresh Basics'),
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          for (int i = 0; i < _questions.length; i++)
                            _buildQuestionCard(i, _questions[i], isDark),
                        ],
                      ),
          ),
          if (!_loading && _error == null && !_submitted)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: (_submitting || _answers.length < _questions.length)
                        ? null
                        : _submitQuiz,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0A66C2),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                    child: Text(
                      _submitting
                          ? 'Grading...'
                          : 'Submit Quiz (${_answers.length}/${_questions.length})',
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildQuestionCard(int idx, Map<String, dynamic> q, bool isDark) {
    final qid = q['id'].toString();
    final opts = ((q['options'] as List<dynamic>?) ?? const []).map((e) => e.toString()).toList();
    final correctIdx = (q['correctIndex'] as num?)?.toInt() ?? 0;
    final picked = _answers[qid];

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: isDark ? Colors.white12 : const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Question ${idx + 1}',
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey),
              ),
              Text(
                q['examBadge']?.toString() ?? 'Practice',
                style: TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.bold,
                  color: q['source'] == 'past_question'
                      ? const Color(0xFF059669)
                      : const Color(0xFF0A66C2),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          MathMarkdownBody(data: q['question']?.toString() ?? ''),
          const SizedBox(height: 10),
          for (int optIdx = 0; optIdx < opts.length; optIdx++)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: InkWell(
                onTap: _submitted ? null : () => setState(() => _answers[qid] = optIdx),
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10),
                    color: _submitted
                        ? (optIdx == correctIdx
                            ? const Color(0xFF059669).withAlpha(32)
                            : (picked == optIdx ? Colors.red.withAlpha(30) : null))
                        : (picked == optIdx ? const Color(0xFF0A66C2).withAlpha(28) : null),
                    border: Border.all(
                      color: _submitted
                          ? (optIdx == correctIdx
                              ? const Color(0xFF059669)
                              : (picked == optIdx ? Colors.red : Colors.grey.shade300))
                          : (picked == optIdx ? const Color(0xFF0A66C2) : Colors.grey.shade300),
                    ),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${String.fromCharCode(65 + optIdx)}. ',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      Expanded(child: MathMarkdownBody(data: opts[optIdx])),
                    ],
                  ),
                ),
              ),
            ),
          if (_submitted && (q['explanation'] ?? '').toString().isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              'Explanation: ${q['explanation']}',
              style: const TextStyle(fontSize: 12, color: Colors.grey),
            ),
          ],
        ],
      ),
    );
  }
}
