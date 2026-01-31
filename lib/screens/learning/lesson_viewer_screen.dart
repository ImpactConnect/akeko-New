import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../../models/lesson.dart';
import '../../services/learning_paths_service.dart';

class LessonViewerScreen extends StatefulWidget {
  final Lesson lesson;
  final String pathId;

  const LessonViewerScreen({
    Key? key,
    required this.lesson,
    required this.pathId,
  }) : super(key: key);

  @override
  State<LessonViewerScreen> createState() => _LessonViewerScreenState();
}

class _LessonViewerScreenState extends State<LessonViewerScreen> {
  final _pathsService = LearningPathsService();
  bool _isCompleted = false;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _checkCompletion();
  }

  Future<void> _checkCompletion() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      final progress = await _pathsService.getStudentProgress(user.uid, widget.pathId);
      if (mounted) {
        setState(() {
          _isCompleted = progress?.hasCompletedLesson(widget.lesson.id) ?? false;
          _isLoading = false;
        });
      }
    } else {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Lesson'),
        backgroundColor: Colors.deepPurple,
        foregroundColor: Colors.white,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Header
                  _buildHeader(),

                  // Content
                  _buildContent(),

                  // Resources (if any)
                  if (widget.lesson.resourceIds.isNotEmpty) _buildResources(),

                  const SizedBox(height: 80), // Space for bottom bar
                ],
              ),
            ),
      bottomNavigationBar: _buildBottomBar(),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.all(24),
      color: Colors.deepPurple.shade50,
      width: double.infinity,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                widget.lesson.typeIcon,
                style: const TextStyle(fontSize: 24),
              ),
              const SizedBox(width: 8),
              Chip(
                label: Text(widget.lesson.type),
                backgroundColor: Colors.white,
              ),
              const Spacer(),
              if (_isCompleted)
                const Chip(
                  label: Text('Completed'),
                  backgroundColor: Colors.green,
                  labelStyle: TextStyle(color: Colors.white),
                ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            widget.lesson.title,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Icon(Icons.schedule, size: 16, color: Colors.grey[600]),
              const SizedBox(width: 4),
              Text(widget.lesson.durationText),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildContent() {
    return Container(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Lesson Content',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 16),
          // Markdown viewer for lesson content
          MarkdownBody(
            data: widget.lesson.content.isNotEmpty
                ? widget.lesson.content
                : '# Welcome to this lesson!\n\nContent will be added by your mentor.',
            styleSheet: MarkdownStyleSheet(
              h1: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
              h2: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              h3: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              p: const TextStyle(fontSize: 16, height: 1.5),
              code: TextStyle(
                backgroundColor: Colors.grey[200],
                fontFamily: 'monospace',
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildResources() {
    return Container(
      padding: const EdgeInsets.all(24),
      color: Colors.grey[50],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Resources',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          Text(
            '${widget.lesson.resourceIds.length} resources attached',
            style: const TextStyle(color: Colors.grey),
          ),
          const SizedBox(height: 12),
          // Placeholder for resources
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Row(
              children: [
                Icon(Icons.file_present, color: Colors.grey[400]),
                const SizedBox(width: 12),
                const Text('Resource library coming soon'),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBottomBar() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.1),
            blurRadius: 10,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: SafeArea(
        child: FilledButton.icon(
          onPressed: _isCompleted ? null : _markComplete,
          icon: Icon(_isCompleted ? Icons.check_circle : Icons.check_circle_outline),
          label: Text(_isCompleted ? 'Completed' : 'Mark as Complete'),
          style: FilledButton.styleFrom(
            backgroundColor: _isCompleted ? Colors. grey : Colors.green,
            minimumSize: const Size(double.infinity, 48),
          ),
        ),
      ),
    );
  }

  Future<void> _markComplete() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in')),
      );
      return;
    }

    try {
      await _pathsService.markLessonComplete(user.uid, widget.pathId, widget.lesson.id);
      setState(() => _isCompleted = true);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Lesson marked as complete! 🎉'),
            backgroundColor: Colors.green,
          ),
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
