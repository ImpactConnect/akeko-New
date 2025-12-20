import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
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
      leading: StreamBuilder<DocumentSnapshot>(
        stream: FirebaseAuth.instance.currentUser != null
            ? FirebaseFirestore.instance
                .collection('users')
                .doc(FirebaseAuth.instance.currentUser!.uid)
                .snapshots()
            : null,
        builder: (context, snapshot) {
          final data = snapshot.hasData && snapshot.data!.exists
              ? snapshot.data!.data() as Map<String, dynamic>?
              : null;
          final photoUrl = data?['photoUrl'] as String?;
          final userName = data?['fullName'] as String?;
          final initial = userName != null && userName.isNotEmpty
              ? userName[0].toUpperCase()
              : 'U';

          return GestureDetector(
            onTap: () async {
              final user = FirebaseAuth.instance.currentUser;
              if (user == null) {
                Navigator.pushNamed(context, AppRoutes.welcome);
              } else {
                // Fetch user data to check role
                try {
                  final userDoc = await FirebaseFirestore.instance
                      .collection('users')
                      .doc(user.uid)
                      .get();
                  
                  if (userDoc.exists) {
                    var userData = userDoc.data() as Map<String, dynamic>;
                    final role = (userData['role'] ?? '').toString().toLowerCase();
                    
                    print('>>> APPBAR PROFILE CLICK <<<');
                    print('User ID: ${user.uid}');
                    print('Role: $role');
                    print('Full userData keys: ${userData.keys.toList()}');
                    
                    // For mentors/admins, try to get complete data from mentors collection if users doc is incomplete
                    if ((role == 'mentor' || role == 'admin') && (!userData.containsKey('fullName') || !userData.containsKey('currentJobTitle'))) {
                      print('>>> Users doc incomplete, trying mentors collection...');
                      try {
                        final mentorDoc = await FirebaseFirestore.instance
                            .collection('mentors')
                            .doc(user.uid)
                            .get();
                        if (mentorDoc.exists) {
                          userData = mentorDoc.data() as Map<String, dynamic>;
                          print('>>> Loaded from mentors collection');
                          print('>>> mentorData keys: ${userData.keys.toList()}');
                        }
                      } catch (e) {
                        print('>>> Error fetching from mentors: $e');
                      }
                    }
                    
                    // Navigate mentors to MentorProfileScreen
                    if (role == 'mentor' || role == 'admin') {
                      print('>>> Navigating to: /mentor/profile');
                      Navigator.pushNamed(
                        context,
                        '/mentor/profile',
                        arguments: {
                          'mentorId': user.uid,
                          'mentorData': userData,  // Pass FULL userData, not just role
                        },
                      );
                    } else {
                      print('>>> Navigating to: /profile/view');
                      // Students/tutors use ProfileViewPage
                      Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
                    }
                  } else {
                    Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
                  }
                } catch (e) {
                  // Fallback to ProfileViewPage on error
                  Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
                }
              }
            },
            child: Padding(
              padding: const EdgeInsets.only(left: 12),
              child: CircleAvatar(
                radius: 18,
                backgroundColor: isDark ? AppColors.gray : AppColors.lightGray,
                backgroundImage: photoUrl != null ? NetworkImage(photoUrl) : null,
                child: photoUrl == null
                    ? Text(initial, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold))
                    : null,
              ),
            ),
          );
        },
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
