import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../services/weakness_tracker_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/gradient_scaffold.dart';

/// Full page displaying all learning gaps grouped by subject
class WeaknessAreasPage extends StatefulWidget {
  const WeaknessAreasPage({Key? key}) : super(key: key);

  @override
  State<WeaknessAreasPage> createState() => _WeaknessAreasPageState();
}

class _WeaknessAreasPageState extends State<WeaknessAreasPage> {
  final _service = WeaknessTrackerService();
  List<WeaknessItem> _weaknesses = [];
  bool _isLoading = true;
  String? _selectedSubject;
  String _sortBy = 'severity';

  @override
  void initState() {
    super.initState();
    _loadWeaknesses();
  }

  Future<void> _loadWeaknesses() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() => _isLoading = true);
    final weaknesses = await _service.getAggregatedWeaknesses(user.uid);
    
    if (mounted) {
      setState(() {
        _weaknesses = weaknesses;
        _isLoading = false;
      });
    }
  }

  List<WeaknessItem> get _filteredWeaknesses {
    var result = _weaknesses.toList();
    if (_selectedSubject != null) {
      result = result.where((w) => w.subject == _selectedSubject).toList();
    }
    
    switch (_sortBy) {
      case 'recency':
        result.sort((a, b) => b.lastSeen.compareTo(a.lastSeen));
        break;
      case 'alphabetical':
        result.sort((a, b) => a.topic.compareTo(b.topic));
        break;
      default:
        result.sort((a, b) => b.severity.compareTo(a.severity));
    }
    return result;
  }

  Set<String> get _subjects => _weaknesses.map((w) => w.subject).toSet();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return GradientScaffold(
      appBar: AppBar(
        title: const Text('My Learning Gap'),
        elevation: 0,
        actions: [
          PopupMenuButton<String>(
            icon: const Icon(Icons.sort),
            tooltip: 'Sort by',
            onSelected: (value) => setState(() => _sortBy = value),
            itemBuilder: (_) => [
              PopupMenuItem(
                value: 'severity',
                child: Row(
                  children: [
                    Icon(Icons.priority_high, 
                      color: _sortBy == 'severity' ? theme.colorScheme.primary : null),
                    const SizedBox(width: 8),
                    const Text('Priority'),
                  ],
                ),
              ),
              PopupMenuItem(
                value: 'recency',
                child: Row(
                  children: [
                    Icon(Icons.access_time,
                      color: _sortBy == 'recency' ? theme.colorScheme.primary : null),
                    const SizedBox(width: 8),
                    const Text('Recent First'),
                  ],
                ),
              ),
              PopupMenuItem(
                value: 'alphabetical',
                child: Row(
                  children: [
                    Icon(Icons.sort_by_alpha,
                      color: _sortBy == 'alphabetical' ? theme.colorScheme.primary : null),
                    const SizedBox(width: 8),
                    const Text('A-Z'),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _weaknesses.isEmpty
              ? _buildEmptyState(theme)
              : _buildContent(theme, isDark),
    );
  }

  Widget _buildEmptyState(ThemeData theme) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.celebration, size: 64, color: Colors.green.shade400),
            const SizedBox(height: 16),
            Text(
              'Great Job!',
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                color: theme.textTheme.bodyLarge?.color,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'No learning gaps detected yet. Keep practicing to get insights.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.grey.shade600, fontSize: 14),
            ),
            const SizedBox(height: 24),
            ElevatedButton.icon(
              onPressed: () => Navigator.pushNamed(context, AppRoutes.examPrepIntro),
              icon: const Icon(Icons.quiz),
              label: const Text('Practice Exam'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildContent(ThemeData theme, bool isDark) {
    return RefreshIndicator(
      onRefresh: _loadWeaknesses,
      child: Column(
        children: [
          // Subject filter chips
          if (_subjects.length > 1) ...[
            SizedBox(
              height: 50,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                children: [
                  FilterChip(
                    label: const Text('All'),
                    selected: _selectedSubject == null,
                    onSelected: (_) => setState(() => _selectedSubject = null),
                  ),
                  const SizedBox(width: 8),
                  ..._subjects.map((subject) => Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: FilterChip(
                      label: Text(subject),
                      selected: _selectedSubject == subject,
                      onSelected: (_) => setState(() => 
                        _selectedSubject = _selectedSubject == subject ? null : subject),
                    ),
                  )),
                ],
              ),
            ),
          ],

          // Stats
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                _buildStatCard('Total', _filteredWeaknesses.length.toString(), Colors.orange, isDark),
                const SizedBox(width: 12),
                _buildStatCard('High Priority', 
                  _filteredWeaknesses.where((w) => w.severity >= 0.7).length.toString(),
                  Colors.red, isDark),
                const SizedBox(width: 12),
                _buildStatCard('Subjects', _subjects.length.toString(), theme.colorScheme.primary, isDark),
              ],
            ),
          ),

          // Gap list - clickable items with expandable text
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: _filteredWeaknesses.length,
              itemBuilder: (context, index) {
                final w = _filteredWeaknesses[index];
                return _ExpandableGapListItem(
                  weakness: w,
                  masteryPrediction: _service.predictMasteryTime(w),
                  onTap: () => _navigateToDetail(w),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatCard(String label, String value, Color color, bool isDark) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        decoration: BoxDecoration(
          color: color.withOpacity(0.1),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: color)),
            Text(label, style: TextStyle(fontSize: 11, color: isDark ? Colors.grey.shade400 : Colors.grey.shade600)),
          ],
        ),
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

/// Expandable list item that shows full text with 2-line limit and expand option
class _ExpandableGapListItem extends StatefulWidget {
  final WeaknessItem weakness;
  final String masteryPrediction;
  final VoidCallback onTap;

  const _ExpandableGapListItem({
    required this.weakness,
    required this.masteryPrediction,
    required this.onTap,
  });

  @override
  State<_ExpandableGapListItem> createState() => _ExpandableGapListItemState();
}

class _ExpandableGapListItemState extends State<_ExpandableGapListItem> {
  bool _isExpanded = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    
    final severityColor = widget.weakness.severity >= 0.7
        ? Colors.red
        : widget.weakness.severity >= 0.4
            ? Colors.orange
            : Colors.amber;

    final fullText = '${widget.weakness.subject}: ${widget.weakness.topic}';
    
    // Check if text needs expansion (approximate check for 2 lines)
    final needsExpansion = fullText.length > 45;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: severityColor.withOpacity(0.2)),
      ),
      child: InkWell(
        onTap: widget.onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Icon
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: severityColor.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(
                      _getSubjectIcon(widget.weakness.subject),
                      color: severityColor,
                      size: 22,
                    ),
                  ),
                  const SizedBox(width: 14),
                  
                  // Content
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Subject: Topic - expandable
                        Text(
                          fullText,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: isDark ? Colors.white : Colors.grey.shade800,
                          ),
                          maxLines: _isExpanded ? null : 2,
                          overflow: _isExpanded ? TextOverflow.visible : TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Icon(Icons.timer, size: 12, color: Colors.grey.shade500),
                            const SizedBox(width: 4),
                            Text(
                              widget.masteryPrediction,
                              style: TextStyle(fontSize: 11, color: Colors.grey.shade500),
                            ),
                            const SizedBox(width: 10),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: severityColor.withOpacity(0.1),
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                '${widget.weakness.occurrences}x',
                                style: TextStyle(fontSize: 10, color: severityColor, fontWeight: FontWeight.bold),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  
                  // Arrow
                  Icon(Icons.chevron_right, color: Colors.grey.shade400),
                ],
              ),
              
              // Expand/Collapse button for long text
              if (needsExpansion) ...[
                const SizedBox(height: 8),
                GestureDetector(
                  onTap: () => setState(() => _isExpanded = !_isExpanded),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        _isExpanded ? Icons.keyboard_arrow_up : Icons.keyboard_arrow_down,
                        size: 16,
                        color: theme.colorScheme.primary.withOpacity(0.7),
                      ),
                      const SizedBox(width: 4),
                      Text(
                        _isExpanded ? 'Show less' : 'Show full weakness',
                        style: TextStyle(
                          fontSize: 11,
                          color: theme.colorScheme.primary.withOpacity(0.7),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  IconData _getSubjectIcon(String subject) {
    final lower = subject.toLowerCase();
    if (lower.contains('math')) return Icons.calculate;
    if (lower.contains('physics')) return Icons.bolt;
    if (lower.contains('chemistry')) return Icons.science;
    if (lower.contains('biology')) return Icons.biotech;
    if (lower.contains('english')) return Icons.menu_book;
    if (lower.contains('history')) return Icons.history_edu;
    if (lower.contains('geograph')) return Icons.public;
    if (lower.contains('agricult')) return Icons.agriculture;
    return Icons.school;
  }
}
