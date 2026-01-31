import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import '../../models/mentorship_goal.dart';
import '../../models/milestone.dart';
import '../../services/mentorship_goals_service.dart';

class GoalDetailsScreen extends StatefulWidget {
  final MentorshipGoal goal;

  const GoalDetailsScreen({Key? key, required this.goal}) : super(key: key);

  @override
  State<GoalDetailsScreen> createState() => _GoalDetailsScreenState();
}

class _GoalDetailsScreenState extends State<GoalDetailsScreen> {
  final _goalsService = MentorshipGoalsService();

  @override
  Widget build(BuildContext context) {
    final categoryColor = _getCategoryColor(widget.goal.category);
    final isCompleted = widget.goal.status == 'completed';

    return Scaffold(
      appBar: AppBar(
        title: const Text('Goal Details'),
        backgroundColor: categoryColor,
        foregroundColor: Colors.white,
        actions: [
          if (!isCompleted)
            PopupMenuButton(
              itemBuilder: (context) => [
                const PopupMenuItem(
                  value: 'complete',
                  child: Row(
                    children: [
                      Icon(Icons.check_circle, size: 18),
                      SizedBox(width: 8),
                      Text('Mark as Complete'),
                    ],
                  ),
                ),
              ],
              onSelected: (value) {
                if (value == 'complete') {
                  _completeGoal();
                }
              },
            ),
        ],
      ),
      body: StreamBuilder<MentorshipGoal?>(
        stream: _goalsService.getGoalStream(widget.goal.id),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          final goal = snapshot.data ?? widget.goal;

          return SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Goal Header Card
                _buildGoalHeader(goal, categoryColor),

                const SizedBox(height: 16),

                // Progress Chart
                _buildProgressSection(goal, categoryColor),

                const SizedBox(height: 24),

                // Milestones Section
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Milestones',
                        style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                      ),
                      if (!isCompleted)
                        FilledButton.icon(
                          onPressed: () => _showAddMilestoneDialog(context, goal.id, goal.mentorshipId),
                          icon: const Icon(Icons.add, size: 18),
                          label: const Text('Add'),
                          style: FilledButton.styleFrom(backgroundColor: categoryColor),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),

                // Milestones List
                StreamBuilder<List<Milestone>>(
                  stream: _goalsService.getGoalMilestones(goal.id),
                  builder: (context, milestonesSnapshot) {
                    if (milestonesSnapshot.connectionState == ConnectionState.waiting) {
                      return const Center(child: Padding(
                        padding: EdgeInsets.all(32),
                        child: CircularProgressIndicator(),
                      ));
                    }

                    if (!milestonesSnapshot.hasData || milestonesSnapshot.data!.isEmpty) {
                      return Padding(
                        padding: const EdgeInsets.all(32),
                        child: Center(
                          child: Column(
                            children: [
                              Icon(Icons.flag_outlined, size: 48, color: Colors.grey[400]),
                              const SizedBox(height: 12),
                              Text(
                                'No milestones yet',
                                style: TextStyle(color: Colors.grey[600]),
                              ),
                              if (!isCompleted)
                                TextButton(
                                  onPressed: () => _showAddMilestoneDialog(context, goal.id, goal.mentorshipId),
                                  child: const Text('Add First Milestone'),
                                ),
                            ],
                          ),
                        ),
                      );
                    }

                    final milestones = milestonesSnapshot.data!;
                    return ListView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: milestones.length,
                      itemBuilder: (context, index) {
                        return _buildMilestoneCard(milestones[index], categoryColor, isCompleted);
                      },
                    );
                  },
                ),
                const SizedBox(height: 32),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildGoalHeader(MentorshipGoal goal, Color categoryColor) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: categoryColor.withOpacity(0.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Category badge
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: categoryColor.withOpacity(0.2),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(_getCategoryIcon(goal.category), size: 16, color: categoryColor),
                const SizedBox(width: 6),
                Text(
                  goal.category.toUpperCase(),
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.bold,
                    color: categoryColor,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Title
          Text(
            goal.title,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),

          // Description
          if (goal.description.isNotEmpty)
            Text(
              goal.description,
              style: TextStyle(fontSize: 15, color: Colors.grey[700]),
            ),
          const SizedBox(height: 16),

          // Meta info
          Wrap(
            spacing: 16,
            runSpacing: 8,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.calendar_today, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 6),
                  Text(
                    'Target: ${DateFormat('MMM d, yyyy').format(goal.targetDate)}',
                    style: TextStyle(fontSize: 13, color: Colors.grey[700]),
                  ),
                ],
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.person_outline, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 6),
                  FutureBuilder<DocumentSnapshot>(
                    future: FirebaseFirestore.instance.collection('users').doc(goal.studentId).get(),
                    builder: (context, snapshot) {
                      final studentName = snapshot.hasData && snapshot.data!.exists
                          ? (snapshot.data!.data() as Map<String, dynamic>)['fullName'] ?? 'Student'
                          : 'Student';
                      return Text(
                        studentName,
                        style: TextStyle(fontSize: 13, color: Colors.grey[700]),
                      );
                    },
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildProgressSection(MentorshipGoal goal, Color categoryColor) {
    final progress = goal.progressPercentage / 100;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  // Circular Progress
                  SizedBox(
                    width: 120,
                    height: 120,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        SizedBox(
                          width: 120,
                          height: 120,
                          child: CircularProgressIndicator(
                            value: progress,
                            strokeWidth: 12,
                            backgroundColor: Colors.grey[200],
                            valueColor: AlwaysStoppedAnimation<Color>(categoryColor),
                          ),
                        ),
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '${goal.progressPercentage.toStringAsFixed(0)}%',
                              style: TextStyle(
                                fontSize: 28,
                                fontWeight: FontWeight.bold,
                                color: categoryColor,
                              ),
                            ),
                            const Text(
                              'Complete',
                              style: TextStyle(fontSize: 12, color: Colors.grey),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  // Stats
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildStatRow(
                        Icons.flag,
                        'Total Milestones',
                        goal.totalMilestones.toString(),
                      ),
                      const SizedBox(height: 12),
                      _buildStatRow(
                        Icons.check_circle,
                        'Completed',
                        goal.completedMilestones.toString(),
                        Colors.green,
                      ),
                      const SizedBox(height: 12),
                      _buildStatRow(
                        Icons.pending,
                        'Remaining',
                        (goal.totalMilestones - goal.completedMilestones).toString(),
                        Colors.orange,
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStatRow(IconData icon, String label, String value, [Color? color]) {
    return Row(
      children: [
        Icon(icon, size: 18, color: color ?? Colors.grey[600]),
        const SizedBox(width: 8),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(fontSize: 11, color: Colors.grey)),
            Text(
              value,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: color,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildMilestoneCard(Milestone milestone, Color categoryColor, bool goalCompleted) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: Checkbox(
          value: milestone.isCompleted,
          onChanged: goalCompleted
              ? null
              : (value) {
                  if (value != null) {
                    if (value) {
                      _goalsService.completeMilestone(milestone.id);
                    } else {
                      _goalsService.uncompleteMilestone(milestone.id);
                    }
                  }
                },
          activeColor: categoryColor,
        ),
        title: Text(
          milestone.title,
          style: TextStyle(
            decoration: milestone.isCompleted ? TextDecoration.lineThrough : null,
            fontWeight: FontWeight.w500,
          ),
        ),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (milestone.description != null && milestone.description!.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                milestone.description!,
                style: const TextStyle(fontSize: 12),
              ),
            ],
            if (milestone.dueDate != null) ...[
              const SizedBox(height: 4),
              Row(
                children: [
                  Icon(
                    Icons.calendar_today,
                    size: 12,
                    color: milestone.isOverdue ? Colors.red : Colors.grey,
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      'Due: ${DateFormat('MMM dd, yyyy').format(milestone.dueDate!)}',
                      style: TextStyle(
                        fontSize: 12,
                        color: milestone.isOverdue ? Colors.red : Colors.grey,
                      ),
                    ),
                  ),
                  if (milestone.isOverdue && !milestone.isCompleted) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.red.shade100,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        'OVERDUE',
                        style: TextStyle(
                          fontSize: 9,
                          color: Colors.red.shade700,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ],
        ),
        trailing: !goalCompleted
            ? IconButton(
                icon: const Icon(Icons.delete_outline, color: Colors.red),
                onPressed: () => _deleteMilestone(milestone.id),
              )
            : null,
      ),
    );
  }

  void _showAddMilestoneDialog(BuildContext context, String goalId, String mentorshipId) {
    final titleController = TextEditingController();
    final descriptionController = TextEditingController();
    DateTime? dueDate;

    showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) => AlertDialog(
          title: const Text('Add Milestone'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: titleController,
                  decoration: const InputDecoration(
                    labelText: 'Milestone Title',
                    hintText: 'e.g., Complete chapter 3',
                    border: OutlineInputBorder(),
                  ),
                  maxLength: 100,
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: descriptionController,
                  decoration: const InputDecoration(
                    labelText: 'Description (optional)',
                    border: OutlineInputBorder(),
                  ),
                  maxLines: 2,
                  maxLength: 200,
                ),
                const SizedBox(height: 16),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.calendar_today),
                  title: Text(dueDate != null
                      ? DateFormat('MMM d, yyyy').format(dueDate!)
                      : 'No due date'),
                  trailing: dueDate != null
                      ? IconButton(
                          icon: const Icon(Icons.clear),
                          onPressed: () => setState(() => dueDate = null),
                        )
                      : null,
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: dueDate ?? DateTime.now(),
                      firstDate: DateTime.now(),
                      lastDate: DateTime.now().add(const Duration(days: 365)),
                    );
                    if (picked != null) {
                      setState(() => dueDate = picked);
                    }
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () async {
                if (titleController.text.trim().isEmpty) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Please enter a milestone title')),
                  );
                  return;
                }

                try {
                  await _goalsService.createMilestone(
                    goalId: goalId,
                    mentorshipId: mentorshipId,
                    title: titleController.text.trim(),
                    description: descriptionController.text.trim().isEmpty
                        ? null
                        : descriptionController.text.trim(),
                    dueDate: dueDate,
                  );

                  Navigator.pop(context);
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Milestone added!'),
                      backgroundColor: Colors.green,
                    ),
                  );
                } catch (e) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('Error: $e')),
                  );
                }
              },
              child: const Text('Add'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _deleteMilestone(String milestoneId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Milestone'),
        content: const Text('Are you sure you want to delete this milestone?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      try {
        await _goalsService.deleteMilestone(milestoneId);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Milestone deleted')),
          );
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error: $e')),
          );
        }
      }
    }
  }

  Future<void> _completeGoal() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Complete Goal'),
        content: const Text('Mark this goal as completed? This action can be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.green),
            child: const Text('Complete'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      try {
        await _goalsService.completeGoal(widget.goal.id);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Goal marked as complete! 🎉'),
              backgroundColor: Colors.green,
            ),
          );
          Navigator.pop(context); // Return to previous screen
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Error: $e')),
          );
        }
      }
    }
  }

  Color _getCategoryColor(String category) {
    switch (category.toLowerCase()) {
      case 'career':
        return Colors.blue;
      case 'academic':
        return Colors.purple;
      case 'skill':
        return Colors.orange;
      case 'personal':
        return Colors.green;
      default:
        return Colors.grey;
    }
  }

  IconData _getCategoryIcon(String category) {
    switch (category.toLowerCase()) {
      case 'career':
        return Icons.work_outline;
      case 'academic':
        return Icons.school_outlined;
      case 'skill':
        return Icons.star_outline;
      case 'personal':
        return Icons.person_outline;
      default:
        return Icons.flag_outlined;
    }
  }
}
