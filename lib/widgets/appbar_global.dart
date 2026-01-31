import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../routes/app_routes.dart';
import '../services/notification_service.dart';
import '../screens/notifications/notifications_page.dart';

class AppbarGlobal extends StatelessWidget implements PreferredSizeWidget {
  const AppbarGlobal({super.key});

  @override
  Size get preferredSize => const Size.fromHeight(70);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withAlpha(isDark ? 30 : 15),
            blurRadius: 10,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            children: [
              // Profile Avatar
              StreamBuilder<DocumentSnapshot>(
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
                    onTap: () => _handleProfileTap(context),
                    child: Container(
                      padding: const EdgeInsets.all(2),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: LinearGradient(
                          colors: [
                            theme.colorScheme.primary,
                            theme.colorScheme.secondary,
                          ],
                        ),
                      ),
                      child: CircleAvatar(
                        radius: 20,
                        backgroundColor: isDark
                            ? const Color(0xFF2A2A40)
                            : Colors.white,
                        backgroundImage: photoUrl != null
                            ? NetworkImage(photoUrl)
                            : null,
                        child: photoUrl == null
                            ? Text(
                                initial,
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.bold,
                                  color: theme.colorScheme.primary,
                                ),
                              )
                            : null,
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(width: 12),

              // Search Bar
              Expanded(
                child: GestureDetector(
                  onTap: () {
                    // TODO: Navigate to search page
                  },
                  child: Container(
                    height: 44,
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    decoration: BoxDecoration(
                      color: isDark
                          ? const Color(0xFF2A2A40)
                          : const Color(0xFFF5F5F8),
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(
                        color: isDark
                            ? Colors.white.withAlpha(15)
                            : Colors.black.withAlpha(8),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.search_rounded,
                          size: 20,
                          color: isDark ? Colors.grey[400] : Colors.grey[500],
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'Search mentors, forums, scho...',
                            style: TextStyle(
                              fontSize: 14,
                              color: isDark
                                  ? Colors.grey[500]
                                  : Colors.grey[400],
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),

              // Notification Bell with Badge
              _NotificationBell(isDark: isDark),
            ],
          ),
        ),
      ),
    );
  }

  PopupMenuItem<String> _buildMenuItem(
    IconData icon,
    String label,
    String value,
  ) {
    return PopupMenuItem(
      value: value,
      child: Row(
        children: [
          Icon(icon, size: 20),
          const SizedBox(width: 12),
          Text(label),
        ],
      ),
    );
  }

  Future<void> _handleProfileTap(BuildContext context) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      Navigator.pushNamed(context, AppRoutes.welcome);
      return;
    }

    try {
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();

      if (userDoc.exists) {
        var userData = userDoc.data() as Map<String, dynamic>;
        final role = (userData['role'] ?? '').toString().toLowerCase();

        if ((role == 'mentor' || role == 'admin') &&
            (!userData.containsKey('fullName') ||
                !userData.containsKey('currentJobTitle'))) {
          try {
            final mentorDoc = await FirebaseFirestore.instance
                .collection('mentors')
                .doc(user.uid)
                .get();
            if (mentorDoc.exists) {
              userData = mentorDoc.data() as Map<String, dynamic>;
            }
          } catch (_) {}
        }

        if (role == 'mentor' || role == 'admin') {
          Navigator.pushNamed(
            context,
            '/mentor/profile',
            arguments: {'mentorId': user.uid, 'mentorData': userData},
          );
        } else {
          Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
        }
      } else {
        Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
      }
    } catch (_) {
      Navigator.pushNamed(context, '/profile/view', arguments: user.uid);
    }
  }

  Future<void> _handleMenuSelection(BuildContext context, String value) async {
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
    }
  }
}

// Notification Bell Widget with Badge
class _NotificationBell extends StatelessWidget {
  final bool isDark;

  const _NotificationBell({required this.isDark});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return GestureDetector(
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => const NotificationsPage()),
        );
      },
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: isDark ? const Color(0xFF2A2A40) : const Color(0xFFF5F5F8),
          borderRadius: BorderRadius.circular(12),
        ),
        child: StreamBuilder<int>(
          stream: NotificationService().getUnreadCountStream(),
          builder: (context, snapshot) {
            final count = snapshot.data ?? 0;

            return Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(
                  Icons.notifications_outlined,
                  color: isDark ? Colors.grey[400] : Colors.grey[600],
                  size: 22,
                ),
                if (count > 0)
                  Positioned(
                    right: -6,
                    top: -6,
                    child: Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.error,
                        shape: BoxShape.circle,
                      ),
                      constraints: const BoxConstraints(
                        minWidth: 16,
                        minHeight: 16,
                      ),
                      child: Text(
                        count > 9 ? '9+' : count.toString(),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                        ),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}
