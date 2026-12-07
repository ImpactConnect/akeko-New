import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../utils/constants.dart';
import '../../utils/network_utils.dart';
import 'package:http/http.dart' as http;
import 'package:firebase_app_check/firebase_app_check.dart';
import 'dart:convert';
import 'dart:io';
import 'package:image_picker/image_picker.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'dart:io';
// Replaced legacy downloads_path_provider_28 with FileSaver for modern Android MediaStore
import 'package:file_saver/file_saver.dart';
import 'package:path_provider/path_provider.dart';
import 'package:path/path.dart' as p;
import 'package:open_filex/open_filex.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';
import 'package:url_launcher/url_launcher.dart';
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../../widgets/math_markdown_body.dart';
import '../../widgets/voice_recorder_sheet.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:pdf/pdf.dart';
import 'package:archive/archive.dart' as arch;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/services.dart';
import 'dart:async';
import 'package:just_audio/just_audio.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_ai_service.dart';
import '../../services/logging_service.dart';
import 'voice_tutor_page.dart';

class AITutorChatPage extends StatefulWidget {
  final String sessionId;
  final String subject;
  final String level;
  final String topic;
  final String? fileName;
  final String? imageUrl; // For image analysis
  final String? extractedText; // OCR extracted text
  final String? mode; // 'image_analysis' or null
  final String? examType;
  final String? moduleTitle;
  final List<String>? syllabusObjectives;
  final String? source; // 'syllabus' or null
  final String? initialStudyContext;

  const AITutorChatPage({
    super.key,
    required this.sessionId,
    required this.subject,
    required this.level,
    required this.topic,
    this.fileName,
    this.imageUrl,
    this.extractedText,
    this.mode,
    this.examType,
    this.moduleTitle,
    this.syllabusObjectives,
    this.source,
    this.initialStudyContext,
  });

  @override
  State<AITutorChatPage> createState() => _AITutorChatPageState();
}

class _AITutorChatPageState extends State<AITutorChatPage> {
  final _controller = TextEditingController();
  final FocusNode _textFocus = FocusNode();
  final _db = FirebaseFirestore.instance;
  final _storage = FirebaseStorage.instance;
  final _imagePicker = ImagePicker();
  final AudioRecorder _audioRecorder = AudioRecorder();
  final ScrollController _listController = ScrollController();
  bool _showScrollToBottom = false;
  bool _isSending = false;
  bool _awaitingAI = false;
  bool _retrying = false;
  DateTime? _lastUserSendAt;
  Timer? _aiTimeoutTimer;
  Timer? _initTimeoutTimer;
  Set<String> _generatingTTSFor = {}; // Track which messages are generating TTS
  List<Map<String, dynamic>> _cachedMessages = [];
  // Persistent cache
  String? _cacheFilePath;
  bool _cacheLoaded = false;
  bool _useCloudStream =
      true; // Always subscribe to cloud; use cache only as initial render
  String? _currentArea;
  String? _mode; // 'area_selection' | 'study' | null
  String? _sessionTopic; // Topic loaded from Firestore session document
  String? _sessionExam;
  String? _sessionModule;
  String? _sessionSource;
  List<String>? _sessionObjectives;
  bool _initialKickoffDone = false;
  // Preferences: TTS and Translation languages
  String _ttsLang = 'en-US'; // en-US | yo-NG | ha-NG | ig-NG

  // OPTIMIZATION: Scroll debounce
  Timer? _scrollDebounce;

  // OPTIMIZATION: Lazy loading
  int _messageLimit = 50;
  bool _loadingMore = false;

  // Note Study: Block input until first AI response
  bool _isInitializingStudy = false;

  // OPTIMIZATION: HTTP connection pooling
  static final http.Client _httpClient = http.Client();

  // Sticky Audio Player
  final AudioPlayer _stickyAudioPlayer = AudioPlayer();
  String? _activeAudioUrl;
  bool _isAudioPlayerVisible = false;
  int _prevMsgCount = 0;

  /// Shows a dialog to inform the user they are switching to Voice Mode and
  /// lets them pick their conversation language before entering the voice screen.
  Future<void> _showVoiceModeDialog() async {
    String _selectedLang = 'en'; // default
    String _selectedVoice = 'female_01'; // default

    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      try {
        final uDoc = await FirebaseFirestore.instance.collection('users').doc(user.uid).get();
        if (uDoc.exists) {
          final pref = uDoc.data()?['preferred_voice_language'] as String? ??
              uDoc.data()?['preferred_voice_language_code'] as String?;
          final prefVoice = uDoc.data()?['preferred_voice'] as String?;
          if (pref != null && pref.isNotEmpty) {
            if (pref.startsWith('yo')) _selectedLang = 'yo';
            else if (pref.startsWith('ha')) _selectedLang = 'ha';
            else if (pref.startsWith('ig')) _selectedLang = 'ig';
            else if (pref.startsWith('pcm') || pref.contains('pidgin')) _selectedLang = 'pidgin';
            else _selectedLang = 'en';
          }
          if (prefVoice != null && prefVoice.isNotEmpty) {
            _selectedVoice = prefVoice;
          }
        }
      } catch (_) {}
    }

    final Map<String, String> langOptions = {
      'en': '🇺🇸  English',
      'yo': '🇳🇬  Yorùbá',
      'ig': '🇳🇬  Igbo',
      'ha': '🇳🇬  Hausa',
      'pidgin': '🇳🇬  Nigerian Pidgin',
    };

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => Dialog(
          backgroundColor: const Color(0xFF161922),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 28, 24, 20),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Icon header
                  Container(
                    width: 64,
                    height: 64,
                    decoration: const BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: LinearGradient(
                        colors: [Color(0xFF4F8EF7), Color(0xFF9B59FF)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                    ),
                    child: const Icon(Icons.record_voice_over_rounded,
                        color: Colors.white, size: 30),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Switching to Voice Mode',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Your AI Tutor will speak with you in real-time. '
                    'Select your conversation language and voice persona:',
                    style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.65),
                        fontSize: 13,
                        height: 1.5),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 16),
                  // Language selection chips
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    alignment: WrapAlignment.center,
                    children: langOptions.entries.map((entry) {
                      final selected = _selectedLang == entry.key;
                      return GestureDetector(
                        onTap: () => setDialogState(() => _selectedLang = entry.key),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 150),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 18, vertical: 10),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(30),
                            gradient: selected
                                ? const LinearGradient(
                                    colors: [Color(0xFF4F8EF7), Color(0xFF9B59FF)])
                                : null,
                            color: selected ? null : Colors.white.withValues(alpha: 0.08),
                            border: Border.all(
                              color: selected
                                  ? Colors.transparent
                                  : Colors.white.withValues(alpha: 0.15),
                            ),
                          ),
                          child: Text(
                            entry.value,
                            style: TextStyle(
                              color: selected ? Colors.white : Colors.white70,
                              fontWeight: selected
                                  ? FontWeight.w700
                                  : FontWeight.w400,
                              fontSize: 14,
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  // Voice persona selector
                  Row(
                    children: [
                      Expanded(
                        child: GestureDetector(
                          onTap: () => setDialogState(() => _selectedVoice = 'female_01'),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(12),
                              color: !_selectedVoice.contains('male')
                                  ? const Color(0xFF9B59FF).withValues(alpha: 0.2)
                                  : Colors.white.withValues(alpha: 0.05),
                              border: Border.all(
                                color: !_selectedVoice.contains('male')
                                    ? const Color(0xFF9B59FF)
                                    : Colors.white.withValues(alpha: 0.1),
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.face_3, size: 16,
                                    color: !_selectedVoice.contains('male') ? Colors.white : Colors.white60),
                                const SizedBox(width: 6),
                                Text(
                                  'Female Teacher',
                                  style: TextStyle(
                                    color: !_selectedVoice.contains('male') ? Colors.white : Colors.white70,
                                    fontSize: 12,
                                    fontWeight: !_selectedVoice.contains('male') ? FontWeight.w700 : FontWeight.w500,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: GestureDetector(
                          onTap: () => setDialogState(() => _selectedVoice = 'male_01'),
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(12),
                              color: _selectedVoice.contains('male')
                                  ? const Color(0xFF9B59FF).withValues(alpha: 0.2)
                                  : Colors.white.withValues(alpha: 0.05),
                              border: Border.all(
                                color: _selectedVoice.contains('male')
                                    ? const Color(0xFF9B59FF)
                                    : Colors.white.withValues(alpha: 0.1),
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.face, size: 16,
                                    color: _selectedVoice.contains('male') ? Colors.white : Colors.white60),
                                const SizedBox(width: 6),
                                Text(
                                  'Male Teacher',
                                  style: TextStyle(
                                    color: _selectedVoice.contains('male') ? Colors.white : Colors.white70,
                                    fontSize: 12,
                                    fontWeight: _selectedVoice.contains('male') ? FontWeight.w700 : FontWeight.w500,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  // Action buttons
                  Row(
                    children: [
                      Expanded(
                        child: TextButton(
                          onPressed: () => Navigator.pop(ctx),
                          style: TextButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 13),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                              side: BorderSide(
                                  color: Colors.white.withValues(alpha: 0.15)),
                            ),
                          ),
                          child: const Text('Cancel',
                              style: TextStyle(color: Colors.white54)),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 2,
                        child: ElevatedButton(
                          onPressed: () {
                            Navigator.pop(ctx);

                            // Persist user voice language & voice preference to profile
                            final currentUser = FirebaseAuth.instance.currentUser;
                            if (currentUser != null) {
                              FirebaseFirestore.instance.collection('users').doc(currentUser.uid).set({
                                'preferred_voice_language': _selectedLang,
                                'preferred_voice_language_code': _selectedLang,
                                'preferred_voice': _selectedVoice,
                              }, SetOptions(merge: true));
                            }

                            // Build a brief summary of the existing text session so the
                            // Voice AI is aware of the current study context.
                            final summaryLines = <String>[];
                            if (_currentArea != null && _currentArea!.isNotEmpty) {
                              summaryLines.add('Study area in focus: $_currentArea');
                            }
                            // Include the last few AI messages for context (max 4)
                            final recentAI = _cachedMessages
                                .where((m) => m['role'] == 'assistant' && ((m['content'] ?? m['text']) as String? ?? '').isNotEmpty)
                                .take(4)
                                .toList();
                            if (recentAI.isNotEmpty) {
                              summaryLines.add('Recent AI tutor study notes:');
                              for (final m in recentAI) {
                                final text = ((m['content'] ?? m['text']) as String? ?? '').trim();
                                if (text.isNotEmpty) {
                                  summaryLines.add('- ${text.length > 200 ? text.substring(0, 200) + '...' : text}');
                                }
                              }
                            }
                            final chatSummary = summaryLines.join('\n');

                            // Navigate to voice screen with chosen language + voice + context
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => VoiceTutorPage(
                                  sessionId: widget.sessionId,
                                  subject: widget.subject,
                                  level: widget.level,
                                  topic: _sessionTopic ?? widget.topic,
                                  language: _selectedLang,
                                  voice: _selectedVoice,
                                  chatSummary: chatSummary,
                                ),
                              ),
                            );
                          },
                        style: ElevatedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          backgroundColor: Colors.transparent,
                          shadowColor: Colors.transparent,
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12)),
                        ).copyWith(
                          backgroundColor: WidgetStateProperty.all(
                              Colors.transparent),
                          overlayColor: WidgetStateProperty.all(
                              Colors.white.withValues(alpha: 0.1)),
                        ),
                        child: Ink(
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF4F8EF7), Color(0xFF9B59FF)],
                            ),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Container(
                            alignment: Alignment.center,
                            padding: const EdgeInsets.symmetric(vertical: 13),
                            child: const Text(
                              '🎙 Start Voice Session',
                              style: TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w700,
                                fontSize: 14,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

  void _showSubscriptionDialog() {

    // Navigate directly to credits page instead of showing dialog
    Navigator.pop(context); // Exit chat
    Navigator.pushNamed(context, AppRoutes.aiCreditPurchase);
  }

  @override
  void initState() {
    super.initState();
    _prepareCache();
    _loadPreferences();
    _listController.addListener(() {
      // OPTIMIZATION: Debounce to reduce setState calls during scrolling
      _scrollDebounce?.cancel();
      _scrollDebounce = Timer(const Duration(milliseconds: 100), () {
        try {
          final pos = _listController.position;
          final atBottom = pos.pixels >= (pos.maxScrollExtent - 24);
          final shouldShow = !atBottom;
          if (shouldShow != _showScrollToBottom && mounted) {
            setState(() => _showScrollToBottom = shouldShow);
          }
        } catch (_) {}
      });
    });

    // Handle image analysis mode
    if (widget.mode == 'image_analysis' && widget.extractedText != null) {
      // Delay to ensure UI is built
      Future.delayed(const Duration(milliseconds: 500), () {
        if (mounted) {
          _sendImageAnalysisIntro();
        }
      });
    }

    // Handle mistake review mode (e.g., from Syllabus Topic Mock Exam)
    if (widget.initialStudyContext != null && widget.initialStudyContext!.isNotEmpty) {
      Future.delayed(const Duration(milliseconds: 800), () {
        if (mounted) {
          _sendMistakeReviewIntro(widget.initialStudyContext!);
        }
      });
    }
  }

  @override
  void dispose() {
    _stickyAudioPlayer.dispose();
    _controller.dispose();
    _textFocus.dispose();
    _listController.dispose();
    _audioRecorder.dispose();
    _scrollDebounce?.cancel();
    _aiTimeoutTimer?.cancel();
    _initTimeoutTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadPreferences() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      setState(() {
        _ttsLang = prefs.getString('tutor_tts_lang') ?? 'en-US';
      });
    } catch (_) {}
  }

  Future<void> _prepareCache() async {
    try {
      final dir = await getApplicationDocumentsDirectory();
      final cacheDir = Directory(p.join(dir.path, 'tutor_cache'));
      if (!await cacheDir.exists()) {
        await cacheDir.create(recursive: true);
      }
      final uid = FirebaseAuth.instance.currentUser?.uid ?? 'anon';
      _cacheFilePath = p.join(
        cacheDir.path,
        '${uid}__${widget.sessionId}.json',
      );
      await _loadCacheFromDisk();
      setState(() {
        _cacheLoaded = true;
        // Always keep cloud stream subscribed; cache is used as initial fallback
        _useCloudStream = true;
      });
      await _loadSessionMeta();
      await _maybeKickoffAreaList();
    } catch (_) {
      setState(() {
        _cacheLoaded = true;
        _useCloudStream = true;
      });
    }
  }

  // Echo assistant reply locally on HTTP success to avoid relying solely on stream
  Future<void> _echoAssistantReply(
    String reply, {
    String? voiceUrl,
    String stage = 'qa',
    bool error = false,
    String source = 'http_echo',
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    // OPTIMIZATION: Update UI IMMEDIATELY (before Firestore writes)
    // This makes the response feel instant
    _aiTimeoutTimer?.cancel();
    _initTimeoutTimer?.cancel();

    // Clean unwanted intro text from backend
    String cleanReply = reply;
    if (cleanReply.startsWith('For the topic you selected') ||
        cleanReply.startsWith('For your selected topic')) {
      final idx = cleanReply.indexOf(':');
      if (idx != -1 && idx < 150) {
        // Safety check length
        cleanReply = cleanReply.substring(idx + 1).trim();
      }
    }

    // Add to local cache immediately for instant UI update
    final localMsg = {
      'role': 'assistant',
      'type': 'text',
      'content': cleanReply,
      if (voiceUrl != null && voiceUrl.isNotEmpty) 'voiceUrl': voiceUrl,
      'stage': stage,
      'error': error,
      'createdAt': DateTime.now().toIso8601String(),
      'meta': {'source': source},
    };
    _cachedMessages = List<Map<String, dynamic>>.from(_cachedMessages)
      ..add(Map<String, dynamic>.from(localMsg));

    if (mounted) {
      setState(() {
        _awaitingAI = false;
      });
    }

    // BACKGROUND: Fire-and-forget Firestore writes (don't block UI)
    Future(() async {
      try {
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .collection('messages')
            .add({
              'role': 'assistant',
              'type': 'text',
              'content': cleanReply,
              if (voiceUrl != null && voiceUrl.isNotEmpty) 'voiceUrl': voiceUrl,
              'stage': stage,
              'error': error,
              'createdAt': FieldValue.serverTimestamp(),
              'meta': {'source': source},
            });
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .update({'last_updated': FieldValue.serverTimestamp()});
      } catch (e) {
        debugPrint('[EchoReply] Firestore write error: $e');
      }
    });
  }

  Future<void> _loadSessionMeta() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final snap = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .get();
      final data = snap.data();
      if (data != null) {
        _mode = (data['mode'] as String?) ?? _mode;
        _currentArea = (data['current_area'] as String?) ?? _currentArea;
        _sessionTopic = (data['topic'] as String?) ?? _sessionTopic;
        _sessionExam = (data['exam'] as String?) ?? widget.examType;
        _sessionModule = (data['module'] as String?) ?? widget.moduleTitle;
        _sessionSource = (data['source'] as String?) ?? widget.source;
        final rawObjs = data['objectives'] as List?;
        if (rawObjs != null) {
          _sessionObjectives = rawObjs.map((e) => e.toString()).toList();
        } else if (widget.syllabusObjectives != null) {
          _sessionObjectives = widget.syllabusObjectives;
        }

        // OPTIMIZATION: Check if this is a Note Study session
        final mode = data['mode'] as String?;
        if (mode == 'note' && widget.subject == 'Note Study') {
          // Check if we already have an assistant message
          final msgsSnap = await _db
              .collection('users')
              .doc(user.uid)
              .collection('tutor_sessions')
              .doc(widget.sessionId)
              .collection('messages')
              .where('role', isEqualTo: 'assistant')
              .limit(1)
              .get();

          if (msgsSnap.docs.isEmpty) {
            // No assistant message yet - enter initialization state
            setState(() {
              _isInitializingStudy = true;
              _awaitingAI = true;
            });

            // Safety net: If backend fails to generate plan, timeout after 30s
            _initTimeoutTimer?.cancel();
            _initTimeoutTimer = Timer(const Duration(seconds: 30), () {
              if (mounted && _isInitializingStudy) {
                setState(() {
                  _isInitializingStudy = false;
                  _awaitingAI = false;
                });
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text(
                      'Analysis timed out. Please check your connection.',
                    ),
                  ),
                );
              }
            });
          }
        }
      }
    } catch (_) {}
  }

  Future<void> _maybeKickoffAreaList() async {
    if (_initialKickoffDone) return;
    final effectiveTopic = (_sessionTopic ?? widget.topic).trim();
    if (effectiveTopic.isEmpty) return;
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final qs = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .limit(1)
          .get();
      if (qs.docs.isEmpty) {
        setState(() {
          _awaitingAI = true;
          _lastUserSendAt = DateTime.now();
        });
        _initialKickoffDone = true;
        // Fire-and-forget init call to list areas of study
        final isSyllabus = (_sessionSource == 'syllabus') || (widget.source == 'syllabus');
        final payload = {
          'uid': user.uid,
          'sessionId': widget.sessionId,
          'subject': widget.subject,
          'level': widget.level,
          'topic': effectiveTopic,
          'stage': 'init',
          'input_type': 'init',
          'text': '',
          if (isSyllabus) 'source': 'syllabus',
          if (isSyllabus && (_sessionExam != null || widget.examType != null))
            'exam': _sessionExam ?? widget.examType,
          if (isSyllabus && (_sessionModule != null || widget.moduleTitle != null))
            'module': _sessionModule ?? widget.moduleTitle,
          if (isSyllabus && (_sessionObjectives != null || widget.syllabusObjectives != null))
            'objectives': _sessionObjectives ?? widget.syllabusObjectives,
        };
        // Attach App Check token for environments with enforcement
        String? appCheckToken;
        try {
          appCheckToken = await FirebaseAppCheck.instance.getToken();
          debugPrint(
            '[TutorInit] AppCheck token obtained for init: hasToken=' +
                ((appCheckToken != null && appCheckToken.isNotEmpty)
                    .toString()),
          );
        } catch (_) {
          appCheckToken = null;
          debugPrint('[TutorInit] Failed to get AppCheck token for init');
        }
        final headers = {
          'Content-Type': 'application/json',
          if (appCheckToken != null && appCheckToken.isNotEmpty)
            'X-Firebase-AppCheck': appCheckToken,
        };
        debugPrint(
          '[TutorInit] Triggering init call :: ' +
              jsonEncode({
                'endpoint':
                    '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
                'payload': payload,
              }),
        );
        Future(() async {
          try {
            final resp =
                await _httpClient // OPTIMIZATION: Connection pooling
                    .post(
                      Uri.parse(
                        '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
                      ),
                      headers: headers,
                      body: jsonEncode(payload),
                    )
                    .timeout(const Duration(seconds: 60));
            debugPrint(
              '[TutorInit] Init response status=${resp.statusCode} body=' +
                  (resp.body.length > 300
                      ? resp.body.substring(0, 300)
                      : resp.body),
            );
            // If HTTP succeeded and we are still waiting, echo assistant reply locally
            if (resp.statusCode == 200 && _awaitingAI) {
              try {
                final body = jsonDecode(resp.body) as Map<String, dynamic>;
                final reply = (body['reply'] as String?) ?? '';
                final voiceUrl = (body['voice_url'] as String?) ?? '';
                if (reply.trim().isNotEmpty) {
                  await _echoAssistantReply(
                    reply.trim(),
                    voiceUrl: voiceUrl,
                    stage: 'init',
                    source: 'http_echo_init',
                  );
                }
              } catch (_) {}
            } else if (resp.statusCode != 200 && _awaitingAI) {
              // Handle non-200 errors explicitly
              if (mounted) {
                if (resp.statusCode == 402) {
                  setState(() => _awaitingAI = false);
                  _showSubscriptionDialog();
                } else {
                  // Trigger fallback instead of just snackbar
                  _triggerFallbackMessage('init_error');
                }
              }
            }
          } catch (e, stack) {
            LoggingService().logError(
              message: 'LLM Init Error',
              stackTrace: stack.toString(),
              screenName: '/tutor/chat',
              additionalData: {
                'error': e.toString(),
                'sessionId': widget.sessionId,
              },
            );
            debugPrint('[TutorInit] Error: $e');
            if (mounted && _awaitingAI) {
              // Don't kill state immediately, let timeout handle it or user retry
            }
          }
        });
        // Show a fallback bubble if init response takes too long
        _initTimeoutTimer?.cancel();
        _initTimeoutTimer = Timer(const Duration(seconds: 65), () async {
          if (!mounted) return;
          if (_awaitingAI) {
            try {
              await _db
                  .collection('users')
                  .doc(user.uid)
                  .collection('tutor_sessions')
                  .doc(widget.sessionId)
                  .collection('messages')
                  .add({
                    'role': 'assistant',
                    'type': 'text',
                    'content':
                        'I couldn\'t fetch a response right now. Tap Retry to try again.',
                    'error': true,
                    'createdAt': FieldValue.serverTimestamp(),
                    'meta': {'source': 'init_timeout'},
                  });
              await _db
                  .collection('users')
                  .doc(user.uid)
                  .collection('tutor_sessions')
                  .doc(widget.sessionId)
                  .update({'last_updated': FieldValue.serverTimestamp()});
            } catch (_) {}
            setState(() {
              _awaitingAI = false;
            });
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _loadCacheFromDisk() async {
    if (_cacheFilePath == null) return;
    final file = File(_cacheFilePath!);
    if (await file.exists()) {
      try {
        final raw = await file.readAsString();
        final List<dynamic> data = jsonDecode(raw);
        // Normalize timestamps to be compatible with existing UI logic
        _cachedMessages = data.map<Map<String, dynamic>>((m) {
          final map = Map<String, dynamic>.from(m as Map);
          // Ensure createdAt is a String ISO timestamp (for local), UI will parse
          final ca = map['createdAt'];
          if (ca is DateTime) {
            map['createdAt'] = ca.toIso8601String();
          }
          return map;
        }).toList();
      } catch (_) {
        _cachedMessages = [];
      }
    }
  }

  Future<void> _saveCacheToDisk(List<Map<String, dynamic>> messages) async {
    if (_cacheFilePath == null) return;
    final file = File(_cacheFilePath!);
    try {
      // Serialize timestamps to ISO strings for portability
      final serialized = messages.map((m) {
        final map = Map<String, dynamic>.from(m);
        final ts = map['createdAt'];
        if (ts is Timestamp) {
          map['createdAt'] = ts.toDate().toIso8601String();
        } else if (ts is DateTime) {
          map['createdAt'] = ts.toIso8601String();
        }
        final time = map['time'];
        if (time is Timestamp) {
          map['time'] = time.toDate().toIso8601String();
        } else if (time is DateTime) {
          map['time'] = time.toIso8601String();
        }
        return map;
      }).toList();
      await file.writeAsString(jsonEncode(serialized));
    } catch (_) {}
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> _messagesStream(String uid) {
    // OPTIMIZATION: Lazy loading - only fetch limited messages initially
    return _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .doc(widget.sessionId)
        .collection('messages')
        .orderBy('createdAt')
        .limit(_messageLimit) // OPTIMIZATION: Paginate messages
        .snapshots();
  }

  // OPTIMIZATION: Load more messages when user scrolls to top
  Future<void> _loadMoreMessages() async {
    if (_loadingMore) return;
    setState(() {
      _loadingMore = true;
      _messageLimit += 50;
    });
    await Future.delayed(const Duration(milliseconds: 300));
    if (mounted) {
      setState(() => _loadingMore = false);
    }
  }

  Future<bool> _sendMessage(String text) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || text.trim().isEmpty) return false;
    if (!await NetworkUtils.ensureOnline(context)) return false;
    setState(() {
      _isSending = true;
      _awaitingAI = true;
      _lastUserSendAt = DateTime.now();
    });
    // Hide keyboard immediately after send
    FocusManager.instance.primaryFocus?.unfocus();
    // Immediately add to local cache for offline-first experience
    final localMsg = {
      'role': 'user',
      'type': 'text',
      'content': text.trim(),
      'createdAt': DateTime.now().toIso8601String(),
    };
    _cachedMessages = List<Map<String, dynamic>>.from(_cachedMessages)
      ..add(Map<String, dynamic>.from(localMsg));
    // Fire-and-forget cache write
    Future(() => _saveCacheToDisk(_cachedMessages));
    try {
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .add({
            'role': 'user',
            'type': 'text',
            'content': text.trim(),
            'createdAt': FieldValue.serverTimestamp(),
          });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});
    } catch (e) {
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Failed to send (queued offline): ${e is FirebaseException ? e.message ?? 'Firestore error' : 'Network error'}',
          ),
        ),
      );
    }
    // Fire-and-forget Cloud Function call; do not block UI clear/enable
    // Determine stage based on session mode/area selection
    String stage = 'qa';
    Map<String, dynamic> extra = {};
    if ((_mode == 'area_selection') &&
        ((_currentArea == null) || _currentArea!.isEmpty)) {
      stage = 'area_content';
      extra['selected_area'] = text.trim();
      // Persist area selection on session
      try {
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .set({
              'current_area': text.trim(),
              'mode': 'study',
            }, SetOptions(merge: true));
        _currentArea = text.trim();
        _mode = 'study';
      } catch (_) {}
    }

    // OPTIMIZATION: Fetch recent conversation history for context
    List<Map<String, String>> recentHistory = [];
    try {
      final historySnap = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('createdAt', descending: true)
          .limit(10) // Last 5 exchanges (10 messages)
          .get();

      for (var doc in historySnap.docs) {
        final data = doc.data();
        final role = data['role'] ?? data['sender'] ?? 'user';
        final content = data['content'] ?? data['text'] ?? '';
        // Only include user and assistant messages for conversation context
        if (content.isNotEmpty &&
            (role == 'user' ||
                role == 'assistant' ||
                role == 'ai' ||
                role == 'student')) {
          recentHistory.insert(0, {'role': role, 'content': content});
        }
      }
      debugPrint(
        '[TutorSend] Fetched ${recentHistory.length} messages for context',
      );
    } catch (e) {
      debugPrint('[TutorSend] Failed to fetch history: $e');
      // Continue without history - backend will fetch from Firestore as fallback
    }

    final payload = {
      'uid': user.uid,
      'sessionId': widget.sessionId,
      'subject': widget.subject,
      'level': widget.level,
      'topic': (_sessionTopic ?? widget.topic),
      'text': text.trim(),
      'input_type': 'text',
      'stage': stage,
      'conversation_history': recentHistory, // NEW: Send conversation context
      ...extra,
    };
    // Run without awaiting and with timeout
    Future(() async {
      try {
        // Attach App Check token when available
        String? appCheckToken;
        try {
          appCheckToken = await FirebaseAppCheck.instance.getToken();
        } catch (_) {
          appCheckToken = null;
        }
        final headers = {
          'Content-Type': 'application/json',
          if (appCheckToken != null && appCheckToken.isNotEmpty)
            'X-Firebase-AppCheck': appCheckToken,
        };
        final resp =
            await _httpClient // OPTIMIZATION: Connection pooling
                .post(
                  Uri.parse(
                    '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
                  ),
                  headers: headers,
                  body: jsonEncode(payload),
                )
                .timeout(const Duration(seconds: 60));
        if (resp.statusCode == 200 && _awaitingAI) {
          try {
            final body = jsonDecode(resp.body) as Map<String, dynamic>;
            final reply = (body['reply'] as String?) ?? '';
            final voiceUrl = (body['voice_url'] as String?) ?? '';
            if (reply.trim().isNotEmpty) {
              await _echoAssistantReply(
                reply.trim(),
                voiceUrl: voiceUrl,
                stage: stage,
                source: 'http_echo_send',
              );
            } else {
              // Empty reply from server, trigger fallback
              _triggerFallbackMessage('empty_reply');
            }
          } catch (e) {
            // JSON parsing failed - log but don't trigger fallback
            // Let timeout handle it if response never arrives
            debugPrint('[TutorSend] Parse error: $e');
          }
        } else if (resp.statusCode != 200 && _awaitingAI) {
          // Handle explicit server errors
          if (mounted) {
            if (resp.statusCode == 402) {
              // Insufficient Credits
              setState(() => _awaitingAI = false);
              _showSubscriptionDialog();
            } else {
              // Trigger fallback for other server errors
              _triggerFallbackMessage('server_error_${resp.statusCode}');
            }
          }
        }
      } catch (e, stack) {
        LoggingService().logError(
          message: 'LLM Text Error',
          stackTrace: stack.toString(),
          screenName: '/tutor/chat',
          additionalData: {
            'error': e.toString(),
            'sessionId': widget.sessionId,
          },
        );
        debugPrint('[TutorSend] Network error: $e');
        // Network errors: let timeout handle it, don't immediately trigger fallback
        // This prevents premature fallback messages
      }
    });

    // Guard against endless waiting: after a timeout, emit a fallback message
    _aiTimeoutTimer?.cancel();
    _aiTimeoutTimer = Timer(const Duration(seconds: 65), () async {
      if (!mounted) return;
      if (_awaitingAI) {
        try {
          await _db
              .collection('users')
              .doc(user.uid)
              .collection('tutor_sessions')
              .doc(widget.sessionId)
              .collection('messages')
              .add({
                'role': 'assistant',
                'type': 'text',
                'content':
                    'I couldn\'t fetch a response right now. Tap Retry to try again.',
                'error': true,
                'createdAt': FieldValue.serverTimestamp(),
                'meta': {'source': 'send_timeout'},
              });
          await _db
              .collection('users')
              .doc(user.uid)
              .collection('tutor_sessions')
              .doc(widget.sessionId)
              .update({'last_updated': FieldValue.serverTimestamp()});
        } catch (_) {}
        setState(() {
          _awaitingAI = false;
        });
      }
    });
    setState(() => _isSending = false);
    return true;
  }

  // Send initial image analysis message from AI
  Future<void> _sendImageAnalysisIntro() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    try {
      debugPrint('[AITutorChat] Sending image analysis intro...');

      // Create the AI's initial message
      final aiMessage =
          """I've analyzed the image you shared! Here's what I found:

${widget.extractedText}

---

What would you like to do with this content?

• **Explain the concepts** - I can break down and explain any topics

• **Solve problems** - If there are exercises, I can help solve them

• **Answer questions** - Ask me anything about this content

• **Study guide** - Create a study plan or summary

Just let me know how I can help!""";

      // Add AI message to Firestore
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .add({
            'role': 'assistant',
            'content': aiMessage,
            'type': 'text',
            'createdAt': FieldValue.serverTimestamp(),
            'image_url': widget.imageUrl, // Reference the image
          });

      debugPrint('[AITutorChat] Image analysis intro sent successfully');
    } catch (e) {
      debugPrint('[AITutorChat] Error sending image analysis intro: $e');
    }
  }

  Future<void> _sendMistakeReviewIntro(String reviewContext) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      _controller.text = reviewContext;
      _sendMessage(reviewContext);
    } catch (e) {
      debugPrint('[AITutorChat] Error sending mistake review intro: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    return GradientScaffold(
      appBar: AppBar(
        toolbarHeight: 52,
        title: Text(
          '${widget.subject} • ${widget.level}${((_sessionTopic ?? widget.topic).isNotEmpty) ? ' • ${_sessionTopic ?? widget.topic}' : ''}',
          softWrap: false,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: Theme.of(
            context,
          ).textTheme.titleMedium?.copyWith(fontSize: 14),
        ),
        actions: [
          // Voice Mode button
          IconButton(
            icon: const Icon(Icons.mic),
            tooltip: 'Switch to Voice Mode',
            onPressed: () => _showVoiceModeDialog(),
          ),
          // Test button - test knowledge on the current topic
          IconButton(
            icon: const Icon(Icons.quiz_outlined),
            tooltip: 'Test this topic',
            onPressed: _showTestTopicDialog,
          ),
          PopupMenuButton<String>(
            icon: const Icon(Icons.more_vert),
            tooltip: 'Settings & Export',
            onSelected: (value) {
              if (value == 'pdf') {
                _exportSessionAsPdf();
              } else if (value == 'docx') {
                _exportSessionAsDocx();
              } else if (value.startsWith('tts_')) {
                final code = value.substring(4);
                _setTtsLang(code);
              }
            },
            itemBuilder: (ctx) => [
              // Export section
              PopupMenuItem<String>(
                value: 'pdf',
                child: Row(
                  children: const [
                    Icon(Icons.picture_as_pdf, size: 20),
                    SizedBox(width: 12),
                    Text('Export as PDF'),
                  ],
                ),
              ),
              PopupMenuItem<String>(
                value: 'docx',
                child: Row(
                  children: const [
                    Icon(Icons.description, size: 20),
                    SizedBox(width: 12),
                    Text('Export as DOCX'),
                  ],
                ),
              ),
              const PopupMenuDivider(),
              // TTS Language section header
              PopupMenuItem<String>(
                enabled: false,
                child: Row(
                  children: const [
                    Icon(Icons.record_voice_over, size: 18, color: Colors.grey),
                    SizedBox(width: 8),
                    Text(
                      'TTS Voice Language',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: Colors.grey,
                      ),
                    ),
                  ],
                ),
              ),
              PopupMenuItem<String>(
                value: 'tts_en-US',
                child: Row(
                  children: [
                    SizedBox(
                      width: 24,
                      child: _ttsLang == 'en-US'
                          ? const Icon(
                              Icons.check,
                              size: 18,
                              color: Colors.green,
                            )
                          : null,
                    ),
                    const SizedBox(width: 8),
                    const Text('🇺🇸 English'),
                  ],
                ),
              ),
              PopupMenuItem<String>(
                value: 'tts_yo',
                child: Row(
                  children: [
                    SizedBox(
                      width: 24,
                      child: _ttsLang == 'yo' || _ttsLang == 'yo-NG'
                          ? const Icon(
                              Icons.check,
                              size: 18,
                              color: Colors.green,
                            )
                          : null,
                    ),
                    const SizedBox(width: 8),
                    const Text('🇳🇬 Yorùbá'),
                  ],
                ),
              ),
              PopupMenuItem<String>(
                value: 'tts_ig',
                child: Row(
                  children: [
                    SizedBox(
                      width: 24,
                      child: _ttsLang == 'ig' || _ttsLang == 'ig-NG'
                          ? const Icon(
                              Icons.check,
                              size: 18,
                              color: Colors.green,
                            )
                          : null,
                    ),
                    const SizedBox(width: 8),
                    const Text('🇳🇬 Igbo'),
                  ],
                ),
              ),
              PopupMenuItem<String>(
                value: 'tts_ha',
                child: Row(
                  children: [
                    SizedBox(
                      width: 24,
                      child: _ttsLang == 'ha' || _ttsLang == 'ha-NG'
                          ? const Icon(
                              Icons.check,
                              size: 18,
                              color: Colors.green,
                            )
                          : null,
                    ),
                    const SizedBox(width: 8),
                    const Text('🇳🇬 Hausa'),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      body: user == null
          ? const Center(child: Text('Sign in to use AI Tutor'))
          : StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: _messagesStream(user.uid),
              builder: (ctx, snap) {
                // Avoid full-screen blank during transient waits by rendering cached messages
                final docs = snap.data?.docs ?? const [];
                List<Map<String, dynamic>> messages;
                if (snap.hasData) {
                  messages = docs
                      .map((d) {
                        final data = Map<String, dynamic>.from(d.data());
                        data['id'] = d.id; // attach doc id for updates
                        return data;
                      })
                      .where((m) => m['role'] != 'system')
                      .toList(); // FILTER SYSTEM MESSAGES
                  _cachedMessages = messages;
                  // Persist latest snapshot to local cache
                  Future(() => _saveCacheToDisk(messages));
                } else {
                  messages = _cachedMessages;
                }

                // OPTIMIZATION: Auto-scroll to beginning of new AI response
                final currentCount = messages.length;
                if (currentCount > _prevMsgCount) {
                  // Only auto-scroll if this isn't the first load (prevent jump on init)
                  // and if the new message is from the assistant/AI.
                  if (_prevMsgCount > 0 && messages.isNotEmpty) {
                    final lastMsg = messages.last;
                    final role =
                        (lastMsg['role'] as String?) ??
                        (lastMsg['sender'] as String?);

                    if (role == 'assistant') {
                      // Capture the current scroll position BEFORE layout updates
                      // This will be roughly where the new message starts
                      double? scrollTarget;
                      try {
                        if (_listController.hasClients) {
                          scrollTarget =
                              _listController.position.maxScrollExtent;
                        }
                      } catch (_) {}

                      // Schedule the scroll for after layout
                      WidgetsBinding.instance.addPostFrameCallback((_) {
                        if (_listController.hasClients &&
                            mounted &&
                            scrollTarget != null) {
                          // Scroll to show the beginning of the new message content
                          // Subtract offset to show more of the response (not just the border)
                          final adjustedTarget = (scrollTarget - 40).clamp(
                            0.0,
                            scrollTarget,
                          );
                          _listController.animateTo(
                            adjustedTarget,
                            duration: const Duration(milliseconds: 400),
                            curve: Curves.easeOut,
                          );
                          debugPrint(
                            '[AutoScroll] Scrolled to start of new message at $scrollTarget',
                          );
                        }
                      });
                    }
                  }
                  _prevMsgCount = currentCount;
                } else if (_prevMsgCount == 0 && currentCount > 0) {
                  // Initialize count on first load
                  _prevMsgCount = currentCount;
                }
                // Determine whether to show an inline "Thinking" status
                DateTime? lastAssistantTs;
                for (final m in messages) {
                  final role =
                      (m['role'] as String?) ?? (m['sender'] as String?) ?? '';
                  if (role == 'assistant') {
                    DateTime? ts;
                    final createdAt = m['createdAt'];
                    final timeField = m['time'];
                    if (createdAt is Timestamp) {
                      ts = createdAt.toDate();
                    } else if (createdAt is String && createdAt.isNotEmpty) {
                      ts = DateTime.tryParse(createdAt);
                    } else if (timeField is Timestamp) {
                      ts = timeField.toDate();
                    } else if (timeField is String && timeField.isNotEmpty) {
                      ts = DateTime.tryParse(timeField);
                    }
                    if (ts != null &&
                        (lastAssistantTs == null ||
                            ts.isAfter(lastAssistantTs))) {
                      lastAssistantTs = ts;
                    }
                  }
                }
                final showThinking =
                    _awaitingAI &&
                    !((lastAssistantTs != null) &&
                        (_lastUserSendAt == null ||
                            lastAssistantTs!.isAfter(_lastUserSendAt!)));

                // If assistant has responded, clear waiting flag to re-enable UI
                if (_awaitingAI && !showThinking) {
                  WidgetsBinding.instance.addPostFrameCallback((_) {
                    if (!mounted) return;
                    setState(() {
                      _awaitingAI = false;
                      // OPTIMIZATION: Unlock Note Study input once study plan arrives
                      if (_isInitializingStudy) {
                        _isInitializingStudy = false;
                      }
                    });
                    // Cancel any pending timeout guard once we have a response
                    _aiTimeoutTimer?.cancel();
                    _initTimeoutTimer?.cancel();
                    // Clean up any timeout fallback bubbles, now that we have a real response
                    _cleanupTimeoutFallbacks();
                  });
                }
                return Stack(
                  children: [
                    Column(
                      children: [
                        // Welcome banner at the top
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                          child: Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: Theme.of(
                                context,
                              ).colorScheme.surfaceVariant.withOpacity(0.4),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: Theme.of(context).colorScheme.secondary,
                                width: 1,
                              ),
                            ),
                            child: _WelcomeCardContent(
                              fileName: widget.fileName,
                              subject: widget.subject,
                              topic: _sessionTopic ?? widget.topic,
                            ),
                          ),
                        ),
                        if (_isAudioPlayerVisible) _buildStickyAudioPlayer(),
                        Expanded(
                          child: ListView.builder(
                            cacheExtent:
                                500, // OPTIMIZATION: Pre-render off-screen items
                            padding: const EdgeInsets.all(16),
                            physics: const ClampingScrollPhysics(),
                            controller: _listController,
                            itemCount:
                                messages.length +
                                (_loadingMore
                                    ? 2
                                    : 1), // OPTIMIZATION: Add space for Load More button
                            itemBuilder: (ctx, i) {
                              // OPTIMIZATION: Load More button at the top
                              if (i == 0 && messages.length >= _messageLimit) {
                                return Center(
                                  child: Padding(
                                    padding: const EdgeInsets.all(8.0),
                                    child: _loadingMore
                                        ? const CircularProgressIndicator()
                                        : TextButton.icon(
                                            onPressed: _loadMoreMessages,
                                            icon: const Icon(Icons.history),
                                            label: const Text(
                                              'Load Earlier Messages',
                                            ),
                                          ),
                                  ),
                                );
                              }

                              // Adjust index for actual messages
                              final messageIndex =
                                  messages.length >= _messageLimit ? i - 1 : i;
                              if (messageIndex < 0 ||
                                  messageIndex >= messages.length) {
                                return const SizedBox.shrink();
                              }

                              final m = messages[messageIndex];
                              final role =
                                  (m['role'] as String?) ??
                                  (m['sender'] as String?) ??
                                  'assistant';
                              final isUser = role == 'user';
                              final isSystem = role == 'system';
                              DateTime? ts;
                              final createdAt = m['createdAt'];
                              final timeField = m['time'];
                              if (createdAt is Timestamp) {
                                ts = createdAt.toDate();
                              } else if (createdAt is String &&
                                  createdAt.isNotEmpty) {
                                ts = DateTime.tryParse(createdAt);
                              } else if (timeField is Timestamp) {
                                ts = timeField.toDate();
                              } else if (timeField is String &&
                                  timeField.isNotEmpty) {
                                ts = DateTime.tryParse(timeField);
                              }
                              final timeText = ts != null
                                  ? '${ts.hour.toString().padLeft(2, '0')}:${ts.minute.toString().padLeft(2, '0')}'
                                  : '';
                              final theme = Theme.of(context);
                              final isDark =
                                  theme.brightness == Brightness.dark;
                              // UI IMPROVEMENT: Better color scheme (Area 7)
                              final bubbleBg = isSystem
                                  ? theme.colorScheme.surfaceVariant
                                        .withOpacity(0.4)
                                  : null; // Use gradient for user, solid for AI
                              final contentColor = isSystem
                                  ? theme.colorScheme.onSurfaceVariant
                                  : (isUser
                                        ? Colors.white
                                        : theme.colorScheme.onSurface);

                              // UI IMPROVEMENT: Animation (Area 8)
                              // Wrap message and next topic pills in Column
                              final content =
                                  (m['content'] as String?) ??
                                  (m['message'] as String?) ??
                                  (m['text'] as String?) ??
                                  '';

                              // DEBUG: Log message details for next topic debugging
                              final msgRole =
                                  (m['role'] as String?) ??
                                  (m['sender'] as String?) ??
                                  'unknown';
                              debugPrint(
                                '[NextTopics DEBUG] Message #$i: role=$msgRole, isUser=$isUser, isSystem=$isSystem, contentLen=${content.length}',
                              );

                              final nextTopics = (!isUser && !isSystem)
                                  ? _extractNextTopics(content)
                                  : <String>[];

                              if (!isUser && !isSystem) {
                                debugPrint(
                                  '[NextTopics DEBUG] Extracted ${nextTopics.length} topics: $nextTopics',
                                );
                                if (nextTopics.isEmpty && content.length > 50) {
                                  // Log last 300 chars to see what AI actually said
                                  final suffix = content.length > 300
                                      ? content.substring(content.length - 300)
                                      : content;
                                  debugPrint(
                                    '[NextTopics DEBUG] AI response ending: $suffix',
                                  );
                                }
                              }

                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  TweenAnimationBuilder<double>(
                                    key: ValueKey(
                                      m['id'] ?? 'msg_$i',
                                    ), // OPTIMIZATION: Stable widget identity
                                    tween: Tween(begin: 0.0, end: 1.0),
                                    duration: const Duration(milliseconds: 300),
                                    curve: Curves.easeOut,
                                    builder: (context, value, child) {
                                      return Opacity(
                                        opacity: value,
                                        child: Transform.translate(
                                          offset: Offset(0, 20 * (1 - value)),
                                          child: child,
                                        ),
                                      );
                                    },
                                    child: Align(
                                      alignment: isUser
                                          ? Alignment.centerRight
                                          : Alignment.centerLeft,
                                      child: Card(
                                        // UI IMPROVEMENT: Card elevation (Area 1)
                                        elevation: 2,
                                        shadowColor: Colors.black.withOpacity(
                                          0.1,
                                        ),
                                        margin: const EdgeInsets.symmetric(
                                          vertical:
                                              8, // UI IMPROVEMENT: Increased spacing (Area 1)
                                          horizontal: 4,
                                        ),
                                        shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(
                                            16,
                                          ), // UI IMPROVEMENT: More rounded (Area 2)
                                        ),
                                        child: Container(
                                          constraints: BoxConstraints(
                                            maxWidth:
                                                MediaQuery.of(
                                                  context,
                                                ).size.width *
                                                0.85, // Slightly wider to accommodate actions
                                          ),
                                          padding: const EdgeInsets.all(
                                            16,
                                          ), // UI IMPROVEMENT: Increased padding (Area 1)
                                          decoration: BoxDecoration(
                                            // UI IMPROVEMENT: Gradient background for user messages (Area 2 & 7)
                                            gradient: isUser
                                                ? LinearGradient(
                                                    colors: [
                                                      const Color(
                                                        0xFF2563EB,
                                                      ), // Modern blue
                                                      const Color(
                                                        0xFF1E40AF,
                                                      ), // Darker blue
                                                    ],
                                                    begin: Alignment.topLeft,
                                                    end: Alignment.bottomRight,
                                                  )
                                                : null,
                                            color: isUser
                                                ? null
                                                : (isSystem
                                                      ? bubbleBg
                                                      : theme.cardColor),
                                            borderRadius: BorderRadius.circular(
                                              16,
                                            ),
                                            border: !isUser && !isSystem
                                                ? Border.all(
                                                    color: theme.dividerColor
                                                        .withOpacity(0.1),
                                                    width: 1,
                                                  )
                                                : null,
                                          ),
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              if (timeText.isNotEmpty) ...[
                                                Text(
                                                  timeText,
                                                  style: theme
                                                      .textTheme
                                                      .bodySmall
                                                      ?.copyWith(
                                                        color: contentColor
                                                            .withOpacity(0.7),
                                                        fontSize:
                                                            11, // UI IMPROVEMENT: Smaller timestamp (Area 3)
                                                      ),
                                                ),
                                                const SizedBox(height: 4),
                                              ],
                                              if (m['type'] == 'voice') ...[
                                                Row(
                                                  mainAxisSize: MainAxisSize.min,
                                                  children: [
                                                    Icon(
                                                      Icons.mic,
                                                      size: 13,
                                                      color: contentColor.withOpacity(0.75),
                                                    ),
                                                    const SizedBox(width: 4),
                                                    Text(
                                                      'Spoken via Voice Tutor',
                                                      style: theme.textTheme.bodySmall?.copyWith(
                                                        color: contentColor.withOpacity(0.75),
                                                        fontSize: 10,
                                                        fontWeight: FontWeight.w600,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                                const SizedBox(height: 4),
                                              ],
                                              if (m['type'] == 'audio' &&
                                                  (m['url'] as String?) !=
                                                      null) ...[
                                                Row(
                                                  children: [
                                                    IconButton(
                                                      icon: const Icon(
                                                        Icons
                                                            .play_circle_filled,
                                                        size: 32,
                                                      ),
                                                      color: contentColor,
                                                      onPressed: () =>
                                                          _playStickyAudio(
                                                            m['url'] as String,
                                                          ),
                                                    ),
                                                    if ((m['transcript']
                                                            as String?) ==
                                                        null) ...[
                                                      const SizedBox(width: 8),
                                                      SizedBox(
                                                        width: 16,
                                                        height: 16,
                                                        child:
                                                            CircularProgressIndicator(
                                                              strokeWidth: 2,
                                                              color:
                                                                  contentColor,
                                                            ),
                                                      ),
                                                      const SizedBox(width: 8),
                                                      Text(
                                                        'Synthesizing...',
                                                        style: theme
                                                            .textTheme
                                                            .bodySmall
                                                            ?.copyWith(
                                                              fontStyle:
                                                                  FontStyle
                                                                      .italic,
                                                              color: contentColor
                                                                  .withOpacity(
                                                                    0.7,
                                                                  ),
                                                            ),
                                                      ),
                                                    ],
                                                  ],
                                                ),
                                                const SizedBox(height: 4),
                                              ],
                                              if (((m['content'] as String?)
                                                          ?.isNotEmpty ??
                                                      false) ||
                                                  ((m['message'] as String?)
                                                          ?.isNotEmpty ??
                                                      false) ||
                                                  ((m['text'] as String?)
                                                          ?.isNotEmpty ??
                                                      false)) ...[
                                                if (!isUser && !isSystem)
                                                  MathMarkdownBody(
                                                    data:
                                                        (m['content']
                                                            as String?) ??
                                                        (m['message']
                                                            as String?) ??
                                                        (m['text'] as String? ??
                                                            ''),
                                                    styleSheet:
                                                        MarkdownStyleSheet.fromTheme(
                                                          theme,
                                                        ).copyWith(
                                                          h1: theme
                                                              .textTheme
                                                              .titleLarge
                                                              ?.copyWith(
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w800,
                                                                fontSize: 20,
                                                                height: 1.4,
                                                              ),
                                                          h2: theme
                                                              .textTheme
                                                              .titleMedium
                                                              ?.copyWith(
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w700,
                                                                fontSize: 18,
                                                                height: 1.4,
                                                              ),
                                                          h3: theme
                                                              .textTheme
                                                              .titleSmall
                                                              ?.copyWith(
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w700,
                                                                fontSize: 16,
                                                                height: 1.3,
                                                              ),
                                                          p: theme
                                                              .textTheme
                                                              .bodyMedium,
                                                          listBullet: theme
                                                              .textTheme
                                                              .bodyMedium,
                                                          strong: theme
                                                              .textTheme
                                                              .bodyMedium
                                                              ?.copyWith(
                                                                fontWeight:
                                                                    FontWeight
                                                                        .bold,
                                                              ),
                                                        ),
                                                  )
                                                else
                                                  Text(
                                                    (m['content'] as String?) ??
                                                        (m['message']
                                                            as String?) ??
                                                        (m['text'] as String? ??
                                                            ''),
                                                    style: theme
                                                        .textTheme
                                                        .bodyMedium
                                                        ?.copyWith(
                                                          color: contentColor,
                                                        ),
                                                  ),
                                              ],
                                              if ((m['transcript'] as String?)
                                                      ?.isNotEmpty ??
                                                  false) ...[
                                                const SizedBox(height: 6),
                                                Text(
                                                  'Transcript: ${m['transcript']}',
                                                  style: theme
                                                      .textTheme
                                                      .bodySmall
                                                      ?.copyWith(
                                                        fontStyle:
                                                            FontStyle.italic,
                                                        color: theme.hintColor,
                                                      ),
                                                ),
                                              ],
                                              // Assistant action buttons: show Retry only when error; otherwise show full set
                                              if (!isUser && !isSystem) ...[
                                                const SizedBox(height: 8),
                                                Builder(
                                                  builder: (context) {
                                                    final actionsColor = theme
                                                        .colorScheme
                                                        .secondary;
                                                    final actionsBg = theme
                                                        .colorScheme
                                                        .surfaceVariant
                                                        .withOpacity(0.5);
                                                    return Container(
                                                      padding:
                                                          const EdgeInsets.symmetric(
                                                            horizontal: 8,
                                                            vertical: 6,
                                                          ),
                                                      decoration: BoxDecoration(
                                                        color: actionsBg,
                                                        borderRadius:
                                                            BorderRadius.circular(
                                                              10,
                                                            ),
                                                      ),
                                                      child: Wrap(
                                                        spacing: 6,
                                                        runSpacing: 4,
                                                        crossAxisAlignment:
                                                            WrapCrossAlignment
                                                                .center,
                                                        children: [
                                                          if ((m['error']
                                                                  as bool?) ==
                                                              true) ...[
                                                            TextButton.icon(
                                                              style: TextButton.styleFrom(
                                                                padding:
                                                                    const EdgeInsets.symmetric(
                                                                      horizontal:
                                                                          6,
                                                                      vertical:
                                                                          4,
                                                                    ),
                                                                minimumSize:
                                                                    const Size(
                                                                      0,
                                                                      0,
                                                                    ),
                                                                tapTargetSize:
                                                                    MaterialTapTargetSize
                                                                        .shrinkWrap,
                                                                foregroundColor:
                                                                    actionsColor,
                                                              ),
                                                              icon: Icon(
                                                                Icons.refresh,
                                                                size: 16,
                                                                color:
                                                                    actionsColor,
                                                              ),
                                                              label: const Text(
                                                                'Retry',
                                                                style:
                                                                    TextStyle(
                                                                      fontSize:
                                                                          12,
                                                                    ),
                                                              ),
                                                              onPressed:
                                                                  (_awaitingAI ||
                                                                      _isSending ||
                                                                      _retrying)
                                                                  ? null
                                                                  : () => _retryAssistant(
                                                                      m,
                                                                      i,
                                                                      messages,
                                                                    ),
                                                            ),
                                                          ] else ...[
                                                            // UI IMPROVEMENT: Full-width action buttons with labels (Area 4)
                                                            Container(
                                                              width: double
                                                                  .infinity,
                                                              margin:
                                                                  const EdgeInsets.only(
                                                                    top: 4,
                                                                  ),
                                                              child: Row(
                                                                mainAxisAlignment:
                                                                    MainAxisAlignment
                                                                        .spaceEvenly,
                                                                children: [
                                                                  // TTS/Audio button
                                                                  Builder(
                                                                    builder: (context) {
                                                                      final messageId =
                                                                          (m['id']
                                                                              as String?) ??
                                                                          '';
                                                                      final isGenerating =
                                                                          _generatingTTSFor.contains(
                                                                            messageId,
                                                                          );
                                                                      final hasVoiceUrl =
                                                                          ((m['voiceUrl']
                                                                                      as String?)
                                                                                  ?.isNotEmpty ??
                                                                              false) ||
                                                                          ((m['voice_url']
                                                                                      as String?)
                                                                                  ?.isNotEmpty ??
                                                                              false);

                                                                      if (isGenerating) {
                                                                        return Column(
                                                                          mainAxisSize:
                                                                              MainAxisSize.min,
                                                                          children: [
                                                                            SizedBox(
                                                                              width: 20,
                                                                              height: 20,
                                                                              child: CircularProgressIndicator(
                                                                                strokeWidth: 2,
                                                                                valueColor:
                                                                                    AlwaysStoppedAnimation<
                                                                                      Color
                                                                                    >(
                                                                                      actionsColor.withOpacity(
                                                                                        0.7,
                                                                                      ),
                                                                                    ),
                                                                              ),
                                                                            ),
                                                                            const SizedBox(
                                                                              height: 4,
                                                                            ),
                                                                            Text(
                                                                              'Loading',
                                                                              style: TextStyle(
                                                                                fontSize: 10,
                                                                                color: actionsColor.withOpacity(
                                                                                  0.7,
                                                                                ),
                                                                              ),
                                                                            ),
                                                                          ],
                                                                        );
                                                                      }

                                                                      return InkWell(
                                                                        onTap:
                                                                            (_awaitingAI ||
                                                                                _isSending)
                                                                            ? null
                                                                            : () => _playTTSForMessage(
                                                                                m,
                                                                              ),
                                                                        borderRadius:
                                                                            BorderRadius.circular(
                                                                              8,
                                                                            ),
                                                                        child: Padding(
                                                                          padding:
                                                                              const EdgeInsets.all(
                                                                                4,
                                                                              ),
                                                                          child: Column(
                                                                            mainAxisSize:
                                                                                MainAxisSize.min,
                                                                            children: [
                                                                              Icon(
                                                                                hasVoiceUrl
                                                                                    ? Icons.play_circle_outline
                                                                                    : Icons.volume_up,
                                                                                color: hasVoiceUrl
                                                                                    ? Colors.green
                                                                                    : actionsColor,
                                                                                size: 20,
                                                                              ),
                                                                              const SizedBox(
                                                                                height: 4,
                                                                              ),
                                                                              Text(
                                                                                hasVoiceUrl
                                                                                    ? 'Play'
                                                                                    : 'Read',
                                                                                style: TextStyle(
                                                                                  fontSize: 10,
                                                                                  color: actionsColor,
                                                                                ),
                                                                              ),
                                                                            ],
                                                                          ),
                                                                        ),
                                                                      );
                                                                    },
                                                                  ),
                                                                  // Copy button
                                                                  InkWell(
                                                                    onTap: () =>
                                                                        _copyMessage(
                                                                          m,
                                                                        ),
                                                                    borderRadius:
                                                                        BorderRadius.circular(
                                                                          8,
                                                                        ),
                                                                    child: Padding(
                                                                      padding:
                                                                          const EdgeInsets.all(
                                                                            4,
                                                                          ),
                                                                      child: Column(
                                                                        mainAxisSize:
                                                                            MainAxisSize.min,
                                                                        children: [
                                                                          Icon(
                                                                            Icons.copy,
                                                                            color:
                                                                                actionsColor,
                                                                            size:
                                                                                20,
                                                                          ),
                                                                          const SizedBox(
                                                                            height:
                                                                                4,
                                                                          ),
                                                                          Text(
                                                                            'Copy',
                                                                            style: TextStyle(
                                                                              fontSize: 10,
                                                                              color: actionsColor,
                                                                            ),
                                                                          ),
                                                                        ],
                                                                      ),
                                                                    ),
                                                                  ),

                                                                  // EL10 button
                                                                  Builder(
                                                                    builder: (context) {
                                                                      // Disable but don't show spinner
                                                                      final isDisabled =
                                                                          _awaitingAI ||
                                                                          _isSending;

                                                                      return InkWell(
                                                                        onTap:
                                                                            isDisabled
                                                                            ? null
                                                                            : () => _explainLikeTen(
                                                                                m,
                                                                              ),
                                                                        borderRadius:
                                                                            BorderRadius.circular(
                                                                              8,
                                                                            ),
                                                                        child: Opacity(
                                                                          opacity:
                                                                              isDisabled
                                                                              ? 0.5
                                                                              : 1.0,
                                                                          child: Padding(
                                                                            padding: const EdgeInsets.all(
                                                                              4,
                                                                            ),
                                                                            child: Column(
                                                                              mainAxisSize: MainAxisSize.min,
                                                                              children: [
                                                                                Icon(
                                                                                  Icons.school,
                                                                                  color: actionsColor,
                                                                                  size: 20,
                                                                                ),
                                                                                const SizedBox(
                                                                                  height: 4,
                                                                                ),
                                                                                Text(
                                                                                  'EL10',
                                                                                  style: TextStyle(
                                                                                    fontSize: 10,
                                                                                    color: actionsColor,
                                                                                  ),
                                                                                ),
                                                                              ],
                                                                            ),
                                                                          ),
                                                                        ),
                                                                      );
                                                                    },
                                                                  ),
                                                                ],
                                                              ),
                                                            ),
                                                          ],
                                                        ],
                                                      ),
                                                    );
                                                  },
                                                ),
                                              ],
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  // Next topic suggestion buttons - OUTSIDE the bubble
                                  if (nextTopics.isNotEmpty) ...[
                                    Padding(
                                      padding: const EdgeInsets.only(
                                        left: 8,
                                        right: 8,
                                        bottom: 8,
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'Continue learning:',
                                            style: theme.textTheme.bodySmall
                                                ?.copyWith(
                                                  color: theme.hintColor,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                          ),
                                          const SizedBox(height: 8),
                                          Wrap(
                                            spacing: 8,
                                            runSpacing: 8,
                                            children: nextTopics.map((topic) {
                                              return Material(
                                                color: theme
                                                    .colorScheme
                                                    .primaryContainer
                                                    .withOpacity(0.5),
                                                borderRadius:
                                                    BorderRadius.circular(20),
                                                child: InkWell(
                                                  onTap: () {
                                                    _controller.clear();
                                                    _sendMessageWithStreaming(topic);
                                                  },
                                                  borderRadius:
                                                      BorderRadius.circular(20),
                                                  child: Container(
                                                    padding:
                                                        const EdgeInsets.symmetric(
                                                          horizontal: 14,
                                                          vertical: 8,
                                                        ),
                                                    child: Text(
                                                      topic,
                                                      style: TextStyle(
                                                        color: theme
                                                            .colorScheme
                                                            .primary,
                                                        fontSize: 13,
                                                        fontWeight:
                                                            FontWeight.w500,
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              );
                                            }).toList(),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ],
                              );
                            },
                          ),
                        ),
                        // Embedded quick toggle for Voice Tutor Mode
                        Container(
                          margin: const EdgeInsets.fromLTRB(14, 0, 14, 4),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            color: Theme.of(context).brightness == Brightness.dark
                                ? const Color(0xFF1E2230)
                                : const Color(0xFFF0F4FF),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: const Color(0xFF9B59FF).withOpacity(0.25),
                            ),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(4),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF9B59FF).withOpacity(0.15),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(Icons.headset_mic_rounded, size: 14, color: Color(0xFF9B59FF)),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  'Hands-free Voice Tutor available for this topic',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w500,
                                    color: Theme.of(context).colorScheme.onSurface.withOpacity(0.75),
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              GestureDetector(
                                onTap: () => _showVoiceModeDialog(),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    gradient: const LinearGradient(
                                      colors: [Color(0xFF4F8EF7), Color(0xFF9B59FF)],
                                    ),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: const Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        'Start Call',
                                        style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      SizedBox(width: 2),
                                      Icon(Icons.arrow_forward_ios_rounded, color: Colors.white, size: 9),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        SafeArea(
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                            child: Row(
                              children: [
                                Expanded(
                                  child: TextField(
                                    controller: _controller,
                                    focusNode: _textFocus,
                                    textInputAction: TextInputAction.send,
                                    onSubmitted: (value) {
                                      final text = value.trim();
                                      if (text.isEmpty) return;
                                      _controller.clear();
                                      // Hide keyboard when user submits
                                      FocusManager.instance.primaryFocus
                                          ?.unfocus();
                                      _sendMessageWithStreaming(text);
                                    },
                                    minLines: 1,
                                    maxLines: 4,
                                    enabled: !_isSending && !showThinking,
                                    decoration: const InputDecoration(
                                      hintText:
                                          'Ask a question or type a topic…',
                                      border: OutlineInputBorder(),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 4),
                                IconButton(
                                  icon: const Icon(Icons.headset_mic_rounded, color: Color(0xFF9B59FF)),
                                  tooltip: 'Voice Tutor Mode',
                                  onPressed: (showThinking || _isSending)
                                      ? null
                                      : () => _showVoiceModeDialog(),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.mic_none),
                                  tooltip: 'Voice note attachment',
                                  onPressed: (showThinking || _isSending)
                                      ? null
                                      : _startVoiceNote,
                                ),
                                const SizedBox(width: 4),
                                ElevatedButton(
                                  onPressed:
                                      (_isSending ||
                                          showThinking ||
                                          _isInitializingStudy)
                                      ? null
                                      : () {
                                          final text = _controller.text.trim();
                                          if (text.isEmpty) return;
                                          // Clear immediately so the button re-enables
                                          _controller.clear();
                                          // Hide keyboard on send
                                          FocusManager.instance.primaryFocus
                                              ?.unfocus();
                                          // Fire-and-forget send with streaming; don't await to avoid UI lock
                                          _sendMessageWithStreaming(text);
                                        },
                                  child: const Icon(Icons.send),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (showThinking || _isInitializingStudy)
                      Positioned(
                        bottom: 72,
                        left: 0,
                        right: 0,
                        child: Center(
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                            decoration: BoxDecoration(
                              color: Theme.of(
                                context,
                              ).colorScheme.surface.withOpacity(0.9),
                              borderRadius: BorderRadius.circular(20),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withOpacity(0.08),
                                  blurRadius: 8,
                                ),
                              ],
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  _isInitializingStudy
                                      ? 'Analyzing your note...'
                                      : 'Processing...',
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    if (_showScrollToBottom)
                      Positioned(
                        // Place above the input bar to avoid overlapping the send button
                        bottom: 96,
                        right: 16,
                        child: FloatingActionButton.small(
                          heroTag: 'scroll-to-bottom',
                          onPressed: _scrollToBottom,
                          backgroundColor: Theme.of(
                            context,
                          ).colorScheme.secondary,
                          child: const Icon(Icons.arrow_downward),
                        ),
                      ),
                  ],
                );
              },
            ),
    );
  }

  // Retry generation for the given assistant message
  Future<void> _retryAssistant(
    Map<String, dynamic> m,
    int index,
    List<Map<String, dynamic>> messages,
  ) async {
    // If already waiting for AI or sending, ignore retries
    if (_awaitingAI || _isSending || _retrying) return;
    // Enter waiting state and hide keyboard
    setState(() {
      _awaitingAI = true;
      _retrying = true;
      _lastUserSendAt = DateTime.now();
    });
    FocusManager.instance.primaryFocus?.unfocus();
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    // If this retry was triggered from a timeout fallback bubble, delete it first
    try {
      final isError = (m['error'] as bool?) == true;
      final meta = (m['meta'] as Map<String, dynamic>?) ?? {};
      final source = (meta['source'] as String?) ?? '';
      final docId = (m['id'] as String?) ?? '';
      if (isError &&
          docId.isNotEmpty &&
          (source == 'init_timeout' || source == 'send_timeout')) {
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .collection('messages')
            .doc(docId)
            .delete();
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .update({'last_updated': FieldValue.serverTimestamp()});
      }
    } catch (_) {}
    // Also cancel any pending timers before we re-trigger
    _aiTimeoutTimer?.cancel();
    _initTimeoutTimer?.cancel();
    final String stage = (m['stage'] as String?) ?? 'qa';
    final Map<String, dynamic> payload = {
      'uid': user.uid,
      'sessionId': widget.sessionId,
      'subject': widget.subject,
      'level': widget.level,
      'topic': (_sessionTopic ?? widget.topic),
      'stage': stage,
      'input_type': 'retry',
    };
    if (stage == 'qa') {
      // find previous user message text
      String prevText = '';
      for (int j = index - 1; j >= 0; j--) {
        final mj = messages[j];
        final roleJ =
            (mj['role'] as String?) ?? (mj['sender'] as String?) ?? '';
        if (roleJ == 'user') {
          prevText =
              (mj['content'] as String?) ?? (mj['message'] as String? ?? '');
          break;
        }
      }
      if (prevText.isEmpty) return;
      payload['text'] = prevText.trim();
    } else if (stage == 'area_content') {
      final area = _currentArea ?? '';
      if (area.isEmpty) return;
      payload['selected_area'] = area;
      payload['text'] = area;
    } else if (stage == 'init') {
      payload['text'] = '';
      payload['input_type'] = 'init';
    }
    try {
      // Attach App Check token when available
      String? appCheckToken;
      try {
        appCheckToken = await FirebaseAppCheck.instance.getToken();
      } catch (_) {
        appCheckToken = null;
      }
      final headers = {
        'Content-Type': 'application/json',
        if (appCheckToken != null && appCheckToken.isNotEmpty)
          'X-Firebase-AppCheck': appCheckToken,
      };
      final resp = await http
          .post(
            Uri.parse(
              '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
            ),
            headers: headers,
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 60));
      if (resp.statusCode == 200 && _awaitingAI) {
        try {
          final body = jsonDecode(resp.body) as Map<String, dynamic>;
          final reply = (body['reply'] as String?) ?? '';
          final voiceUrl = (body['voice_url'] as String?) ?? '';
          if (reply.trim().isNotEmpty) {
            await _echoAssistantReply(
              reply.trim(),
              voiceUrl: voiceUrl,
              stage: stage,
              source: 'http_echo_retry',
            );
          } else {
            // Empty reply? Trigger fallback
            throw Exception('Empty reply from AI');
          }
        } catch (_) {
          // If parsing fails or empty reply, we want to trigger fallback
          rethrow;
        }
      } else if (resp.statusCode != 200 && _awaitingAI) {
        throw Exception('Server error: ${resp.statusCode}');
      }
    } catch (e) {
      debugPrint('[TutorRetry] Error: $e');
      // Force fallback message immediately if we know it failed
      if (mounted && _awaitingAI) {
        _triggerFallbackMessage('retry_error');
      }
    } finally {
      if (mounted) {
        setState(() {
          _retrying = false;
        });
      }
    }
    // Fresh send-timeout guard for the retry request (65s)
    _aiTimeoutTimer?.cancel();
    _aiTimeoutTimer = Timer(const Duration(seconds: 65), () async {
      if (!mounted) return;
      if (_awaitingAI) {
        // Use the shared fallback trigger
        await _triggerFallbackMessage('send_timeout');
      }
    });
  }

  /// Stream tutor response in real-time using Server-Sent Events
  Future<void> _sendMessageWithStreaming(String text) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || text.trim().isEmpty) return;
    if (!await NetworkUtils.ensureOnline(context)) return;

    setState(() {
      _isSending = true;
      _awaitingAI = true;
      _lastUserSendAt = DateTime.now();
    });

    // Hide keyboard immediately after send
    FocusManager.instance.primaryFocus?.unfocus();

    // Immediately add user message to local cache
    final localMsg = {
      'role': 'user',
      'type': 'text',
      'content': text.trim(),
      'createdAt': DateTime.now().toIso8601String(),
    };
    _cachedMessages = List<Map<String, dynamic>>.from(_cachedMessages)
      ..add(Map<String, dynamic>.from(localMsg));

    // Fire-and-forget cache write
    Future(() => _saveCacheToDisk(_cachedMessages));

    try {
      // Add user message to Firestore
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .add({
            'role': 'user',
            'type': 'text',
            'content': text.trim(),
            'createdAt': FieldValue.serverTimestamp(),
          });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Failed to send (queued offline): ${e is FirebaseException ? e.message ?? 'Firestore error' : 'Network error'}',
          ),
        ),
      );
    }

    // Determine stage based on session mode/area selection
    String stage = 'qa';
    Map<String, dynamic> extra = {};
    if ((_mode == 'area_selection') &&
        ((_currentArea == null) || _currentArea!.isEmpty)) {
      stage = 'area_content';
      extra['selected_area'] = text.trim();
      // Persist area selection on session
      try {
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .set({
              'current_area': text.trim(),
              'mode': 'study',
            }, SetOptions(merge: true));
        _currentArea = text.trim();
        _mode = 'study';
      } catch (_) {}
    }

    // Fetch recent conversation history for context
    List<Map<String, String>> recentHistory = [];
    try {
      final historySnap = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('createdAt', descending: true)
          .limit(10)
          .get();

      for (var doc in historySnap.docs) {
        final data = doc.data();
        final role = data['role'] ?? data['sender'] ?? 'user';
        final content = data['content'] ?? data['text'] ?? '';
        if (content.isNotEmpty &&
            (role == 'user' ||
                role == 'assistant' ||
                role == 'ai' ||
                role == 'student')) {
          recentHistory.insert(0, {'role': role, 'content': content});
        }
      }
      debugPrint(
        '[TutorStreamSend] Fetched ${recentHistory.length} messages for context',
      );
    } catch (e) {
      debugPrint('[TutorStreamSend] Failed to fetch history: $e');
    }

    setState(() => _isSending = false);

    // Start streaming response
    _streamTutorResponse(
      uid: user.uid,
      sessionId: widget.sessionId,
      subject: widget.subject,
      level: widget.level,
      topic: _sessionTopic ?? widget.topic,
      text: text.trim(),
      stage: stage,
      selectedArea: extra['selected_area'] as String?,
      conversationHistory: recentHistory,
    );

    // Timeout guard: if no response after 65 seconds, show fallback
    _aiTimeoutTimer?.cancel();
    _aiTimeoutTimer = Timer(const Duration(seconds: 65), () async {
      if (!mounted) return;
      if (_awaitingAI) {
        await _triggerFallbackMessage('stream_timeout');
      }
    });
  }

  /// Get tutor response (non-streaming) and display it
  Future<void> _streamTutorResponse({
    required String uid,
    required String sessionId,
    required String subject,
    required String level,
    required String topic,
    required String text,
    required String stage,
    String? selectedArea,
    List<Map<String, String>>? conversationHistory,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    try {
      debugPrint('[TutorResponse] Starting tutor response...');

      final aiService = ExamAIService();

      // Get response (non-streaming)
      final response = await aiService.generateTutorResponse(
        uid: uid,
        sessionId: sessionId,
        subject: subject,
        level: level,
        topic: topic,
        text: text,
        stage: stage,
        selectedArea: selectedArea,
        conversationHistory: conversationHistory,
      );

      if (!mounted) return;

      _aiTimeoutTimer?.cancel();

      if (response.startsWith('Error:')) {
        debugPrint('[TutorResponse] Error response: $response');
        await _triggerFallbackMessage('response_error');
        return;
      }

      if (response.isEmpty) {
        debugPrint('[TutorResponse] Empty response');
        await _triggerFallbackMessage('empty_response');
        return;
      }

      // Clean response
      String cleanReply = response.trim();
      if (cleanReply.startsWith('For the topic you selected') ||
          cleanReply.startsWith('For your selected topic')) {
        final idx = cleanReply.indexOf(':');
        if (idx != -1 && idx < 150) {
          cleanReply = cleanReply.substring(idx + 1).trim();
        }
      }

      debugPrint('[TutorResponse] Response complete: ${cleanReply.length} chars');

      // Add response to Firestore
      await _db
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(sessionId)
          .collection('messages')
          .add({
            'role': 'assistant',
            'type': 'text',
            'content': cleanReply,
            'stage': stage,
            'error': false,
            'createdAt': FieldValue.serverTimestamp(),
            'meta': {'source': 'tutor_response'},
          });

      await _db
          .collection('users')
          .doc(uid)
          .collection('tutor_sessions')
          .doc(sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});

      // Update local cache
      final localMsg = {
        'role': 'assistant',
        'type': 'text',
        'content': cleanReply,
        'stage': stage,
        'error': false,
        'createdAt': DateTime.now().toIso8601String(),
        'meta': {'source': 'tutor_response'},
      };
      _cachedMessages = List<Map<String, dynamic>>.from(_cachedMessages)
        ..add(Map<String, dynamic>.from(localMsg));

      // Fire-and-forget cache write
      Future(() => _saveCacheToDisk(_cachedMessages));

      if (mounted) {
        setState(() {
          _awaitingAI = false;
        });
      }

      debugPrint('[TutorResponse] Response saved to Firestore');
    } catch (e, stack) {
      debugPrint('[TutorResponse] Fatal error: $e');
      debugPrint('[TutorResponse] Stack: $stack');

      if (mounted && _awaitingAI) {
        await _triggerFallbackMessage('response_fatal_error');
      }
    }
  }

  Future<void> _triggerFallbackMessage(String source) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .add({
            'role': 'assistant',
            'type': 'text',
            'content':
                'I couldn\'t fetch a response right now. Tap Retry to try again.',
            'error': true,
            'createdAt': FieldValue.serverTimestamp(),
            'meta': {'source': source},
          });
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});
    } catch (_) {}
    if (mounted) {
      setState(() {
        _awaitingAI = false;
      });
    }
  }

  // Request EL10 rewrite for the given assistant message
  Future<void> _explainLikeTen(Map<String, dynamic> m) async {
    debugPrint('[EL10] Button tapped');
    // If already waiting for AI or sending, ignore EL10
    if (_awaitingAI || _isSending) {
      debugPrint('[EL10] Skipped - already waiting');
      return;
    }
    // Enter waiting state and hide keyboard
    debugPrint('[EL10] Starting request...');
    setState(() {
      _awaitingAI = true;
      _lastUserSendAt = DateTime.now();
    });
    FocusManager.instance.primaryFocus?.unfocus();
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      if (mounted) {
        setState(() => _awaitingAI = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Please sign in to use this feature')),
        );
      }
      return;
    }
    final content =
        (m['content'] as String?) ??
        (m['message'] as String?) ??
        (m['text'] as String? ?? '');
    if (content.isEmpty) {
      if (mounted) {
        setState(() => _awaitingAI = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('No content to simplify')));
      }
      return;
    }
    final payload = {
      'uid': user.uid,
      'sessionId': widget.sessionId,
      'subject': widget.subject,
      'level': widget.level,
      'topic': (_sessionTopic ?? widget.topic),
      'stage': 'el10',
      'input_type': 'el10',
      'text': content,
    };
    debugPrint(
      '[EL10] Sending to ${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
    );
    try {
      // Attach App Check token when available
      String? appCheckToken;
      try {
        appCheckToken = await FirebaseAppCheck.instance.getToken();
      } catch (_) {
        appCheckToken = null;
      }
      final headers = {
        'Content-Type': 'application/json',
        if (appCheckToken != null && appCheckToken.isNotEmpty)
          'X-Firebase-AppCheck': appCheckToken,
      };
      final resp = await http
          .post(
            Uri.parse(
              '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
            ),
            headers: headers,
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 60)); // Increased from 10s
      debugPrint(
        '[EL10] Got response: ${resp.statusCode} body length: ${resp.body.length}, _awaitingAI=$_awaitingAI',
      );
      if (resp.statusCode == 200) {
        debugPrint('[EL10] Response 200 OK, processing...');
        try {
          final body = jsonDecode(resp.body) as Map<String, dynamic>;
          final reply = (body['reply'] as String?) ?? '';
          final voiceUrl = (body['voice_url'] as String?) ?? '';
          debugPrint('[EL10] Reply length: ${reply.length}');
          if (reply.trim().isNotEmpty) {
            await _echoAssistantReply(
              reply.trim(),
              voiceUrl: voiceUrl,
              stage: 'el10',
              source: 'http_echo_el10',
            );
          } else {
            throw Exception('Empty EL10 response');
          }
        } catch (e) {
          debugPrint('[EL10] Parse error: $e');
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Failed to simplify. Please try again.'),
              ),
            );
          }
        }
      } else if (resp.statusCode != 200) {
        debugPrint('[EL10] HTTP error: ${resp.statusCode}');
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('EL10 failed: HTTP ${resp.statusCode}')),
          );
        }
      }
    } catch (e) {
      debugPrint('[EL10] Request exception: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('EL10 request failed. Check your connection.'),
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _awaitingAI = false);
      }
    }
  }

  Future<void> _playTTSForMessage(Map<String, dynamic> m) async {
    // If audio already exists, play from cache
    final existingUrl =
        (m['voice_url'] as String?) ?? (m['voiceUrl'] as String?);
    if (existingUrl != null && existingUrl.isNotEmpty) {
      await _playStickyAudio(existingUrl);
      return;
    }

    if (_awaitingAI || _isSending) return;
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    final text =
        (m['content'] as String?) ??
        (m['message'] as String?) ??
        (m['text'] as String? ?? '');
    if (text.isEmpty) return;

    // Track which message is generating TTS
    final messageId = (m['id'] as String?) ?? '';
    setState(() {
      _generatingTTSFor.add(messageId);
    });

    FocusManager.instance.primaryFocus?.unfocus();
    try {
      // Helper with retry/backoff for flaky networks/DNS issues
      Future<String> _tryFetchTtsUrl({required int attempts}) async {
        int remaining = attempts;
        Exception? lastErr;
        while (remaining > 0) {
          try {
            final resp = await http
                .post(
                  Uri.parse(
                    '${Constants.functionsBaseUrl}${Constants.generateTutorTtsEndpoint}',
                  ),
                  headers: {'Content-Type': 'application/json'},
                  body: jsonEncode({
                    'uid': user.uid,
                    'sessionId': widget.sessionId,
                    'text': text,
                    'language': _ttsLang,
                  }),
                )
                .timeout(const Duration(seconds: 45));
            if (resp.statusCode != 200) {
              final preview = resp.body;
              final end = preview.length < 160 ? preview.length : 160;
              final snippet = preview.substring(0, end);
              throw Exception('HTTP ${resp.statusCode}: $snippet');
            }
            final body = jsonDecode(resp.body) as Map<String, dynamic>;
            final url = (body['voice_url'] as String?) ?? '';
            if (url.isEmpty) throw Exception('No audio URL in response');
            return url;
          } catch (e) {
            lastErr = e is Exception ? e : Exception('$e');
            remaining -= 1;
            if (remaining > 0) {
              // Backoff: 0.8s, then 1.6s
              await Future.delayed(
                Duration(milliseconds: 800 * (2 - remaining + 1)),
              );
            }
          }
        }
        throw lastErr ?? Exception('TTS request failed');
      }

      final url = await _tryFetchTtsUrl(attempts: 2);
      if (url.isEmpty) {
        throw Exception('TTS produced no audio URL');
      }
      final String? docId = m['id'] as String?;
      if (docId != null && docId.isNotEmpty) {
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .collection('messages')
            .doc(docId)
            .set({
              'voice_url': url,
              'meta': {'source': 'tts', 'lang': _ttsLang},
            }, SetOptions(merge: true));
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .update({'last_updated': FieldValue.serverTimestamp()});
      } else {
        // Fallback: add a new audio message
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .collection('messages')
            .add({
              'role': 'assistant',
              'type': 'audio',
              'voice_url': url,
              'createdAt': FieldValue.serverTimestamp(),
              'meta': {'source': 'tts', 'lang': _ttsLang},
            });
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .update({'last_updated': FieldValue.serverTimestamp()});
      }
      // Play immediately
      await _playStickyAudio(url);
    } catch (e, stack) {
      LoggingService().logError(
        message: 'TTS Error',
        stackTrace: stack.toString(),
        screenName: '/tutor/chat',
        additionalData: {'error': e.toString(), 'sessionId': widget.sessionId},
      );
      final msg = e.toString();
      final isDnsIssue =
          msg.contains('Failed host lookup') || msg.contains('SocketException');
      final help = isDnsIssue
          ? 'Network/DNS error: unable to reach Google services. Check VPN/Firewall/DNS settings and try again.'
          : 'TTS failed: $msg';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(help)));
    } finally {
      if (mounted) {
        setState(() {
          _generatingTTSFor.remove(messageId);
        });
      }
    }
  }

  String _formatTime(Duration duration) {
    String twoDigits(int n) => n.toString().padLeft(2, '0');
    final minutes = twoDigits(duration.inMinutes.remainder(60));
    final seconds = twoDigits(duration.inSeconds.remainder(60));
    return '$minutes:$seconds';
  }

  Widget _buildStickyAudioPlayer() {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.1),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
        border: Border.all(
          color: Theme.of(context).colorScheme.outlineVariant,
          width: 1,
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              // Play/Pause Button
              StreamBuilder<PlayerState>(
                stream: _stickyAudioPlayer.playerStateStream,
                builder: (context, snapshot) {
                  final playerState = snapshot.data;
                  final processingState = playerState?.processingState;
                  final playing = playerState?.playing;
                  if (processingState == ProcessingState.loading ||
                      processingState == ProcessingState.buffering) {
                    return Container(
                      margin: const EdgeInsets.all(8.0),
                      width: 24.0,
                      height: 24.0,
                      child: const CircularProgressIndicator(strokeWidth: 2),
                    );
                  } else if (playing != true) {
                    return IconButton(
                      icon: const Icon(Icons.play_arrow),
                      iconSize: 32.0,
                      onPressed: _stickyAudioPlayer.play,
                    );
                  } else if (processingState != ProcessingState.completed) {
                    return IconButton(
                      icon: const Icon(Icons.pause),
                      iconSize: 32.0,
                      onPressed: _stickyAudioPlayer.pause,
                    );
                  } else {
                    return IconButton(
                      icon: const Icon(Icons.replay),
                      iconSize: 32.0,
                      onPressed: () => _stickyAudioPlayer.seek(Duration.zero),
                    );
                  }
                },
              ),
              // Progress Bar
              Expanded(
                child: StreamBuilder<Duration>(
                  stream: _stickyAudioPlayer.positionStream,
                  builder: (context, snapshot) {
                    final position = snapshot.data ?? Duration.zero;
                    return StreamBuilder<Duration?>(
                      stream: _stickyAudioPlayer.durationStream,
                      builder: (context, snapshot) {
                        final duration = snapshot.data ?? Duration.zero;
                        return Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Slider(
                              value: position.inMilliseconds
                                  .clamp(0, duration.inMilliseconds)
                                  .toDouble(),
                              onChanged: (value) {
                                _stickyAudioPlayer.seek(
                                  Duration(milliseconds: value.toInt()),
                                );
                              },
                              min: 0.0,
                              max: duration.inMilliseconds.toDouble() > 0
                                  ? duration.inMilliseconds.toDouble()
                                  : 1.0,
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16.0,
                              ),
                              child: Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    _formatTime(position),
                                    style: Theme.of(context).textTheme.bodySmall
                                        ?.copyWith(
                                          fontSize: 11,
                                          color: Colors.grey[600],
                                        ),
                                  ),
                                  Text(
                                    _formatTime(duration),
                                    style: Theme.of(context).textTheme.bodySmall
                                        ?.copyWith(
                                          fontSize: 11,
                                          color: Colors.grey[600],
                                        ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        );
                      },
                    );
                  },
                ),
              ),
              // Close Button
              IconButton(
                icon: const Icon(Icons.close, color: Colors.grey),
                onPressed: () {
                  _stickyAudioPlayer.stop();
                  setState(() {
                    _isAudioPlayerVisible = false;
                    _activeAudioUrl = null;
                  });
                },
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _playStickyAudio(String url) async {
    try {
      if (_activeAudioUrl == url && _isAudioPlayerVisible) {
        if (_stickyAudioPlayer.playing) {
          await _stickyAudioPlayer.pause();
        } else {
          await _stickyAudioPlayer.play();
        }
        return;
      }

      setState(() {
        _isAudioPlayerVisible = true;
        _activeAudioUrl = url;
      });

      await _stickyAudioPlayer.setUrl(url);
      await _stickyAudioPlayer.play();
    } catch (e) {
      debugPrint("Error playing audio: $e");
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to play audio: $e')));
    }
  }

  String _formatDuration(Duration d) {
    final mm = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final ss = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$mm:$ss';
  }

  // Remove timeout fallback bubbles once a real response arrives
  Future<void> _cleanupTimeoutFallbacks() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final qs = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('createdAt')
          .get();
      for (final d in qs.docs) {
        final data = d.data();
        final isError = (data['error'] as bool?) == true;
        final meta = (data['meta'] as Map<String, dynamic>?) ?? {};
        final source = (meta['source'] as String?) ?? '';
        if (isError && (source == 'init_timeout' || source == 'send_timeout')) {
          await d.reference.delete();
        }
      }
      await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .update({'last_updated': FieldValue.serverTimestamp()});
    } catch (_) {}
  }

  Future<void> _copyMessage(Map<String, dynamic> m) async {
    final text =
        (m['content'] as String?) ??
        (m['message'] as String?) ??
        (m['text'] as String? ?? '');
    if (text.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Copied to clipboard')));
  }

  Future<void> _setTtsLang(String code) async {
    setState(() => _ttsLang = code);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('tutor_tts_lang', code);
    } catch (_) {}
  }

  void _showInputOptions() {
    showModalBottomSheet(
      context: context,
      builder: (ctx) {
        return Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              IconButton(
                tooltip: 'Attach file',
                icon: const Icon(Icons.attach_file),
                onPressed: () {
                  Navigator.pop(ctx);
                  _pickAndUploadFile();
                },
              ),
              const SizedBox(width: 12),
              IconButton(
                tooltip: 'Camera',
                icon: const Icon(Icons.camera_alt_outlined),
                onPressed: () {
                  Navigator.pop(ctx);
                  _captureImage();
                },
              ),
              const SizedBox(width: 12),
              IconButton(
                tooltip: 'Voice',
                icon: const Icon(Icons.mic_none),
                onPressed: () {
                  Navigator.pop(ctx);
                  _startVoiceNote();
                },
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _pickAndUploadFile() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final result = await FilePicker.platform.pickFiles();
      if (result == null || result.files.isEmpty) return;
      final file = result.files.first;
      final path = file.path;
      if (path == null) return;
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${widget.sessionId}/attachments/${DateTime.now().millisecondsSinceEpoch}_${file.name}',
      );
      await uploadRef.putFile(File(path));
      final url = await uploadRef.getDownloadURL();
      await _addAttachmentMessage(
        type: 'file',
        message: file.name,
        url: url,
        extra: {'size': file.size, 'extension': file.extension},
      );
    } catch (e, stack) {
      LoggingService().logError(
        message: 'File Attachment Error',
        stackTrace: stack.toString(),
        screenName: '/tutor/chat',
        additionalData: {'error': e.toString()},
      );
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to attach file: $e')));
    }
  }

  Future<void> _captureImage() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final xFile = await _imagePicker.pickImage(
        source: ImageSource.camera,
        imageQuality: 80,
      );
      if (xFile == null) return;
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${widget.sessionId}/images/${DateTime.now().millisecondsSinceEpoch}.jpg',
      );
      await uploadRef.putFile(File(xFile.path));
      final url = await uploadRef.getDownloadURL();
      await _addAttachmentMessage(type: 'image', message: 'Image', url: url);
    } catch (e, stack) {
      LoggingService().logError(
        message: 'Info Capture Error',
        stackTrace: stack.toString(),
        screenName: '/tutor/chat',
        additionalData: {'error': e.toString()},
      );
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to capture image: $e')));
    }
  }

  Future<void> _pickImageFromGallery() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final xFile = await _imagePicker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 80,
      );
      if (xFile == null) return;
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${widget.sessionId}/images/${DateTime.now().millisecondsSinceEpoch}.jpg',
      );
      await uploadRef.putFile(File(xFile.path));
      final url = await uploadRef.getDownloadURL();
      await _addAttachmentMessage(type: 'image', message: 'Image', url: url);
    } catch (e, stack) {
      LoggingService().logError(
        message: 'Gallery Pick Error',
        stackTrace: stack.toString(),
        screenName: '/tutor/chat',
        additionalData: {'error': e.toString()},
      );
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to pick image: $e')));
    }
  }

  Future<String?> _addAttachmentMessage({
    required String type,
    required String message,
    required String url,
    Map<String, dynamic>? extra,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return null;
    final doc = _db
        .collection('users')
        .doc(user.uid)
        .collection('tutor_sessions')
        .doc(widget.sessionId);

    DocumentReference? newMsgRef;
    try {
      newMsgRef = await doc.collection('messages').add({
        'role': 'user',
        'type': type,
        'content': message,
        'url': url,
        'extra': extra,
        'createdAt': FieldValue.serverTimestamp(),
      });
      await doc.update({'last_updated': FieldValue.serverTimestamp()});
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to save attachment: $e')));
      return null;
    }

    final messageId = newMsgRef.id;

    // Notify backend to process attachment if supported
    try {
      final payload = {
        'uid': user.uid,
        'sessionId': widget.sessionId,
        'subject': widget.subject,
        'level': widget.level,
        'input_type': type,
        if (type == 'image') 'image_url': url,
        if (type == 'file') 'file_url': url,
      };
      // Fire-and-forget; do not await
      Future(() async {
        try {
          // Obtain App Check token if enforcement is enabled on HTTP functions
          String? appCheckToken;
          try {
            appCheckToken = await FirebaseAppCheck.instance.getToken();
          } catch (_) {
            appCheckToken = null;
          }
          final commonHeaders = {
            'Content-Type': 'application/json',
            if (appCheckToken != null && appCheckToken.isNotEmpty)
              'X-Firebase-AppCheck': appCheckToken,
          };
          if (type == 'image') {
            await http
                .post(
                  Uri.parse(
                    '${Constants.functionsBaseUrl}${Constants.processImageForOcrEndpoint}',
                  ),
                  headers: commonHeaders,
                  body: jsonEncode({
                    'uid': user.uid,
                    'sessionId': widget.sessionId,
                    'image_url': url,
                  }),
                )
                .timeout(const Duration(seconds: 10));
          } else if (type == 'audio') {
            await http
                .post(
                  Uri.parse(
                    '${Constants.functionsBaseUrl}${Constants.processAudioForSttEndpoint}',
                  ),
                  headers: commonHeaders,
                  body: jsonEncode({
                    'uid': user.uid,
                    'sessionId': widget.sessionId,
                    'audio_url': url,
                    'messageId':
                        messageId, // Pass ID to update original message
                  }),
                )
                .timeout(const Duration(seconds: 10));
          } else if (type == 'file') {
            debugPrint(
              '[TutorDoc] Posting document for study :: ' +
                  jsonEncode({
                    'endpoint':
                        '${Constants.functionsBaseUrl}${Constants.processDocumentForStudyEndpoint}',
                    'url': url,
                    'ext': (extra != null ? (extra['extension'] ?? '') : ''),
                  }),
            );
            try {
              final respDoc = await http
                  .post(
                    Uri.parse(
                      '${Constants.functionsBaseUrl}${Constants.processDocumentForStudyEndpoint}',
                    ),
                    headers: commonHeaders,
                    body: jsonEncode({
                      'uid': user.uid,
                      'sessionId': widget.sessionId,
                      'file_url': url,
                      'file_type': (extra != null
                          ? (extra['extension'] ?? '')
                          : ''),
                    }),
                  )
                  .timeout(const Duration(seconds: 10));
              debugPrint(
                '[TutorDoc] Document response status=${respDoc.statusCode} body=' +
                    (respDoc.body.length > 300
                        ? respDoc.body.substring(0, 300)
                        : respDoc.body),
              );
            } catch (e, stack) {
              LoggingService().logError(
                message: 'Doc Process Error',
                stackTrace: stack.toString(),
                screenName: '/tutor/chat',
                additionalData: {'error': e.toString()},
              );
              debugPrint('[TutorDoc] Document request error: ${e.toString()}');
            }
            // After the document is processed, trigger area list suggestions (init)
            final effectiveTopic = (_sessionTopic ?? widget.topic).trim();
            if (effectiveTopic.isNotEmpty) {
              Future(() async {
                try {
                  await Future.delayed(const Duration(seconds: 2));
                  debugPrint(
                    '[TutorDoc] Triggering init after doc :: ' +
                        jsonEncode({
                          'topic': effectiveTopic,
                          'endpoint':
                              '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
                        }),
                  );
                  final respInit = await http
                      .post(
                        Uri.parse(
                          '${Constants.functionsBaseUrl}${Constants.generateTutorResponseEndpoint}',
                        ),
                        headers: commonHeaders,
                        body: jsonEncode({
                          'uid': user.uid,
                          'sessionId': widget.sessionId,
                          'subject': widget.subject,
                          'level': widget.level,
                          'topic': effectiveTopic,
                          'stage': 'init',
                          'input_type': 'init',
                          'text': '',
                        }),
                      )
                      .timeout(const Duration(seconds: 10));
                  debugPrint(
                    '[TutorDoc] Init-after-doc response status=${respInit.statusCode} body=' +
                        (respInit.body.length > 300
                            ? respInit.body.substring(0, 300)
                            : respInit.body),
                  );
                } catch (e, stack) {
                  LoggingService().logError(
                    message: 'LLM Doc Init Failed',
                    stackTrace: stack.toString(),
                    screenName: '/tutor/chat',
                    additionalData: {'error': e.toString()},
                  );
                }
              });
            }
          }
        } catch (_) {}
      });
    } catch (_) {}

    return messageId;
  }

  Future<void> _startVoiceNote() async {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Voice Chat coming soon!')));
    // Placeholder for future implementation
    /*
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => VoiceRecorderSheet(
        onSend: (path) async {
          await _uploadAudio(path);
        },
      ),
    );
    */
  }

  Future<void> _uploadAudio(String path) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final name = 'voice_${DateTime.now().millisecondsSinceEpoch}.m4a';
      final uploadRef = _storage.ref().child(
        'users/${user.uid}/tutor_sessions/${widget.sessionId}/audio/$name',
      );
      await uploadRef.putFile(File(path));
      final url = await uploadRef.getDownloadURL();
      await _addAttachmentMessage(
        type: 'audio',
        message: 'Voice note',
        url: url,
      );
      // Backend is notified in _addAttachmentMessage for audio via STT endpoint
    } catch (e, stack) {
      LoggingService().logError(
        message: 'Audio Upload Error',
        stackTrace: stack.toString(),
        screenName: '/tutor/chat',
        additionalData: {'error': e.toString()},
      );
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to upload voice note: $e')),
      );
    }
  }

  Future<void> _exportSessionAsPdf() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final qs = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('createdAt')
          .get();
      final msgs = qs.docs.map((d) => d.data()).toList();

      // Sanitize helper removes unsupported unicode and markdown artifacts
      String _sanitize(String s) {
        return s
            .replaceAll('\u2022', '-')
            .replaceAll('•', '-')
            .replaceAll('…', '...')
            .replaceAll('—', '-')
            .replaceAll('–', '-')
            .replaceAll('’', "'")
            .replaceAll('“', '"')
            .replaceAll('”', '"')
            .replaceAll('**', '')
            .replaceAll(RegExp(r'^(#{1,6})\\s*'), '')
            .replaceAll('\r', '');
      }

      final doc = pw.Document();
      doc.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(24),
          build: (ctx) {
            final header = pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  'Study Session',
                  style: pw.TextStyle(
                    fontSize: 20,
                    fontWeight: pw.FontWeight.bold,
                  ),
                ),
                pw.SizedBox(height: 6),
                pw.Text(
                  '${widget.subject} - ${widget.level}${widget.topic.isNotEmpty ? ' - ${widget.topic}' : ''}',
                ),
                pw.SizedBox(height: 12),
                pw.Divider(),
              ],
            );

            final List<pw.Widget> entries = [];
            for (final m in msgs) {
              final role =
                  (m['role'] as String?) ??
                  (m['sender'] as String?) ??
                  'assistant';
              final time = (m['createdAt'] is Timestamp)
                  ? (m['createdAt'] as Timestamp).toDate().toLocal().toString()
                  : '';
              final content =
                  (m['content'] as String?) ?? (m['message'] as String? ?? '');
              final text = _sanitize(content);

              // Add sender label
              entries.add(
                pw.Text(
                  role == 'user'
                      ? 'You'
                      : role == 'system'
                      ? 'System'
                      : 'AI Tutor',
                  style: pw.TextStyle(fontWeight: pw.FontWeight.bold),
                ),
              );

              if (time.isNotEmpty) {
                entries.add(
                  pw.Text(time, style: const pw.TextStyle(fontSize: 10)),
                );
              }

              entries.add(pw.SizedBox(height: 4));

              // Split content by lines to prevent oversized widgets
              // Each line becomes its own pw.Text widget for proper pagination
              final lines = text.split('\n');
              for (final line in lines) {
                if (line.trim().isEmpty) {
                  entries.add(pw.SizedBox(height: 8)); // Blank line spacing
                } else {
                  entries.add(
                    pw.Text(line, style: const pw.TextStyle(fontSize: 12)),
                  );
                }
              }

              entries.add(pw.SizedBox(height: 10));
            }

            return [header, ...entries];
          },
        ),
      );

      final bytes = await doc.save();
      final fileName =
          'Akeko_Tutor_${DateTime.now().toIso8601String().replaceAll(':', '-')}.pdf';

      // EXACT logic from CareerDetailScreen that works
      Directory? directory;
      if (Theme.of(context).platform == TargetPlatform.android) {
        // Try getting the public download folder first
        directory = Directory('/storage/emulated/0/Download');
        // If not accessible/existing, fallback to authorized external storage
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }

      // If for some reason directory is still null (rare cases), fallback to FileSaver
      if (directory != null) {
        try {
          // Request storage permission specifically for Android if potentially needed
          if (Theme.of(context).platform == TargetPlatform.android) {
            var status = await Permission.storage.status;
            if (!status.isGranted) {
              status = await Permission.storage.request();
            }
          }

          final filePath = '${directory.path}/$fileName';
          final file = File(filePath);
          await file.writeAsBytes(bytes);

          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('Saved to Downloads: $fileName'),
                duration: const Duration(seconds: 4),
              ),
            );
          }
          return; // Success, skip FileSaver
        } catch (e) {
          debugPrint('Direct save failed, trying FileSaver: $e');
        }
      }

      // Fallback / Other Platforms (iOS, Web)
      final path = await FileSaver.instance.saveFile(
        name: fileName,
        bytes: bytes,
        mimeType: MimeType.pdf,
      );

      if (mounted) {
        final msg = (path != null && path.isNotEmpty)
            ? 'Saved to: $path'
            : 'Saved to Downloads.';
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(msg)));
      }
    } catch (e, stack) {
      LoggingService().logError(
        message: 'PDF Export Error',
        stackTrace: stack.toString(),
        screenName: '/tutor/chat',
        additionalData: {'error': e.toString()},
      );
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('PDF export failed: $e')));
    }
  }

  Future<void> _exportSessionAsDocx() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final qs = await _db
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('createdAt')
          .get();
      final msgs = qs.docs.map((d) => d.data()).toList();

      // Basic DOCX structure construction
      final zip = arch.Archive();

      // Build document.xml
      final String docXmlContent = msgs
          .map((m) {
            final role =
                (m['role'] as String?) ??
                (m['sender'] as String?) ??
                'assistant';
            final content =
                (m['content'] as String?) ?? (m['message'] as String? ?? '');
            // Simple XML escaping
            final safeContent = _escapeXml(content);
            final roleLabel = role == 'user' ? 'You' : 'AI Tutor';

            return '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>$roleLabel</w:t></w:r></w:p>'
                '<w:p><w:r><w:t>$safeContent</w:t></w:r></w:p>'
                '<w:p/>'; // Spacer
          })
          .join('');

      final documentXml =
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
          '<w:body>'
          '<w:p><w:r><w:rPr><w:b/><w:sz w:val="48"/></w:rPr><w:t>Study Session: ${widget.subject}</w:t></w:r></w:p>'
          '<w:p><w:r><w:t>${widget.level} • ${widget.topic}</w:t></w:r></w:p>'
          '<w:p/>'
          '$docXmlContent'
          '<w:sectPr/>'
          '</w:body>'
          '</w:document>';

      zip.addFile(
        arch.ArchiveFile(
          'word/document.xml',
          documentXml.length,
          documentXml.codeUnits,
        ),
      );
      zip.addFile(
        arch.ArchiveFile(
          '[Content_Types].xml',
          _contentTypesXml.length,
          _contentTypesXml.codeUnits,
        ),
      );
      zip.addFile(
        arch.ArchiveFile('_rels/.rels', _relsXml.length, _relsXml.codeUnits),
      );
      zip.addFile(
        arch.ArchiveFile(
          'word/_rels/document.xml.rels',
          _docRelsXml.length,
          _docRelsXml.codeUnits,
        ),
      );
      zip.addFile(
        arch.ArchiveFile(
          'docProps/core.xml',
          _coreXml.length,
          _coreXml.codeUnits,
        ),
      );
      zip.addFile(
        arch.ArchiveFile('docProps/app.xml', _appXml.length, _appXml.codeUnits),
      );

      final encoded = arch.ZipEncoder().encode(zip);
      final bytes = encoded != null
          ? Uint8List.fromList(encoded)
          : Uint8List(0);
      final fileName =
          'Akeko_Tutor_${DateTime.now().toIso8601String().replaceAll(':', '-')}.docx';

      // EXACT logic from CareerDetailScreen that works
      Directory? directory;
      if (Theme.of(context).platform == TargetPlatform.android) {
        // Try getting the public download folder first
        directory = Directory('/storage/emulated/0/Download');
        // If not accessible/existing, fallback to authorized external storage
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }

      // If for some reason directory is still null (rare cases), fallback to FileSaver
      if (directory != null) {
        try {
          // Request storage permission specifically for Android if potentially needed
          if (Theme.of(context).platform == TargetPlatform.android) {
            var status = await Permission.storage.status;
            if (!status.isGranted) {
              status = await Permission.storage.request();
            }
          }

          final filePath = '${directory.path}/$fileName';
          final file = File(filePath);
          await file.writeAsBytes(bytes);

          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('Saved to Downloads: $fileName'),
                duration: const Duration(seconds: 4),
              ),
            );
          }
          return; // Success, skip FileSaver
        } catch (e) {
          debugPrint('Direct save failed, trying FileSaver: $e');
        }
      }

      // Fallback / Other Platforms (iOS, Web)
      final path = await FileSaver.instance.saveFile(
        name: fileName,
        bytes: bytes,
        mimeType: MimeType.other,
      );

      if (mounted) {
        final msg = (path != null && path.isNotEmpty)
            ? 'Saved to: $path'
            : 'Saved to Downloads.';
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(msg)));
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('DOCX export failed: $e')));
    }
  }

  // --- Minimal DOCX XML parts ---
  String get _relsXml =>
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
      '</Relationships>';

  String get _contentTypesXml =>
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
      '</Types>';

  String get _docRelsXml =>
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

  String get _coreXml {
    final now = DateTime.now().toIso8601String();
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"'
        ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        '<dc:title>Akeko Tutor Session</dc:title>'
        '<dc:creator>Akeko</dc:creator>'
        '<cp:lastModifiedBy>Akeko</cp:lastModifiedBy>'
        '<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>'
        '<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>'
        '</cp:coreProperties>';
  }

  String get _appXml =>
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
      '<Template>Normal.dotm</Template>'
      '<TotalTime>1</TotalTime>'
      '<Pages>1</Pages>'
      '<Words>100</Words>'
      '<Characters>600</Characters>'
      '<Application>Akeko</Application>'
      '<DocSecurity>0</DocSecurity>'
      '<ScaleCrop>false</ScaleCrop>'
      '<HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Title</vt:lpstr></vt:variant><vt:variant><vt:i4>1</vt:i4></vt:variant></vt:vector></HeadingPairs>'
      '<TitlesOfParts><vt:vector size="1" baseType="lpstr"><vt:lpstr>Akeko Session</vt:lpstr></vt:vector></TitlesOfParts>'
      '<Company>ImpactConnect</Company>'
      '<LinksUpToDate>false</LinksUpToDate>'
      '<CharactersWithSpaces>700</CharactersWithSpaces>'
      '<SharedDoc>false</SharedDoc>'
      '<HyperlinksChanged>false</HyperlinksChanged>'
      '<AppVersion>16.0300</AppVersion>'
      '</Properties>';

  String _escapeXml(String s) {
    return s
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');
  }

  // Preferred target folder for saving exports (Downloads/Documents by platform)
  Future<Directory> _getPreferredDownloadDir() async {
    try {
      if (kIsWeb) {
        throw UnsupportedError('Web uses FileSaver');
      }
      if (Platform.isAndroid) {
        final dirs = await getExternalStorageDirectories(
          type: StorageDirectory.downloads,
        );
        if (dirs != null && dirs.isNotEmpty) {
          return dirs.first;
        }
        final d = await getExternalStorageDirectory();
        if (d != null) return d;
        return await getApplicationDocumentsDirectory();
      }
      if (Platform.isIOS) {
        // iOS does not expose Downloads; use app documents
        return await getApplicationDocumentsDirectory();
      }
      // Windows/Mac/Linux: prefer Downloads to meet user expectation
      final d = await getDownloadsDirectory();
      if (d != null) return d;
      return await getApplicationDocumentsDirectory();
    } catch (_) {
      return await getApplicationDocumentsDirectory();
    }
  }

  Future<void> _openUrl(String url) async {
    if (url.isEmpty) return;
    final uri = Uri.parse(url);
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Could not open URL')));
    }
  }

  /// Extract next topic suggestions from AI response content
  List<String> _extractNextTopics(String content) {
    final topics = <String>[];
    if (content.isEmpty) {
      return topics;
    }

    // Pattern list: covers many AI response formats for "next topics" or "continue with"
    final nextPatterns = [
      // EXACT phrases from Firestore tutor_response_prompt (PRIORITY)
      // Matches: "here are some areas you might want to explore next:"
      RegExp(
        r'[Hh]ere\s+are\s+(?:some\s+)?(?:areas?|topics?)\s+you\s+(?:should|might\s+want\s+to|may\s+want\s+to|can|could)\s+(?:learn|study|explore)(?:\s+next)?[:\s…\.]*(.+?)(?:\n\n|\*\*Feel free|\z)',
        dotAll: true,
      ),
      // Matches: "Now that you understand this part, here are some areas..."
      RegExp(
        r'[Nn]ow\s+that\s+you\s+understand.*?(?:areas?|topics?)\s+(?:you\s+(?:should|might\s+want\s+to|may\s+want\s+to|can)\s+)?(?:learn|study|explore)(?:\s+next)?[:\s…\.]*(.+?)(?:\n\n|\*\*Feel free|\z)',
        dotAll: true,
      ),
      // Simple "explore next:" pattern (from Image 1)
      RegExp(
        r'[Ee]xplore\s+next[:\s]+(.+?)(?:\n\n|\*\*Feel free|\z)',
        dotAll: true,
      ),
      // Explicit "next" suggestions
      RegExp(
        r'[Nn]ext,?\s+(?:you\s+can\s+)?(?:explore|learn|study|try|consider|look at|dive into)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      RegExp(
        r'[Ss]uggested\s+(?:next\s+)?(?:topics?|areas?)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      RegExp(r"[Ww]hat's\s+next[\:\?]?\s*(.+?)(?:\n\n|\z)", dotAll: true),
      RegExp(r'[Cc]ontinue\s+(?:with|to)[:\s]+(.+?)(?:\n\n|\z)', dotAll: true),
      RegExp(
        r'[Yy]ou\s+(?:can|might|could|should)\s+(?:also\s+)?(?:explore|learn|study|look at|try)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      RegExp(
        r'[Rr]elated\s+(?:topics?|areas?|concepts?)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      RegExp(
        r'[Ff]or\s+(?:further|more|deeper)\s+(?:study|learning|understanding)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      // "Moving on" / "Let's explore" patterns
      RegExp(
        r'[Mm]oving\s+(?:on|forward)[,\s]+(?:you\s+(?:can|might|could)\s+)?(?:explore|study|learn)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      RegExp(
        r"[Ll]et's\s+(?:now\s+)?(?:explore|look at|move on to|study)[:\s]+(.+?)(?:\n\n|\z)",
        dotAll: true,
      ),
      // "Other areas/topics" patterns
      RegExp(
        r'[Oo]ther\s+(?:topics?|areas?)\s+(?:you\s+can\s+)?(?:explore|study)?[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      RegExp(
        r'[Aa]dditional\s+(?:topics?|areas?)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
      // "Would you like to" patterns
      RegExp(
        r'[Ww]ould\s+you\s+like\s+(?:me\s+)?to\s+(?:explain|cover|teach|explore)[:\s]+(.+?)(?:\?|\n\n|\z)',
        dotAll: true,
      ),
      // Colon-based patterns (e.g., "Topics to explore:")
      RegExp(
        r'(?:Topics?|Areas?)\s+to\s+(?:explore|study|learn)[:\s]+(.+?)(?:\n\n|\z)',
        dotAll: true,
      ),
    ];

    for (int i = 0; i < nextPatterns.length; i++) {
      final pattern = nextPatterns[i];
      final match = pattern.firstMatch(content);
      if (match != null) {
        final section = match.group(1) ?? '';

        // Extract items from bullet points, numbered lists, or comma-separated
        final itemPattern = RegExp(r'[-•\*\d+\.]\s*\**([^*\n]+)\**');
        for (final itemMatch in itemPattern.allMatches(section)) {
          final topic = itemMatch.group(1)?.trim() ?? '';
          if (topic.isNotEmpty && topic.length < 80 && topic.length > 2) {
            final cleaned = topic
                .replaceAll(RegExp(r'\*+'), '')
                .replaceAll(RegExp(r'^[:\-\s]+'), '')
                .replaceAll(RegExp(r'[:\-\s]+$'), '')
                .trim();
            if (cleaned.isNotEmpty &&
                cleaned.length > 2 &&
                !topics.contains(cleaned)) {
              topics.add(cleaned);
            }
          }
        }

        // Also check for comma or "or" separated items if no bullets found
        if (topics.isEmpty && section.length < 200) {
          final items = section.split(RegExp(r',\s*|\s+or\s+'));
          for (final item in items) {
            final cleaned = item
                .replaceAll(RegExp(r'\*+'), '')
                .replaceAll(RegExp(r'^[:\-\s\d\.]+'), '')
                .replaceAll(RegExp(r'[:\-\s\.]+$'), '')
                .trim();
            if (cleaned.isNotEmpty &&
                cleaned.length > 3 &&
                cleaned.length < 80 &&
                !topics.contains(cleaned)) {
              topics.add(cleaned);
            }
          }
        }

        if (topics.isNotEmpty) break;
      }
    }

    // FALLBACK: If no patterns matched, look for bullet points in last 500 chars
    // This catches AI responses that list topics WITHOUT a trigger phrase
    if (topics.isEmpty && content.length > 100) {
      final lastSection = content.length > 500
          ? content.substring(content.length - 500)
          : content;

      // Look for bullet points that appear before "Feel free" or "Let me know" or "ask me"
      final endPattern = RegExp(
        r'((?:[-•\*]\s*[^\n]+\n?)+)(?=\s*(?:Feel free|Let me know|ask me|Ask me|Just let me|let me know))',
        caseSensitive: false,
      );
      final endMatch = endPattern.firstMatch(lastSection);

      if (endMatch != null) {
        final bulletSection = endMatch.group(1) ?? '';
        debugPrint(
          '[NextTopics FALLBACK] Found bullet section before closing phrase',
        );

        final itemPattern = RegExp(r'[-•\*]\s*\**([^*\n]+)\**');
        for (final itemMatch in itemPattern.allMatches(bulletSection)) {
          final topic = itemMatch.group(1)?.trim() ?? '';
          if (topic.isNotEmpty && topic.length > 5 && topic.length < 60) {
            final cleaned = topic
                .replaceAll(RegExp(r'\*+'), '')
                .replaceAll(RegExp(r'^[:\-\s]+'), '')
                .replaceAll(RegExp(r'[:\-\s\.]+$'), '')
                .trim();
            // Filter out generic phrases
            if (cleaned.isNotEmpty &&
                !cleaned.toLowerCase().contains('question') &&
                !cleaned.toLowerCase().contains('explain') &&
                !cleaned.toLowerCase().contains('help') &&
                !topics.contains(cleaned)) {
              topics.add(cleaned);
            }
          }
        }
      }
    }

    // Limit to 3 suggestions max
    final result = topics.take(3).toList();
    return result;
  }

  void _scrollToBottom() {
    try {
      final pos = _listController.position;
      _listController.animateTo(
        pos.maxScrollExtent,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeOut,
      );
    } catch (_) {}
  }

  /// Show dialog to configure and start a topic test
  void _showTestTopicDialog() {
    // Try multiple sources for topic
    String topic = _sessionTopic ?? _currentArea ?? widget.topic;
    final subject = widget.subject;

    // If topic is still empty, try to extract from session or use subject
    if (topic.isEmpty) {
      topic = widget.fileName ?? subject;
    }

    // Final fallback - use subject as topic
    if (topic.isEmpty && subject.isNotEmpty) {
      topic = subject;
    }

    if (topic.isEmpty && subject.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please start a conversation first before testing'),
        ),
      );
      return;
    }

    String questionType = 'MCQ';
    int questionCount = 10;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          title: Row(
            children: [
              Icon(Icons.quiz, color: Theme.of(ctx).colorScheme.primary),
              const SizedBox(width: 10),
              const Expanded(child: Text('Test Your Knowledge')),
            ],
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Topic being tested
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(
                      ctx,
                    ).colorScheme.primaryContainer.withOpacity(0.3),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.topic,
                        size: 18,
                        color: Theme.of(ctx).colorScheme.primary,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              topic,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            Text(
                              subject,
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.grey.shade600,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),

                // Info text about the test
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Theme.of(
                      ctx,
                    ).colorScheme.secondaryContainer.withOpacity(0.3),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: Theme.of(
                        ctx,
                      ).colorScheme.secondary.withOpacity(0.3),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(
                            Icons.lightbulb_outline,
                            size: 20,
                            color: Theme.of(ctx).colorScheme.secondary,
                          ),
                          const SizedBox(width: 8),
                          const Text(
                            'What to expect',
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              fontSize: 14,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        'You are about to take a test on the concepts discussed in this session to assess your understanding.\n\nQuestions will be generated based on what we covered together.',
                        style: TextStyle(
                          fontSize: 13,
                          color: Theme.of(
                            ctx,
                          ).textTheme.bodyMedium?.color?.withOpacity(0.8),
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),

                // Score info
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.blue.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.emoji_events_outlined,
                        size: 18,
                        color: Colors.blue,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Score ≥70% to mark this topic as mastered',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.blue.shade700,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton.icon(
              onPressed: () {
                Navigator.pop(ctx);
                _startTopicTest(topic, subject, questionType, questionCount);
              },
              icon: const Icon(Icons.play_arrow, size: 18),
              label: const Text('Start Test'),
            ),
          ],
        ),
      ),
    );
  }

  /// Start a topic-based test from tutor session content
  void _startTopicTest(
    String topic,
    String subject,
    String questionType,
    int questionCount,
  ) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    // Show loading dialog
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => Center(
        child: Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const CircularProgressIndicator(),
              const SizedBox(height: 16),
              Text(
                'Generating test from session...',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            ],
          ),
        ),
      ),
    );

    try {
      // 1. Fetch session messages
      final messagesSnap = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(widget.sessionId)
          .collection('messages')
          .orderBy('createdAt')
          .get();

      // 2. Extract AI responses only
      final aiResponses = messagesSnap.docs
          .where((doc) {
            final role = doc.data()['role'] ?? doc.data()['sender'];
            return role == 'assistant' || role == 'ai';
          })
          .map((doc) => doc.data()['content'] as String? ?? '')
          .where((content) => content.isNotEmpty)
          .join('\n\n');

      if (aiResponses.isEmpty) {
        if (mounted) Navigator.pop(context); // Close loading
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('No study content found in this session'),
            ),
          );
        }
        return;
      }

      debugPrint(
        '[TutorTest] Extracted ${aiResponses.length} chars of AI content',
      );

      // 3. Generate summary and questions from AI content
      final ai = ExamAIService();
      final result = await ai.summarizeNotesText(text: aiResponses);

      if (mounted) Navigator.pop(context); // Close loading

      // 4. Navigate to exam prep summary with questions
      if (mounted) {
        Navigator.pushNamed(
          context,
          AppRoutes.examPrepNoteSummary,
          arguments: {
            'summary': result['summary'] ?? '',
            'insights': result['insights'] ?? <String>[],
            'focus_areas': result['focus_areas'] ?? <String>[],
            'source': 'Tutor: $topic',
            'questions': result['questions'] ?? <dynamic>[],
            'subject': subject,
            'topic': topic,
          },
        );
      }
    } catch (e) {
      debugPrint('[TutorTest] Error: $e');
      if (mounted) Navigator.pop(context); // Close loading
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to generate test: $e')));
      }
    }
  }
}

/// Collapsible welcome card that shows 2 lines by default
class _WelcomeCardContent extends StatefulWidget {
  final String? fileName;
  final String subject;
  final String topic;

  const _WelcomeCardContent({
    this.fileName,
    required this.subject,
    required this.topic,
  });

  @override
  State<_WelcomeCardContent> createState() => _WelcomeCardContentState();
}

class _WelcomeCardContentState extends State<_WelcomeCardContent> {
  bool _isExpanded = false;

  String get _welcomeText {
    if (widget.fileName != null) {
      return 'Welcome! I am your Tutor for ${widget.fileName!.length > 20 ? "${widget.fileName!.substring(0, 20)}..." : widget.fileName}. I will suggest areas of study under this topic and you can pick one or type another.';
    }
    return 'Welcome! I am your Tutor for ${widget.subject}${widget.topic.isNotEmpty ? ' • ${widget.topic}' : ''}. I will suggest areas of study under this topic and you can pick one or type another.';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return GestureDetector(
      onTap: () => setState(() => _isExpanded = !_isExpanded),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _welcomeText,
            style: theme.textTheme.bodyMedium,
            maxLines: _isExpanded ? null : 2,
            overflow: _isExpanded
                ? TextOverflow.visible
                : TextOverflow.ellipsis,
          ),
          if (!_isExpanded) ...[
            const SizedBox(height: 4),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  Icons.keyboard_arrow_down,
                  size: 16,
                  color: theme.colorScheme.primary.withOpacity(0.7),
                ),
                const SizedBox(width: 4),
                Text(
                  'Tap to see more',
                  style: TextStyle(
                    fontSize: 11,
                    color: theme.colorScheme.primary.withOpacity(0.7),
                  ),
                ),
              ],
            ),
          ],
          if (_isExpanded) ...[
            const SizedBox(height: 4),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  Icons.keyboard_arrow_up,
                  size: 16,
                  color: theme.colorScheme.primary.withOpacity(0.7),
                ),
                const SizedBox(width: 4),
                Text(
                  'Tap to collapse',
                  style: TextStyle(
                    fontSize: 11,
                    color: theme.colorScheme.primary.withOpacity(0.7),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

// Force refresh
