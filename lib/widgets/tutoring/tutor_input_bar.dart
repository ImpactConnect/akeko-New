import 'package:flutter/material.dart';

/**
 * TutorInputBar
 * Modular text and voice input bar for AI tutoring sessions.
 */
class TutorInputBar extends StatelessWidget {
  final TextEditingController controller;
  final VoidCallback onSend;
  final VoidCallback? onMicTap;
  final VoidCallback? onAttachmentTap;
  final bool isRecording;
  final bool isSending;
  final String hintText;

  const TutorInputBar({
    super.key,
    required this.controller,
    required this.onSend,
    this.onMicTap,
    this.onAttachmentTap,
    this.isRecording = false,
    this.isSending = false,
    this.hintText = 'Ask a question or explain a concept...',
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
        border: Border(
          top: BorderSide(
            color: isDark ? Colors.grey[800]! : Colors.grey[200]!,
            width: 1,
          ),
        ),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            if (onAttachmentTap != null)
              IconButton(
                icon: const Icon(Icons.attach_file, size: 22),
                color: Colors.grey[600],
                onPressed: isSending ? null : onAttachmentTap,
              ),
            Expanded(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF2C2C2E) : Colors.grey[100],
                  borderRadius: BorderRadius.circular(24),
                ),
                child: TextField(
                  controller: controller,
                  maxLines: 4,
                  minLines: 1,
                  textInputAction: TextInputAction.send,
                  onSubmitted: (_) {
                    if (!isSending) onSend();
                  },
                  decoration: InputDecoration(
                    hintText: hintText,
                    hintStyle: TextStyle(
                      fontSize: 14,
                      color: Colors.grey[500],
                    ),
                    border: InputBorder.none,
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(vertical: 10),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
            if (onMicTap != null)
              IconButton(
                icon: Icon(
                  isRecording ? Icons.mic : Icons.mic_none,
                  color: isRecording ? Colors.red : colorScheme.primary,
                ),
                onPressed: isSending ? null : onMicTap,
              ),
            IconButton(
              icon: isSending
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(Icons.send_rounded, color: colorScheme.primary),
              onPressed: isSending ? null : onSend,
            ),
          ],
        ),
      ),
    );
  }
}
