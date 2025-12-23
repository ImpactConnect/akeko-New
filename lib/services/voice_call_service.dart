import 'package:jitsi_meet_flutter_sdk/jitsi_meet_flutter_sdk.dart';

/// Voice Call Service using Jitsi Meet
/// Handles audio-only voice calls for mentorship sessions
class VoiceCallService {
  static final VoiceCallService _instance = VoiceCallService._internal();
  factory VoiceCallService() => _instance;
  VoiceCallService._internal();

  final JitsiMeet _jitsiMeet = JitsiMeet();
  
  bool _isInCall = false;
  String? _currentChannelName;
  
  // Callbacks for UI updates
  Function(bool connected)? onConnectionChanged;
  Function(int uid, bool joined)? onRemoteUserChanged;
  Function(int uid, int volume)? onAudioVolumeIndication;

  bool get isInCall => _isInCall;
  String? get currentChannelName => _currentChannelName;

  /// Initialize Jitsi (no initialization needed, but keeping for compatibility)
  Future<void> initialize() async {
    // Jitsi doesn't require explicit initialization
    print('Jitsi initialized (no-op)');
  }

  /// Join a voice channel (audio-only)
  Future<void> joinChannel(String channelName, {int uid = 0}) async {
    if (_isInCall) {
      throw Exception('Already in a call');
    }

    try {
      _currentChannelName = channelName;
      
      print('📞 Joining Jitsi meeting: $channelName');
      
      // Configure Jitsi for audio-only meeting
      var options = JitsiMeetConferenceOptions(
        serverURL: "https://meet.jit.si",
        room: channelName,
        configOverrides: {
          "startWithAudioMuted": false,  // Start with audio ON
          "startWithVideoMuted": true,  // Start with video OFF (audio-only)
          "requireDisplayName": false,
          "prejoinPageEnabled": false,  // Skip pre-join screen
          "enableLobbyChat": false,  // Disable lobby chat
          "enableNoisyMicDetection": false,  // Disable noisy mic detection
          "disableModeratorIndicator": true,  // No moderator needed
          "startSilent": false,  // Regular audio mode
          "openSharedDocumentOnJoin": false,  // No documents
          "p2p": {
            "enabled": true,  // Enable P2P for better audio
            "useStunTurn": true,
          },
          "toolbarButtons": [
            'microphone',  // Mute/unmute
            'hangup',  // End call
            'tileview',  // Speaker view
          ],
        },
        featureFlags: {
          "toolbox.alwaysVisible": true,
          "video-share.enabled": false,  // Disable video completely
          "audio-only.enabled": true,  // Enable audio-only mode
          "call-integration.enabled": true,  // Better call experience
          "pip.enabled": false,  // Disable picture-in-picture(video)
          "lobby-mode.enabled": false,  // DISABLE LOBBY/WAITING ROOM
          "security-options.enabled": false,  // Disable security options
          "invite.enabled": false,  // Disable invite button
          "authentication.enabled": false,  // No authentication required
          "prejoin.enabled": false,  // Skip pre-join completely
        },
        userInfo: JitsiMeetUserInfo(
          displayName: "User",  // Can be customized per user
          email: "",
        ),
      );

      // Set up listeners
      var listener = JitsiMeetEventListener(
        conferenceJoined: (url) {
          print('✅ Jitsi: Conference joined');
          _isInCall = true;
          onConnectionChanged?.call(true);
        },
        conferenceTerminated: (url, error) {
          print('❌ Jitsi: Conference terminated');
          _isInCall = false;
          _currentChannelName = null;
          onConnectionChanged?.call(false);
        },
        conferenceWillJoin: (url) {
          print('⏳ Jitsi: Conference will join');
        },
        participantJoined: (email, name, role, participantId) {
          print('👤 Jitsi: Participant joined - $name');
          // Notify remote user joined (using participantId hash as uid)
          onRemoteUserChanged?.call(participantId.hashCode, true);
        },
        participantLeft: (participantId) {
          print('👋 Jitsi: Participant left');
          onRemoteUserChanged?.call(participantId.hashCode, false);
        },
        audioMutedChanged: (muted) {
          print('🎤 Jitsi: Audio muted - $muted');
        },
        endpointTextMessageReceived: (senderId, message) {
          print('💬 Jitsi: Message received - $message');
        },
        readyToClose: () {
          print('🚪 Jitsi: Ready to close');
          _isInCall = false;
          _currentChannelName = null;
          onConnectionChanged?.call(false);
        },
      );

      await _jitsiMeet.join(options, listener);
      
      print('Jitsi meeting joined successfully');
    } catch (e) {
      print('❌ Failed to join Jitsi meeting: $e');
      _isInCall = false;
      _currentChannelName = null;
      rethrow;
    }
  }

  /// Leave the current channel
  Future<void> leaveChannel() async {
    if (!_isInCall) return;

    try {
      await _jitsiMeet.hangUp();
      print('Left Jitsi meeting');
      _isInCall = false;
      _currentChannelName = null;
    } catch (e) {
      print('Error leaving Jitsi meeting: $e');
    }
  }

  /// Toggle microphone mute
  Future<void> toggleMute() async {
    try {
      // Jitsi handles mute via UI button
      // This can be called programmatically if needed
      print('Toggle mute (handled by Jitsi UI)');
    } catch (e) {
      print('Error toggling mute: $e');
    }
  }

  /// Toggle speaker
  Future<void> toggleSpeaker(bool enabled) async {
    try {
      // Jitsi handles speaker via UI
      print('Toggle speaker: $enabled (handled by Jitsi UI)');
    } catch (e) {
      print('Error toggling speaker: $e');
    }
  }

  /// Dispose resources
  void dispose() {
    leaveChannel();
  }
}
