import 'package:cloud_functions/cloud_functions.dart';
import 'package:hmssdk_flutter/hmssdk_flutter.dart';
import '../config/hms_config.dart';
import '../utils/app_logger.dart';

/// Voice Call Service using 100ms
/// Handles audio-only voice calls for mentorship sessions via server-minted
/// `generate100msToken` Cloud Function credentials (zero secrets in client).
class VoiceCallService {
  static final VoiceCallService _instance = VoiceCallService._internal();
  factory VoiceCallService() => _instance;
  VoiceCallService._internal();

  HMSSDK? _hmsSDK;
  bool _isInCall = false;

  // Callbacks for UI updates
  Function(bool connected)? onConnectionChanged;
  Function(String participantId, bool joined)? onRemoteUserChanged;

  bool get isInCall => _isInCall;

  /// Initialize 100ms SDK
  Future<void> initialize() async {
    try {
      _hmsSDK = HMSSDK();
      await _hmsSDK!.build();
      AppLogger.i('100ms SDK initialized', tag: 'VoiceCall');
    } catch (e) {
      AppLogger.e('Failed to initialize 100ms: $e', tag: 'VoiceCall');
      rethrow;
    }
  }

  /// Request roomId + participant auth token securely from Cloud Function
  Future<({String roomId, String token})> _fetchServerRoomToken({
    required String sessionId,
    String role = 'speaker',
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      HmsConfig.tokenCallableName,
      options: HttpsCallableOptions(timeout: const Duration(seconds: 30)),
    );
    final res = await callable.call({
      'sessionId': sessionId,
      'role': role,
    });
    final data = Map<String, dynamic>.from(res.data as Map? ?? const {});
    final roomId = (data['roomId'] ?? '').toString().trim();
    final token = (data['token'] ?? '').toString().trim();
    if (roomId.isEmpty || token.isEmpty) {
      throw Exception('Voice call room credentials could not be provisioned.');
    }
    return (roomId: roomId, token: token);
  }

  /// Join a voice call
  Future<String> joinCall({
    required String sessionId,
    required String userId,
    required String userName,
  }) async {
    if (_isInCall) {
      throw Exception('Already in a call');
    }

    if (_hmsSDK == null) {
      await initialize();
    }

    try {
      AppLogger.i(
        'Joining 100ms call for session: $sessionId',
        tag: 'VoiceCall',
      );

      final creds = await _fetchServerRoomToken(sessionId: sessionId);
      final config = HMSConfig(authToken: creds.token, userName: userName);

      await _hmsSDK!.join(config: config);
      _isInCall = true;
      onConnectionChanged?.call(true);

      AppLogger.i('Successfully joined call', tag: 'VoiceCall');
      return creds.roomId;
    } catch (e) {
      AppLogger.e('Failed to join call: $e', tag: 'VoiceCall');
      _isInCall = false;
      rethrow;
    }
  }

  /// Leave the current call
  Future<void> leaveCall() async {
    if (!_isInCall || _hmsSDK == null) return;

    try {
      await _hmsSDK!.leave();
      AppLogger.i('Left 100ms call', tag: 'VoiceCall');
      _isInCall = false;
      onConnectionChanged?.call(false);
    } catch (e) {
      AppLogger.e('Error leaving call: $e', tag: 'VoiceCall');
    }
  }

  /// Toggle microphone mute
  Future<void> toggleMute() async {
    if (_hmsSDK == null) return;

    try {
      final localPeer = await _hmsSDK!.getLocalPeer();
      final audioTrack = localPeer?.audioTrack;

      if (audioTrack != null) {
        await _hmsSDK!.toggleMicMuteState();
        final isMuted = audioTrack.isMute;
        AppLogger.d(
          'Microphone ${isMuted ? 'muted' : 'unmuted'}',
          tag: 'VoiceCall',
        );
      }
    } catch (e) {
      AppLogger.e('Error toggling mute: $e', tag: 'VoiceCall');
    }
  }

  /// Dispose resources
  void dispose() {
    leaveCall();
    _hmsSDK?.destroy();
    _hmsSDK = null;
  }
}
