import 'package:flutter/material.dart';

class QuickActionsGrid extends StatelessWidget {
  const QuickActionsGrid({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Quick Actions',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 16),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 3,
            mainAxisSpacing: 16,
            crossAxisSpacing: 16,
            childAspectRatio: 1.0,
            children: [
              _QuickActionCard(
                icon: Icons.people,
                label: 'Find a Mentor',
                color: const Color(0xFF6B46C1),
                onTap: () {
                  Navigator.pushNamed(context, '/mentor/list');
                },
              ),
              _QuickActionCard(
                icon: Icons.psychology,
                label: 'AI Tutor',
                color: const Color(0xFF0891B2),
                onTap: () {
                  Navigator.pushNamed(context, '/tutor/home');
                },
              ),
              _QuickActionCard(
                icon: Icons.description,
                label: 'AI Resume',
                color: const Color(0xFFDC2626),
                onTap: () {
                  Navigator.pushNamed(context, '/resume/builder');
                },
              ),
              _QuickActionCard(
                icon: Icons.quiz,
                label: 'AI Exam Prep',
                color: const Color(0xFF059669),
                onTap: () {
                  Navigator.pushNamed(context, '/exam_prep/intro');
                },
              ),
              _QuickActionCard(
                icon: Icons.work,
                label: 'AI Career Advisor',
                color: const Color(0xFF7C3AED),
                onTap: () {
                  Navigator.pushNamed(context, '/assessment/intro');
                },
              ),
              _QuickActionCard(
                icon: Icons.forum,
                label: 'Community',
                color: const Color(0xFFDB2777),
                onTap: () {
                  Navigator.pushNamed(context, '/community');
                },
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickActionCard({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: color.withOpacity(0.1),
              shape: BoxShape.circle,
            ),
            child: Icon(
              icon,
              size: 28,
              color: color,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            label,
            style: TextStyle(
              color: Colors.grey[800],
              fontSize: 11,
              fontWeight: FontWeight.w500,
            ),
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}
