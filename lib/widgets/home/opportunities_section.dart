import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

class OpportunitiesSection extends StatelessWidget {
  const OpportunitiesSection({super.key});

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
                'Opportunities',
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
          child: StreamBuilder<QuerySnapshot>(
            stream: FirebaseFirestore.instance
                .collection('opportunities')
                .orderBy('createdAt', descending: true)
                .limit(5)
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

              final opportunities = snapshot.data!.docs;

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
            },
          ),
        ),
      ],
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
