import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/weakness_tracker_service.dart';
import '../../routes/app_routes.dart';

/// Homepage widget displaying My Learning Gap - compact card list
class WeaknessAreasWidget extends StatefulWidget {
  const WeaknessAreasWidget({Key? key}) : super(key: key);

  @override
  State<WeaknessAreasWidget> createState() => _WeaknessAreasWidgetState();
}

class _WeaknessAreasWidgetState extends State<WeaknessAreasWidget> with AutomaticKeepAliveClientMixin {
  List<WeaknessItem>? _weaknesses;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadWeaknesses();
  }

  Future<void> _loadWeaknesses() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      if (mounted) setState(() => _isLoading = false);
      return;
    }

    try {
      final weaknesses = await WeaknessTrackerService().getAggregatedWeaknesses(user.uid);
      if (mounted) {
        setState(() {
          _weaknesses = weaknesses;
          _isLoading = false;
        });
      }
    } catch (e) {
      debugPrint('[LearningGapWidget] Error loading: $e');
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_isLoading) return const SizedBox.shrink();
    if (_weaknesses == null || _weaknesses!.isEmpty) return const SizedBox.shrink();

    final displayItems = _weaknesses!.take(3).toList();
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Column(
      children: [
        // Section Header
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'My Learning Gap',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: isDark ? Colors.white : Colors.black87,
                ),
              ),
              if (_weaknesses!.length > 3)
                GestureDetector(
                  onTap: () => Navigator.pushNamed(context, AppRoutes.weaknessAreas),
                  child: Text(
                    'View All',
                    style: TextStyle(
                      color: theme.colorScheme.primary,
                      fontWeight: FontWeight.w600,
                      fontSize: 14,
                    ),
                  ),
                ),
            ],
          ),
        ),

        // List Card
        Container(
          margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: isDark ? Colors.grey.shade800 : Colors.grey.shade200,
            ),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withOpacity(isDark ? 0.2 : 0.05),
                blurRadius: 12,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Column(
            children: [
              // Gap items
              ...displayItems.asMap().entries.map((entry) {
                final index = entry.key;
                final w = entry.value;
                return Column(
                  children: [
                    _GapItemRow(
                      weakness: w,
                      onTap: () => _navigateToDetail(w),
                    ),
                    if (index < displayItems.length - 1)
                      Divider(
                        height: 1,
                        indent: 16,
                        endIndent: 16,
                        color: isDark ? Colors.grey.shade800 : Colors.grey.shade100,
                      ),
                  ],
                );
              }),
            ],
          ),
        ),
      ],
    );
  }

  void _navigateToDetail(WeaknessItem weakness) {
    Navigator.pushNamed(
      context,
      AppRoutes.learningGapDetail,
      arguments: {'weakness': weakness},
    );
  }
}

class _GapItemRow extends StatelessWidget {
  final WeaknessItem weakness;
  final VoidCallback onTap;

  const _GapItemRow({
    required this.weakness,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    final severityColor = weakness.severity >= 0.7
        ? Colors.red
        : weakness.severity >= 0.4
            ? Colors.orange
            : Colors.amber;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            children: [
              // Severity dot
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: severityColor,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 12),
              
              // Subject: Topic
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Subject: ${weakness.subject}',
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey.shade500,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Weakness: ${weakness.topic}',
                      style: TextStyle(
                        fontSize: 14,
                        color: isDark ? Colors.white : Colors.grey.shade800,
                        fontWeight: FontWeight.w600,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),

              // Occurrence badge
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: severityColor.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Text(
                  '${weakness.occurrences}x',
                  style: TextStyle(
                    fontSize: 10,
                    color: severityColor,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              const SizedBox(width: 8),

              // Arrow
              Icon(
                Icons.chevron_right,
                size: 20,
                color: Colors.grey.shade400,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
