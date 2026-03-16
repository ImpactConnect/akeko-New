import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../services/exam_prep_service.dart';

/// Utility to migrate existing questions that don't have question_number field
class QuestionNumberMigration {
  final _db = FirebaseFirestore.instance;
  final _service = ExamPrepService();

  /// Migrate all questions without question_number field
  /// Groups by exam_type, subject, and year, then assigns sequential numbers
  Future<Map<String, dynamic>> migrateAllQuestions({
    required Function(String) onProgress,
  }) async {
    int totalMigrated = 0;
    int totalSkipped = 0;
    final List<String> errors = [];

    try {
      onProgress('Fetching exam types...');
      final examTypes = await _service.getExamTypes();
      onProgress('Found ${examTypes.length} exam types');

      for (final examType in examTypes) {
        onProgress('Processing $examType...');
        final subjects = await _service.getSubjectsForExam(examType);
        onProgress('  Found ${subjects.length} subjects in $examType');

        for (final subject in subjects) {
          try {
            onProgress('  Processing $examType/$subject...');
            
            // Get all questions for this subject
            final snapshot = await _db
                .collection('past_questions')
                .doc(examType)
                .collection(subject)
                .get();

            if (snapshot.docs.isEmpty) {
              onProgress('    No questions found');
              continue;
            }

            // Group by year
            final Map<String, List<QueryDocumentSnapshot>> byYear = {};
            for (final doc in snapshot.docs) {
              final data = doc.data() as Map<String, dynamic>;
              final year = data['year']?.toString() ?? 'Unknown';
              byYear.putIfAbsent(year, () => []).add(doc);
            }

            onProgress('    Found ${byYear.length} years');

            // Process each year
            for (final entry in byYear.entries) {
              final year = entry.key;
              final docs = entry.value;

              // Count questions needing migration
              final needsMigration = docs.where(
                (doc) => (doc.data() as Map<String, dynamic>)['question_number'] == null,
              ).length;

              if (needsMigration == 0) {
                onProgress('      Year $year: All ${docs.length} questions already have question_number');
                totalSkipped += docs.length;
                continue;
              }

              onProgress('      Year $year: Migrating $needsMigration of ${docs.length} questions');

              // Sort by existing question_number (if present) or created_at
              docs.sort((a, b) {
                final aData = a.data() as Map<String, dynamic>;
                final bData = b.data() as Map<String, dynamic>;
                
                final aNum = aData['question_number'];
                final bNum = bData['question_number'];

                // If both have question_number, sort by that
                if (aNum != null && bNum != null) {
                  return (aNum as num).compareTo(bNum as num);
                }

                // If only one has question_number, prioritize it
                if (aNum != null) return -1;
                if (bNum != null) return 1;

                // Otherwise sort by created_at timestamp
                final aTime = aData['created_at'] as Timestamp?;
                final bTime = bData['created_at'] as Timestamp?;

                if (aTime != null && bTime != null) {
                  return aTime.compareTo(bTime);
                }

                // Fallback: no ordering
                return 0;
              });

              // Assign sequential numbers
              final batch = _db.batch();
              int batchCount = 0;
              
              for (int i = 0; i < docs.length; i++) {
                final doc = docs[i];
                final data = doc.data() as Map<String, dynamic>;
                
                // Only update if question_number is missing
                if (data['question_number'] == null) {
                  batch.update(doc.reference, {
                    'question_number': i + 1,
                    'migrated_at': FieldValue.serverTimestamp(),
                  });
                  batchCount++;
                  totalMigrated++;
                } else {
                  totalSkipped++;
                }
              }

              if (batchCount > 0) {
                await batch.commit();
                onProgress('      Year $year: ✅ Migrated $batchCount questions');
              }
            }
          } catch (e) {
            final error = 'Error processing $examType/$subject: $e';
            errors.add(error);
            onProgress('    ❌ $error');
          }
        }
      }

      onProgress('Migration complete!');
      return {
        'success': true,
        'totalMigrated': totalMigrated,
        'totalSkipped': totalSkipped,
        'errors': errors,
      };
    } catch (e) {
      onProgress('Migration failed: $e');
      return {
        'success': false,
        'error': e.toString(),
        'totalMigrated': totalMigrated,
        'totalSkipped': totalSkipped,
        'errors': errors,
      };
    }
  }

  /// Migrate questions for a specific exam type and subject
  Future<Map<String, dynamic>> migrateSubject({
    required String examType,
    required String subject,
    required Function(String) onProgress,
  }) async {
    int totalMigrated = 0;
    int totalSkipped = 0;

    try {
      onProgress('Fetching questions for $examType/$subject...');
      
      final snapshot = await _db
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .get();

      if (snapshot.docs.isEmpty) {
        onProgress('No questions found');
        return {
          'success': true,
          'totalMigrated': 0,
          'totalSkipped': 0,
        };
      }

      // Group by year
      final Map<String, List<QueryDocumentSnapshot>> byYear = {};
      for (final doc in snapshot.docs) {
        final data = doc.data() as Map<String, dynamic>;
        final year = data['year']?.toString() ?? 'Unknown';
        byYear.putIfAbsent(year, () => []).add(doc);
      }

      onProgress('Found ${byYear.length} years');

      // Process each year
      for (final entry in byYear.entries) {
        final year = entry.key;
        final docs = entry.value;

        // Sort by created_at or existing question_number
        docs.sort((a, b) {
          final aData = a.data() as Map<String, dynamic>;
          final bData = b.data() as Map<String, dynamic>;
          
          final aNum = aData['question_number'];
          final bNum = bData['question_number'];

          if (aNum != null && bNum != null) {
            return (aNum as num).compareTo(bNum as num);
          }

          if (aNum != null) return -1;
          if (bNum != null) return 1;

          final aTime = aData['created_at'] as Timestamp?;
          final bTime = bData['created_at'] as Timestamp?;

          if (aTime != null && bTime != null) {
            return aTime.compareTo(bTime);
          }

          return 0;
        });

        // Assign sequential numbers
        final batch = _db.batch();
        int batchCount = 0;
        
        for (int i = 0; i < docs.length; i++) {
          final doc = docs[i];
          final data = doc.data() as Map<String, dynamic>;
          
          if (data['question_number'] == null) {
            batch.update(doc.reference, {
              'question_number': i + 1,
              'migrated_at': FieldValue.serverTimestamp(),
            });
            batchCount++;
            totalMigrated++;
          } else {
            totalSkipped++;
          }
        }

        if (batchCount > 0) {
          await batch.commit();
          onProgress('Year $year: ✅ Migrated $batchCount questions');
        } else {
          onProgress('Year $year: All ${docs.length} questions already have question_number');
        }
      }

      onProgress('Migration complete!');
      return {
        'success': true,
        'totalMigrated': totalMigrated,
        'totalSkipped': totalSkipped,
      };
    } catch (e) {
      onProgress('Migration failed: $e');
      return {
        'success': false,
        'error': e.toString(),
        'totalMigrated': totalMigrated,
        'totalSkipped': totalSkipped,
      };
    }
  }
}

/// Widget to display migration UI in admin panel
class MigrationDialog extends StatefulWidget {
  final String? examType;
  final String? subject;

  const MigrationDialog({
    super.key,
    this.examType,
    this.subject,
  });

  @override
  State<MigrationDialog> createState() => _MigrationDialogState();
}

class _MigrationDialogState extends State<MigrationDialog> {
  final _migration = QuestionNumberMigration();
  final List<String> _logs = [];
  bool _isRunning = false;
  Map<String, dynamic>? _result;

  void _addLog(String message) {
    if (mounted) {
      setState(() {
        _logs.add('[${DateTime.now().toString().substring(11, 19)}] $message');
      });
    }
  }

  Future<void> _runMigration() async {
    setState(() {
      _isRunning = true;
      _logs.clear();
      _result = null;
    });

    Map<String, dynamic> result;
    
    if (widget.examType != null && widget.subject != null) {
      // Migrate specific subject
      _addLog('Starting migration for ${widget.examType}/${widget.subject}');
      result = await _migration.migrateSubject(
        examType: widget.examType!,
        subject: widget.subject!,
        onProgress: _addLog,
      );
    } else {
      // Migrate all
      _addLog('Starting migration for all questions');
      result = await _migration.migrateAllQuestions(
        onProgress: _addLog,
      );
    }

    setState(() {
      _isRunning = false;
      _result = result;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 700, maxHeight: 600),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.sync, color: Colors.deepPurple),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    widget.examType != null && widget.subject != null
                        ? 'Migrate ${widget.examType}/${widget.subject}'
                        : 'Migrate All Questions',
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: _isRunning ? null : () => Navigator.pop(context),
                ),
              ],
            ),
            const SizedBox(height: 16),
            const Text(
              'This will assign question_number to questions that don\'t have it. '
              'Questions are numbered sequentially within each year.',
              style: TextStyle(fontSize: 14, color: Colors.grey),
            ),
            const SizedBox(height: 24),
            
            // Logs
            Expanded(
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: _logs.isEmpty
                    ? const Center(
                        child: Text(
                          'Click "Start Migration" to begin',
                          style: TextStyle(color: Colors.grey),
                        ),
                      )
                    : ListView.builder(
                        itemCount: _logs.length,
                        itemBuilder: (context, index) {
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Text(
                              _logs[index],
                              style: const TextStyle(
                                fontSize: 12,
                                fontFamily: 'monospace',
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ),
            
            if (_result != null) ...[
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: _result!['success'] == true
                      ? Colors.green.shade50
                      : Colors.red.shade50,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: _result!['success'] == true
                        ? Colors.green.shade200
                        : Colors.red.shade200,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          _result!['success'] == true
                              ? Icons.check_circle
                              : Icons.error,
                          color: _result!['success'] == true
                              ? Colors.green
                              : Colors.red,
                        ),
                        const SizedBox(width: 8),
                        Text(
                          _result!['success'] == true
                              ? 'Migration Completed'
                              : 'Migration Failed',
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text('Migrated: ${_result!['totalMigrated']} questions'),
                    Text('Skipped: ${_result!['totalSkipped']} questions'),
                    if (_result!['errors'] != null &&
                        (_result!['errors'] as List).isNotEmpty)
                      Text(
                        'Errors: ${(_result!['errors'] as List).length}',
                        style: const TextStyle(color: Colors.red),
                      ),
                  ],
                ),
              ),
            ],
            
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (!_isRunning && _result == null)
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Cancel'),
                  ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _isRunning
                      ? null
                      : (_result != null
                            ? () => Navigator.pop(context)
                            : _runMigration),
                  child: Text(
                    _isRunning
                        ? 'Running...'
                        : (_result != null ? 'Close' : 'Start Migration'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
