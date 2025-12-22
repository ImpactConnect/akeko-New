import 'package:agora_rtc_engine/agora_rtc_engine.dart';
import 'package:permission_handler/permission_handler.dart';
import '../config/agora_config.dart';

class VoiceCallService {
  RtcEngine? _engine;
  bool _isInitialized = false;
  bool _isInCall = false;
  String? _currentChannelName;

  // Callback for connection state changes
  Function(bool connected)? onConnectionChanged;
  
  // Callback for remote user joined/left
  Function(int uid, bool joined)? onRemoteUserChanged;
  
  // Callback for audio volume
  Function(int uid, int volume)? onAudioVolumeIndication;

  bool get isInitialized => _isInitialized;
  bool get isInCall => _isInCall;
  String? get currentChannelName => _currentChannelName;

  /// Initialize Agora Engine
  Future<void> initialize() async {
    if (_isInitialized) return;

    try {
      // Request microphone permission
      final status = await Permission.microphone.request();
      if (!status.isGranted) {
        throw Exception('Microphone permission denied');
      }

      // Create RTC engine
      _engine = createAgoraRtcEngine();
      await _engine!.initialize(RtcEngineContext(
        appId: AgoraConfig.appId,
        channelProfile: ChannelProfileType.channelProfileCommunication,
      ));

      // Enable audio
      await _engine!.enableAudio();

      // Register event handlers
      _engine!.registerEventHandler(RtcEngineEventHandler(
        onJoinChannelSuccess: (RtcConnection connection, int elapsed) {
          print('Successfully joined channel: ${connection.channelId}');
          _isInCall = true;
          onConnectionChanged?.call(true);
        },
        onUserJoined: (RtcConnection connection, int remoteUid, int elapsed) {
          print('Remote user joined: $remoteUid');
          onRemoteUserChanged?.call(remoteUid, true);
        },
        onUserOffline: (RtcConnection connection, int remoteUid, UserOfflineReasonType reason) {
          print('Remote user left: $remoteUid');
          onRemoteUserChanged?.call(remoteUid, false);
        },
        onLeaveChannel: (RtcConnection connection, RtcStats stats) {
          print('Left channel');
          _isInCall = false;
          _currentChannelName = null;
          onConnectionChanged?.call(false);
        },
        onAudioVolumeIndication: (RtcConnection connection, List<AudioVolumeInfo> speakers, int speakerNumber, int totalVolume) {
          for (var speaker in speakers) {
            onAudioVolumeIndication?.call(speaker.uid ?? 0, speaker.volume ?? 0);
          }
        },
        onError: (ErrorCodeType err, String msg) {
          print('Agora Error: $err - $msg');
        },
      ));

      _isInitialized = true;
      print('Agora Engine initialized successfully');
    } catch (e) {
      print('Failed to initialize Agora: $e');
      rethrow;
    }
  }

  /// Join a voice channel
  Future<void> joinChannel(String channelName, {int uid = 0}) async {
    if (!_isInitialized) {
      await initialize();
    }

    if (_isInCall) {
      throw Exception('Already in a call');
    }

    try {
      _currentChannelName = channelName;

      await _engine!.joinChannel(
        token: AgoraConfig.token ?? '', // Empty string if no token (test mode)
        channelId: channelName,
        uid: uid,
        options: const ChannelMediaOptions(
          channelProfile: ChannelProfileType.channelProfileCommunication,
          clientRoleType: ClientRoleType.clientRoleBroadcaster,
          autoSubscribeAudio: true,
          publishMicrophoneTrack: true,
        ),
      );

      print('Joining channel: $channelName');
    } catch (e) {
      _currentChannelName = null;
      print('Failed to join channel: $e');
      rethrow;
    }
  }

  /// Leave the current voice channel
  Future<void> leaveChannel() async {
    if (!_isInCall || _engine == null) return;

    try {
      await _engine!.leaveChannel();
      _currentChannelName = null;
      _isInCall = false;
      print('Left channel');
    } catch (e) {
      print('Failed to leave channel: $e');
      rethrow;
    }
  }

  /// Mute/unmute local audio
  Future<void> muteLocalAudio(bool mute) async {
    if (_engine == null) return;
    await _engine!.muteLocalAudioStream(mute);
    print('Local audio ${mute ? 'muted' : 'unmuted'}');
  }

  /// Get current audio mute status
  Future<bool> isLocalAudioMuted() async {
    // Note: Agora SDK doesn't provide direct API to check mute status
    // You'll need to track this in your UI state
    return false;
  }

  /// Enable/disable speaker
  Future<void> setEnableSpeakerphone(bool enable) async {
    if (_engine == null) return;
    await _engine!.setEnableSpeakerphone(enable);
    print('Speakerphone ${enable ? 'enabled' : 'disabled'}');
  }

  /// Adjust recording volume
  Future<void> adjustRecordingVolume(int volume) async {
    if (_engine == null) return;
    // Volume range: 0-400, default 100
    await _engine!.adjustRecordingSignalVolume(volume);
  }

  /// Dispose and release resources
  Future<void> dispose() async {
    if (_engine != null) {
      await leaveChannel();
      await _engine!.release();
      _engine = null;
      _isInitialized = false;
      print('Agora Engine disposed');
    }
  }
}
