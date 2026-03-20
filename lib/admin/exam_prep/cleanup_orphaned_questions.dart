import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Utility to clean up orphaned questions (questions whose subjects were deleted)
class CleanupOrphanedQuestionsView extends StatefulWidget {
  const CleanupOrphanedQuestionsView({super.key});

  @override
  State<CleanupOrphanedQuestionsView> createState() =>
      _CleanupOrphanedQuestionsViewState();
}

class _CleanupOrphanedQuestionsViewState
    extends State<CleanupOrphanedQuestionsView> {
  final _db = FirebaseFirestore.instance;
  bool _scanning = false;
  bool _cleaning = false;
  List<Map<String, dynamic>> _orphanedCollections = [];

  Future<void> _scanForOrphans() async {
    setState(() {
      _scanning = true;
      _orphanedCollections = [];
    });

    try {
      debugPrint('[CleanupOrphans] Starting scan...');
      
      // Get all exam types and their subjects from exam_config
      debugPrint('[CleanupOrphans] Fetching exam_config...');
      final configSnapshot = await _db.collection('exam_config').get();
      debugPrint('[CleanupOrphans] Found ${configSnapshot.docs.length} exam types');
      
      final validSubjects = <String, Set<String>>{};
      final allExamTypes = <String>[];

      for (final doc in configSnapshot.docs) {
        final examType = doc.id;
        allExamTypes.add(examType);
        final subjects = doc.data()['subjects'];
        if (subjects is List) {
          validSubjects[examType] =
              subjects.map((s) => s.toString()).toSet();
          debugPrint('[CleanupOrphans] $examType has ${validSubjects[examType]!.length} valid subjects: ${validSubjects[examType]}');
        } else {
          validSubjects[examType] = {};
          debugPrint('[CleanupOrphans] $examType has no subjects');
        }
      }

      debugPrint('[CleanupOrphans] Valid exam types: $allExamTypes');

      // Collect all unique subjects from valid subjects across all exam types
      final allKnownSubjects = <String>{};
      for (final subjects in validSubjects.values) {
        allKnownSubjects.addAll(subjects);
      }

      // Also add some common subjects that might exist as orphans
      allKnownSubjects.addAll([
        'Biology',
        'Chemistry',
        'Physics',
        'Mathematics',
        'English Language',
        'Geography',
        'Economics',
        'Government',
        'Literature in English',
        'Commerce',
        'Accounts',
        'CRK',
        'IRK',
        'Agricultural Science',
        'History',
        'Civic Education',
        'Computer Science',
        'Further Mathematics',
        'Technical Drawing',
        'Food and Nutrition',
        'Home Economics',
        'French',
        'Yoruba',
        'Igbo',
        'Hausa',
      ]);

      debugPrint('[CleanupOrphans] Checking ${allKnownSubjects.length} potential subjects across ${allExamTypes.length} exam types');

      // Check each exam type and subject combination
      int checkedCount = 0;
      for (final examType in allExamTypes) {
        final validSubjectsForExam = validSubjects[examType] ?? {};
        debugPrint('[CleanupOrphans] Checking $examType (valid subjects: ${validSubjectsForExam.length})');

        for (final subject in allKnownSubjects) {
          checkedCount++;
          try {
            final subjectSnapshot = await _db
                .collection('past_questions')
                .doc(examType)
                .collection(subject)
                .limit(1)
                .get();

            // If this subject has questions but is not in valid subjects, it's orphaned
            if (subjectSnapshot.docs.isNotEmpty) {
              debugPrint('[CleanupOrphans] Found questions in $examType/$subject');
              
              if (!validSubjectsForExam.contains(subject)) {
                debugPrint('[CleanupOrphans] ⚠️ ORPHAN DETECTED: $examType/$subject');
                
                // Count all questions in this subject
                final allQuestionsSnapshot = await _db
                    .collection('past_questions')
                    .doc(examType)
                    .collection(subject)
                    .get();

                _orphanedCollections.add({
                  'examType': examType,
                  'subject': subject,
                  'questionCount': allQuestionsSnapshot.docs.length,
                  'collectionPath': 'past_questions/$examType/$subject',
                });
                
                debugPrint('[CleanupOrphans] Added orphan: $examType/$subject (${allQuestionsSnapshot.docs.length} questions)');
              } else {
                debugPrint('[CleanupOrphans] ✓ Valid subject: $examType/$subject');
              }
            }
          } catch (e) {
            // Subject doesn't exist or permission denied, continue
            if (e.toString().contains('permission-denied')) {
              debugPrint('[CleanupOrphans] Permission denied for $examType/$subject');
            }
            continue;
          }
        }
      }

      debugPrint('[CleanupOrphans] Scan complete. Checked $checkedCount combinations, found ${_orphanedCollections.length} orphans');

      if (mounted) {
        setState(() => _scanning = false);
        
        if (_orphanedCollections.isEmpty) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('No orphaned questions found!'),
              backgroundColor: Colors.green,
            ),
          );
        }
      }
    } catch (e) {
      debugPrint('[CleanupOrphans] Error scanning: $e');
      if (mounted) {
        setState(() => _scanning = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error: $e\n\nCheck terminal for details.'),
            duration: const Duration(seconds: 5),
          ),
        );
      }
    }
  }

  Future<void> _cleanupOrphans() async {
    if (_orphanedCollections.isEmpty) return;

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm Cleanup'),
        content: Text(
          'This will permanently delete ${_orphanedCollections.length} orphaned subject collections and all their questions.\n\nThis action cannot be undone!',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Delete All'),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    setState(() => _cleaning = true);

    try {
      int totalDeleted = 0;

      for (final orphan in _orphanedCollections) {
        final examType = orphan['examType'] as String;
        final subject = orphan['subject'] as String;
        
        debugPrint('[CleanupOrphans] Deleting $examType/$subject...');
        
        final collection = _db
            .collection('past_questions')
            .doc(examType)
            .collection(subject);
            
        final snapshot = await collection.get();
        debugPrint('[CleanupOrphans] Found ${snapshot.docs.length} documents to delete');

        // Delete in batches of 500 (Firestore limit)
        int batchCount = 0;
        var batch = _db.batch();
        int docsInBatch = 0;

        for (final doc in snapshot.docs) {
          batch.delete(doc.reference);
          docsInBatch++;
          totalDeleted++;

          // Commit when we reach 500 docs
          if (docsInBatch >= 500) {
            debugPrint('[CleanupOrphans] Committing batch ${batchCount + 1} with $docsInBatch docs');
            await batch.commit();
            batchCount++;
            
            // Create a new batch for the next set
            batch = _db.batch();
            docsInBatch = 0;
          }
        }

        // Commit any remaining docs in the last batch
        if (docsInBatch > 0) {
          debugPrint('[CleanupOrphans] Committing final batch with $docsInBatch docs');
          await batch.commit();
        }

        debugPrint(
          '[CleanupOrphans] ✓ Deleted ${snapshot.docs.length} questions from $examType/$subject',
        );
      }

      debugPrint('[CleanupOrphans] Cleanup complete! Total deleted: $totalDeleted');

      if (mounted) {
        setState(() {
          _cleaning = false;
          _orphanedCollections = [];
        });

        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Successfully deleted $totalDeleted questions from ${_orphanedCollections.length} orphaned collections'),
            backgroundColor: Colors.green,
            duration: const Duration(seconds: 5),
          ),
        );
      }
    } catch (e, stackTrace) {
      debugPrint('[CleanupOrphans] Error cleaning: $e');
      debugPrint('[CleanupOrphans] Stack trace: $stackTrace');
      if (mounted) {
        setState(() => _cleaning = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error: $e\n\nCheck terminal for details.'),
            duration: const Duration(seconds: 5),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Cleanup Orphaned Questions'),
      ),
      body: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'About This Tool',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'This tool finds and removes "orphaned" questions - questions that belong to subjects that have been deleted from the exam configuration.',
                    ),
                    const SizedBox(height: 16),
                    ElevatedButton.icon(
                      onPressed: _scanning ? null : _scanForOrphans,
                      icon: _scanning
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.search),
                      label: Text(_scanning ? 'Scanning...' : 'Scan for Orphans'),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            if (_orphanedCollections.isNotEmpty) ...[
              Card(
                color: Colors.orange.shade50,
                child: Padding(
                  padding: const EdgeInsets.all(16.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Found ${_orphanedCollections.length} Orphaned Collections',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Total questions: ${_orphanedCollections.fold<int>(0, (sum, item) => sum + (item['questionCount'] as int))}',
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Expanded(
                child: ListView.builder(
                  itemCount: _orphanedCollections.length,
                  itemBuilder: (context, index) {
                    final orphan = _orphanedCollections[index];
                    return Card(
                      child: ListTile(
                        leading: const Icon(Icons.warning, color: Colors.orange),
                        title: Text(
                          '${orphan['examType']} / ${orphan['subject']}',
                        ),
                        subtitle: Text(
                          '${orphan['questionCount']} questions',
                        ),
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: _cleaning ? null : _cleanupOrphans,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.red,
                  foregroundColor: Colors.white,
                ),
                icon: _cleaning
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.delete_forever),
                label: Text(_cleaning ? 'Deleting...' : 'Delete All Orphans'),
              ),
            ] else if (!_scanning)
              const Center(
                child: Text(
                  'Click "Scan for Orphans" to check for orphaned questions.',
                  style: TextStyle(color: Colors.grey),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
