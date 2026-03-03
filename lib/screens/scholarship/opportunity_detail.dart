import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:share_plus/share_plus.dart';
import 'package:intl/intl.dart';
import '../../widgets/appbar_global.dart';
import '../../routes/app_routes.dart';
import '../../services/scholarship_service.dart';

class OpportunityDetailScreen extends StatelessWidget {
  const OpportunityDetailScreen({super.key});

  Future<void> _saveOpportunity(
    BuildContext context,
    String id,
    Map<String, dynamic> data,
  ) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to save opportunities.')),
      );
      return;
    }
    try {
      final ref = FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('saved_opportunities')
          .doc(id);
      await ref.set({
        'opportunityId': id,
        'savedAt': FieldValue.serverTimestamp(),
        'title': data['title'],
        'organization': data['organization'] ?? data['institution'],
        'deadline': data['deadline'],
        'applicationLink': data['applicationLink'],
        'thumbnailUrl': data['thumbnailUrl'],
      });
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Saved to your list.')));
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Failed to save: $e')));
    }
  }

  Future<void> _applyNow(BuildContext context, String? url) async {
    if (url == null || url.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No application link provided.')),
      );
      return;
    }
    final uri = Uri.tryParse(url);
    if (uri == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Invalid application link.')),
      );
      return;
    }
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } else {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Could not launch link.')));
    }
  }

  Future<void> _openInAppBrowser(
    BuildContext context,
    String? url,
    String title,
  ) async {
    if (url == null || url.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('No link provided.')));
      return;
    }
    try {
      Navigator.pushNamed(
        context,
        AppRoutes.inAppBrowser,
        arguments: {'title': title, 'url': url},
      );
    } catch (e) {
      // Fallback to external browser if in-app browser fails
      final uri = Uri.tryParse(url);
      if (uri != null) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      } else {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Could not open link: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final args = (ModalRoute.of(context)?.settings.arguments ?? {}) as Map;
    final id = args['id']?.toString() ?? '';
    final data = (args['data'] as Map<String, dynamic>? ?? {});
    final title = data['title']?.toString() ?? 'Untitled';
    final org =
        data['organization']?.toString() ??
        data['institution']?.toString() ??
        '—';
    final desc = data['description']?.toString() ?? '';
    final eligibility = data['eligibility']?.toString() ?? '';
    final country = data['country']?.toString() ?? '—';
    final level = data['level']?.toString() ?? '—';
    final fund = data['fundType']?.toString() ?? '—';
    final location = data['location']?.toString() ?? '—';
    final field = data['field'] is List
        ? (data['field'] as List).join(', ')
        : (data['field']?.toString() ?? '—');
    final deadlineRaw = data['deadline'];
    String? deadline;
    if (deadlineRaw is Timestamp) {
      deadline = DateFormat('MMMM d, yyyy').format(deadlineRaw.toDate());
    } else if (deadlineRaw is String) {
      final parsed = DateTime.tryParse(deadlineRaw);
      deadline = parsed != null
          ? DateFormat('MMMM d, yyyy').format(parsed)
          : deadlineRaw;
    }
    final link = data['applicationLink']?.toString();
    final thumb = data['thumbnailUrl']?.toString();

    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  icon: const Icon(Icons.arrow_back),
                  label: const Text('Back to Opportunities'),
                  onPressed: () => Navigator.pop(context),
                ),
              ),
              const SizedBox(height: 8),
              // Standalone header (topic/title)
              Center(
                child: Text(
                  title,
                  textAlign: TextAlign.center,
                  style: Theme.of(
                    context,
                  ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
                ),
              ),
              const SizedBox(height: 8),
              // Image below the header
              if (thumb != null && thumb.isNotEmpty)
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Image.network(
                    thumb,
                    height: 180,
                    width: double.infinity,
                    fit: BoxFit.cover,
                    errorBuilder: (ctx, err, stack) => Container(
                      height: 180,
                      width: double.infinity,
                      color: Colors.grey.shade200,
                      alignment: Alignment.center,
                      child: const Icon(Icons.image_not_supported),
                    ),
                  ),
                ),
              const SizedBox(height: 12),
              // Short details following the image
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(org, style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 4),
                  Text('Country: $country'),
                  Text('Level: $level'),
                  Text('Fund: $fund'),
                  Text('Location: $location'),
                  if (deadline != null) Text('Deadline: $deadline'),
                ],
              ),
              const SizedBox(height: 16),
              // Tags as plain blue text in a single horizontal scrollable row
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    const Icon(Icons.tab_outlined, color: Colors.blue),
                    const SizedBox(width: 8),
                    ..._buildTagTexts(
                      data['field'],
                      level,
                      location,
                      fund,
                      country,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              _sectionCard(context, 'About the opportunity', desc),
              _sectionCard(
                context,
                'Eligibility Criteria',
                data['eligibility'] ?? eligibility,
              ),
              _sectionCard(
                context,
                'Requirements',
                data['requirements'] ?? data['qualification'] ?? '',
              ),
              _sectionCard(context, 'Benefits', data['benefits'] ?? ''),
              _howToApply(
                context,
                link,
                (data['howToApply']?.toString() ??
                    data['applicationInstructions']?.toString() ??
                    ''),
              ),
              // Actions: Icons only with live like count
              StreamBuilder<QuerySnapshot>(
                stream: FirebaseFirestore.instance
                    .collection('opportunities')
                    .doc(id)
                    .collection('likes')
                    .snapshots(),
                builder: (ctx, snap) {
                  final docs = snap.data?.docs ?? [];
                  final uid = FirebaseAuth.instance.currentUser?.uid;
                  final liked = uid != null && docs.any((d) => d.id == uid);
                  final likeCount = docs.length;
                  return Wrap(
                    spacing: 4,
                    runSpacing: 0,
                    children: [
                      IconButton(
                        tooltip: liked ? 'Unlike' : 'Like',
                        onPressed: () async {
                          try {
                            await ScholarshipService().toggleLike(
                              opportunityId: id,
                            );
                          } catch (e) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('Failed: $e')),
                            );
                          }
                        },
                        icon: Icon(
                          liked ? Icons.favorite : Icons.favorite_border,
                          color: liked ? Colors.red : null,
                        ),
                      ),
                      Text('$likeCount'),
                      const SizedBox(width: 4),
                      IconButton(
                        tooltip: 'Save',
                        onPressed: () async {
                          try {
                            await ScholarshipService().saveOpportunity(
                              opportunityId: id,
                              data: data,
                            );
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Saved to your list.'),
                              ),
                            );
                          } catch (e) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('Failed to save: $e')),
                            );
                          }
                        },
                        icon: const Icon(Icons.bookmark_border),
                      ),
                      IconButton(
                        tooltip: 'Share',
                        onPressed: () async {
                          final text =
                              '$title\n${org.isNotEmpty ? org + '\n' : ''}${link ?? ''}';
                          await Share.share(text);
                        },
                        icon: const Icon(Icons.share_outlined),
                      ),
                      IconButton(
                        tooltip: 'Repost',
                        onPressed: () async {
                          try {
                            await ScholarshipService().repostToTimeline(
                              opportunityId: id,
                              data: data,
                            );
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Reposted to timeline'),
                              ),
                            );
                          } catch (e) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('Failed to repost: $e')),
                            );
                          }
                        },
                        icon: const Icon(Icons.repeat),
                      ),
                      IconButton(
                        tooltip: 'Open in App',
                        onPressed: () =>
                            _openInAppBrowser(context, link, title),
                        icon: const Icon(Icons.open_in_browser),
                      ),
                    ],
                  );
                },
              ),
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton.icon(
                      icon: const Icon(Icons.open_in_browser),
                      label: const Text('Apply Now'),
                      onPressed: () => _openInAppBrowser(context, link, title),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
      // No global bottom bar on this screen
    );
  }

  Widget _sectionCard(BuildContext context, String title, dynamic content) {
    if (content == null) return const SizedBox.shrink();
    if (content is String && content.isEmpty) return const SizedBox.shrink();
    if (content is List && content.isEmpty) return const SizedBox.shrink();
    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            _buildListOrText(content),
          ],
        ),
      ),
    );
  }

  // Render either plain text or a bullet list for content
  Widget _buildListOrText(dynamic content) {
    if (content is List) {
      final items = content
          .map((e) => e?.toString())
          .whereType<String>()
          .toList();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: items
            .map(
              (t) => Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('• '),
                    Expanded(child: Text(t)),
                  ],
                ),
              ),
            )
            .toList(),
      );
    }
    if (content is String) {
      final normalized = content.trim();
      final hasSeparators =
          normalized.contains('\n') ||
          normalized.contains('•') ||
          normalized.contains(';');
      if (hasSeparators) {
        final parts = normalized
            .split(RegExp(r"[\n;]"))
            .map((e) => e.replaceAll('•', '').trim())
            .where((e) => e.isNotEmpty)
            .toList();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: parts
              .map(
                (t) => Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('• '),
                      Expanded(child: Text(t)),
                    ],
                  ),
                ),
              )
              .toList(),
        );
      }
      return Text(normalized);
    }
    return const SizedBox.shrink();
  }

  // Build tag texts for the horizontal scroll row
  List<Widget> _buildTagTexts(
    dynamic fieldDyn,
    String level,
    String location,
    String fund,
    String country,
  ) {
    final style = const TextStyle(color: Colors.blue);
    final tokens = <String>[];
    if (fieldDyn is List) {
      tokens.addAll(fieldDyn.map((e) => e?.toString()).whereType<String>());
    } else if (fieldDyn is String && fieldDyn.isNotEmpty) {
      tokens.add(fieldDyn);
    }
    tokens.add('Level: $level');
    tokens.add('Location: $location');
    tokens.add('Fund: $fund');
    tokens.add('Country: $country');
    return tokens
        .map(
          (t) => Padding(
            padding: const EdgeInsets.only(right: 12),
            child: Text(t, style: style),
          ),
        )
        .toList();
  }

  Widget _howToApply(BuildContext context, String? link, String instructions) {
    if ((instructions.isEmpty) && (link == null || link.isEmpty)) {
      return const SizedBox.shrink();
    }
    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'How to apply',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            if (instructions.isNotEmpty) Text(instructions),
          ],
        ),
      ),
    );
  }
}
