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
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.0,
            children: [
              _QuickActionCard(
                icon: Icons.people,
                label: 'Find a Mentor',
                gradient: const LinearGradient(
                  colors: [Color(0xFF6B46C1), Color(0xFF4F46E5)],
                ),
                onTap: () {
                  Navigator.pushNamed(context, '/mentorship');
                },
              ),
              _QuickActionCard(
                icon: Icons.psychology,
                label: 'AI Tutor',
                gradient: const LinearGradient(
                  colors: [Color(0xFF0891B2), Color(0xFF06B6D4)],
                ),
                onTap: () {
                  Navigator.pushNamed(context, '/ai-tutor');
                },
              ),
              _QuickActionCard(
                icon: Icons.description,
                label: 'Resume Builder',
                gradient: const LinearGradient(
                  colors: [Color(0xFFDC2626), Color(0xFFF59E0B)],
                ),
                onTap: () {
                  Navigator.pushNamed(context, '/resume/start');
                },
              ),
              _QuickActionCard(
                icon: Icons.quiz,
                label: 'Exam Prep',
                gradient: const LinearGradient(
                  colors: [Color(0xFF059669), Color(0xFF10B981)],
                ),
                onTap: () {
                  Navigator.pushNamed(context, '/exam-prep');
                },
              ),
              _QuickActionCard(
                icon: Icons.work,
                label: 'Career Guide',
                gradient: const LinearGradient(
                  colors: [Color(0xFF7C3AED), Color(0xFFA855F7)],
                ),
                onTap: () {
                  Navigator.pushNamed(context, '/career-advisor');
                },
              ),
              _QuickActionCard(
                icon: Icons.forum,
                label: 'Community',
                gradient: const LinearGradient(
                  colors: [Color(0xFFDB2777), Color(0xFFEC4899)],
                ),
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
  final LinearGradient gradient;
  final VoidCallback onTap;

  const _QuickActionCard({
    required this.icon,
    required this.label,
    required this.gradient,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          decoration: BoxDecoration(
            gradient: gradient,
            borderRadius: BorderRadius.circular(16),
            boxShadow: [
              BoxShadow(
                color: gradient.colors.first.withOpacity(0.3),
                blurRadius: 8,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 32,
                color: Colors.white,
              ),
              const SizedBox(height: 6),
              Text(
                label,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
