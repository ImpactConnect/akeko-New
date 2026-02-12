import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'student_mentorships_screen.dart';

class MentorListScreen extends StatefulWidget {
  final String? initialQuery;

  const MentorListScreen({super.key, this.initialQuery});

  @override
  State<MentorListScreen> createState() => _MentorListScreenState();
}

class _MentorListScreenState extends State<MentorListScreen> {
  late String _searchQuery;
  late TextEditingController _searchController;
  String? _selectedCategory;
  List<QueryDocumentSnapshot> _allMentors = [];
  bool _isLoading = true;
  bool _isCategoryExpanded = false;

  // Professional field categories (must match mentor registration options)
  final List<Map<String, dynamic>> _categories = [
    {
      'name': 'Technology & Software',
      'icon': Icons.computer,
      'color': const Color(0xFF6366F1),
    },
    {
      'name': 'Finance & Banking',
      'icon': Icons.account_balance,
      'color': const Color(0xFF3B82F6),
    },
    {
      'name': 'Healthcare & Medicine',
      'icon': Icons.health_and_safety,
      'color': const Color(0xFFEF4444),
    },
    {
      'name': 'Education & Academia',
      'icon': Icons.school,
      'color': const Color(0xFF14B8A6),
    },
    {
      'name': 'Business & Consulting',
      'icon': Icons.business_center,
      'color': const Color(0xFFF59E0B),
    },
    {
      'name': 'Marketing & Advertising',
      'icon': Icons.campaign,
      'color': const Color(0xFFEC4899),
    },
    {
      'name': 'Law & Legal Services',
      'icon': Icons.gavel,
      'color': const Color(0xFF64748B),
    },
    {
      'name': 'Engineering & Manufacturing',
      'icon': Icons.precision_manufacturing,
      'color': const Color(0xFF059669),
    },
    {
      'name': 'Creative Arts & Design',
      'icon': Icons.palette,
      'color': const Color(0xFF8B5CF6),
    },
    {
      'name': 'Media & Entertainment',
      'icon': Icons.movie,
      'color': const Color(0xFFE11D48),
    },
    {
      'name': 'Government & Public Service',
      'icon': Icons.account_balance_wallet,
      'color': const Color(0xFF0891B2),
    },
    {
      'name': 'Real Estate & Construction',
      'icon': Icons.home_work,
      'color': const Color(0xFFCA8A04),
    },
    {
      'name': 'Agriculture & Environment',
      'icon': Icons.eco,
      'color': const Color(0xFF16A34A),
    },
    {
      'name': 'Non-Profit & Social Impact',
      'icon': Icons.volunteer_activism,
      'color': const Color(0xFFDB2777),
    },
    {
      'name': 'Entrepreneurship & Startups',
      'icon': Icons.rocket_launch,
      'color': const Color(0xFFF97316),
    },
  ];

  @override
  void initState() {
    super.initState();
    _searchQuery = widget.initialQuery ?? '';
    _searchController = TextEditingController(text: _searchQuery);
    _loadMentors();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadMentors() async {
    try {
      final snapshot = await FirebaseFirestore.instance
          .collection('mentors')
          .where('status', isEqualTo: 'approved')
          .get();

      if (mounted) {
        setState(() {
          _allMentors = snapshot.docs;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  List<QueryDocumentSnapshot> _getFilteredMentors() {
    return _allMentors.where((doc) {
      final data = doc.data() as Map<String, dynamic>?;
      if (data == null) return false;

      // Search filter
      if (_searchQuery.isNotEmpty) {
        final name = (data['fullName'] ?? '').toString().toLowerCase();
        final professionalField = (data['professionalField'] ?? '')
            .toString()
            .toLowerCase();
        final expertise = (data['expertise'] as List<dynamic>? ?? [])
            .map((e) => e.toString().toLowerCase())
            .toList();
        final bio = (data['bio'] ?? '').toString().toLowerCase();
        final jobTitle = (data['currentJobTitle'] ?? '')
            .toString()
            .toLowerCase();
        final company = (data['company'] ?? '').toString().toLowerCase();
        final careerLevel = (data['careerLevel'] ?? '')
            .toString()
            .toLowerCase();
        final query = _searchQuery.toLowerCase();

        if (!name.contains(query) &&
            !professionalField.contains(query) &&
            !expertise.any((e) => e.contains(query)) &&
            !bio.contains(query) &&
            !jobTitle.contains(query) &&
            !company.contains(query) &&
            !careerLevel.contains(query)) {
          return false;
        }
      }

      // Category filter - check professionalField
      if (_selectedCategory != null) {
        final professionalField = data['professionalField']?.toString() ?? '';
        final customField = data['professionalBackground']?.toString() ?? '';

        // Match either the selected field or custom field if "Other" was selected
        if (professionalField != _selectedCategory &&
            !customField.toLowerCase().contains(
              _selectedCategory!.toLowerCase(),
            )) {
          return false;
        }
      }

      return true;
    }).toList();
  }

  List<QueryDocumentSnapshot> _getTopRatedMentors() {
    final sorted = List<QueryDocumentSnapshot>.from(_allMentors)
      ..sort((a, b) {
        final aData = a.data() as Map<String, dynamic>? ?? {};
        final bData = b.data() as Map<String, dynamic>? ?? {};
        final aRating = (aData['rating'] as num?)?.toDouble() ?? 0;
        final bRating = (bData['rating'] as num?)?.toDouble() ?? 0;
        return bRating.compareTo(aRating);
      });
    return sorted.take(5).toList();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Find a Mentor'),
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => const StudentMentorshipsScreen(),
                ),
              );
            },
            icon: Icon(
              Icons.chat_bubble_outline,
              color: isDark ? Colors.white70 : Colors.grey[700],
              size: 20,
            ),
            label: Text(
              'My Mentors',
              style: TextStyle(
                color: isDark ? Colors.white70 : Colors.grey[700],
              ),
            ),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: Column(
        children: [
          // Search card
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF252536) : Colors.white,
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withOpacity(isDark ? 0.3 : 0.1),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Text(
                  'Connect with industry experts',
                  style: TextStyle(
                    color: isDark ? Colors.grey[400] : Colors.grey[600],
                    fontSize: 14,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _searchController,
                  onChanged: (value) => setState(() => _searchQuery = value),
                  decoration: InputDecoration(
                    hintText: 'Search by name, industry, or career...',
                    prefixIcon: Icon(
                      Icons.search,
                      color: theme.colorScheme.primary,
                    ),
                    suffixIcon: _searchQuery.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.clear),
                            onPressed: () => setState(() => _searchQuery = ''),
                          )
                        : null,
                    filled: true,
                    fillColor: isDark
                        ? const Color(0xFF1E1E2E)
                        : Colors.grey[100],
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide.none,
                    ),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 14,
                    ),
                  ),
                ),
              ],
            ),
          ),

          // Content
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _loadMentors,
                    child: ListView(
                      padding: const EdgeInsets.only(top: 16),
                      children: [
                        // Top Rated Section
                        if (_allMentors.isNotEmpty &&
                            _selectedCategory == null &&
                            _searchQuery.isEmpty) ...[
                          _buildTopRatedSection(),
                          const SizedBox(height: 24),
                        ],

                        // Category Grid Filter
                        _buildCategoryGrid(),
                        const SizedBox(height: 24),

                        // All Mentors Section
                        _buildAllMentorsSection(),

                        const SizedBox(height: 40),
                      ],
                    ),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildTopRatedSection() {
    final topMentors = _getTopRatedMentors();
    if (topMentors.isEmpty) return const SizedBox.shrink();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFFFFD700), Color(0xFFFFA500)],
                  ),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.star, color: Colors.white, size: 18),
              ),
              const SizedBox(width: 12),
              const Text(
                'Top Rated Mentors',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        SizedBox(
          height: 220,
          child: ListView.builder(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            scrollDirection: Axis.horizontal,
            itemCount: topMentors.length,
            itemBuilder: (context, index) {
              final data =
                  topMentors[index].data() as Map<String, dynamic>? ?? {};
              return _MentorCard(
                mentorId: topMentors[index].id,
                mentorData: data,
                accentColor: Colors.amber,
                isTopRated: true,
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildCategoryGrid() {
    final theme = Theme.of(context);

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          initiallyExpanded: _isCategoryExpanded,
          onExpansionChanged: (expanded) {
            setState(() => _isCategoryExpanded = expanded);
          },
          leading: Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: theme.colorScheme.primary.withAlpha(25),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(
              Icons.filter_list,
              color: theme.colorScheme.primary,
              size: 20,
            ),
          ),
          title: Row(
            children: [
              Text(
                'Filter by Industry',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: theme.colorScheme.onSurface,
                ),
              ),
              if (_selectedCategory != null) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primary,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Text(
                    '1',
                    style: TextStyle(color: Colors.white, fontSize: 12),
                  ),
                ),
              ],
            ],
          ),
          trailing: _selectedCategory != null
              ? TextButton(
                  onPressed: () => setState(() => _selectedCategory = null),
                  child: Text(
                    'Clear',
                    style: TextStyle(color: theme.colorScheme.primary),
                  ),
                )
              : Icon(
                  _isCategoryExpanded ? Icons.expand_less : Icons.expand_more,
                  color: theme.colorScheme.primary,
                ),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _categories.map((cat) {
                  final isSelected = _selectedCategory == cat['name'];
                  final color = cat['color'] as Color;

                  return FilterChip(
                    selected: isSelected,
                    avatar: Icon(
                      cat['icon'] as IconData,
                      size: 16,
                      color: isSelected ? Colors.white : color,
                    ),
                    label: Text(
                      cat['name'] as String,
                      style: TextStyle(
                        fontSize: 11,
                        color: isSelected ? Colors.white : Colors.black87,
                      ),
                    ),
                    backgroundColor: color.withAlpha(25),
                    selectedColor: color,
                    checkmarkColor: Colors.white,
                    side: BorderSide(
                      color: isSelected ? color : color.withAlpha(80),
                    ),
                    visualDensity: VisualDensity.compact,
                    onSelected: (selected) {
                      setState(() {
                        _selectedCategory = selected
                            ? cat['name'] as String
                            : null;
                      });
                    },
                  );
                }).toList(),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAllMentorsSection() {
    final filteredMentors = _getFilteredMentors();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(
            children: [
              Icon(Icons.people, color: Theme.of(context).colorScheme.primary),
              const SizedBox(width: 8),
              Text(
                _selectedCategory != null
                    ? '$_selectedCategory Mentors'
                    : 'All Mentors',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const Spacer(),
              Text(
                '${filteredMentors.length} found',
                style: TextStyle(color: Colors.grey[600], fontSize: 13),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),

        if (filteredMentors.isEmpty)
          Padding(
            padding: const EdgeInsets.all(32),
            child: Center(
              child: Column(
                children: [
                  Icon(Icons.search_off, size: 64, color: Colors.grey[400]),
                  const SizedBox(height: 16),
                  Text(
                    'No mentors found',
                    style: TextStyle(fontSize: 16, color: Colors.grey[600]),
                  ),
                  if (_selectedCategory != null || _searchQuery.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    TextButton(
                      onPressed: () => setState(() {
                        _selectedCategory = null;
                        _searchQuery = '';
                      }),
                      child: const Text('Clear filters'),
                    ),
                  ],
                ],
              ),
            ),
          )
        else
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.symmetric(horizontal: 16),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              childAspectRatio: 0.72,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
            ),
            itemCount: filteredMentors.length,
            itemBuilder: (context, index) {
              final doc = filteredMentors[index];
              final data = doc.data() as Map<String, dynamic>? ?? {};
              return _MentorCard(
                mentorId: doc.id,
                mentorData: data,
                accentColor: Theme.of(context).colorScheme.primary,
              );
            },
          ),
      ],
    );
  }
}

// Mentor Card Widget
class _MentorCard extends StatelessWidget {
  final String mentorId;
  final Map<String, dynamic> mentorData;
  final Color accentColor;
  final bool isTopRated;

  const _MentorCard({
    required this.mentorId,
    required this.mentorData,
    required this.accentColor,
    this.isTopRated = false,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final rating = (mentorData['rating'] as num?)?.toDouble() ?? 5.0;
    final photoUrl = mentorData['photoUrl'] as String?;
    final name = mentorData['fullName']?.toString() ?? 'Unknown';
    final profession =
        mentorData['professionalField']?.toString() ??
        mentorData['professionalBackground']?.toString() ??
        mentorData['currentJobTitle']?.toString() ??
        mentorData['careerLevel']?.toString() ??
        'Professional';
    final mentorshipFocus =
        (mentorData['mentorshipFocus'] as List<dynamic>?)?.take(2).toList() ??
        [];

    return Container(
      width: isTopRated ? 160 : null,
      margin: isTopRated ? const EdgeInsets.only(right: 12) : null,
      child: Card(
        elevation: 3,
        shadowColor: accentColor.withAlpha(50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        child: InkWell(
          onTap: () {
            Navigator.pushNamed(
              context,
              '/mentor/profile',
              arguments: {'mentorId': mentorId, 'mentorData': mentorData},
            );
          },
          borderRadius: BorderRadius.circular(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Photo with rating badge
              Stack(
                children: [
                  ClipRRect(
                    borderRadius: const BorderRadius.vertical(
                      top: Radius.circular(16),
                    ),
                    child: photoUrl != null && photoUrl.isNotEmpty
                        ? CachedNetworkImage(
                            imageUrl: photoUrl,
                            height: 100,
                            width: double.infinity,
                            fit: BoxFit.cover,
                            placeholder: (_, __) => _buildPlaceholder(),
                            errorWidget: (_, __, ___) => _buildPlaceholder(),
                          )
                        : _buildPlaceholder(),
                  ),
                  // Rating badge
                  Positioned(
                    top: 8,
                    right: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black54,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.star, size: 12, color: Colors.amber),
                          const SizedBox(width: 2),
                          Text(
                            rating.toStringAsFixed(1),
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  // Top rated badge
                  if (isTopRated)
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [Color(0xFFFFD700), Color(0xFFFFA500)],
                          ),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.verified, size: 10, color: Colors.white),
                            SizedBox(width: 2),
                            Text(
                              'TOP',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 9,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),

              // Details
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      // Full Name (wrapped)
                      Flexible(
                        child: Text(
                          name,
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(height: 2),

                      // Profession
                      Text(
                        profession,
                        style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),

                      const SizedBox(height: 4),

                      // Mentorship Focus Tag (just one)
                      if (mentorshipFocus.isNotEmpty)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: theme.colorScheme.primary.withAlpha(20),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            mentorshipFocus.first.toString(),
                            style: TextStyle(
                              fontSize: 9,
                              color: theme.colorScheme.primary,
                              fontWeight: FontWeight.w500,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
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

  Widget _buildPlaceholder() {
    return Container(
      height: 100,
      width: double.infinity,
      color: accentColor.withAlpha(30),
      child: Icon(Icons.person, size: 40, color: accentColor.withAlpha(130)),
    );
  }
}
