import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';
import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../utils/constants.dart';

// ─────────────────────────────────────────────────────────────────────────────
//  VOICE STATE
// ─────────────────────────────────────────────────────────────────────────────

enum VoiceState { connecting, ready, listening, thinking, speaking, error }

// ─────────────────────────────────────────────────────────────────────────────
//  WIDGET
// ─────────────────────────────────────────────────────────────────────────────

class VoiceTutorPage extends StatefulWidget {
  final String sessionId;
  final String subject;
  final String level;
  final String topic;
  /// Language code pre-selected from the dialog: en | yo | ig | ha | pidgin
  final String language;
  /// Voice persona: female_01 | male_01
  final String voice;
  /// Brief summary of the existing text chat (study areas + recent AI notes).
  /// Passed to the backend so the ElevenLabs agent has full session context.
  final String chatSummary;

  const VoiceTutorPage({
    super.key,
    required this.sessionId,
    required this.subject,
    required this.level,
    required this.topic,
    this.language    = 'en',
    this.voice       = 'female_01',
    this.chatSummary = '',
  });

  @override
  State<VoiceTutorPage> createState() => _VoiceTutorPageState();
}

// ─────────────────────────────────────────────────────────────────────────────
//  STATE
// ─────────────────────────────────────────────────────────────────────────────

class _VoiceTutorPageState extends State<VoiceTutorPage>
    with TickerProviderStateMixin {

  // ── Session ────────────────────────────────────────────────────────────────
  VoiceState _state        = VoiceState.connecting;
  String?    _sessionError;
  String?    _provider;
  String?    _systemPrompt; // returned from backend
  String?    _firstMessage; // returned from backend
  bool       _overrideApplied = false; // did server-side override work?

  // ── WebSocket ──────────────────────────────────────────────────────────────
  WebSocketChannel?   _ws;
  StreamSubscription? _wsSub;
  bool _wsConnected = false;

  // ── Mic recording ──────────────────────────────────────────────────────────
  final AudioRecorder _recorder    = AudioRecorder();
  bool _micGranted  = false;
  bool _isRecording = false;
  StreamSubscription<Uint8List>? _audioSub;
  Timer? _recTimer;
  int   _recSeconds = 0;

  // ── Audio playback ─────────────────────────────────────────────────────────
  final AudioPlayer     _player   = AudioPlayer();
  final List<Uint8List> _elChunks = [];
  Timer?                _flushTimer;
  bool                  _isPlaying = false;

  // OpenAI & HTTP PTT buffer
  final List<Uint8List> _oaiQueue  = [];
  bool                  _oaiPlaying = false;
  final List<int>       _recordedChunks = [];
  bool                  _isWelcomeAudioLoading = false;

  // Streaming audio playback queue
  http.Client?          _activeStreamClient;
  final List<Uint8List> _chunkQueue = [];
  bool                  _isChunkPlaying = false;
  bool                  _streamCompleted = false;
  String                _liveCaptions = '';

  // ── Audio player controls & replay cache ───────────────────────────────────
  bool                  _isPaused = false;
  double                _playbackSpeed = 1.0;
  final List<Uint8List> _lastAssistantChunks = [];
  final List<Uint8List> _currentTurnChunks = [];
  String                _lastAssistantText = '';

  // ── Phase 6: Error Resilience & Graceful Fallbacks ─────────────────────────
  bool                  _isMicPermanentlyDenied = false;
  bool                  _isNetworkUnstable = false;
  int                   _networkRetryCount = 0;
  Timer?                _networkRetryTimer;
  int                   _secondsUntilRetry = 0;
  VoidCallback?         _pendingRetryAction;
  String?               _lastVoiceQueryB64;
  bool                  _lastVoiceQueryIsWelcome = false;
  bool                  _ttsFailedThisTurn = false;
  bool                  _isRetryingTts = false;

  // ── Waveform ───────────────────────────────────────────────────────────────
  final List<double> _wave = List.filled(28, 0.05);
  final math.Random  _rnd  = math.Random();
  Timer?             _waveTimer;

  // ── Transcript (saved to Firestore silently) ───────────────────────────────
  final List<Map<String, String>> _log = [];

  // ── Animations ─────────────────────────────────────────────────────────────
  late AnimationController _pulseCtrl;
  late Animation<double>   _pulseAnim;
  late AnimationController _dotCtrl;
  late Animation<double>   _dotAnim;

  // ── Firestore ──────────────────────────────────────────────────────────────
  final _db = FirebaseFirestore.instance;

  // ── Design ─────────────────────────────────────────────────────────────────
  static const _bg         = Color(0xFF07090F);
  static const _card       = Color(0xFF141820);
  static const _accentBlue = Color(0xFF4F8EF7);
  static const _accentPurp = Color(0xFF9B59FF);
  static const _accentRed  = Color(0xFFFF4757);
  static const _accentOrng = Color(0xFFFF9A3C);
  static const _accentGrn  = Color(0xFF2ECC71);

  // ── Language & Voice helpers ──────────────────────────────────────────────
  late String _currentLanguage;
  late String _currentVoice;

  String get _voiceName {
    final isMale = _currentVoice.toLowerCase().contains('male');
    return isMale ? 'Male Teacher' : 'Female Teacher';
  }

  String get _langName {
    const m = {
      'en': 'English',
      'yo': 'Yorùbá',
      'yoruba': 'Yorùbá',
      'ig': 'Igbo',
      'igbo': 'Igbo',
      'ha': 'Hausa',
      'hausa': 'Hausa',
      'pidgin': 'Pidgin',
      'pcm': 'Pidgin',
    };
    return m[_currentLanguage] ?? 'English';
  }

  String get _langFlag {
    const m = {
      'en': '🇺🇸',
      'yo': '🇳🇬',
      'yoruba': '🇳🇬',
      'ig': '🇳🇬',
      'igbo': '🇳🇬',
      'ha': '🇳🇬',
      'hausa': '🇳🇬',
      'pidgin': '🇳🇬',
      'pcm': '🇳🇬',
    };
    return m[_currentLanguage] ?? '🌐';
  }

  void _showLanguageSwitchSheet() {
    final Map<String, (String name, String flag, String desc)> languages = {
      'en': ('English', '🇺🇸', 'Standard Nigerian English'),
      'yo': ('Yorùbá', '🇳🇬', 'Èdè Yorùbá aládùn'),
      'ha': ('Hausa', '🇳🇬', 'Harshen Hausa mai daɗi'),
      'ig': ('Igbo', '🇳🇬', 'Asụsụ Igbo dị ụtọ'),
      'pidgin': ('Nigerian Pidgin', '🇳🇬', 'Beta Naija Pidgin'),
    };

    String tempLang = _currentLanguage;
    String tempVoice = _currentVoice;

    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF141820),
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return SafeArea(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 40, height: 4,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Voice & Language Preferences',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 18,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Customize your AI Tutor’s spoken accent, language, and voice persona.',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.5),
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'SPOKEN LANGUAGE',
                      style: TextStyle(
                        color: _accentPurp,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.1,
                      ),
                    ),
                    const SizedBox(height: 10),
                    ...languages.entries.map((entry) {
                      final code = entry.key;
                      final (name, flag, desc) = entry.value;
                      final isSelected = tempLang == code;

                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(14),
                          color: isSelected ? _accentPurp.withValues(alpha: 0.15) : Colors.white.withValues(alpha: 0.04),
                          border: Border.all(
                            color: isSelected ? _accentPurp.withValues(alpha: 0.5) : Colors.white.withValues(alpha: 0.08),
                          ),
                        ),
                        child: ListTile(
                          dense: true,
                          leading: Text(flag, style: const TextStyle(fontSize: 22)),
                          title: Text(
                            name,
                            style: TextStyle(
                              color: isSelected ? Colors.white : Colors.white.withValues(alpha: 0.85),
                              fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                              fontSize: 14,
                            ),
                          ),
                          subtitle: Text(
                            desc,
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.4),
                              fontSize: 12,
                            ),
                          ),
                          trailing: isSelected
                              ? const Icon(Icons.check_circle_rounded, color: _accentPurp, size: 20)
                              : null,
                          onTap: () {
                            setSheetState(() => tempLang = code);
                          },
                        ),
                      );
                    }),
                    const SizedBox(height: 14),
                    const Text(
                      'VOICE PERSONA',
                      style: TextStyle(
                        color: _accentPurp,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 1.1,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: GestureDetector(
                            onTap: () => setSheetState(() => tempVoice = 'female_01'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(14),
                                color: !tempVoice.contains('male')
                                    ? _accentPurp.withValues(alpha: 0.2)
                                    : Colors.white.withValues(alpha: 0.04),
                                border: Border.all(
                                  color: !tempVoice.contains('male')
                                      ? _accentPurp
                                      : Colors.white.withValues(alpha: 0.08),
                                ),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    Icons.face_3,
                                    size: 18,
                                    color: !tempVoice.contains('male') ? Colors.white : Colors.white60,
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    'Female Teacher',
                                    style: TextStyle(
                                      color: !tempVoice.contains('male') ? Colors.white : Colors.white70,
                                      fontWeight: !tempVoice.contains('male') ? FontWeight.w700 : FontWeight.w500,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: GestureDetector(
                            onTap: () => setSheetState(() => tempVoice = 'male_01'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(14),
                                color: tempVoice.contains('male')
                                    ? _accentPurp.withValues(alpha: 0.2)
                                    : Colors.white.withValues(alpha: 0.04),
                                border: Border.all(
                                  color: tempVoice.contains('male')
                                      ? _accentPurp
                                      : Colors.white.withValues(alpha: 0.08),
                                ),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    Icons.face,
                                    size: 18,
                                    color: tempVoice.contains('male') ? Colors.white : Colors.white60,
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    'Male Teacher',
                                    style: TextStyle(
                                      color: tempVoice.contains('male') ? Colors.white : Colors.white70,
                                      fontWeight: tempVoice.contains('male') ? FontWeight.w700 : FontWeight.w500,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: _accentPurp,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        onPressed: () {
                          Navigator.pop(ctx);
                          _switchLanguageAndVoice(tempLang, tempVoice);
                        },
                        child: const Text('Apply Changes', style: TextStyle(fontWeight: FontWeight.w700)),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  void _switchLanguageAndVoice(String newLang, String newVoice) {
    if (!mounted) return;
    setState(() {
      _currentLanguage = newLang;
      _currentVoice = newVoice;
      _liveCaptions = '';
    });

    // Save preference to user profile in Firestore
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      FirebaseFirestore.instance.collection('users').doc(user.uid).set({
        'preferred_voice_language': newLang,
        'preferred_voice_language_code': newLang,
        'preferred_voice': newVoice,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true)).catchError((e) {
        debugPrint('[VoiceTutor] Error saving preferred language/voice: $e');
      });
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Switched to $_langName • $_voiceName. Ready to speak!'),
        duration: const Duration(seconds: 2),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  // ===========================================================================
  //  AUDIO PLAYER CONTROLS (Pause, Resume, Stop, Replay, Speed, Switch to Text)
  // ===========================================================================

  Future<void> _pausePlayback() async {
    if (_player.playing) {
      try {
        await _player.pause();
      } catch (e) {
        debugPrint('[VoiceTutor] Pause error: $e');
      }
    }
    _stopWave();
    if (mounted) {
      setState(() {
        _isPaused = true;
      });
    }
  }

  Future<void> _resumePlayback() async {
    if (_isPaused) {
      try {
        await _player.play();
      } catch (e) {
        debugPrint('[VoiceTutor] Resume error: $e');
      }
      _startWave(ai: true);
      if (mounted) {
        setState(() {
          _isPaused = false;
        });
      }
    }
  }

  Future<void> _stopPlayback() async {
    _activeStreamClient?.close();
    _activeStreamClient = null;
    _chunkQueue.clear();
    _isChunkPlaying = false;
    _streamCompleted = false;
    _isPaused = false;
    _stopWave();
    try {
      await _player.stop();
    } catch (e) {
      debugPrint('[VoiceTutor] Stop error: $e');
    }
    if (mounted) {
      setState(() {
        _state = VoiceState.ready;
        _isWelcomeAudioLoading = false;
      });
    }
  }

  Future<void> _replayLastAnswer() async {
    if (_lastAssistantChunks.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('No previous tutor response to replay.'),
          duration: Duration(seconds: 2),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    _activeStreamClient?.close();
    _activeStreamClient = null;
    _chunkQueue.clear();
    _isChunkPlaying = false;
    _isPaused = false;
    try {
      await _player.stop();
    } catch (_) {}

    _chunkQueue.addAll(_lastAssistantChunks);
    _streamCompleted = true;
    if (_lastAssistantText.isNotEmpty && mounted) {
      setState(() {
        _liveCaptions = _lastAssistantText;
      });
    }
    _playNextChunk();
  }

  Future<void> _cyclePlaybackSpeed() async {
    double newSpeed;
    if (_playbackSpeed == 1.0) {
      newSpeed = 1.25;
    } else if (_playbackSpeed == 1.25) {
      newSpeed = 1.5;
    } else {
      newSpeed = 1.0;
    }
    setState(() {
      _playbackSpeed = newSpeed;
    });
    try {
      await _player.setSpeed(_playbackSpeed);
    } catch (e) {
      debugPrint('[VoiceTutor] Set speed error: $e');
    }
  }

  void _switchToText() {
    _disconnect();
    if (mounted) {
      Navigator.pop(context);
    }
  }

  // ===========================================================================
  //  MIC PERMISSION RECOVERY
  // ===========================================================================

  Future<void> _showMicPermissionRecoverySheet({bool isPermanent = false}) async {
    if (!mounted) return;

    await showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF141820),
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Container(
                  width: 68,
                  height: 68,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: _accentOrng.withValues(alpha: 0.15),
                    border: Border.all(color: _accentOrng.withValues(alpha: 0.4), width: 1.5),
                  ),
                  child: const Center(
                    child: Icon(Icons.mic_off_rounded, color: _accentOrng, size: 34),
                  ),
                ),
                const SizedBox(height: 18),
                const Text(
                  'Microphone Access Needed',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 10),
                Text(
                  isPermanent
                      ? 'Microphone permission was permanently denied. Please enable microphone access in device settings so your AI Tutor can hear your questions.'
                      : 'Akeko Voice Tutor needs microphone access to listen to your questions and converse naturally in your chosen language.',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.65),
                    fontSize: 13,
                    height: 1.45,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 24),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _accentPurp,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                      elevation: 0,
                    ),
                    onPressed: () async {
                      Navigator.pop(ctx);
                      if (isPermanent) {
                        await openAppSettings();
                      } else {
                        final req = await Permission.microphone.request();
                        if (mounted) {
                          setState(() {
                            _micGranted = req.isGranted;
                            _isMicPermanentlyDenied = req.isPermanentlyDenied;
                          });
                          if (_micGranted) {
                            setState(() => _sessionError = null);
                            if (_state == VoiceState.error || _state == VoiceState.connecting) {
                              _initSession();
                            }
                          }
                        }
                      }
                    },
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(isPermanent ? Icons.settings : Icons.mic, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          isPermanent ? 'Open Device Settings' : 'Allow Microphone Access',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: TextButton(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _switchToText();
                    },
                    child: Text(
                      'Continue with Text Chat Instead',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.6),
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );

    // After returning from app settings if permanent
    if (isPermanent && mounted) {
      final check = await Permission.microphone.status;
      if (check.isGranted) {
        setState(() {
          _micGranted = true;
          _isMicPermanentlyDenied = false;
          _sessionError = null;
        });
        if (_state == VoiceState.error || _state == VoiceState.connecting) {
          _initSession();
        }
      }
    }
  }

  // ===========================================================================
  //  NETWORK RESILIENCE & RETRY BACKOFF
  // ===========================================================================

  bool _isNetworkError(dynamic error) {
    if (error is SocketException ||
        error is TimeoutException ||
        error is HandshakeException ||
        error is http.ClientException) {
      return true;
    }
    final s = error.toString().toLowerCase();
    return s.contains('socket') ||
        s.contains('timeout') ||
        s.contains('timed out') ||
        s.contains('network') ||
        s.contains('connection') ||
        s.contains('handshake') ||
        s.contains('clientexception') ||
        s.contains('failed host lookup') ||
        s.contains('503') ||
        s.contains('504');
  }

  void _clearNetworkError() {
    _networkRetryTimer?.cancel();
    if (_isNetworkUnstable || _networkRetryCount > 0) {
      if (mounted) {
        setState(() {
          _isNetworkUnstable = false;
          _networkRetryCount = 0;
          _secondsUntilRetry = 0;
          _pendingRetryAction = null;
        });
      }
    }
  }

  void _handleNetworkError(String contextDesc, VoidCallback retryAction) {
    if (!mounted) return;
    _pendingRetryAction = retryAction;

    if (_networkRetryCount < 3) {
      _networkRetryCount++;
      // Exponential backoff: 2s -> 4s -> 8s
      final delay = math.pow(2, _networkRetryCount).toInt();
      _secondsUntilRetry = delay;
      _isNetworkUnstable = true;

      _networkRetryTimer?.cancel();
      _networkRetryTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!mounted) {
          timer.cancel();
          return;
        }
        if (_secondsUntilRetry > 1) {
          setState(() => _secondsUntilRetry--);
        } else {
          timer.cancel();
          setState(() {
            _secondsUntilRetry = 0;
          });
          _executeRetry();
        }
      });
      setState(() {});
    } else {
      _networkRetryTimer?.cancel();
      setState(() {
        _isNetworkUnstable = true;
        _secondsUntilRetry = 0;
      });
    }
  }

  void _executeRetry() {
    _networkRetryTimer?.cancel();
    _secondsUntilRetry = 0;
    if (_pendingRetryAction != null) {
      debugPrint('[VoiceTutor] Executing network retry (attempt $_networkRetryCount)...');
      _pendingRetryAction!();
    }
  }

  // ===========================================================================
  //  LIFECYCLE
  // ===========================================================================

  @override
  void initState() {
    super.initState();
    _currentLanguage = widget.language;
    _currentVoice = widget.voice;
    _setupAnimations();
    WidgetsBinding.instance.addPostFrameCallback((_) => _bootstrap());
  }

  void _setupAnimations() {
    _pulseCtrl = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 1000));
    _pulseAnim = Tween<double>(begin: 0.90, end: 1.18)
        .animate(CurvedAnimation(parent: _pulseCtrl, curve: Curves.easeInOut));

    _dotCtrl = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 1400));
    _dotAnim = Tween<double>(begin: 0, end: 1).animate(_dotCtrl);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _pulseCtrl.stop();
      _pulseCtrl.value = 0.5;
      _dotCtrl.stop();
      _dotCtrl.value = 0.5;
    } else {
      if (!_pulseCtrl.isAnimating) _pulseCtrl.repeat(reverse: true);
      if (!_dotCtrl.isAnimating) _dotCtrl.repeat();
    }
  }

  @override
  void dispose() {
    _networkRetryTimer?.cancel();
    _activeStreamClient?.close();
    _chunkQueue.clear();
    _lastAssistantChunks.clear();
    _currentTurnChunks.clear();
    _flushTimer?.cancel();
    _recTimer?.cancel();
    _waveTimer?.cancel();
    _audioSub?.cancel();
    _wsSub?.cancel();
    try { _ws?.sink.close(); } catch (_) {}
    _pulseCtrl.dispose();
    _dotCtrl.dispose();
    _recorder.dispose();
    _player.dispose();
    super.dispose();
  }

  // ===========================================================================
  //  BOOTSTRAP
  // ===========================================================================

  Future<void> _bootstrap() async {
    final status = await Permission.microphone.request();
    if (!mounted) return;
    _micGranted = status.isGranted;
    _isMicPermanentlyDenied = status.isPermanentlyDenied;
    if (!_micGranted) {
      _setErr('Microphone permission is required to speak with the tutor.');
      _showMicPermissionRecoverySheet(isPermanent: _isMicPermanentlyDenied);
      return;
    }

    // Preload user profile preferences if defaults were passed
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      try {
        final doc = await _db.collection('users').doc(user.uid).get();
        if (doc.exists && mounted) {
          final prefLang = doc.data()?['preferred_voice_language'] as String? ??
              doc.data()?['preferred_voice_language_code'] as String?;
          final prefVoice = doc.data()?['preferred_voice'] as String?;
          if (prefLang != null && prefLang.isNotEmpty && widget.language == 'en') {
            setState(() {
              if (prefLang.startsWith('yo')) _currentLanguage = 'yo';
              else if (prefLang.startsWith('ha')) _currentLanguage = 'ha';
              else if (prefLang.startsWith('ig')) _currentLanguage = 'ig';
              else if (prefLang.startsWith('pcm') || prefLang.contains('pidgin')) _currentLanguage = 'pidgin';
              else _currentLanguage = 'en';
            });
          }
          if (prefVoice != null && prefVoice.isNotEmpty && widget.voice == 'female_01') {
            setState(() => _currentVoice = prefVoice);
          }
        }
      } catch (_) {}
    }

    await _initSession();
  }

  // ===========================================================================
  //  SESSION INIT
  // ===========================================================================

  Future<void> _initSession() async {
    if (mounted) setState(() { _state = VoiceState.connecting; _sessionError = null; });

    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) throw Exception('Not signed in');

      String? idToken;
      try { idToken = await user.getIdToken(); } catch (_) {}

      String? acToken;
      try { acToken = await FirebaseAppCheck.instance.getToken(); } catch (_) {}

      final resp = await http.post(
        Uri.parse('${Constants.functionsBaseUrl}${Constants.createVoiceSessionEndpoint}'),
        headers: {
          'Content-Type': 'application/json',
          if (idToken != null && idToken.isNotEmpty) 'Authorization': 'Bearer $idToken',
          if (acToken != null && acToken.isNotEmpty) 'X-Firebase-AppCheck': acToken,
        },
        body: jsonEncode({
          'uid':         user.uid,
          'sessionId':   widget.sessionId,
          'language':    _currentLanguage,
          'voice':       _currentVoice,
          'subject':     widget.subject,
          'level':       widget.level,
          'topic':       widget.topic,
          // Pass the existing text-session context to enrich the AI's system prompt
          'chatSummary': widget.chatSummary,
        }),
      ).timeout(const Duration(seconds: 25));

      Map<String, dynamic> body = {};
      try { body = jsonDecode(resp.body) as Map<String, dynamic>; } catch (_) {
        throw Exception('Invalid server response (${resp.statusCode})');
      }

      if (resp.statusCode == 402) {
        if (mounted) { setState(() => _state = VoiceState.error); _showCreditDialog(); }
        return;
      }
      if (resp.statusCode != 200) {
        throw Exception(body['error'] ?? 'Server error (${resp.statusCode})');
      }

      _clearNetworkError();

      _provider        = body['provider']       as String?;
      _systemPrompt    = body['system_prompt']  as String?;
      _firstMessage    = body['first_message']  as String?;
      _overrideApplied = body['override_applied'] as bool? ?? false;

      debugPrint('[VoiceTutor] provider=$_provider overrideApplied=$_overrideApplied');

      if (_provider == 'elevenlabs') {
        final url = body['signed_url'] as String?;
        if (url == null) throw Exception('ElevenLabs signed URL missing');
        _connectElevenLabs(url);
      } else {
        // HTTP-based PTT mode (openai_native, hybrid_elevenlabs, hybrid_yarngpt, hybrid_9jalingo, openai)
        if (mounted) setState(() => _state = VoiceState.ready);
        // Synthesize dynamic welcome greeting audio in selected language on page load
        _sendVoiceQuery(null, isWelcome: true);
      }

    } catch (e) {
      debugPrint('[VoiceTutor] init error: $e');
      if (_isNetworkError(e)) {
        _handleNetworkError('session initialization', () => _initSession());
      }
      _setErr(e.toString().replaceFirst('Exception: ', ''));
    }
  }

  // ===========================================================================
  //  ELEVENLABS WEBSOCKET
  // ===========================================================================

  void _connectElevenLabs(String signedUrl) {
    debugPrint('[VoiceTutor] EL connecting...');
    _ws    = IOWebSocketChannel.connect(Uri.parse(signedUrl));
    _wsSub = _ws!.stream.listen(_onElMsg, onError: _onWsErr, onDone: _onWsDone);
  }

  /// After connecting, send a conversation_initiation_client_data message.
  ///
  /// This is the CLIENT-SIDE override mechanism. Even when the server-side
  /// conversation_config_override POST fails (e.g. "Allow override" not enabled
  /// in the ElevenLabs agent's Security settings), the client can still inject
  /// the system prompt and first_message by sending this WS message BEFORE the
  /// agent speaks.  ElevenLabs processes this before generating the greeting.
  void _sendClientInitOverride() {
    if (_ws == null || _systemPrompt == null) return;

    // Only send if the server-side override was not applied
    if (_overrideApplied) {
      debugPrint('[VoiceTutor] Server-side override applied — skipping client init override');
      return;
    }

    debugPrint('[VoiceTutor] Sending conversation_initiation_client_data (client-side override)');
    _wsSend(jsonEncode({
      'type': 'conversation_initiation_client_data',
      'conversation_config_override': {
        'agent': {
          'prompt': {
            'prompt': _systemPrompt,
          },
          if (_firstMessage != null) 'first_message': _firstMessage,
          'language': widget.language,
        },
      },
    }));
  }

  void _onElMsg(dynamic raw) {
    try {
      final data = raw is String
          ? jsonDecode(raw) as Map<String, dynamic>
          : jsonDecode(utf8.decode(raw as List<int>)) as Map<String, dynamic>;
      final type = data['type'] as String?;
      debugPrint('[VoiceTutor] EL ← $type');

      switch (type) {

        // ── Session connected: inject context override first ───────────────
        case 'conversation_initiation_metadata':
          _wsConnected = true;
          if (mounted) setState(() => _state = VoiceState.speaking);
          // Inject our system prompt + first_message if server override failed
          _sendClientInitOverride();
          break;

        // ── User speech transcript (saved to Firestore only) ───────────────
        case 'user_transcript':
          final text = data['user_transcription_event']?['user_transcript'] as String? ?? '';
          if (text.isNotEmpty) _logTurn(role: 'user', text: text);
          break;

        // ── Agent response text (save to Firestore, NOT shown on screen) ───
        case 'agent_response':
          final text = data['agent_response_event']?['agent_response'] as String? ?? '';
          if (text.isNotEmpty) {
            _logTurn(role: 'assistant', text: text);
            if (mounted && !_isPlaying) {
              setState(() => _state = VoiceState.thinking);
            }
          }
          break;

        // ── Audio chunk: accumulate and flush ──────────────────────────────
        case 'audio':
          final b64 = data['audio_event']?['audio_base_64'] as String?;
          if (b64 != null) {
            _accumAudio(base64Decode(b64));
            if (_state != VoiceState.speaking && mounted) {
              setState(() => _state = VoiceState.speaking);
              _startWave(ai: true);
            }
          }
          break;

        // ── Agent finished its turn ────────────────────────────────────────
        case 'agent_response_correction':
        case 'turn_end':
          if (!_isPlaying && mounted) {
            setState(() => _state = VoiceState.ready);
            _stopWave();
          }
          break;

        // ── User interrupted agent ─────────────────────────────────────────
        case 'interruption':
          _flushTimer?.cancel();
          _elChunks.clear();
          try { _player.stop(); } catch (_) {}
          _stopWave();
          _isPlaying = false;
          if (mounted) setState(() => _state = VoiceState.listening);
          break;

        // ── Pong (keep WS alive — we respond to every ping) ───────────────
        case 'ping':
          final eId = data['ping_event']?['event_id'] ?? data['event_id'];
          final pong = <String, dynamic>{'type': 'pong'};
          if (eId != null) pong['event_id'] = eId;
          _wsSend(jsonEncode(pong));
          break;

        default:
          break;
      }
    } catch (e) {
      debugPrint('[VoiceTutor] EL parse error: $e');
    }
  }

  // ── Audio accumulation + flush ─────────────────────────────────────────────

  void _accumAudio(Uint8List chunk) {
    _elChunks.add(chunk);
    _flushTimer?.cancel();
    // Wait 500 ms after last chunk before flushing
    _flushTimer = Timer(const Duration(milliseconds: 500), _flushAndPlay);
  }

  Future<void> _flushAndPlay() async {
    if (_elChunks.isEmpty || _isPlaying) return;
    _isPlaying = true;

    final totalLen = _elChunks.fold<int>(0, (s, c) => s + c.length);
    final pcm = Uint8List(totalLen);
    var off = 0;
    for (final c in _elChunks) { pcm.setRange(off, off + c.length, c); off += c.length; }
    _elChunks.clear();

    if (mounted) setState(() => _state = VoiceState.speaking);
    _startWave(ai: true);

    try {
      final wav = _buildWav(pcm);
      _lastAssistantChunks.clear();
      _lastAssistantChunks.add(wav);
      _lastAssistantText = _liveCaptions;
      await _player.setAudioSource(_BytesAudioSource(wav, 'audio/wav'));
      await _player.setSpeed(_playbackSpeed);
      await _player.play();

      // Wait for actual playback completion (not a fixed delay)
      await _player.playerStateStream.firstWhere((s) =>
          s.processingState == ProcessingState.completed ||
          s.processingState == ProcessingState.idle
      ).timeout(const Duration(seconds: 60), onTimeout: () => _player.playerState);

    } catch (e) {
      debugPrint('[VoiceTutor] EL playback error: $e');
    }

    _isPlaying = false;
    _stopWave();

    if (mounted && (_state == VoiceState.speaking || _state == VoiceState.thinking)) {
      setState(() => _state = VoiceState.ready);
    }
  }

  // ── WAV builder ────────────────────────────────────────────────────────────

  static Uint8List _buildWav(Uint8List pcm, {int sr = 16000}) {
    final bd = ByteData(44 + pcm.length);
    void w(int o, String v) { for (int i = 0; i < v.length; i++) bd.setUint8(o + i, v.codeUnitAt(i)); }
    w(0, 'RIFF'); bd.setUint32(4, 36 + pcm.length, Endian.little);
    w(8, 'WAVE'); w(12, 'fmt ');
    bd.setUint32(16, 16, Endian.little);
    bd.setUint16(20, 1, Endian.little);
    bd.setUint16(22, 1, Endian.little);
    bd.setUint32(24, sr, Endian.little);
    bd.setUint32(28, sr * 2, Endian.little);
    bd.setUint16(32, 2, Endian.little);
    bd.setUint16(34, 16, Endian.little);
    w(36, 'data'); bd.setUint32(40, pcm.length, Endian.little);
    bd.buffer.asUint8List().setRange(44, 44 + pcm.length, pcm);
    return bd.buffer.asUint8List();
  }

  // ===========================================================================
  //  OPENAI REALTIME
  // ===========================================================================

  void _connectOpenAI(String secret) {
    _ws = IOWebSocketChannel.connect(
      Uri.parse('wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview'),
      headers: {'Authorization': 'Bearer $secret', 'OpenAI-Beta': 'realtime=v1'},
    );
    _wsSub = _ws!.stream.listen(_onOaiMsg, onError: _onWsErr, onDone: _onWsDone);
  }

  void _onOaiMsg(dynamic raw) {
    try {
      final data = raw is String
          ? jsonDecode(raw) as Map<String, dynamic>
          : jsonDecode(utf8.decode(raw as List<int>)) as Map<String, dynamic>;
      final type = data['type'] as String?;

      switch (type) {
        case 'session.created':
          _wsConnected = true;
          if (mounted) setState(() => _state = VoiceState.speaking);
          if (_firstMessage != null) {
            _wsSend(jsonEncode({
              'type': 'response.create',
              'response': {'modalities': ['audio','text'], 'instructions': 'Greet: "$_firstMessage"'},
            }));
          }
          break;

        case 'response.audio.delta':
          final b64 = data['delta'] as String?;
          if (b64 != null) {
            _oaiQueue.add(base64Decode(b64));
            if (!_oaiPlaying) _drainOai();
            if (_state != VoiceState.speaking && mounted) {
              setState(() => _state = VoiceState.speaking);
              _startWave(ai: true);
            }
          }
          break;

        case 'response.audio_transcript.delta':
          final t = data['delta'] as String? ?? '';
          if (t.isNotEmpty) _logTurn(role: 'assistant', text: t);
          break;

        case 'conversation.item.input_audio_transcription.completed':
          final t = data['transcript'] as String? ?? '';
          if (t.isNotEmpty) _logTurn(role: 'user', text: t);
          break;

        case 'response.done':
          _stopWave();
          if (mounted) setState(() => _state = VoiceState.ready);
          break;
      }
    } catch (e) {
      debugPrint('[VoiceTutor] OAI parse error: $e');
    }
  }

  Future<void> _drainOai() async {
    _oaiPlaying = true;
    while (_oaiQueue.isNotEmpty) {
      final chunk = _oaiQueue.removeAt(0);
      try {
        _lastAssistantChunks.add(chunk);
        await _player.setAudioSource(_BytesAudioSource(chunk, 'audio/mpeg'));
        await _player.setSpeed(_playbackSpeed);
        await _player.play();
        await _player.playerStateStream.firstWhere((s) =>
            s.processingState == ProcessingState.completed ||
            s.processingState == ProcessingState.idle)
            .timeout(const Duration(seconds: 10), onTimeout: () => _player.playerState);
      } catch (e) { debugPrint('[VoiceTutor] OAI play err: $e'); }
    }
    _oaiPlaying = false;
    _stopWave();
    if (mounted && _state == VoiceState.speaking) setState(() => _state = VoiceState.ready);
  }

  // ===========================================================================
  //  PUSH-TO-TALK RECORDING
  // ===========================================================================

  Future<void> _startRecording() async {
    if (!_micGranted) {
      _showMicPermissionRecoverySheet(isPermanent: _isMicPermanentlyDenied);
      return;
    }
    if (_isRecording || _state == VoiceState.connecting) return;

    // Interrupt AI playback and active stream if speaking
    _activeStreamClient?.close();
    _activeStreamClient = null;
    _chunkQueue.clear();
    _isChunkPlaying = false;
    _streamCompleted = false;
    _isPaused = false;

    if (_state == VoiceState.speaking || _state == VoiceState.thinking || _isPaused) {
      _flushTimer?.cancel();
      _elChunks.clear();
      _isPlaying = false;
      try { await _player.stop(); } catch (_) {}
      _stopWave();
    }

    try { HapticFeedback.mediumImpact(); } catch (_) {}

    setState(() {
      _state        = VoiceState.listening;
      _isRecording  = true;
      _recSeconds   = 0;
      _liveCaptions = '';
    });

    _recTimer?.cancel();
    _recTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _isRecording) setState(() => _recSeconds++);
    });
    _startWave(ai: false);

    _recordedChunks.clear();

    try {
      final isEl = _provider == 'elevenlabs';
      final stream = await _recorder.startStream(RecordConfig(
        encoder:     AudioEncoder.pcm16bits,
        sampleRate:  16000,
        numChannels: 1,
      ));

      _audioSub = stream.listen((chunk) {
        if (_isRecording) {
          if (isEl && _ws != null) {
            _wsSend(jsonEncode({'type': 'user_audio_chunk', 'user_audio_chunk': base64Encode(chunk)}));
          } else {
            _recordedChunks.addAll(chunk);
          }
        }
      });
    } catch (e) {
      debugPrint('[VoiceTutor] Record start error: $e');
      await _stopRecording();
    }
  }

  Future<void> _stopRecording() async {
    if (!_isRecording) return;
    try { HapticFeedback.lightImpact(); } catch (_) {}

    _recTimer?.cancel();
    _waveTimer?.cancel();
    _audioSub?.cancel();
    _audioSub = null;

    try { if (await _recorder.isRecording()) await _recorder.stop(); } catch (_) {}

    if (mounted) {
      setState(() {
        _isRecording = false;
        _state       = VoiceState.thinking;
        for (int i = 0; i < _wave.length; i++) _wave[i] = 0.05;
      });
    }

    if (_provider == 'elevenlabs') {
      if (_ws != null) {
        _wsSend(jsonEncode({'type': 'user_audio_end'}));
      }
    } else {
      // HTTP PTT mode (openai_native, hybrid_elevenlabs, hybrid_yarngpt, hybrid_9jalingo)
      if (_recordedChunks.isNotEmpty) {
        final pcmBytes = Uint8List.fromList(_recordedChunks);
        final wavBytes = _addWavHeader(pcmBytes, 16000, 1, 16);
        final b64 = base64Encode(wavBytes);
        _sendVoiceQuery(b64);
      } else {
        if (mounted) setState(() => _state = VoiceState.ready);
      }
    }
  }

  // ===========================================================================
  //  HTTP VOICE QUERY (Multi-Provider PTT)
  // ===========================================================================

  Future<void> _sendVoiceQuery(String? audioBase64, {bool isWelcome = false}) async {
    if (!mounted) return;

    _lastVoiceQueryB64 = audioBase64;
    _lastVoiceQueryIsWelcome = isWelcome;

    // Reset stream state
    _activeStreamClient?.close();
    _activeStreamClient = http.Client();
    _chunkQueue.clear();
    _currentTurnChunks.clear();
    _isChunkPlaying = false;
    _streamCompleted = false;
    _isPaused = false;
    _ttsFailedThisTurn = false;

    setState(() {
      _state = VoiceState.thinking;
      _isWelcomeAudioLoading = isWelcome;
      _sessionError = null;
      if (!isWelcome) _liveCaptions = '';
    });

    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) return;

      String? idToken;
      try { idToken = await user.getIdToken(); } catch (_) {}

      String? acToken;
      try { acToken = await FirebaseAppCheck.instance.getToken(); } catch (_) {}

      final request = http.Request(
        'POST',
        Uri.parse('${Constants.functionsBaseUrl}/voiceTutorQuery'),
      );
      request.headers['Content-Type'] = 'application/json';
      request.headers['Accept'] = 'text/event-stream';
      if (idToken != null && idToken.isNotEmpty) {
        request.headers['Authorization'] = 'Bearer $idToken';
      }
      if (acToken != null && acToken.isNotEmpty) {
        request.headers['X-Firebase-AppCheck'] = acToken;
      }

      request.body = jsonEncode({
        'uid':         user.uid,
        'sessionId':   widget.sessionId,
        'audioBase64': audioBase64,
        'mimeType':    'audio/wav',
        'language':    _currentLanguage,
        'voice':       _currentVoice,
        'subject':     widget.subject,
        'level':       widget.level,
        'topic':       widget.topic,
        'chatSummary': widget.chatSummary,
        'welcomeText': _firstMessage,
        'chatHistory': _log.length > 4 ? _log.sublist(_log.length - 4) : _log,
        'stream':      true,
      });

      final streamedResp = await _activeStreamClient!.send(request).timeout(const Duration(seconds: 45));

      if (streamedResp.statusCode != 200) {
        final errBytes = await streamedResp.stream.toBytes();
        final errText = utf8.decode(errBytes);
        String msg = 'Server error (${streamedResp.statusCode})';
        try {
          final j = jsonDecode(errText);
          if (j['error'] != null) msg = j['error'];
        } catch (_) {}
        throw Exception(msg);
      }

      final contentType = streamedResp.headers['content-type'] ?? '';
      if (contentType.contains('text/event-stream')) {
        // Real-time SSE line stream
        streamedResp.stream
            .transform(utf8.decoder)
            .transform(const LineSplitter())
            .listen(
          (line) {
            final trimmed = line.trim();
            if (!trimmed.startsWith('data: ')) return;
            final jsonStr = trimmed.substring(6).trim();
            if (jsonStr.isEmpty) return;

            try {
              final data = jsonDecode(jsonStr) as Map<String, dynamic>;
              final type = data['type'] as String?;

              if (type == 'language_switched') {
                final newLang = data['newLanguage'] as String?;
                if (newLang != null && mounted) {
                  setState(() => _currentLanguage = newLang);
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text('Switched to $_langName!'),
                      duration: const Duration(seconds: 2),
                      behavior: SnackBarBehavior.floating,
                    ),
                  );
                }
              } else if (type == 'transcript') {
                final userText = data['userTranscript'] as String?;
                if (userText != null &&
                    userText.isNotEmpty &&
                    userText != '[Audio processed]' &&
                    userText != '[Voice input processed]') {
                  _logTurn(role: 'user', text: userText);
                }
              } else if (type == 'audio_chunk') {
                _clearNetworkError();
                final b64 = data['audioBase64'] as String?;
                final sentence = data['sentenceText'] as String? ?? '';

                if (sentence.isNotEmpty && mounted) {
                  setState(() {
                    _liveCaptions = _liveCaptions.isEmpty ? sentence : '$_liveCaptions $sentence';
                  });
                }

                if (b64 != null && b64.isNotEmpty) {
                  final bytes = base64Decode(b64);
                  _currentTurnChunks.add(bytes);
                  _chunkQueue.add(bytes);
                  if (!_isChunkPlaying && !_isPaused) {
                    _playNextChunk();
                  }
                }
              } else if (type == 'text_chunk') {
                final sentence = data['sentenceText'] as String? ?? '';
                if (sentence.isNotEmpty && mounted) {
                  setState(() {
                    _liveCaptions = _liveCaptions.isEmpty ? sentence : '$_liveCaptions $sentence';
                  });
                }
              } else if (type == 'done') {
                _clearNetworkError();
                _streamCompleted = true;
                final finalText = data['assistantText'] as String?;
                if (finalText != null && finalText.isNotEmpty) {
                  _logTurn(role: 'assistant', text: finalText);
                  _lastAssistantText = finalText;
                } else if (_liveCaptions.isNotEmpty) {
                  _lastAssistantText = _liveCaptions;
                }
                if (_currentTurnChunks.isNotEmpty) {
                  _lastAssistantChunks.clear();
                  _lastAssistantChunks.addAll(_currentTurnChunks);
                }

                final bool ttsErr = (data['ttsError'] == true) ||
                    (_currentTurnChunks.isEmpty && _lastAssistantText.isNotEmpty);
                if (ttsErr) {
                  _ttsFailedThisTurn = true;
                }

                if (!_isChunkPlaying && _chunkQueue.isEmpty && mounted) {
                  _stopWave();
                  setState(() {
                    _state = VoiceState.ready;
                    _isWelcomeAudioLoading = false;
                    _isPaused = false;
                  });
                }
              } else if (type == 'error') {
                final err = data['error'] as String? ?? 'Voice stream error';
                _setErr(err);
              }
            } catch (e) {
              debugPrint('[VoiceTutor] SSE parse error: $e');
            }
          },
          onError: (err) {
            debugPrint('[VoiceTutor] Stream error: $err');
            if (_isNetworkError(err)) {
              _handleNetworkError(
                'voice query streaming',
                () => _sendVoiceQuery(_lastVoiceQueryB64, isWelcome: _lastVoiceQueryIsWelcome),
              );
            }
            if (mounted) {
              _stopWave();
              setState(() => _isWelcomeAudioLoading = false);
              _setErr('Stream error: $err');
            }
          },
          onDone: () {
            _streamCompleted = true;
            if (!_isChunkPlaying && _chunkQueue.isEmpty && mounted) {
              _stopWave();
              setState(() {
                _state = VoiceState.ready;
                _isWelcomeAudioLoading = false;
              });
            }
          },
          cancelOnError: true,
        );
      } else {
        // Fallback for non-streaming standard JSON response
        _clearNetworkError();
        final bodyBytes = await streamedResp.stream.toBytes();
        final data = jsonDecode(utf8.decode(bodyBytes)) as Map<String, dynamic>;
        final audioB64 = data['audioBase64'] as String?;
        final assistantText = data['assistantText'] as String?;
        final userTranscript = data['userTranscript'] as String?;
        final bool ttsErr = (data['ttsError'] == true) ||
            ((audioB64 == null || audioB64.isEmpty) && assistantText != null && assistantText.isNotEmpty);

        if (ttsErr) {
          _ttsFailedThisTurn = true;
        }

        if (userTranscript != null && userTranscript.isNotEmpty && userTranscript != '[Voice input processed]') {
          _logTurn(role: 'user', text: userTranscript);
        }
        if (assistantText != null && assistantText.isNotEmpty) {
          _logTurn(role: 'assistant', text: assistantText);
          _lastAssistantText = assistantText;
          if (mounted) setState(() => _liveCaptions = assistantText);
        }

        if (audioB64 != null && audioB64.isNotEmpty) {
          final bytes = base64Decode(audioB64);
          _lastAssistantChunks.clear();
          _lastAssistantChunks.add(bytes);
          _chunkQueue.add(bytes);
          _streamCompleted = true;
          _playNextChunk();
        } else {
          if (mounted) setState(() { _state = VoiceState.ready; _isWelcomeAudioLoading = false; });
        }
      }

    } catch (e) {
      debugPrint('[VoiceTutor] Voice query error: $e');
      _stopWave();
      if (_isNetworkError(e)) {
        _handleNetworkError(
          'voice query',
          () => _sendVoiceQuery(_lastVoiceQueryB64, isWelcome: _lastVoiceQueryIsWelcome),
        );
      }
      if (mounted) setState(() => _isWelcomeAudioLoading = false);
      _setErr('Voice query error: ${e.toString().replaceFirst("Exception: ", "")}');
    }
  }

  Future<void> _retryAudioSynthesis(String text) async {
    if (text.trim().isEmpty || _isRetryingTts) return;

    setState(() {
      _isRetryingTts = true;
    });

    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) throw Exception('Not signed in');

      String? acToken;
      try { acToken = await FirebaseAppCheck.instance.getToken(); } catch (_) {}

      final resp = await http.post(
        Uri.parse('${Constants.functionsBaseUrl}/voiceTutorQuery'),
        headers: {
          'Content-Type': 'application/json',
          if (acToken != null && acToken.isNotEmpty) 'X-Firebase-AppCheck': acToken,
        },
        body: jsonEncode({
          'uid':              user.uid,
          'sessionId':        widget.sessionId,
          'textToSynthesize': text,
          'language':         _currentLanguage,
          'voice':            _currentVoice,
          'stream':           false,
        }),
      ).timeout(const Duration(seconds: 25));

      final data = jsonDecode(resp.body) as Map<String, dynamic>;
      final audioB64 = data['audioBase64'] as String?;

      if (audioB64 != null && audioB64.isNotEmpty) {
        final bytes = base64Decode(audioB64);
        _lastAssistantChunks.clear();
        _lastAssistantChunks.add(bytes);
        _chunkQueue.clear();
        _chunkQueue.add(bytes);
        _streamCompleted = true;
        _clearNetworkError();

        if (mounted) {
          setState(() {
            _ttsFailedThisTurn = false;
            _isRetryingTts = false;
          });
        }
        _playNextChunk();
      } else {
        throw Exception(data['error'] ?? 'Audio synthesis unavailable');
      }
    } catch (e) {
      debugPrint('[VoiceTutor] Retry audio synthesis error: $e');
      if (mounted) {
        setState(() => _isRetryingTts = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Audio retry failed: ${e.toString().replaceFirst("Exception: ", "")}'),
            duration: const Duration(seconds: 3),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  Future<void> _playNextChunk() async {
    if (_isPaused) return;

    if (_chunkQueue.isEmpty) {
      _isChunkPlaying = false;
      if (_streamCompleted && mounted) {
        _stopWave();
        setState(() {
          _state = VoiceState.ready;
          _isWelcomeAudioLoading = false;
          _isPaused = false;
        });
      }
      return;
    }

    _isChunkPlaying = true;
    final chunkBytes = _chunkQueue.removeAt(0);

    if (mounted) {
      setState(() {
        _state = VoiceState.speaking;
        _isPaused = false;
      });
      _startWave(ai: true);
    }

    try {
      await _player.stop();
      await _player.setAudioSource(_BytesAudioSource(chunkBytes, 'audio/mpeg'));
      await _player.setSpeed(_playbackSpeed);
      await _player.play();

      await _player.playerStateStream
          .firstWhere((s) =>
              s.processingState == ProcessingState.completed ||
              s.processingState == ProcessingState.idle)
          .timeout(const Duration(seconds: 40), onTimeout: () => _player.playerState);
    } catch (e) {
      debugPrint('[VoiceTutor] Chunk audio play error: $e');
    }

    if (!_isRecording && !_isPaused && mounted) {
      await _playNextChunk();
    } else {
      _isChunkPlaying = false;
    }
  }

  Uint8List _addWavHeader(Uint8List pcmData, int sampleRate, int channels, int bitDepth) {
    final byteRate = sampleRate * channels * (bitDepth ~/ 8);
    final blockAlign = channels * (bitDepth ~/ 8);
    final dataSize = pcmData.length;
    final chunkSize = 36 + dataSize;

    final header = Uint8List(44);
    final bd = ByteData.sublistView(header);

    header[0] = 0x52; header[1] = 0x49; header[2] = 0x46; header[3] = 0x46;
    bd.setUint32(4, chunkSize, Endian.little);
    header[8] = 0x57; header[9] = 0x41; header[10] = 0x56; header[11] = 0x45;
    header[12] = 0x66; header[13] = 0x6D; header[14] = 0x74; header[15] = 0x20;
    bd.setUint32(16, 16, Endian.little);
    bd.setUint16(20, 1, Endian.little);
    bd.setUint16(22, channels, Endian.little);
    bd.setUint32(24, sampleRate, Endian.little);
    bd.setUint32(28, byteRate, Endian.little);
    bd.setUint16(32, blockAlign, Endian.little);
    bd.setUint16(34, bitDepth, Endian.little);
    header[36] = 0x64; header[37] = 0x61; header[38] = 0x74; header[39] = 0x61;
    bd.setUint32(40, dataSize, Endian.little);

    final wav = Uint8List(header.length + pcmData.length);
    wav.setAll(0, header);
    wav.setAll(header.length, pcmData);
    return wav;
  }

  // ===========================================================================
  //  WS HELPERS
  // ===========================================================================

  void _wsSend(String msg) {
    try { _ws?.sink.add(msg); } catch (e) { debugPrint('[VoiceTutor] WS send error: $e'); }
  }

  void _onWsErr(dynamic err) {
    debugPrint('[VoiceTutor] WS error: $err');
    _wsConnected = false;
    _setErr('Connection error. Tap reconnect.');
  }

  void _onWsDone() {
    debugPrint('[VoiceTutor] WS closed');
    _wsConnected = false;
    if (_elChunks.isNotEmpty && !_isPlaying) {
      _flushAndPlay().then((_) {
        if (mounted) setState(() { _state = VoiceState.error; _sessionError = 'Session ended. Tap reconnect.'; });
      });
    } else if (mounted) {
      setState(() { _state = VoiceState.error; _sessionError = 'Session ended. Tap reconnect.'; });
    }
  }

  void _disconnect() {
    _clearNetworkError();
    _activeStreamClient?.close();
    _activeStreamClient = null;
    _chunkQueue.clear();
    _isChunkPlaying = false;
    _streamCompleted = false;
    _isPaused = false;
    _flushTimer?.cancel();
    _recTimer?.cancel();
    _waveTimer?.cancel();
    _audioSub?.cancel();
    _wsSub?.cancel();
    try { _ws?.sink.close(); } catch (_) {}
    _ws = null;
    _wsConnected = false;
    try { _player.stop(); } catch (_) {}
    _oaiQueue.clear();
    _elChunks.clear();
    _isPlaying  = false;
    _isRecording = false;
  }

  void _setErr(String msg) {
    if (mounted) setState(() { _state = VoiceState.error; _sessionError = msg; });
  }

  // ===========================================================================
  //  WAVEFORM
  // ===========================================================================

  void _startWave({required bool ai}) {
    _waveTimer?.cancel();
    _waveTimer = Timer.periodic(const Duration(milliseconds: 80), (_) {
      if (!mounted) return;
      setState(() {
        for (int i = 0; i < _wave.length - 1; i++) _wave[i] = _wave[i + 1];
        if (!ai) {
          _wave[_wave.length - 1] = 0.15 + _rnd.nextDouble() * 0.85;
        } else {
          final last = _wave[_wave.length - 2];
          _wave[_wave.length - 1] = (last + (_rnd.nextDouble() * 0.4 - 0.2)).clamp(0.2, 0.85);
        }
      });
    });
  }

  void _stopWave() {
    _waveTimer?.cancel();
    if (mounted) setState(() { for (int i = 0; i < _wave.length; i++) _wave[i] = 0.05; });
  }

  // ===========================================================================
  //  TRANSCRIPT LOG (Firestore only — not shown on voice screen)
  // ===========================================================================

  void _logTurn({required String role, required String text}) {
    if (text.trim().isEmpty) return;
    _log.add({'role': role, 'text': text});
    Future(() async {
      try {
        final user = FirebaseAuth.instance.currentUser;
        if (user == null) return;
        await _db.collection('users').doc(user.uid)
            .collection('tutor_sessions').doc(widget.sessionId)
            .collection('messages').add({
          'role':      role,
          'content':   text,
          'type':      'voice',
          'language':  widget.language,
          'createdAt': FieldValue.serverTimestamp(),
        });
      } catch (e) { debugPrint('[VoiceTutor] Firestore error: $e'); }
    });
  }

  // ===========================================================================
  //  DIALOGS
  // ===========================================================================

  void _showCreditDialog() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: _card,
        title: const Text('Insufficient Credits', style: TextStyle(color: Colors.white)),
        content: const Text('You need AI credits to start a voice tutoring session.',
            style: TextStyle(color: Colors.white70)),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('OK'))],
      ),
    );
  }

  // ===========================================================================
  //  BUILD
  // ===========================================================================

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _bg,
      body: SafeArea(
        child: Column(children: [
          _buildHeader(),
          _buildNetworkInstabilityBanner(),
          Expanded(child: _buildCenter()),
          _buildControls(),
        ]),
      ),
    );
  }

  // ── Network Instability Banner ─────────────────────────────────────────────

  Widget _buildNetworkInstabilityBanner() {
    if (!_isNetworkUnstable) return const SizedBox.shrink();

    final bool isCountingDown = _secondsUntilRetry > 0;
    final String bannerText = isCountingDown
        ? 'Connection unstable • Retrying in ${_secondsUntilRetry}s (attempt $_networkRetryCount of 3)'
        : (_networkRetryCount >= 3
            ? 'Connection lost after 3 retries. Check network.'
            : 'Connection unstable • Waiting to retry');

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF2E1A05),
        border: Border(
          bottom: BorderSide(color: _accentOrng.withValues(alpha: 0.5)),
        ),
      ),
      child: Row(
        children: [
          const Icon(Icons.wifi_off_rounded, color: _accentOrng, size: 16),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              bannerText,
              style: const TextStyle(
                color: Color(0xFFFFD59E),
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          const SizedBox(width: 8),
          GestureDetector(
            onTap: _executeRetry,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: _accentOrng.withValues(alpha: 0.25),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: _accentOrng.withValues(alpha: 0.5)),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.refresh, color: Color(0xFFFFD59E), size: 12),
                  SizedBox(width: 3),
                  Text(
                    'Retry Now',
                    style: TextStyle(
                      color: Color(0xFFFFD59E),
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 6),
          GestureDetector(
            onTap: _switchToText,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: Colors.white.withValues(alpha: 0.15)),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.chat_bubble_outline, color: Colors.white70, size: 11),
                  SizedBox(width: 3),
                  Text(
                    'Chat',
                    style: TextStyle(
                      color: Colors.white70,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ── Header ─────────────────────────────────────────────────────────────────

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      decoration: BoxDecoration(
        color: _card.withValues(alpha: 0.65),
        border: Border(bottom: BorderSide(color: Colors.white.withValues(alpha: 0.06))),
      ),
      child: Row(children: [
        GestureDetector(
          onTap: () { _disconnect(); Navigator.pop(context); },
          child: Container(
            width: 38, height: 38,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.07),
              borderRadius: BorderRadius.circular(11),
            ),
            child: const Icon(Icons.arrow_back_ios_new, color: Colors.white70, size: 15),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(widget.subject,
            style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w700),
            maxLines: 1, overflow: TextOverflow.ellipsis),
          Text('${widget.level} • Voice Session',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.45), fontSize: 12)),
        ])),
        // Language badge (interactive switcher)
        GestureDetector(
          onTap: _showLanguageSwitchSheet,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Text(_langFlag, style: const TextStyle(fontSize: 14)),
              const SizedBox(width: 4),
              Text(_langName,
                style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 12, fontWeight: FontWeight.w600)),
              const SizedBox(width: 2),
              Icon(Icons.keyboard_arrow_down_rounded, color: Colors.white.withValues(alpha: 0.6), size: 14),
            ]),
          ),
        ),
        const SizedBox(width: 6),
        // Switch to Text Chat quick button
        GestureDetector(
          onTap: _switchToText,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
            ),
            child: const Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.chat_bubble_outline_rounded, color: Colors.white70, size: 13),
              SizedBox(width: 4),
              Text('Chat', style: TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w600)),
            ]),
          ),
        ),
        if (_state == VoiceState.error) ...[
          const SizedBox(width: 8),
          GestureDetector(
            onTap: _initSession,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: _accentBlue.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(9),
                border: Border.all(color: _accentBlue.withValues(alpha: 0.3)),
              ),
              child: const Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.refresh, color: _accentBlue, size: 14),
                SizedBox(width: 4),
                Text('Reconnect', style: TextStyle(color: _accentBlue, fontSize: 12)),
              ]),
            ),
          ),
        ],
      ]),
    );
  }

  // ── Centre ─────────────────────────────────────────────────────────────────

  Widget _buildCenter() {
    final isSpeaking   = _state == VoiceState.speaking && !_isPaused;
    final isPaused     = _isPaused;
    final isThinking   = _state == VoiceState.thinking;
    final isListening  = _state == VoiceState.listening;
    final isConnecting = _state == VoiceState.connecting;
    final isReady      = _state == VoiceState.ready && !_isPaused;
    final isError      = _state == VoiceState.error;

    final Color ring = isListening  ? _accentRed
        : isPaused    ? _accentOrng
        : isSpeaking  ? _accentPurp
        : isThinking  ? _accentOrng
        : isReady     ? _accentGrn
        : isConnecting ? _accentBlue
        : Colors.white24;

    final String label = isConnecting ? 'Connecting to AI Tutor...'
        : isListening  ? 'Listening to you...'
        : isPaused     ? 'AI Tutor • Paused'
        : isThinking   ? (_isWelcomeAudioLoading ? 'Preparing welcome message...' : 'Processing your question...')
        : isSpeaking   ? 'AI Tutor is speaking...'
        : isReady      ? 'AI Tutor • Ready'
        : isError      ? (_sessionError ?? 'Error')
        : 'AI Tutor';

    final bool pulseActive = isSpeaking || isListening;

    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [

          AnimatedBuilder(
            animation: _pulseAnim,
            builder: (_, child) => Transform.scale(
              scale: pulseActive ? _pulseAnim.value : 1.0,
              child: child,
            ),
            child: Stack(alignment: Alignment.center, children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 350),
                width: 148, height: 148,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: ring.withValues(alpha: (isSpeaking || isListening || isThinking || isReady || isPaused) ? 0.42 : 0.10),
                    width: 2,
                  ),
                  boxShadow: [BoxShadow(
                    color: ring.withValues(alpha: (isSpeaking || isListening || isThinking || isPaused) ? 0.32 : 0.06),
                    blurRadius: 38, spreadRadius: 6,
                  )],
                ),
              ),
              AnimatedContainer(
                duration: const Duration(milliseconds: 350),
                width: 108, height: 108,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: isListening
                      ? const Color(0xFFB91C1C)
                      : isPaused
                          ? const Color(0xFF0A6BB5)
                          : isSpeaking
                              ? const Color(0xFF005A9C)
                              : isThinking
                                  ? const Color(0xFF0F766E)
                                  : isReady
                                      ? const Color(0xFF0F766E)
                                      : const Color(0xFF111B29),
                ),
                child: Center(
                  child: isThinking || isConnecting
                      ? _buildDots(isConnecting ? _accentBlue : const Color(0xFF58B4FF))
                      : Icon(
                          isListening
                              ? Icons.mic_rounded
                              : isPaused
                                  ? Icons.pause_rounded
                                  : Icons.support_agent_rounded,
                          size: 42,
                          color: Colors.white,
                        ),
                ),
              ),
            ]),
          ),

          const SizedBox(height: 26),

          AnimatedSwitcher(
            duration: const Duration(milliseconds: 200),
            child: Text(
              label,
              key: ValueKey(label),
              style: TextStyle(
                color: isError ? _accentRed
                    : isListening ? _accentRed
                    : isPaused ? _accentOrng
                    : isSpeaking ? _accentPurp
                    : isThinking ? _accentOrng
                    : isReady ? _accentGrn
                    : Colors.white.withValues(alpha: 0.6),
                fontSize: 14,
                fontWeight: FontWeight.w600,
              ),
              textAlign: TextAlign.center,
            ),
          ),

          const SizedBox(height: 10),

          if (widget.topic.isNotEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
              decoration: BoxDecoration(
                color: _accentPurp.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: _accentPurp.withValues(alpha: 0.2)),
              ),
              child: Text('📚 ${widget.topic}',
                style: const TextStyle(color: _accentPurp, fontSize: 12, fontWeight: FontWeight.w500)),
            ),

          // Microphone Permission Warning Chip if denied
          if (!_micGranted) ...[
            const SizedBox(height: 12),
            GestureDetector(
              onTap: () => _showMicPermissionRecoverySheet(isPermanent: _isMicPermanentlyDenied),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: _accentOrng.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: _accentOrng.withValues(alpha: 0.4)),
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.mic_off_rounded, color: _accentOrng, size: 14),
                    SizedBox(width: 6),
                    Text(
                      'Microphone is disabled • Tap to enable',
                      style: TextStyle(
                        color: Color(0xFFFFD59E),
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],

          // TTS Failure: Instant Text Response Bubble & Retry Audio Button
          if (_ttsFailedThisTurn && _lastAssistantText.isNotEmpty) ...[
            const SizedBox(height: 14),
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 20),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFF1A1F2C),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: _accentOrng.withValues(alpha: 0.35)),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.3),
                    blurRadius: 12,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: _accentOrng.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.volume_off_rounded, color: _accentOrng, size: 12),
                            SizedBox(width: 4),
                            Text(
                              'Spoken audio unavailable • Text response',
                              style: TextStyle(
                                color: _accentOrng,
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const Spacer(),
                      // Retry Audio button
                      InkWell(
                        onTap: _isRetryingTts ? null : () => _retryAudioSynthesis(_lastAssistantText),
                        borderRadius: BorderRadius.circular(8),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: _accentBlue.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: _accentBlue.withValues(alpha: 0.4)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (_isRetryingTts)
                                const SizedBox(
                                  width: 11,
                                  height: 11,
                                  child: CircularProgressIndicator(strokeWidth: 1.5, color: _accentBlue),
                                )
                              else
                                const Icon(Icons.volume_up_rounded, color: _accentBlue, size: 13),
                              const SizedBox(width: 4),
                              Text(
                                _isRetryingTts ? 'Synthesizing...' : 'Retry Audio',
                                style: const TextStyle(
                                  color: _accentBlue,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _lastAssistantText,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 13,
                      height: 1.45,
                    ),
                    maxLines: 6,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ] else if (_liveCaptions.isNotEmpty && (isSpeaking || isThinking || isPaused)) ...[
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
              child: Text(
                _liveCaptions,
                style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.85),
                  fontSize: 13,
                  height: 1.4,
                  fontStyle: FontStyle.italic,
                ),
                textAlign: TextAlign.center,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],

          const SizedBox(height: 16),

          if (isReady)
            Text('Hold mic button to ask a question',
              style: TextStyle(color: Colors.white.withValues(alpha: 0.3), fontSize: 12)),
          if (isPaused)
            Text('Playback paused. Tap Resume or Replay.',
              style: TextStyle(color: Colors.white.withValues(alpha: 0.4), fontSize: 12)),
          if (isSpeaking && !_isRecording)
            Text('AI Tutor is responding... tap Pause or hold mic to interrupt',
              style: TextStyle(color: Colors.white.withValues(alpha: 0.3), fontSize: 12)),
        ],
      ),
    );
  }

  Widget _buildDots(Color color) {
    return AnimatedBuilder(
      animation: _dotAnim,
      builder: (_, __) => Row(
        mainAxisSize: MainAxisSize.min,
        children: List.generate(3, (i) {
          final phase = ((_dotAnim.value * 3) - i).clamp(0.0, 1.0);
          return Container(
            width: 10, height: 10,
            margin: const EdgeInsets.symmetric(horizontal: 3),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: color.withValues(alpha: (math.sin(phase * math.pi)).abs().clamp(0.3, 1.0)),
            ),
          );
        }),
      ),
    );
  }

  // ── Controls ───────────────────────────────────────────────────────────────

  Widget _buildControls() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 20),
      decoration: BoxDecoration(
        color: _card.withValues(alpha: 0.97),
        borderRadius: const BorderRadius.only(topLeft: Radius.circular(26), topRight: Radius.circular(26)),
        border: Border(top: BorderSide(color: Colors.white.withValues(alpha: 0.07))),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Waveform
          SizedBox(
            height: 34,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: List.generate(_wave.length, (i) {
                final active = _isRecording || (_state == VoiceState.speaking && !_isPaused);
                final color  = _isRecording ? _accentRed : _accentPurp;
                return AnimatedContainer(
                  duration: const Duration(milliseconds: 80),
                  width: 3.5,
                  height: (_wave[i] * 30).clamp(3.0, 30.0),
                  margin: const EdgeInsets.symmetric(horizontal: 1.5),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(3),
                    color: active ? color : Colors.white.withValues(alpha: 0.09),
                  ),
                );
              }),
            ),
          ),
          const SizedBox(height: 6),

          if (_isRecording)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(width: 7, height: 7,
                    decoration: const BoxDecoration(shape: BoxShape.circle, color: _accentRed)),
                  const SizedBox(width: 6),
                  Text(_fmt(_recSeconds),
                    style: const TextStyle(color: _accentRed, fontSize: 12,
                        fontWeight: FontWeight.w700, letterSpacing: 1.2)),
                ],
              ),
            ),

          Text(
            _isRecording ? 'Recording... release when done'
                : _isPaused ? 'Speech paused • Tap Resume to continue'
                : _state == VoiceState.speaking ? 'AI is speaking... hold mic to interrupt'
                : _state == VoiceState.thinking ? (_isWelcomeAudioLoading ? 'Preparing welcome message...' : 'Processing your question...')
                : _state == VoiceState.connecting ? 'Connecting...'
                : _state == VoiceState.error ? 'Tap reconnect above'
                : 'Press & hold mic to speak',
            style: TextStyle(
              color: _isRecording ? _accentRed
                  : _isPaused ? _accentOrng
                  : _state == VoiceState.speaking ? _accentPurp
                  : _state == VoiceState.error ? _accentRed.withValues(alpha: 0.7)
                  : Colors.white.withValues(alpha: 0.38),
              fontSize: 12, fontWeight: FontWeight.w500,
            ),
          ),
          const SizedBox(height: 10),

          // Audio Player Control Bar (Replay, Pause/Resume, Stop, 1x/1.25x/1.5x Speed)
          _buildAudioPlayerControlBar(),
          const SizedBox(height: 10),

          // Mic Button
          _buildMicButton(),
          const SizedBox(height: 12),

          // Voice Status Pill (Language: ... • Voice: ...)
          _buildVoiceStatusPill(),
          const SizedBox(height: 8),

          // Switch to Text Chat Button
          _buildSwitchToTextButton(),
        ],
      ),
    );
  }

  Widget _buildAudioPlayerControlBar() {
    final bool isSpeakingOrPaused = (_state == VoiceState.speaking || _isPaused);
    final bool hasReplay = _lastAssistantChunks.isNotEmpty;
    final speedText = '${_playbackSpeed == 1.0 ? '1' : _playbackSpeed.toString()}x';

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: isSpeakingOrPaused
              ? _accentPurp.withValues(alpha: 0.35)
              : Colors.white.withValues(alpha: 0.08),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Replay Last Answer
          Tooltip(
            message: 'Replay last answer',
            child: InkWell(
              onTap: hasReplay ? _replayLastAnswer : null,
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.replay_rounded,
                      size: 17,
                      color: hasReplay ? Colors.white : Colors.white24,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      'Replay',
                      style: TextStyle(
                        fontSize: 12,
                        color: hasReplay ? Colors.white : Colors.white24,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 6),
            width: 1,
            height: 16,
            color: Colors.white.withValues(alpha: 0.12),
          ),

          // Play / Pause Button
          Tooltip(
            message: _isPaused ? 'Resume speech' : 'Pause speech',
            child: InkWell(
              onTap: isSpeakingOrPaused
                  ? (_isPaused ? _resumePlayback : _pausePlayback)
                  : null,
              borderRadius: BorderRadius.circular(20),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                decoration: BoxDecoration(
                  color: isSpeakingOrPaused
                      ? _accentPurp.withValues(alpha: 0.25)
                      : Colors.white.withValues(alpha: 0.03),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(
                    color: isSpeakingOrPaused
                        ? _accentPurp.withValues(alpha: 0.6)
                        : Colors.transparent,
                  ),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _isPaused ? Icons.play_arrow_rounded : Icons.pause_rounded,
                      size: 18,
                      color: isSpeakingOrPaused ? Colors.white : Colors.white24,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      _isPaused ? 'Resume' : 'Pause',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: isSpeakingOrPaused ? Colors.white : Colors.white24,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(width: 6),

          // Stop Button
          Tooltip(
            message: 'Stop speech',
            child: InkWell(
              onTap: isSpeakingOrPaused ? _stopPlayback : null,
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.stop_rounded,
                      size: 18,
                      color: isSpeakingOrPaused ? _accentRed : Colors.white24,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      'Stop',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: isSpeakingOrPaused ? _accentRed : Colors.white24,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 6),
            width: 1,
            height: 16,
            color: Colors.white.withValues(alpha: 0.12),
          ),

          // Speed Selector (1x / 1.25x / 1.5x)
          Tooltip(
            message: 'Playback speed (tap to toggle)',
            child: InkWell(
              onTap: _cyclePlaybackSpeed,
              borderRadius: BorderRadius.circular(10),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
                decoration: BoxDecoration(
                  color: _playbackSpeed > 1.0
                      ? _accentBlue.withValues(alpha: 0.2)
                      : Colors.white.withValues(alpha: 0.06),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: _playbackSpeed > 1.0
                        ? _accentBlue.withValues(alpha: 0.5)
                        : Colors.white.withValues(alpha: 0.1),
                  ),
                ),
                child: Text(
                  speedText,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: _playbackSpeed > 1.0 ? _accentBlue : Colors.white70,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSwitchToTextButton() {
    return GestureDetector(
      onTap: _switchToText,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.04),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.chat_bubble_outline_rounded, size: 13, color: Colors.white.withValues(alpha: 0.6)),
            const SizedBox(width: 6),
            Text(
              'Switch to Text Chat',
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.7),
                fontSize: 12,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildVoiceStatusPill() {
    return GestureDetector(
      onTap: _showLanguageSwitchSheet,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.05),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: Colors.white.withValues(alpha: 0.1)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_langFlag, style: const TextStyle(fontSize: 14)),
            const SizedBox(width: 6),
            Text(
              'Language: $_langName',
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.85),
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 8),
              width: 4,
              height: 4,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white.withValues(alpha: 0.3),
              ),
            ),
            Icon(
              _currentVoice.contains('male') ? Icons.face : Icons.face_3,
              size: 14,
              color: _accentPurp,
            ),
            const SizedBox(width: 4),
            Text(
              'Voice: $_voiceName',
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.85),
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(width: 6),
            Icon(Icons.tune_rounded, size: 13, color: Colors.white.withValues(alpha: 0.5)),
          ],
        ),
      ),
    );
  }

  Widget _buildMicButton() {
    final bool isHttpMode = _provider != 'elevenlabs';
    final bool isReadyToTalk = isHttpMode
        ? (_state == VoiceState.ready || _state == VoiceState.speaking)
        : _wsConnected;
    final canTap = (isReadyToTalk || !_micGranted) && !_isRecording;

    return GestureDetector(
      onLongPressStart: (_) => _startRecording(),
      onLongPressEnd:   (_) => _stopRecording(),
      onTap: () {
        if (!_micGranted) {
          _showMicPermissionRecoverySheet(isPermanent: _isMicPermanentlyDenied);
          return;
        }
        if (_state == VoiceState.connecting || _state == VoiceState.error) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Press and HOLD the mic to speak.'),
            duration: Duration(seconds: 2),
            behavior: SnackBarBehavior.floating,
          ),
        );
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        width:  _isRecording ? 92 : 80,
        height: _isRecording ? 92 : 80,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: _isRecording
              ? const Color(0xFFB91C1C)
              : !_micGranted
                  ? const Color(0xFF475569)
                  : canTap
                      ? const Color(0xFF005A9C)
                      : Colors.white.withValues(alpha: 0.08),
          border: Border.all(
            color: _isRecording
                ? const Color(0xFFFCA5A5)
                : canTap
                    ? const Color(0xFF58B4FF)
                    : Colors.white.withValues(alpha: 0.16),
            width: 1.5,
          ),
        ),
        child: Icon(
          _isRecording
              ? Icons.mic
              : !_micGranted
                  ? Icons.mic_off_rounded
                  : Icons.mic_none_rounded,
          color: (_isRecording || canTap || !_micGranted) ? Colors.white : Colors.white24,
          size: _isRecording ? 38 : 34,
        ),
      ),
    );
  }

  String _fmt(int s) =>
      '${(s ~/ 60).toString().padLeft(2, '0')}:${(s % 60).toString().padLeft(2, '0')}';
}

// ─────────────────────────────────────────────────────────────────────────────
//  just_audio StreamAudioSource
// ─────────────────────────────────────────────────────────────────────────────

class _BytesAudioSource extends StreamAudioSource {
  final Uint8List _b;
  final String    _ct;
  _BytesAudioSource(this._b, this._ct);

  @override
  Future<StreamAudioResponse> request([int? start, int? end]) async {
    start ??= 0; end ??= _b.length;
    return StreamAudioResponse(
      sourceLength:  _b.length,
      contentLength: end - start,
      offset:        start,
      stream:        Stream.value(_b.sublist(start, end)),
      contentType:   _ct,
    );
  }
}
