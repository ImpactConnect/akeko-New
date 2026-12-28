import 'dart:async';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import '../../models/syllabus/syllabus.dart';
import '../../models/syllabus/syllabus_module.dart';
import '../../models/syllabus/syllabus_topic.dart';
import '../../routes/app_routes.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import '../../widgets/math_markdown_body.dart';
import '../../widgets/tutoring/exam_questions_popup.dart';
import '../../widgets/tutoring/inline_mastery_check_card.dart';
import '../../widgets/tutoring/tutor_inline_diagram_card.dart';
import '../../widgets/tutoring/tutor_message_action_bar.dart';
import '../../widgets/tutoring/tutor_response_parser.dart';
import 'flashcards_review_screen.dart';

class _TutorMessage {
  final String id;
  final String sender; // 'user' | 'assistant'
  final String content;
  final Map<String, dynamic>? masteryCheck;
  final List<Map<String, dynamic>> suggestedVisuals;
  final List<Map<String, dynamic>> generatedVisuals;
  final Map<String, dynamic>? visualPlacement;
  final String? voiceUrl;

  const _TutorMessage({
    required this.id,
    required this.sender,
    required this.content,
    this.masteryCheck,
    this.suggestedVisuals = const [],
    this.generatedVisuals = const [],
    this.visualPlacement,
    this.voiceUrl,
  });

  _TutorMessage copyWith({
    List<Map<String, dynamic>>? generatedVisuals,
    String? voiceUrl,
  }) {
    return _TutorMessage(
      id: id,
      sender: sender,
      content: content,
      masteryCheck: masteryCheck,
      suggestedVisuals: suggestedVisuals,
      generatedVisuals: generatedVisuals ?? this.generatedVisuals,
      visualPlacement: visualPlacement,
      voiceUrl: voiceUrl ?? this.voiceUrl,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'sender': sender,
      'content': content,
      if (masteryCheck != null) 'masteryCheck': masteryCheck,
      if (suggestedVisuals.isNotEmpty) 'suggestedVisuals': suggestedVisuals,
      if (generatedVisuals.isNotEmpty) 'generatedVisuals': generatedVisuals,
      if (visualPlacement != null) 'visualPlacement': visualPlacement,
      if (voiceUrl != null && voiceUrl!.isNotEmpty) 'voiceUrl': voiceUrl,
    };
  }

  factory _TutorMessage.fromMap(Map<String, dynamic> m, int fallbackIndex) {
    final visuals = TutorResponseParser.extractSuggestedVisuals(m);
    final rawGen = m['generatedVisuals'];
    final genList = rawGen is List
        ? rawGen
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList()
        : <Map<String, dynamic>>[];

    return _TutorMessage(
      id: (m['id'] ?? 'm_$fallbackIndex').toString(),
      sender: m['sender']?.toString() == 'user' ? 'user' : 'assistant',
      content: (m['content'] ?? '').toString(),
      masteryCheck: m['masteryCheck'] is Map
          ? Map<String, dynamic>.from(m['masteryCheck'] as Map)
          : null,
      suggestedVisuals: visuals,
      generatedVisuals: genList,
      visualPlacement: m['visualPlacement'] is Map
          ? Map<String, dynamic>.from(m['visualPlacement'] as Map)
          : null,
      voiceUrl: m['voiceUrl']?.toString(),
    );
  }
}

/// Distraction-free native mobile Syllabus Lesson Canvas powered by
/// `syllabusTopicTutor`, `generateTutorVisualIllustration`, and
/// `generateTopicMasteryQuiz`. Supports step-by-step objective progression,
/// interleaved textbook diagrams with pinch-zoom, inline Check Your
/// Understanding MCQs, Listen (TTS), Exam Questions popup, and PDF export.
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
  State<SyllabusTopicTutorScreen> createState() =>
      _SyllabusTopicTutorScreenState();
}

class _SyllabusTopicTutorScreenState extends State<SyllabusTopicTutorScreen> {
  final SyllabusService _service = SyllabusService();
  final TextEditingController _inputCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();
  final AudioPlayer _audioPlayer = AudioPlayer();
  StreamSubscription<PlayerState>? _playerSub;

  late Syllabus _syllabus;
  late SyllabusModule _module;
  late SyllabusTopic _topic;

  final List<_TutorMessage> _messages = [];
  String _language = 'en';
  bool _loadingHistory = true;
  bool _busy = false;
  bool _exportingPdf = false;
  bool _showObjectives = false;
  int _activeStepIndex = 0;

  // Diagram state & quota
  bool _includeDiagrams = true;
  int _diagramCreditCost = 3;
  bool _isProUnlimited = false;
  int _proDailyLimit = 8;
  int _proUsedToday = 0;
  int _spendableCredits = 0;
  int _autoPaidVisualCount = 0;
  bool _quotaExceededHit = false;
  final Set<String> _generatingVisualKeys = {};
  final Set<String> _autoExpandedVisualKeys = {};
  final Map<String, String> _visualErrors = {};

  // TTS state
  String? _speakingMessageId;
  String? _loadingAudioMessageId;

  String get _topicSessionId =>
      'syl_${_syllabus.id}_${_topic.id}'.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');

  @override
  void initState() {
    super.initState();
    _syllabus = widget.syllabus;
    _module = widget.module;
    _topic = widget.topic;
    _playerSub = _audioPlayer.playerStateStream.listen((state) {
      if (state.processingState == ProcessingState.completed && mounted) {
        setState(() => _speakingMessageId = null);
      }
    });
    _loadVisualPricing();
    _loadPersistedTopicChat(runInitialAction: true);
  }

  @override
  void dispose() {
    _playerSub?.cancel();
    _audioPlayer.dispose();
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadVisualPricing() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final pricing = await _service.fetchVisualPricingAndUsage(uid);
    if (!mounted) return;
    setState(() {
      _diagramCreditCost = (pricing['creditCost'] as num?)?.toInt() ?? 3;
      _isProUnlimited = pricing['isUnlimited'] == true;
      _proDailyLimit = (pricing['proDailyLimit'] as num?)?.toInt() ?? 8;
      _proUsedToday = (pricing['usedToday'] as num?)?.toInt() ?? 0;
      _spendableCredits = (pricing['spendableCredits'] as num?)?.toInt() ?? 0;
    });
  }

  Future<void> _loadPersistedTopicChat({bool runInitialAction = false}) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    setState(() {
      _loadingHistory = true;
      _messages.clear();
      _activeStepIndex = 0;
    });

    if (uid != null) {
      final saved = await _service.fetchRichTopicChatHistory(
        userId: uid,
        syllabusId: _syllabus.id,
        topicId: _topic.id,
      );
      if (mounted && saved.isNotEmpty) {
        for (var i = 0; i < saved.length; i++) {
          _messages.add(_TutorMessage.fromMap(saved[i], i));
        }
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
        _runAction(_topic.objectives.length > 1 ? 'teach_step' : 'teach', stepIndex: 0);
      }
    }
  }

  Future<void> _persistChatHistory() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    await _service.saveRichTopicChatHistory(
      userId: uid,
      syllabusId: _syllabus.id,
      topicId: _topic.id,
      messages: _messages.map((m) => m.toMap()).toList(),
    );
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
    final idx = flat.indexWhere(
      (e) => e.mod.id == _module.id && e.top.id == _topic.id,
    );
    if (idx >= 0 && idx + 1 < flat.length) return flat[idx + 1];
    return null;
  }

  Future<void> _switchTopic(SyllabusModule mod, SyllabusTopic top) async {
    if (_syllabus.strictSequential && top.isLocked) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Pass the current topic checkpoint to unlock this topic.'),
        ),
      );
      return;
    }
    await _audioPlayer.stop();
    setState(() {
      _module = mod;
      _topic = top;
      _showObjectives = false;
      _speakingMessageId = null;
      _loadingAudioMessageId = null;
    });
    await _loadPersistedTopicChat();
  }

  void _openRoadmapSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        final isDark = Theme.of(ctx).brightness == Brightness.dark;
        final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
        final teal =
            isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.65,
          maxChildSize: 0.9,
          builder: (_, scrollController) {
            return Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 4, 12, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${_syllabus.subject} Roadmap',
                              style: AppTextStyles.heading2(ctx),
                            ),
                            Text(
                              '${_syllabus.masteredTopics}/${_syllabus.totalTopics} topics mastered (${_syllabus.progressPercentage}%)',
                              style: AppTextStyles.caption(ctx),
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
                            style: AppTextStyles.caption(ctx).copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        for (final top in mod.topics)
                          ListTile(
                            dense: true,
                            selected:
                                mod.id == _module.id && top.id == _topic.id,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(10),
                            ),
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
                                  ? teal
                                  : top.needsRevision
                                      ? AppColors.warningYellow
                                      : accent,
                            ),
                            title: Text(
                              top.title,
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            trailing: top.mockScore != null
                                ? Text(
                                    '${top.mockScore}%',
                                    style: AppTextStyles.monoMetric(
                                      ctx,
                                      fontSize: 12.5,
                                    ),
                                  )
                                : top.weekNumber != null
                                    ? Text(
                                        'Wk ${top.weekNumber}',
                                        style: AppTextStyles.caption(ctx),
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
    int? stepIndex,
  }) async {
    if (_busy) return;
    final trimmed = (userMessage ?? '').trim();
    if (action == 'reply' && trimmed.isEmpty) return;

    final effectiveStep = stepIndex ?? _activeStepIndex;
    final stepTitle = (_topic.objectives.isNotEmpty &&
            effectiveStep >= 0 &&
            effectiveStep < _topic.objectives.length)
        ? _topic.objectives[effectiveStep]
        : null;

    final bubbleText = action == 'teach_step' && stepTitle != null
        ? 'Teach Step ${effectiveStep + 1}: $stepTitle'
        : action == 'teach'
            ? 'Teach me "${_topic.title}" step-by-step.'
            : action == 'prerequisite_rescue'
                ? 'Refresh the prerequisite basics I need before "${_topic.title}".'
                : action == 'remediate'
                    ? 'Walk me through a quick remedial lesson on what I missed in "${_topic.title}".'
                    : trimmed;

    final historyPayload = _messages
        .skip(_messages.length > 8 ? _messages.length - 8 : 0)
        .map((m) => {'sender': m.sender, 'content': m.content})
        .toList();

    setState(() {
      _busy = true;
      if (stepIndex != null) _activeStepIndex = stepIndex;
      _messages.add(
        _TutorMessage(
          id: 'u_${DateTime.now().millisecondsSinceEpoch}',
          sender: 'user',
          content: bubbleText,
        ),
      );
      if (action == 'reply') _inputCtrl.clear();
    });
    _scrollToBottom();

    try {
      final learningSteps = _topic.objectives
          .asMap()
          .entries
          .map((e) => {'index': e.key, 'title': e.value})
          .toList();

      final data = await _service.callSyllabusTopicTutorFull(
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
        diagramMode: _includeDiagrams ? 'auto_inline' : 'text_only',
        learningSteps: learningSteps,
        activeStepIndex: action == 'teach_step' ? effectiveStep : null,
        focusedSubtopic: stepTitle,
      );

      final reply = (data['reply'] ?? '').toString().trim();
      final visuals = TutorResponseParser.extractSuggestedVisuals(data);
      final masteryCheck = data['masteryCheck'] is Map
          ? Map<String, dynamic>.from(data['masteryCheck'] as Map)
          : null;
      final visualPlacement = data['visualPlacement'] is Map
          ? Map<String, dynamic>.from(data['visualPlacement'] as Map)
          : null;

      if (!mounted) return;
      setState(() {
        _messages.add(
          _TutorMessage(
            id: 'a_${DateTime.now().millisecondsSinceEpoch}',
            sender: 'assistant',
            content: reply.isNotEmpty
                ? reply
                : 'I could not generate an explanation right now. Please try again.',
            masteryCheck: masteryCheck,
            suggestedVisuals: visuals,
            visualPlacement: visualPlacement,
          ),
        );
      });
      _scrollToBottom();
      await _persistChatHistory();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(TutorResponseParser.cleanErrorMessage('$e')),
          backgroundColor: Theme.of(context).colorScheme.error,
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _requestDiagram(
    int msgIndex,
    Map<String, dynamic> visual, {
    bool silentAuto = false,
  }) async {
    if (msgIndex < 0 || msgIndex >= _messages.length) return;
    final msg = _messages[msgIndex];
    final conceptKey =
        (visual['conceptKey'] ?? visual['title'] ?? 'diagram').toString();
    final genKey = '${msg.id}:$conceptKey';
    if (_generatingVisualKeys.contains(genKey)) return;

    final title = (visual['title'] ?? 'Textbook Diagram').toString();
    setState(() {
      _generatingVisualKeys.add(genKey);
      _visualErrors.remove(genKey);
    });

    try {
      final res = await _service.generateTutorVisualIllustration(
        source: 'syllabus',
        sessionId: _topicSessionId,
        messageId: msg.id,
        conceptKey: conceptKey,
        title: title,
        prompt: (visual['prompt'] ?? title).toString(),
        subject: _syllabus.subject,
        level: _syllabus.level,
      );

      final imageUrl = (res['imageUrl'] ?? res['image_url'] ?? '').toString();
      if (imageUrl.isNotEmpty && mounted) {
        final updatedGen = List<Map<String, dynamic>>.from(msg.generatedVisuals)
          ..removeWhere((g) => g['conceptKey'] == conceptKey)
          ..add({
            'conceptKey': conceptKey,
            'title': (res['title'] ?? title).toString(),
            'imageUrl': imageUrl,
            'fromCache': res['fromCache'] == true,
          });
        setState(() {
          _messages[msgIndex] = msg.copyWith(generatedVisuals: updatedGen);
          if (res['fromCache'] != true) {
            if (_isProUnlimited) {
              _proUsedToday += 1;
            } else {
              final charged =
                  (res['creditsCharged'] as num?)?.toInt() ?? _diagramCreditCost;
              _spendableCredits = (_spendableCredits - charged).clamp(0, 999999);
            }
          }
        });
        await _persistChatHistory();
      }
    } catch (e) {
      if (!mounted) return;
      final raw = e.toString();
      final isQuota = raw.toUpperCase().contains('QUOTA_EXCEEDED');
      final clean = TutorResponseParser.cleanErrorMessage(raw);
      setState(() {
        _visualErrors[genKey] = clean;
        if (isQuota) _quotaExceededHit = true;
      });
      if (!silentAuto) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(clean),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _generatingVisualKeys.remove(genKey));
    }
  }

  Future<void> _toggleSpeakMessage(int msgIndex) async {
    if (msgIndex < 0 || msgIndex >= _messages.length) return;
    final msg = _messages[msgIndex];
    if (_speakingMessageId == msg.id) {
      await _audioPlayer.stop();
      if (mounted) setState(() => _speakingMessageId = null);
      return;
    }
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    await _audioPlayer.stop();
    setState(() {
      _speakingMessageId = null;
      _loadingAudioMessageId = msg.id;
    });

    try {
      var url = msg.voiceUrl ?? '';
      if (url.isEmpty) {
        url = await _service.generateTutorTtsUrl(
          uid: uid,
          sessionId: _topicSessionId,
          text: msg.content,
          language: _language,
        );
        if (mounted) {
          setState(() {
            _messages[msgIndex] = msg.copyWith(voiceUrl: url);
          });
        }
      }
      await _audioPlayer.setUrl(url);
      if (!mounted) return;
      setState(() {
        _loadingAudioMessageId = null;
        _speakingMessageId = msg.id;
      });
      await _audioPlayer.play();
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadingAudioMessageId = null;
          _speakingMessageId = null;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(TutorResponseParser.cleanErrorMessage('$e'))),
        );
      }
    }
  }

  void _openExamQuestions(String msgId, String content) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => ExamQuestionsPopup(
        sessionId: _topicSessionId,
        messageId: msgId,
        subject: _syllabus.subject,
        topic: _topic.title,
        level: _syllabus.level,
        conceptTitle: _topic.title,
        responseExcerpt: content,
        language: _language,
        onRemediateGaps: (missed) {
          final tags = missed
              .map((e) => (e['conceptTag'] ?? e['question'] ?? '').toString())
              .where((e) => e.isNotEmpty)
              .toList();
          _runAction('remediate', missedConcepts: tags);
        },
      ),
    );
  }

  Future<void> _exportTopicPdf() async {
    if (_exportingPdf || _messages.isEmpty) return;
    setState(() => _exportingPdf = true);
    try {
      final doc = pw.Document();
      final widgets = <pw.Widget>[
        pw.Text(
          _topic.title,
          style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold),
        ),
        pw.SizedBox(height: 4),
        pw.Text(
          '${_syllabus.subject} • ${_syllabus.level} • ${_module.title}',
          style: const pw.TextStyle(fontSize: 11, color: PdfColors.grey700),
        ),
        if (_topic.objectives.isNotEmpty) ...[
          pw.SizedBox(height: 10),
          pw.Text(
            'Learning Objectives',
            style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold),
          ),
          for (final obj in _topic.objectives)
            pw.Padding(
              padding: const pw.EdgeInsets.only(top: 2),
              child: pw.Text('• $obj', style: const pw.TextStyle(fontSize: 10)),
            ),
        ],
        pw.Divider(height: 18),
      ];

      for (final msg in _messages) {
        widgets.add(
          pw.Padding(
            padding: const pw.EdgeInsets.only(bottom: 8),
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  msg.sender == 'user' ? 'Student' : 'Akeko AI Tutor',
                  style: pw.TextStyle(
                    fontSize: 10,
                    fontWeight: pw.FontWeight.bold,
                    color: msg.sender == 'user'
                        ? PdfColors.blue800
                        : PdfColors.teal800,
                  ),
                ),
                pw.SizedBox(height: 3),
                pw.Text(
                  msg.content.replaceAll(RegExp(r'[#*`_]'), ''),
                  style: const pw.TextStyle(fontSize: 10.5, lineSpacing: 2.5),
                ),
              ],
            ),
          ),
        );

        for (final gen in msg.generatedVisuals) {
          final url = (gen['imageUrl'] ?? '').toString();
          if (url.isEmpty) continue;
          try {
            final resp = await http
                .get(Uri.parse(url))
                .timeout(const Duration(seconds: 15));
            if (resp.statusCode == 200 && resp.bodyBytes.isNotEmpty) {
              final img = pw.MemoryImage(resp.bodyBytes);
              widgets.add(
                pw.Padding(
                  padding: const pw.EdgeInsets.symmetric(vertical: 8),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text(
                        'Diagram: ${gen['title'] ?? 'Illustration'}',
                        style: pw.TextStyle(
                          fontSize: 9.5,
                          fontWeight: pw.FontWeight.bold,
                        ),
                      ),
                      pw.SizedBox(height: 4),
                      pw.Center(
                        child: pw.Image(img, height: 200, fit: pw.BoxFit.contain),
                      ),
                    ],
                  ),
                ),
              );
            }
          } catch (_) {}
        }
      }

      doc.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(28),
          build: (_) => widgets,
        ),
      );
      await Printing.layoutPdf(
        name: '${_topic.title.replaceAll(RegExp(r'[^a-zA-Z0-9]+'), '_')}_lesson.pdf',
        onLayout: (_) async => doc.save(),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('PDF export failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _exportingPdf = false);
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

  Future<void> _pickLanguage() async {
    final chosen = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text('Tutor Language', style: AppTextStyles.heading2(ctx)),
              ),
            ),
            ...kTutorLanguages.map((lang) => ListTile(
                  title: Text(lang.label),
                  trailing: lang.code == _language
                      ? Icon(
                          Icons.check_circle_rounded,
                          color: Theme.of(ctx).colorScheme.primary,
                        )
                      : null,
                  onTap: () => Navigator.pop(ctx, lang.code),
                )),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (chosen != null && chosen != _language) {
      setState(() => _language = chosen);
    }
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final cardBg = isDark ? AppColors.darkCardBg : Colors.white;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final langOpt = tutorLanguageByCode(_language);
    final nextMeta = _nextTopicInSequence;
    final proRemaining =
        (_proDailyLimit - _proUsedToday).clamp(0, _proDailyLimit);
    final hasNextStep = _topic.objectives.length > 1 &&
        _activeStepIndex + 1 < _topic.objectives.length;

    return Scaffold(
      backgroundColor:
          isDark ? AppColors.darkGradientTop : AppColors.lightCanvas,
      appBar: AppBar(
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _topic.title,
              style: AppTextStyles.body(context).copyWith(
                fontSize: 15,
                fontWeight: FontWeight.w700,
              ),
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              '${_syllabus.subject} · ${_syllabus.progressPercentage}% mastered',
              style: AppTextStyles.caption(context).copyWith(fontSize: 12),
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
            tooltip: 'Lesson options',
            onSelected: (val) {
              switch (val) {
                case 'language':
                  _pickLanguage();
                  break;
                case 'flashcards':
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const FlashcardsReviewScreen(),
                    ),
                  );
                  break;
                case 'pdf':
                  _exportTopicPdf();
                  break;
              }
            },
            itemBuilder: (_) => [
              PopupMenuItem(
                value: 'language',
                child: ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.translate_rounded, size: 19),
                  title: Text('Language (${langOpt.label})'),
                ),
              ),
              const PopupMenuItem(
                value: 'flashcards',
                child: ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.style_outlined, size: 19),
                  title: Text('Flashcard Vault'),
                ),
              ),
              PopupMenuItem(
                value: 'pdf',
                enabled: !_exportingPdf && _messages.isNotEmpty,
                child: const ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.picture_as_pdf_outlined, size: 19),
                  title: Text('Export Lesson PDF'),
                ),
              ),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          // Diagram Toggle Strip
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            decoration: BoxDecoration(
              color: cardBg,
              border: Border(bottom: BorderSide(color: borderColor)),
            ),
            child: Row(
              children: [
                Icon(Icons.auto_awesome_mosaic_outlined, size: 16, color: accent),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _isProUnlimited
                        ? 'Diagrams · Pro ($proRemaining/$_proDailyLimit free today)'
                        : 'Diagrams · $_diagramCreditCost AI Credits / new',
                    style: AppTextStyles.caption(context).copyWith(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Switch.adaptive(
                  value: _includeDiagrams,
                  onChanged: (v) {
                    setState(() => _includeDiagrams = v);
                    if (uid != null) {
                      _service.saveDiagramModePreference(
                        uid,
                        v ? 'auto_expand' : 'off',
                      );
                    }
                  },
                ),
              ],
            ),
          ),

          // Step-by-Step Objective Stepper + Collapsible Objectives
          if (_topic.objectives.isNotEmpty)
            Container(
              color: cardBg,
              padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  InkWell(
                    onTap: () =>
                        setState(() => _showObjectives = !_showObjectives),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${_module.title}${_topic.weekNumber != null ? ' · Week ${_topic.weekNumber}' : ''}',
                            style: AppTextStyles.caption(context),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        Text(
                          'Objectives (${_topic.objectives.length})',
                          style: AppTextStyles.caption(context).copyWith(
                            fontWeight: FontWeight.w700,
                            color: accent,
                          ),
                        ),
                        Icon(
                          _showObjectives
                              ? Icons.expand_less
                              : Icons.expand_more,
                          size: 16,
                          color: accent,
                        ),
                      ],
                    ),
                  ),
                  if (_topic.objectives.length > 1) ...[
                    const SizedBox(height: 8),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: List.generate(_topic.objectives.length, (i) {
                          final active = i == _activeStepIndex;
                          return Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              visualDensity: VisualDensity.compact,
                              label: Text('Step ${i + 1}'),
                              selected: active,
                              onSelected: _busy
                                  ? null
                                  : (_) => _runAction(
                                        'teach_step',
                                        stepIndex: i,
                                      ),
                            ),
                          );
                        }),
                      ),
                    ),
                  ],
                  if (_showObjectives)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: _topic.objectives
                            .asMap()
                            .entries
                            .map((e) => Padding(
                                  padding: const EdgeInsets.only(bottom: 4),
                                  child: Text(
                                    '${e.key + 1}. ${e.value}',
                                    style: AppTextStyles.caption(context),
                                  ),
                                ))
                            .toList(),
                      ),
                    ),
                ],
              ),
            ),
          Divider(height: 1, color: borderColor),

          // Lesson Stream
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
                                  color: accent.withValues(alpha: 0.12),
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(
                                  Icons.school_rounded,
                                  size: 36,
                                  color: accent,
                                ),
                              ),
                              const SizedBox(height: 12),
                              Text(
                                _topic.title,
                                textAlign: TextAlign.center,
                                style: AppTextStyles.heading2(context),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'Get a clear step-by-step explanation with diagrams and worked examples, then prove mastery with a quick 5-question quiz.',
                                textAlign: TextAlign.center,
                                style: AppTextStyles.caption(context),
                              ),
                              const SizedBox(height: 18),
                              FilledButton.icon(
                                onPressed: _busy
                                    ? null
                                    : () => _runAction(
                                          _topic.objectives.length > 1
                                              ? 'teach_step'
                                              : 'teach',
                                          stepIndex: 0,
                                        ),
                                icon: const Icon(Icons.menu_book_rounded, size: 18),
                                label: Text(
                                  _topic.objectives.length > 1
                                      ? 'Start Step 1 of ${_topic.objectives.length}'
                                      : 'Start Guided Lesson',
                                ),
                                style: FilledButton.styleFrom(
                                  backgroundColor: accent,
                                  foregroundColor: isDark
                                      ? AppColors.darkAccentOnFill
                                      : Colors.white,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 22,
                                    vertical: 12,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 8,
                                alignment: WrapAlignment.center,
                                children: [
                                  TextButton(
                                    onPressed: _busy
                                        ? null
                                        : () => _runAction('prerequisite_rescue'),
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
                            return Padding(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              child: Row(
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
                                    'Akeko Tutor is writing your explanation...',
                                    style: AppTextStyles.caption(context),
                                  ),
                                ],
                              ),
                            );
                          }

                          final msg = _messages[idx];
                          final isUser = msg.sender == 'user';
                          final isLatest = idx == _messages.length - 1;

                          if (isUser) {
                            return Align(
                              alignment: Alignment.centerRight,
                              child: Container(
                                margin: const EdgeInsets.only(bottom: 12),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                constraints: BoxConstraints(
                                  maxWidth:
                                      MediaQuery.of(context).size.width * 0.84,
                                ),
                                decoration: BoxDecoration(
                                  color: accent,
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Text(
                                  msg.content,
                                  style: AppTextStyles.body(context).copyWith(
                                    fontSize: 14.5,
                                    color: isDark
                                        ? AppColors.darkAccentOnFill
                                        : Colors.white,
                                  ),
                                ),
                              ),
                            );
                          }

                          // Visual widgets for this syllabus message
                          final visualWidgets =
                              msg.suggestedVisuals.asMap().entries.map((entry) {
                            final vIdx = entry.key;
                            final vis = entry.value;
                            final cKey = (vis['conceptKey'] ??
                                    vis['title'] ??
                                    'diagram_$vIdx')
                                .toString();
                            final genKey = '${msg.id}:$cKey';
                            final isGen =
                                _generatingVisualKeys.contains(genKey);
                            final errText = _visualErrors[genKey];
                            final saved = msg.generatedVisuals.cast<Map<String, dynamic>?>().firstWhere(
                                  (g) => g?['conceptKey'] == cKey,
                                  orElse: () => null,
                                );
                            final title = (saved?['title'] ??
                                    vis['title'] ??
                                    'Textbook Diagram')
                                .toString();
                            final fromCache = saved?['fromCache'] == true ||
                                vis['cached'] == true;
                            final cost =
                                (vis['creditCost'] as num?)?.toInt() ??
                                    _diagramCreditCost;

                            final canAffordAuto = fromCache ||
                                _isProUnlimited ||
                                (_spendableCredits >= cost &&
                                    _autoPaidVisualCount < 8);

                            if (saved == null &&
                                _includeDiagrams &&
                                !_quotaExceededHit &&
                                !isGen &&
                                errText == null &&
                                canAffordAuto &&
                                !_autoExpandedVisualKeys.contains(genKey) &&
                                isLatest) {
                              _autoExpandedVisualKeys.add(genKey);
                              if (!fromCache && !_isProUnlimited) {
                                _autoPaidVisualCount += 1;
                              }
                              WidgetsBinding.instance.addPostFrameCallback((_) {
                                if (mounted) {
                                  _requestDiagram(idx, vis, silentAuto: true);
                                }
                              });
                            }

                            return TutorInlineDiagramCard(
                              title: title,
                              imageUrl: saved?['imageUrl']?.toString(),
                              isFromCache: fromCache,
                              isLoading: isGen,
                              errorMessage: errText,
                              creditCost: cost,
                              isProUnlimited: _isProUnlimited,
                              proDailyLimit: _proDailyLimit,
                              proUsedToday: _proUsedToday,
                              onGenerateOrRetry: () => _requestDiagram(idx, vis),
                              onUpgradeOrTopUp: () => Navigator.pushNamed(
                                context,
                                AppRoutes.aiCreditPurchase,
                              ),
                            );
                          }).toList();

                          final parsed = TutorResponseParser.segmentStudyResponse(
                            msg.content,
                          );
                          final afterBlockIndex = msg.visualPlacement != null
                              ? (msg.visualPlacement!['afterBlockIndex'] as num?)
                                  ?.toInt()
                              : null;
                          final split = visualWidgets.isNotEmpty
                              ? TutorResponseParser.splitAtVisualAnchor(
                                  parsed.mainBody,
                                  afterBlockIndex: afterBlockIndex,
                                )
                              : TutorMarkdownSplit(
                                  beforeVisuals: parsed.mainBody,
                                  afterVisuals: '',
                                );

                          return Container(
                            width: double.infinity,
                            margin: const EdgeInsets.only(bottom: 14),
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: cardBg,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: borderColor),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (split.beforeVisuals.isNotEmpty)
                                  MathMarkdownBody(data: split.beforeVisuals),
                                ...visualWidgets,
                                if (split.afterVisuals.isNotEmpty) ...[
                                  const SizedBox(height: 6),
                                  MathMarkdownBody(data: split.afterVisuals),
                                ],
                                if (parsed.examTraps != null)
                                  Container(
                                    width: double.infinity,
                                    margin: const EdgeInsets.only(top: 10),
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: accent.withValues(
                                        alpha: isDark ? 0.14 : 0.08,
                                      ),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: accent.withValues(alpha: 0.35),
                                      ),
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Icon(
                                              Icons.warning_amber_rounded,
                                              size: 15,
                                              color: accent,
                                            ),
                                            const SizedBox(width: 6),
                                            Text(
                                              'COMMON EXAM TRAPS',
                                              style: AppTextStyles.caption(context)
                                                  .copyWith(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w700,
                                                color: accent,
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        MathMarkdownBody(data: parsed.examTraps!),
                                      ],
                                    ),
                                  ),
                                if (parsed.closingNote != null)
                                  Container(
                                    width: double.infinity,
                                    margin: const EdgeInsets.only(top: 10),
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: teal.withValues(
                                        alpha: isDark ? 0.14 : 0.08,
                                      ),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: teal.withValues(alpha: 0.32),
                                      ),
                                    ),
                                    child: Row(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Icon(
                                          Icons.tips_and_updates_outlined,
                                          size: 16,
                                          color: teal,
                                        ),
                                        const SizedBox(width: 8),
                                        Expanded(
                                          child: MathMarkdownBody(
                                            data: parsed.closingNote!,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                if (msg.masteryCheck != null)
                                  InlineMasteryCheckCard(
                                    masteryCheck: msg.masteryCheck!,
                                    onAnswered: (isCorrect, conceptTag) {
                                      if (uid != null) {
                                        _service.recordInlineMasteryCheckResult(
                                          userId: uid,
                                          subject: _syllabus.subject,
                                          topic: _topic.title,
                                          conceptTag: conceptTag,
                                          isCorrect: isCorrect,
                                        );
                                      }
                                    },
                                    onClarify: (prompt) =>
                                        _runAction('reply', userMessage: prompt),
                                  ),
                                TutorMessageActionBar(
                                  isSpeaking: _speakingMessageId == msg.id,
                                  isLoadingAudio:
                                      _loadingAudioMessageId == msg.id,
                                  busy: _busy,
                                  onToggleListen: () =>
                                      _toggleSpeakMessage(idx),
                                  onSimplerAnalogy: () => _runAction(
                                    'reply',
                                    userMessage:
                                        'Can you explain this using a relatable everyday real-life analogy?',
                                  ),
                                  onMoreExamples: () => _runAction(
                                    'reply',
                                    userMessage:
                                        'Please give me 2 more worked step-by-step examples on this concept.',
                                  ),
                                  onExamQuestions: () =>
                                      _openExamQuestions(msg.id, msg.content),
                                  nextActionLabel: isLatest && hasNextStep
                                      ? 'Continue to Step ${_activeStepIndex + 2}/${_topic.objectives.length}'
                                      : null,
                                  onNextAction: isLatest && hasNextStep
                                      ? () => _runAction(
                                            'teach_step',
                                            stepIndex: _activeStepIndex + 1,
                                          )
                                      : null,
                                ),
                                const SizedBox(height: 8),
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
                                        color: accent,
                                      ),
                                      const SizedBox(width: 4),
                                      Text(
                                        'Confused? Refresh prerequisite basics',
                                        style: AppTextStyles.caption(context)
                                            .copyWith(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: accent,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
          ),

          // Contextual Next-Step Coaching Strip
          if (_messages.isNotEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(
                color: isDark ? AppColors.darkElevatedBg : AppColors.lightSurfaceAlt,
                border: Border(top: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _topic.isMastered
                          ? 'Topic Mastered ✓'
                          : 'Ready to check your mastery?',
                      style: AppTextStyles.caption(context).copyWith(
                        fontWeight: FontWeight.w700,
                        color: _topic.isMastered ? teal : null,
                      ),
                    ),
                  ),
                  if (_topic.isMastered && nextMeta != null)
                    FilledButton(
                      onPressed: () =>
                          _switchTopic(nextMeta.mod, nextMeta.top),
                      style: FilledButton.styleFrom(
                        backgroundColor: teal,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                      ),
                      child: const Text('Next Topic →'),
                    )
                  else
                    FilledButton.icon(
                      onPressed: _openMasteryQuiz,
                      icon: const Icon(Icons.verified_rounded, size: 15),
                      label: const Text('Take 5-Q Quiz'),
                      style: FilledButton.styleFrom(
                        backgroundColor: teal,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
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
                color: cardBg,
                border: Border(top: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _inputCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (val) =>
                          _runAction('reply', userMessage: val),
                      decoration: InputDecoration(
                        hintText: 'Ask a follow-up or answer check-in...',
                        isDense: true,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(24),
                        ),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 10,
                        ),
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
                        style: const TextStyle(fontSize: 12, color: Colors.grey),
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
                                    : Color(0xFF005A9C).withAlpha(32),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(
                                  color: _passed ? const Color(0xFF059669) : Color(0xFF005A9C),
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
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.grey),
              ),
              Text(
                q['examBadge']?.toString() ?? 'Practice',
                style: TextStyle(
                  fontSize: 12,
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
