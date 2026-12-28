import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import '../../services/exam_prep_service.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../theme/app_colors.dart';
import '../../utils/exam_constants.dart';

class ExamPrepSessionSetupPage extends StatefulWidget {
  final String exam;
  final String subject;
  const ExamPrepSessionSetupPage({
    super.key,
    required this.exam,
    required this.subject,
  });

  @override
  State<ExamPrepSessionSetupPage> createState() =>
      _ExamPrepSessionSetupPageState();
}

class _ExamPrepSessionSetupPageState extends State<ExamPrepSessionSetupPage> {
  int questionCount = 10;
  String mode = 'Practice';
  String questionType = 'MCQ'; // MCQ or Theory
  String? selectedYear;
  final TextEditingController _topicFilterCtrl = TextEditingController();
  int durationMinutes = 30; // Default exam duration
  final _service = ExamPrepService();
  List<String> _availableYears = [];
  List<String> _theoryYears = [];
  int _mcqCount = 0;
  int _theoryCount = 0;
  bool _loadingYears = true;
  bool _starting = false;

  final List<int> _durationOptions = [10, 15, 30, 45, 60, 90, 120];

  int _recommendedDurationMinutes() {
    if (questionType == 'Theory') {
      return (questionCount * 10).clamp(15, 120);
    }
    final secPerQ = widget.exam.toUpperCase() == 'JAMB' ? 42 : 60;
    final mins = ((questionCount * secPerQ) / 60).ceil();
    final rounded = ((mins / 5).round() * 5).clamp(10, 120);
    return rounded;
  }

  @override
  void initState() {
    super.initState();
    _fetchAvailableYears();
  }

  @override
  void dispose() {
    _topicFilterCtrl.dispose();
    super.dispose();
  }

  Future<void> _fetchAvailableYears() async {
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('getAvailableYears');
      final result = await callable.call({
        'exam_type': widget.exam,
        'subject': widget.subject,
      });
      final data = Map<String, dynamic>.from(result.data as Map? ?? {});
      final years = List<String>.from(data['years'] ?? []);
      final theoryYears = List<String>.from(data['theoryYears'] ?? []);
      final mcqCount = (data['mcqCount'] as num?)?.toInt() ?? 0;
      final theoryCount = (data['theoryCount'] as num?)?.toInt() ?? 0;
      if (mounted) {
        setState(() {
          _availableYears = years;
          _theoryYears = theoryYears;
          _mcqCount = mcqCount;
          _theoryCount = theoryCount;
          if (theoryCount == 0 && mcqCount > 0 && questionType == 'Theory') {
            questionType = 'MCQ';
          }
          _loadingYears = false;
        });
      }
    } catch (e) {
      debugPrint('[SessionSetup] Failed to fetch years: $e');
      if (mounted) {
        setState(() => _loadingYears = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return GradientScaffold(
      appBar: AppBar(
        title: Text('Session Setup'),
        centerTitle: true,
        elevation: 0,
        backgroundColor: Colors.transparent,
        foregroundColor: colorScheme.onSurface,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Header Card with Exam Info
            _buildHeaderCard(colorScheme, isDark),
            const SizedBox(height: 24),

            // Question Type Selector
            _buildSectionTitle('Question Type', Icons.format_list_bulleted),
            const SizedBox(height: 12),
            _buildQuestionTypeSelector(colorScheme, isDark),
            const SizedBox(height: 24),

            // Number of Questions
            _buildSectionTitle('Number of Questions', Icons.numbers),
            const SizedBox(height: 12),
            _buildQuestionCountCard(colorScheme, isDark),
            const SizedBox(height: 24),

            // Year Selection
            _buildSectionTitle('Year', Icons.calendar_today),
            const SizedBox(height: 12),
            _buildYearDropdown(colorScheme, isDark),
            const SizedBox(height: 20),

            // Optional Topic Filter
            _buildSectionTitle('Focus Topic (Optional)', Icons.filter_alt_outlined),
            const SizedBox(height: 10),
            TextField(
              controller: _topicFilterCtrl,
              decoration: InputDecoration(
                hintText: 'Leave blank for all topics, or e.g. Quadratics',
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                suffixIcon: _topicFilterCtrl.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear, size: 18),
                        onPressed: () => setState(() => _topicFilterCtrl.clear()),
                      )
                    : null,
              ),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 24),

            // Mode Selector
            _buildSectionTitle('Mode', Icons.speed),
            const SizedBox(height: 12),
            _buildModeSelector(colorScheme, isDark),
            const SizedBox(height: 24),

            // Time Duration (only for Exam Simulation)
            if (mode == 'Exam') ...[
              _buildSectionTitle('Time Limit', Icons.timer),
              const SizedBox(height: 12),
              _buildDurationSelector(colorScheme, isDark),
              const SizedBox(height: 24),
            ],

            // Start Button
            _buildStartButton(colorScheme),
          ],
        ),
      ),
    );
  }

  Widget _buildHeaderCard(ColorScheme colorScheme, bool isDark) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: colorScheme.primary.withOpacity(0.15),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colorScheme.primary.withOpacity(0.2)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: colorScheme.primary.withOpacity(0.2),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(Icons.school, color: colorScheme.primary, size: 28),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.subject,
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: colorScheme.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: colorScheme.primary.withOpacity(0.2),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    widget.exam,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: colorScheme.primary,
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

  Widget _buildSectionTitle(String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 18, color: Theme.of(context).colorScheme.primary),
        const SizedBox(width: 8),
        Text(
          title,
          style: const TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }

  Widget _buildQuestionTypeSelector(ColorScheme colorScheme, bool isDark) {
    final bool theoryUnavailable = !_loadingYears && _theoryCount == 0 && _mcqCount > 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: _buildTypeCard(
                title: _mcqCount > 0 ? 'Objectives (MCQ · $_mcqCount)' : 'Objectives (MCQ)',
                icon: Icons.check_circle_outline,
                isSelected: questionType == 'MCQ',
                onTap: () => setState(() {
                  questionType = 'MCQ';
                  selectedYear = null;
                }),
                colorScheme: colorScheme,
                isDark: isDark,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Opacity(
                opacity: theoryUnavailable ? 0.45 : 1.0,
                child: _buildTypeCard(
                  title: theoryUnavailable
                      ? 'Theory (None)'
                      : _theoryCount > 0
                          ? 'Theory ($_theoryCount)'
                          : 'Theory',
                  icon: Icons.edit_note,
                  isSelected: questionType == 'Theory',
                  onTap: theoryUnavailable
                      ? () {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                '${widget.exam} ${widget.subject} currently has MCQ past questions only.',
                              ),
                            ),
                          );
                        }
                      : () => setState(() {
                            questionType = 'Theory';
                            selectedYear = null;
                          }),
                  colorScheme: colorScheme,
                  isDark: isDark,
                ),
              ),
            ),
          ],
        ),
        if (theoryUnavailable) ...[
          const SizedBox(height: 8),
          Text(
            '${widget.exam} ${widget.subject} currently has MCQ past questions only.',
            style: TextStyle(fontSize: 12, color: Colors.grey[600]),
          ),
        ],
      ],
    );
  }

  Widget _buildTypeCard({
    required String title,
    required IconData icon,
    required bool isSelected,
    required VoidCallback onTap,
    required ColorScheme colorScheme,
    required bool isDark,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 12),
        decoration: BoxDecoration(
          color: isSelected
              ? colorScheme.primary.withOpacity(0.15)
              : isDark ? AppColors.darkCardBg : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isSelected ? colorScheme.primary : Colors.grey.withOpacity(0.3),
            width: isSelected ? 2 : 1,
          ),
          boxShadow: isSelected
              ? [BoxShadow(color: colorScheme.primary.withOpacity(0.2), blurRadius: 8, offset: const Offset(0, 2))]
              : null,
        ),
        child: Column(
          children: [
            Icon(
              icon,
              size: 28,
              color: isSelected ? colorScheme.primary : Colors.grey,
            ),
            const SizedBox(height: 8),
            Text(
              title,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 13,
                fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                color: isSelected ? colorScheme.primary : colorScheme.onSurface,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQuestionCountCard(ColorScheme colorScheme, bool isDark) {
    final recCount = ExamConstants.getRecommendedCount(widget.exam);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkCardBg : Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 10, offset: const Offset(0, 2)),
        ],
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                decoration: BoxDecoration(
                  color: colorScheme.primary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(30),
                ),
                child: Text(
                  '$questionCount',
                  style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                    color: colorScheme.primary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              const Text('questions', style: TextStyle(fontSize: 16)),
            ],
          ),
          if (ExamConstants.isStandardExam(widget.exam)) ...[
            const SizedBox(height: 10),
            ActionChip(
              avatar: const Icon(Icons.star, size: 16, color: Color(0xFF005A9C)),
              label: Text(
                'Standard ${widget.exam}: $recCount questions',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: questionCount == recCount ? colorScheme.primary : null,
                ),
              ),
              backgroundColor: questionCount == recCount
                  ? colorScheme.primary.withOpacity(0.15)
                  : (isDark ? Colors.grey[800] : Colors.grey[100]),
              side: BorderSide(
                color: questionCount == recCount ? colorScheme.primary : Colors.transparent,
              ),
              onPressed: () {
                setState(() => questionCount = recCount);
              },
            ),
          ],
          const SizedBox(height: 12),
          SliderTheme(
            data: SliderTheme.of(context).copyWith(
              activeTrackColor: colorScheme.primary,
              inactiveTrackColor: colorScheme.primary.withOpacity(0.2),
              thumbColor: colorScheme.primary,
              overlayColor: colorScheme.primary.withOpacity(0.1),
              trackHeight: 6,
            ),
            child: Slider(
              value: questionCount.toDouble(),
              min: 5,
              max: 60,
              divisions: 11,
              onChanged: (v) => setState(() => questionCount = v.round()),
            ),
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('5', style: TextStyle(color: Colors.grey[500], fontSize: 12)),
              Text('60', style: TextStyle(color: Colors.grey[500], fontSize: 12)),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildYearDropdown(ColorScheme colorScheme, bool isDark) {
    final yearsToShow =
        (questionType == 'Theory' && _theoryYears.isNotEmpty) ? _theoryYears : _availableYears;
    final effectiveValue = yearsToShow.contains(selectedYear) ? selectedYear : null;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkCardBg : Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 10, offset: const Offset(0, 2)),
        ],
      ),
      child: _loadingYears
          ? const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: SizedBox(height: 24, width: 24, child: CircularProgressIndicator(strokeWidth: 2))),
            )
          : DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                isExpanded: true,
                value: effectiveValue,
                hint: const Text('All Years'),
                icon: Icon(Icons.keyboard_arrow_down, color: colorScheme.primary),
                padding: const EdgeInsets.symmetric(vertical: 4),
                items: [
                  const DropdownMenuItem(value: null, child: Text('All Years')),
                  ...yearsToShow.map((year) =>
                    DropdownMenuItem(value: year, child: Text(year)),
                  ),
                ],
                onChanged: (v) => setState(() => selectedYear = v),
              ),
            ),
    );
  }

  Widget _buildModeSelector(ColorScheme colorScheme, bool isDark) {
    return Column(
      children: [
        _buildModeOption(
          title: 'Practice Mode',
          subtitle: 'Get instant feedback after each question',
          icon: Icons.psychology,
          value: 'Practice',
          colorScheme: colorScheme,
          isDark: isDark,
        ),
        const SizedBox(height: 12),
        _buildModeOption(
          title: 'Exam Simulation',
          subtitle: 'Timed test with score report at the end',
          icon: Icons.timer,
          value: 'Exam',
          colorScheme: colorScheme,
          isDark: isDark,
        ),
      ],
    );
  }

  Widget _buildModeOption({
    required String title,
    required String subtitle,
    required IconData icon,
    required String value,
    required ColorScheme colorScheme,
    required bool isDark,
  }) {
    final isSelected = mode == value;
    return GestureDetector(
      onTap: () => setState(() {
        mode = value;
        if (value == 'Exam') {
          durationMinutes = _recommendedDurationMinutes();
        }
      }),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: isSelected
              ? colorScheme.primary.withOpacity(0.1)
              : isDark ? AppColors.darkCardBg : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isSelected ? colorScheme.primary : Colors.grey.withOpacity(0.3),
            width: isSelected ? 2 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: isSelected
                    ? colorScheme.primary.withOpacity(0.2)
                    : Colors.grey.withOpacity(0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                icon,
                color: isSelected ? colorScheme.primary : Colors.grey,
                size: 24,
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: isSelected ? colorScheme.primary : colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: TextStyle(
                      fontSize: 12,
                      color: Colors.grey[600],
                    ),
                  ),
                ],
              ),
            ),
            Radio<String>(
              value: value,
              groupValue: mode,
              onChanged: (v) => setState(() => mode = v!),
              activeColor: colorScheme.primary,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDurationSelector(ColorScheme colorScheme, bool isDark) {
    final recommended = _recommendedDurationMinutes();
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkCardBg : Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 10, offset: const Offset(0, 2)),
        ],
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                decoration: BoxDecoration(
                  color: colorScheme.secondary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(30),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.timer, color: colorScheme.secondary, size: 24),
                    const SizedBox(width: 8),
                    Text(
                      '$durationMinutes',
                      style: TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.bold,
                        color: colorScheme.secondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Text('minutes', style: TextStyle(fontSize: 16)),
            ],
          ),
          const SizedBox(height: 8),
          ActionChip(
            avatar: Icon(Icons.speed, size: 16, color: colorScheme.primary),
            label: Text('Board Pace: $recommended mins (${widget.exam})'),
            onPressed: () => setState(() => durationMinutes = recommended),
          ),
          const SizedBox(height: 16),
          // Duration chips
          Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.center,
            children: _durationOptions.map((mins) {
              final isSelected = durationMinutes == mins;
              return ChoiceChip(
                label: Text('$mins min'),
                selected: isSelected,
                onSelected: (selected) {
                  if (selected) setState(() => durationMinutes = mins);
                },
                selectedColor: colorScheme.secondary.withOpacity(0.2),
                labelStyle: TextStyle(
                  color: isSelected ? colorScheme.secondary : colorScheme.onSurface,
                  fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 16),
          // Custom duration input
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                'Or enter custom: ',
                style: TextStyle(fontSize: 14, color: Colors.grey[600]),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 80,
                child: TextField(
                  keyboardType: TextInputType.number,
                  textAlign: TextAlign.center,
                  decoration: InputDecoration(
                    hintText: '1-180',
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                    isDense: true,
                  ),
                  onChanged: (value) {
                    final parsed = int.tryParse(value);
                    if (parsed != null && parsed >= 1 && parsed <= 180) {
                      setState(() => durationMinutes = parsed);
                    }
                  },
                ),
              ),
              const SizedBox(width: 8),
              Text(
                'min',
                style: TextStyle(fontSize: 14, color: Colors.grey[600]),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildStartButton(ColorScheme colorScheme) {
    return SizedBox(
      width: double.infinity,
      height: 56,
      child: ElevatedButton(
        onPressed: _starting ? null : _handleStart,
        style: ElevatedButton.styleFrom(
          backgroundColor: colorScheme.primary,
          foregroundColor: colorScheme.onPrimary,
          elevation: 2,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
        ),
        child: _starting
            ? const SizedBox(
                height: 24,
                width: 24,
                child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
              )
            : Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: const [
                  Icon(Icons.play_arrow, size: 24),
                  SizedBox(width: 8),
                  Text(
                    'Start Session',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  Future<void> _handleStart() async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please sign in to start a session.')),
      );
      return;
    }

    setState(() => _starting = true);

    try {
      final sessionId = await _service.startSession(
        uid: uid,
        exam: widget.exam,
        subject: widget.subject,
        questionCount: questionCount,
        mode: mode,
        year: selectedYear,
        questionType: questionType, // Pass question type
      );
      if (!mounted) return;

      Navigator.pushNamed(
        context,
        AppRoutes.examPrepQuestion,
        arguments: {
          'exam': widget.exam,
          'subject': widget.subject,
          'questionCount': questionCount,
          'mode': mode,
          'sessionId': sessionId,
          'year': selectedYear,
          if (_topicFilterCtrl.text.trim().isNotEmpty)
            'topic': _topicFilterCtrl.text.trim(),
          'questionType': questionType,
          'durationMinutes': mode == 'Exam' ? durationMinutes : null,
        },
      );
    } on FirebaseException catch (e) {
      final isPermDenied = e.code == 'permission-denied';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            isPermDenied
                ? 'You do not have permission to create exam sessions.'
                : 'Failed to start session: ${e.message ?? e.code}',
          ),
        ),
      );
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to start session: $e')),
      );
    } finally {
      if (mounted) setState(() => _starting = false);
    }
  }
}
