import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';
import '../../services/smart_learning_service.dart';
import '../../models/study_task.dart';
import '../../models/study_plan.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../routes/app_routes.dart';

/// Landing page for Smart Study Plan - shows all plans, metrics, and quick actions
class SmartLearningHome extends StatefulWidget {
  const SmartLearningHome({super.key});

  @override
  State<SmartLearningHome> createState() => _SmartLearningHomeState();
}

class _SmartLearningHomeState extends State<SmartLearningHome> with AutomaticKeepAliveClientMixin {
  final SmartLearningService _service = SmartLearningService();
  
  List<StudyPlan> _plans = [];
  bool _isLoading = true;
  bool _hasLoadedOnce = false;
  int _totalTasksCompleted = 0;
  int _totalHoursStudied = 0;
  Map<String, dynamic>? _recommendation;
  bool _isLoadingRecommendation = false;
  List<StudyTask> _weeklyTasks = [];

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData({bool forceRefresh = false}) async {
    // Skip reload if already loaded and NOT forced
    if (_hasLoadedOnce && !_isLoading && !forceRefresh) return;
    
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    if (mounted) setState(() => _isLoading = true);

    try {
      // Use cached plans unless forced
      final plans = await _service.getUserPlans(user.uid, forceRefresh: forceRefresh);
      
      // Calculate aggregate metrics
      int totalCompleted = 0;
      int totalHours = 0;
      for (final plan in plans) {
        // Use cached summary unless forced
        final summary = await _service.getWeeklySummary(user.uid, forceRefresh: forceRefresh);
        totalCompleted += (summary['tasksCompleted'] as int?) ?? 0;
        totalHours += ((summary['totalStudyMinutes'] as int?) ?? 0) ~/ 60;
      }

      if (mounted) {
        setState(() {
          _plans = plans;
          _totalTasksCompleted = totalCompleted;
          _totalHoursStudied = totalHours;
          _hasLoadedOnce = true;
        });
      }
      
      // Load recommendation and chart data in background
      if (plans.any((p) => p.status == 'active')) {
        final activePlan = plans.firstWhere((p) => p.status == 'active');
        _loadRecommendation(user.uid);
        _loadChartData(user.uid, activePlan);
      }
    } catch (e) {
      debugPrint('Error loading plans: $e');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _loadRecommendation(String userId) async {
    if (_isLoadingRecommendation) return;
    setState(() => _isLoadingRecommendation = true);
    
    try {
      // Use smart caching - returns cached if fresh, else regenerates
      final recommendation = await _service.getSmartRecommendation(userId);
      if (mounted) {
        setState(() => _recommendation = recommendation);
      }
    } catch (e) {
      debugPrint('Error loading recommendation: $e');
    }
  }

  Future<void> _loadChartData(String userId, StudyPlan plan) async {
    try {
      final tasks = await _service.getTasksForDateRange(userId, plan.weekStart, plan.weekEnd);
      if (mounted) {
        setState(() => _weeklyTasks = tasks);
      }
    } catch (e) {
      debugPrint('Error loading chart data: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context); // Required for AutomaticKeepAliveClientMixin
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Smart Study Plan'),
        centerTitle: true,
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => Navigator.pushNamed(context, AppRoutes.setupPlan).then((_) => _loadData()),
        icon: const Icon(Icons.add),
        label: const Text('New Plan'),
        backgroundColor: theme.colorScheme.primary,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _buildContent(theme, isDark),
    );
  }

  Widget _buildContent(ThemeData theme, bool isDark) {
    return RefreshIndicator(
      onRefresh: () => _loadData(forceRefresh: true),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
        // Welcome header
        _buildWelcomeHeader(theme, isDark),
        const SizedBox(height: 20),

        // AI Recommendation card
        if (_recommendation != null || _isLoadingRecommendation) ...[
          _buildRecommendationCard(theme, isDark),
          const SizedBox(height: 20),
        ],

        // Quick stats row
        _buildQuickStats(theme, isDark),
        const SizedBox(height: 24),
        
        // Progress Chart
        if (_weeklyTasks.isNotEmpty) ...[
          _buildProgressChart(theme, isDark),
          const SizedBox(height: 24),
        ],

        // Active plans section
        _buildPlansSection(theme, isDark, 'Active Goals', _plans.where((p) => p.status == 'active').toList()),
        const SizedBox(height: 20),

        // Completed plans section
        if (_plans.any((p) => p.status != 'active'))
          _buildPlansSection(theme, isDark, 'Past Plans', _plans.where((p) => p.status != 'active').toList()),
        
        const SizedBox(height: 80), // FAB space
      ],
      ),
    );
  }

  Widget _buildWelcomeHeader(ThemeData theme, bool isDark) {
    final activePlans = _plans.where((p) => p.status == 'active').length;
    
    return Container(
      padding: const EdgeInsets.all(24), // Increased padding
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            theme.colorScheme.primary, 
            theme.colorScheme.tertiary, // Use tertiary for more vibrant look
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20), // More rounded
        boxShadow: [
          BoxShadow(
            color: theme.colorScheme.primary.withOpacity(0.3),
            blurRadius: 12,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(Icons.school_rounded, color: Colors.white, size: 28),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Smart Study Planner',
                      style: theme.textTheme.titleLarge?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 22,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'AI-Powered Productivity',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: Colors.white.withOpacity(0.9),
                        fontSize: 12,
                        letterSpacing: 0.5,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          Text(
            'Your personal AI study companion. Stay organized, track progress, and achieve your academic goals efficiently.',
            style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.5),
          ),
          const SizedBox(height: 24),
          if (activePlans == 0)
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: () => Navigator.pushNamed(context, AppRoutes.setupPlan).then((_) => _loadData()),
                icon: const Icon(Icons.add_circle, color: Colors.indigo), // Darker text for contrast
                label: const Text('Create Your First Plan', style: TextStyle(color: Colors.indigo, fontWeight: FontWeight.bold)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: Colors.indigo,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  elevation: 0,
                ),
              ),
            )
          else
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.black.withOpacity(0.1),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.white.withOpacity(0.2)),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.check_circle_outline, color: Colors.white, size: 18),
                  const SizedBox(width: 8),
                  Text(
                    'You have $activePlans active goal${activePlans > 1 ? 's' : ''}',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w500),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildRecommendationCard(ThemeData theme, bool isDark) {
    if (_isLoadingRecommendation && _recommendation == null) {
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isDark ? Colors.white.withAlpha(13) : Colors.grey[100],
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: theme.colorScheme.primary.withAlpha(50)),
        ),
        child: Row(
          children: [
            SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: theme.colorScheme.primary,
              ),
            ),
            const SizedBox(width: 12),
            Text('Getting AI recommendation...', style: theme.textTheme.bodyMedium),
          ],
        ),
      );
    }

    if (_recommendation == null) return const SizedBox.shrink();

    final recommendation = _recommendation!['recommendation'] ?? '';
    final reason = _recommendation!['reason'] ?? '';
    final priority = _recommendation!['priority'] ?? 'medium';
    final suggestedTask = _recommendation!['suggestedTask'];

    Color priorityColor;
    switch (priority) {
      case 'high':
        priorityColor = Colors.red;
        break;
      case 'low':
        priorityColor = Colors.green;
        break;
      default:
        priorityColor = Colors.orange;
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withAlpha(13) : Colors.grey[50],
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: priorityColor.withAlpha(100)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.lightbulb, color: priorityColor, size: 20),
              const SizedBox(width: 8),
              Text('AI Suggestion', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold)),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: priorityColor.withAlpha(50),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(priority.toUpperCase(), style: TextStyle(fontSize: 10, color: priorityColor, fontWeight: FontWeight.bold)),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(recommendation, style: theme.textTheme.bodyMedium),
          if (reason.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(reason, style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey)),
          ],
          if (suggestedTask != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isDark ? Colors.white.withAlpha(8) : Colors.white,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  const Icon(Icons.play_circle_fill, color: Colors.green, size: 24),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          suggestedTask['subject'] ?? 'Study Session',
                          style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.bold),
                        ),
                        Text(
                          '${suggestedTask['type'] ?? 'Task'} • ${suggestedTask['duration'] ?? 30} min',
                          style: theme.textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildQuickStats(ThemeData theme, bool isDark) {
    return Row(
      children: [
        Expanded(
          child: _buildStatCard(theme, isDark, Icons.flag, '${_plans.length}', 'Total Goals', Colors.blue),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildStatCard(theme, isDark, Icons.check_circle, '$_totalTasksCompleted', 'Tasks Done', Colors.green),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _buildStatCard(theme, isDark, Icons.access_time, '${_totalHoursStudied}h', 'Studied', Colors.orange),
        ),
      ],
    );
  }

  Widget _buildStatCard(ThemeData theme, bool isDark, IconData icon, String value, String label, Color color) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withAlpha(13) : Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: isDark ? null : [BoxShadow(color: Colors.black.withAlpha(13), blurRadius: 10, offset: const Offset(0, 2))],
      ),
      child: Column(
        children: [
          Icon(icon, color: color, size: 28),
          const SizedBox(height: 8),
          Text(value, style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
          Text(label, style: theme.textTheme.bodySmall),
        ],
      ),
    );
  }

  Widget _buildProgressChart(ThemeData theme, bool isDark) {
    // Process data for chart
    // Display last 7 days or current week days
    final now = DateTime.now();
    final weekDays = List.generate(7, (i) {
      // Assuming week starts on Monday as per service logic
      final monday = now.subtract(Duration(days: now.weekday - 1));
      return monday.add(Duration(days: i));
    });

    // Calculate max Y for scaling
    double maxY = 4; // Minimum height
    
    final spots = <FlSpot>[];
    
    for (int i = 0; i < 7; i++) {
        final date = weekDays[i];
        final dayTasks = _weeklyTasks.where((t) => 
            t.date.year == date.year && 
            t.date.month == date.month && 
            t.date.day == date.day
        ).toList();
        
        final completed = dayTasks.where((t) => t.status == 'completed').length;
        if (dayTasks.length > maxY) maxY = dayTasks.length.toDouble();
        
        spots.add(FlSpot(i.toDouble(), completed.toDouble()));
    }

    return Container(
      height: 220,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2C) : Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: isDark ? null : [BoxShadow(color: Colors.black.withAlpha(10), blurRadius: 10, offset: const Offset(0, 4))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Weekly Progress',
                style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: theme.colorScheme.primary.withAlpha(25),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  'This Week',
                  style: TextStyle(
                    color: theme.colorScheme.primary,
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),
          Expanded(
            child: LineChart(
              LineChartData(
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  horizontalInterval: 1,
                  getDrawingHorizontalLine: (value) {
                    return FlLine(
                      color: isDark ? Colors.white10 : Colors.grey.shade200,
                      strokeWidth: 1,
                    );
                  },
                ),
                titlesData: FlTitlesData(
                  show: true,
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 30,
                      interval: 1,
                      getTitlesWidget: (value, meta) {
                        final index = value.toInt();
                        if (index >= 0 && index < 7) {
                           final date = weekDays[index];
                           final isToday = date.day == now.day && date.month == now.month;
                           return Padding(
                             padding: const EdgeInsets.only(top: 8.0),
                             child: Text(
                               DateFormat('E').format(date)[0], // M, T, W...
                               style: TextStyle(
                                 color: isToday ? theme.colorScheme.primary : (isDark ? Colors.white54 : Colors.black54),
                                 fontWeight: isToday ? FontWeight.bold : FontWeight.normal,
                                 fontSize: 12,
                               ),
                             ),
                           );
                        }
                        return const Text('');
                      },
                    ),
                  ),
                  leftTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      interval: 1, // Step is 1 task
                      reservedSize: 28,
                      getTitlesWidget: (value, meta) {
                        if (value % 1 == 0) {
                          return Text(
                            value.toInt().toString(),
                            style: TextStyle(
                              color: isDark ? Colors.white38 : Colors.black38,
                              fontSize: 10,
                            ),
                          );
                        }
                        return const SizedBox.shrink();
                      },
                    ),
                  ),
                ),
                borderData: FlBorderData(show: false),
                minX: 0,
                maxX: 6,
                minY: 0,
                maxY: maxY + 1,
                lineBarsData: [
                  LineChartBarData(
                    spots: spots,
                    isCurved: true,
                    gradient: LinearGradient(
                      colors: [
                        theme.colorScheme.primary,
                        theme.colorScheme.tertiary,
                      ],
                    ),
                    barWidth: 3,
                    isStrokeCapRound: true,
                    dotData: FlDotData(
                      show: true,
                      getDotPainter: (spot, percent, barData, index) {
                        return FlDotCirclePainter(
                          radius: 4,
                          color: isDark ? Colors.black : Colors.white,
                          strokeWidth: 2,
                          strokeColor: theme.colorScheme.primary,
                        );
                      },
                    ),
                    belowBarData: BarAreaData(
                      show: true,
                      gradient: LinearGradient(
                        colors: [
                          theme.colorScheme.primary.withOpacity(0.3),
                          theme.colorScheme.primary.withOpacity(0.0),
                        ],
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPlansSection(ThemeData theme, bool isDark, String title, List<StudyPlan> plans) {
    if (plans.isEmpty) return const SizedBox.shrink();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 12),
          child: Text(
            title,
            style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
          ),
        ),
        ...plans.map((plan) => _buildPlanCard(plan, theme, isDark)),
      ],
    );
  }

  Widget _buildPlanCard(StudyPlan plan, ThemeData theme, bool isDark) {
    final isActive = plan.status == 'active';
    final daysLeft = plan.daysUntilExam ?? 0;
    
    return GestureDetector(
      onTap: () => Navigator.pushNamed(
        context, 
        '/learning/plan_detail',
        arguments: {'planId': plan.id},
      ).then((_) => _loadData()),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isDark ? Colors.white.withAlpha(13) : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isActive ? theme.colorScheme.primary.withAlpha(125) : Colors.grey.withAlpha(75),
            width: isActive ? 2 : 1,
          ),
          boxShadow: isDark ? null : [BoxShadow(color: Colors.black.withAlpha(13), blurRadius: 10)],
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isActive ? theme.colorScheme.primary.withAlpha(50) : Colors.grey.withAlpha(50),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                Icons.school,
                color: isActive ? theme.colorScheme.primary : Colors.grey,
                size: 24,
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          plan.examType,
                          style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                        ),
                      ),
                      if (isActive)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.green.withAlpha(50),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Text('Active', style: TextStyle(color: Colors.green, fontWeight: FontWeight.bold, fontSize: 12)),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    isActive
                        ? '$daysLeft days left • ${plan.subjects.length} subjects'
                        : 'Completed • ${plan.subjects.length} subjects',
                    style: theme.textTheme.bodySmall,
                  ),
                ],
              ),
            ),
            Icon(
              Icons.chevron_right,
              color: theme.colorScheme.onSurface.withAlpha(125),
            ),
          ],
        ),
      ),
    );
  }
}
