import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'manage_questions_view.dart';

class SubjectYearsView extends StatefulWidget {
  final String examType;
  final String subject;

  const SubjectYearsView({
    super.key,
    required this.examType,
    required this.subject,
  });

  @override
  State<SubjectYearsView> createState() => _SubjectYearsViewState();
}

class _SubjectYearsViewState extends State<SubjectYearsView> {
  late Future<List<String>> _yearsFuture;

  @override
  void initState() {
    super.initState();
    _yearsFuture = _fetchYears();
  }

  Future<List<String>> _fetchYears() async {
    try {
      debugPrint('[SubjectYearsView] Fetching years for ${widget.examType}/${widget.subject}');
      
      // Query questions directly to get unique years
      final snapshot = await FirebaseFirestore.instance
          .collection('past_questions')
          .doc(widget.examType)
          .collection(widget.subject)
          .get();

      debugPrint('[SubjectYearsView] Found ${snapshot.docs.length} questions');
      
      // Extract unique years from questions
      final yearsSet = <String>{};
      for (var doc in snapshot.docs) {
        final data = doc.data();
        if (data['year'] != null) {
          yearsSet.add(data['year'].toString());
          debugPrint('[SubjectYearsView] Found year: ${data['year']}');
        }
      }

      final years = yearsSet.toList();
      years.sort((a, b) => b.compareTo(a)); // Sort descending (newest first)
      
      debugPrint('[SubjectYearsView] Total unique years: ${years.length}');
      return years;
    } catch (e) {
      debugPrint('[SubjectYearsView] Error fetching years: $e');
      return [];
    }
  }

  void _navigateToQuestions(String year) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => ManageQuestionsView(
          examType: widget.examType,
          subject: widget.subject,
          year: year,
        ),
      ),
    );
  }

  Future<void> _deleteYear(String year) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Year?'),
        content: Text(
          'Are you sure you want to delete all questions from $year?\n\n⚠️ WARNING: This action cannot be undone!',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    try {
      // Query all questions for this year
      final snapshot = await FirebaseFirestore.instance
          .collection('past_questions')
          .doc(widget.examType)
          .collection(widget.subject)
          .where('year', isEqualTo: year)
          .get();

      // Delete in batches
      final batch = FirebaseFirestore.instance.batch();
      int count = 0;
      
      for (var doc in snapshot.docs) {
        batch.delete(doc.reference);
        count++;
        if (count % 400 == 0) {
          await batch.commit();
        }
      }
      
      if (count > 0) await batch.commit();

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Deleted $count questions from $year'),
            backgroundColor: Colors.green,
          ),
        );
        
        // Refresh the years list
        setState(() {
          _yearsFuture = _fetchYears();
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error deleting year: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('$widget.subject - ${widget.examType}'),
        elevation: 0,
      ),
      body: FutureBuilder<List<String>>(
        future: _yearsFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          if (snapshot.hasError) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.error_outline, size: 48, color: Colors.red),
                  const SizedBox(height: 16),
                  Text('Error: ${snapshot.error}'),
                ],
              ),
            );
          }

          final years = snapshot.data ?? [];

          if (years.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.calendar_today,
                    size: 64,
                    color: Colors.grey.shade300,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'No years available for ${widget.subject}',
                    style: TextStyle(color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 8),
                  const Text('Upload past questions to get started'),
                ],
              ),
            );
          }

          return Padding(
            padding: const EdgeInsets.all(24.0),
            child: GridView.builder(
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 4,
                crossAxisSpacing: 16,
                mainAxisSpacing: 16,
              ),
              itemCount: years.length,
              itemBuilder: (context, index) {
                final year = years[index];
                return Card(
                  elevation: 2,
                  child: Stack(
                    children: [
                      InkWell(
                        onTap: () => _navigateToQuestions(year),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(
                              Icons.calendar_month,
                              size: 40,
                              color: Colors.blue,
                            ),
                            const SizedBox(height: 12),
                            Text(
                              year,
                              style: const TextStyle(
                                fontSize: 24,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'View Questions',
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.grey.shade600,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Positioned(
                        top: 4,
                        right: 4,
                        child: IconButton(
                          icon: const Icon(
                            Icons.delete_outline,
                            color: Colors.red,
                            size: 20,
                          ),
                          onPressed: () => _deleteYear(year),
                          tooltip: 'Delete all questions from $year',
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
