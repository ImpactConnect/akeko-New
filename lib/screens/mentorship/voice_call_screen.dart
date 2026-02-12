import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:hmssdk_flutter/hmssdk_flutter.dart';
import '../../models/mentorship_session.dart';
import '../../services/voice_call_service.dart';
import '../../services/mentorship_session_service.dart';
import '../../widgets/feedback_dialog.dart';

class VoiceCallScreen extends StatefulWidget {
  final MentorshipSession session;
  final String? otherUserName;
  final bool? isMentor;

  const VoiceCallScreen({
    super.key,
    required this.session,
    this.otherUserName,
    this.isMentor,
  });

  @override
  State<VoiceCallScreen> createState() => _VoiceCallScreenState();
}

class _VoiceCallScreenState extends State<VoiceCallScreen>
    implements HMSUpdateListener, HMSActionResultListener {
  final VoiceCallService _voiceService = VoiceCallService();
  final MentorshipSessionService _sessionService = MentorshipSessionService();
  HMSSDK? _hmsSDK;

  bool _isConnected = false;
  bool _isMuted = false;
  bool _isLoading = true;
  List<HMSPeer> _remotePeers = [];
  HMSPeer? _localPeer;

  @override
  void initState() {
    super.initState();
    _initializeCall();
  }

  Future<void> _initializeCall() async {
    try {
      final currentUser = FirebaseAuth.instance.currentUser;
      if (currentUser == null) {
        throw Exception('User not logged in');
      }

      // Initialize HMS SDK
      _hmsSDK = HMSSDK();
      await _hmsSDK!.build();

      // Add listeners
      _hmsSDK!.addUpdateListener(listener: this);

      // Join the call
      final sessionId = widget.session.id;
      final userId = currentUser.uid;
      final userName = currentUser.displayName ?? 'User';

      final roomId = await _voiceService.joinCall(
        sessionId: sessionId,
        userId: userId,
        userName: userName,
      );

      // Update session status if starting the call
      if (widget.session.callId == null || widget.session.callId!.isEmpty) {
        await _sessionService.startCall(
          sessionId: sessionId,
          callId: roomId,
          startedBy: userId,
        );
      }

      if (mounted) {
        setState(() {
          _isLoading = false;
          _isConnected = true;
        });
      }
    } catch (e) {
      print('Error initializing call: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to connect: $e')));
        Navigator.of(context).pop();
      }
    }
  }

  void _toggleMute() async {
    await _voiceService.toggleMute();
    setState(() {
      _isMuted = !_isMuted;
    });
  }

  void _endCall() async {
    await _hmsSDK?.leave();
    await _voiceService.leaveCall();
    if (mounted) {
      Navigator.of(context).pop();

      // Trigger feedback after a short delay
      await Future.delayed(const Duration(milliseconds: 500));
      if (mounted) {
        FeedbackDialog.showIfEligible(
          context,
          feature: 'mentorship',
          title: 'How was the call?',
        );
      }
    }
  }

  @override
  void dispose() {
    _hmsSDK?.removeUpdateListener(listener: this);
    _hmsSDK?.destroy();
    _voiceService.dispose();
    super.dispose();
  }

  // HMS Update Listener Methods
  @override
  void onJoin({required HMSRoom room}) {
    print('Joined room: ${room.name}');
    setState(() {
      _isConnected = true;
      _isLoading = false;
    });
  }

  @override
  void onPeerUpdate({required HMSPeer peer, required HMSPeerUpdate update}) {
    print('Peer update: ${peer.name} - $update');
    if (update == HMSPeerUpdate.peerJoined) {
      setState(() {
        _remotePeers.add(peer);
      });
    } else if (update == HMSPeerUpdate.peerLeft) {
      setState(() {
        _remotePeers.removeWhere((p) => p.peerId == peer.peerId);
      });
    }
  }

  @override
  void onRoomUpdate({required HMSRoom room, required HMSRoomUpdate update}) {
    print('Room update: $update');
  }

  @override
  void onTrackUpdate({
    required HMSTrack track,
    required HMSTrackUpdate trackUpdate,
    required HMSPeer peer,
  }) {
    print('Track update: ${track.kind} - $trackUpdate');
  }

  @override
  void onHMSError({required HMSException error}) {
    print('HMS Error: ${error.message}');
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text('Call error: ${error.message}')));
  }

  @override
  void onMessage({required HMSMessage message}) {}

  @override
  void onRoleChangeRequest({required HMSRoleChangeRequest roleChangeRequest}) {}

  @override
  void onUpdateSpeakers({required List<HMSSpeaker> updateSpeakers}) {}

  @override
  void onReconnecting() {
    print('Reconnecting...');
  }

  @override
  void onReconnected() {
    print('Reconnected');
  }

  @override
  void onChangeTrackStateRequest({
    required HMSTrackChangeRequest hmsTrackChangeRequest,
  }) {}

  @override
  void onRemovedFromRoom({
    required HMSPeerRemovedFromPeer hmsPeerRemovedFromPeer,
  }) {
    Navigator.of(context).pop();
  }

  @override
  void onAudioDeviceChanged({
    HMSAudioDevice? currentAudioDevice,
    List<HMSAudioDevice>? availableAudioDevice,
  }) {}

  // Action Result Listener
  @override
  void onSuccess({
    required HMSActionResultListenerMethod methodType,
    Map<String, dynamic>? arguments,
  }) {
    print('Action success: $methodType');
  }

  @override
  void onException({
    required HMSActionResultListenerMethod methodType,
    Map<String, dynamic>? arguments,
    required HMSException hmsException,
  }) {
    print('Action exception: $methodType - ${hmsException.message}');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF1A1A2E),
      appBar: AppBar(
        title: const Text('Audio Call'),
        backgroundColor: const Color(0xFF16213E),
        elevation: 0,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Colors.white))
          : SafeArea(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  // Status section
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        // Avatar
                        Container(
                          width: 120,
                          height: 120,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: Colors.purple.shade300,
                          ),
                          child: const Icon(
                            Icons.person,
                            size: 60,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 24),

                        // Connection status
                        Text(
                          _isConnected ? 'Connected' : 'Connecting...',
                          style: const TextStyle(
                            fontSize: 24,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 8),

                        // Remote user status
                        Text(
                          _remotePeers.isEmpty
                              ? 'Waiting for other participant...'
                              : '${_remotePeers.length} participant(s) connected',
                          style: TextStyle(
                            fontSize: 16,
                            color: Colors.grey.shade400,
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Call controls
                  Padding(
                    padding: const EdgeInsets.all(32.0),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                      children: [
                        // Mute button
                        _buildControlButton(
                          icon: _isMuted ? Icons.mic_off : Icons.mic,
                          label: _isMuted ? 'Unmute' : 'Mute',
                          onPressed: _toggleMute,
                          backgroundColor: _isMuted
                              ? Colors.red.shade600
                              : Colors.grey.shade800,
                        ),

                        // End call button
                        _buildControlButton(
                          icon: Icons.call_end,
                          label: 'End Call',
                          onPressed: _endCall,
                          backgroundColor: Colors.red.shade600,
                          isLarge: true,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
    );
  }

  Widget _buildControlButton({
    required IconData icon,
    required String label,
    required VoidCallback onPressed,
    required Color backgroundColor,
    bool isLarge = false,
  }) {
    final size = isLarge ? 70.0 : 60.0;
    final iconSize = isLarge ? 32.0 : 24.0;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        GestureDetector(
          onTap: onPressed,
          child: Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: backgroundColor,
            ),
            child: Icon(icon, size: iconSize, color: Colors.white),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          label,
          style: const TextStyle(fontSize: 14, color: Colors.white70),
        ),
      ],
    );
  }

  // Required HMS listener methods
  @override
  void onSessionStoreAvailable({HMSSessionStore? hmsSessionStore}) {}

  @override
  void onLocalAudioStats({
    required HMSLocalAudioStats hmsLocalAudioStats,
    required HMSLocalAudioTrack track,
    required HMSPeer peer,
  }) {}

  @override
  void onLocalVideoStats({
    required List<HMSLocalVideoStats> hmsLocalVideoStats,
    required HMSLocalVideoTrack track,
    required HMSPeer peer,
  }) {}

  @override
  void onPeerListUpdate({
    required List<HMSPeer> addedPeers,
    required List<HMSPeer> removedPeers,
  }) {}

  @override
  void onRemoteAudioStats({
    required HMSRemoteAudioStats hmsRemoteAudioStats,
    required HMSRemoteAudioTrack track,
    required HMSPeer peer,
  }) {}

  @override
  void onRemoteVideoStats({
    required HMSRemoteVideoStats hmsRemoteVideoStats,
    required HMSRemoteVideoTrack track,
    required HMSPeer peer,
  }) {}

  @override
  void onRtcStats({required HMSRTCStatsReport hmsrtcStatsReport}) {}
}
