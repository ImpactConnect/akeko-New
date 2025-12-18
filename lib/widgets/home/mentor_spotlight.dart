import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class MentorSpotlight extends StatelessWidget {
  const MentorSpotlight({super.key});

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
                'Mentor Spotlight',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                ),
              ),
              TextButton(
                onPressed: () {
                  Navigator.pushNamed(context, '/mentorship');
                },
                child: const Text('View All'),
              ),
            ],
          ),
        ),
        SizedBox(
          height: 200,
          child: StreamBuilder<QuerySnapshot>(
            stream: FirebaseFirestore.instance
                .collection('mentors')
                .where('isActive', isEqualTo: true)
                .orderBy('rating', descending: true)
                .limit(10)
                .snapshots(),
            builder: (context, snapshot) {
              if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                return Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(
                      'No featured mentors yet',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  ),
                );
              }

              final mentors = snapshot.data!.docs;

              return ListView.builder(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                scrollDirection: Axis.horizontal,
                itemCount: mentors.length,
                itemBuilder: (context, index) {
                  final data = mentors[index].data() as Map<String, dynamic>;
                  return _MentorCard(
                    name: data['fullName'] ?? 'Unknown',
                    title: data['currentJobTitle'] ?? '',
                    company: data['currentCompany'] ?? '',
                    rating: (data['rating'] as num?)?.toDouble() ?? 5.0,
                    totalReviews: data['totalReviews'] ?? 0,
                    imageUrl: data['profilePicture'],
                    expertise: List<String>.from(data['expertise'] ?? []),
                    onTap: () {
                      try {
                        print('=== MENTOR CARD TAP DEBUG ===' );
                        print('Mentor ID: ${mentors[index].id}');
                        print('Mentor Data keys: ${data.keys.toList()}');
                        print('fullName: ${data['fullName']}');
                        print('Navigating to /mentor/profile...');
                        
                        Navigator.pushNamed(
                          context,
                          '/mentor/profile',
                          arguments: {
                            'mentorId': mentors[index].id,
                            'mentorData': data,
                          },
                        ).then((_) {
                          print('Navigation completed successfully');
                        }).catchError((e, stackTrace) {
                          print('Navigation error: $e');
                          print('Stack trace: $stackTrace');
                        });
                      } catch (e, stackTrace) {
                        print('=== MENTOR CARD TAP ERROR ===');
                        print('Error: $e');
                        print('Stack trace: $stackTrace');
                      }
                    },
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

class _MentorCard extends StatelessWidget {
  final String name;
  final String title;
  final String company;
  final double rating;
  final int totalReviews;
  final String? imageUrl;
  final List<String> expertise;
  final VoidCallback onTap;

  const _MentorCard({
    required this.name,
    required this.title,
    required this.company,
    required this.rating,
    required this.totalReviews,
    this.imageUrl,
    required this.expertise,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    // Get primary focus from expertise
    final primaryFocus = expertise.isNotEmpty ? expertise.first : 'Mentor';

    return Container(
      width: 160,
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
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              // Image with rating overlay
              Stack(
                children: [
                  // Profile Image
                  ClipRRect(
                    borderRadius: const BorderRadius.vertical(
                      top: Radius.circular(12),
                    ),
                    child: imageUrl != null && imageUrl!.isNotEmpty
                        ? Image.network(
                            imageUrl!,
                            height: 120,
                            width: double.infinity,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => _PlaceholderAvatar(),
                          )
                        : _PlaceholderAvatar(),
                  ),
                  // Rating badge in top-right corner
                  Positioned(
                    top: 8,
                    right: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(8),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withOpacity(0.1),
                            blurRadius: 4,
                            offset: const Offset(0, 2),
                          ),
                        ],
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            Icons.star,
                            size: 14,
                            color: Colors.amber,
                          ),
                          const SizedBox(width: 2),
                          Text(
                            rating.toStringAsFixed(1),
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              // Content below image
              Padding(
                padding: const EdgeInsets.all(8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // Name (max 2 lines)
                    Text(
                      name,
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    // Focus area
                    Text(
                      primaryFocus,
                      style: TextStyle(
                        fontSize: 11,
                        color: Colors.grey[600],
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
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

class _PlaceholderAvatar extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      height: 120,
      width: double.infinity,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            const Color(0xFF6B46C1),
            const Color(0xFF6B46C1).withOpacity(0.7),
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      child: const Icon(
        Icons.person,
        size: 50,
        color: Colors.white,
      ),
    );
  }
}
