import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../models/resume_message.dart';
import '../../services/resume_service.dart';
import '../../utils/network_utils.dart';

class ResumeChatPage extends StatefulWidget {
  final String resumeId;
  const ResumeChatPage({super.key, required this.resumeId});

  @override
  State<ResumeChatPage> createState() => _ResumeChatPageState();
}

class _ResumeChatPageState extends State<ResumeChatPage> {
  final TextEditingController _ctrl = TextEditingController();
  bool _sending = false;
  bool _initialized = false;

  @override
  void initState() {
    super.initState();
    _initializeChat();
  }

  Future<void> _initializeChat() async {
    if (_initialized) return;
    _initialized = true;

    // Check if chat already has messages
    try {
      final db = FirebaseFirestore.instance;
      final existingMessages = await db
          .collection('resumes')
          .doc(widget.resumeId)
          .collection('audit_chat')
          .limit(1)
          .get();

      // Only send init if no messages exist
      if (existingMessages.docs.isEmpty) {
        await ResumeService().initializeResumeChat(widget.resumeId);
      }
    } catch (e) {
      debugPrint('Failed to initialize chat: $e');
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Resume Assistant'),
        backgroundColor: Theme.of(context).colorScheme.inversePrimary,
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
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: ResumeService().messagesStream(widget.resumeId),
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final docs = snap.data?.docs ?? [];
        if (docs.isEmpty) {
          return Column(
            children: [
              Expanded(
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24.0),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        SizedBox(
                          width: 64,
                          height: 64,
                          child: CircularProgressIndicator(
                            strokeWidth: 3,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                        const SizedBox(height: 24),
                        Text(
                          'Analyzing your resume...',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(
                                color: Colors.grey[700],
                                fontWeight: FontWeight.w500,
                              ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Please wait while we prepare your sections',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(color: Colors.grey[500]),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.all(16),
          itemCount: docs.length,
          itemBuilder: (context, i) {
            final message = ResumeMessage.fromFirestore(docs[i].data());
            return _buildMessage(message);
          },
        );
      },
    );
  }

  Widget _buildMessage(ResumeMessage msg) {
    final isUser = msg.role == 'user';

    // Handle different message types
    if (!isUser) {
      switch (msg.type) {
        case 'section_list':
          return _buildSectionListMessage(msg);
        case 'section_content':
          return _buildSectionContentMessage(msg);
        case 'audit_report':
          return _buildAuditReportMessage(msg);
        default:
          return _buildTextMessage(msg, isUser);
      }
    }

    return _buildTextMessage(msg, isUser);
  }

  Widget _buildTextMessage(ResumeMessage msg, bool isUser) {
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
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        constraints: const BoxConstraints(maxWidth: 560),
        decoration: BoxDecoration(color: bubbleColor, borderRadius: radius),
        child: Text(msg.content),
      ),
    );
  }

  Widget _buildSectionListMessage(ResumeMessage msg) {
    final sections =
        (msg.metadata?['sections'] as List?)?.cast<Map<String, dynamic>>() ??
        [];

    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 16, right: 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Message text
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceVariant,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                msg.content,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            const SizedBox(height: 12),

            // Section chips
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: sections.map((section) {
                final icon = section['icon'] as String? ?? '📄';
                final label = section['label'] as String? ?? '';
                final sectionId = section['id'] as String? ?? '';

                return ActionChip(
                  avatar: Text(icon, style: const TextStyle(fontSize: 18)),
                  label: Text(label),
                  onPressed: () => _handleSectionTap(sectionId),
                  backgroundColor: Theme.of(
                    context,
                  ).colorScheme.secondaryContainer,
                );
              }).toList(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAuditReportMessage(ResumeMessage msg) {
    final score = msg.metadata?['score'] as int? ?? 0;
    final findings =
        (msg.metadata?['findings'] as List?)?.cast<Map<String, dynamic>>() ??
        [];

    Color scoreColor = Colors.red;
    if (score >= 80)
      scoreColor = Colors.green;
    else if (score >= 50)
      scoreColor = Colors.orange;

    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 16, right: 32),
        width: double.infinity,
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: Theme.of(context).colorScheme.outlineVariant,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.05),
              blurRadius: 10,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          children: [
            // Score Header
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: scoreColor.withOpacity(0.1),
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(16),
                ),
              ),
              child: Row(
                children: [
                  Stack(
                    alignment: Alignment.center,
                    children: [
                      SizedBox(
                        width: 60,
                        height: 60,
                        child: CircularProgressIndicator(
                          value: score / 100,
                          strokeWidth: 6,
                          backgroundColor: scoreColor.withOpacity(0.2),
                          valueColor: AlwaysStoppedAnimation<Color>(scoreColor),
                        ),
                      ),
                      Text(
                        '$score',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                          color: scoreColor,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Resume Audit Score',
                          style: Theme.of(context).textTheme.labelMedium,
                        ),
                        Text(
                          score >= 80
                              ? 'Excellent'
                              : (score >= 50
                                    ? 'Needs Improvement'
                                    : 'Critical Issues'),
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(
                                fontWeight: FontWeight.bold,
                                color: scoreColor,
                              ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Findings List
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              itemCount: findings.length,
              separatorBuilder: (_, __) => const Divider(height: 24),
              itemBuilder: (context, i) {
                final finding = findings[i];
                final icon = finding['icon'] as String? ?? 'ℹ️';
                final title = finding['title'] as String? ?? 'Finding';
                final description = finding['description'] as String? ?? '';
                final action = finding['action'] as Map<String, dynamic>?;

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(icon, style: const TextStyle(fontSize: 20)),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                title,
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                description,
                                style: Theme.of(context).textTheme.bodyMedium
                                    ?.copyWith(color: Colors.grey[700]),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    if (action != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 12, left: 32),
                        child: FilledButton.icon(
                          onPressed: _sending
                              ? null
                              : () => _handleAction(action['id'], '', ''),
                          icon: const Icon(Icons.auto_fix_high, size: 16),
                          label: Text(action['label']),
                          style: FilledButton.styleFrom(
                            backgroundColor: Theme.of(
                              context,
                            ).colorScheme.primary.withOpacity(0.1),
                            foregroundColor: Theme.of(
                              context,
                            ).colorScheme.primary,
                            visualDensity: VisualDensity.compact,
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionContentMessage(ResumeMessage msg) {
    final sectionId = msg.metadata?['section'] as String? ?? '';
    final buttons =
        (msg.metadata?['buttons'] as List?)?.cast<Map<String, dynamic>>() ?? [];

    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 16, right: 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Section content box
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                border: Border.all(
                  color: Theme.of(context).colorScheme.outline,
                ),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    msg.metadata?['section_title'] as String? ?? 'Content',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  const Divider(),
                  Text(msg.content, style: const TextStyle(height: 1.5)),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Action buttons
            Row(
              children: buttons.map((btn) {
                final label = btn['label'] as String? ?? '';
                final action = btn['action'] as String? ?? '';
                final isEdit = action == 'edit_manual';

                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ElevatedButton.icon(
                    onPressed: _sending
                        ? null
                        : () => _handleAction(action, sectionId, msg.content),
                    icon: Icon(isEdit ? Icons.edit : Icons.auto_awesome),
                    label: Text(label),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: isEdit
                          ? Theme.of(context).colorScheme.secondary
                          : Theme.of(context).colorScheme.primary,
                      foregroundColor: Colors.white,
                    ),
                  ),
                );
              }).toList(),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _handleSectionTap(String sectionId) async {
    setState(() => _sending = true);
    try {
      await ResumeService().sendChatMessage(
        widget.resumeId,
        'view_section:$sectionId',
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _handleAction(
    String action,
    String sectionId,
    String currentContent,
  ) async {
    if (action == 'edit_manual') {
      // Show dialog for manual editing with current content
      _showEditDialog(sectionId, currentContent);
    } else if (action == 'finetune') {
      // Send AI fine-tune request
      setState(() => _sending = true);
      try {
        await ResumeService().sendChatMessage(
          widget.resumeId,
          'finetune:$sectionId',
        );
      } finally {
        if (mounted) setState(() => _sending = false);
      }
    } else if (action.startsWith('fix_')) {
      // Send fix command to chat (e.g., 'fix_leadership')
      setState(() => _sending = true);
      try {
        await ResumeService().sendChatMessage(widget.resumeId, action);
      } finally {
        if (mounted) setState(() => _sending = false);
      }
    }
  }

  void _showEditDialog(String sectionId, String currentContent) {
    final editController = TextEditingController(text: currentContent);

    showDialog(
      context: context,
      barrierDismissible: true,
      useRootNavigator: false,
      builder: (context) => AlertDialog(
        title: const Text('Edit Content'),
        content: TextField(
          controller: editController,
          maxLines: 8,
          autofocus: true,
          decoration: const InputDecoration(
            hintText: 'Enter your updated content...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              final text = editController.text.trim();
              if (text.isNotEmpty) {
                Navigator.pop(context);
                await ResumeService().sendChatMessage(
                  widget.resumeId,
                  'manual_edit:$sectionId:$text',
                );
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  Widget _inputBar(BuildContext context) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: ResumeService().messagesStream(widget.resumeId),
      builder: (context, snap) {
        final hasMessages = (snap.data?.docs ?? []).isNotEmpty;
        final isLoading = !hasMessages && _initialized;

        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _ctrl,
                    enabled: !isLoading,
                    minLines: 1,
                    maxLines: 5,
                    decoration: InputDecoration(
                      hintText: isLoading
                          ? 'Preparing...'
                          : 'Ask for improvements...',
                      border: const OutlineInputBorder(
                        borderRadius: BorderRadius.all(Radius.circular(24)),
                      ),
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  onPressed: (_sending || isLoading) ? null : _send,
                  icon: _sending
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.send),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty) return;
    if (!await NetworkUtils.ensureOnline(context)) return;

    _ctrl.clear();
    setState(() => _sending = true);

    try {
      await ResumeService().sendChatMessage(widget.resumeId, text);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Failed to send message'),
            action: SnackBarAction(
              label: 'Retry',
              onPressed: () {
                _ctrl.text = text;
                _send();
              },
            ),
            duration: const Duration(seconds: 4),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }
}
