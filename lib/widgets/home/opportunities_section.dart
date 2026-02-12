import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'section_header.dart';

class OpportunitiesSection extends StatefulWidget {
  const OpportunitiesSection({super.key});

  @override
  State<OpportunitiesSection> createState() => _OpportunitiesSectionState();
}

class _OpportunitiesSectionState extends State<OpportunitiesSection>
    with AutomaticKeepAliveClientMixin {
  List<String> _userInterests =
      []; // From lookingFor (Scholarship, Internship, etc.)
  List<String> _userFields = []; // From opportunityPreferences.field
  List<String> _userCountries = []; // From opportunityPreferences.country
  String? _userLevel; // From educationLevel
  bool _prefsLoaded = false;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _loadUserPreferences();
  }

  Future<void> _loadUserPreferences() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      setState(() => _prefsLoaded = true);
      return;
    }

    try {
      final doc = await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .get();
      if (doc.exists && mounted) {
        final data = doc.data() ?? {};

        // Extract 'lookingFor' - opportunity types user is interested in
        final lookingFor = data['lookingFor'];
        if (lookingFor is List) {
          _userInterests = lookingFor
              .map((e) => e.toString().toLowerCase())
              .toList();
        }

        // Extract education level
        _userLevel = (data['educationLevel'] ?? '').toString().toLowerCase();

        // Extract opportunity preferences
        final prefs = data['opportunityPreferences'];
        if (prefs is Map) {
          final fields = prefs['field'];
          if (fields is List) {
            _userFields = fields
                .map((e) => e.toString().toLowerCase())
                .toList();
          }
          final countries = prefs['country'];
          if (countries is List) {
            _userCountries = countries
                .map((e) => e.toString().toLowerCase())
                .toList();
          }
        }

        if (mounted) setState(() => _prefsLoaded = true);
      } else {
        if (mounted) setState(() => _prefsLoaded = true);
      }
    } catch (e) {
      debugPrint('[OpportunitiesSection] Error loading preferences: $e');
      if (mounted) setState(() => _prefsLoaded = true);
    }
  }

  /// Calculate match score - returns number of matching criteria
  int _calculateMatchScore(Map<String, dynamic> data) {
    int matchScore = 0;

    // Get opportunity attributes
    final category = (data['category'] ?? '').toString().toLowerCase();
    final type = (data['type'] ?? '').toString().toLowerCase();
    final country = (data['country'] ?? '').toString().toLowerCase();
    final level = (data['eligibilityLevel'] ?? data['level'] ?? '')
        .toString()
        .toLowerCase();
    final fields =
        (data['fields'] as List?)
            ?.map((e) => e.toString().toLowerCase())
            .toList() ??
        [];
    final tags =
        (data['tags'] as List?)
            ?.map((e) => e.toString().toLowerCase())
            .toList() ??
        [];

    // Match by type (lookingFor: Scholarship, Internship, Fellowship, etc.)
    if (_userInterests.isNotEmpty) {
      if (_userInterests.contains(type) ||
          _userInterests.any((interest) => tags.contains(interest)) ||
          _userInterests.any((interest) => category.contains(interest))) {
        matchScore++;
      }
    }

    // Match by field of interest
    if (_userFields.isNotEmpty) {
      if (_userFields.contains(category) ||
          _userFields.any((f) => fields.contains(f)) ||
          _userFields.any((f) => tags.contains(f))) {
        matchScore++;
      }
    }

    // Match by country
    if (_userCountries.isNotEmpty) {
      if (_userCountries.contains(country) ||
          _userCountries.any((c) => tags.contains(c))) {
        matchScore++;
      }
    }

    // Match by education level
    if (_userLevel != null && _userLevel!.isNotEmpty) {
      if (level.contains(_userLevel!) ||
          _userLevel!.contains(level) ||
          tags.any((t) => t.contains(_userLevel!))) {
        matchScore++;
      }
    }

    return matchScore;
  }

  /// Check if opportunity matches at least 3 user preferences
  bool _matchesUserPreferences(Map<String, dynamic> data) {
    // If user has no preferences set, show all opportunities
    final hasPreferences =
        _userInterests.isNotEmpty ||
        _userFields.isNotEmpty ||
        _userCountries.isNotEmpty ||
        (_userLevel?.isNotEmpty == true);

    if (!hasPreferences) {
      return true;
    }

    // Require at least 3 matching criteria (or all available if less than 3 criteria exist)
    final totalCriteria =
        (_userInterests.isNotEmpty ? 1 : 0) +
        (_userFields.isNotEmpty ? 1 : 0) +
        (_userCountries.isNotEmpty ? 1 : 0) +
        (_userLevel?.isNotEmpty == true ? 1 : 0);

    final requiredMatches = totalCriteria >= 3 ? 3 : totalCriteria;
    final matchScore = _calculateMatchScore(data);

    return matchScore >= requiredMatches;
  }

  @override
  Widget build(BuildContext context) {
    super.build(context); // Required for AutomaticKeepAliveClientMixin
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(
          title: 'Opportunities for You',
          icon: Icons.campaign_rounded,
          iconColor: Colors.orange,
          iconBgColor: Colors.orange.withOpacity(0.1),
          onViewAll: () => Navigator.pushNamed(context, '/scholarship/list'),
        ),
        !_prefsLoaded
            ? const Center(
                child: Padding(
                  padding: EdgeInsets.all(20),
                  child: CircularProgressIndicator(),
                ),
              )
            : StreamBuilder<QuerySnapshot>(
                stream: FirebaseFirestore.instance
                    .collection('opportunities')
                    .orderBy('createdAt', descending: true)
                    .limit(30) // Fetch more to filter client-side
                    .snapshots(),
                builder: (context, snapshot) {
                  if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                    return Padding(
                      padding: const EdgeInsets.all(20),
                      child: Center(
                        child: Text(
                          'No opportunities available',
                          style: TextStyle(color: Colors.grey[600]),
                        ),
                      ),
                    );
                  }

                  // Filter opportunities by user preferences (require 3 matches) AND exclude expired
                  final now = DateTime.now();
                  final filteredOpportunities = snapshot.data!.docs
                      .where((doc) {
                        final data = doc.data() as Map<String, dynamic>;

                        // Filter expired
                        final deadline = data['deadline'];
                        if (deadline != null) {
                          DateTime? dt;
                          if (deadline is Timestamp)
                            dt = deadline.toDate();
                          else if (deadline is String)
                            dt = DateTime.tryParse(deadline);

                          if (dt != null &&
                              dt.add(const Duration(days: 1)).isBefore(now))
                            return false; // Allow expiring today
                        }

                        return _matchesUserPreferences(data);
                      })
                      .take(5)
                      .toList();

                  // If no matches with required criteria, fall back to items with at least 2 matches
                  List<QueryDocumentSnapshot> displayOpportunities;
                  if (filteredOpportunities.isEmpty) {
                    // Sort by match score and show top 5 with at least 2 matches
                    final scoredDocs =
                        snapshot.data!.docs
                            .map((doc) {
                              final data = doc.data() as Map<String, dynamic>;
                              return MapEntry(doc, _calculateMatchScore(data));
                            })
                            .where(
                              (e) => e.value >= 2,
                            ) // Only include items with at least 2 matches
                            .toList()
                          ..sort((a, b) => b.value.compareTo(a.value));
                    displayOpportunities = scoredDocs
                        .take(5)
                        .map((e) => e.key)
                        .toList();
                  } else {
                    displayOpportunities = filteredOpportunities;
                  }

                  // If still no matches and user has preferences, show nothing
                  if (displayOpportunities.isEmpty &&
                      (_userInterests.isNotEmpty ||
                          _userFields.isNotEmpty ||
                          _userCountries.isNotEmpty ||
                          (_userLevel?.isNotEmpty == true))) {
                    return Padding(
                      padding: const EdgeInsets.all(20),
                      child: Center(
                        child: Column(
                          children: [
                            Icon(
                              Icons.search_off,
                              size: 40,
                              color: Colors.grey[400],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'No matching opportunities found',
                              style: TextStyle(color: Colors.grey[600]),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Update your preferences to see more',
                              style: TextStyle(
                                color: Colors.grey[500],
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }

                  return _buildOpportunitiesList(displayOpportunities, isDark);
                },
              ),
      ],
    );
  }

  Widget _buildOpportunitiesList(
    List<QueryDocumentSnapshot> opportunities,
    bool isDark,
  ) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Column(
        children: opportunities.map((doc) {
          final data = doc.data() as Map<String, dynamic>;

          // Parse deadline
          Timestamp? deadlineTimestamp;
          final deadlineData = data['deadline'];
          if (deadlineData is Timestamp) {
            deadlineTimestamp = deadlineData;
          } else if (deadlineData is String) {
            try {
              deadlineTimestamp = Timestamp.fromDate(
                DateTime.parse(deadlineData),
              );
            } catch (e) {
              deadlineTimestamp = null;
            }
          }

          // Get tags
          final tags =
              (data['tags'] as List?)
                  ?.take(2)
                  .map((e) => e.toString())
                  .toList() ??
              [];
          final type = data['type']?.toString() ?? data['category']?.toString();
          if (type != null && type.isNotEmpty && !tags.contains(type)) {
            tags.insert(0, type);
          }

          return _OpportunityListCard(
            title: data['title'] ?? 'Untitled',
            organization: data['organization'] ?? '',
            deadline: deadlineTimestamp,
            imageUrl:
                (data['thumbnailUrl'] != null &&
                    !(data['thumbnailUrl'] as String).contains('picsum.photos'))
                ? data['thumbnailUrl'] as String
                : null,
            tags: tags.take(3).toList(),
            isDark: isDark,
            onTap: () {
              Navigator.pushNamed(
                context,
                '/scholarship/detail',
                arguments: {'id': doc.id, 'data': data},
              );
            },
          );
        }).toList(),
      ),
    );
  }
}

class _OpportunityListCard extends StatelessWidget {
  final String title;
  final String organization;
  final Timestamp? deadline;
  final String? imageUrl;
  final List<String> tags;
  final bool isDark;
  final VoidCallback onTap;

  const _OpportunityListCard({
    required this.title,
    required this.organization,
    this.deadline,
    this.imageUrl,
    required this.tags,
    required this.isDark,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final daysLeft = deadline != null
        ? deadline!.toDate().difference(DateTime.now()).inDays
        : null;

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Thumbnail
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: imageUrl != null
                    ? Image.network(
                        imageUrl!,
                        width: 70,
                        height: 70,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => _buildPlaceholder(),
                      )
                    : _buildPlaceholder(),
              ),
              const SizedBox(width: 12),

              // Content
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Title
                    Text(
                      title,
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                        color: isDark ? Colors.white : Colors.black87,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),

                    // Organization
                    Text(
                      organization,
                      style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 6),

                    // Tags row
                    Row(
                      children: [
                        // Tags
                        ...tags
                            .take(2)
                            .map(
                              (tag) => Container(
                                margin: const EdgeInsets.only(right: 6),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: Theme.of(
                                    context,
                                  ).colorScheme.primary.withOpacity(0.1),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(
                                  tag,
                                  style: TextStyle(
                                    fontSize: 10,
                                    color: Theme.of(
                                      context,
                                    ).colorScheme.primary,
                                  ),
                                ),
                              ),
                            ),

                        const Spacer(),

                        // Deadline countdown
                        if (daysLeft != null)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: daysLeft < 7
                                  ? Colors.red[50]
                                  : Colors.green[50],
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.timer_outlined,
                                  size: 12,
                                  color: daysLeft < 7
                                      ? Colors.red[700]
                                      : Colors.green[700],
                                ),
                                const SizedBox(width: 3),
                                Text(
                                  daysLeft < 0
                                      ? 'Expired'
                                      : daysLeft == 0
                                      ? 'Today!'
                                      : '$daysLeft days',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: daysLeft < 7
                                        ? Colors.red[700]
                                        : Colors.green[700],
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPlaceholder() {
    return Container(
      width: 70,
      height: 70,
      color: Colors.grey[200],
      child: Icon(Icons.school, size: 28, color: Colors.grey[400]),
    );
  }
}
