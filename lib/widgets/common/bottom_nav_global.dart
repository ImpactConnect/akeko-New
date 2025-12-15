import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import 'toolkits_sheet.dart';

class BottomNavGlobal extends StatelessWidget {
  final int currentIndex;

  const BottomNavGlobal({super.key, required this.currentIndex});

  @override
  Widget build(BuildContext context) {
    return BottomNavigationBar(
      currentIndex: currentIndex,
      type: BottomNavigationBarType.fixed,
      items: const [
        BottomNavigationBarItem(icon: Icon(Icons.home_outlined), label: 'Home'),
        BottomNavigationBarItem(
          icon: Icon(Icons.campaign_outlined),
          label: 'Opportunities',
        ),
        BottomNavigationBarItem(
          icon: Icon(Icons.smart_toy_outlined),
          label: 'AI Tutor',
        ),
        BottomNavigationBarItem(
          icon: Icon(Icons.quiz_outlined),
          label: 'Exam Prep AI',
        ),
        BottomNavigationBarItem(
          icon: Icon(Icons.forum_outlined),
          label: 'Community',
        ),
      ],
      onTap: (i) {
        switch (i) {
          case 0:
            Navigator.pushNamed(context, AppRoutes.home);
            break;
          case 1:
            Navigator.pushNamed(context, AppRoutes.scholarshipList);
            break;
          case 2:
            Navigator.pushNamed(context, AppRoutes.aiTutorHome);
            break;
          case 3:
            Navigator.pushNamed(context, AppRoutes.examPrepIntro);
            break;
          case 4:
            Navigator.pushNamed(context, AppRoutes.community);
            break;
          default:
            break;
        }
      },
    );
  }
}
