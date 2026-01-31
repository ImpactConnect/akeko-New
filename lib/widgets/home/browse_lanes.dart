import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class BrowseLanes extends StatelessWidget {
  const BrowseLanes({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 16, 20, 12),
          child: Text(
            'Browse by Interest',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        _BrowseLane(
          title: 'Tech & Engineering',
          icon: Icons.computer,
          color: const Color(0xFF4F46E5),
          query: FirebaseFirestore.instance
              .collection('mentors')
              .where('expertise', arrayContains: 'Technology')
              .limit(10),
        ),
        const SizedBox(height: 16),
        _BrowseLane(
          title: 'Business & Finance',
          icon: Icons.business_center,
          color: const Color(0xFF059669),
          query: FirebaseFirestore.instance
              .collection('mentors')
              .where('expertise', arrayContains: 'Business')
              .limit(10),
        ),
        const SizedBox(height: 16),
        _BrowseLane(
          title: 'Arts & Creative',
          icon: Icons.palette,
          color: const Color(0xFFDB2777),
          query: FirebaseFirestore.instance
              .collection('mentors')
              .where('expertise', arrayContains: 'Arts')
              .limit(10),
        ),
      ],
    );
  }
}

class _BrowseLane extends StatelessWidget {
  final String title;
  final IconData icon;
  final Color color;
  final Query query;

  const _BrowseLane({
    required this.title,
    required this.icon,
    required this.color,
    required this.query,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Row(
            children: [
              Icon(icon, color: color, size: 20),
              const SizedBox(width: 8),
              Text(
                title,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const Spacer(),
              TextButton(
                onPressed: () {
                  // TODO: Navigate to filtered view
                },
                child: const Text('View All'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 180,
          child: StreamBuilder<QuerySnapshot>(
            stream: query.snapshots(),
            builder: (context, snapshot) {
              if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                return Center(
                  child: Text(
                    'No mentors found',
                    style: TextStyle(color: Colors.grey[600]),
                  ),
                );
              }

              final items = snapshot.data!.docs;

              return ListView.builder(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                scrollDirection: Axis.horizontal,
                itemCount: items.length,
                itemBuilder: (context, index) {
                  final data = items[index].data() as Map<String, dynamic>;
                  return _MentorCard(
                    name: data['fullName'] ?? 'Unknown',
                    title: data['currentJobTitle'] ?? '',
                    rating: (data['rating'] as num?)?.toDouble() ?? 5.0,
                    imageUrl: data['photoUrl'],
                    onTap: () {
                      Navigator.pushNamed(
                        context,
                        '/mentor-profile',
                        arguments: {
                          'mentorId': items[index].id,
                          'mentorData': data,
                        },
                      );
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
  final double rating;
  final String? imageUrl;
  final VoidCallback onTap;

  const _MentorCard({
    required this.name,
    required this.title,
    required this.rating,
    this.imageUrl,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 140,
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
                        height: 100,
                        width: double.infinity,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => _PlaceholderImage(),
                      )
                    : _PlaceholderImage(),
              ),
              Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey[600],
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        const Icon(
                          Icons.star,
                          size: 14,
                          color: Colors.amber,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          rating.toStringAsFixed(1),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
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
}

class _PlaceholderImage extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      height: 100,
      width: double.infinity,
      color: Colors.grey[200],
      child: Icon(
        Icons.person,
        size: 48,
        color: Colors.grey[400],
      ),
    );
  }
}
