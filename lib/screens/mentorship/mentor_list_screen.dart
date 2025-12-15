import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'mentor_profile_screen.dart';
import 'student_mentorships_screen.dart';
import '../../widgets/home/browse_lanes.dart';

class MentorListScreen extends StatefulWidget {
  const MentorListScreen({Key? key}) : super(key: key);

  @override
  State<MentorListScreen> createState() => _MentorListScreenState();
}

class _MentorListScreenState extends State<MentorListScreen> {
  String _searchQuery = '';
  String? _selectedExpertise;
  String? _selectedCareerLevel;

  final List<String> _expertiseOptions = [
    'All',
    'Software Engineering',
    'Data Science',
    'Business',
    'Finance',
    'Marketing',
    'Design',
    'Healthcare',
    'Education',
    'Law',
    'Entrepreneurship',
  ];

  final List<String> _careerLevelOptions = [
    'All',
    'Student',
    'Graduate',
    'Professional',
    'Senior Professional',
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Find a Mentor'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const StudentMentorshipsScreen()),
              );
            },
            icon: const Icon(Icons.chat_bubble_outline, color: Colors.white),
            label: const Text('My Mentors', style: TextStyle(color: Colors.white)),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: Column(
        children: [
          // Search and Filters
          Container(
            padding: const EdgeInsets.all(16),
            color: Colors.grey[100],
            child: Column(
              children: [
                // Search Bar
                TextField(
                  decoration: InputDecoration(
                    hintText: 'Search mentors by name or expertise...',
                    prefixIcon: const Icon(Icons.search),
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide.none,
                    ),
                  ),
                  onChanged: (value) => setState(() => _searchQuery = value.toLowerCase()),
                ),
                const SizedBox(height: 12),
                
                // Filter Chips
                Row(
                  children: [
                    // Expertise Filter
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: 'Expertise',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: BorderSide.none,
                          ),
                          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        ),
                        value: _selectedExpertise,
                        items: _expertiseOptions.map((e) => 
                          DropdownMenuItem(
                            value: e == 'All' ? null : e,
                            child: Text(
                              e,
                              overflow: TextOverflow.ellipsis,
                            ),
                          )
                        ).toList(),
                        onChanged: (value) => setState(() => _selectedExpertise = value),
                      ),
                    ),
                    const SizedBox(width: 12),
                    
                    // Career Level Filter
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: 'Level',
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: BorderSide.none,
                          ),
                          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        ),
                        value: _selectedCareerLevel,
                        items: _careerLevelOptions.map((e) => 
                          DropdownMenuItem(
                            value: e == 'All' ? null : e,
                            child: Text(
                              e,
                              overflow: TextOverflow.ellipsis,
                            ),
                          )
                        ).toList(),
                        onChanged: (value) => setState(() => _selectedCareerLevel = value),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          
          // Mentor List
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: FirebaseFirestore.instance
                  .collection('mentors')
                  .where('status', isEqualTo: 'approved')
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                if (snapshot.hasError) {
                  return Center(
                    child: Text('Error: ${snapshot.error}'),
                  );
                }

                if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.people_outline, size: 64, color: Colors.grey[400]),
                        const SizedBox(height: 16),
                        Text(
                          'No mentors available yet',
                          style: TextStyle(fontSize: 18, color: Colors.grey[600]),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Check back soon!',
                          style: TextStyle(color: Colors.grey[500]),
                        ),
                      ],
                    ),
                  );
                }

                // Filter mentors
                final allMentors = snapshot.data!.docs;
                final filteredMentors = allMentors.where((doc) {
                  final data = doc.data() as Map<String, dynamic>;
                  final name = (data['fullName'] ?? '').toString().toLowerCase();
                  final expertise = data['expertise'] as List<dynamic>? ?? [];
                  final careerLevel = data['careerLevel'] ?? '';

                  // Search filter
                  if (_searchQuery.isNotEmpty && !name.contains(_searchQuery)) {
                    final expertiseMatch = expertise.any((e) => 
                      e.toString().toLowerCase().contains(_searchQuery)
                    );
                    if (!expertiseMatch) return false;
                  }

                  // Expertise filter
                  if (_selectedExpertise != null && 
                      !expertise.contains(_selectedExpertise)) {
                    return false;
                  }

                  // Career level filter
                  if (_selectedCareerLevel != null && 
                      careerLevel != _selectedCareerLevel) {
                    return false;
                  }

                  return true;
                }).toList();

                if (filteredMentors.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.search_off, size: 64, color: Colors.grey[400]),
                        const SizedBox(height: 16),
                        Text(
                          'No mentors match your filters',
                          style: TextStyle(fontSize: 18, color: Colors.grey[600]),
                        ),
                        const SizedBox(height: 8),
                        TextButton(
                          onPressed: () => setState(() {
                            _searchQuery = '';
                            _selectedExpertise = null;
                            _selectedCareerLevel = null;
                          }),
                          child: const Text('Clear filters'),
                        ),
                      ],
                    ),
                  );
                }

                return SingleChildScrollView(
                  child: Column(
                    children: [
                      // Browse by Interest section
                      const BrowseLanes(),
                      const SizedBox(height: 8),
                      // Search results header
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                        child: Row(
                          children: [
                            Text(
                              '${filteredMentors.length} mentors found',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                                color: Colors.grey[700],
                              ),
                            ),
                          ],
                        ),
                      ),
                      // Mentor cards
                      ListView.builder(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        itemCount: filteredMentors.length,
                        itemBuilder: (context, index) {
                          final mentorDoc = filteredMentors[index];
                          final mentorData = mentorDoc.data() as Map<String, dynamic>;
                          final mentorId = mentorDoc.id;

                          return _MentorCard(
                            mentorId: mentorId,
                            mentorData: mentorData,
                          );
                        },
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _MentorCard extends StatelessWidget {
  final String mentorId;
  final Map<String, dynamic> mentorData;

  const _MentorCard({
    required this.mentorId,
    required this.mentorData,
  });

  @override
  Widget build(BuildContext context) {
    final expertise = (mentorData['expertise'] as List<dynamic>?) ?? [];
    final mentorshipFocus = (mentorData['mentorshipFocus'] as List<dynamic>?) ?? [];
    final rating = (mentorData['rating'] as num?)?.toDouble() ?? 5.0;
    final totalMentees = mentorData['totalMentees'] ?? 0;

    return Card(
      elevation: 2,
      margin: const EdgeInsets.only(bottom: 16),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: () {
          // Navigate to mentor profile
          Navigator.pushNamed(
            context,
            '/mentor/profile',
            arguments: {'mentorId': mentorId, 'mentorData': mentorData},
          );
        },
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Profile Picture
              CircleAvatar(
                radius: 36,
                backgroundImage: mentorData['profilePicture'] != null
                    ? NetworkImage(mentorData['profilePicture'])
                    : null,
                child: mentorData['profilePicture'] == null
                    ? const Icon(Icons.person, size: 36)
                    : null,
              ),
              const SizedBox(width: 16),
              
              // Details
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Name and Rating
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            mentorData['fullName'] ?? 'Unknown',
                            style: const TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.star, color: Colors.amber, size: 18),
                            const SizedBox(width: 4),
                            Text(
                              rating.toStringAsFixed(1),
                              style: const TextStyle(fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    
                    // Career Level and Experience
                    Text(
                      '${mentorData['careerLevel'] ?? 'Professional'} • ${mentorData['experienceRange'] ?? 'N/A'} years',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                    const SizedBox(height: 4),
                    
                    // Mentees Count
                    Text(
                      '$totalMentees mentees helped',
                      style: TextStyle(color: Colors.grey[600], fontSize: 13),
                    ),
                    const SizedBox(height: 8),
                    
                    // Expertise Tags
                    if (expertise.isNotEmpty)
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: expertise.take(3).map((skill) => 
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(
                              color: Colors.deepPurple[50],
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Text(
                              skill.toString(),
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.deepPurple[700],
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          )
                        ).toList(),
                      ),
                    const SizedBox(height: 8),
                    
                    // Mentorship Focus
                    if (mentorshipFocus.isNotEmpty)
                      Text(
                        'Specializes in: ${mentorshipFocus.take(2).join(", ")}',
                        style: TextStyle(
                          fontSize: 13,
                          color: Colors.grey[700],
                          fontStyle: FontStyle.italic,
                        ),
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
}
