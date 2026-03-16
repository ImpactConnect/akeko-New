import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Utility to fix question ordering by re-assigning question_number based on JSON order
/// This is useful when questions were uploaded without question_number field
class FixQuestionOrder {
  final _db = FirebaseFirestore.instance;

  /// Fix question order for a specific exam/subject/year by matching with JSON
  /// The JSON should be the original upload file with questions in correct order
  Future<Map<String, dynamic>> fixOrderFromJson({
    required String examType,
    required String subject,
    required String year,
    required String jsonText,
    required Function(String) onProgress,
  }) async {
    try {
      onProgress('Parsing JSON...');
      final List<dynamic> jsonList = jsonDecode(jsonText);
      
      if (jsonList.isEmpty) {
        return {
          'success': false,
          'error': 'JSON array is empty',
        };
      }

      onProgress('Fetching existing questions from Firestore...');
      final snapshot = await _db
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .where('year', isEqualTo: year)
          .get();

      if (snapshot.docs.isEmpty) {
        return {
          'success': false,
          'error': 'No questions found in Firestore for $examType/$subject/$year',
        };
      }

      onProgress('Found ${snapshot.docs.length} questions in Firestore');
      onProgress('JSON has ${jsonList.length} questions');

      // Match questions by question text
      int matched = 0;
      int updated = 0;
      final List<String> errors = [];

      final batch = _db.batch();

      for (int i = 0; i < jsonList.length; i++) {
        final jsonItem = jsonList[i];
        if (jsonItem is! Map) continue;

        final jsonQuestion = (jsonItem['question_text'] ?? 
                             jsonItem['question'] ?? 
                             jsonItem['q'] ?? '').toString().trim();

        if (jsonQuestion.isEmpty) {
          errors.add('JSON item ${i + 1}: No question text found');
          continue;
        }

        // Find matching document in Firestore
        // Try exact match first, then fuzzy match
        QueryDocumentSnapshot? matchedDoc;

        for (final doc in snapshot.docs) {
          final data = doc.data() as Map<String, dynamic>;
          final firestoreQuestion = (data['question_text'] ?? 
                                     data['question'] ?? 
                                     data['q'] ?? '').toString().trim();

          if (firestoreQuestion == jsonQuestion) {
            matchedDoc = doc;
            break;
          }
        }

        // Fuzzy match if exact match failed
        if (matchedDoc == null) {
          for (final doc in snapshot.docs) {
            final data = doc.data() as Map<String, dynamic>;
            final firestoreQuestion = (data['question_text'] ?? 
                                       data['question'] ?? 
                                       data['q'] ?? '').toString().trim();

            // Match first 100 characters
            if (jsonQuestion.length > 50 && firestoreQuestion.length > 50) {
              final jsonPreview = jsonQuestion.substring(0, 50);
              final firestorePreview = firestoreQuestion.substring(0, 50);
              if (jsonPreview == firestorePreview) {
                matchedDoc = doc;
                break;
              }
            }
          }
        }

        if (matchedDoc != null) {
          matched++;
          final currentNumber = (matchedDoc.data() as Map<String, dynamic>)['question_number'];
          final newNumber = i + 1;

          if (currentNumber != newNumber) {
            batch.update(matchedDoc.reference, {'question_number': newNumber});
            updated++;
            onProgress('  Q${i + 1}: Updating question_number from $currentNumber to $newNumber');
          } else {
            onProgress('  Q${i + 1}: Already has correct question_number');
          }
        } else {
          errors.add('Q${i + 1}: Could not find matching question in Firestore');
          onProgress('  Q${i + 1}: ⚠️ No match found');
        }
      }

      if (updated > 0) {
        onProgress('Committing $updated updates to Firestore...');
        await batch.commit();
        onProgress('✅ Successfully updated $updated questions');
      } else {
        onProgress('No updates needed - all questions already have correct order');
      }

      return {
        'success': true,
        'matched': matched,
        'updated': updated,
        'total_json': jsonList.length,
        'total_firestore': snapshot.docs.length,
        'errors': errors,
      };

    } catch (e, stack) {
      onProgress('❌ Error: $e');
      return {
        'success': false,
        'error': e.toString(),
        'stack': stack.toString(),
      };
    }
  }
}

/// Dialog for fixing question order
class FixQuestionOrderDialog extends StatefulWidget {
  const FixQuestionOrderDialog({super.key});

  @override
  State<FixQuestionOrderDialog> createState() => _FixQuestionOrderDialogState();
}

class _FixQuestionOrderDialogState extends State<FixQuestionOrderDialog> {
  final _fixer = FixQuestionOrder();
  final _examTypeController = TextEditingController();
  final _subjectController = TextEditingController();
  final _yearController = TextEditingController();
  final _jsonController = TextEditingController();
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

  Future<void> _runFix() async {
    if (_examTypeController.text.trim().isEmpty ||
        _subjectController.text.trim().isEmpty ||
        _yearController.text.trim().isEmpty ||
        _jsonController.text.trim().isEmpty) {
      _addLog('❌ Please fill in all fields');
      return;
    }

    setState(() {
      _isRunning = true;
      _logs.clear();
      _result = null;
    });

    _addLog('Starting question order fix...');

    final result = await _fixer.fixOrderFromJson(
      examType: _examTypeController.text.trim(),
      subject: _subjectController.text.trim(),
      year: _yearController.text.trim(),
      jsonText: _jsonController.text.trim(),
      onProgress: _addLog,
    );

    setState(() {
      _isRunning = false;
      _result = result;
    });

    if (result['success'] == true) {
      _addLog('');
      _addLog('✅ COMPLETED SUCCESSFULLY');
      _addLog('Matched: ${result['matched']}/${result['total_json']}');
      _addLog('Updated: ${result['updated']}');
      
      if (result['errors'] != null && (result['errors'] as List).isNotEmpty) {
        _addLog('');
        _addLog('⚠️ Warnings:');
        for (final error in result['errors']) {
          _addLog('  $error');
        }
      }
    } else {
      _addLog('');
      _addLog('❌ FAILED: ${result['error']}');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        width: 700,
        height: 600,
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.sort, size: 28),
                const SizedBox(width: 12),
                const Text(
                  'Fix Question Order from JSON',
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                ),
                const Spacer(),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
            const SizedBox(height: 16),
            const Text(
              'This tool re-assigns question_number based on the order in your original JSON file.',
              style: TextStyle(fontSize: 13, color: Colors.grey),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _examTypeController,
                    decoration: const InputDecoration(
                      labelText: 'Exam Type',
                      hintText: 'e.g., WAEC',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _subjectController,
                    decoration: const InputDecoration(
                      labelText: 'Subject',
                      hintText: 'e.g., English Language',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _yearController,
                    decoration: const InputDecoration(
                      labelText: 'Year',
                      hintText: 'e.g., 2023',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _jsonController,
              maxLines: 6,
              decoration: const InputDecoration(
                labelText: 'Original JSON (in correct order)',
                hintText: '[{"question_text": "...", ...}, ...]',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _isRunning ? null : _runFix,
              icon: _isRunning
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.play_arrow),
              label: Text(_isRunning ? 'Running...' : 'Fix Order'),
            ),
            const SizedBox(height: 16),
            const Divider(),
            const SizedBox(height: 8),
            const Text(
              'Progress Log:',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey[100],
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.grey[300]!),
                ),
                child: _logs.isEmpty
                    ? const Center(
                        child: Text(
                          'Logs will appear here...',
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
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _examTypeController.dispose();
    _subjectController.dispose();
    _yearController.dispose();
    _jsonController.dispose();
    super.dispose();
  }
}
