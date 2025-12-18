import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../theme/app_colors.dart';
import '../routes/app_routes.dart';

class AppbarGlobal extends StatelessWidget implements PreferredSizeWidget {
  const AppbarGlobal({super.key});

  @override
  Size get preferredSize => const Size.fromHeight(56);

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return AppBar(
      backgroundColor: isDark ? const Color(0xFF1E1E1E) : AppColors.white,
      elevation: 1,
      titleSpacing: 8,
      leadingWidth: 52,
      leading: GestureDetector(
        onTap: () {
          final user = FirebaseAuth.instance.currentUser;
          if (user == null) {
            Navigator.pushNamed(context, AppRoutes.welcome);
          } else {
            Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
          }
        },
        child: Padding(
          padding: const EdgeInsets.only(left: 12),
          child: CircleAvatar(
            radius: 18,
            backgroundColor: isDark ? AppColors.gray : AppColors.lightGray,
            child: const Icon(Icons.person_outline, color: AppColors.black),
          ),
        ),
      ),
      title: Container(
        height: 32,
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF222222) : const Color(0xFFF8F8F8),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: const Color(0xFFDADADA)),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 10),
        alignment: Alignment.center,
        child: Row(
          children: [
            Icon(
              Icons.search,
              color: isDark ? AppColors.lightGray : AppColors.gray,
            ),
            const SizedBox(width: 6),
            Expanded(
              child: TextField(
                decoration: const InputDecoration(
                  border: InputBorder.none,
                  isCollapsed: true,
                  hintText: 'Search mentors, forums, scholarships...',
                ),
                style: const TextStyle(fontSize: 13),
              ),
            ),
          ],
        ),
      ),
      actions: [
        PopupMenuButton<String>(
          tooltip: 'Settings',
          icon: Icon(
            Icons.settings_outlined,
            color: isDark ? AppColors.lightGray : AppColors.darkGray,
          ),
          onSelected: (value) async {
            switch (value) {
              case 'settings':
                Navigator.pushNamed(context, AppRoutes.settings);
                break;
              case 'logout':
                try {
                  await FirebaseAuth.instance.signOut();
                } catch (_) {}
                if (context.mounted) {
                  Navigator.pushNamedAndRemoveUntil(
                    context,
                    AppRoutes.welcome,
                    (route) => false,
                  );
                }
                break;
              default:
                break;
            }
          },
          itemBuilder: (ctx) => [
            const PopupMenuItem(
              value: 'settings',
              child: Row(
                children: [
                  Icon(Icons.tune, size: 18),
                  SizedBox(width: 8),
                  Text('App settings'),
                ],
              ),
            ),
            const PopupMenuItem(
              value: 'logout',
              child: Row(
                children: [
                  Icon(Icons.logout, size: 18),
                  SizedBox(width: 8),
                  Text('Logout'),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(width: 8),
      ],
    );
  }
}
