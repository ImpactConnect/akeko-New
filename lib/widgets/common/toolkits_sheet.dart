import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

void showToolkitsSheet(BuildContext context) {
  showModalBottomSheet(
    context: context,
    builder: (ctx) {
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Toolkits', style: Theme.of(ctx).textTheme.titleMedium),
              const SizedBox(height: 12),
              Wrap(
                spacing: 12,
                runSpacing: 12,
                children: const [
                  _ToolkitChip(
                    icon: Icons.description_outlined,
                    label: 'Resume Builder',
                    routeName: AppRoutes.resumeBuilder,
                  ),
                  _ToolkitChip(
                    icon: Icons.psychology_alt_outlined,
                    label: 'AI Career Advisor',
                    routeName: AppRoutes.careerAssessmentIntro,
                  ),
                  _ToolkitChip(
                    icon: Icons.quiz_outlined,
                    label: 'Quiz AI',
                    routeName: AppRoutes.quizList,
                  ),
                  _ToolkitChip(
                    icon: Icons.forum_outlined,
                    label: 'Forum',
                    routeName: AppRoutes.forumList,
                  ),
                  _ToolkitChip(
                    icon: Icons.class_outlined,
                    label: 'Class',
                    routeName: AppRoutes.classroomList,
                  ),
                  _ToolkitChip(
                    icon: Icons.person_search_outlined,
                    label: 'Find a Mentors',
                    routeName: AppRoutes.mentorList,
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    },
  );
}

class _ToolkitChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? routeName;
  final bool comingSoon;
  const _ToolkitChip({
    required this.icon,
    required this.label,
    this.routeName,
    this.comingSoon = false,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () {
        Navigator.pop(context);
        if (comingSoon || routeName == null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('$label coming soon')),
          );
        } else {
          Navigator.pushNamed(context, routeName!);
        }
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: Colors.grey.shade300),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon),
            const SizedBox(width: 8),
            Text(label),
          ],
        ),
      ),
    );
  }
}