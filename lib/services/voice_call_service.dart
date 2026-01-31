import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:hmssdk_flutter/hmssdk_flutter.dart';
import '../config/hms_config.dart';

/// Voice Call Service using 100ms
/// Handles audio-only voice calls for mentorship sessions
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
      print('100ms SDK initialized');
    } catch (e) {
      print('Failed to initialize 100ms: $e');
      rethrow;
    }
  }

  /// Create a room in 100ms (or get existing room ID)
  Future<String> _createOrGetRoom(String sessionId) async {
    try {
      final response = await http.post(
        Uri.parse('https://api.100ms.live/v2/rooms'),
        headers: {
          'Authorization': 'Bearer ${HmsConfig.managementToken}',
          'Content-Type': 'application/json',
        },
        body: jsonEncode({
          'name': 'session_$sessionId',
          'description': 'Mentorship session audio call',
          'template_id': HmsConfig.templateId, // Use template with speaker role
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return data['id'] as String;
      } else if (response.statusCode == 409) {
        // Room already exists, get its ID
        return await _getRoomId(sessionId);
      } else {
        print('Room creation failed: ${response.statusCode} - ${response.body}');
        throw Exception('Failed to create room: ${response.statusCode}');
      }
    } catch (e) {
      print('Error creating room: $e');
      rethrow;
    }
  }

  /// Get existing room ID by name
  Future<String> _getRoomId(String sessionId) async {
    try {
      final response = await http.get(
        Uri.parse('https://api.100ms.live/v2/rooms?name=session_$sessionId'),
        headers: {
          'Authorization': 'Bearer ${HmsConfig.managementToken}',
        },
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final rooms = data['data'] as List;
        if (rooms.isNotEmpty) {
          return rooms[0]['id'] as String;
        }
      }
      throw Exception('Room not found');
    } catch (e) {
      print('Error getting room: $e');
      rethrow;
    }
  }

  /// Get auth token from 100ms for joining a room
  Future<String> _getAuthToken({
    required String roomId,
    required String userId,
    required String userName,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('https://api.100ms.live/v2/auth-tokens'),
        headers: {
          'Authorization': 'Bearer ${HmsConfig.managementToken}',
          'Content-Type': 'application/json',
        },
        body: jsonEncode({
          'room_id': roomId,
          'user_id': userId,
          'role': 'speaker', // Changed from 'guest' to 'speaker' (default role)
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return data['token'] as String;
      } else {
        print('Token generation failed: ${response.statusCode} - ${response.body}');
        throw Exception('Failed to get auth token: ${response.statusCode}');
      }
    } catch (e) {
      print('Error getting auth token: $e');
      rethrow;
    }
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
      print('📞 Joining 100ms call for session: $sessionId');

      // Step 1: Create or get room
      print('Creating/getting room...');
      final roomId = await _createOrGetRoom(sessionId);
      print('✅ Room ID: $roomId');

      // Step 2: Get authentication token
      print('Getting auth token...');
      final token = await _getAuthToken(
        roomId: roomId,
        userId: userId,
        userName: userName,
      );
      print('✅ Got auth token');

      // Step 3: Join the room
      print('Joining room...');
      final config = HMSConfig(
        authToken: token,
        userName: userName,
      );

      await _hmsSDK!.join(config: config);
      _isInCall = true;
      onConnectionChanged?.call(true);
      
      print('✅ Successfully joined call');
      return roomId;
    } catch (e) {
      print('❌ Failed to join call: $e');
      _isInCall = false;
      rethrow;
    }
  }

  /// Leave the current call
  Future<void> leaveCall() async {
    if (!_isInCall || _hmsSDK == null) return;

    try {
      await _hmsSDK!.leave();
      print('Left 100ms call');
      _isInCall = false;
      onConnectionChanged?.call(false);
    } catch (e) {
      print('Error leaving call: $e');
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
        print('🎤 Microphone ${isMuted ? 'muted' : 'unmuted'}');
      }
    } catch (e) {
      print('Error toggling mute: $e');
    }
  }

  /// Dispose resources
  void dispose() {
    leaveCall();
    _hmsSDK?.destroy();
    _hmsSDK = null;
  }
}
