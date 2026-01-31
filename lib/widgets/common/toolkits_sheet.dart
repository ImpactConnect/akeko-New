import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

void showToolkitsSheet(BuildContext context) {
  showDialog(
    context: context,
    builder: (ctx) {
      return AlertDialog(
        title: Text('Toolkits', style: Theme.of(ctx).textTheme.titleMedium),
        content: SizedBox(
          width: 400,
          child: GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 3,
            childAspectRatio: 0.7,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            children: const [
              _ToolkitChip(
                icon: Icons.description_outlined,
                color: Colors.blue,
                label: 'Resume Builder',
                routeName: AppRoutes.resumeBuilder,
              ),
              _ToolkitChip(
                icon: Icons.psychology_alt_outlined,
                color: Colors.purple,
                label: 'AI Career Advisor',
                routeName: AppRoutes.careerAssessmentIntro,
              ),
              _ToolkitChip(
                icon: Icons.quiz_outlined,
                color: Colors.teal,
                label: 'Quiz AI',
                routeName: AppRoutes.quizList,
              ),
              _ToolkitChip(
                icon: Icons.forum_outlined,
                color: Colors.orange,
                label: 'Forum',
                routeName: AppRoutes.forumList,
              ),
              _ToolkitChip(
                icon: Icons.class_outlined,
                color: Colors.green,
                label: 'Class',
                routeName: AppRoutes.classroomList,
              ),
              _ToolkitChip(
                icon: Icons.person_search_outlined,
                color: Colors.red,
                label: 'Find Mentors',
                routeName: AppRoutes.mentorList,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      );
    },
  );
}

class _ToolkitChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? routeName;
  final bool comingSoon;
  final Color color;
  const _ToolkitChip({
    required this.icon,
    required this.label,
    this.routeName,
    this.comingSoon = false,
    this.color = Colors.blue,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () {
        Navigator.pop(context);
        if (comingSoon || routeName == null) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('$label coming soon')));
        } else {
          Navigator.pushNamed(context, routeName!);
        }
      },
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: color.withOpacity(0.15),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Icon(icon, color: color),
          ),
          const SizedBox(height: 6),
          Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}
