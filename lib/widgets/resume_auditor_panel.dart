import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import '../utils/constants.dart';

class ResumeAuditorPanel extends StatefulWidget {
  final String resumeId;
  final VoidCallback onApplied;

  const ResumeAuditorPanel({
    super.key,
    required this.resumeId,
    required this.onApplied,
  });

  @override
  State<ResumeAuditorPanel> createState() => _ResumeAuditorPanelState();
}

class _ResumeAuditorPanelState extends State<ResumeAuditorPanel> {
  bool _loading = true;
  int _score = 0;
  String _summary = '';
  List<Map<String, dynamic>> _feedback = [];
  bool _optimizing = false;

  @override
  void initState() {
    super.initState();
    _analyzeResume();
  }

  Future<void> _analyzeResume() async {
    setState(() => _loading = true);
    
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.analyzeResumeVsJobEndpoint,
      );
      
      final response = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'resumeId': widget.resumeId}),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          _score = data['score'] ?? 0;
          _summary = data['summary'] ?? '';
          _feedback = List<Map<String, dynamic>>.from(data['feedback'] ?? []);
        });
      } else {
        throw Exception('Analysis failed: ${response.statusCode}');
      }
    } catch (e) {
      debugPrint('Error analyzing resume: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to analyze resume: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _optimizeSection(Map<String, dynamic> feedbackItem) async {
    setState(() => _optimizing = true);

    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.optimizeResumeSectionEndpoint,
      );

      final response = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'resumeId': widget.resumeId,
          'section': feedbackItem['section'],
          'feedbackId': feedbackItem['id'],
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        _showOptimizationDialog(
          feedbackItem,
          data['optimized'] ?? '',
        );
      } else {
        throw Exception('Optimization failed: ${response.statusCode}');
      }
    } catch (e) {
      debugPrint('Error optimizing: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to optimize: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _optimizing = false);
    }
  }

  void _showOptimizationDialog(
    Map<String, dynamic> feedbackItem,
    String optimized,
  ) {
    final controller = TextEditingController(text: optimized);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            Icon(Icons.auto_awesome, color: Theme.of(context).colorScheme.primary),
            const SizedBox(width: 8),
            const Expanded(child: Text('AI Optimization')),
          ],
        ),
        content: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  feedbackItem['description'] ?? '',
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurface,
                    fontSize: 13,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              const Text(
                'Optimized Content (Editable):',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: controller,
                maxLines: 8,
                decoration: const InputDecoration(
                  border: OutlineInputBorder(),
                  hintText: 'Edit the AI suggestion...',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton.icon(
            onPressed: () {
              Navigator.pop(ctx);
              _applyOptimization(
                feedbackItem['section'],
                controller.text,
              );
            },
            icon: const Icon(Icons.check),
            label: const Text('Apply to Resume'),
          ),
        ],
      ),
    );
  }

  Future<void> _applyOptimization(String section, String newContent) async {
    setState(() => _loading = true);

    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.applyOptimizationEndpoint,
      );

      final response = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'resumeId': widget.resumeId,
          'section': section,
          'newContent': newContent,
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          _score = data['newScore'] ?? _score;
          _feedback = List<Map<String, dynamic>>.from(
            data['newFeedback'] ?? [],
          );
        });

        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('✅ Resume updated successfully!'),
              backgroundColor: Colors.green,
            ),
          );
          widget.onApplied();
        }
      } else {
        throw Exception('Apply failed: ${response.statusCode}');
      }
    } catch (e) {
      debugPrint('Error applying optimization: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to apply: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Color _getScoreColor() {
    if (_score >= 80) return Colors.green;
    if (_score >= 50) return Colors.orange;
    return Colors.red;
  }

  String _getScoreLabel() {
    if (_score >= 80) return 'Excellent';
    if (_score >= 50) return 'Good';
    return 'Needs Work';
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      height: MediaQuery.of(context).size.height * 0.7,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        children: [
          // Handle bar
          Container(
            margin: const EdgeInsets.symmetric(vertical: 12),
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey[300],
              borderRadius: BorderRadius.circular(2),
            ),
          ),

          if (_loading)
            const Expanded(
              child: Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    CircularProgressIndicator(),
                    SizedBox(height: 16),
                    Text('Analyzing your resume...'),
                  ],
                ),
              ),
            )
          else
            Expanded(
              child: Column(
                children: [
                  _buildScoreCard(),
                  const Divider(),
                  Expanded(child: _buildFeedbackList()),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildScoreCard() {
    final scoreColor = _getScoreColor();

    return Container(
      padding: const EdgeInsets.all(20),
      child: Row(
        children: [
          Stack(
            alignment: Alignment.center,
            children: [
              SizedBox(
                width: 80,
                height: 80,
                child: CircularProgressIndicator(
                  value: _score / 100,
                  strokeWidth: 8,
                  backgroundColor: scoreColor.withOpacity(0.2),
                  valueColor: AlwaysStoppedAnimation<Color>(scoreColor),
                ),
              ),
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '$_score',
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.bold,
                      color: scoreColor,
                    ),
                  ),
                  Text(
                    '/100',
                    style: TextStyle(
                      fontSize: 12,
                      color: Colors.grey[600],
                    ),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(width: 20),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Resume Audit Score',
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        color: Colors.grey[600],
                      ),
                ),
                Text(
                  _getScoreLabel(),
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: scoreColor,
                      ),
                ),
                if (_summary.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      _summary,
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey[600],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFeedbackList() {
    if (_feedback.isEmpty) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.check_circle, size: 64, color: Colors.green),
            SizedBox(height: 16),
            Text('Great job! No issues found.'),
          ],
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: _feedback.length,
      separatorBuilder: (_, __) => const Divider(height: 24),
      itemBuilder: (context, index) {
        final item = _feedback[index];
        final priority = item['priority'] ?? 'medium';
        final hasOptimize = item['section'] != null;

        Color priorityColor = Colors.grey;
        if (priority == 'high') priorityColor = Colors.red;
        if (priority == 'medium') priorityColor = Colors.orange;

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: priorityColor.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(
                    _getIconForCategory(item['category']),
                    color: priorityColor,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              item['title'] ?? '',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 15,
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: priorityColor.withOpacity(0.1),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Text(
                              priority.toUpperCase(),
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: priorityColor,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        item['description'] ?? '',
                        style: TextStyle(
                          fontSize: 13,
                          color: Colors.grey[700],
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (hasOptimize)
              Padding(
                padding: const EdgeInsets.only(top: 12, left: 44),
                child: FilledButton.icon(
                  onPressed: _optimizing ? null : () => _optimizeSection(item),
                  icon: const Icon(Icons.auto_awesome, size: 16),
                  label: const Text('Optimize with AI'),
                  style: FilledButton.styleFrom(
                    backgroundColor:
                        Theme.of(context).colorScheme.primary.withOpacity(0.1),
                    foregroundColor: Theme.of(context).colorScheme.primary,
                    visualDensity: VisualDensity.compact,
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  IconData _getIconForCategory(String? category) {
    switch (category?.toLowerCase()) {
      case 'skills':
        return Icons.build;
      case 'experience':
        return Icons.work;
      case 'summary':
        return Icons.description;
      case 'education':
        return Icons.school;
      case 'overall':
        return Icons.check_circle;
      default:
        return Icons.info;
    }
  }
}
