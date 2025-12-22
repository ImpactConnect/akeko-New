import 'package:flutter/material.dart';
import 'dart:async';
import '../../services/voice_call_service.dart';
import '../../services/mentorship_session_service.dart';
import '../../models/mentorship_session.dart';

class VoiceCallScreen extends StatefulWidget {
  final MentorshipSession session;
  final String otherUserName; // Mentor or student name
  final bool isMentor; // True if current user is the mentor

  const VoiceCallScreen({
    super.key,
    required this.session,
    required this.otherUserName,
    required this.isMentor,
  });

  @override
  State<VoiceCallScreen> createState() => _VoiceCallScreenState();
}

class _VoiceCallScreenState extends State<VoiceCallScreen> {
  final VoiceCallService _voiceService = VoiceCallService();
  final MentorshipSessionService _sessionService = MentorshipSessionService();
  
  bool _isMuted = false;
  bool _isSpeakerOn = true;
  bool _isConnecting = true;
  bool _remoteUserJoined = false;
  Timer? _durationTimer;
  int _callDurationSeconds = 0;
  String _connectionStatus = 'Connecting...';

  @override
  void initState() {
    super.initState();
    _initializeCall();
  }

  Future<void> _initializeCall() async {
    try {
      setState(() => _connectionStatus = 'Initializing...');

      // Initialize voice service
      await _voiceService.initialize();

      // Set up callbacks
      _voiceService.onConnectionChanged = (connected) {
        if (connected && mounted) {
          setState(() {
            _isConnecting = false;
            _connectionStatus = _remoteUserJoined ? 'Connected' : 'Waiting for other person...';
          });
          _startDurationTimer();
        }
      };

      _voiceService.onRemoteUserChanged = (uid, joined) {
        if (mounted) {
          setState(() {
            _remoteUserJoined = joined;
            _connectionStatus = joined ? 'Connected' : 'Call ended by other person';
          });
          
          if (!joined && _callDurationSeconds > 0) {
            // Other user left, end call
            _endCall();
          }
        }
      };

      // Join channel
      final channelName = 'session_${widget.session.id}';
      setState(() => _connectionStatus = 'Joining call...');
      
      await _voiceService.joinChannel(channelName);

      // Update session status in Firestore
      await _sessionService.startCall(
        sessionId: widget.session.id,
        callId: channelName,
      );

    } catch (e) {
      if (mounted) {
        setState(() {
          _connectionStatus = 'Failed to connect';
          _isConnecting = false;
        });
        
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to start call: $e')),
        );
        
        Navigator.pop(context);
      }
    }
  }

  void _startDurationTimer() {
    _durationTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (mounted) {
        setState(() => _callDurationSeconds++);
      }
    });
  }

  String _formatDuration(int seconds) {
    final minutes = seconds ~/ 60;
    final secs = seconds % 60;
    return '${minutes.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  Future<void> _toggleMute() async {
    setState(() => _isMuted = !_isMuted);
    await _voiceService.muteLocalAudio(_isMuted);
  }

  Future<void> _toggleSpeaker() async {
    setState(() => _isSpeakerOn = !_isSpeakerOn);
    await _voiceService.setEnableSpeakerphone(_isSpeakerOn);
  }

  Future<void> _endCall() async {
    _durationTimer?.cancel();

    try {
      // Leave channel
      await _voiceService.leaveChannel();

      // Update session
      await _sessionService.endCall(widget.session.id);

      if (mounted) {
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error ending call: $e')),
        );
      }
    }
  }

  @override
  void dispose() {
    _durationTimer?.cancel();
    _voiceService.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return WillPopScope(
      onWillPop: () async {
        // Prevent back button, must use end call button
        return false;
      },
      child: Scaffold(
        backgroundColor: Colors.deepPurple.shade900,
        body: SafeArea(
          child: Column(
            children: [
              // Header
              Padding(
                padding: const EdgeInsets.all(24.0),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      widget.session.goal.isNotEmpty ? widget.session.goal : 'Mentorship Session',
                      style: const TextStyle(
                        color: Colors.white70,
                        fontSize: 14,
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: _isConnecting 
                            ? Colors.orange.shade700 
                            : _remoteUserJoined 
                                ? Colors.green.shade700 
                                : Colors.red.shade700,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        _connectionStatus,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const Spacer(),

              // User Avatar & Name
              Column(
                children: [
                  Container(
                    width: 120,
                    height: 120,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.deepPurple.shade300,
                      border: Border.all(
                        color: _remoteUserJoined ? Colors.green : Colors.white24,
                        width: 4,
                      ),
                    ),
                    child: Center(
                      child: Text(
                        widget.otherUserName.isNotEmpty 
                            ? widget.otherUserName[0].toUpperCase() 
                            : '?',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 48,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    widget.otherUserName,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 24,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    widget.isMentor ? 'Student' : 'Mentor',
                    style: TextStyle(
                      color: Colors.white70,
                      fontSize: 16,
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 32),

              // Call Duration
              Text(
                _formatDuration(_callDurationSeconds),
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 32,
                  fontWeight: FontWeight.w300,
                  letterSpacing: 2,
                ),
              ),

              const Spacer(),

              // Control Buttons
              Padding(
                padding: const EdgeInsets.all(32.0),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    // Mute Button
                    _buildControlButton(
                      icon: _isMuted ? Icons.mic_off : Icons.mic,
                      label: _isMuted ? 'Unmute' : 'Mute',
                      onTap: _toggleMute,
                      backgroundColor: _isMuted ? Colors.red.shade700 : Colors.white24,
                    ),

                    // End Call Button
                    _buildControlButton(
                      icon: Icons.call_end,
                      label: 'End Call',
                      onTap: _endCall,
                      backgroundColor: Colors.red,
                      isLarge: true,
                    ),

                    // Speaker Button
                    _buildControlButton(
                      icon: _isSpeakerOn ? Icons.volume_up : Icons.volume_off,
                      label: _isSpeakerOn ? 'Speaker' : 'Earpiece',
                      onTap: _toggleSpeaker,
                      backgroundColor: _isSpeakerOn ? Colors.white24 : Colors.grey.shade700,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildControlButton({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
    required Color backgroundColor,
    bool isLarge = false,
  }) {
    final size = isLarge ? 72.0 : 60.0;
    final iconSize = isLarge ? 36.0 : 28.0;

    return Column(
      children: [
        InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(size / 2),
          child: Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              color: backgroundColor,
              shape: BoxShape.circle,
            ),
            child: Icon(
              icon,
              color: Colors.white,
              size: iconSize,
            ),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          label,
          style: const TextStyle(
            color: Colors.white70,
            fontSize: 12,
          ),
        ),
      ],
    );
  }
}
