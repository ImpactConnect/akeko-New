import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/announcement_model.dart';
import '../services/announcement_service.dart';

class AnnouncementDialog extends StatelessWidget {
  final AnnouncementModel announcement;
  final VoidCallback onDismiss;

  const AnnouncementDialog({
    Key? key,
    required this.announcement,
    required this.onDismiss,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isCritical = announcement.priority == AnnouncementPriority.critical;

    return PopScope(
      canPop: !isCritical, // Prevent back button if critical
      child: Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        backgroundColor: theme.scaffoldBackgroundColor,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Header Image (if any)
            if (announcement.imageUrl != null)
              ClipRRect(
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(16),
                ),
                child: Image.network(
                  announcement.imageUrl!,
                  height: 180,
                  width: double.infinity,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                ),
              ),

            Stack(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 24, 24, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Title
                      Text(
                        announcement.title,
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 12),

                      // Content (Markdown support)
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxHeight: 300),
                        child: SingleChildScrollView(
                          child: MarkdownBody(
                            data: announcement.content,
                            onTapLink: (text, href, title) {
                              if (href != null) _launchUrl(href);
                            },
                            styleSheet: MarkdownStyleSheet.fromTheme(theme)
                                .copyWith(
                                  p: theme.textTheme.bodyMedium?.copyWith(
                                    height: 1.5,
                                  ),
                                ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                // Close Button (unless critical)
                if (!isCritical)
                  Positioned(
                    right: 8,
                    top: 8,
                    child: IconButton(
                      icon: const Icon(Icons.close, color: Colors.grey),
                      onPressed: () {
                        AnnouncementService().dismissAnnouncement(
                          announcement.id,
                        );
                        onDismiss();
                        Navigator.of(context).pop();
                      },
                    ),
                  ),
              ],
            ),

            // Video Link hint (if videoUrl exists)
            if (announcement.videoUrl != null)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 8,
                ),
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.play_circle_outline),
                  label: const Text('Watch Video'),
                  onPressed: () => _launchUrl(announcement.videoUrl!),
                ),
              ),

            const SizedBox(height: 12),

            // Action Button
            if (announcement.actionType != AnnouncementActionType.none &&
                announcement.actionText != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    backgroundColor: theme.primaryColor,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: () {
                    _handleAction(context);
                    if (!isCritical) {
                      // Dismiss if action taken (optional UX choice)
                      AnnouncementService().dismissAnnouncement(
                        announcement.id,
                      );
                      onDismiss();
                      Navigator.of(context).pop();
                    }
                  },
                  child: Text(
                    announcement.actionText!,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
              )
            else if (!isCritical)
              // Simple "Got it" button if no action
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
                child: TextButton(
                  onPressed: () {
                    AnnouncementService().dismissAnnouncement(announcement.id);
                    onDismiss();
                    Navigator.of(context).pop();
                  },
                  child: const Text('Got it'),
                ),
              ),
          ],
        ),
      ),
    );
  }

  void _handleAction(BuildContext context) {
    if (announcement.actionUrl == null) return;

    switch (announcement.actionType) {
      case AnnouncementActionType.link:
        _launchUrl(announcement.actionUrl!);
        break;
      case AnnouncementActionType.route:
        Navigator.of(context).pushNamed(announcement.actionUrl!);
        break;
      case AnnouncementActionType.store:
        _launchUrl(announcement.actionUrl!); // Usually a store link
        break;
      case AnnouncementActionType.none:
        break;
    }
  }

  Future<void> _launchUrl(String url) async {
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }
}
