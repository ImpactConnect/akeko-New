import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'dart:async';

class FeaturedCarousel extends StatefulWidget {
  const FeaturedCarousel({super.key});

  @override
  State<FeaturedCarousel> createState() => _FeaturedCarouselState();
}

class _FeaturedCarouselState extends State<FeaturedCarousel>
    with AutomaticKeepAliveClientMixin {
  final PageController _pageController = PageController(viewportFraction: 0.9);
  Timer? _autoScrollTimer;
  int _currentPage = 0;

  // Cached data - no longer using StreamBuilder in build()
  List<DocumentSnapshot> _items = [];
  List<DocumentSnapshot> _rawItems = [];
  String? _userRole;
  String? _userEducationLevel;
  late final Stream<QuerySnapshot> _stream;
  StreamSubscription<QuerySnapshot>? _subscription;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _loadUserTargeting();
    _stream = FirebaseFirestore.instance
        .collection('featured_content')
        .where('isActive', isEqualTo: true)
        .orderBy('priority')
        .limit(12)
        .snapshots();
    _subscription = _stream.listen((snapshot) {
      if (!mounted) return;
      _rawItems = snapshot.docs;
      _applyTargetingFilter();
    });
  }

  Future<void> _loadUserTargeting() async {
    try {
      final uid = FirebaseAuth.instance.currentUser?.uid;
      if (uid == null) return;
      final doc = await FirebaseFirestore.instance.collection('users').doc(uid).get();
      if (!mounted || !doc.exists) return;
      final d = doc.data() ?? {};
      _userRole = (d['role'] ?? 'student').toString().toLowerCase();
      _userEducationLevel = (d['educationLevel'] ?? d['education_level'] ?? '').toString().toLowerCase();
      _applyTargetingFilter();
    } catch (_) {}
  }

  void _applyTargetingFilter() {
    final filtered = _rawItems.where((doc) {
      final data = doc.data() as Map<String, dynamic>? ?? {};
      final roles = (data['targetRoles'] as List?)
          ?.map((e) => e.toString().toLowerCase())
          .where((e) => e.isNotEmpty)
          .toList();
      if (roles != null && roles.isNotEmpty && _userRole != null && _userRole!.isNotEmpty) {
        if (!roles.contains(_userRole)) return false;
      }
      final levels = (data['targetEducationLevels'] as List?)
          ?.map((e) => e.toString().toLowerCase())
          .where((e) => e.isNotEmpty)
          .toList();
      if (levels != null &&
          levels.isNotEmpty &&
          (_userRole == null || _userRole == 'student') &&
          _userEducationLevel != null &&
          _userEducationLevel!.isNotEmpty) {
        final matched = levels.any((l) =>
            _userEducationLevel!.contains(l) || l.contains(_userEducationLevel!));
        if (!matched) return false;
      }
      return true;
    }).take(5).toList();

    final lengthChanged = filtered.length != _items.length;
    setState(() => _items = filtered);
    if (lengthChanged) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _startAutoScroll();
      });
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    _autoScrollTimer?.cancel();
    _pageController.dispose();
    super.dispose();
  }

  void _startAutoScroll() {
    _autoScrollTimer?.cancel();
    if (_items.length <= 1) return; // No need to scroll if only 1 item
    if (!mounted || MediaQuery.disableAnimationsOf(context)) return;

    _autoScrollTimer = Timer.periodic(const Duration(seconds: 5), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }

      final nextPage = (_currentPage + 1) % _items.length;
      _pageController.animateToPage(
        nextPage,
        duration: const Duration(milliseconds: 400),
        curve: Curves.easeInOut,
      );
    });
  }

  void _handleCardTap(BuildContext context, Map<String, dynamic> data) {
    final String? linkType = data['linkType'];
    final String? linkValue = data['linkValue'];

    if (linkValue == null || linkValue.isEmpty) return;

    if (linkType == 'external') {
      Navigator.pushNamed(
        context,
        '/browser/inapp',
        arguments: {'url': linkValue, 'title': data['title'] ?? 'Featured'},
      );
    } else {
      String route = linkValue;
      if (route == '/mentorship') {
        route = '/mentor/list';
      }
      Navigator.pushNamed(context, route);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context); // Required for AutomaticKeepAliveClientMixin
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    // Return empty if no items cached yet
    if (_items.isEmpty) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          height: 180,
          child: PageView.builder(
            controller: _pageController,
            onPageChanged: (index) {
              setState(() {
                _currentPage = index;
              });
            },
            itemCount: _items.length,
            itemBuilder: (context, index) {
              final data = _items[index].data() as Map<String, dynamic>;
              return AnimatedBuilder(
                animation: _pageController,
                builder: (context, child) {
                  double value = 1.0;
                  if (_pageController.position.haveDimensions) {
                    value = (_pageController.page! - index).abs();
                    value = (1 - (value * 0.15)).clamp(0.85, 1.0);
                  }
                  return Center(
                    child: Transform.scale(
                      scale: value,
                      child: Opacity(
                        opacity: value,
                        child: _FeaturedCard(
                          title: data['title'] ?? '',
                          imageUrl: data['imageUrl'],
                          onTap: () => _handleCardTap(context, data),
                          isDark: isDark,
                          theme: theme,
                        ),
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
        const SizedBox(height: 16),
        // Modern page indicator
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: List.generate(
            _items.length,
            (index) => AnimatedContainer(
              duration: const Duration(milliseconds: 300),
              margin: const EdgeInsets.symmetric(horizontal: 4),
              width: _currentPage == index ? 28 : 8,
              height: 8,
              decoration: BoxDecoration(
                color: _currentPage == index
                    ? theme.colorScheme.primary
                    : theme.colorScheme.outlineVariant,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _FeaturedCard extends StatelessWidget {
  final String title;
  final String? imageUrl;
  final VoidCallback onTap;
  final bool isDark;
  final ThemeData theme;

  const _FeaturedCard({
    required this.title,
    this.imageUrl,
    required this.onTap,
    required this.isDark,
    required this.theme,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: Material(
        borderRadius: BorderRadius.circular(24),
        elevation: 8,
        shadowColor: Colors.black.withAlpha(40),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(24),
          child: Container(
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(24)),
            child: Stack(
              children: [
                // Background Image
                ClipRRect(
                  borderRadius: BorderRadius.circular(24),
                  child: imageUrl != null && imageUrl!.isNotEmpty
                      ? Image.network(
                          imageUrl!,
                          width: double.infinity,
                          height: double.infinity,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) =>
                              _PlaceholderImage(theme: theme),
                        )
                      : _PlaceholderImage(theme: theme),
                ),
                // Gradient overlay
                Positioned.fill(
                  child: Container(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(24),
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.transparent,
                          Colors.black.withAlpha(180),
                        ],
                        stops: const [0.4, 1.0],
                      ),
                    ),
                  ),
                ),
                // Title text
                Positioned(
                  bottom: 0,
                  left: 0,
                  right: 0,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(
                      title,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        shadows: [Shadow(color: Colors.black54, blurRadius: 8)],
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PlaceholderImage extends StatelessWidget {
  final ThemeData theme;

  const _PlaceholderImage({required this.theme});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      decoration: BoxDecoration(
        color: theme.colorScheme.primary,
      ),
      child: Icon(
        Icons.image_rounded,
        size: 60,
        color: Colors.white.withAlpha(60),
      ),
    );
  }
}
