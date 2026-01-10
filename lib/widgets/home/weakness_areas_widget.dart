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

class _WeaknessAreasWidgetState extends State<WeaknessAreasWidget> {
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
  Widget build(BuildContext context) {
    if (_isLoading) return const SizedBox.shrink();
    if (_weaknesses == null || _weaknesses!.isEmpty) return const SizedBox.shrink();

    final displayItems = _weaknesses!.take(3).toList();
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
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
          // Header
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [
                  Colors.orange.shade600.withOpacity(0.12),
                  Colors.red.shade400.withOpacity(0.06),
                ],
                begin: Alignment.centerLeft,
                end: Alignment.centerRight,
              ),
              borderRadius: const BorderRadius.only(
                topLeft: Radius.circular(16),
                topRight: Radius.circular(16),
              ),
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(7),
                  decoration: BoxDecoration(
                    color: Colors.orange.shade600.withOpacity(0.15),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(
                    Icons.lightbulb_outline,
                    size: 16,
                    color: Colors.orange.shade700,
                  ),
                ),
                const SizedBox(width: 10),
                Text(
                  'My Learning Gap',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: isDark ? Colors.white : Colors.grey.shade800,
                  ),
                ),
                const Spacer(),
                if (_weaknesses!.length > 3)
                  GestureDetector(
                    onTap: () => Navigator.pushNamed(context, AppRoutes.weaknessAreas),
                    child: Row(
                      children: [
                        Text(
                          'View All',
                          style: TextStyle(
                            color: theme.colorScheme.primary,
                            fontWeight: FontWeight.w600,
                            fontSize: 12,
                          ),
                        ),
                        const SizedBox(width: 4),
                        Icon(Icons.arrow_forward_ios, size: 12, color: theme.colorScheme.primary),
                      ],
                    ),
                  ),
              ],
            ),
          ),

          // Gap items - Subject: Topic format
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
                child: RichText(
                  text: TextSpan(
                    style: TextStyle(
                      fontSize: 14,
                      color: isDark ? Colors.white : Colors.grey.shade800,
                    ),
                    children: [
                      TextSpan(
                        text: '${weakness.subject}: ',
                        style: TextStyle(
                          fontWeight: FontWeight.w500,
                          color: Colors.grey.shade500,
                        ),
                      ),
                      TextSpan(
                        text: weakness.topic,
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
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
