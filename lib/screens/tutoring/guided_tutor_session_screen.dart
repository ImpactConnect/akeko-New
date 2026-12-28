import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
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
import '../../widgets/voice_recorder_sheet.dart';
import 'voice_tutor_page.dart';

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
  final AudioPlayer _audioPlayer = AudioPlayer();
  StreamSubscription<PlayerState>? _playerSub;

  List<Map<String, dynamic>> _outline = [];
  String? _activeSectionId;
  String? _activeSubTopicId;
  String? _noteSummary;
  late String _language;
  bool _sending = false;
  bool _wrapping = false;
  bool _exportingPdf = false;
  bool _promotingSyllabus = false;
  bool _transcribingVoice = false;
  bool _includeDiagrams = true;
  int _diagramCreditCost = 3;
  bool _isProUnlimited = false;
  int _proDailyLimit = 8;
  int _proUsedToday = 0;
  int _spendableCredits = 0;
  int _autoPaidVisualCount = 0;
  final Set<String> _generatingVisualKeys = {};
  final Set<String> _autoExpandedVisualKeys = {};
  final Map<String, String> _visualErrors = {};
  final Map<String, String> _ttsCache = {};
  String? _speakingMessageId;
  String? _loadingAudioMessageId;
  bool _quotaExceededHit = false;

  String get _diagramModeParam => _includeDiagrams ? 'auto_inline' : 'text_only';

  String? get _studentName => FirebaseAuth.instance.currentUser?.displayName;

  List<Map<String, dynamic>> _subTopicsOf(Map<String, dynamic> sec) {
    final raw = (sec['subTopics'] as List<dynamic>?) ?? const [];
    return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  @override
  void initState() {
    super.initState();
    _language = tutorLanguageByCode(widget.language).code;
    _playerSub = _audioPlayer.playerStateStream.listen((state) {
      if (state.processingState == ProcessingState.completed && mounted) {
        setState(() => _speakingMessageId = null);
      }
    });
    _loadSessionMeta();
  }

  @override
  void dispose() {
    _playerSub?.cancel();
    _audioPlayer.dispose();
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSessionMeta() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final results = await Future.wait([
      FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .get(),
      _service.fetchVisualPricingAndUsage(uid),
    ]);
    if (!mounted) return;
    final snap = results[0] as DocumentSnapshot<Map<String, dynamic>>;
    final pricing = results[1] as Map<String, dynamic>;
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
      final savedMode = (d['diagramMode'] ?? 'auto_inline').toString();
      _includeDiagrams = savedMode != 'text_only' && savedMode != 'off';
      final savedLang = (d['language'] ?? widget.language).toString();
      _language = tutorLanguageByCode(savedLang).code;
      _diagramCreditCost = (pricing['creditCost'] as num?)?.toInt() ?? 3;
      _isProUnlimited = pricing['isUnlimited'] == true;
      _proDailyLimit = (pricing['proDailyLimit'] as num?)?.toInt() ?? 8;
      _proUsedToday = (pricing['usedToday'] as num?)?.toInt() ?? 0;
      _spendableCredits = (pricing['spendableCredits'] as num?)?.toInt() ?? 0;
    });
  }

  Future<void> _toggleDiagrams(bool enabled) async {
    setState(() => _includeDiagrams = enabled);
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    await Future.wait([
      FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .set({
        'diagramMode': enabled ? 'auto_inline' : 'text_only',
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true)).catchError((_) {}),
      _service.saveDiagramModePreference(uid, enabled ? 'auto_expand' : 'off'),
    ]);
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
    if (chosen == null || chosen == _language) return;
    setState(() => _language = chosen);
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid != null) {
      await Future.wait([
        FirebaseFirestore.instance
            .collection('users')
            .doc(uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .set({'language': chosen}, SetOptions(merge: true)).catchError((_) {}),
        _service.savePreferredLanguage(uid, chosen),
      ]);
    }
  }

  Future<void> _toggleSpeakMessage(
    String msgId,
    String text, {
    String? cachedVoiceUrl,
  }) async {
    if (_speakingMessageId == msgId) {
      await _audioPlayer.stop();
      if (mounted) setState(() => _speakingMessageId = null);
      return;
    }
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;

    await _audioPlayer.stop();
    setState(() {
      _speakingMessageId = null;
      _loadingAudioMessageId = msgId;
    });

    try {
      var url = _ttsCache[msgId] ?? cachedVoiceUrl ?? '';
      if (url.isEmpty) {
        url = await _service.generateTutorTtsUrl(
          uid: uid,
          sessionId: widget.sessionId,
          text: text,
          language: _language,
        );
        _ttsCache[msgId] = url;
      }
      await _audioPlayer.setUrl(url);
      if (!mounted) return;
      setState(() {
        _loadingAudioMessageId = null;
        _speakingMessageId = msgId;
      });
      await _audioPlayer.play();
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadingAudioMessageId = null;
          _speakingMessageId = null;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(TutorResponseParser.cleanErrorMessage('$e')),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    }
  }

  Future<void> _promoteToSyllabus() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _promotingSyllabus) return;
    setState(() => _promotingSyllabus = true);
    try {
      await _service.promoteOutlineToSyllabus(
        userId: uid,
        subject: widget.subject,
        topic: widget.topic,
        level: widget.level,
        mode: widget.mode,
        noteSummary: _noteSummary,
        outline: _outline,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Saved outline to your Curriculum Syllabuses!'),
          action: SnackBarAction(
            label: 'Open',
            onPressed: () =>
                Navigator.pushNamed(context, AppRoutes.syllabusJourney),
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save syllabus: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _promotingSyllabus = false);
    }
  }

  void _openVoiceHandoff() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => VoiceTutorPage(
          sessionId: widget.sessionId,
          subject: widget.subject,
          level: widget.level,
          topic: widget.topic,
          language: _language,
        ),
      ),
    );
  }

  Future<void> _openVoiceDictation() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _transcribingVoice) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => VoiceRecorderSheet(
        onSend: (path) async {
          Navigator.pop(ctx);
          setState(() => _transcribingVoice = true);
          try {
            final transcript = await _service.transcribeVoiceNote(
              uid: uid,
              sessionId: widget.sessionId,
              localFilePath: path,
              language: _language == 'en' ? 'en-US' : _language,
            );
            if (!mounted) return;
            if (transcript.isNotEmpty) {
              _inputCtrl.text = _inputCtrl.text.trim().isEmpty
                  ? transcript
                  : '${_inputCtrl.text.trim()} $transcript';
            } else {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(
                  content: Text('No speech detected — please try again.'),
                ),
              );
            }
          } catch (e) {
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(TutorResponseParser.cleanErrorMessage('$e')),
                ),
              );
            }
          } finally {
            if (mounted) setState(() => _transcribingVoice = false);
          }
        },
      ),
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
        language: _language,
        diagramMode: _diagramModeParam,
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
        language: _language,
        diagramMode: _diagramModeParam,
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
        language: _language,
        diagramMode: _diagramModeParam,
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
        language: _language,
        diagramMode: _diagramModeParam,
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
        language: _language,
        diagramMode: _diagramModeParam,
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
        language: _language,
        onRemediateGaps: _remediateGaps,
      ),
    );
  }

  Future<void> _requestVisualIllustration(
    String messageId,
    Map<String, dynamic> visual, {
    bool silentAuto = false,
  }) async {
    final conceptKey = (visual['conceptKey'] ?? visual['title'] ?? 'diagram').toString();
    final genKey = '$messageId:$conceptKey';
    if (_generatingVisualKeys.contains(genKey)) return;

    final title = (visual['title'] ?? 'Educational Illustration').toString();
    if (!mounted) return;
    setState(() {
      _generatingVisualKeys.add(genKey);
      _visualErrors.remove(genKey);
    });
    try {
      final res = await _service.generateTutorVisualIllustration(
        sessionId: widget.sessionId,
        messageId: messageId,
        conceptKey: conceptKey,
        title: title,
        prompt: (visual['prompt'] ?? title).toString(),
        subject: widget.subject,
        level: widget.level,
      );
      if (mounted && res['fromCache'] != true) {
        setState(() {
          if (_isProUnlimited) {
            _proUsedToday += 1;
          } else {
            final charged = (res['creditsCharged'] as num?)?.toInt() ?? _diagramCreditCost;
            _spendableCredits = (_spendableCredits - charged).clamp(0, 999999);
          }
        });
      }
    } catch (e) {
      if (!mounted) return;
      final raw = e.toString();
      final isQuota = raw.toUpperCase().contains('QUOTA_EXCEEDED');
      final cleanMsg = raw
          .replaceAll('QUOTA_EXCEEDED:', '')
          .replaceAll('INSUFFICIENT_CREDITS:', '')
          .replaceAll('Exception:', '')
          .trim();
      setState(() {
        _visualErrors[genKey] = cleanMsg;
        if (isQuota) _quotaExceededHit = true;
      });
      if (!silentAuto) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(cleanMsg),
            backgroundColor: Theme.of(context).colorScheme.error,
            action: (isQuota || raw.toUpperCase().contains('INSUFFICIENT_CREDITS'))
                ? SnackBarAction(
                    label: 'Upgrade',
                    textColor: Colors.white,
                    onPressed: () =>
                        Navigator.pushNamed(context, AppRoutes.aiCreditPurchase),
                  )
                : null,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _generatingVisualKeys.remove(genKey));
      }
    }
  }

  List<Map<String, dynamic>> _extractVisualsFromMessage(Map<String, dynamic> m) {
    final list = <Map<String, dynamic>>[];
    final rawList = m['suggestedVisuals'];
    if (rawList is List) {
      for (final item in rawList) {
        if (item is Map) list.add(Map<String, dynamic>.from(item));
      }
    }
    if (list.isEmpty && m['suggestedVisual'] is Map) {
      list.add(Map<String, dynamic>.from(m['suggestedVisual'] as Map));
    }
    return list;
  }

  Map<String, dynamic>? _resolveSavedDiagram(
    Map<String, dynamic> m,
    Map<String, dynamic> vis,
    int index,
  ) {
    final conceptKey = (vis['conceptKey'] ?? '').toString();
    final rawGenerated = m['generatedVisuals'];
    if (rawGenerated is List) {
      for (final item in rawGenerated) {
        if (item is Map) {
          final map = Map<String, dynamic>.from(item);
          if (conceptKey.isNotEmpty &&
              (map['conceptKey'] ?? '').toString() == conceptKey &&
              (map['imageUrl'] ?? map['image_url'] ?? '').toString().isNotEmpty) {
            return map;
          }
        }
      }
    }
    final singleUrl = (m['image_url'] ?? '').toString().trim();
    if (index == 0 && singleUrl.isNotEmpty) {
      return {
        'imageUrl': singleUrl,
        'title': (m['visualTitle'] ?? vis['title'] ?? 'Textbook Diagram').toString(),
        'fromCache': m['visualFromCache'] == true,
      };
    }
    return null;
  }

  Future<void> _exportSessionPdf() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _exportingPdf) return;
    setState(() => _exportingPdf = true);
    try {
      final snap = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('timestamp', descending: false)
          .get();

      final pdf = pw.Document();
      final widgets = <pw.Widget>[
        pw.Text(
          'Akeko+ Study Sheet — ${widget.topic}',
          style: pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold),
        ),
        pw.SizedBox(height: 4),
        pw.Text(
          '${widget.subject} · ${widget.level}',
          style: const pw.TextStyle(fontSize: 11, color: PdfColors.grey700),
        ),
        pw.Divider(height: 18),
      ];

      for (final doc in snap.docs) {
        final m = doc.data();
        final sender = (m['sender'] ?? m['role'] ?? 'assistant').toString();
        final text = (m['content'] ?? m['text'] ?? '').toString().trim();
        if (text.isEmpty) continue;
        final isUser = sender == 'user';
        widgets.add(
          pw.Container(
            margin: const pw.EdgeInsets.only(bottom: 10),
            padding: const pw.EdgeInsets.all(10),
            decoration: pw.BoxDecoration(
              color: isUser ? PdfColors.blue50 : PdfColors.grey100,
              borderRadius: pw.BorderRadius.circular(6),
            ),
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  isUser ? 'Student' : 'Akeko+ AI Tutor',
                  style: pw.TextStyle(
                    fontSize: 9,
                    fontWeight: pw.FontWeight.bold,
                    color: isUser ? PdfColors.blue800 : PdfColors.teal800,
                  ),
                ),
                pw.SizedBox(height: 4),
                pw.Text(
                  text.replaceAll(RegExp(r'[*#`]+'), ''),
                  style: const pw.TextStyle(fontSize: 10.5, lineSpacing: 2),
                ),
              ],
            ),
          ),
        );

        final urls = <({String title, String url})>[];
        final rawGen = m['generatedVisuals'];
        if (rawGen is List) {
          for (final g in rawGen) {
            if (g is Map) {
              final u = (g['imageUrl'] ?? g['image_url'] ?? '').toString().trim();
              if (u.isNotEmpty) {
                urls.add((
                  title: (g['title'] ?? 'Diagram').toString(),
                  url: u,
                ));
              }
            }
          }
        }
        final singleUrl = (m['image_url'] ?? '').toString().trim();
        if (urls.isEmpty && singleUrl.isNotEmpty) {
          urls.add((
            title: (m['visualTitle'] ?? 'Textbook Diagram').toString(),
            url: singleUrl,
          ));
        }

        for (final imgItem in urls) {
          try {
            final resp = await http
                .get(Uri.parse(imgItem.url))
                .timeout(const Duration(seconds: 15));
            if (resp.statusCode == 200 && resp.bodyBytes.isNotEmpty) {
              final memImg = pw.MemoryImage(resp.bodyBytes);
              widgets.add(
                pw.Container(
                  margin: const pw.EdgeInsets.only(bottom: 12),
                  padding: const pw.EdgeInsets.all(8),
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(color: PdfColors.grey300),
                    borderRadius: pw.BorderRadius.circular(6),
                  ),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text(
                        'Diagram: ${imgItem.title}',
                        style: pw.TextStyle(
                          fontSize: 9.5,
                          fontWeight: pw.FontWeight.bold,
                        ),
                      ),
                      pw.SizedBox(height: 6),
                      pw.Center(
                        child: pw.Image(memImg, height: 190, fit: pw.BoxFit.contain),
                      ),
                    ],
                  ),
                ),
              );
            }
          } catch (_) {}
        }
      }

      pdf.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(28),
          build: (_) => widgets,
        ),
      );

      await Printing.layoutPdf(
        name: 'Akeko_${widget.topic.replaceAll(RegExp(r"[^a-zA-Z0-9]+"), "_")}.pdf',
        onLayout: (_) async => pdf.save(),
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
                                fontSize: 12,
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
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.grey),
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
        language: _language,
        diagramMode: _diagramModeParam,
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

      final answers = <int, int>{};

      await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
        ),
        builder: (ctx) => StatefulBuilder(
          builder: (sCtx, setSheetState) {
            final isDark = Theme.of(sCtx).brightness == Brightness.dark;
            final teal =
                isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
            final errColor =
                isDark ? AppColors.errorRedDark : AppColors.errorRed;
            final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;

            var score = 0;
            for (var i = 0; i < quiz.length; i++) {
              final correct = (quiz[i]['correctIndex'] as num?)?.toInt() ?? 0;
              if (answers[i] == correct) score++;
            }

            return DraggableScrollableSheet(
              expand: false,
              initialChildSize: 0.8,
              minChildSize: 0.5,
              maxChildSize: 0.95,
              builder: (_, sc) => ListView(
                controller: sc,
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
                children: [
                  Text(
                    'Session Recap & Exit Ticket',
                    style: AppTextStyles.heading2(sCtx),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    recap,
                    style: AppTextStyles.body(sCtx).copyWith(fontSize: 14),
                  ),
                  if (takeaways.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Text(
                      'Key Takeaways',
                      style: AppTextStyles.subheading(sCtx).copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    for (final t in takeaways)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Text(
                          '• $t',
                          style: AppTextStyles.body(sCtx).copyWith(fontSize: 13.5),
                        ),
                      ),
                  ],
                  if (quiz.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Quick Recall Quiz',
                          style: AppTextStyles.subheading(sCtx).copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        if (answers.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: teal.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'Score: $score/${quiz.length}',
                              style: AppTextStyles.caption(sCtx).copyWith(
                                color: teal,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    for (var i = 0; i < quiz.length; i++) ...[
                      Builder(
                        builder: (_) {
                          final q = quiz[i];
                          final opts = ((q['options'] as List?) ?? const [])
                              .map((e) => e.toString())
                              .toList();
                          final correct =
                              (q['correctIndex'] as num?)?.toInt() ?? 0;
                          final picked = answers[i];
                          return Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? AppColors.darkElevatedBg
                                  : AppColors.lightCanvas,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: isDark
                                    ? AppColors.darkBorder
                                    : AppColors.borderLight,
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${i + 1}. ${q['question'] ?? ''}',
                                  style: AppTextStyles.body(sCtx).copyWith(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                for (var oIdx = 0; oIdx < opts.length; oIdx++)
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 6),
                                    child: InkWell(
                                      onTap: picked != null
                                          ? null
                                          : () => setSheetState(
                                                () => answers[i] = oIdx,
                                              ),
                                      borderRadius: BorderRadius.circular(8),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 8,
                                        ),
                                        decoration: BoxDecoration(
                                          color: picked == null
                                              ? (isDark
                                                  ? AppColors.darkSurface
                                                  : Colors.white)
                                              : oIdx == correct
                                                  ? teal.withValues(alpha: 0.14)
                                                  : oIdx == picked
                                                      ? errColor.withValues(
                                                          alpha: 0.14,
                                                        )
                                                      : (isDark
                                                          ? AppColors.darkSurface
                                                          : Colors.white),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                          border: Border.all(
                                            color: picked == null
                                                ? (isDark
                                                    ? AppColors.darkBorder
                                                    : AppColors.borderLight)
                                                : oIdx == correct
                                                    ? teal
                                                    : oIdx == picked
                                                        ? errColor
                                                        : (isDark
                                                            ? AppColors.darkBorder
                                                            : AppColors.borderLight),
                                          ),
                                        ),
                                        child: Row(
                                          children: [
                                            Text(
                                              '${String.fromCharCode(65 + oIdx)}. ',
                                              style: TextStyle(
                                                fontWeight: FontWeight.w700,
                                                color: accent,
                                              ),
                                            ),
                                            Expanded(
                                              child: Text(
                                                opts[oIdx],
                                                style: AppTextStyles.body(sCtx)
                                                    .copyWith(fontSize: 13.5),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          );
                        },
                      ),
                    ],
                  ],
                  const SizedBox(height: 8),
                  FilledButton(
                    onPressed: () => Navigator.pop(ctx),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(double.infinity, 46),
                    ),
                    child: const Text('Done'),
                  ),
                ],
              ),
            );
          },
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not wrap up session: $e'),
          backgroundColor: Theme.of(context).colorScheme.error,
        ),
      );
    } finally {
      if (mounted) setState(() => _wrapping = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final cardBg = isDark ? AppColors.darkCardBg : Colors.white;
    final langOpt = tutorLanguageByCode(_language);
    final outlineDone = _outline.where((s) => s['completed'] == true).length;
    final proRemaining =
        (_proDailyLimit - _proUsedToday).clamp(0, _proDailyLimit);

    if (uid == null) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.topic)),
        body: const Center(
          child: Text('Please sign in to continue your study session.'),
        ),
      );
    }

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkGradientTop : AppColors.lightCanvas,
      appBar: AppBar(
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.topic,
              style: AppTextStyles.body(context).copyWith(
                fontSize: 15,
                fontWeight: FontWeight.w700,
              ),
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              '${widget.subject} · ${widget.level}',
              style: AppTextStyles.caption(context).copyWith(fontSize: 12),
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        actions: [
          if (_outline.isNotEmpty || (_noteSummary ?? '').isNotEmpty)
            IconButton(
              icon: Badge(
                isLabelVisible: _outline.isNotEmpty,
                label: Text('$outlineDone/${_outline.length}'),
                child: const Icon(Icons.list_alt_rounded),
              ),
              tooltip: 'Study Outline',
              onPressed: _openOutlineSheet,
            ),
          PopupMenuButton<String>(
            tooltip: 'Session options',
            onSelected: (value) {
              switch (value) {
                case 'language':
                  _pickLanguage();
                  break;
                case 'pdf':
                  _exportSessionPdf();
                  break;
                case 'syllabus':
                  _promoteToSyllabus();
                  break;
                case 'voice':
                  _openVoiceHandoff();
                  break;
                case 'recap':
                  _wrapUpSession();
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
              PopupMenuItem(
                value: 'pdf',
                enabled: !_exportingPdf,
                child: const ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.picture_as_pdf_outlined, size: 19),
                  title: Text('Export PDF Study Sheet'),
                ),
              ),
              if (_outline.isNotEmpty)
                PopupMenuItem(
                  value: 'syllabus',
                  enabled: !_promotingSyllabus,
                  child: const ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(Icons.bookmark_add_outlined, size: 19),
                    title: Text('Save Outline as Syllabus'),
                  ),
                ),
              const PopupMenuItem(
                value: 'voice',
                child: ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.mic_none_rounded, size: 19),
                  title: Text('Continue in Voice Tutor'),
                ),
              ),
              const PopupMenuDivider(),
              PopupMenuItem(
                value: 'recap',
                enabled: !_wrapping,
                child: ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.verified_rounded, size: 19, color: teal),
                  title: Text(
                    'Finish & Exit Ticket',
                    style: TextStyle(color: teal, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          // Compact Diagram Control Bar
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
                  onChanged: _toggleDiagrams,
                ),
              ],
            ),
          ),
          if (_quotaExceededHit)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              color: Theme.of(context).colorScheme.errorContainer,
              child: Row(
                children: [
                  Icon(
                    Icons.info_outline,
                    size: 16,
                    color: Theme.of(context).colorScheme.onErrorContainer,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Daily diagram quota reached. Upgrade your plan or wait until tomorrow.',
                      style: TextStyle(
                        fontSize: 12,
                        color: Theme.of(context).colorScheme.onErrorContainer,
                      ),
                    ),
                  ),
                  TextButton(
                    onPressed: () =>
                        Navigator.pushNamed(context, AppRoutes.aiCreditPurchase),
                    child: const Text('Upgrade'),
                  ),
                ],
              ),
            ),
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
                final docs = (snap.data?.docs ?? const [])
                    .where((d) => (d.data()['role'] ?? '') != 'system')
                    .toList();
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
                              'Akeko Tutor is preparing your lesson...',
                              style: AppTextStyles.caption(context),
                            ),
                          ],
                        ),
                      );
                    }

                    final m = docs[idx].data();
                    final msgId = docs[idx].id;
                    final sender =
                        (m['sender'] ?? m['role'] ?? 'assistant').toString();
                    final content =
                        (m['content'] ?? m['text'] ?? '').toString().trim();
                    if (content.isEmpty) return const SizedBox.shrink();
                    final isUser = sender == 'user';
                    final isGreeting = m['isGreeting'] == true ||
                        (idx == 0 && !isUser && m['isGreeting'] != false);
                    final isRecap = m['isRecap'] == true;
                    final showStudyActions = !isUser && !isGreeting && !isRecap;
                    final isLatest = idx == docs.length - 1;
                    final nextSec = showStudyActions && isLatest
                        ? _nextOutlineSection()
                        : null;
                    final cachedVoiceUrl = (m['voiceUrl'] ?? m['voice_url'])?.toString();
                    final masteryCheck = m['masteryCheck'] is Map
                        ? Map<String, dynamic>.from(m['masteryCheck'] as Map)
                        : null;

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
                            maxWidth: MediaQuery.of(context).size.width * 0.84,
                          ),
                          decoration: BoxDecoration(
                            color: accent,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Text(
                            content,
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

                    // Build visual widgets for this assistant message
                    final imageUrl = (m['image_url'] ?? '').toString().trim();
                    final visuals = _extractVisualsFromMessage(m);
                    if (visuals.isEmpty && imageUrl.isNotEmpty) {
                      visuals.add({
                        'title': (m['visualTitle'] ?? 'Textbook Diagram').toString(),
                        'conceptKey': (m['visualTitle'] ?? 'diagram').toString(),
                        'cached': m['visualFromCache'] == true,
                      });
                    }

                    final visualWidgets = visuals.asMap().entries.map((entry) {
                      final vIdx = entry.key;
                      final vis = entry.value;
                      final saved = _resolveSavedDiagram(m, vis, vIdx);
                      final cKey = (vis['conceptKey'] ??
                              vis['title'] ??
                              'diagram_$vIdx')
                          .toString();
                      final genKey = '$msgId:$cKey';
                      final isGen = _generatingVisualKeys.contains(genKey);
                      final errText = _visualErrors[genKey];
                      final title = (saved?['title'] ??
                              vis['title'] ??
                              'Textbook Diagram')
                          .toString();
                      final fromCache =
                          saved?['fromCache'] == true || vis['cached'] == true;
                      final cost =
                          (vis['creditCost'] as num?)?.toInt() ?? _diagramCreditCost;

                      final canAffordAuto = fromCache ||
                          _isProUnlimited ||
                          (_spendableCredits >= cost && _autoPaidVisualCount < 8);

                      if (saved == null &&
                          showStudyActions &&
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
                            _requestVisualIllustration(
                              msgId,
                              vis,
                              silentAuto: true,
                            );
                          }
                        });
                      }

                      final savedUrl =
                          (saved?['imageUrl'] ?? saved?['image_url'])?.toString();
                      return TutorInlineDiagramCard(
                        title: title,
                        imageUrl: savedUrl,
                        isFromCache: fromCache,
                        isLoading: isGen,
                        errorMessage: errText,
                        creditCost: cost,
                        isProUnlimited: _isProUnlimited,
                        proDailyLimit: _proDailyLimit,
                        proUsedToday: _proUsedToday,
                        onGenerateOrRetry: () =>
                            _requestVisualIllustration(msgId, vis),
                        onUpgradeOrTopUp: () => Navigator.pushNamed(
                          context,
                          AppRoutes.aiCreditPurchase,
                        ),
                      );
                    }).toList();

                    final parsed = showStudyActions
                        ? TutorResponseParser.segmentStudyResponse(content)
                        : TutorSegmentedResponse(mainBody: content);
                    final placementMap = m['visualPlacement'];
                    final afterBlockIndex = placementMap is Map
                        ? (placementMap['afterBlockIndex'] as num?)?.toInt()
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
                          if (isGreeting)
                            Container(
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: accent.withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                'Akeko AI · Session Orientation',
                                style: AppTextStyles.caption(context).copyWith(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                  color: accent,
                                ),
                              ),
                            ),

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
                                color: accent.withValues(alpha: isDark ? 0.14 : 0.08),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: accent.withValues(alpha: 0.35),
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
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
                                color: teal.withValues(alpha: isDark ? 0.14 : 0.08),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: teal.withValues(alpha: 0.32),
                                ),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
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

                          // Inline Check Your Understanding MCQ
                          if (masteryCheck != null)
                            InlineMasteryCheckCard(
                              masteryCheck: masteryCheck,
                              onAnswered: (isCorrect, conceptTag) {
                                _service.recordInlineMasteryCheckResult(
                                  userId: uid,
                                  subject: widget.subject,
                                  topic: widget.topic,
                                  conceptTag: conceptTag,
                                  isCorrect: isCorrect,
                                );
                              },
                              onClarify: (prompt) => _sendMessage(prompt),
                            ),

                          // Tracked Sub-Topic Checkpoint Chips (latest study message)
                          if (showStudyActions && isLatest)
                            Builder(
                              builder: (_) {
                                final activeIdx = _outline.indexWhere(
                                  (s) => s['id']?.toString() == _activeSectionId,
                                );
                                if (activeIdx < 0) {
                                  return const SizedBox.shrink();
                                }
                                final activeSec = _outline[activeIdx];
                                final subs = _subTopicsOf(activeSec);
                                if (subs.isEmpty) return const SizedBox.shrink();
                                final doneCount = subs
                                    .where((st) => st['completed'] == true)
                                    .length;
                                return Padding(
                                  padding: const EdgeInsets.only(top: 10),
                                  child: Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: accent.withValues(alpha: 0.07),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                        color: accent.withValues(alpha: 0.25),
                                      ),
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          'SECTION ${activeIdx + 1} CONCEPTS · $doneCount/${subs.length} EXPLORED',
                                          style: AppTextStyles.caption(context)
                                              .copyWith(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: accent,
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        Wrap(
                                          spacing: 6,
                                          runSpacing: 6,
                                          children: [
                                            for (int sIdx = 0;
                                                sIdx < subs.length;
                                                sIdx++)
                                              ActionChip(
                                                visualDensity:
                                                    VisualDensity.compact,
                                                avatar: Icon(
                                                  subs[sIdx]['completed'] == true
                                                      ? Icons.check_circle_rounded
                                                      : Icons
                                                          .radio_button_unchecked,
                                                  size: 14,
                                                  color: subs[sIdx]['completed'] ==
                                                          true
                                                      ? teal
                                                      : accent,
                                                ),
                                                label: Text(
                                                  '${activeIdx + 1}${String.fromCharCode(97 + (sIdx % 26))}. ${subs[sIdx]['title']}',
                                                  style: const TextStyle(
                                                    fontSize: 12,
                                                  ),
                                                ),
                                                onPressed: _sending
                                                    ? null
                                                    : () => _studySubTopic(
                                                          activeSec['id']
                                                              .toString(),
                                                          subs[sIdx]['id']
                                                              .toString(),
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

                          // Per-message Listen + Follow-up Action Bar
                          if (showStudyActions)
                            TutorMessageActionBar(
                              isSpeaking: _speakingMessageId == msgId,
                              isLoadingAudio: _loadingAudioMessageId == msgId,
                              busy: _sending,
                              onToggleListen: () => _toggleSpeakMessage(
                                msgId,
                                content,
                                cachedVoiceUrl: cachedVoiceUrl,
                              ),
                              onSimplerAnalogy: () => _sendMessage(
                                'Can you explain this using a relatable everyday real-life analogy?',
                              ),
                              onMoreExamples: () => _sendMessage(
                                'Please give me 2 more worked step-by-step examples on what we just covered.',
                              ),
                              onExamQuestions: () =>
                                  _openExamQuestionsPopup(msgId, content),
                              nextActionLabel: nextSec != null
                                  ? 'Next: ${nextSec['title']}'
                                  : null,
                              onNextAction: nextSec != null
                                  ? () =>
                                      _jumpToSection(nextSec['id'].toString())
                                  : null,
                            ),
                        ],
                      ),
                    );
                  },
                );
              },
            ),
          ),

          // Composer Bar with Voice-to-Text Mic + Send
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
              decoration: BoxDecoration(
                color: cardBg,
                border: Border(top: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  IconButton(
                    tooltip: 'Dictate question',
                    onPressed:
                        (_sending || _transcribingVoice) ? null : _openVoiceDictation,
                    icon: _transcribingVoice
                        ? SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: accent,
                            ),
                          )
                        : Icon(Icons.mic_none_rounded, color: accent),
                  ),
                  Expanded(
                    child: TextField(
                      controller: _inputCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: _sendMessage,
                      decoration: InputDecoration(
                        hintText: 'Ask a follow-up question...',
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
                    onPressed:
                        _sending ? null : () => _sendMessage(_inputCtrl.text),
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
