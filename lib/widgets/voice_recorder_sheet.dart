import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:path/path.dart' as p;
import 'dart:io';

class VoiceRecorderSheet extends StatefulWidget {
  final Function(String path) onSend;

  const VoiceRecorderSheet({super.key, required this.onSend});

  @override
  State<VoiceRecorderSheet> createState() => _VoiceRecorderSheetState();
}

class _VoiceRecorderSheetState extends State<VoiceRecorderSheet> {
  final AudioRecorder _audioRecorder = AudioRecorder();
  final AudioPlayer _audioPlayer = AudioPlayer();
  
  bool _isRecording = false;
  bool _isPaused = false;
  String? _recordedPath;
  Duration _recordDuration = Duration.zero;
  Timer? _timer;
  
  // Waveform data
  final List<double> _amplitudes = [];
  StreamSubscription<Amplitude>? _amplitudeSub;
  
  @override
  void initState() {
    super.initState();
    _startRecording();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _amplitudeSub?.cancel();
    _audioRecorder.dispose();
    _audioPlayer.dispose();
    super.dispose();
  }

  Future<void> _startRecording() async {
    try {
      if (await _audioRecorder.hasPermission()) {
        final tmpDir = await getTemporaryDirectory();
        final filePath = p.join(
          tmpDir.path,
          'voice_${DateTime.now().millisecondsSinceEpoch}.m4a',
        );

        // Start recording
        await _audioRecorder.start(
          const RecordConfig(
            encoder: AudioEncoder.aacLc,
            bitRate: 128000,
            sampleRate: 44100,
          ),
          path: filePath,
        );

        // Start amplitude stream for visualizer
        _amplitudeSub = _audioRecorder
            .onAmplitudeChanged(const Duration(milliseconds: 100))
            .listen((amp) {
          if (mounted) {
            setState(() {
              // Normalize amplitude (-160 to 0 dB) to 0.0 - 1.0 range
              // Typical noise floor is around -60dB to -80dB
              double normalized = (amp.current + 60) / 60;
              normalized = normalized.clamp(0.05, 1.0); // Minimum height 5%
              
              _amplitudes.add(normalized);
              if (_amplitudes.length > 30) {
                _amplitudes.removeAt(0);
              }
            });
          }
        });

        // specific for web, but good practice
        _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
          setState(() {
            _recordDuration = Duration(seconds: timer.tick);
          });
        });

        setState(() {
          _isRecording = true;
          _isPaused = false;
          _recordedPath = null;
        });
      } else {
        if (mounted) Navigator.pop(context);
      }
    } catch (e) {
      debugPrint('Error starting recording: $e');
    }
  }

  Future<void> _stopRecording() async {
    try {
      final path = await _audioRecorder.stop();
      _timer?.cancel();
      _amplitudeSub?.cancel();
      
      setState(() {
        _isRecording = false;
        _isPaused = false;
        _recordedPath = path;
      });
    } catch (e) {
      debugPrint('Error stopping recording: $e');
    }
  }

  Future<void> _deleteRecording() async {
    if (_isRecording) {
      await _audioRecorder.stop();
    }
    _timer?.cancel();
    _amplitudeSub?.cancel();
    if (_recordedPath != null) {
      final file = File(_recordedPath!);
      if (await file.exists()) {
        await file.delete();
      }
    }
    if (mounted) Navigator.pop(context);
  }

  Future<void> _playRecording() async {
    if (_recordedPath != null) {
      await _audioPlayer.setFilePath(_recordedPath!);
      await _audioPlayer.play();
    }
  }

  String _formatDuration(Duration d) {
    final minutes = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final seconds = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: theme.scaffoldBackgroundColor,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Header
          Text(
            _isRecording ? 'Recording Voice Note' : 'Preview Voice Note',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            _formatDuration(_recordDuration),
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.primary,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 32),
          
          // Waveform Visualizer
          SizedBox(
            height: 60,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: _isRecording 
                  ? _amplitudes.map((amp) => _buildWaveBar(amp, theme)).toList()
                  : [
                      // Static placeholder when not recording
                      Icon(Icons.graphic_eq, size: 48, color: theme.colorScheme.onSurfaceVariant),
                    ],
            ),
          ),
          
          const SizedBox(height: 32),
          
          // Controls
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              // Delete / Cancel
              IconButton(
                onPressed: _deleteRecording,
                icon: const Icon(Icons.delete_outline),
                color: theme.colorScheme.error,
                tooltip: 'Cancel',
              ),
              
              // Record / Stop / Play
              if (_isRecording)
                FloatingActionButton(
                  onPressed: _stopRecording,
                  backgroundColor: theme.colorScheme.error,
                  child: const Icon(Icons.stop, color: Colors.white),
                )
              else if (_recordedPath != null)
                IconButton(
                  onPressed: _playRecording,
                  icon: const Icon(Icons.play_circle_fill, size: 48),
                  color: theme.colorScheme.primary,
                ),
                
              // Send
              IconButton(
                onPressed: _recordedPath != null 
                    ? () {
                        widget.onSend(_recordedPath!);
                        Navigator.pop(context);
                      }
                    : null,
                icon: const Icon(Icons.send),
                color: theme.colorScheme.primary,
                tooltip: 'Send',
              ),
            ],
          ),
          const SizedBox(height: 16),
        ],
      ),
    );
  }
  
  Widget _buildWaveBar(double amplitude, ThemeData theme) {
    return Container(
      width: 6,
      margin: const EdgeInsets.symmetric(horizontal: 2),
      height: 60 * amplitude,
      decoration: BoxDecoration(
        color: theme.colorScheme.primary.withOpacity(0.6 + (amplitude * 0.4)),
        borderRadius: BorderRadius.circular(3),
      ),
    );
  }
}
