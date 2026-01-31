import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../models/learning_path.dart';
import '../../models/student_progress.dart';
import '../../services/learning_paths_service.dart';
import 'path_details_screen.dart';
import 'create_path_screen.dart';

class PathsBrowserScreen extends StatefulWidget {
  const PathsBrowserScreen({Key? key}) : super(key: key);

  @override
  State<PathsBrowserScreen> createState() => _PathsBrowserScreenState();
}

class _PathsBrowserScreenState extends State<PathsBrowserScreen> {
  final _pathsService = LearningPathsService();
  String _selectedCategory = 'All';
  String _selectedDifficulty = 'All';
  bool _isMentor = false;

  @override
  void initState() {
    super.initState();
    _checkUserRole();
  }

  Future<void> _checkUserRole() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user != null) {
      final userDoc = await FirebaseFirestore.instance.collection('users').doc(user.uid).get();
      if (mounted && userDoc.exists) {
        final role = (userDoc.data()?['role'] ?? 'student').toString().toLowerCase();
        setState(() {
          _isMentor = role == 'mentor' || role == 'admin';
        });
      }
    }
  }

  final List<String> _categories = ['All', 'Programming', 'Career', 'Academic', 'Design', 'Business'];
  final List<String> _difficulties = ['All', 'Beginner', 'Intermediate', 'Advanced'];

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryColor = Theme.of(context).colorScheme.primary;

    return Scaffold(
      body: Column(
        children: [
          // Filters
          Container(
            padding: const EdgeInsets.all(16),
            color: isDark ? const Color(0xFF1E1E2E) : Colors.deepPurple.shade50,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Browse Learning Paths',
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: _buildFilterChip('Category', _selectedCategory, _categories, (value) {
                        setState(() => _selectedCategory = value);
                      }, isDark),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _buildFilterChip('Difficulty', _selectedDifficulty, _difficulties, (value) {
                        setState(() => _selectedDifficulty = value);
                      }, isDark),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // My Enrolled Paths Section
          if (user != null) ...[
            _buildEnrolledPathsSection(user.uid),
          ],

          // All Paths
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: _getFilteredPathsStream(),
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.school_outlined, size: 64, color: isDark ? Colors.grey[600] : Colors.grey[400]),
                        const SizedBox(height: 16),
                        Text(
                          'No learning paths found',
                          style: TextStyle(fontSize: 16, color: isDark ? Colors.grey[400] : Colors.grey[600]),
                        ),
                      ],
                    ),
                  );
                }

                final paths = snapshot.data!.docs
                    .map((doc) => LearningPath.fromFirestore(doc))
                    .toList();

                return ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: paths.length,
                  itemBuilder: (context, index) {
                    return _buildPathCard(paths[index], user);
                  },
                );
              },
            ),
          ),
        ],
      ),
      floatingActionButton: _isMentor
          ? FloatingActionButton.extended(
              onPressed: () async {
                await Navigator.push(
                  context,
                  MaterialPageRoute(builder: (context) => const CreatePathScreen()),
                );
              },
              icon: const Icon(Icons.add),
              label: const Text('Create Path'),
              backgroundColor: primaryColor,
            )
          : null,
    );
  }

  Widget _buildEnrolledPathsSection(String userId) {
    return StreamBuilder<List<StudentProgress>>(
      stream: _pathsService.getStudentEnrolledPaths(userId),
      builder: (context, snapshot) {
        if (!snapshot.hasData || snapshot.data!.isEmpty) {
          return const SizedBox.shrink();
        }

        final enrolledPaths = snapshot.data!;

        return Container(
          padding: const EdgeInsets.all(16),
          color: Colors.blue.shade50,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'My Learning Paths',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              SizedBox(
                height: 120,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: enrolledPaths.length,
                  itemBuilder: (context, index) {
                    return _buildEnrolledPathChip(enrolledPaths[index]);
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildEnrolledPathChip(StudentProgress progress) {
    return FutureBuilder<LearningPath?>(
      future: _pathsService.getPath(progress.pathId),
      builder: (context, snapshot) {
        if (!snapshot.hasData) {
          return const SizedBox(width: 200, child: Card(child: Center(child: CircularProgressIndicator())));
        }

        final path = snapshot.data!;
        return SizedBox(
          width: 200,
          child: Card(
            margin: const EdgeInsets.only(right: 12),
            child: InkWell(
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (context) => PathDetailsScreen(path: path),
                  ),
                );
              },
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      path.title,
                      style: const TextStyle(fontWeight: FontWeight.bold),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const Spacer(),
                    LinearProgressIndicator(
                      value: progress.overallProgress / 100,
                      backgroundColor: Colors.grey[200],
                      valueColor: const AlwaysStoppedAnimation<Color>(Colors.blue),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      progress.progressText,
                      style: const TextStyle(fontSize: 12, color: Colors.grey),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildFilterChip(String label, String selected, List<String> options, Function(String) onSelected, bool isDark) {
    return DropdownButtonFormField<String>(
      value: selected,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        filled: true,
        fillColor: isDark ? const Color(0xFF2A2A40) : Colors.white,
      ),
      dropdownColor: isDark ? const Color(0xFF2A2A40) : Colors.white,
      items: options.map((option) {
        return DropdownMenuItem(value: option, child: Text(option));
      }).toList(),
      onChanged: (value) {
        if (value != null) onSelected(value);
      },
    );
  }

  Stream<QuerySnapshot> _getFilteredPathsStream() {
    Query query = FirebaseFirestore.instance.collection('learningPaths')
        .where('isPublic', isEqualTo: true);

    if (_selectedCategory != 'All') {
      query = query.where('category', isEqualTo: _selectedCategory);
    }

    if (_selectedDifficulty != 'All') {
      query = query.where('difficulty', isEqualTo: _selectedDifficulty);
    }

    return query.orderBy('createdAt', descending: true).snapshots();
  }

  Widget _buildPathCard(LearningPath path, User? user) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: InkWell(
        onTap: () {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (context) => PathDetailsScreen(path: path),
            ),
          );
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Row(
                children: [
                  _buildDifficultyBadge(path.difficulty),
                  const SizedBox(width: 8),
                  _buildCategoryChip(path.category),
                  const Spacer(),
                  Icon(Icons.people_outline, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(
                    '${path.enrollmentCount}',
                    style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Title & Description
              Text(
                path.title,
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              Text(
                path.description,
                style: TextStyle(fontSize: 14, color: Colors.grey[700]),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 12),

              // Meta Info
              Row(
                children: [
                  Icon(Icons.schedule, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(
                    path.durationText,
                    style: TextStyle(fontSize: 13, color: Colors.grey[700]),
                  ),
                  const SizedBox(width: 16),
                  Icon(Icons.library_books, size: 16, color: Colors.grey[600]),
                  const SizedBox(width: 4),
                  Text(
                    '${path.moduleCount} modules',
                    style: TextStyle(fontSize: 13, color: Colors.grey[700]),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Enroll Button
              if (user != null)
                FutureBuilder<StudentProgress?>(
                  future: _pathsService.getStudentProgress(user.uid, path.id),
                  builder: (context, snapshot) {
                    final isEnrolled = snapshot.hasData && snapshot.data != null;
                    return SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        onPressed: isEnrolled
                            ? null
                            : () => _enrollInPath(path.id, user.uid),
                        style: FilledButton.styleFrom(
                          backgroundColor: isEnrolled ? Colors.grey : Theme.of(context).colorScheme.primary,
                        ),
                        child: Text(isEnrolled ? 'Enrolled' : 'Enroll Now'),
                      ),
                    );
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDifficultyBadge(String difficulty) {
    Color color;
    switch (difficulty.toLowerCase()) {
      case 'beginner':
        color = Colors.green;
        break;
      case 'intermediate':
        color = Colors.orange;
        break;
      case 'advanced':
        color = Colors.red;
        break;
      default:
        color = Colors.grey;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color),
      ),
      child: Text(
        difficulty,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: color),
      ),
    );
  }

  Widget _buildCategoryChip(String category) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.blue.shade50,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        category,
        style: TextStyle(fontSize: 11, color: Colors.blue.shade700),
      ),
    );
  }

  Future<void> _enrollInPath(String pathId, String userId) async {
    try {
      await _pathsService.enrollStudent(userId, pathId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Successfully enrolled in learning path!'),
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
