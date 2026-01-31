import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:pdf/pdf.dart';
import 'package:file_saver/file_saver.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:http/http.dart' as http;
import 'dart:typed_data';
import 'dart:convert';
import 'dart:io';
import '../../services/weakness_tracker_service.dart';
import '../../routes/app_routes.dart';
import '../../utils/constants.dart';

/// Detail page for a single learning gap with AI-powered guidance
class LearningGapDetailPage extends StatefulWidget {
  final WeaknessItem weakness;

  const LearningGapDetailPage({Key? key, required this.weakness}) : super(key: key);

  @override
  State<LearningGapDetailPage> createState() => _LearningGapDetailPageState();
}

class _LearningGapDetailPageState extends State<LearningGapDetailPage> {
  bool _isLoading = true;
  bool _isExporting = false;
  String? _error;
  
  // AI-generated content
  String _whatWentWrong = '';
  String _whatToDoNext = '';
  String _focusAreas = '';
  String _studyStrategy = '';
  String _encouragement = '';
  String _timeEstimate = '';

  @override
  void initState() {
    super.initState();
    _loadAIContent();
  }

  Future<void> _loadAIContent() async {
    final user = FirebaseAuth.instance.currentUser;
    final w = widget.weakness;

    setState(() {
      _isLoading = true;
      _error = null;
    });

    // Check local cache first (Firestore) - use weakness_data which has proper permissions
    final cacheId = '${w.subject}_${w.topic}'.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '_');
    try {
      final cacheDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user?.uid ?? 'default')
          .collection('weakness_data')
          .doc(cacheId)
          .get();

      if (cacheDoc.exists) {
        final data = cacheDoc.data();
        final analysis = data?['analysis'] as Map<String, dynamic>?;
        if (analysis != null) {
          debugPrint('[LearningGapDetail] Using cached analysis');
          setState(() {
            _whatWentWrong = analysis['what_went_wrong'] ?? _defaultWhatWentWrong();
            _whatToDoNext = analysis['what_to_do_next'] ?? _defaultWhatToDoNext();
            _focusAreas = analysis['focus_areas'] ?? _defaultFocusAreas();
            _studyStrategy = analysis['study_strategy'] ?? _defaultStudyStrategy();
            _encouragement = analysis['encouragement'] ?? _defaultEncouragement();
            _timeEstimate = analysis['time_estimate'] ?? WeaknessTrackerService().predictMasteryTime(w);
            _isLoading = false;
          });
          return;
        }
      }
    } catch (e) {
      debugPrint('[LearningGapDetail] Cache check failed: $e');
    }

    // Fetch from Cloud Function if no cache
    try {
      final response = await http.post(
        Uri.parse('${Constants.functionsBaseUrl}/generateLearningGapAnalysis'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'topic': w.topic,
          'subject': w.subject,
          'occurrences': w.occurrences,
          'severity': w.severity,
          'userId': user?.uid,
        }),
      ).timeout(const Duration(seconds: 30));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          _whatWentWrong = data['what_went_wrong'] ?? _defaultWhatWentWrong();
          _whatToDoNext = data['what_to_do_next'] ?? _defaultWhatToDoNext();
          _focusAreas = data['focus_areas'] ?? _defaultFocusAreas();
          _studyStrategy = data['study_strategy'] ?? _defaultStudyStrategy();
          _encouragement = data['encouragement'] ?? _defaultEncouragement();
          _timeEstimate = data['time_estimate'] ?? WeaknessTrackerService().predictMasteryTime(w);
          _isLoading = false;
        });
      } else {
        throw Exception('Failed to load analysis: ${response.statusCode}');
      }
    } catch (e) {
      debugPrint('[LearningGapDetail] Error loading AI content: $e');
      // Fallback to defaults if API fails
      setState(() {
        _whatWentWrong = _defaultWhatWentWrong();
        _whatToDoNext = _defaultWhatToDoNext();
        _focusAreas = _defaultFocusAreas();
        _studyStrategy = _defaultStudyStrategy();
        _encouragement = _defaultEncouragement();
        _timeEstimate = WeaknessTrackerService().predictMasteryTime(w);
        _isLoading = false;
        _error = 'Using offline analysis. Connect to get personalized insights.';
      });
    }
  }

  // Fallback defaults
  String _defaultWhatWentWrong() => 
    'Based on your recent assessments in ${widget.weakness.subject}, '
    'you\'ve had difficulty with ${widget.weakness.topic}. '
    'This area needs focused attention to strengthen your understanding.';
  
  String _defaultWhatToDoNext() => 
    '1. Review the fundamentals of ${widget.weakness.topic}\n'
    '2. Watch video explanations\n'
    '3. Practice with examples\n'
    '4. Test your understanding\n'
    '5. Revisit challenging concepts';
  
  String _defaultFocusAreas() => 
    '• Core concepts\n'
    '• Key formulas/rules\n'
    '• Common applications\n'
    '• Problem-solving techniques';
  
  String _defaultStudyStrategy() => 
    'Use active recall and spaced repetition for best results.';
  
  String _defaultEncouragement() => 
    'Every challenge is an opportunity to grow. Keep going!';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final w = widget.weakness;

    final severityColor = w.severity >= 0.7
        ? Colors.red
        : w.severity >= 0.4
            ? Colors.orange
            : Colors.amber;

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF0D0D15) : const Color(0xFFF5F7FA),
      appBar: AppBar(
        title: const Text('Learning Gap'),
        elevation: 0,
        backgroundColor: Colors.transparent,
      ),
      body: _isLoading
          ? _buildLoadingState(theme)
          : SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Error banner
                  if (_error != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.orange.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.orange.withOpacity(0.3)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.info_outline, color: Colors.orange, size: 18),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _error!,
                              style: TextStyle(fontSize: 12, color: Colors.orange.shade700),
                            ),
                          ),
                        ],
                      ),
                    ),

                  // Header Card
                  _buildHeaderCard(theme, isDark, severityColor),
                  const SizedBox(height: 20),

                  // What Went Wrong
                  _buildSection(
                    theme: theme,
                    isDark: isDark,
                    icon: Icons.warning_amber_rounded,
                    iconColor: Colors.red.shade400,
                    title: 'What Went Wrong',
                    content: _whatWentWrong,
                  ),
                  const SizedBox(height: 16),

                  // What To Do Next
                  _buildSection(
                    theme: theme,
                    isDark: isDark,
                    icon: Icons.arrow_forward_rounded,
                    iconColor: Colors.blue.shade400,
                    title: 'What To Do Next',
                    content: _whatToDoNext,
                  ),
                  const SizedBox(height: 16),

                  // How To Study It
                  _buildStudyGuideSection(theme, isDark),
                  const SizedBox(height: 16),

                  // Encouragement
                  _buildEncouragementSection(theme, isDark),
                  const SizedBox(height: 24),

                  // Quick Action Buttons
                  _buildQuickActions(theme, isDark),
                  const SizedBox(height: 32),
                ],
              ),
            ),
    );
  }

  Widget _buildLoadingState(ThemeData theme) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const CircularProgressIndicator(),
          const SizedBox(height: 16),
          Text(
            'Generating personalized analysis...',
            style: TextStyle(
              color: theme.textTheme.bodyMedium?.color,
              fontSize: 14,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Using AI to understand your learning gap',
            style: TextStyle(
              color: Colors.grey.shade500,
              fontSize: 12,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeaderCard(ThemeData theme, bool isDark, Color severityColor) {
    final w = widget.weakness;
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            severityColor.withOpacity(0.15),
            severityColor.withOpacity(0.05),
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: severityColor.withOpacity(0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: severityColor.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  _getSubjectIcon(w.subject),
                  color: severityColor,
                  size: 28,
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      w.subject,
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.grey.shade500,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      w.topic,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white : Colors.grey.shade800,
                      ),
                      // No maxLines - show full text
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _buildStatChip('Appeared ${w.occurrences}x', Icons.repeat, severityColor),
              const SizedBox(width: 12),
              _buildStatChip(
                w.severity >= 0.7 ? 'High Priority' : 
                w.severity >= 0.4 ? 'Medium Priority' : 'Low Priority',
                Icons.flag,
                severityColor,
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildStatChip(String label, IconData icon, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              color: color,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSection({
    required ThemeData theme,
    required bool isDark,
    required IconData icon,
    required Color iconColor,
    required String title,
    required String content,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(14),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.2 : 0.05),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: iconColor.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(icon, size: 18, color: iconColor),
              ),
              const SizedBox(width: 12),
              Text(
                title,
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: isDark ? Colors.white : Colors.grey.shade800,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            content,
            style: TextStyle(
              fontSize: 14,
              color: isDark ? Colors.grey.shade300 : Colors.grey.shade700,
              height: 1.5,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStudyGuideSection(ThemeData theme, bool isDark) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E1E2E) : Colors.white,
        borderRadius: BorderRadius.circular(14),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.2 : 0.05),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.green.shade400.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(Icons.school, size: 18, color: Colors.green.shade400),
              ),
              const SizedBox(width: 12),
              Text(
                'How To Study It',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: isDark ? Colors.white : Colors.grey.shade800,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          
          _buildStudyItem(isDark: isDark, icon: Icons.center_focus_strong, title: 'Focus Areas', content: _focusAreas),
          const Divider(height: 24),
          _buildStudyItem(isDark: isDark, icon: Icons.timer, title: 'Time to Master', content: _timeEstimate),
          const Divider(height: 24),
          _buildStudyItem(isDark: isDark, icon: Icons.lightbulb_outline, title: 'Study Strategy', content: _studyStrategy),
        ],
      ),
    );
  }

  Widget _buildStudyItem({required bool isDark, required IconData icon, required String title, required String content}) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: Colors.green.shade400),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: isDark ? Colors.grey.shade400 : Colors.grey.shade600)),
              const SizedBox(height: 4),
              Text(content, style: TextStyle(fontSize: 14, color: isDark ? Colors.white : Colors.grey.shade800, height: 1.4)),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildEncouragementSection(ThemeData theme, bool isDark) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [theme.colorScheme.primary.withOpacity(0.1), theme.colorScheme.secondary.withOpacity(0.05)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: theme.colorScheme.primary.withOpacity(0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(color: theme.colorScheme.primary.withOpacity(0.1), borderRadius: BorderRadius.circular(8)),
                child: Icon(Icons.favorite, size: 18, color: theme.colorScheme.primary),
              ),
              const SizedBox(width: 12),
              Text('You Got This! 💪', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: isDark ? Colors.white : Colors.grey.shade800)),
            ],
          ),
          const SizedBox(height: 12),
          Text(_encouragement, style: TextStyle(fontSize: 14, color: isDark ? Colors.grey.shade300 : Colors.grey.shade700, height: 1.5, fontStyle: FontStyle.italic)),
        ],
      ),
    );
  }

  Widget _buildQuickActions(ThemeData theme, bool isDark) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Quick Actions', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: isDark ? Colors.white : Colors.grey.shade800)),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(child: _buildActionButton(theme: theme, isDark: isDark, icon: Icons.school, label: 'Study Now', color: theme.colorScheme.primary, onTap: _navigateToTutor)),
            const SizedBox(width: 8),
            Expanded(child: _buildActionButton(theme: theme, isDark: isDark, icon: Icons.add_task, label: 'Add to Plan', color: Colors.green, onTap: _addToPlan)),
            const SizedBox(width: 8),
            Expanded(child: _buildActionButton(theme: theme, isDark: isDark, icon: Icons.picture_as_pdf, label: 'Export PDF', color: Colors.red.shade400, onTap: _exportAsPdf)),
          ],
        ),
      ],
    );
  }

  Widget _buildActionButton({required ThemeData theme, required bool isDark, required IconData icon, required String label, required Color color, required VoidCallback onTap}) {
    return Material(
      color: color.withOpacity(0.1),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Column(children: [
            Icon(icon, color: color, size: 24),
            const SizedBox(height: 8),
            Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 13)),
          ]),
        ),
      ),
    );
  }

  // Navigation Methods
  void _navigateToTutor() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    final w = widget.weakness;
    final sessionDoc = FirebaseFirestore.instance.collection('users').doc(user.uid).collection('tutor_sessions').doc();

    try {
      await sessionDoc.set({
        'subject': w.subject,
        'topic': w.topic,
        'level': 'Learning Gap Focus',
        'mode': 'learning_gap_study',
        'source': 'learning_gap_detail',
        'created_at': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
        'messages': [],
      });

      if (!mounted) return;
      Navigator.pushNamed(context, AppRoutes.aiTutorChat, arguments: {
        'sessionId': sessionDoc.id,
        'subject': w.subject,
        'level': 'Learning Gap Focus',
        'topic': w.topic,
        'initialMessage': 'I need help understanding ${w.topic} in ${w.subject}. This is a learning gap I want to work on.',
      });
    } catch (e) {
      debugPrint('[LearningGapDetail] Error: $e');
    }
  }

  void _addToPlan() {
    final w = widget.weakness;
    // Navigate to study goals with prefill data for creating a goal
    Navigator.pushNamed(context, '/study-goals', arguments: {
      'action': 'create_goal',
      'prefillSubject': w.subject,
      'prefillTopic': w.topic,
      'source': 'learning_gap',
    });
  }

  Future<void> _exportAsPdf() async {
    setState(() => _isExporting = true);
    
    try {
      final w = widget.weakness;
      final pdf = pw.Document();
      
      pdf.addPage(pw.Page(
        pageFormat: PdfPageFormat.a4,
        build: (context) => pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Text('Learning Gap Report', style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 20),
            pw.Text('Subject: ${w.subject}', style: const pw.TextStyle(fontSize: 16)),
            pw.Text('Topic: ${w.topic}', style: pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 20),
            pw.Text('What Went Wrong:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.Text(_whatWentWrong),
            pw.SizedBox(height: 16),
            pw.Text('What To Do Next:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.Text(_whatToDoNext),
            pw.SizedBox(height: 16),
            pw.Text('Focus Areas:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.Text(_focusAreas),
            pw.SizedBox(height: 16),
            pw.Text('Study Strategy:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.Text(_studyStrategy),
            pw.SizedBox(height: 16),
            pw.Text('Time Estimate: $_timeEstimate'),
            pw.SizedBox(height: 20),
            pw.Text(_encouragement, style: pw.TextStyle(fontStyle: pw.FontStyle.italic)),
          ],
        ),
      ));

      final bytes = await pdf.save();
      final fileName = 'LearningGap_${w.subject}_${DateTime.now().millisecondsSinceEpoch}.pdf'.replaceAll(' ', '_');
      
      // Save to Downloads folder
      Directory? directory;
      if (Theme.of(context).platform == TargetPlatform.android) {
        directory = Directory('/storage/emulated/0/Download');
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }

      if (directory != null) {
        try {
          if (Theme.of(context).platform == TargetPlatform.android) {
            var status = await Permission.storage.status;
            if (!status.isGranted) {
              status = await Permission.storage.request();
            }
          }
          
          final filePath = '${directory.path}/$fileName';
          final file = File(filePath);
          await file.writeAsBytes(bytes);
          
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('Saved to Downloads: $fileName'),
                duration: const Duration(seconds: 4),
              ),
            );
          }
          return;
        } catch (e) {
          debugPrint('[LearningGapDetail] Direct save failed: $e');
        }
      }
      
      // Fallback to FileSaver
      await FileSaver.instance.saveFile(name: fileName, bytes: Uint8List.fromList(bytes), mimeType: MimeType.pdf);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('PDF exported successfully!')));
      }
    } catch (e) {
      debugPrint('[LearningGapDetail] PDF export error: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Failed to export PDF')));
      }
    } finally {
      if (mounted) setState(() => _isExporting = false);
    }
  }

  void _navigateToPractice() {
    final w = widget.weakness;
    Navigator.pushNamed(context, AppRoutes.examPrepNoteQuestions, arguments: {
      'subject': w.subject,
      'topic': w.topic,
      'mode': 'learning_gap_practice',
      'questionType': 'MCQ',
      'questionCount': 10,
    });
  }

  IconData _getSubjectIcon(String subject) {
    final lower = subject.toLowerCase();
    if (lower.contains('math')) return Icons.calculate;
    if (lower.contains('physics')) return Icons.bolt;
    if (lower.contains('chemistry')) return Icons.science;
    if (lower.contains('biology')) return Icons.biotech;
    if (lower.contains('english')) return Icons.menu_book;
    if (lower.contains('history')) return Icons.history_edu;
    if (lower.contains('geography')) return Icons.public;
    if (lower.contains('economics')) return Icons.trending_up;
    return Icons.school;
  }
}
