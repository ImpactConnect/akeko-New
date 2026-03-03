import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';

import '../../services/ai_career_service.dart';

class CareerChatScreen extends StatefulWidget {
  final String chatId;
  final String reportId;
  final String careerTitle;
  final String? type;
  final String? assessmentId;
  const CareerChatScreen({
    super.key,
    required this.chatId,
    required this.reportId,
    required this.careerTitle,
    this.type,
    this.assessmentId,
  });

  @override
  State<CareerChatScreen> createState() => _CareerChatScreenState();
}

class _CareerChatScreenState extends State<CareerChatScreen> {
  final TextEditingController _ctrl = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          'Ask AI — ${widget.careerTitle}',
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: Column(
        children: [
          Expanded(child: _messagesList()),
          _inputBar(context),
        ],
      ),
    );
  }

  Widget _messagesList() {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return const SizedBox.shrink();
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: AICareerService().messagesStream(uid, widget.chatId),
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final arr = List<Map<String, dynamic>>.from(
          (snap.data?.data()?['messages'] as List? ?? const []).map(
            (e) => Map<String, dynamic>.from(e as Map),
          ),
        );
        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: arr.length,
          itemBuilder: (context, i) {
            final data = arr[i];
            final role = (data['role'] ?? 'assistant') as String;
            final content = (data['content'] ?? '') as String;
            final isUser = role == 'user';
            final theme = Theme.of(context);
            final bubbleColor = isUser
                ? theme.colorScheme.primaryContainer
                : theme.colorScheme.surfaceVariant;
            final radius = BorderRadius.only(
              topLeft: const Radius.circular(14),
              topRight: const Radius.circular(14),
              bottomLeft: Radius.circular(isUser ? 14 : 4),
              bottomRight: Radius.circular(isUser ? 4 : 14),
            );
            return Align(
              alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
              child: Container(
                margin: EdgeInsets.only(
                  bottom: 10,
                  left: isUser ? 64 : 0,
                  right: isUser ? 0 : 64,
                ),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                constraints: const BoxConstraints(maxWidth: 560),
                decoration: BoxDecoration(
                  color: bubbleColor,
                  borderRadius: radius,
                ),
                child: MarkdownBody(
                  data: content,
                  styleSheet: MarkdownStyleSheet(
                    p: TextStyle(
                      color: isUser
                          ? theme.colorScheme.onPrimaryContainer
                          : theme.colorScheme.onSurfaceVariant,
                    ),
                    strong: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: isUser
                          ? theme.colorScheme.onPrimaryContainer
                          : theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  Widget _inputBar(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _ctrl,
                minLines: 1,
                maxLines: 5,
                decoration: const InputDecoration(hintText: 'Ask a question…'),
              ),
            ),
            const SizedBox(width: 8),
            ElevatedButton.icon(
              onPressed: _sending ? null : _send,
              icon: _sending
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.send_outlined),
              label: Text(_sending ? 'Sending' : 'Send'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty) return;

    // Optimistic update: Clear input immediately
    _ctrl.clear();
    setState(() => _sending = true);

    try {
      final uid = FirebaseAuth.instance.currentUser!.uid;

      // The service now handles the local write (optimistic) + backend call
      await AICareerService().sendChatMessage(
        uid: uid,
        chatId: widget.chatId,
        reportId: widget.reportId,
        message: text,
        type: widget.type,
        assessmentId: widget.assessmentId,
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Failed to send message'),
            action: SnackBarAction(
              label: 'Retry',
              onPressed: () {
                _ctrl.text = text; // Restore text on failure
                _send();
              },
            ),
            duration: const Duration(seconds: 4),
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _sending = false);
      }
    }
  }
}
