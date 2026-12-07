import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../widgets/math_markdown_body.dart';
import '../../widgets/tutoring/exam_questions_popup.dart';

/// Native mobile Guided Tutor Session screen for Open Tutor, Upload Note, and Resumed Sessions.
/// Features a live clickable Study Outline / Note Summary sheet, full Chain-of-Conversation memory,
/// and a Wrap-Up 3-Question Exit Ticket that logs toward Streak & Study Goals.
class GuidedTutorSessionScreen extends StatefulWidget {
  final String sessionId;
  final String subject;
  final String topic;
  final String level;
  final String mode; // 'free_topic' | 'upload_note' | 'voice'
  final String language;

  const GuidedTutorSessionScreen({
    super.key,
    required this.sessionId,
    required this.subject,
    required this.topic,
    required this.level,
    this.mode = 'free_topic',
    this.language = 'en',
  });

  @override
  State<GuidedTutorSessionScreen> createState() => _GuidedTutorSessionScreenState();
}

class _GuidedTutorSessionScreenState extends State<GuidedTutorSessionScreen> {
  final SyllabusService _service = SyllabusService();
  final TextEditingController _inputCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();

  List<Map<String, dynamic>> _outline = [];
  String? _activeSectionId;
  String? _activeSubTopicId;
  String? _noteSummary;
  bool _sending = false;
  bool _wrapping = false;
  String? _generatingVisualMsgId;

  String? get _studentName => FirebaseAuth.instance.currentUser?.displayName;

  List<Map<String, String>> _segmentStudyResponse(String content) {
    final blocks = content.split(RegExp(r'\n{2,}'));
    final segments = <Map<String, String>>[];
    bool inTrap = false;

    void push(String kind, String text) {
      final clean = text.trim();
      if (clean.isEmpty) return;
      if (segments.isNotEmpty && segments.last['kind'] == kind) {
        segments.last['text'] = '${segments.last['text']}\n\n$clean';
      } else {
        segments.add({'kind': kind, 'text': clean});
      }
    }

    final trapStartRe = RegExp(
      r'^(?:#{1,4}\s*)?(?:\*\*)?(?:⚠️\s*)?(?:Common Exam Traps?|Exam Traps?|Watch Out|Key Exam Pitfalls?)\s*:?\*?\*?',
      caseSensitive: false,
    );
    final closingHeadingRe = RegExp(
      r'^(?:#{1,4}\s*)?(?:\*\*)?(?:💡\s*)?(?:Closing Note|Next Step(?:\s*\/\s*Check-In)?|Wrap-Up Prompt)\s*:?\*?\*?\s*',
      caseSensitive: false,
    );
    final closingHintRe = RegExp(
      r'(if you have any questions|feel free to ask|need further explanation|clarifications?|more examples?|real-life analogy|move on to the next)',
      caseSensitive: false,
    );

    for (int i = 0; i < blocks.length; i++) {
      final block = blocks[i].trim();
      if (block.isEmpty) continue;

      final strippedLead = block.replaceFirst(RegExp(r'^\s*[-*•]\s*'), '');
      final isTrapStart = trapStartRe.hasMatch(block) || trapStartRe.hasMatch(strippedLead);
      final isClosingHeading = closingHeadingRe.hasMatch(block);
      final isImplicitClosing =
          i == blocks.length - 1 && i > 0 && closingHintRe.hasMatch(block) && block.length <= 520;
      final isNewMajor = RegExp(r'^(?:#{1,4}\s|\*\*\d+\.|3\.|4\.)').hasMatch(block) && !isTrapStart;

      if (isClosingHeading || isImplicitClosing) {
        inTrap = false;
        final cleaned = block.replaceFirst(closingHeadingRe, '').trim();
        push('closing', cleaned.isNotEmpty ? cleaned : block);
        continue;
      }

      if (isTrapStart) {
        inTrap = true;
        final cleaned = strippedLead.replaceFirst(trapStartRe, '').trim();
        push('trap', cleaned.isNotEmpty ? cleaned : block);
        continue;
      }

      if (inTrap && !isNewMajor && RegExp(r'^[-*•]').hasMatch(block)) {
        push('trap', block);
        continue;
      }

      inTrap = false;
      push('body', block);
    }

    return segments.isNotEmpty ? segments : [{'kind': 'body', 'text': content}];
  }

  List<Map<String, dynamic>> _subTopicsOf(Map<String, dynamic> sec) {
    final raw = (sec['subTopics'] as List<dynamic>?) ?? const [];
    return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  @override
  void initState() {
    super.initState();
    _loadSessionMeta();
  }

  @override
  void dispose() {
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSessionMeta() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final snap = await FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(widget.sessionId)
        .get();
    if (!snap.exists || !mounted) return;
    final d = snap.data() ?? {};
    final rawOutline = (d['outline'] as List<dynamic>?) ?? const [];
    setState(() {
      _outline = rawOutline
          .whereType<Map>()
          .map((m) => Map<String, dynamic>.from(m))
          .toList();
      _activeSectionId = d['activeSectionId']?.toString();
      _activeSubTopicId = d['activeSubTopicId']?.toString();
      _noteSummary = d['noteSummary']?.toString();
    });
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

  Future<void> _sendMessage(String text) async {
    final clean = text.trim();
    if (clean.isEmpty || _sending) return;
    setState(() => _sending = true);
    _inputCtrl.clear();
    try {
      final res = await _service.runTutorSessionTurn(
        sessionId: widget.sessionId,
        action: 'chat',
        userMessage: clean,
        studentName: _studentName,
        language: widget.language,
      );
      final updatedOutline = (res['outline'] as List<dynamic>?) ?? const [];
      if (mounted && updatedOutline.isNotEmpty) {
        setState(() {
          _outline = updatedOutline
              .whereType<Map>()
              .map((m) => Map<String, dynamic>.from(m))
              .toList();
          _activeSectionId = res['activeSectionId']?.toString();
          _activeSubTopicId = res['activeSubTopicId']?.toString();
        });
      }
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Tutor error: $e'), backgroundColor: Colors.red.shade700),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _executeJumpToSection(String sectionId) async {
    if (_sending) return;
    setState(() => _sending = true);
    try {
      final res = await _service.runTutorSessionTurn(
        sessionId: widget.sessionId,
        action: 'jump_section',
        sectionId: sectionId,
        studentName: _studentName,
        language: widget.language,
      );
      final updatedOutline = (res['outline'] as List<dynamic>?) ?? const [];
      if (mounted) {
        setState(() {
          if (updatedOutline.isNotEmpty) {
            _outline = updatedOutline
                .whereType<Map>()
                .map((m) => Map<String, dynamic>.from(m))
                .toList();
          }
          _activeSectionId = res['activeSectionId']?.toString() ?? sectionId;
          _activeSubTopicId = res['activeSubTopicId']?.toString();
        });
      }
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not switch section: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _jumpToSection(String sectionId) async {
    if (_sending) return;
    // Completeness Guard: warn gently if current section has uncovered sub-topics
    final currentIdx = _outline.indexWhere((s) => s['id']?.toString() == _activeSectionId);
    if (currentIdx >= 0 && _activeSectionId != sectionId) {
      final currentSec = _outline[currentIdx];
      final subs = _subTopicsOf(currentSec);
      final uncovered = subs.where((st) => st['completed'] != true).toList();
      if (uncovered.isNotEmpty) {
        final targetSec = _outline.firstWhere(
          (s) => s['id']?.toString() == sectionId,
          orElse: () => {'title': 'Next Section'},
        );
        final nextSub = uncovered.first;
        final choice = await showDialog<String>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text(
              '${uncovered.length} Key Concept${uncovered.length == 1 ? '' : 's'} Remaining',
            ),
            content: Text(
              'You explored ${subs.length - uncovered.length}/${subs.length} concepts in '
              '"${currentSec['title']}".\n\nUncovered: ${uncovered.map((u) => u['title']).join(', ')}',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, 'skip'),
                child: Text('Skip to ${targetSec['title']}'),
              ),
              OutlinedButton(
                onPressed: () => Navigator.pop(ctx, 'summarize'),
                child: const Text('Cover Remaining Together'),
              ),
              ElevatedButton(
                onPressed: () => Navigator.pop(ctx, 'next_sub'),
                child: Text('Study ${nextSub['title']}'),
              ),
            ],
          ),
        );
        if (choice == 'next_sub') {
          await _studySubTopic(currentSec['id'].toString(), nextSub['id'].toString());
        } else if (choice == 'summarize') {
          await _summarizeRemaining(currentSec['id'].toString());
        } else if (choice == 'skip') {
          await _executeJumpToSection(sectionId);
        }
        return;
      }
    }
    await _executeJumpToSection(sectionId);
  }

  Future<void> _studySubTopic(String sectionId, String subTopicId) async {
    if (_sending) return;
    setState(() => _sending = true);
    try {
      final res = await _service.runTutorSessionTurn(
        sessionId: widget.sessionId,
        action: 'study_subtopic',
        sectionId: sectionId,
        subTopicId: subTopicId,
        studentName: _studentName,
        language: widget.language,
      );
      final updatedOutline = (res['outline'] as List<dynamic>?) ?? const [];
      if (mounted) {
        setState(() {
          if (updatedOutline.isNotEmpty) {
            _outline = updatedOutline
                .whereType<Map>()
                .map((m) => Map<String, dynamic>.from(m))
                .toList();
          }
          _activeSectionId = res['activeSectionId']?.toString() ?? sectionId;
          _activeSubTopicId = res['activeSubTopicId']?.toString() ?? subTopicId;
        });
      }
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not study concept: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _summarizeRemaining(String sectionId) async {
    if (_sending) return;
    setState(() => _sending = true);
    try {
      final res = await _service.runTutorSessionTurn(
        sessionId: widget.sessionId,
        action: 'summarize_remaining',
        sectionId: sectionId,
        studentName: _studentName,
        language: widget.language,
      );
      final updatedOutline = (res['outline'] as List<dynamic>?) ?? const [];
      if (mounted) {
        setState(() {
          if (updatedOutline.isNotEmpty) {
            _outline = updatedOutline
                .whereType<Map>()
                .map((m) => Map<String, dynamic>.from(m))
                .toList();
          }
          _activeSectionId = res['activeSectionId']?.toString() ?? sectionId;
          _activeSubTopicId = null;
        });
      }
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not cover remaining concepts: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _remediateGaps(List<Map<String, dynamic>> missedItems) async {
    if (_sending || missedItems.isEmpty) return;
    setState(() => _sending = true);
    try {
      final res = await _service.runTutorSessionTurn(
        sessionId: widget.sessionId,
        action: 'remediate_gaps',
        missedItems: missedItems,
        studentName: _studentName,
        language: widget.language,
      );
      final updatedOutline = (res['outline'] as List<dynamic>?) ?? const [];
      if (mounted && updatedOutline.isNotEmpty) {
        setState(() {
          _outline = updatedOutline
              .whereType<Map>()
              .map((m) => Map<String, dynamic>.from(m))
              .toList();
          _activeSectionId = res['activeSectionId']?.toString();
          _activeSubTopicId = res['activeSubTopicId']?.toString();
        });
      }
      _scrollToBottom();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not re-explain missed parts: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _openExamQuestionsPopup(String messageId, String responseContent) {
    String conceptTitle = widget.topic;
    final activeIdx = _outline.indexWhere((s) => s['id']?.toString() == _activeSectionId);
    if (activeIdx >= 0) {
      final sec = _outline[activeIdx];
      conceptTitle = (sec['title'] ?? widget.topic).toString();
      if (_activeSubTopicId != null) {
        for (final st in _subTopicsOf(sec)) {
          if (st['id']?.toString() == _activeSubTopicId) {
            conceptTitle = (st['title'] ?? conceptTitle).toString();
            break;
          }
        }
      }
    }

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => ExamQuestionsPopup(
        sessionId: widget.sessionId,
        messageId: messageId,
        subject: widget.subject,
        topic: widget.topic,
        level: widget.level,
        conceptTitle: conceptTitle,
        responseExcerpt: responseContent,
        language: widget.language,
        onRemediateGaps: _remediateGaps,
      ),
    );
  }

  Future<void> _requestVisualIllustration(
    String messageId,
    Map<String, dynamic> visual,
  ) async {
    if (_generatingVisualMsgId != null) return;
    final isCached = visual['cached'] == true;
    final creditCost = (visual['creditCost'] as num?)?.toInt() ?? 3;
    final title = (visual['title'] ?? 'Educational Illustration').toString();

    if (!isCached && creditCost > 0) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Generate HD Illustration?'),
          content: Text(
            'Generating "$title" uses $creditCost AI Credits (or 1 daily Pro visual slot). '
            'Standard text & diagrams remain free, and once generated this illustration is cached for future study.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text('Confirm ($creditCost Credits)'),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }

    if (!mounted) return;
    setState(() => _generatingVisualMsgId = messageId);
    try {
      await _service.generateTutorVisualIllustration(
        sessionId: widget.sessionId,
        messageId: messageId,
        conceptKey: (visual['conceptKey'] ?? title).toString(),
        title: title,
        prompt: (visual['prompt'] ?? title).toString(),
        subject: widget.subject,
        level: widget.level,
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceAll('INSUFFICIENT_CREDITS:', '').trim()),
          backgroundColor: Colors.red.shade700,
        ),
      );
    } finally {
      if (mounted) setState(() => _generatingVisualMsgId = null);
    }
  }

  Future<void> _addOutlineItem(String title, String summary) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final cleanTitle = title.trim();
    if (uid == null || cleanTitle.isEmpty) return;

    final updated = [
      ..._outline,
      <String, dynamic>{
        'id': 'sec_custom_${DateTime.now().millisecondsSinceEpoch}',
        'title': cleanTitle,
        'summary': summary.trim(),
        'completed': false,
      },
    ];
    setState(() => _outline = updated);
    await FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(widget.sessionId)
        .update({
      'outline': updated,
      'last_accessed': FieldValue.serverTimestamp(),
      'last_updated': FieldValue.serverTimestamp(),
    });
  }

  Map<String, dynamic>? _nextOutlineSection() {
    if (_outline.isEmpty) return null;
    if (_activeSectionId != null) {
      final idx = _outline.indexWhere((s) => s['id']?.toString() == _activeSectionId);
      if (idx >= 0 && idx + 1 < _outline.length) {
        return _outline[idx + 1];
      }
    }
    for (final s in _outline) {
      if (s['completed'] != true && s['id']?.toString() != _activeSectionId) {
        return s;
      }
    }
    return null;
  }

  void _openOutlineSheet() {
    final addTitleCtrl = TextEditingController();
    final addSummaryCtrl = TextEditingController();
    bool showAddForm = false;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (sheetCtx, setSheetState) {
            return DraggableScrollableSheet(
              expand: false,
              initialChildSize: 0.68,
              maxChildSize: 0.92,
              builder: (_, sc) {
                return ListView(
                  controller: sc,
                  padding: EdgeInsets.fromLTRB(
                    18,
                    18,
                    18,
                    18 + MediaQuery.of(sheetCtx).viewInsets.bottom,
                  ),
                  children: [
                    Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'Study Outline & Note Summary',
                            style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(Icons.close),
                        ),
                      ],
                    ),
                    if (_noteSummary != null && _noteSummary!.isNotEmpty) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0A66C2).withAlpha(18),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'NOTE SUMMARY',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: Color(0xFF0A66C2),
                              ),
                            ),
                            const SizedBox(height: 6),
                            MathMarkdownBody(data: _noteSummary!),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                    ],
                    const Text(
                      'TAP ANY SECTION TO STUDY IT NEXT',
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey),
                    ),
                    const SizedBox(height: 8),
                    for (int i = 0; i < _outline.length; i++) ...[
                      ListTile(
                        selected: _outline[i]['id'] == _activeSectionId,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        leading: Icon(
                          _outline[i]['completed'] == true
                              ? Icons.check_circle_rounded
                              : Icons.radio_button_unchecked,
                          color: _outline[i]['completed'] == true
                              ? const Color(0xFF059669)
                              : const Color(0xFF0A66C2),
                        ),
                        title: Text(
                          '${i + 1}. ${_outline[i]['title'] ?? ''}',
                          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.bold),
                        ),
                        subtitle: (_outline[i]['summary'] ?? '').toString().isNotEmpty
                            ? Text(_outline[i]['summary'].toString(), style: const TextStyle(fontSize: 12))
                            : null,
                        onTap: () {
                          Navigator.pop(ctx);
                          _jumpToSection(_outline[i]['id'].toString());
                        },
                      ),
                      for (int sIdx = 0; sIdx < _subTopicsOf(_outline[i]).length; sIdx++)
                        Padding(
                          padding: const EdgeInsets.only(left: 28),
                          child: ListTile(
                            dense: true,
                            visualDensity: VisualDensity.compact,
                            selected: _subTopicsOf(_outline[i])[sIdx]['id'] == _activeSubTopicId,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                            leading: Icon(
                              _subTopicsOf(_outline[i])[sIdx]['completed'] == true
                                  ? Icons.check_circle_rounded
                                  : Icons.radio_button_unchecked,
                              size: 16,
                              color: _subTopicsOf(_outline[i])[sIdx]['completed'] == true
                                  ? const Color(0xFF059669)
                                  : const Color(0xFF0A66C2),
                            ),
                            title: Text(
                              '${i + 1}${String.fromCharCode(97 + (sIdx % 26))}. ${_subTopicsOf(_outline[i])[sIdx]['title'] ?? ''}',
                              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                            ),
                            onTap: () {
                              Navigator.pop(ctx);
                              _studySubTopic(
                                _outline[i]['id'].toString(),
                                _subTopicsOf(_outline[i])[sIdx]['id'].toString(),
                              );
                            },
                          ),
                        ),
                    ],
                    const SizedBox(height: 12),
                    if (showAddForm)
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0A66C2).withAlpha(16),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF0A66C2).withAlpha(80)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Add to Study Outline',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                                color: Color(0xFF0A66C2),
                              ),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: addTitleCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Sub-topic title *',
                                isDense: true,
                                border: OutlineInputBorder(),
                              ),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: addSummaryCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Optional focus note',
                                isDense: true,
                                border: OutlineInputBorder(),
                              ),
                            ),
                            const SizedBox(height: 8),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                TextButton(
                                  onPressed: () => setSheetState(() => showAddForm = false),
                                  child: const Text('Cancel'),
                                ),
                                ElevatedButton(
                                  onPressed: () async {
                                    if (addTitleCtrl.text.trim().isEmpty) return;
                                    await _addOutlineItem(addTitleCtrl.text, addSummaryCtrl.text);
                                    addTitleCtrl.clear();
                                    addSummaryCtrl.clear();
                                    setSheetState(() => showAddForm = false);
                                  },
                                  child: const Text('Add'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      )
                    else
                      OutlinedButton.icon(
                        onPressed: () => setSheetState(() => showAddForm = true),
                        icon: const Icon(Icons.add_rounded, size: 18),
                        label: const Text('Add to Outline'),
                      ),
                  ],
                );
              },
            );
          },
        );
      },
    );
  }

  Future<void> _wrapUpSession() async {
    if (_wrapping) return;
    setState(() => _wrapping = true);
    try {
      final res = await _service.runTutorSessionTurn(
        sessionId: widget.sessionId,
        action: 'wrap_up',
        language: widget.language,
      );
      if (!mounted) return;
      final recap = res['recap']?.toString() ?? 'Great session!';
      final takeaways = ((res['keyTakeaways'] as List<dynamic>?) ?? const [])
          .map((e) => e.toString())
          .toList();
      final quiz = ((res['exitQuiz'] as List<dynamic>?) ?? const [])
          .whereType<Map>()
          .map((m) => Map<String, dynamic>.from(m))
          .toList();

      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Session Recap & Exit Ticket'),
          content: SizedBox(
            width: 440,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(recap, style: const TextStyle(fontSize: 13)),
                  if (takeaways.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    const Text('Key Takeaways:', style: TextStyle(fontWeight: FontWeight.bold)),
                    for (final t in takeaways)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text('• $t', style: const TextStyle(fontSize: 12)),
                      ),
                  ],
                  if (quiz.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text(
                      'Quick Recall Questions:',
                      style: TextStyle(fontWeight: FontWeight.bold),
                    ),
                    for (int i = 0; i < quiz.length; i++)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${i + 1}. ${quiz[i]['question'] ?? ''}',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                            ),
                            Text(
                              'Answer: ${((quiz[i]['options'] as List?) ?? const []).elementAtOrNull((quiz[i]['correctIndex'] as num?)?.toInt() ?? 0) ?? ''}',
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: Color(0xFF059669),
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Done'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not wrap up session: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _wrapping = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    if (uid == null) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.topic)),
        body: const Center(child: Text('Please sign in to continue your study session.')),
      );
    }

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
      appBar: AppBar(
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.topic,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              '${widget.subject} · ${widget.level}',
              style: const TextStyle(fontSize: 11, color: Colors.grey),
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        actions: [
          if (_outline.isNotEmpty || (_noteSummary ?? '').isNotEmpty)
            IconButton(
              icon: const Icon(Icons.list_alt_rounded),
              tooltip: 'Study Outline',
              onPressed: _openOutlineSheet,
            ),
          TextButton.icon(
            onPressed: _wrapping ? null : _wrapUpSession,
            icon: _wrapping
                ? const SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.verified_rounded, size: 16, color: Color(0xFF059669)),
            label: const Text(
              'Recap',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF059669)),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: FirebaseFirestore.instance
                  .collection('users')
                  .doc(uid)
                  .collection('tutor_sessions')
                  .doc(widget.sessionId)
                  .collection('messages')
                  .orderBy('timestamp', descending: false)
                  .snapshots(),
              builder: (context, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                final docs = snap.data?.docs ?? const [];
                if (docs.isEmpty) {
                  return const Center(
                    child: Text('Send a message below to begin studying.'),
                  );
                }

                return ListView.builder(
                  controller: _scrollCtrl,
                  padding: const EdgeInsets.all(14),
                  itemCount: docs.length + (_sending ? 1 : 0),
                  itemBuilder: (_, idx) {
                    if (idx == docs.length) {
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
                            Text('Akeko Tutor is replying...', style: TextStyle(fontSize: 12)),
                          ],
                        ),
                      );
                    }

                    final m = docs[idx].data();
                    final msgId = docs[idx].id;
                    final sender = (m['sender'] ?? m['role'] ?? 'assistant').toString();
                    final content = (m['content'] ?? m['text'] ?? '').toString().trim();
                    if (content.isEmpty) return const SizedBox.shrink();
                    final isUser = sender == 'user';
                    final isGreeting = m['isGreeting'] == true ||
                        (idx == 0 && !isUser && m['isGreeting'] != false);
                    final isRecap = m['isRecap'] == true;
                    final showStudyActions = !isUser && !isGreeting && !isRecap;
                    final nextSec = showStudyActions && idx == docs.length - 1
                        ? _nextOutlineSection()
                        : null;
                    final imageUrl = (m['image_url'] ?? '').toString().trim();
                    final suggestedVisual = m['suggestedVisual'] is Map
                        ? Map<String, dynamic>.from(m['suggestedVisual'] as Map)
                        : null;
                    final visualTitle = (m['visualTitle'] ??
                            suggestedVisual?['title'] ??
                            'Educational Illustration')
                        .toString();
                    final visualFromCache = m['visualFromCache'] == true;

                    return Align(
                      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(12),
                        constraints: BoxConstraints(
                          maxWidth: MediaQuery.of(context).size.width * 0.90,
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
                                content,
                                style: const TextStyle(color: Colors.white, fontSize: 13.5),
                              )
                            : Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  if (isGreeting) ...[
                                    Container(
                                      margin: const EdgeInsets.only(bottom: 8),
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF0A66C2).withAlpha(24),
                                        borderRadius: BorderRadius.circular(20),
                                      ),
                                      child: const Text(
                                        'Akeko AI · Session Orientation',
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                          color: Color(0xFF0A66C2),
                                        ),
                                      ),
                                    ),
                                    MathMarkdownBody(data: content),
                                  ] else if (showStudyActions)
                                    for (final seg in _segmentStudyResponse(content)) ...[
                                      if (seg['kind'] == 'trap')
                                        Container(
                                          width: double.infinity,
                                          margin: const EdgeInsets.symmetric(vertical: 6),
                                          padding: const EdgeInsets.all(10),
                                          decoration: BoxDecoration(
                                            color: Colors.amber.withAlpha(isDark ? 36 : 26),
                                            borderRadius: BorderRadius.circular(10),
                                            border: Border.all(
                                              color: Colors.amber.withAlpha(110),
                                            ),
                                          ),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              const Row(
                                                children: [
                                                  Icon(
                                                    Icons.warning_amber_rounded,
                                                    size: 15,
                                                    color: Colors.amber,
                                                  ),
                                                  SizedBox(width: 6),
                                                  Text(
                                                    'COMMON EXAM TRAPS',
                                                    style: TextStyle(
                                                      fontSize: 10.5,
                                                      fontWeight: FontWeight.bold,
                                                      color: Colors.amber,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              const SizedBox(height: 4),
                                              MathMarkdownBody(data: seg['text'] ?? ''),
                                            ],
                                          ),
                                        )
                                      else if (seg['kind'] == 'closing')
                                        Container(
                                          width: double.infinity,
                                          margin: const EdgeInsets.only(top: 6),
                                          padding: const EdgeInsets.all(10),
                                          decoration: BoxDecoration(
                                            color: const Color(0xFF0891B2).withAlpha(isDark ? 38 : 22),
                                            borderRadius: BorderRadius.circular(10),
                                            border: Border.all(
                                              color: const Color(0xFF0891B2).withAlpha(90),
                                            ),
                                          ),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              const Row(
                                                children: [
                                                  Icon(
                                                    Icons.tips_and_updates_outlined,
                                                    size: 14,
                                                    color: Color(0xFF0891B2),
                                                  ),
                                                  SizedBox(width: 6),
                                                  Text(
                                                    'NEXT STEP & CHECK-IN',
                                                    style: TextStyle(
                                                      fontSize: 10.5,
                                                      fontWeight: FontWeight.bold,
                                                      color: Color(0xFF0891B2),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              const SizedBox(height: 4),
                                              MathMarkdownBody(data: seg['text'] ?? ''),
                                            ],
                                          ),
                                        )
                                      else
                                        MathMarkdownBody(data: seg['text'] ?? ''),
                                    ]
                                  else
                                    MathMarkdownBody(data: content),
                                  if (imageUrl.isNotEmpty) ...[
                                    const SizedBox(height: 10),
                                    Container(
                                      clipBehavior: Clip.antiAlias,
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(12),
                                        border: Border.all(
                                          color: const Color(0xFF0A66C2).withAlpha(80),
                                        ),
                                      ),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Container(
                                            color: isDark
                                                ? const Color(0xFF0F172A)
                                                : const Color(0xFFF1F5F9),
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 10,
                                              vertical: 6,
                                            ),
                                            child: Row(
                                              children: [
                                                const Icon(
                                                  Icons.image_outlined,
                                                  size: 14,
                                                  color: Color(0xFF0A66C2),
                                                ),
                                                const SizedBox(width: 6),
                                                Expanded(
                                                  child: Text(
                                                    visualTitle,
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(
                                                      fontSize: 11,
                                                      fontWeight: FontWeight.bold,
                                                    ),
                                                  ),
                                                ),
                                                Text(
                                                  visualFromCache ? 'Library · Free' : 'HD Visual',
                                                  style: TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.bold,
                                                    color: visualFromCache
                                                        ? const Color(0xFF059669)
                                                        : const Color(0xFF0A66C2),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                          Container(
                                            color: Colors.white,
                                            width: double.infinity,
                                            padding: const EdgeInsets.all(6),
                                            child: Image.network(
                                              imageUrl,
                                              fit: BoxFit.contain,
                                              height: 220,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ] else if (showStudyActions && suggestedVisual != null) ...[
                                    const SizedBox(height: 10),
                                    SizedBox(
                                      width: double.infinity,
                                      child: ElevatedButton.icon(
                                        style: ElevatedButton.styleFrom(
                                          backgroundColor: suggestedVisual['cached'] == true
                                              ? const Color(0xFF059669)
                                              : const Color(0xFF0A66C2),
                                          foregroundColor: Colors.white,
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 12,
                                            vertical: 10,
                                          ),
                                          shape: RoundedRectangleBorder(
                                            borderRadius: BorderRadius.circular(10),
                                          ),
                                        ),
                                        onPressed: _generatingVisualMsgId != null
                                            ? null
                                            : () => _requestVisualIllustration(
                                                  msgId,
                                                  suggestedVisual,
                                                ),
                                        icon: _generatingVisualMsgId == msgId
                                            ? const SizedBox(
                                                width: 14,
                                                height: 14,
                                                child: CircularProgressIndicator(
                                                  strokeWidth: 2,
                                                  color: Colors.white,
                                                ),
                                              )
                                            : Icon(
                                                suggestedVisual['cached'] == true
                                                    ? Icons.auto_awesome
                                                    : Icons.image_outlined,
                                                size: 16,
                                              ),
                                        label: Text(
                                          _generatingVisualMsgId == msgId
                                              ? 'Generating Illustration...'
                                              : suggestedVisual['cached'] == true
                                                  ? 'View Illustration: ${suggestedVisual['title']} · Free'
                                                  : 'Generate Illustration · ${suggestedVisual['creditCost'] ?? 3} Credits',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                  if (showStudyActions && idx == docs.length - 1) ...[
                                    Builder(
                                      builder: (_) {
                                        final activeIdx = _outline.indexWhere(
                                          (s) => s['id']?.toString() == _activeSectionId,
                                        );
                                        if (activeIdx < 0) return const SizedBox.shrink();
                                        final activeSec = _outline[activeIdx];
                                        final subs = _subTopicsOf(activeSec);
                                        if (subs.isEmpty) return const SizedBox.shrink();
                                        final doneCount =
                                            subs.where((st) => st['completed'] == true).length;
                                        return Padding(
                                          padding: const EdgeInsets.only(top: 10),
                                          child: Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF0A66C2).withAlpha(14),
                                              borderRadius: BorderRadius.circular(10),
                                              border: Border.all(
                                                color: const Color(0xFF0A66C2).withAlpha(60),
                                              ),
                                            ),
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  'SECTION ${activeIdx + 1} CONCEPTS · $doneCount/${subs.length} EXPLORED',
                                                  style: const TextStyle(
                                                    fontSize: 10,
                                                    fontWeight: FontWeight.bold,
                                                    color: Color(0xFF0A66C2),
                                                  ),
                                                ),
                                                const SizedBox(height: 6),
                                                Wrap(
                                                  spacing: 6,
                                                  runSpacing: 6,
                                                  children: [
                                                    for (int sIdx = 0; sIdx < subs.length; sIdx++)
                                                      ActionChip(
                                                        visualDensity: VisualDensity.compact,
                                                        avatar: Icon(
                                                          subs[sIdx]['completed'] == true
                                                              ? Icons.check_circle_rounded
                                                              : Icons.radio_button_unchecked,
                                                          size: 14,
                                                          color: subs[sIdx]['completed'] == true
                                                              ? const Color(0xFF059669)
                                                              : const Color(0xFF0A66C2),
                                                        ),
                                                        label: Text(
                                                          '${activeIdx + 1}${String.fromCharCode(97 + (sIdx % 26))}. ${subs[sIdx]['title']}',
                                                          style: const TextStyle(fontSize: 11),
                                                        ),
                                                        onPressed: _sending
                                                            ? null
                                                            : () => _studySubTopic(
                                                                  activeSec['id'].toString(),
                                                                  subs[sIdx]['id'].toString(),
                                                                ),
                                                      ),
                                                  ],
                                                ),
                                              ],
                                            ),
                                          ),
                                        );
                                      },
                                    ),
                                  ],
                                  if (showStudyActions) ...[
                                    const SizedBox(height: 8),
                                    Wrap(
                                      spacing: 6,
                                      runSpacing: 6,
                                      children: [
                                        ActionChip(
                                          visualDensity: VisualDensity.compact,
                                          label: const Text('Clarify', style: TextStyle(fontSize: 11)),
                                          onPressed: _sending
                                              ? null
                                              : () => _sendMessage(
                                                    'Please clarify what you just explained in simpler, easier steps.',
                                                  ),
                                        ),
                                        ActionChip(
                                          visualDensity: VisualDensity.compact,
                                          label: const Text('More Examples', style: TextStyle(fontSize: 11)),
                                          onPressed: _sending
                                              ? null
                                              : () => _sendMessage(
                                                    'Please give me 2 more worked step-by-step examples on what we just covered.',
                                                  ),
                                        ),
                                        ActionChip(
                                          visualDensity: VisualDensity.compact,
                                          label: const Text('Analogy', style: TextStyle(fontSize: 11)),
                                          onPressed: _sending
                                              ? null
                                              : () => _sendMessage(
                                                    'Can you explain this using a relatable everyday real-life analogy?',
                                                  ),
                                        ),
                                        ActionChip(
                                          visualDensity: VisualDensity.compact,
                                          backgroundColor: const Color(0xFF0284C7).withAlpha(24),
                                          avatar: const Icon(
                                            Icons.auto_awesome_rounded,
                                            size: 14,
                                            color: Color(0xFF0284C7),
                                          ),
                                          label: const Text(
                                            "Explain Like I'm 10",
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600,
                                              color: Color(0xFF0284C7),
                                            ),
                                          ),
                                          onPressed: _sending
                                              ? null
                                              : () => _sendMessage(
                                                    "Please explain what you just taught like I'm 10 years old — use ultra-simple everyday words, one relatable real-life analogy, and a 1-sentence takeaway.",
                                                  ),
                                        ),
                                        ActionChip(
                                          visualDensity: VisualDensity.compact,
                                          backgroundColor: const Color(0xFF7C3AED).withAlpha(24),
                                          avatar: const Icon(
                                            Icons.school_rounded,
                                            size: 14,
                                            color: Color(0xFF7C3AED),
                                          ),
                                          label: const Text(
                                            'Exam Questions',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.bold,
                                              color: Color(0xFF7C3AED),
                                            ),
                                          ),
                                          onPressed: _sending
                                              ? null
                                              : () => _openExamQuestionsPopup(msgId, content),
                                        ),
                                        if (nextSec != null)
                                          ActionChip(
                                            visualDensity: VisualDensity.compact,
                                            backgroundColor: const Color(0xFF0A66C2).withAlpha(28),
                                            label: Text(
                                              'Next: ${nextSec['title']} →',
                                              style: const TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.bold,
                                                color: Color(0xFF0A66C2),
                                              ),
                                            ),
                                            onPressed: _sending
                                                ? null
                                                : () => _jumpToSection(nextSec['id'].toString()),
                                          ),
                                      ],
                                    ),
                                  ],
                                ],
                              ),
                      ),
                    );
                  },
                );
              },
            ),
          ),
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
                      onSubmitted: _sendMessage,
                      decoration: InputDecoration(
                        hintText: 'Continue conversation...',
                        isDense: true,
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sending ? null : () => _sendMessage(_inputCtrl.text),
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
