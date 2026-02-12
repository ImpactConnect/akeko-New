import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

/// Represents a single weakness area identified from exam sessions
class WeaknessItem {
  final String topic;
  final String subject;
  final int occurrences;
  final DateTime lastSeen;
  final double severity;
  final String? aiSuggestion;
  final bool isResolved;
  final DateTime? resolvedAt;

  WeaknessItem({
    required this.topic,
    required this.subject,
    required this.occurrences,
    required this.lastSeen,
    required this.severity,
    this.aiSuggestion,
    this.isResolved = false,
    this.resolvedAt,
  });

  Map<String, dynamic> toMap() => {
    'topic': topic,
    'subject': subject,
    'occurrences': occurrences,
    'lastSeen': lastSeen.toIso8601String(),
    'severity': severity,
    'aiSuggestion': aiSuggestion,
    'isResolved': isResolved,
    'resolvedAt': resolvedAt?.toIso8601String(),
  };
}

/// Service for tracking and managing weakness areas from exam sessions
class WeaknessTrackerService {
  final _db = FirebaseFirestore.instance;

  /// Get all weaknesses aggregated from exam sessions (on-the-fly computation)
  Future<List<WeaknessItem>> getAggregatedWeaknesses(String userId) async {
    try {
      // Get recent exam sessions with analysis results - increased limit to capture more
      final sessionsQuery = await _db
          .collection('exam_prep')
          .doc('sessions')
          .collection('items')
          .where('user_id', isEqualTo: userId)
          .orderBy('last_updated', descending: true)
          .limit(50)
          .get();

      debugPrint(
        '[WeaknessTracker] Found ${sessionsQuery.docs.length} sessions for user',
      );

      // Get resolved weaknesses to filter them out (fail gracefully if permissions denied)
      Set<String> resolvedTopics = {};
      try {
        final resolvedQuery = await _db
            .collection('users')
            .doc(userId)
            .collection('weakness_progress')
            .where('status', isEqualTo: 'resolved')
            .get();

        resolvedTopics = resolvedQuery.docs
            .map((d) => (d.data()['topic'] as String?)?.toLowerCase())
            .whereType<String>()
            .toSet();
      } catch (e) {
        // Permission denied or collection doesn't exist - continue without filtering
        // print('[WeaknessTracker] Could not fetch resolved topics (will show all): $e');
      }

      // Aggregate weaknesses from sessions
      final weaknessMap = <String, _WeaknessAggregator>{};
      int sessionsWithAnalysis = 0;

      for (final doc in sessionsQuery.docs) {
        final data = doc.data();
        final subject = data['subject'] as String? ?? 'Unknown';
        final analysis = data['analysis_result'] as Map<String, dynamic>?;

        if (analysis == null) {
          debugPrint(
            '[WeaknessTracker] Session ${doc.id} ($subject) has no analysis_result. Keys: ${data.keys.toList()}',
          );
          continue;
        }

        sessionsWithAnalysis++;

        // Extract weakness areas from analysis - check multiple field names
        final areas =
            analysis['weaknesses'] ??
            analysis['weak_areas'] ??
            analysis['areas_to_improve'] ??
            [];

        if (areas is! List) {
          debugPrint(
            '[WeaknessTracker] Session ${doc.id} has invalid weaknesses format: ${areas.runtimeType}',
          );
          continue;
        }

        debugPrint(
          '[WeaknessTracker] Session ${doc.id} ($subject) has ${areas.length} weaknesses: $areas',
        );

        final sessionDate =
            (data['last_updated'] as Timestamp?)?.toDate() ?? DateTime.now();

        for (final area in areas) {
          // Handle both Map objects and strings
          debugPrint(
            '[WeaknessTracker] Raw area: $area (type: ${area.runtimeType})',
          );

          if (area is Map) {
            debugPrint('[WeaknessTracker] Map keys: ${area.keys.toList()}');

            // Check if this map has nested issues/details that should be separate entries
            final nestedItems =
                area['issues'] ?? area['details'] ?? area['items'];
            if (nestedItems is List && nestedItems.isNotEmpty) {
              // Each nested item becomes its own weakness entry
              for (final item in nestedItems) {
                final itemName = item.toString().trim();
                if (itemName.isEmpty) continue;
                if (resolvedTopics.contains(itemName.toLowerCase())) continue;

                final key =
                    '${subject.toLowerCase()}_${itemName.toLowerCase()}';
                if (weaknessMap.containsKey(key)) {
                  weaknessMap[key]!.addOccurrence(sessionDate);
                } else {
                  weaknessMap[key] = _WeaknessAggregator(
                    topic: itemName,
                    subject: subject,
                    firstSeen: sessionDate,
                  );
                }
              }
              continue; // Skip the normal single-entry logic
            }

            // For non-nested maps, prefer descriptive fields over generic 'topic'
            final topicVal = area['topic']?.toString().trim() ?? '';
            final descVal =
                (area['description'] ??
                        area['detail'] ??
                        area['issue'] ??
                        area['area'] ??
                        area['name'])
                    ?.toString()
                    .trim() ??
                '';

            String topicName;
            // If 'topic' is just the subject name, use description/name instead
            if (topicVal.toLowerCase() == subject.toLowerCase() &&
                descVal.isNotEmpty) {
              topicName = descVal;
            } else if (descVal.isNotEmpty && topicVal.isEmpty) {
              topicName = descVal;
            } else if (topicVal.isNotEmpty) {
              topicName = topicVal;
            } else {
              topicName = area.toString().trim();
            }

            debugPrint('[WeaknessTracker] Extracted topicName: $topicName');

            if (topicName.isEmpty || topicName == subject) continue;
            if (resolvedTopics.contains(topicName.toLowerCase())) continue;

            final key = '${subject.toLowerCase()}_${topicName.toLowerCase()}';
            if (weaknessMap.containsKey(key)) {
              weaknessMap[key]!.addOccurrence(sessionDate);
            } else {
              weaknessMap[key] = _WeaknessAggregator(
                topic: topicName,
                subject: subject,
                firstSeen: sessionDate,
              );
            }
          } else {
            // String weakness item
            String topicName = area.toString().trim();
            debugPrint('[WeaknessTracker] Extracted topicName: $topicName');

            // Parse stringified map format like "{topic: Chemistry, issues: ...}"
            if (topicName.startsWith('{') && topicName.contains('topic:')) {
              final match = RegExp(r'topic:\s*([^,}]+)').firstMatch(topicName);
              if (match != null) {
                topicName = match.group(1)?.trim() ?? topicName;
              }
            }

            if (topicName.isEmpty) continue;

            // Skip weakness entries that are just the subject name (not specific enough)
            if (topicName.toLowerCase() == subject.toLowerCase()) continue;

            // Skip if already resolved
            if (resolvedTopics.contains(topicName.toLowerCase())) continue;

            final key = '${subject.toLowerCase()}_${topicName.toLowerCase()}';

            if (weaknessMap.containsKey(key)) {
              weaknessMap[key]!.addOccurrence(sessionDate);
            } else {
              weaknessMap[key] = _WeaknessAggregator(
                topic: topicName,
                subject: subject,
                firstSeen: sessionDate,
              );
            }
          }
        }
      }

      // Convert to WeaknessItem list with AI-enhanced prioritization
      final weaknesses = weaknessMap.values
          .map(
            (agg) => WeaknessItem(
              topic: agg.topic,
              subject: agg.subject,
              occurrences: agg.occurrences,
              lastSeen: agg.lastSeen,
              severity: _calculateSeverity(agg),
              aiSuggestion: _generateAiSuggestion(agg),
            ),
          )
          .toList();

      // Sort by severity (highest first)
      weaknesses.sort((a, b) => b.severity.compareTo(a.severity));

      debugPrint(
        '[WeaknessTracker] Summary: $sessionsWithAnalysis sessions with analysis, ${weaknesses.length} unique weaknesses found',
      );

      return weaknesses;
    } catch (e) {
      // print('[WeaknessTracker] Error fetching weaknesses: $e');
      return [];
    }
  }

  /// Mark a weakness as resolved after passing a test
  Future<void> markWeaknessResolved({
    required String userId,
    required String topic,
    required String subject,
    required double score,
    required String sessionId,
  }) async {
    try {
      // Only resolve if score >= 70%
      if (score < 0.7) return;

      final docId = '${subject.toLowerCase()}_${topic.toLowerCase()}'
          .replaceAll(RegExp(r'[^a-z0-9_]'), '_');

      await _db
          .collection('users')
          .doc(userId)
          .collection('weakness_progress')
          .doc(docId)
          .set({
            'topic': topic,
            'subject': subject,
            'status': 'resolved',
            'resolvedAt': FieldValue.serverTimestamp(),
            'resolvedScore': score,
            'resolvedSessionId': sessionId,
          }, SetOptions(merge: true));

      // print('[WeaknessTracker] Marked $topic as resolved (score: ${(score * 100).toInt()}%)');
    } catch (e) {
      // print('[WeaknessTracker] Error marking resolved: $e');
    }
  }

  /// Check if a weakness is resolved
  Future<bool> isWeaknessResolved(
    String userId,
    String topic,
    String subject,
  ) async {
    try {
      final docId = '${subject.toLowerCase()}_${topic.toLowerCase()}'
          .replaceAll(RegExp(r'[^a-z0-9_]'), '_');

      final doc = await _db
          .collection('users')
          .doc(userId)
          .collection('weakness_progress')
          .doc(docId)
          .get();

      return doc.exists && doc.data()?['status'] == 'resolved';
    } catch (e) {
      return false;
    }
  }

  /// Calculate severity score (0-1) based on frequency, recency, and patterns
  double _calculateSeverity(_WeaknessAggregator agg) {
    final now = DateTime.now();
    final daysSinceLastSeen = now.difference(agg.lastSeen).inDays;

    // Frequency factor (more occurrences = higher severity)
    final frequencyScore = (agg.occurrences / 5).clamp(0.0, 1.0);

    // Recency factor (more recent = higher severity)
    final recencyScore = (1 - (daysSinceLastSeen / 30)).clamp(0.0, 1.0);

    // Combined score with weights
    return (frequencyScore * 0.6 + recencyScore * 0.4);
  }

  /// Generate AI suggestion for studying the topic
  String? _generateAiSuggestion(_WeaknessAggregator agg) {
    if (agg.occurrences >= 3) {
      return 'This topic has appeared ${agg.occurrences} times. Focus on fundamentals first.';
    } else if (agg.occurrences >= 2) {
      return 'Revisit this topic - it\'s appeared in multiple sessions.';
    }
    return null;
  }

  /// Group weaknesses by related topics (clustering)
  Map<String, List<WeaknessItem>> clusterWeaknesses(
    List<WeaknessItem> weaknesses,
  ) {
    final clusters = <String, List<WeaknessItem>>{};

    for (final w in weaknesses) {
      final key = w.subject;
      clusters.putIfAbsent(key, () => []).add(w);
    }

    return clusters;
  }

  /// Predict mastery time based on complexity and occurrences
  String predictMasteryTime(WeaknessItem weakness) {
    final baseDays = weakness.occurrences <= 1
        ? 3
        : weakness.occurrences <= 3
        ? 5
        : 7;
    return '$baseDays-${baseDays + 2} days with 20 mins/day';
  }
}

/// Helper class for aggregating weakness data
class _WeaknessAggregator {
  final String topic;
  final String subject;
  int occurrences = 1;
  DateTime lastSeen;
  final DateTime firstSeen;

  _WeaknessAggregator({
    required this.topic,
    required this.subject,
    required this.firstSeen,
  }) : lastSeen = firstSeen;

  void addOccurrence(DateTime date) {
    occurrences++;
    if (date.isAfter(lastSeen)) {
      lastSeen = date;
    }
  }
}
