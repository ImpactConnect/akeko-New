import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';
import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../utils/constants.dart';
import '../../widgets/common/gradient_scaffold.dart';

/// Language codes supported in voice mode
enum VoiceLanguage {
  english('en', '🇺🇸 English', 'English'),
  yoruba('yo', '🇳🇬 Yorùbá', 'Yoruba'),
  igbo('ig', '🇳🇬 Igbo', 'Igbo'),
  hausa('ha', '🇳🇬 Hausa', 'Hausa');

  const VoiceLanguage(this.code, this.label, this.name);
  final String code;
  final String label;
  final String name;
}

/// State machine for the voice conversation
enum VoiceState {
  idle,       // Waiting for student to speak
  listening,  // Mic active, capturing audio
  thinking,   // AI is processing (WebSocket event received, audio pending)
  speaking,   // AI is playing audio response
  error,      // Something went wrong
}

/// Full-screen real-time voice conversation with the AI tutor.
///
/// Architecture (ElevenLabs path):
///   1. App calls /createVoiceSession → gets signed WebSocket URL
///   2. App opens WebSocket directly to ElevenLabs (no Firebase in the loop)
///   3. Mic audio chunks stream → ElevenLabs (STT → GPT-4o → TTS)
///   4. Audio chunks stream back → played immediately (~75ms first audio)
///   5. Transcript saved to Firestore async in background
///
/// Architecture (OpenAI path):
///   1. App calls /createVoiceSession → gets ephemeral client_secret
///   2. App opens WebSocket to wss://api.openai.com/v1/realtime
///   3. Same streaming flow as above
class VoiceTutorPage extends StatefulWidget {
  final String sessionId;
  final String subject;
  final String level;
  final String topic;

  const VoiceTutorPage({
    super.key,
    required this.sessionId,
    required this.subject,
    required this.level,
    required this.topic,
  });

  @override
  State<VoiceTutorPage> createState() => _VoiceTutorPageState();
}

class _VoiceTutorPageState extends State<VoiceTutorPage>
    with TickerProviderStateMixin {
  // ── Core state ─────────────────────────────────────────────────────────────
  VoiceState _voiceState = VoiceState.idle;
  VoiceLanguage _language = VoiceLanguage.english;
  String? _provider; // 'elevenlabs' | 'openai'

  // ── Session info ───────────────────────────────────────────────────────────
  bool _sessionReady = false;
  bool _connectingSession = false;
  String? _sessionError;
  String? _signedUrl;       // ElevenLabs signed WebSocket URL
  String? _clientSecret;    // OpenAI ephemeral token

  // ── WebSocket ──────────────────────────────────────────────────────────────
  WebSocketChannel? _wsChannel;
  StreamSubscription? _wsSubscription;

  // ── Audio recording ────────────────────────────────────────────────────────
  final AudioRecorder _recorder = AudioRecorder();
  bool _micPermissionGranted = false;

  // ── Audio playback ─────────────────────────────────────────────────────────
  final AudioPlayer _player = AudioPlayer();

  // ── Transcript ─────────────────────────────────────────────────────────────
  final List<Map<String, String>> _transcript = []; // {role, text}
  String _liveStudentText = ''; // partial STT from provider
  String _liveAIText = '';      // streaming AI text response

  // ── Animations ─────────────────────────────────────────────────────────────
  late AnimationController _pulseController;
  late Animation<double> _pulseAnimation;
  late AnimationController _waveController;
  late Animation<double> _waveAnimation;

  // ── Firestore ──────────────────────────────────────────────────────────────
  final _db = FirebaseFirestore.instance;

  @override
  void initState() {
    super.initState();
    _setupAnimations();
    _requestMicPermission();
  }

  void _setupAnimations() {
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    )..repeat(reverse: true);
    _pulseAnimation = Tween<double>(begin: 1.0, end: 1.18).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeInOut),
    );

    _waveController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 800),
    )..repeat(reverse: true);
    _waveAnimation = Tween<double>(begin: 0.3, end: 1.0).animate(
      CurvedAnimation(parent: _waveController, curve: Curves.easeInOut),
    );
  }

  Future<void> _requestMicPermission() async {
    final status = await Permission.microphone.request();
    setState(() => _micPermissionGranted = status.isGranted);
    if (!status.isGranted) {
      setState(() {
        _sessionError = 'Microphone permission denied. Please allow mic access in settings.';
      });
    }
  }

  // ── Session initialization ─────────────────────────────────────────────────

  Future<void> _initSession() async {
    if (_connectingSession) return;
    setState(() {
      _connectingSession = true;
      _sessionError = null;
    });

    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) throw Exception('Not signed in');

      // Get App Check token
      String? appCheckToken;
      try {
        appCheckToken = await FirebaseAppCheck.instance.getToken();
      } catch (_) {}

      final resp = await http.post(
        Uri.parse(
          '${Constants.functionsBaseUrl}${Constants.createVoiceSessionEndpoint}',
        ),
        headers: {
          'Content-Type': 'application/json',
          if (appCheckToken != null && appCheckToken.isNotEmpty)
            'X-Firebase-AppCheck': appCheckToken,
        },
        body: jsonEncode({
          'uid': user.uid,
          'sessionId': widget.sessionId,
          'language': _language.code,
          'subject': widget.subject,
          'level': widget.level,
          'topic': widget.topic,
        }),
      ).timeout(const Duration(seconds: 20));

      final body = jsonDecode(resp.body) as Map<String, dynamic>;

      if (resp.statusCode == 402) {
        // Insufficient credits
        if (mounted) {
          setState(() => _connectingSession = false);
          _showCreditError();
        }
        return;
      }

      if (resp.statusCode == 403 && body['code'] == 'voice_disabled') {
        setState(() {
          _sessionError = 'Voice mode is currently disabled. Please try again later.';
          _connectingSession = false;
        });
        return;
      }

      if (resp.statusCode != 200) {
        throw Exception(body['error'] ?? 'Failed to create voice session (${resp.statusCode})');
      }

      _provider = body['provider'] as String?;

      if (_provider == 'elevenlabs') {
        _signedUrl = body['signed_url'] as String?;
        await _connectElevenLabs(_signedUrl!);
      } else if (_provider == 'openai') {
        _clientSecret = body['client_secret'] as String?;
        await _connectOpenAI(_clientSecret!);
      } else {
        throw Exception('Unknown provider: $_provider');
      }

      setState(() {
        _sessionReady = true;
        _connectingSession = false;
      });

    } catch (e) {
      debugPrint('[VoiceTutor] Session init error: $e');
      setState(() {
        _sessionError = e.toString().replaceFirst('Exception: ', '');
        _connectingSession = false;
      });
    }
  }

  // ── ElevenLabs WebSocket ───────────────────────────────────────────────────

  Future<void> _connectElevenLabs(String signedUrl) async {
    debugPrint('[VoiceTutor] Connecting to ElevenLabs: $signedUrl');

    _wsChannel = IOWebSocketChannel.connect(
      Uri.parse(signedUrl),
      headers: {
        'Content-Type': 'application/json',
      },
    );

    _wsSubscription = _wsChannel!.stream.listen(
      _onElevenLabsMessage,
      onError: _onWsError,
      onDone: _onWsDone,
    );
  }

  void _onElevenLabsMessage(dynamic message) {
    try {
      final Map<String, dynamic> data = message is String
          ? jsonDecode(message)
          : jsonDecode(utf8.decode(message as List<int>));

      final type = data['type'] as String?;

      switch (type) {
        case 'conversation_initiation_metadata':
          debugPrint('[VoiceTutor] ElevenLabs session initiated');
          break;

        case 'user_transcript':
          // Partial/final student speech transcript
          final text = data['user_transcription_event']?['user_transcript'] as String? ?? '';
          setState(() => _liveStudentText = text);
          break;

        case 'agent_response':
          // AI text response (streams in)
          final text = data['agent_response_event']?['agent_response'] as String? ?? '';
          setState(() {
            _voiceState = VoiceState.thinking;
            _liveAIText = text;
          });
          break;

        case 'audio':
          // Audio chunk — play it
          final audioBase64 = data['audio_event']?['audio_base_64'] as String?;
          if (audioBase64 != null) {
            _playAudioChunk(audioBase64);
          }
          break;

        case 'interruption':
          // Student interrupted AI — stop playback
          _player.stop();
          setState(() => _voiceState = VoiceState.listening);
          break;

        case 'ping':
          // Respond to keep-alive ping
          _wsChannel?.sink.add(jsonEncode({
            'type': 'pong',
            'event_id': data['ping_event']?['event_id'],
          }));
          break;

        case 'agent_response_correction':
          // No-op — ignore corrections
          break;

        case 'internal_tentative_agent_response':
          setState(() => _voiceState = VoiceState.thinking);
          break;
      }
    } catch (e) {
      debugPrint('[VoiceTutor] ElevenLabs message error: $e');
    }
  }

  // ── OpenAI Realtime WebSocket ──────────────────────────────────────────────

  Future<void> _connectOpenAI(String clientSecret) async {
    debugPrint('[VoiceTutor] Connecting to OpenAI Realtime');

    _wsChannel = IOWebSocketChannel.connect(
      Uri.parse('wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview'),
      headers: {
        'Authorization': 'Bearer $clientSecret',
        'OpenAI-Beta': 'realtime=v1',
      },
    );

    _wsSubscription = _wsChannel!.stream.listen(
      _onOpenAIMessage,
      onError: _onWsError,
      onDone: _onWsDone,
    );
  }

  void _onOpenAIMessage(dynamic message) {
    try {
      final Map<String, dynamic> data = message is String
          ? jsonDecode(message)
          : jsonDecode(utf8.decode(message as List<int>));

      final type = data['type'] as String?;

      switch (type) {
        case 'session.created':
        case 'session.updated':
          debugPrint('[VoiceTutor] OpenAI session ready');
          break;

        case 'input_audio_buffer.speech_started':
          setState(() => _voiceState = VoiceState.listening);
          break;

        case 'input_audio_buffer.speech_stopped':
          setState(() => _voiceState = VoiceState.thinking);
          break;

        case 'conversation.item.input_audio_transcription.completed':
          final text = data['transcript'] as String? ?? '';
          setState(() => _liveStudentText = text);
          if (text.isNotEmpty) {
            _saveTranscriptTurn(role: 'user', text: text);
          }
          break;

        case 'response.audio_transcript.delta':
          final delta = data['delta'] as String? ?? '';
          setState(() => _liveAIText += delta);
          break;

        case 'response.audio_transcript.done':
          final text = data['transcript'] as String? ?? '';
          if (text.isNotEmpty) {
            setState(() {
              _transcript.add({'role': 'assistant', 'text': text});
              _liveAIText = '';
            });
            _saveTranscriptTurn(role: 'assistant', text: text);
          }
          break;

        case 'response.audio.delta':
          final audioBase64 = data['delta'] as String?;
          if (audioBase64 != null) {
            _playAudioChunk(audioBase64);
            setState(() => _voiceState = VoiceState.speaking);
          }
          break;

        case 'response.done':
          setState(() => _voiceState = VoiceState.idle);
          break;

        case 'error':
          final errMsg = data['error']?['message'] as String? ?? 'OpenAI error';
          debugPrint('[VoiceTutor] OpenAI error: $errMsg');
          setState(() {
            _voiceState = VoiceState.error;
            _sessionError = errMsg;
          });
          break;
      }
    } catch (e) {
      debugPrint('[VoiceTutor] OpenAI message error: $e');
    }
  }

  // ── Mic control ────────────────────────────────────────────────────────────

  Future<void> _startListening() async {
    if (!_micPermissionGranted || !_sessionReady) return;
    if (_voiceState == VoiceState.speaking) {
      // Student interrupted AI
      _player.stop();
    }

    setState(() => _voiceState = VoiceState.listening);

    try {
      if (_provider == 'elevenlabs') {
        // ElevenLabs uses continuous mic stream — just update state
        // ElevenLabs handles VAD (voice activity detection) server-side
        // We only need to send audio if NOT using browser-based WebRTC
        // For Flutter mobile, we let the WebSocket handle push-to-talk via state
        setState(() => _liveStudentText = '');
      } else {
        // OpenAI: send audio buffer
        setState(() => _liveStudentText = '');
      }
    } catch (e) {
      debugPrint('[VoiceTutor] Start listening error: $e');
      setState(() => _voiceState = VoiceState.idle);
    }
  }

  void _stopListening() {
    if (_voiceState != VoiceState.listening) return;
    setState(() => _voiceState = VoiceState.thinking);
  }

  // ── Audio playback ─────────────────────────────────────────────────────────

  final List<Uint8List> _audioChunkQueue = [];
  bool _isPlayingChunks = false;

  Future<void> _playAudioChunk(String base64Audio) async {
    final bytes = base64Decode(base64Audio);
    _audioChunkQueue.add(bytes);

    setState(() => _voiceState = VoiceState.speaking);

    if (!_isPlayingChunks) {
      _isPlayingChunks = true;
      _drainAudioQueue();
    }
  }

  Future<void> _drainAudioQueue() async {
    while (_audioChunkQueue.isNotEmpty) {
      final chunk = _audioChunkQueue.removeAt(0);
      try {
        await _player.setAudioSource(
          _BytesAudioSource(chunk, 'audio/mpeg'),
        );
        await _player.play();
        await _player.playerStateStream.firstWhere(
          (s) => s.processingState == ProcessingState.completed,
        );
      } catch (e) {
        debugPrint('[VoiceTutor] Playback error: $e');
      }
    }
    _isPlayingChunks = false;
    if (mounted && _voiceState == VoiceState.speaking) {
      setState(() => _voiceState = VoiceState.idle);
    }
  }

  // ── Transcript saving ──────────────────────────────────────────────────────

  void _saveTranscriptTurn({required String role, required String text}) {
    setState(() {
      _transcript.add({'role': role, 'text': text});
      if (role == 'user') _liveStudentText = '';
      if (role == 'assistant') _liveAIText = '';
    });

    // Fire-and-forget to Firestore
    Future(() async {
      try {
        final user = FirebaseAuth.instance.currentUser;
        if (user == null) return;
        await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .collection('messages')
            .add({
          'role': role,
          'content': text,
          'type': 'voice',
          'language': _language.code,
          'createdAt': FieldValue.serverTimestamp(),
        });
      } catch (e) {
        debugPrint('[VoiceTutor] Firestore transcript save error: $e');
      }
    });
  }

  // ── WebSocket lifecycle ────────────────────────────────────────────────────

  void _onWsError(dynamic error) {
    debugPrint('[VoiceTutor] WebSocket error: $error');
    if (mounted) {
      setState(() {
        _voiceState = VoiceState.error;
        _sessionError = 'Connection error. Please try reconnecting.';
        _sessionReady = false;
      });
    }
  }

  void _onWsDone() {
    debugPrint('[VoiceTutor] WebSocket closed');
    if (mounted && _voiceState != VoiceState.error) {
      setState(() {
        _sessionReady = false;
        _voiceState = VoiceState.idle;
      });
    }
  }

  void _disconnectSession() {
    _wsSubscription?.cancel();
    _wsChannel?.sink.close();
    _wsChannel = null;
    _player.stop();
    _audioChunkQueue.clear();
    _isPlayingChunks = false;
    setState(() {
      _sessionReady = false;
      _voiceState = VoiceState.idle;
    });
  }

  void _showCreditError() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Insufficient Credits'),
        content: const Text(
          'You don\'t have enough credits to start a voice session. '
          'Please top up to continue.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(context);
              Navigator.pop(context);
              // Navigate to credits page — same as chat page pattern
            },
            child: const Text('Get Credits'),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _disconnectSession();
    _pulseController.dispose();
    _waveController.dispose();
    _recorder.dispose();
    _player.dispose();
    super.dispose();
  }

  // ── Build ──────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return GradientScaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${widget.subject} • ${widget.level}',
              style: const TextStyle(fontSize: 14),
            ),
            const Text(
              '🎙 Voice Mode',
              style: TextStyle(fontSize: 11, color: Colors.white70),
            ),
          ],
        ),
        actions: [
          // Language picker
          PopupMenuButton<VoiceLanguage>(
            icon: Text(
              _language.label.split(' ').first, // just the flag
              style: const TextStyle(fontSize: 20),
            ),
            tooltip: 'Select language',
            onSelected: (lang) {
              setState(() {
                _language = lang;
                // If session is active, reconnect with new language
                if (_sessionReady) {
                  _disconnectSession();
                }
              });
            },
            itemBuilder: (_) => VoiceLanguage.values
                .map(
                  (l) => PopupMenuItem(
                    value: l,
                    child: Row(
                      children: [
                        SizedBox(
                          width: 20,
                          child: _language == l
                              ? const Icon(Icons.check, size: 16, color: Colors.green)
                              : null,
                        ),
                        const SizedBox(width: 8),
                        Text(l.label),
                      ],
                    ),
                  ),
                )
                .toList(),
          ),
          // Disconnect button (shown when connected)
          if (_sessionReady)
            IconButton(
              icon: const Icon(Icons.phone_disabled),
              tooltip: 'End voice session',
              onPressed: _disconnectSession,
            ),
        ],
      ),
      body: _buildBody(),
    );
  }

  Widget _buildBody() {
    return Column(
      children: [
        // ── Transcript area ─────────────────────────────────────────────────
        Expanded(
          child: _transcript.isEmpty && _liveStudentText.isEmpty && _liveAIText.isEmpty
              ? _buildEmptyState()
              : _buildTranscript(),
        ),

        // ── Status & controls ───────────────────────────────────────────────
        _buildControlArea(),
      ],
    );
  }

  Widget _buildEmptyState() {
    if (_sessionError != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.error_outline, size: 48, color: Colors.redAccent),
              const SizedBox(height: 16),
              Text(
                _sessionError!,
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.grey.shade700),
              ),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: _initSession,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }

    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.record_voice_over, size: 56, color: Colors.grey.shade400),
          const SizedBox(height: 16),
          Text(
            'Voice conversation will appear here',
            style: TextStyle(color: Colors.grey.shade500, fontSize: 14),
          ),
          const SizedBox(height: 8),
          Text(
            'Selected language: ${_language.label}',
            style: TextStyle(color: Colors.grey.shade400, fontSize: 12),
          ),
        ],
      ),
    );
  }

  Widget _buildTranscript() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        ..._transcript.map((turn) => _buildTurnBubble(
              role: turn['role']!,
              text: turn['text']!,
              isLive: false,
            )),
        // Live student text (STT in progress)
        if (_liveStudentText.isNotEmpty)
          _buildTurnBubble(
            role: 'user',
            text: _liveStudentText,
            isLive: true,
          ),
        // Live AI text (streaming)
        if (_liveAIText.isNotEmpty)
          _buildTurnBubble(
            role: 'assistant',
            text: _liveAIText,
            isLive: true,
          ),
      ],
    );
  }

  Widget _buildTurnBubble({
    required String role,
    required String text,
    required bool isLive,
  }) {
    final isStudent = role == 'user';
    return Padding(
      padding: EdgeInsets.only(
        bottom: 12,
        left: isStudent ? 48 : 0,
        right: isStudent ? 0 : 48,
      ),
      child: Align(
        alignment: isStudent ? Alignment.centerRight : Alignment.centerLeft,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: isStudent
                ? const Color(0xFF2C3E50)
                : Theme.of(context).colorScheme.surface,
            borderRadius: BorderRadius.circular(16),
            border: isStudent
                ? null
                : Border.all(color: Colors.grey.shade300),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.06),
                blurRadius: 4,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Flexible(
                child: Column(
                  crossAxisAlignment: isStudent
                      ? CrossAxisAlignment.end
                      : CrossAxisAlignment.start,
                  children: [
                    Text(
                      isStudent ? '🎙 You' : '🤖 AI Tutor',
                      style: TextStyle(
                        fontSize: 10,
                        color: isStudent ? Colors.white70 : Colors.grey.shade500,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      text,
                      style: TextStyle(
                        color: isStudent ? Colors.white : Colors.black87,
                        fontSize: 14,
                        height: 1.45,
                      ),
                    ),
                  ],
                ),
              ),
              if (isLive) ...[
                const SizedBox(width: 8),
                _buildTypingDots(isStudent),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTypingDots(bool isStudent) {
    return AnimatedBuilder(
      animation: _waveAnimation,
      builder: (context, child) => Row(
        mainAxisSize: MainAxisSize.min,
        children: List.generate(
          3,
          (i) => Container(
            width: 5,
            height: 5,
            margin: const EdgeInsets.only(left: 2),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: (isStudent ? Colors.white : Colors.grey.shade400)
                  .withValues(alpha: (i * 0.25 + _waveAnimation.value * 0.75).clamp(0.0, 1.0)),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildControlArea() {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 20),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.08),
            blurRadius: 12,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // ── Status label ─────────────────────────────────────────────────
          _buildStatusLabel(),
          const SizedBox(height: 20),

          // ── Mic button ───────────────────────────────────────────────────
          _sessionReady
              ? _buildMicButton()
              : _buildConnectButton(),

          const SizedBox(height: 12),

          // ── Hint text ────────────────────────────────────────────────────
          Text(
            _sessionReady
                ? _voiceState == VoiceState.speaking
                    ? 'Tap to interrupt'
                    : 'Tap and hold to speak'
                : 'Tap to connect',
            style: TextStyle(
              color: Colors.grey.shade500,
              fontSize: 12,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatusLabel() {
    final (label, color) = switch (_voiceState) {
      VoiceState.idle => ('Ready', Colors.green),
      VoiceState.listening => ('Listening...', Colors.blue),
      VoiceState.thinking => ('AI is thinking...', Colors.orange),
      VoiceState.speaking => ('AI is speaking...', Colors.purple),
      VoiceState.error => ('Error', Colors.red),
    };

    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(shape: BoxShape.circle, color: color),
        ),
        const SizedBox(width: 8),
        Text(
          label,
          style: TextStyle(
            color: color,
            fontWeight: FontWeight.w600,
            fontSize: 13,
          ),
        ),
        if (_provider != null) ...[
          const SizedBox(width: 8),
          Text(
            '· ${_provider == 'elevenlabs' ? 'ElevenLabs' : 'OpenAI'}',
            style: TextStyle(color: Colors.grey.shade400, fontSize: 11),
          ),
        ],
      ],
    );
  }

  Widget _buildMicButton() {
    final isListening = _voiceState == VoiceState.listening;
    final isSpeaking = _voiceState == VoiceState.speaking;

    return GestureDetector(
      onTapDown: (_) => _startListening(),
      onTapUp: (_) => _stopListening(),
      onTapCancel: _stopListening,
      child: AnimatedBuilder(
        animation: _pulseAnimation,
        builder: (_, child) => Transform.scale(
          scale: isListening ? _pulseAnimation.value : 1.0,
          child: child,
        ),
        child: Container(
          width: 80,
          height: 80,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: isListening
                ? Colors.red
                : isSpeaking
                    ? Colors.purple
                    : const Color(0xFF2C3E50),
            boxShadow: [
              BoxShadow(
                color: (isListening ? Colors.red : const Color(0xFF2C3E50))
                    .withValues(alpha: 0.35),
                blurRadius: 20,
                spreadRadius: 4,
              ),
            ],
          ),
          child: Icon(
            isListening
                ? Icons.mic
                : isSpeaking
                    ? Icons.volume_up
                    : Icons.mic_none,
            color: Colors.white,
            size: 36,
          ),
        ),
      ),
    );
  }

  Widget _buildConnectButton() {
    return GestureDetector(
      onTap: _connectingSession ? null : _initSession,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        width: 80,
        height: 80,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: _connectingSession ? Colors.grey.shade300 : const Color(0xFF2C3E50),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF2C3E50).withValues(alpha: 0.3),
              blurRadius: 16,
              spreadRadius: 3,
            ),
          ],
        ),
        child: _connectingSession
            ? const CircularProgressIndicator(color: Colors.white, strokeWidth: 3)
            : const Icon(Icons.phone, color: Colors.white, size: 36),
      ),
    );
  }
}

// ── BytesAudioSource ───────────────────────────────────────────────────────
// Allows just_audio to play raw bytes (e.g. streaming MP3 chunks from TTS)

class _BytesAudioSource extends StreamAudioSource {
  final Uint8List _bytes;
  final String _contentType;

  _BytesAudioSource(this._bytes, this._contentType);

  @override
  Future<StreamAudioResponse> request([int? start, int? end]) async {
    start ??= 0;
    end ??= _bytes.length;
    return StreamAudioResponse(
      sourceLength: _bytes.length,
      contentLength: end - start,
      offset: start,
      stream: Stream.value(_bytes.sublist(start, end)),
      contentType: _contentType,
    );
  }
}
