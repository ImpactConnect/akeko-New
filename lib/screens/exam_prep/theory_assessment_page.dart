import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_markdown/flutter_markdown.dart';
import '../../widgets/math_markdown_body.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_prep_service.dart';
import '../../utils/constants.dart';
import '../tutoring/ai_tutor_chat_page.dart';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:path_provider/path_provider.dart';
import 'package:file_saver/file_saver.dart';
import 'package:permission_handler/permission_handler.dart';
import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;

/// Dedicated Assessment Page for Standard Theory Exams
/// Shows: Questions with student answers, AI grading with reasons, scores, weaknesses
class TheoryAssessmentPage extends StatefulWidget {
  const TheoryAssessmentPage({super.key});

  @override
  State<TheoryAssessmentPage> createState() => _TheoryAssessmentPageState();
}

class _TheoryAssessmentPageState extends State<TheoryAssessmentPage> {
  bool _loading = true;
  bool _evaluating = false;
  String? _error;
  
  // Session data
  String _sessionId = '';
  String _subject = '';
  String _examType = '';
  String? _year;
  List<Map<String, dynamic>> _answers = [];
  
  final _service = ExamPrepService();
  
  // AI Evaluation results
  Map<String, dynamic>? _evaluation;
  
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final args = ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    if (args != null && _sessionId.isEmpty) {
      _sessionId = args['sessionId'] as String? ?? '';
      _subject = args['subject'] as String? ?? 'Subject';
      _examType = args['examType'] as String? ?? args['exam'] as String? ?? 'Exam';
      _year = args['year'] as String?;
      
      final rawAnswers = (args['answers'] as List?) ?? [];
      _answers = List<Map<String, dynamic>>.from(
        rawAnswers.map((e) => Map<String, dynamic>.from(e as Map)),
      );
      
      debugPrint('[TheoryAssessment] sessionId: $_sessionId, answers: ${_answers.length}');
      _checkCachedEvaluation();
    }
  }

  Future<void> _checkCachedEvaluation() async {
    if (_sessionId.isEmpty) {
      _startEvaluation();
      return;
    }

    try {
      // Check if we already have evaluation data in Firestore
      final session = await _service.getSession(sessionId: _sessionId);
      if (session != null && session['theory_evaluation'] != null) {
        debugPrint('[TheoryAssessment] Found cached evaluation');
        if (mounted) {
          setState(() {
            _evaluation = Map<String, dynamic>.from(session['theory_evaluation']);
            _loading = false;
          });
        }
        return;
      }
    } catch (e) {
      debugPrint('[TheoryAssessment] Cache check failed: $e');
    }
    
    // If not found, proceed to evaluate
    _startEvaluation();
  }
  
  // Get student answer for a sub-question - checks both id and label as keys
  String _getSubAnswer(Map subAnswers, Map sq) {
    final id = sq['id']?.toString() ?? '';
    final label = sq['label']?.toString() ?? '';
    
    // Try id first (primary key used in exam_question_page)
    if (id.isNotEmpty && subAnswers.containsKey(id)) {
      return subAnswers[id]?.toString().trim() ?? '';
    }
    // Fallback to label
    if (label.isNotEmpty && subAnswers.containsKey(label)) {
      return subAnswers[label]?.toString().trim() ?? '';
    }
    return '';
  }
  
  // Get AI evaluation for a specific sub-question
  Map<String, dynamic>? _getSubEvaluation(int questionIndex, String label) {
    final evaluatedQuestions = (_evaluation?['questions'] as List?) ?? [];
    if (questionIndex < evaluatedQuestions.length) {
      final qEval = evaluatedQuestions[questionIndex] as Map<String, dynamic>?;
      final subEvals = (qEval?['sub_evaluations'] as List?) ?? [];
      for (final se in subEvals) {
        if (se['label']?.toString() == label) {
          return Map<String, dynamic>.from(se);
        }
      }
    }
    return null;
  }
  
  // Count total sub-questions across all questions
  int get _totalSubQuestions {
    int count = 0;
    for (final ans in _answers) {
      final subQuestions = (ans['sub_questions'] as List?) ?? [];
      count += subQuestions.length;
    }
    return count > 0 ? count : _answers.length;
  }
  
  // Count answered sub-questions
  int get _answeredSubQuestions {
    int count = 0;
    for (final ans in _answers) {
      final subAnswers = ans['sub_answers'] as Map? ?? {};
      final subQuestions = (ans['sub_questions'] as List?) ?? [];
      
      if (subQuestions.isNotEmpty) {
        for (final sq in subQuestions) {
          if (_getSubAnswer(subAnswers, sq).isNotEmpty) {
            count++;
          }
        }
      } else {
        final mainAnswer = ans['student_answer']?.toString().trim() ?? '';
        if (mainAnswer.isNotEmpty) count++;
      }
    }
    return count;
  }
  
  Future<void> _startEvaluation() async {
    if (_answers.isEmpty) {
      setState(() {
        _loading = false;
        _error = 'No answers to evaluate.';
      });
      return;
    }
    
    setState(() {
      _loading = false;
      _evaluating = true;
    });
    
    try {
      final user = FirebaseAuth.instance.currentUser;
      final uid = user?.uid ?? '';
      final idToken = await user?.getIdToken();

      final url = Uri.parse(Constants.examEvaluateTheoryUrl);
      final response = await http.post(
        url,
        headers: {
          'Content-Type': 'application/json',
          if (idToken != null) 'Authorization': 'Bearer $idToken',
        },
        body: jsonEncode({
          'sessionId': _sessionId,
          'uid': uid,
          'answers': _answers,
          'subject': _subject,
          'examType': _examType,
        }),
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data is Map) {
          setState(() {
            _evaluation = Map<String, dynamic>.from(data);
            _evaluating = false;
          });
          debugPrint('[TheoryAssessment] Evaluation complete: ${_evaluation?.keys}');
          
          // Save analysis_result to Firestore so WeaknessTrackerService can pick it up
          try {
            await FirebaseFirestore.instance
                .collection('exam_prep')
                .doc('sessions')
                .collection('items')
                .doc(_sessionId)
                .update({
              'analysis_result': {
                'weaknesses': _evaluation!['weaknesses'] ?? [],
                'percentage': _evaluation!['percentage'],
                'total_score': _evaluation!['total_score'],
                'overall_feedback': _evaluation!['overall_feedback'],
              },
              'status': 'completed',
              'last_updated': FieldValue.serverTimestamp(),
            });
            debugPrint('[TheoryAssessment] Saved analysis_result to Firestore');
          } catch (e) {
            debugPrint('[TheoryAssessment] Failed to save analysis_result: $e');
          }
          
          return;
        }
      } else {
        debugPrint('[TheoryAssessment] HTTP error: ${response.statusCode} - ${response.body}');
      }
    } catch (e) {
      debugPrint('[TheoryAssessment] Evaluation error: $e');
    }
    
    setState(() {
      _evaluating = false;
      _error = 'Failed to evaluate answers. Please check your internet connection.';
    });
  }
  
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    
    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Theory Assessment'),
        centerTitle: true,
        automaticallyImplyLeading: false,
        actions: [
          if (_evaluation != null)
            IconButton(
              onPressed: _exportToPDF,
              icon: const Icon(Icons.download),
              tooltip: 'Export PDF',
            ),
        ],
      ),
      body: PopScope(
        canPop: false,
        child: _buildBody(theme, colorScheme),
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () {
                    Navigator.pushNamed(
                      context,
                      AppRoutes.examPrepSessionSetup,
                      arguments: {'exam': _examType, 'subject': _subject},
                    );
                  },
                  icon: const Icon(Icons.refresh),
                  label: const Text('Practice Again'),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    Navigator.pushNamedAndRemoveUntil(
                      context,
                      AppRoutes.examPrepIntro,
                      (route) => false,
                    );
                  },
                  child: const Text('Back to ExamPrep'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
  
  Widget _buildBody(ThemeData theme, ColorScheme colorScheme) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    
    if (_evaluating) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 24),
            Text(
              'Grading Your Answers...',
              style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 32),
              child: Text(
                'AI is evaluating each answer for correctness.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(color: Colors.grey[600]),
              ),
            ),
          ],
        ),
      );
    }
    
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.error_outline, size: 64, color: colorScheme.error),
              const SizedBox(height: 16),
              Text(_error!, textAlign: TextAlign.center, style: theme.textTheme.bodyLarge),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: _startEvaluation,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }
    
    if (_evaluation == null) {
      return const Center(child: Text('No evaluation data available.'));
    }
    
    // Get AI-provided weaknesses (topic names)
    final List<String> weaknessTopics = [];
    final aiWeaknesses = (_evaluation!['weaknesses'] as List?) ?? [];
    for (final w in aiWeaknesses) {
      weaknessTopics.add(w.toString());
    }
    
    final totalSubQ = _totalSubQuestions;
    final answeredSubQ = _answeredSubQuestions;
    
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header with exam info
          Text(
            '$_examType $_subject ${_year ?? ""}',
            style: theme.textTheme.titleMedium?.copyWith(color: Colors.grey[600]),
          ),
          const SizedBox(height: 12),
          
          // Summary Stats Card
          _buildSummaryStats(theme, colorScheme),
          const SizedBox(height: 16),
          
          // Per-Question Breakdown
          Text(
            'Question Breakdown',
            style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          ..._buildQuestionCards(theme, colorScheme),
          
          // Areas to Focus On (topics)
          if (weaknessTopics.isNotEmpty) ...[
            const SizedBox(height: 16),
            _buildWeaknessCard(theme, colorScheme, weaknessTopics, totalSubQ - answeredSubQ),
          ],
          
          // Overall Feedback
          if (_evaluation!['overall_feedback'] != null) ...[
            const SizedBox(height: 16),
            _buildOverallFeedbackCard(theme),
          ],
          
          const SizedBox(height: 16),
        ],
      ),
    );
  }
  
  Widget _buildSummaryStats(ThemeData theme, ColorScheme colorScheme) {
    final percentage = _evaluation!['percentage'] ?? 0;
    final totalScore = _evaluation!['total_score'] ?? 0;
    final maxTotal = _evaluation!['max_total'] ?? _totalSubQuestions;
    final totalQuestions = _answers.length;
    final totalSubQ = _totalSubQuestions;
    final answered = _answeredSubQuestions;
    final unanswered = totalSubQ - answered;
    
    Color scoreColor;
    if (percentage >= 70) {
      scoreColor = Colors.green;
    } else if (percentage >= 50) {
      scoreColor = Color(0xFF005A9C);
    } else {
      scoreColor = Colors.red;
    }
    
    return Card(
      elevation: 2,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            // Score percentage
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  '$percentage%',
                  style: theme.textTheme.displaySmall?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: scoreColor,
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  '($totalScore / $maxTotal marks)',
                  style: theme.textTheme.bodyLarge?.copyWith(color: Colors.grey[600]),
                ),
              ],
            ),
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 12),
            // Stats row - compact
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                _buildStatItem(theme, 'Questions', '$totalQuestions', Colors.blue),
                _buildStatItem(theme, 'Sub-Q', '$totalSubQ', Colors.purple),
                _buildStatItem(theme, 'Answered', '$answered', Colors.green),
                _buildStatItem(theme, 'Unanswered', '$unanswered', Colors.red),
              ],
            ),
          ],
        ),
      ),
    );
  }
  
  Widget _buildStatItem(ThemeData theme, String label, String value, Color color) {
    return Column(
      children: [
        Text(
          value,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
            color: color,
          ),
        ),
        Text(
          label,
          style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey[600]),
          textAlign: TextAlign.center,
        ),
      ],
    );
  }
  
  List<Widget> _buildQuestionCards(ThemeData theme, ColorScheme colorScheme) {
    final evaluatedQuestions = (_evaluation!['questions'] as List?) ?? [];
    
    return _answers.asMap().entries.map((entry) {
      final index = entry.key;
      final ans = entry.value;
      
      // Get evaluation for this question
      Map<String, dynamic>? qEval;
      if (index < evaluatedQuestions.length) {
        qEval = evaluatedQuestions[index] as Map<String, dynamic>?;
      }
      
      final score = qEval?['score'] ?? 0;
      final maxScore = qEval?['max_score'] ?? 5;
      final feedback = qEval?['feedback']?.toString() ?? '';
      
      // Get question data
      final subQuestions = (ans['sub_questions'] as List?) ?? [];
      final subAnswers = ans['sub_answers'] as Map? ?? {};
      
      // Count answered sub-questions for this question
      int answeredCount = 0;
      int totalCount = subQuestions.length;
      if (subQuestions.isNotEmpty) {
        for (final sq in subQuestions) {
          if (_getSubAnswer(subAnswers, sq).isNotEmpty) {
            answeredCount++;
          }
        }
      } else {
        totalCount = 1;
      }
      
      final scorePercent = maxScore > 0 ? (score / maxScore) : 0.0;
      Color cardColor;
      if (scorePercent >= 0.7) {
        cardColor = Colors.green;
      } else if (scorePercent >= 0.4) {
        cardColor = Color(0xFF005A9C);
      } else {
        cardColor = Colors.red;
      }
      
      return Card(
        margin: const EdgeInsets.only(bottom: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Question Header
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: cardColor.withValues(alpha: 0.1),
                borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
              ),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 16,
                    backgroundColor: cardColor,
                    child: Text(
                      '${index + 1}',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Question ${index + 1}',
                          style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
                        ),
                        Text(
                          '$answeredCount / $totalCount answered',
                          style: TextStyle(color: Colors.grey[600], fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: cardColor,
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Text(
                      '$score / $maxScore',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 13),
                    ),
                  ),
                ],
              ),
            ),
            
            Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Display Sub-Questions with answers
                  if (subQuestions.isNotEmpty) ...[
                    ...subQuestions.map((sq) {
                      final label = sq['label']?.toString() ?? '';
                      final text = sq['text']?.toString() ?? '';
                      final studentAnswer = _getSubAnswer(subAnswers, sq);
                      final isAnswered = studentAnswer.isNotEmpty;
                      
                      // Get AI evaluation for this sub-question
                      final subEval = _getSubEvaluation(index, label);
                      final isCorrect = subEval?['is_correct'] == true;
                      final num? rawAwarded = subEval?['awarded'] as num?;
                      final num? rawMaxMarks = (subEval?['max_marks'] ?? subEval?['maxMarks'] ?? sq['max_marks'] ?? sq['maxMarks']) as num?;
                      final int? awardedMarks = rawAwarded?.round();
                      final int? maxMarks = rawMaxMarks?.round();
                      final List<String> pointsHit = (subEval?['points_hit'] as List? ?? subEval?['pointsHit'] as List? ?? [])
                          .map((e) => e.toString())
                          .where((s) => s.isNotEmpty)
                          .toList();
                      final List<String> pointsMissed = (subEval?['points_missed'] as List? ?? subEval?['pointsMissed'] as List? ?? [])
                          .map((e) => e.toString())
                          .where((s) => s.isNotEmpty)
                          .toList();
                      final reason = subEval?['reason']?.toString() ?? '';
                      final hint = subEval?['hint']?.toString() ?? '';
                      final modelAnswer = subEval?['model_answer']?.toString() ?? subEval?['modelAnswer']?.toString() ?? '';
                      final bool hasPartialCredit = awardedMarks != null && maxMarks != null && maxMarks > 0;
                      final bool isPartialPass = hasPartialCredit && awardedMarks > 0 && !isCorrect;

                      // Determine color based on AI grading
                      final Color bgColor;
                      final Color borderColor;
                      final IconData statusIcon;
                      final String statusText;

                      if (!isAnswered && (awardedMarks == null || awardedMarks == 0)) {
                        bgColor = Colors.red[50]!;
                        borderColor = Colors.red[200]!;
                        statusIcon = Icons.cancel;
                        statusText = hasPartialCredit ? '0/$maxMarks' : 'Missed';
                      } else if (isCorrect) {
                        bgColor = Colors.green[50]!;
                        borderColor = Colors.green[200]!;
                        statusIcon = Icons.check_circle;
                        statusText = hasPartialCredit ? '$awardedMarks/$maxMarks' : 'Correct';
                      } else if (isPartialPass) {
                        bgColor = Colors.amber[50]!;
                        borderColor = Colors.amber[300]!;
                        statusIcon = Icons.adjust;
                        statusText = '$awardedMarks/$maxMarks';
                      } else {
                        bgColor = Colors.red[50]!;
                        borderColor = Colors.red[200]!;
                        statusIcon = Icons.cancel;
                        statusText = hasPartialCredit ? '$awardedMarks/$maxMarks' : 'Wrong';
                      }

                      return GestureDetector(
                        onTap: (reason.isNotEmpty || hint.isNotEmpty || modelAnswer.isNotEmpty || pointsHit.isNotEmpty || pointsMissed.isNotEmpty) ? () {
                          _showFeedbackDialog(
                            context,
                            label,
                            reason,
                            hint,
                            modelAnswer,
                            isCorrect,
                            isAnswered,
                            awardedMarks: awardedMarks,
                            maxMarks: maxMarks,
                            pointsHit: pointsHit,
                            pointsMissed: pointsMissed,
                          );
                        } : null,
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: bgColor,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: borderColor),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // Question label, text, and status - compact row
                              Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: Colors.blue[100],
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: Text(
                                      label,
                                      style: TextStyle(
                                        fontWeight: FontWeight.bold,
                                        color: Colors.blue[800],
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: MathMarkdownBody(data: text),
                                  ),
                                  // Status badge with tap for details
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: isCorrect ? Colors.green[100] : Colors.red[100],
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          statusIcon,
                                          size: 12,
                                          color: isCorrect ? Colors.green[700] : Colors.red[700],
                                        ),
                                        const SizedBox(width: 3),
                                        Text(
                                          statusText,
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.bold,
                                            color: isCorrect ? Colors.green[700] : Colors.red[700],
                                          ),
                                        ),
                                        if (reason.isNotEmpty || hint.isNotEmpty) ...[
                                          const SizedBox(width: 2),
                                          Icon(
                                            Icons.info_outline,
                                            size: 12,
                                            color: Colors.grey[600],
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              // Student's answer - full width, no extra padding
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(6),
                                  border: Border.all(color: Colors.grey[300]!),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Your Answer:',
                                      style: theme.textTheme.labelSmall?.copyWith(
                                        fontWeight: FontWeight.bold,
                                        color: Colors.grey[600],
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      isAnswered ? studentAnswer : '(Not answered)',
                                      style: theme.textTheme.bodySmall?.copyWith(
                                        fontStyle: isAnswered ? FontStyle.normal : FontStyle.italic,
                                        color: isAnswered ? Colors.black87 : Colors.red[700],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (modelAnswer.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: Colors.blue.withOpacity(0.06),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: Colors.blue.withOpacity(0.25)),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(Icons.school, size: 13, color: Colors.blue[700]),
                                          const SizedBox(width: 4),
                                          Text(
                                            'Model Answer:',
                                            style: theme.textTheme.labelSmall?.copyWith(
                                              fontWeight: FontWeight.bold,
                                              color: Colors.blue[800],
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        modelAnswer,
                                        style: theme.textTheme.bodySmall?.copyWith(
                                          color: Colors.blueGrey[900],
                                          height: 1.3,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      );
                    }),
                  ],
                  
                  // AI Feedback for the whole question
                  if (feedback.isNotEmpty) ...[
                    const Divider(height: 16),
                    Row(
                      children: [
                        Icon(Icons.psychology, color: Colors.purple[700], size: 16),
                        const SizedBox(width: 6),
                        Text(
                          'AI Feedback',
                          style: theme.textTheme.labelMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: Colors.purple[700],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    MarkdownBody(data: feedback),
                  ],
                ],
              ),
            ),
          ],
        ),
      );
    }).toList();
  }
  
  void _showFeedbackDialog(
    BuildContext context,
    String label,
    String reason,
    String hint,
    String modelAnswer,
    bool isCorrect,
    bool isAnswered, {
    int? awardedMarks,
    int? maxMarks,
    List<String> pointsHit = const [],
    List<String> pointsMissed = const [],
  }) {
    final scoreBadge = (awardedMarks != null && maxMarks != null && maxMarks > 0)
        ? '$label · $awardedMarks / $maxMarks marks'
        : '$label - ${isCorrect ? "Correct" : "Incorrect"}';
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: isCorrect ? Colors.green[100] : Colors.red[100],
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        isCorrect ? Icons.check_circle : Icons.cancel,
                        size: 18,
                        color: isCorrect ? Colors.green[700] : Colors.red[700],
                      ),
                      const SizedBox(width: 6),
                      Text(
                        scoreBadge,
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: isCorrect ? Colors.green[700] : Colors.red[700],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            if (pointsHit.isNotEmpty) ...[
              Text(
                'Marking Points Earned:',
                style: TextStyle(fontWeight: FontWeight.bold, color: Colors.green[800]),
              ),
              const SizedBox(height: 4),
              ...pointsHit.map((p) => Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Text('• $p', style: TextStyle(color: Colors.green[800], fontSize: 13)),
                  )),
              const SizedBox(height: 10),
            ],
            if (pointsMissed.isNotEmpty) ...[
              Text(
                'Marking Points Missed:',
                style: TextStyle(fontWeight: FontWeight.bold, color: Colors.red[800]),
              ),
              const SizedBox(height: 4),
              ...pointsMissed.map((p) => Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Text('• $p', style: TextStyle(color: Colors.red[800], fontSize: 13)),
                  )),
              const SizedBox(height: 10),
            ],
            if (reason.isNotEmpty) ...[
              Text(
                isCorrect ? 'Why it\'s correct:' : 'Why it\'s wrong:',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 4),
              Text(reason),
              const SizedBox(height: 12),
            ],
            if (hint.isNotEmpty) ...[
              Row(
                children: [
                  Icon(Icons.lightbulb, color: Color(0xFF005A9C), size: 18),
                  const SizedBox(width: 6),
                  const Text('Hint:', style: TextStyle(fontWeight: FontWeight.bold)),
                ],
              ),
              const SizedBox(height: 4),
              Text(hint),
              const SizedBox(height: 12),
            ],
            if (modelAnswer.isNotEmpty) ...[
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.blue.withOpacity(0.08),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.blue.withOpacity(0.3)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(Icons.school, size: 16, color: Colors.blue[700]),
                        const SizedBox(width: 6),
                        Text(
                          'Model Answer:',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            color: Colors.blue[800],
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      modelAnswer,
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.grey[800],
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (!isAnswered) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.red[50],
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  children: [
                    Icon(Icons.warning_amber, color: Colors.red[700]),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text('This question was not answered and marked as incorrect.'),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
  
  Widget _buildWeaknessCard(ThemeData theme, ColorScheme colorScheme, List<String> topics, int unansweredCount) {
    return Card(
      color: Color(0xFF005A9C).withValues(alpha: 0.05),
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.lightbulb_outline, color: Color(0xFF005A9C), size: 20),
                const SizedBox(width: 6),
                Text(
                  'Areas to Focus On',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF005A9C),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Review these topics to improve:',
              style: theme.textTheme.bodySmall?.copyWith(color: Colors.grey[600]),
            ),
            const SizedBox(height: 10),
            
            // Unanswered summary
            if (unansweredCount > 0) ...[
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.red[50],
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Row(
                  children: [
                    Icon(Icons.warning_amber, color: Colors.red[700], size: 16),
                    const SizedBox(width: 6),
                    Text(
                      '$unansweredCount sub-questions not answered',
                      style: TextStyle(color: Colors.red[700], fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
            ],
            
            // Interactive weak-topic chips — tap to study directly with AI Tutor
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: topics.take(10).map((topic) => ActionChip(
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                visualDensity: VisualDensity.compact,
                avatar: const Icon(Icons.school, size: 14, color: Color(0xFF005A9C)),
                label: Text(
                  'Study: $topic',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF005A9C),
                  ),
                ),
                backgroundColor: const Color(0xFF005A9C).withValues(alpha: 0.1),
                side: BorderSide(color: const Color(0xFF005A9C).withValues(alpha: 0.35)),
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => AITutorChatPage(
                        sessionId: 'theory_remed_${DateTime.now().millisecondsSinceEpoch}',
                        subject: _subject,
                        level: _examType,
                        topic: topic,
                      ),
                    ),
                  );
                },
              )).toList(),
            ),
            if (topics.length > 10)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  '... and ${topics.length - 10} more',
                  style: TextStyle(color: Colors.grey[600], fontStyle: FontStyle.italic, fontSize: 12),
                ),
              ),
          ],
        ),
      ),
    );
  }
  
  Widget _buildOverallFeedbackCard(ThemeData theme) {
    return Card(
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.menu_book_rounded, color: Color(0xFF005A9C), size: 18),
                const SizedBox(width: 6),
                Text(
                  'AI Summary',
                  style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 8),
            MarkdownBody(data: _evaluation!['overall_feedback'].toString()),
          ],
        ),
      ),
    );
  }

  Future<void> _exportToPDF() async {
    if (_evaluation == null) return;
    
    // Show loading
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Generating PDF...')),
    );
    
    try {
      final doc = pw.Document();
      
      final percentage = _evaluation!['percentage'] ?? 0;
      final totalScore = _evaluation!['total_score'] ?? 0;
      final maxTotal = _evaluation!['max_total'] ?? _totalSubQuestions;
      
      doc.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(32),
          build: (pw.Context context) {
            return [
              // Header
              pw.Header(
                level: 0,
                child: pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text('Akeko Theory Assessment', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 18)),
                    pw.Text(_subject, style: const pw.TextStyle(fontSize: 14)),
                  ],
                ),
              ),
              pw.SizedBox(height: 10),
              pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Text('Exam: $_examType ${_year ?? ""}', style: const pw.TextStyle(fontSize: 12)),
                  pw.Text('Date: ${DateTime.now().toString().split(" ")[0]}', style: const pw.TextStyle(fontSize: 12)),
                ],
              ),
              pw.SizedBox(height: 20),
              
              // Score Summary
              pw.Container(
                padding: const pw.EdgeInsets.all(12),
                decoration: pw.BoxDecoration(
                  border: pw.Border.all(color: PdfColors.grey300),
                  borderRadius: pw.BorderRadius.circular(8),
                  color: PdfColors.grey100,
                ),
                child: pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceAround,
                  children: [
                    pw.Column(
                      children: [
                        pw.Text('$percentage%', style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold, color: percentage >= 50 ? PdfColors.green700 : PdfColors.red700)),
                        pw.Text('Score'),
                      ],
                    ),
                    pw.Column(
                      children: [
                        pw.Text('$totalScore / $maxTotal', style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold)),
                        pw.Text('Points'),
                      ],
                    ),
                    pw.Column(
                      children: [
                        pw.Text('${_answers.length}', style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold)),
                        pw.Text('Questions'),
                      ],
                    ),
                  ],
                ),
              ),
              pw.SizedBox(height: 24),
              
              // Questions
              pw.Text('Detailed Answer Review', style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold)),
              pw.SizedBox(height: 10),
              
              ..._answers.asMap().entries.map((entry) {
                final index = entry.key;
                final ans = entry.value;
                // final evaluatedQuestions = (_evaluation!['questions'] as List?) ?? [];
                
                // Get question data
                final subQuestions = (ans['sub_questions'] as List?) ?? [];
                final subAnswers = ans['sub_answers'] as Map? ?? {};
                
                return pw.Container(
                  margin: const pw.EdgeInsets.only(bottom: 20),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      // Question Header
                      pw.Container(
                        padding: const pw.EdgeInsets.all(8),
                        color: PdfColors.grey200,
                        child: pw.Row(
                          children: [
                            pw.Text('Q${index + 1}', style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
                            pw.SizedBox(width: 8),
                            pw.Expanded(child: pw.Text(ans['question']?.toString() ?? 'Question')),
                          ],
                        ),
                      ),
                      pw.SizedBox(height: 8),
                      
                      // Sub-questions
                      if (subQuestions.isNotEmpty)
                        ...subQuestions.map((sq) {
                          final label = sq['label']?.toString() ?? '';
                          final text = sq['text']?.toString() ?? '';
                          final studentAnswer = _getSubAnswer(subAnswers, sq);
                          final isAnswered = studentAnswer.isNotEmpty;
                          
                          // Get evaluation for sub-question
                          final subEval = _getSubEvaluation(index, label);
                          final isCorrect = subEval?['is_correct'] == true;
                          final num? rawAwarded = subEval?['awarded'] as num?;
                          final num? rawMaxMarks = (subEval?['max_marks'] ?? subEval?['maxMarks']) as num?;
                          final String pdfScoreLabel = (rawAwarded != null && rawMaxMarks != null && rawMaxMarks > 0)
                              ? '${rawAwarded.round()}/${rawMaxMarks.round()} marks'
                              : (isCorrect ? 'Correct' : 'Incorrect');
                          final reason = subEval?['reason']?.toString() ?? '';
                          final modelAnswer = subEval?['model_answer']?.toString() ?? '';
                          
                          return pw.Container(
                            margin: const pw.EdgeInsets.only(bottom: 12, left: 8),
                            padding: const pw.EdgeInsets.all(8),
                            decoration: pw.BoxDecoration(
                              border: pw.Border(left: pw.BorderSide(color: isCorrect ? PdfColors.green : PdfColors.red, width: 2)),
                            ),
                            child: pw.Column(
                              crossAxisAlignment: pw.CrossAxisAlignment.start,
                              children: [
                                pw.Row(
                                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                                  children: [
                                    pw.Text('[$label] ', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 12)),
                                    pw.Expanded(child: pw.Text(text, style: const pw.TextStyle(fontSize: 12))),
                                  ],
                                ),
                                pw.SizedBox(height: 4),
                                pw.Text('Your Answer:', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold, color: PdfColors.grey700)),
                                pw.Text(isAnswered ? studentAnswer : '(Not answered)', style: pw.TextStyle(fontSize: 12, fontStyle: isAnswered ? pw.FontStyle.normal : pw.FontStyle.italic)),
                                pw.SizedBox(height: 4),
                                pw.Row(
                                  children: [
                                    pw.Container(
                                      padding: const pw.EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                                      decoration: pw.BoxDecoration(
                                        color: isCorrect ? PdfColors.green50 : PdfColors.red50,
                                        borderRadius: pw.BorderRadius.circular(4),
                                      ),
                                      child: pw.Text(pdfScoreLabel, style: pw.TextStyle(fontSize: 12, color: isCorrect ? PdfColors.green700 : PdfColors.red700)),
                                    ),
                                    if (reason.isNotEmpty) ...[
                                      pw.SizedBox(width: 8),
                                      pw.Expanded(child: pw.Text(reason, style: pw.TextStyle(fontSize: 12, color: PdfColors.grey700))),
                                    ],
                                  ],
                                ),
                                if (modelAnswer.isNotEmpty) ...[
                                  pw.SizedBox(height: 4),
                                  pw.Text('Model Answer: $modelAnswer', style: pw.TextStyle(fontSize: 11, color: PdfColors.blue900)),
                                ],
                              ],
                            ),
                          );
                        }),
                    ],
                  ),
                );
              }),
              
              // Weaknesses
              if ((_evaluation!['weaknesses'] as List?)?.isNotEmpty ?? false) ...[
                pw.SizedBox(height: 20),
                pw.Text('Areas to Focus On', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold, color: PdfColors.orange700)),
                pw.SizedBox(height: 8),
                pw.Wrap(
                  spacing: 4,
                  runSpacing: 4,
                  children: (_evaluation!['weaknesses'] as List).map((w) => 
                    pw.Container(
                      padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: pw.BoxDecoration(
                        border: pw.Border.all(color: PdfColors.orange200),
                        borderRadius: pw.BorderRadius.circular(10),
                        color: PdfColors.orange50,
                      ),
                      child: pw.Text(w.toString(), style: const pw.TextStyle(fontSize: 12)),
                    )
                  ).toList(),
                ),
              ],
            ];
          },
        ),
      );
      
      final bytes = await doc.save();
      final fileName = 'Theory_Exam_${_subject.replaceAll(" ", "_")}_${DateTime.now().toIso8601String().split("T")[0]}.pdf';
      
      // Save file logic
      if (kIsWeb) {
         await FileSaver.instance.saveFile(name: fileName, bytes: bytes, mimeType: MimeType.pdf);
      } else if (Platform.isAndroid) {
        // Try getting the public download folder first
        Directory? directory = Directory('/storage/emulated/0/Download');
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
        
        if (directory != null) {
          try {
            var status = await Permission.storage.status;
            if (!status.isGranted) {
               await Permission.storage.request();
            }
            final filePath = '${directory.path}/$fileName';
            final file = File(filePath);
            await file.writeAsBytes(bytes);
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Saved to Downloads: $fileName')));
            }
          } catch (e) {
             // Fallback to FileSaver if permission fails or other error
             await FileSaver.instance.saveFile(name: fileName, bytes: bytes, mimeType: MimeType.pdf);
             if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Saved using FileSaver')));
          }
        } else {
             await FileSaver.instance.saveFile(name: fileName, bytes: bytes, mimeType: MimeType.pdf);
        }
      } else {
         // iOS / Desktop
         final dir = await getApplicationDocumentsDirectory();
         final file = File('${dir.path}/$fileName');
         await file.writeAsBytes(bytes);
         if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Saved to Documents: $fileName')));
         }
      }
      
    } catch (e) {
      debugPrint('PDF Export Error: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed to export PDF: $e')));
      }
    }
  }
}
