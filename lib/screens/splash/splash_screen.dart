import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../routes/app_routes.dart';
import '../../theme/app_colors.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  final PageController _controller = PageController();
  int _index = 0;

  final List<_SplashItem> _items = const [
    _SplashItem(
      title: 'Career AI Guide',
      caption: 'Find the career that fits you.',
      icon: Icons.psychology_alt_outlined,
    ),
    _SplashItem(
      title: 'Smart Learning',
      caption: 'Learn anything, anytime, your way.',
      icon: Icons.school_outlined,
    ),
    _SplashItem(
      title: 'Mentorship & Growth',
      caption: 'Connect. Learn. Grow.',
      icon: Icons.handshake,
    ),
  ];

  @override
  void initState() {
    super.initState();
    _checkAuthAndRoute();
  }

  Future<void> _checkAuthAndRoute() async {
    // Small delay to allow splash visuals to render
    await Future.delayed(const Duration(milliseconds: 250));
    final user = FirebaseAuth.instance.currentUser;
    if (!mounted) return;
    if (user != null) {
      // User is already signed in; go straight to home
      Navigator.pushReplacementNamed(context, AppRoutes.home);
    }
    // If not signed in, remain on splash and let user proceed to onboarding
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: PageView.builder(
                controller: _controller,
                onPageChanged: (i) => setState(() => _index = i),
                itemCount: _items.length,
                itemBuilder: (_, i) {
                  final item = _items[i];
                  return Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          item.icon,
                          size: 120,
                          color: isDark
                              ? AppColors.accentBlue
                              : AppColors.primaryBlue,
                        ),
                        const SizedBox(height: 24),
                        Text(
                          item.title,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          item.caption,
                          style: Theme.of(context).textTheme.bodyMedium,
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(
                _items.length,
                (i) => Container(
                  width: 8,
                  height: 8,
                  margin: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: i == _index
                        ? (isDark
                              ? AppColors.accentBlue
                              : AppColors.primaryBlue)
                        : AppColors.gray,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
              child: Row(
                children: [
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () {
                        if (_index < _items.length - 1) {
                          _controller.nextPage(
                            duration: const Duration(milliseconds: 300),
                            curve: Curves.easeOut,
                          );
                        } else {
                          Navigator.pushReplacementNamed(
                            context,
                            AppRoutes.welcome,
                          );
                        }
                      },
                      child: Text(
                        _index < _items.length - 1 ? 'Next' : 'Get Started',
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SplashItem {
  final String title;
  final String caption;
  final IconData icon;
  const _SplashItem({
    required this.title,
    required this.caption,
    required this.icon,
  });
}
