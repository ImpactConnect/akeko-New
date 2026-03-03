import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../routes/app_routes.dart';
import '../../services/ai_career_service.dart';

class CareerShortlistScreen extends StatefulWidget {
  final String assessmentId;
  const CareerShortlistScreen({super.key, required this.assessmentId});

  @override
  State<CareerShortlistScreen> createState() => _CareerShortlistScreenState();
}

class _CareerShortlistScreenState extends State<CareerShortlistScreen> {
  bool _loading = true;
  List<Map<String, dynamic>> _items = const [];
  String? _error;
  String? _lifeStage;

  String _sanitizeTitle(String raw) {
    var t = raw.trim();
    // Remove list numbering like "1. " (already handled below but keep robust)
    t = t.replaceFirst(RegExp(r'^\s*\d+\.?\s*'), '');
    // Remove markdown emphasis markers
    t = t.replaceAll('**', '');
    t = t.replaceAll('*', '');
    t = t.replaceAll('_', '');
    // Collapse extra spaces
    t = t.replaceAll(RegExp(r'\s+'), ' ').trim();
    return t;
  }

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({bool force = false}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final uid = FirebaseAuth.instance.currentUser!.uid;

      // 1. Get Life Stage
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('career_assessments')
          .doc(widget.assessmentId)
          .get();

      final stage = doc.data()?['life_stage'] as String?;
      final service = AICareerService();

      List<Map<String, dynamic>> items;

      if (mounted) {
        setState(() => _lifeStage = stage);
      }

      // 2. Dispatch based on stage
      if (stage == 'tertiary') {
        items = await service.fetchTertiaryShortlist(
          uid: uid,
          assessmentId: widget.assessmentId,
          force: force,
        );
      } else if (stage == 'professional') {
        items = await service.fetchProfessionalShortlist(
          uid: uid,
          assessmentId: widget.assessmentId,
          force: force,
        );
      } else {
        // Default to secondary / original flow
        items = await service.fetchShortlist(
          uid: uid,
          assessmentId: widget.assessmentId,
          force: force,
        );
      }

      if (mounted) {
        setState(() {
          _items = items;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Failed to load suggestions. Please try again.';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        centerTitle: true,
        title: const Text(
          'Your Career Path Suggestions',
          textAlign: TextAlign.center,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(_error!),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: () => _fetch(force: true),
                    child: const Text('Retry'),
                  ),
                ],
              ),
            )
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  decoration: BoxDecoration(
                    color: Theme.of(
                      context,
                    ).colorScheme.primaryContainer.withOpacity(0.25),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: Theme.of(
                        context,
                      ).colorScheme.primary.withOpacity(0.35),
                    ),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Icon(Icons.info_outline, size: 20),
                      SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'These suggestions are based on your submitted assessment.',
                          textAlign: TextAlign.left,
                        ),
                      ),
                    ],
                  ),
                ),
                if (_items.isEmpty)
                  const Center(child: Text('No suggestions yet.'))
                else
                  ...List.generate(_items.length > 5 ? 5 : _items.length, (i) {
                    final it = _items[i];
                    final titleRaw = (it['title'] ?? '').toString();
                    final title = _sanitizeTitle(titleRaw);
                    final score = _normalizeScore(it['score'], i);
                    final summary = (it['shortSummary'] ?? '').toString();
                    final badgeColor = score >= 80
                        ? Colors.green
                        : (score >= 60 ? Colors.orange : Colors.grey);
                    return Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    title,
                                    style: Theme.of(
                                      context,
                                    ).textTheme.titleMedium,
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 6,
                                  ),
                                  decoration: BoxDecoration(
                                    color: badgeColor.withOpacity(0.15),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Row(
                                    children: [
                                      Icon(
                                        Icons.star_rate_rounded,
                                        color: badgeColor,
                                        size: 16,
                                      ),
                                      const SizedBox(width: 6),
                                      Text('Score: $score%'),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              summary,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                TextButton(
                                  onPressed: () {
                                    Navigator.pushNamed(
                                      context,
                                      AppRoutes.careerDetail,
                                      arguments: {
                                        'assessmentId': widget.assessmentId,
                                        'careerTitle': title,
                                        'type': _lifeStage,
                                      },
                                    );
                                  },
                                  child: const Text('View Details'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  }),
              ],
            ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: ElevatedButton.icon(
            onPressed: () {
              Navigator.pushNamed(context, AppRoutes.careerAssessmentIntro);
            },
            icon: const Icon(Icons.arrow_back),
            label: const Text('Go back to career page'),
            style: ElevatedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
          ),
        ),
      ),
    );
  }

  int _normalizeScore(dynamic raw, int index) {
    try {
      if (raw is num) {
        final v = raw.toDouble();
        final pct = (v >= 0 && v <= 1) ? v * 100.0 : v;
        return pct.clamp(0, 100).round();
      }
      if (raw is String) {
        final m = RegExp(r'(\d{1,3})').firstMatch(raw);
        if (m != null) {
          return int.parse(m.group(1)!).clamp(0, 100);
        }
      }
    } catch (_) {}
    // Fallback ranked score if missing
    return (100 - index * 15).clamp(0, 100);
  }
}
