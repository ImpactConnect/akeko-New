import 'package:flutter/material.dart';
import 'dart:async';
import '../../services/voice_call_service.dart';
import '../../services/mentorship_session_service.dart';
import '../../models/mentorship_session.dart';

/// Voice Call Screen - Simplified for Jitsi
/// Jitsi handles its own UI, so this screen just initiates and monitors the call
class VoiceCallScreen extends StatefulWidget {
  final MentorshipSession session;
  final String otherUserName;
  final bool isMentor;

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
  
  bool _isConnecting = true;
  String _connectionStatus = 'Connecting...';

  @override
  void initState() {
    super.initState();
    _initializeCall();
  }

  Future<void> _initializeCall() async {
    try {
      setState(() => _connectionStatus = 'Initializing...');

      await _voiceService.initialize();

      // Set up callbacks
      _voiceService.onConnectionChanged = (connected) {
        if (!mounted) return;
       setState(() {
          _isConnecting = false;
          _connectionStatus = connected ? 'Connected' : 'Disconnected';
        });

        if (!connected) {
          // Call ended, go back
          Navigator.of(context).pop();
        }
      };

      // Join channel
      final channelName = 'session_${widget.session.id}';
      print('📞 Joining Jitsi channel: $channelName');
      setState(() => _connectionStatus = 'Joining call...');
      
      await _voiceService.joinChannel(channelName);

      // Update session status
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
          SnackBar(content: Text('Failed to join call: $e')),
        );
        Navigator.of(context).pop();
      }
    }
  }

  @override
  void dispose() {
    _voiceService.leaveChannel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Jitsi handles its own UI, so show minimal loading screen while connecting
    return Scaffold(
      backgroundColor: Colors.deepPurple,
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (_isConnecting) ...[
              const CircularProgressIndicator(color: Colors.white),
              const SizedBox(height: 24),
              Text(
                _connectionStatus,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Connecting to ${widget.otherUserName}...',
                style: TextStyle(
                  color: Colors.white.withOpacity(0.7),
                  fontSize: 14,
                ),
              ),
            ] else ...[
              const Icon(
                Icons.phone_callback,
                color: Colors.white,
                size: 64,
              ),
              const SizedBox(height: 16),
              Text(
                _connectionStatus,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
