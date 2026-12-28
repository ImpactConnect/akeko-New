import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../models/hub_resource_model.dart';
import 'package:timeago/timeago.dart' as timeago;

class HubResourceCard extends StatelessWidget {
  final HubResource resource;
  final bool canDelete;
  final VoidCallback? onDelete;

  const HubResourceCard({
    Key? key,
    required this.resource,
    this.canDelete = false,
    this.onDelete,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: Colors.grey.withOpacity(0.2)),
      ),
      child: ListTile(
        leading: Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: _getIconColor(resource.type).withOpacity(0.1),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Icon(
            _getIcon(resource.type),
            color: _getIconColor(resource.type),
          ),
        ),
        title: Text(
          resource.title,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${_getTypeLabel(resource.type)} • ${resource.size ?? 'Link'}',
              style: TextStyle(fontSize: 12, color: Colors.grey[600]),
            ),
            Text(
              'Added ${timeago.format(resource.createdAt)}',
              style: TextStyle(fontSize: 12, color: Colors.grey[500]),
            ),
          ],
        ),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
              icon: const Icon(Icons.open_in_new, color: Colors.grey),
              onPressed: () => _handleResourceTap(context),
              tooltip: 'Open',
            ),
            if (canDelete)
              IconButton(
                icon: const Icon(Icons.delete_outline, color: Colors.red),
                onPressed: onDelete,
                tooltip: 'Delete',
              ),
          ],
        ),
        onTap: () => _handleResourceTap(context),
      ),
    );
  }

  Future<void> _handleResourceTap(BuildContext context) async {
    switch (resource.type) {
      case ResourceType.image:
        _showImageDialog(context);
        break;
      case ResourceType.video:
        if (resource.url.contains('youtube') ||
            resource.url.contains('youtu.be')) {
          // Opening in external for now as it provides best experience without heavy youtube package
          // Or specifically asked for "pop up video player".
          // Let's try InAppWebView for YouTube which mimics a pop-up if done right,
          // OR standard launch which handles it pretty well.
          // User specifically asked "open in a pop up video player within the app".
          _launchURL(context, resource.url, mode: LaunchMode.inAppWebView);
        } else {
          _launchURL(context, resource.url);
        }
        break;
      case ResourceType.pdf:
        // Use Google Docs Viewer for in-app PDF on Android/Web logic usually
        // For simplicity and reliability in this environment, InAppWebView with docs viewer
        final pdfUrl =
            'https://docs.google.com/viewer?url=${Uri.encodeComponent(resource.url)}&embedded=true';
        _launchURL(context, pdfUrl, mode: LaunchMode.inAppWebView);
        break;
      case ResourceType.link:
        _launchURL(context, resource.url, mode: LaunchMode.inAppWebView);
        break;
      default:
        _launchURL(context, resource.url);
    }
  }

  void _showImageDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: Colors.transparent,
        child: Stack(
          alignment: Alignment.center,
          children: [
            InteractiveViewer(
              child: Image.network(
                resource.url,
                loadingBuilder: (ctx, child, progress) {
                  if (progress == null) return child;
                  return const CircularProgressIndicator(color: Colors.white);
                },
                errorBuilder: (ctx, err, stack) =>
                    const Icon(Icons.error, color: Colors.white),
              ),
            ),
            Positioned(
              top: 0,
              right: 0,
              child: IconButton(
                icon: const Icon(Icons.close, color: Colors.white),
                onPressed: () => Navigator.pop(context),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _launchURL(
    BuildContext context,
    String url, {
    LaunchMode mode = LaunchMode.externalApplication,
  }) async {
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: mode);
    } else {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not open resource link')),
        );
      }
    }
  }

  IconData _getIcon(ResourceType type) {
    switch (type) {
      case ResourceType.pdf:
        return Icons.picture_as_pdf;
      case ResourceType.image:
        return Icons.image;
      case ResourceType.video:
        return Icons.play_circle_outline;
      case ResourceType.link:
        return Icons.link;
      default:
        return Icons.insert_drive_file;
    }
  }

  Color _getIconColor(ResourceType type) {
    switch (type) {
      case ResourceType.pdf:
        return Colors.red;
      case ResourceType.image:
        return Colors.purple;
      case ResourceType.video:
        return Color(0xFF005A9C);
      case ResourceType.link:
        return Colors.blue;
      default:
        return Colors.grey;
    }
  }

  String _getTypeLabel(ResourceType type) {
    switch (type) {
      case ResourceType.pdf:
        return 'PDF';
      case ResourceType.image:
        return 'Image';
      case ResourceType.video:
        return 'Video';
      case ResourceType.link:
        return 'Link';
      default:
        return 'File';
    }
  }
}
