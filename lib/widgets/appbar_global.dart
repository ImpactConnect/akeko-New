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
        color: theme.colorScheme.surface,
        border: Border(
          bottom: BorderSide(
            color: theme.colorScheme.outlineVariant,
            width: 1,
          ),
        ),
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

                  return Semantics(
                    button: true,
                    label: 'Open profile',
                    child: InkResponse(
                      onTap: () => _handleProfileTap(context),
                      radius: 26,
                      child: Container(
                        width: 44,
                        height: 44,
                        alignment: Alignment.center,
                        child: Container(
                          padding: const EdgeInsets.all(2),
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: theme.colorScheme.primary,
                              width: 1.5,
                            ),
                          ),
                          child: CircleAvatar(
                            radius: 18,
                            backgroundColor:
                                theme.colorScheme.surfaceContainerHighest,
                            backgroundImage: photoUrl != null
                                ? NetworkImage(photoUrl)
                                : null,
                            child: photoUrl == null
                                ? Text(
                                    initial,
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      color: theme.colorScheme.primary,
                                    ),
                                  )
                                : null,
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(width: 12),

              // Workspace Identity + Quick Mentors Search Link
              Expanded(
                child: Semantics(
                  button: true,
                  label: 'Browse mentors and study guides',
                  child: InkWell(
                    onTap: () => Navigator.pushNamed(context, '/mentor/list'),
                    borderRadius: BorderRadius.circular(10),
                    child: Container(
                      height: 44,
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.surfaceContainerHighest,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: theme.colorScheme.outlineVariant,
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.search_rounded,
                            size: 18,
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Find mentors & study resources',
                              style: TextStyle(
                                fontSize: 14,
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),

              // Live Spendable Credits Pill (ai_credits + org_credits or Unlimited)
              StreamBuilder<DocumentSnapshot>(
                stream: FirebaseAuth.instance.currentUser != null
                    ? FirebaseFirestore.instance
                        .collection('users')
                        .doc(FirebaseAuth.instance.currentUser!.uid)
                        .snapshots()
                    : null,
                builder: (context, snap) {
                  final d = snap.hasData && snap.data!.exists
                      ? (snap.data!.data() as Map<String, dynamic>? ?? const {})
                      : const <String, dynamic>{};
                  final isUnlim = d['is_unlimited'] == true || d['ai_unlimited'] == true;
                  final totalCredits =
                      ((d['ai_credits'] as num?)?.toInt() ?? 0) +
                      ((d['org_credits'] as num?)?.toInt() ?? 0);
                  return Semantics(
                    button: true,
                    label: 'Manage AI Credits and Subscription',
                    child: InkWell(
                      onTap: () => Navigator.pushNamed(
                        context,
                        AppRoutes.aiCreditPurchase,
                      ),
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        height: 36,
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.primary.withAlpha(isDark ? 36 : 18),
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(
                            color: theme.colorScheme.primary.withAlpha(70),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.bolt_rounded,
                              size: 15,
                              color: theme.colorScheme.primary,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              isUnlim ? 'Pro' : '$totalCredits',
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: theme.colorScheme.primary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(width: 4),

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

    return Semantics(
      button: true,
      label: 'Notifications',
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const NotificationsPage()),
          );
        },
        borderRadius: BorderRadius.circular(10),
        child: Container(
          width: 44,
          height: 44,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: theme.colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: theme.colorScheme.outlineVariant),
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
                    color: theme.colorScheme.onSurfaceVariant,
                    size: 22,
                  ),
                  if (count > 0)
                    Positioned(
                      right: -6,
                      top: -6,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 5,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.error,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        constraints: const BoxConstraints(
                          minWidth: 18,
                          minHeight: 18,
                        ),
                        child: Text(
                          count > 9 ? '9+' : count.toString(),
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            height: 1.1,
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
      ),
    );
  }
}
