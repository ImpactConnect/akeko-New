import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

class OpportunitiesSection extends StatefulWidget {
  const OpportunitiesSection({super.key});

  @override
  State<OpportunitiesSection> createState() => _OpportunitiesSectionState();
}

class _OpportunitiesSectionState extends State<OpportunitiesSection> {
  List<String> _userInterests = []; // From lookingFor (Scholarship, Internship, etc.)
  List<String> _userFields = []; // From opportunityPreferences.field
  List<String> _userCountries = []; // From opportunityPreferences.country
  bool _prefsLoaded = false;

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
      final doc = await FirebaseFirestore.instance.collection('users').doc(uid).get();
      if (doc.exists && mounted) {
        final data = doc.data() ?? {};
        
        // Extract 'lookingFor' - opportunity types user is interested in
        final lookingFor = data['lookingFor'];
        if (lookingFor is List) {
          _userInterests = lookingFor.map((e) => e.toString().toLowerCase()).toList();
        }
        
        // Extract opportunity preferences
        final prefs = data['opportunityPreferences'];
        if (prefs is Map) {
          final fields = prefs['field'];
          if (fields is List) {
            _userFields = fields.map((e) => e.toString().toLowerCase()).toList();
          }
          final countries = prefs['country'];
          if (countries is List) {
            _userCountries = countries.map((e) => e.toString().toLowerCase()).toList();
          }
        }
        
        setState(() => _prefsLoaded = true);
      } else {
        setState(() => _prefsLoaded = true);
      }
    } catch (e) {
      debugPrint('[OpportunitiesSection] Error loading preferences: $e');
      setState(() => _prefsLoaded = true);
    }
  }

  /// Check if an opportunity matches user preferences
  bool _matchesUserPreferences(Map<String, dynamic> data) {
    // If user has no preferences set, show all opportunities
    if (_userInterests.isEmpty && _userFields.isEmpty && _userCountries.isEmpty) {
      return true;
    }

    // Get opportunity tags
    final category = (data['category'] ?? '').toString().toLowerCase();
    final type = (data['type'] ?? '').toString().toLowerCase();
    final country = (data['country'] ?? '').toString().toLowerCase();
    final fields = (data['fields'] as List?)?.map((e) => e.toString().toLowerCase()).toList() ?? [];
    final tags = (data['tags'] as List?)?.map((e) => e.toString().toLowerCase()).toList() ?? [];

    // Match by type (lookingFor: Scholarship, Internship, Fellowship, etc.)
    bool typeMatch = _userInterests.isEmpty ||
        _userInterests.contains(type) ||
        _userInterests.any((interest) => tags.contains(interest)) ||
        _userInterests.any((interest) => category.contains(interest));

    // Match by field of interest
    bool fieldMatch = _userFields.isEmpty ||
        _userFields.contains(category) ||
        _userFields.any((f) => fields.contains(f)) ||
        _userFields.any((f) => tags.contains(f));

    // Match by country
    bool countryMatch = _userCountries.isEmpty ||
        _userCountries.contains(country) ||
        _userCountries.any((c) => tags.contains(c));

    // Return true if any match condition is satisfied
    return typeMatch || fieldMatch || countryMatch;
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Opportunities for You',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                ),
              ),
              TextButton(
                onPressed: () {
                  Navigator.pushNamed(context, '/scholarship/list');
                },
                child: const Text('View All'),
              ),
            ],
          ),
        ),
        SizedBox(
          height: 240,
          child: !_prefsLoaded
              ? const Center(child: CircularProgressIndicator())
              : StreamBuilder<QuerySnapshot>(
                  stream: FirebaseFirestore.instance
                      .collection('opportunities')
                      .orderBy('createdAt', descending: true)
                      .limit(20) // Fetch more to filter client-side
                      .snapshots(),
                  builder: (context, snapshot) {
                    if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                      return Center(
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Text(
                            'No opportunities available',
                            style: TextStyle(color: Colors.grey[600]),
                          ),
                        ),
                      );
                    }

                    // Filter opportunities by user preferences
                    final filteredOpportunities = snapshot.data!.docs.where((doc) {
                      final data = doc.data() as Map<String, dynamic>;
                      return _matchesUserPreferences(data);
                    }).take(5).toList(); // Show max 5 matching ones

                    if (filteredOpportunities.isEmpty) {
                      // Show all if no matches
                      final allOpportunities = snapshot.data!.docs.take(5).toList();
                      return _buildOpportunitiesList(allOpportunities);
                    }

                    return _buildOpportunitiesList(filteredOpportunities);
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildOpportunitiesList(List<QueryDocumentSnapshot> opportunities) {
    return ListView.builder(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      scrollDirection: Axis.horizontal,
      itemCount: opportunities.length,
      itemBuilder: (context, index) {
        final data = opportunities[index].data() as Map<String, dynamic>;

        // Parse deadline - handle both String and Timestamp
        Timestamp? deadlineTimestamp;
        final deadlineData = data['deadline'];
        if (deadlineData is Timestamp) {
          deadlineTimestamp = deadlineData;
        } else if (deadlineData is String) {
          try {
            deadlineTimestamp = Timestamp.fromDate(DateTime.parse(deadlineData));
          } catch (e) {
            deadlineTimestamp = null;
          }
        }

        return _OpportunityCard(
          title: data['title'] ?? 'Untitled',
          organization: data['organization'] ?? '',
          deadline: deadlineTimestamp,
          imageUrl: data['thumbnailUrl'],
          onTap: () {
            Navigator.pushNamed(
              context,
              '/scholarship/detail',
              arguments: {
                'id': opportunities[index].id,
                'data': data,
              },
            );
          },
        );
      },
    );
  }
}

class _OpportunityCard extends StatelessWidget {
  final String title;
  final String organization;
  final Timestamp? deadline;
  final String? imageUrl;
  final VoidCallback onTap;

  const _OpportunityCard({
    required this.title,
    required this.organization,
    this.deadline,
    this.imageUrl,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final daysLeft = deadline != null
        ? deadline!.toDate().difference(DateTime.now()).inDays
        : null;

    return Container(
      width: 170,
      margin: const EdgeInsets.only(right: 12),
      child: Card(
        elevation: 2,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Image
              ClipRRect(
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(12),
                ),
                child: imageUrl != null
                    ? Image.network(
                        imageUrl!,
                        height: 90,
                        width: double.infinity,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => _PlaceholderImage(),
                      )
                    : _PlaceholderImage(),
              ),
              // Content
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(10, 10, 10, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Title - allows up to 5 lines, shrinking if needed
                      Flexible(
                        fit: FlexFit.loose,
                        child: Text(
                          title,
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                            height: 1.2,
                          ),
                          maxLines: 5,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(height: 6),
                      // Organization
                      Text(
                        organization,
                        style: TextStyle(
                          fontSize: 11,
                          color: Colors.grey[700],
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (daysLeft != null) ...[
                        const SizedBox(height: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: daysLeft < 7 ? Colors.red[50] : Colors.green[50],
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            daysLeft < 0
                                ? 'Expired'
                                : daysLeft == 0
                                    ? 'Today!'
                                    : '$daysLeft days left',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                              color: daysLeft < 7 ? Colors.red[700] : Colors.green[700],
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PlaceholderImage extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      height: 90,
      width: double.infinity,
      color: Colors.grey[200],
      child: Icon(
        Icons.school,
        size: 40,
        color: Colors.grey[400],
      ),
    );
  }
}
