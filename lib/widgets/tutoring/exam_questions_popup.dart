import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../services/syllabus_service.dart';
import '../math_markdown_body.dart';

/// Contextual Exam-Style Questions Popup (Direct + Applied + Theory Marking Scheme)
/// with interactive scoring, Learning Gap logging (`weakness_progress`),
/// Save Missed to Flashcards (`flashcards`), and Targeted Micro-Remediation.
class ExamQuestionsPopup extends StatefulWidget {
  final String sessionId;
  final String messageId;
  final String subject;
  final String topic;
  final String level;
  final String conceptTitle;
  final String responseExcerpt;
  final String language;
  final void Function(List<Map<String, dynamic>> missedItems) onRemediateGaps;

  const ExamQuestionsPopup({
    super.key,
    required this.sessionId,
    required this.messageId,
    required this.subject,
    required this.topic,
    required this.level,
    required this.conceptTitle,
    required this.responseExcerpt,
    required this.language,
    required this.onRemediateGaps,
  });

  @override
  State<ExamQuestionsPopup> createState() => _ExamQuestionsPopupState();
}

class _ExamQuestionsPopupState extends State<ExamQuestionsPopup> {
  final SyllabusService _service = SyllabusService();
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _pack;
  bool _showTheoryTab = false;
  bool _studyGuideMode = false;
  bool _submitted = false;
  bool _savingFlashcards = false;
  bool _savedFlashcards = false;
  final Map<String, int> _answers = {};

  @override
  void initState() {
    super.initState();
    _loadQuestions(forceRegenerate: false);
  }

  Future<void> _loadQuestions({required bool forceRegenerate}) async {
    setState(() {
      _loading = true;
      _error = null;
      _submitted = false;
      _studyGuideMode = false;
      _savedFlashcards = false;
      _showTheoryTab = false;
      _answers.clear();
    });
    try {
      final res = await _service.generateResponseExamQuestions(
        sessionId: widget.sessionId,
        messageId: widget.messageId,
        subject: widget.subject,
        topic: widget.topic,
        level: widget.level,
        conceptTitle: widget.conceptTitle,
        responseExcerpt: widget.responseExcerpt,
        language: widget.language,
        forceRegenerate: forceRegenerate,
      );
      if (!mounted) return;
      setState(() {
        _pack = res['pack'] is Map ? Map<String, dynamic>.from(res['pack'] as Map) : null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<Map<String, dynamic>> get _questions {
    final raw = (_pack?['questions'] as List<dynamic>?) ?? const [];
    return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  Map<String, dynamic>? get _theoryPreview {
    final tp = _pack?['theoryPreview'];
    return tp is Map ? Map<String, dynamic>.from(tp) : null;
  }

  Future<void> _submitAnswers() async {
    setState(() => _submitted = true);
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || _questions.isEmpty) return;

    final qs = _questions;
    final correct = qs.where((q) => _answers[q['id']?.toString()] == (q['correctIndex'] as num?)?.toInt()).length;
    final pct = ((correct / qs.length) * 100).round();
    final directQs = qs.where((q) => q['questionType'] == 'direct').toList();
    final appliedQs = qs.where((q) => q['questionType'] != 'direct').toList();
    final directRight = directQs
        .where((q) => _answers[q['id']?.toString()] == (q['correctIndex'] as num?)?.toInt())
        .length;
    final appliedRight = appliedQs
        .where((q) => _answers[q['id']?.toString()] == (q['correctIndex'] as num?)?.toInt())
        .length;
    final missedDirect = directQs.length - directRight > 0;
    final missedApplied = appliedQs.length - appliedRight > 0;
    final gapType = !missedDirect && !missedApplied
        ? 'none'
        : missedDirect && missedApplied
            ? 'both'
            : missedDirect
                ? 'conceptual'
                : 'application';

    final missedConcepts = qs
        .where((q) => _answers[q['id']?.toString()] != (q['correctIndex'] as num?)?.toInt())
        .map((q) => (q['conceptTag'] ?? widget.conceptTitle).toString())
        .toSet()
        .toList();

    final focusLabel = (_pack?['focusLabel'] ?? widget.conceptTitle).toString();
    final docId = '${widget.subject}_$focusLabel'
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '_')
        .replaceAll(RegExp(r'^_+|_+$'), '');

    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('weakness_progress')
          .doc(docId.isEmpty ? 'gap_${DateTime.now().millisecondsSinceEpoch}' : docId)
          .set({
        'subject': widget.subject,
        'topic': widget.topic,
        'focusLabel': focusLabel,
        'scorePercent': pct,
        'passed': pct >= 75,
        'status': pct >= 75 ? 'mastered' : 'needs_boost',
        'gapType': gapType,
        'directCorrect': directRight,
        'directTotal': directQs.length,
        'appliedCorrect': appliedRight,
        'appliedTotal': appliedQs.length,
        'missedConcepts': missedConcepts,
        'source': 'tutor_exam_questions',
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    } catch (_) {}
  }

  Future<void> _saveMissedToFlashcards(List<Map<String, dynamic>> missedQs) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || missedQs.isEmpty || _savingFlashcards) return;
    setState(() => _savingFlashcards = true);
    try {
      final deckId = 'tutor_exam_${widget.sessionId}'.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
      final ref = FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .collection('flashcards')
          .doc(deckId);
      final snap = await ref.get();
      final existing = snap.exists && snap.data()?['cards'] is List
          ? List<Map<String, dynamic>>.from(
              (snap.data()!['cards'] as List)
                  .whereType<Map>()
                  .map((m) => Map<String, dynamic>.from(m)),
            )
          : <Map<String, dynamic>>[];

      final newCards = missedQs.map((q) {
        final opts = ((q['options'] as List?) ?? const []).map((o) => o.toString()).toList();
        final cIdx = (q['correctIndex'] as num?)?.toInt() ?? 0;
        final correctOpt = cIdx >= 0 && cIdx < opts.length ? opts[cIdx] : '';
        final trap = (q['examinerTrap'] ?? '').toString();
        return <String, dynamic>{
          'front': '[${q['sourceTag'] ?? 'Exam'}] ${q['question'] ?? ''}',
          'back': '**Correct Answer:** $correctOpt\n\n${q['explanation'] ?? ''}'
              '${trap.isNotEmpty ? '\n\n**Examiner Trap:** $trap' : ''}',
          'conceptTag': (q['conceptTag'] ?? widget.conceptTitle).toString(),
          'intervalDays': 1,
        };
      }).toList();

      await ref.set({
        'syllabusId': 'tutor_session_${widget.sessionId}',
        'subject': widget.subject,
        'topicId': widget.sessionId,
        'topicTitle': '${widget.conceptTitle} (Exam Traps)',
        'cards': [...existing, ...newCards],
        'nextReviewAt': DateTime.now().toIso8601String(),
        'source': 'exam_questions_popup',
        'updatedAt': FieldValue.serverTimestamp(),
        'createdAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      if (mounted) setState(() => _savedFlashcards = true);
    } finally {
      if (mounted) setState(() => _savingFlashcards = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final qs = _questions;
    final tp = _theoryPreview;
    final missedQs = _submitted
        ? qs.where((q) => _answers[q['id']?.toString()] != (q['correctIndex'] as num?)?.toInt()).toList()
        : <Map<String, dynamic>>[];
    final correctCount = qs.length - missedQs.length;
    final pct = qs.isNotEmpty ? ((correctCount / qs.length) * 100).round() : 0;

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.88,
      maxChildSize: 0.95,
      builder: (_, scrollCtrl) {
        return Column(
          children: [
            // Header
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 8, 8),
              child: Row(
                children: [
                  const Icon(Icons.school_rounded, color: Color(0xFF7C3AED), size: 22),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Exam Practice: ${_pack?['focusLabel'] ?? widget.conceptTitle}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          '${_pack?['examStandard'] ?? widget.level} · Direct & Applied Questions',
                          style: const TextStyle(fontSize: 12, color: Colors.grey),
                        ),
                      ],
                    ),
                  ),
                  if (!_loading && _pack != null)
                    IconButton(
                      icon: const Icon(Icons.refresh_rounded, size: 20),
                      tooltip: 'Generate New Set',
                      onPressed: () => _loadQuestions(forceRegenerate: true),
                    ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
            ),
            if (!_loading && _pack != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                child: Row(
                  children: [
                    ChoiceChip(
                      label: Text('Objective (${qs.length})', style: const TextStyle(fontSize: 11.5)),
                      selected: !_showTheoryTab,
                      onSelected: (_) => setState(() => _showTheoryTab = false),
                    ),
                    const SizedBox(width: 8),
                    if (tp != null)
                      ChoiceChip(
                        label: const Text('Theory Scheme', style: TextStyle(fontSize: 11.5)),
                        selected: _showTheoryTab,
                        onSelected: (_) => setState(() => _showTheoryTab = true),
                      ),
                    const Spacer(),
                    if (!_showTheoryTab && !_submitted)
                      TextButton.icon(
                        onPressed: () => setState(() => _studyGuideMode = !_studyGuideMode),
                        icon: const Icon(Icons.visibility_outlined, size: 16),
                        label: Text(
                          _studyGuideMode ? 'Hide Guide' : 'Peek Guide',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                  ],
                ),
              ),
            const Divider(height: 1),
            Expanded(
              child: _loading
                  ? const Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          CircularProgressIndicator(),
                          SizedBox(height: 12),
                          Text('Building Direct & Applied exam questions...'),
                        ],
                      ),
                    )
                  : _error != null
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(_error!, textAlign: TextAlign.center),
                                const SizedBox(height: 10),
                                ElevatedButton(
                                  onPressed: () => _loadQuestions(forceRegenerate: true),
                                  child: const Text('Retry'),
                                ),
                              ],
                            ),
                          ),
                        )
                      : _showTheoryTab && tp != null
                          ? ListView(
                              controller: scrollCtrl,
                              padding: const EdgeInsets.all(16),
                              children: [
                                Text(
                                  (tp['examBoard'] ?? 'Theory Question').toString(),
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: Color(0xFF0A66C2),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                MathMarkdownBody(data: (tp['question'] ?? '').toString()),
                                const SizedBox(height: 14),
                                const Text(
                                  'MARKING SCHEME',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: Color(0xFF059669),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                for (final pt in ((tp['markingScheme'] as List?) ?? const []))
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 6),
                                    child: Text('• $pt', style: const TextStyle(fontSize: 12.5)),
                                  ),
                                if ((tp['examinerTip'] ?? '').toString().isNotEmpty) ...[
                                  const SizedBox(height: 10),
                                  Container(
                                    padding: const EdgeInsets.all(10),
                                    decoration: BoxDecoration(
                                      color: Color(0xFF005A9C).withAlpha(30),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      'Examiner Tip: ${tp['examinerTip']}',
                                      style: const TextStyle(fontSize: 12),
                                    ),
                                  ),
                                ],
                              ],
                            )
                          : ListView(
                              controller: scrollCtrl,
                              padding: const EdgeInsets.all(16),
                              children: [
                                if (_submitted)
                                  Container(
                                    margin: const EdgeInsets.only(bottom: 14),
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: (pct >= 75 ? Colors.green : Color(0xFF005A9C)).withAlpha(25),
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(
                                        color: (pct >= 75 ? Colors.green : Color(0xFF005A9C))
                                            .withAlpha(110),
                                      ),
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          pct >= 75
                                              ? 'Concept Verified! Score: $correctCount/${qs.length} ($pct%)'
                                              : 'Learning Gap Spotted · Score: $correctCount/${qs.length} ($pct%)',
                                          style: const TextStyle(
                                            fontSize: 13.5,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                        if (missedQs.isNotEmpty) ...[
                                          const SizedBox(height: 8),
                                          Wrap(
                                            spacing: 8,
                                            runSpacing: 8,
                                            children: [
                                              ElevatedButton.icon(
                                                onPressed: () {
                                                  final items = missedQs.map((q) {
                                                    final opts = ((q['options'] as List?) ?? const [])
                                                        .map((o) => o.toString())
                                                        .toList();
                                                    final pickedIdx = _answers[q['id']?.toString()];
                                                    final cIdx = (q['correctIndex'] as num?)?.toInt() ?? 0;
                                                    return <String, dynamic>{
                                                      'question': (q['question'] ?? '').toString(),
                                                      'chosenOption': (pickedIdx != null &&
                                                              pickedIdx >= 0 &&
                                                              pickedIdx < opts.length)
                                                          ? opts[pickedIdx]
                                                          : 'Skipped',
                                                      'correctOption':
                                                          (cIdx >= 0 && cIdx < opts.length)
                                                              ? opts[cIdx]
                                                              : '',
                                                      'conceptTag': (q['conceptTag'] ?? '').toString(),
                                                      'questionType':
                                                          (q['questionType'] ?? 'applied').toString(),
                                                      'examinerTrap':
                                                          (q['examinerTrap'] ?? '').toString(),
                                                    };
                                                  }).toList();
                                                  Navigator.pop(context);
                                                  widget.onRemediateGaps(items);
                                                },
                                                icon: const Icon(Icons.menu_book_rounded, size: 16),
                                                label: const Text(
                                                  'Re-Explain Missed Parts',
                                                  style: TextStyle(fontSize: 12),
                                                ),
                                              ),
                                              OutlinedButton.icon(
                                                onPressed: _savingFlashcards || _savedFlashcards
                                                    ? null
                                                    : () => _saveMissedToFlashcards(missedQs),
                                                icon: const Icon(Icons.bookmark_add_outlined, size: 16),
                                                label: Text(
                                                  _savedFlashcards
                                                      ? 'Saved to Flashcards ✓'
                                                      : 'Save Missed to Flashcards',
                                                  style: const TextStyle(fontSize: 12),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                for (int i = 0; i < qs.length; i++) _buildQuestionCard(qs[i], i),
                              ],
                            ),
            ),
            if (!_loading && _pack != null && !_showTheoryTab && !_submitted && !_studyGuideMode)
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: _answers.length < qs.length ? null : _submitAnswers,
                      child: Text(
                        'Check Answers & Diagnose Gaps (${_answers.length}/${qs.length})',
                      ),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _buildQuestionCard(Map<String, dynamic> q, int idx) {
    final qId = q['id']?.toString() ?? 'q_$idx';
    final opts = ((q['options'] as List?) ?? const []).map((o) => o.toString()).toList();
    final correctIdx = (q['correctIndex'] as num?)?.toInt() ?? 0;
    final picked = _answers[qId];
    final reveal = _submitted || _studyGuideMode;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                Text(
                  'Q${idx + 1} · ${q['sourceTag'] ?? 'Exam'}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF0A66C2),
                  ),
                ),
                Text(
                  q['questionType'] == 'direct' ? '• DIRECT' : '• APPLIED',
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF7C3AED),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            MathMarkdownBody(data: (q['question'] ?? '').toString()),
            const SizedBox(height: 8),
            for (int oIdx = 0; oIdx < opts.length; oIdx++)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: InkWell(
                  onTap: reveal ? null : () => setState(() => _answers[qId] = oIdx),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(8),
                      color: reveal
                          ? (oIdx == correctIdx
                              ? Colors.green.withAlpha(35)
                              : (_submitted && picked == oIdx
                                  ? Colors.red.withAlpha(35)
                                  : null))
                          : (picked == oIdx ? const Color(0xFF0A66C2).withAlpha(28) : null),
                      border: Border.all(
                        color: reveal && oIdx == correctIdx
                            ? Colors.green
                            : (picked == oIdx
                                ? const Color(0xFF0A66C2)
                                : Colors.grey.withAlpha(90)),
                      ),
                    ),
                    child: Text(
                      '${String.fromCharCode(65 + oIdx)}. ${opts[oIdx]}',
                      style: const TextStyle(fontSize: 12.5),
                    ),
                  ),
                ),
              ),
            if (reveal) ...[
              const SizedBox(height: 6),
              Text(
                'Explanation: ${q['explanation'] ?? ''}',
                style: const TextStyle(fontSize: 11.5),
              ),
              if ((q['examinerTrap'] ?? '').toString().isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'Examiner Trap: ${q['examinerTrap']}',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF005A9C),
                  ),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}
