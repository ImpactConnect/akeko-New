import 'package:flutter/material.dart';

/**
 * ExamTimerBar
 * Countdown timer widget for timed exam prep sessions.
 * Displays formatted mm:ss / hh:mm:ss with an active progress bar
 * and color shift as time runs low.
 */
class ExamTimerBar extends StatelessWidget {
  final int remainingSeconds;
  final int totalSeconds;
  final bool isPaused;

  const ExamTimerBar({
    super.key,
    required this.remainingSeconds,
    required this.totalSeconds,
    this.isPaused = false,
  });

  String _formatTime(int totalSecs) {
    if (totalSecs <= 0) return '00:00';
    final hours = totalSecs ~/ 3600;
    final mins = (totalSecs % 3600) ~/ 60;
    final secs = totalSecs % 60;

    if (hours > 0) {
      return '${hours.toString().padLeft(2, '0')}:${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
    }
    return '${mins.toString().padLeft(2, '0')}:${secs.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final fraction = totalSeconds > 0
        ? (remainingSeconds / totalSeconds).clamp(0.0, 1.0)
        : 0.0;

    final isLowTime = remainingSeconds <= 300; // Under 5 minutes
    final isCriticalTime = remainingSeconds <= 60; // Under 1 minute

    final timerColor = isCriticalTime
        ? Colors.red
        : (isLowTime ? Color(0xFF005A9C)! : Theme.of(context).colorScheme.primary);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: timerColor.withOpacity(0.08),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: timerColor.withOpacity(0.3),
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  Icon(
                    isPaused ? Icons.pause_circle_outline : Icons.timer_outlined,
                    size: 16,
                    color: timerColor,
                  ),
                  const SizedBox(width: 6),
                  Text(
                    isPaused ? 'Paused' : 'Time Remaining',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: timerColor,
                    ),
                  ),
                ],
              ),
              Text(
                _formatTime(remainingSeconds),
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.bold,
                  fontFamily: 'monospace',
                  color: timerColor,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: fraction,
              backgroundColor: timerColor.withOpacity(0.15),
              valueColor: AlwaysStoppedAnimation<Color>(timerColor),
              minHeight: 4,
            ),
          ),
        ],
      ),
    );
  }
}
