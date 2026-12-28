import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/**
 * TutorMessageBubble
 * Modular component for rendering AI Tutor and Student chat messages.
 */
class TutorMessageBubble extends StatelessWidget {
  final bool isUser;
  final String content;
  final DateTime? timestamp;
  final VoidCallback? onCopy;
  final VoidCallback? onSpeak;
  final bool isPlayingAudio;
  final VoidCallback? onExplainLike10;

  const TutorMessageBubble({
    super.key,
    required this.isUser,
    required this.content,
    this.timestamp,
    this.onCopy,
    this.onSpeak,
    this.isPlayingAudio = false,
    this.onExplainLike10,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    final bubbleBg = isUser
        ? colorScheme.primary
        : (isDark ? const Color(0xFF2C2C2E) : Colors.white);

    final textColor = isUser
        ? Colors.white
        : (isDark ? Colors.white : Colors.black87);

    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 6, horizontal: 12),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.of(context).size.width * 0.82,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: bubbleBg,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(16),
            topRight: const Radius.circular(16),
            bottomLeft: Radius.circular(isUser ? 16 : 4),
            bottomRight: Radius.circular(isUser ? 4 : 16),
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.04),
              blurRadius: 4,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SelectableText(
              content,
              style: TextStyle(
                fontSize: 14.5,
                color: textColor,
                height: 1.4,
              ),
            ),
            if (!isUser) ...[
              const SizedBox(height: 8),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (onSpeak != null)
                    InkWell(
                      onTap: onSpeak,
                      borderRadius: BorderRadius.circular(12),
                      child: Padding(
                        padding: const EdgeInsets.all(4),
                        child: Icon(
                          isPlayingAudio ? Icons.stop_circle : Icons.volume_up_outlined,
                          size: 18,
                          color: isPlayingAudio ? colorScheme.primary : Colors.grey,
                        ),
                      ),
                    ),
                  if (onExplainLike10 != null) ...[
                    const SizedBox(width: 8),
                    InkWell(
                      onTap: onExplainLike10,
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: colorScheme.primary.withOpacity(0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'Explain Like I\'m 10',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: colorScheme.primary,
                          ),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(width: 8),
                  InkWell(
                    onTap: () {
                      if (onCopy != null) {
                        onCopy!();
                      } else {
                        Clipboard.setData(ClipboardData(text: content));
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Copied to clipboard'), duration: Duration(seconds: 1)),
                        );
                      }
                    },
                    borderRadius: BorderRadius.circular(12),
                    child: const Padding(
                      padding: EdgeInsets.all(4),
                      child: Icon(Icons.copy_outlined, size: 16, color: Colors.grey),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
