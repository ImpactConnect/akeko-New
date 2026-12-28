import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';

/// Akeko+ Flutter Admin — Exam Prep AI & Grading Config + RAG Vector Studio
/// Tab 4 & Tab 5 inside `ExamPrepDashboard`.

class ExamPrepAiConfigTab extends StatefulWidget {
  const ExamPrepAiConfigTab({super.key});

  @override
  State<ExamPrepAiConfigTab> createState() => _ExamPrepAiConfigTabState();
}

class _ExamPrepAiConfigTabState extends State<ExamPrepAiConfigTab> {
  static const Color _navy = Color(0xFF1E293B);

  static const Map<String, (String title, List<String> vars, String fallback)>
      _examPromptCatalog = {
    'question_hint': (
      'Socratic Question Hint (No Spoiler)',
      ['{{examType}}', '{{subject}}', '{{topic}}', '{{question}}', '{{options}}'],
      '''You are Akeko+ Exam Coach giving a Socratic HINT for a {{examType}} {{subject}} ({{topic}}) question.
Question: {{question}}
Options:
{{options}}

STRICT RULES:
1. NEVER reveal the correct option letter or spoil the final answer.
2. Provide 2 concise bullets (under 90 words total):
   - **Key Clue / Formula:** Remind the student of the core rule or formula needed.
   - **Elimination Tip:** Point out a common trap to avoid.
3. Use KaTeX (\$...\$) for any math formulas.'''
    ),
    'explain_like_10': (
      'Explain Like I\'m 10 (CBT Assistant)',
      ['{{subject}}', '{{topic}}', '{{question}}', '{{answerContext}}'],
      '''You are Akeko+ explaining a tricky {{subject}} ({{topic}}) exam question as simply as possible — like explaining to a bright 10-year-old with a relatable Nigerian everyday analogy.
Question: {{question}}
{{answerContext}}

FORMAT:
- **In Plain Words:** 2 simple sentences on what the question really asks.
- **Everyday Analogy:** 1 memorable real-life comparison.
- **Key Takeaway:** 1 short exam-hall rule they will never forget.'''
    ),
    'theory_grading': (
      'Theory Exam Chief Examiner Grading',
      ['{{examType}}', '{{subject}}', '{{answers}}'],
      '''You are an expert {{examType}} {{subject}} chief examiner grading student theory answers accurately.
Rules:
1. Unanswered sub-questions score 0.
2. Verify factual accuracy for every answered sub-question; award marks strictly for correct academic points.
3. For weaknesses, output concise TOPIC NAMES (e.g., "Electrolysis", not full question text).
4. Return strictly valid JSON matching the required grading schema.

{{answers}}'''
    ),
    'session_analysis': (
      'Post-Exam Performance Diagnosis',
      ['{{examType}}', '{{subject}}', '{{scoreSummary}}', '{{topicBreakdown}}', '{{missedSamples}}'],
      '''You are Akeko+ Chief Exam Coach diagnosing a student's completed {{examType}} {{subject}} test.
Score: {{scoreSummary}}
Topic Breakdown: {{topicBreakdown}}
Sample Missed Questions:
{{missedSamples}}

Return EXCLUSIVELY valid JSON:
{
  "headline": "Short 6-10 word encouraging diagnostic headline",
  "summary": "2 concise sentences summarizing performance and #1 error pattern.",
  "strengths": ["Up to 3 strength topics"],
  "weaknesses": ["Up to 4 weak sub-topics"],
  "recommendations": ["3 actionable next steps"],
  "topWeakTopic": "Most urgent topic to drill next or null"
}'''
    ),
    'pdf_question_extractor': (
      'Bulk PDF Past-Question Extractor',
      ['{{examType}}', '{{subject}}', '{{yearContext}}', '{{questionType}}'],
      '''You are an expert academic exam question extractor for {{examType}} ({{subject}}).
Context:
- Year: {{yearContext}}
- Question Type: {{questionType}}

Rules:
1. Extract every question accurately into a JSON array.
2. Preserve full comprehension passages in "passage" with a shared "passage_id".
3. For MCQs, extract options A–D and the correct_answer letter if identifiable; for Theory, set options to [].
4. Flag diagram references with "has_diagram": true and "diagram_description".
5. Output STRICTLY a valid JSON array only.'''
    ),
    'topic_detection': (
      'Automatic Question Topic Tagger',
      ['{{subject}}', '{{question}}'],
      '''Identify the concise syllabus topic name (2–5 words, e.g., "Quadratic Equations", "Cell Division") tested by this {{subject}} question:
{{question}}
Return ONLY the topic name.'''
    ),
    'custom_exam_generator': (
      'Custom AI Mock Exam Generator',
      ['{{examType}}', '{{subject}}'],
      '''You are an official {{examType}} examiner creating high-quality, unambiguous practice questions for {{subject}} matched strictly to the requested topics, difficulty, and JSON schema.'''
    ),
  };

  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseFunctions _functions = FirebaseFunctions.instance;

  bool _loading = true;
  bool _saving = false;

  // Primary & Fallback LLM
  String _providerId = 'google';
  String _fallbackProvider = 'openai';
  bool _autoFailover = true;
  final _modelCtrl = TextEditingController(text: 'gemini-2.5-flash');
  final _maxTokensCtrl = TextEditingController(text: '2800');
  double _temperature = 0.4;

  // Dedicated PDF Extraction Model
  String _pdfProvider = 'google';
  final _pdfModelCtrl = TextEditingController(text: 'gemini-2.5-flash');

  // Grading & CBT switches
  String _theoryStrictness = 'standard'; // 'lenient' | 'standard' | 'strict'
  bool _enableHints = true;
  bool _enableEli10 = true;
  bool _enableDiagnosis = true;
  bool _enableCustomMock = true;

  // Exam Credit Costs
  final _hintCreditCtrl = TextEditingController(text: '1');
  final _evalCreditCtrl = TextEditingController(text: '1');
  final _teachCreditCtrl = TextEditingController(text: '1');
  final _analyzeCreditCtrl = TextEditingController(text: '2');
  final _theoryCreditCtrl = TextEditingController(text: '3');

  // Prompts
  String _selectedPromptId = 'question_hint';
  final Map<String, TextEditingController> _promptCtrls = {};

  @override
  void initState() {
    super.initState();
    for (final entry in _examPromptCatalog.entries) {
      _promptCtrls[entry.key] = TextEditingController(text: entry.value.$3);
    }
    _loadConfig();
  }

  @override
  void dispose() {
    _modelCtrl.dispose();
    _maxTokensCtrl.dispose();
    _pdfModelCtrl.dispose();
    _hintCreditCtrl.dispose();
    _evalCreditCtrl.dispose();
    _teachCreditCtrl.dispose();
    _analyzeCreditCtrl.dispose();
    _theoryCreditCtrl.dispose();
    for (final c in _promptCtrls.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _loadConfig() async {
    setState(() => _loading = true);
    try {
      bool loadedViaCallable = false;
      try {
        final callable = _functions.httpsCallable('manageAiPlatformConfig');
        final res = await callable.call({'action': 'getPlatformAiConfig'});
        final data = Map<String, dynamic>.from(res.data as Map);
        if (data['ok'] == true) {
          final cfg = Map<String, dynamic>.from((data['examConfig'] as Map?) ?? {});
          _applyExamConfig(cfg);

          final prompts = Map<String, dynamic>.from((data['examPrompts'] as Map?) ?? {});
          for (final entry in _examPromptCatalog.entries) {
            final val = prompts[entry.key]?.toString().trim() ?? '';
            if (val.isNotEmpty) _promptCtrls[entry.key]!.text = val;
          }

          final credits = Map<String, dynamic>.from((data['creditCosts'] as Map?) ?? {});
          _applyCredits(credits);
          loadedViaCallable = true;
        }
      } catch (e) {
        debugPrint('[ExamPrepAI] Callable fallback to Firestore: $e');
      }

      if (!loadedViaCallable) {
        final cfgSnap = await _db.doc('exam_prep/config').get();
        final setSnap = await _db.doc('exam_prep/ai_settings').get();
        final merged = <String, dynamic>{
          ...(setSnap.data() ?? {}),
          ...(cfgSnap.data() ?? {}),
        };
        if (merged.isNotEmpty) _applyExamConfig(merged);

        final credSnap = await _db.doc('app_config/credit_costs').get();
        if (credSnap.exists) _applyCredits(credSnap.data() ?? {});

        for (final pid in _examPromptCatalog.keys) {
          final pSnap = await _db.doc('exam_prep/system_prompts/items/$pid').get();
          if (pSnap.exists) {
            final txt =
                (pSnap.data()?['template'] ?? pSnap.data()?['content'])?.toString() ?? '';
            if (txt.trim().isNotEmpty) _promptCtrls[pid]!.text = txt.trim();
          }
        }
      }
    } catch (e) {
      _showSnack('Failed to load Exam Prep AI settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _applyExamConfig(Map<String, dynamic> cfg) {
    final rawProv = (cfg['providerId'] ?? cfg['active_provider'] ?? 'google')
        .toString()
        .toLowerCase();
    _providerId = rawProv == 'gemini' ? 'google' : rawProv;
    final rawFb = (cfg['fallbackProvider'] ?? cfg['fallback_provider'] ?? 'openai')
        .toString()
        .toLowerCase();
    _fallbackProvider = rawFb == 'gemini' ? 'google' : rawFb;
    _autoFailover =
        (cfg['autoFailover'] as bool?) ?? (cfg['auto_failover'] as bool?) ?? true;
    _modelCtrl.text = (cfg['model']?.toString().trim().isNotEmpty ?? false)
        ? cfg['model'].toString().trim()
        : (_providerId == 'google' ? 'gemini-2.5-flash' : 'gpt-4o-mini');
    _temperature = ((cfg['temperature'] as num?)?.toDouble() ?? 0.4).clamp(0.0, 1.0);
    _maxTokensCtrl.text =
        ((cfg['maxTokens'] ?? cfg['max_tokens'] ?? 2800) as num).toInt().toString();

    final rawPdfProv =
        (cfg['pdfExtractionProvider'] ?? cfg['pdf_extraction_provider'] ?? _providerId)
            .toString()
            .toLowerCase();
    _pdfProvider = rawPdfProv == 'gemini' ? 'google' : rawPdfProv;
    _pdfModelCtrl.text =
        (cfg['pdfExtractionModel'] ?? cfg['pdf_extraction_model'] ?? 'gemini-2.5-flash')
            .toString()
            .trim();

    final strict =
        (cfg['theoryGradingStrictness'] ?? cfg['theory_grading_strictness'] ?? 'standard')
            .toString();
    _theoryStrictness =
        ['lenient', 'standard', 'strict'].contains(strict) ? strict : 'standard';

    _enableHints =
        (cfg['enableHints'] as bool?) ?? (cfg['enable_hints'] as bool?) ?? true;
    _enableEli10 =
        (cfg['enableEli10'] as bool?) ?? (cfg['enable_eli10'] as bool?) ?? true;
    _enableDiagnosis =
        (cfg['enableDiagnosis'] as bool?) ?? (cfg['enable_diagnosis'] as bool?) ?? true;
    _enableCustomMock = (cfg['enableCustomMock'] as bool?) ??
        (cfg['enable_custom_mock'] as bool?) ??
        true;
  }

  void _applyCredits(Map<String, dynamic> c) {
    _hintCreditCtrl.text = (c['exam_hint'] ?? 1).toString();
    _evalCreditCtrl.text = (c['exam_evaluate'] ?? 1).toString();
    _teachCreditCtrl.text = (c['exam_teach'] ?? 1).toString();
    _analyzeCreditCtrl.text = (c['exam_analyze_results'] ?? 2).toString();
    _theoryCreditCtrl.text = (c['theory_evaluate'] ?? 3).toString();
  }

  Future<void> _saveConfig() async {
    setState(() => _saving = true);
    try {
      final configMap = {
        'providerId': _providerId,
        'fallbackProvider': _fallbackProvider,
        'autoFailover': _autoFailover,
        'model': _modelCtrl.text.trim(),
        'temperature': _temperature,
        'maxTokens': int.tryParse(_maxTokensCtrl.text.trim()) ?? 2800,
        'pdfExtractionProvider': _pdfProvider,
        'pdfExtractionModel': _pdfModelCtrl.text.trim(),
        'theoryGradingStrictness': _theoryStrictness,
        'enableHints': _enableHints,
        'enableEli10': _enableEli10,
        'enableDiagnosis': _enableDiagnosis,
        'enableCustomMock': _enableCustomMock,
      };

      final promptsMap = <String, String>{
        for (final entry in _promptCtrls.entries) entry.key: entry.value.text.trim(),
      };

      final creditsMap = {
        'exam_hint': int.tryParse(_hintCreditCtrl.text.trim()) ?? 1,
        'exam_evaluate': int.tryParse(_evalCreditCtrl.text.trim()) ?? 1,
        'exam_teach': int.tryParse(_teachCreditCtrl.text.trim()) ?? 1,
        'exam_analyze_results': int.tryParse(_analyzeCreditCtrl.text.trim()) ?? 2,
        'theory_evaluate': int.tryParse(_theoryCreditCtrl.text.trim()) ?? 3,
      };

      bool savedViaCallable = false;
      try {
        final callable = _functions.httpsCallable('manageAiPlatformConfig');
        await callable.call({
          'action': 'saveExamPrepAiConfig',
          'config': configMap,
          'prompts': promptsMap,
          'creditCosts': creditsMap,
        });
        savedViaCallable = true;
      } catch (e) {
        debugPrint('[ExamPrepAI] Callable save fallback: $e');
      }

      if (!savedViaCallable) {
        final batch = _db.batch();
        batch.set(
          _db.doc('exam_prep/config'),
          {
            'active_provider': _providerId,
            'fallback_provider': _fallbackProvider,
            'model': configMap['model'],
            'pdf_extraction_provider': _pdfProvider,
            'pdf_extraction_model': configMap['pdfExtractionModel'],
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('exam_prep/ai_settings'),
          {
            'auto_failover': _autoFailover,
            'temperature': _temperature,
            'max_tokens': configMap['maxTokens'],
            'pdf_extraction_provider': _pdfProvider,
            'pdf_extraction_model': configMap['pdfExtractionModel'],
            'theory_grading_strictness': _theoryStrictness,
            'enable_hints': _enableHints,
            'enable_eli10': _enableEli10,
            'enable_diagnosis': _enableDiagnosis,
            'enable_custom_mock': _enableCustomMock,
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('exam_prep/ai_providers/items/$_providerId'),
          {
            'id': _providerId,
            'provider': _providerId,
            'model': configMap['model'],
            'temperature': _temperature,
            'maxTokens': configMap['maxTokens'],
            'apiKey': 'ENV_VAR_REFERENCE',
            'api_key': 'ENV_VAR_REFERENCE',
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('exam_prep/public_status'),
          {
            'enable_hints': _enableHints,
            'enable_eli10': _enableEli10,
            'enable_diagnosis': _enableDiagnosis,
            'enable_custom_mock': _enableCustomMock,
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
        for (final entry in promptsMap.entries) {
          batch.set(
            _db.doc('exam_prep/system_prompts/items/${entry.key}'),
            {
              'id': entry.key,
              'template': entry.value,
              'content': entry.value,
              'updatedAt': FieldValue.serverTimestamp(),
            },
            SetOptions(merge: true),
          );
        }
        batch.set(
          _db.doc('app_config/credit_costs'),
          {...creditsMap, 'updated_at': FieldValue.serverTimestamp()},
          SetOptions(merge: true),
        );
        await batch.commit();
      }

      _showSnack(
        'Exam Prep AI saved (CBT: ${_providerId.toUpperCase()}/${_modelCtrl.text.trim()} · PDF: ${_pdfProvider.toUpperCase()}/${_pdfModelCtrl.text.trim()})',
      );
    } catch (e) {
      _showSnack('Failed to save Exam Prep AI settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _selectProvider(String id) {
    setState(() {
      _providerId = id;
      if (id == 'google') {
        _modelCtrl.text = 'gemini-2.5-flash';
        _fallbackProvider = 'openai';
      } else if (id == 'openai') {
        _modelCtrl.text = 'gpt-4o-mini';
        _fallbackProvider = 'google';
      } else if (id == 'deepseek') {
        _modelCtrl.text = 'deepseek-chat';
        _fallbackProvider = 'google';
      } else if (id == 'natlas') {
        _modelCtrl.text = 'n-atlas-8b-instruct';
        _fallbackProvider = 'google';
      }
    });
  }

  void _showSnack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : Colors.green.shade700,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final promptMeta = _examPromptCatalog[_selectedPromptId]!;
    final promptCtrl = _promptCtrls[_selectedPromptId]!;

    return Column(
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '1. Student CBT Assistant & Theory Grading AI Engine',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    _providerCard('google', 'Google Gemini', 'gemini-2.5-flash · Fast & Cost-Effective', Colors.blue),
                    _providerCard('openai', 'OpenAI', 'gpt-4o-mini / gpt-4o', Colors.teal),
                    _providerCard('deepseek', 'DeepSeek', 'deepseek-chat · STEM Precision', Colors.deepPurple),
                    _providerCard('natlas', 'N-ATLAS', 'n-atlas-8b · Nigerian Analogy Mode', const Color(0xFF008751)),
                  ],
                ),
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.grey.shade300),
                  ),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          Expanded(
                            flex: 2,
                            child: TextField(
                              controller: _modelCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Exam Assistant Model',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: TextField(
                              controller: _maxTokensCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'Max Tokens',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              key: ValueKey('exam_fb_$_fallbackProvider'),
                              initialValue: _fallbackProvider,
                              decoration: const InputDecoration(
                                labelText: 'Fallback Provider',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                              items: const [
                                DropdownMenuItem(value: 'google', child: Text('Google Gemini')),
                                DropdownMenuItem(value: 'openai', child: Text('OpenAI')),
                                DropdownMenuItem(value: 'deepseek', child: Text('DeepSeek')),
                              ],
                              onChanged: (v) {
                                if (v != null) setState(() => _fallbackProvider = v);
                              },
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              key: ValueKey('strict_$_theoryStrictness'),
                              initialValue: _theoryStrictness,
                              decoration: const InputDecoration(
                                labelText: 'Theory Grading Strictness',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                              items: const [
                                DropdownMenuItem(value: 'lenient', child: Text('Lenient (Partial Marks)')),
                                DropdownMenuItem(value: 'standard', child: Text('Standard WAEC/NECO')),
                                DropdownMenuItem(value: 'strict', child: Text('Strict Marking Scheme')),
                              ],
                              onChanged: (v) {
                                if (v != null) setState(() => _theoryStrictness = v);
                              },
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Text('Temperature: ${_temperature.toStringAsFixed(2)}',
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12.5)),
                          Expanded(
                            child: Slider(
                              value: _temperature,
                              min: 0.0,
                              max: 1.0,
                              divisions: 20,
                              onChanged: (v) => setState(() => _temperature = v),
                            ),
                          ),
                          const Text('Auto-Failover', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                          Switch(
                            value: _autoFailover,
                            onChanged: (v) => setState(() => _autoFailover = v),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                const Text(
                  '2. Dedicated Bulk PDF Past-Question Extraction Engine (ingestExamPdf)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.grey.shade300),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          key: ValueKey('pdf_prov_$_pdfProvider'),
                          initialValue: _pdfProvider,
                          decoration: const InputDecoration(
                            labelText: 'PDF Extraction Provider',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(value: 'google', child: Text('Google Gemini (Large Context)')),
                            DropdownMenuItem(value: 'openai', child: Text('OpenAI')),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setState(() {
                                _pdfProvider = v;
                                _pdfModelCtrl.text = v == 'google' ? 'gemini-2.5-flash' : 'gpt-4o-mini';
                              });
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        flex: 2,
                        child: TextField(
                          controller: _pdfModelCtrl,
                          decoration: const InputDecoration(
                            labelText: 'PDF Extraction Model (e.g. gemini-2.5-flash or gpt-4o)',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                const Text(
                  '3. CBT AI Assistant Switches & Credit Pricing',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
                ),
                const SizedBox(height: 10),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Card(
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(color: Colors.grey.shade300),
                        ),
                        child: Column(
                          children: [
                            SwitchListTile(
                              dense: true,
                              title: const Text('Socratic Question Hints', style: TextStyle(fontWeight: FontWeight.w600)),
                              value: _enableHints,
                              onChanged: (v) => setState(() => _enableHints = v),
                            ),
                            const Divider(height: 1),
                            SwitchListTile(
                              dense: true,
                              title: const Text('Explain Like I\'m 10 (ELI10)', style: TextStyle(fontWeight: FontWeight.w600)),
                              value: _enableEli10,
                              onChanged: (v) => setState(() => _enableEli10 = v),
                            ),
                            const Divider(height: 1),
                            SwitchListTile(
                              dense: true,
                              title: const Text('Post-Exam Performance Diagnosis', style: TextStyle(fontWeight: FontWeight.w600)),
                              value: _enableDiagnosis,
                              onChanged: (v) => setState(() => _enableDiagnosis = v),
                            ),
                            const Divider(height: 1),
                            SwitchListTile(
                              dense: true,
                              title: const Text('Custom AI Mock Exam Generator', style: TextStyle(fontWeight: FontWeight.w600)),
                              value: _enableCustomMock,
                              onChanged: (v) => setState(() => _enableCustomMock = v),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.grey.shade300),
                        ),
                        child: Wrap(
                          spacing: 12,
                          runSpacing: 12,
                          children: [
                            _creditInput('Hint (exam_hint)', _hintCreditCtrl),
                            _creditInput('Answer Check (exam_evaluate)', _evalCreditCtrl),
                            _creditInput('ELI10 / Teach (exam_teach)', _teachCreditCtrl),
                            _creditInput('Session Diagnosis (exam_analyze_results)', _analyzeCreditCtrl),
                            _creditInput('Theory Exam Grading (theory_evaluate)', _theoryCreditCtrl),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 24),

                const Text(
                  '4. Exam Prep System Prompts Studio (exam_prep/system_prompts)',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        key: ValueKey('ep_prompt_$_selectedPromptId'),
                        initialValue: _selectedPromptId,
                        decoration: const InputDecoration(
                          labelText: 'Select Exam Prep Prompt Template',
                          border: OutlineInputBorder(),
                          filled: true,
                          fillColor: Colors.white,
                          isDense: true,
                        ),
                        items: _examPromptCatalog.entries
                            .map((e) => DropdownMenuItem(
                                  value: e.key,
                                  child: Text('${e.value.$1}  (${e.key})'),
                                ))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _selectedPromptId = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    OutlinedButton.icon(
                      onPressed: () => setState(() => promptCtrl.text = promptMeta.$3),
                      icon: const Icon(Icons.restore, size: 16),
                      label: const Text('Reset Prompt'),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  children: promptMeta.$2
                      .map((v) => Chip(
                            label: Text(v, style: const TextStyle(fontFamily: 'monospace', fontSize: 11)),
                            visualDensity: VisualDensity.compact,
                          ))
                      .toList(),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: promptCtrl,
                  maxLines: 12,
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 12.5, height: 1.45),
                  decoration: const InputDecoration(
                    border: OutlineInputBorder(),
                    filled: true,
                    fillColor: Color(0xFFF8FAFC),
                  ),
                ),
              ],
            ),
          ),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: Colors.grey.shade200)),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              TextButton(onPressed: _loadConfig, child: const Text('Reload')),
              const SizedBox(width: 12),
              ElevatedButton.icon(
                onPressed: _saving ? null : _saveConfig,
                icon: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.save, size: 18),
                label: Text(_saving ? 'Saving...' : 'Save Exam Prep AI Config'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: _navy,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _providerCard(String id, String name, String sub, Color color) {
    final selected = _providerId == id;
    return InkWell(
      onTap: () => _selectProvider(id),
      borderRadius: BorderRadius.circular(10),
      child: Container(
        width: 220,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? color.withValues(alpha: 0.08) : Colors.white,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: selected ? color : Colors.grey.shade300,
            width: selected ? 2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    name,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: selected ? color : _navy,
                    ),
                  ),
                ),
                if (selected) Icon(Icons.check_circle, color: color, size: 18),
              ],
            ),
            const SizedBox(height: 4),
            Text(sub, style: TextStyle(fontSize: 11.5, color: Colors.grey.shade700)),
          ],
        ),
      ),
    );
  }

  Widget _creditInput(String label, TextEditingController ctrl) {
    return SizedBox(
      width: 205,
      child: TextField(
        controller: ctrl,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: label,
          suffixText: 'cr',
          border: const OutlineInputBorder(),
          isDense: true,
        ),
      ),
    );
  }
}

// =============================================================================
// TAB 5: RAG VECTOR SEARCH, BACKFILL & EXAM AI DIAGNOSTICS
// =============================================================================

class ExamPrepRagDiagnosticsTab extends StatefulWidget {
  const ExamPrepRagDiagnosticsTab({super.key});

  @override
  State<ExamPrepRagDiagnosticsTab> createState() =>
      _ExamPrepRagDiagnosticsTabState();
}

class _ExamPrepRagDiagnosticsTabState extends State<ExamPrepRagDiagnosticsTab> {
  static const Color _navy = Color(0xFF1E293B);
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseFunctions _functions = FirebaseFunctions.instance;

  bool _loading = true;
  bool _savingVec = false;
  bool _runningBackfill = false;
  bool _verifyingVec = false;
  bool _testingHint = false;

  String _vectorMode = 'shadow'; // 'legacy' | 'shadow' | 'firestore_native'
  final _defaultLimitCtrl = TextEditingController(text: '5');
  bool _fallbackOnError = true;

  Map<String, dynamic> _backfillState = {};
  String? _vectorActionOutput;

  String _activeExamProvider = 'google';
  String _activeExamModel = 'gemini-2.5-flash';
  final _sampleQuestionCtrl = TextEditingController(
    text: 'If 2x^2 - 5x - 3 = 0, give a Socratic hint without revealing the roots.',
  );
  String? _testHintOutput;
  List<Map<String, dynamic>> _examLogs = [];

  @override
  void initState() {
    super.initState();
    _loadDiagnostics();
  }

  @override
  void dispose() {
    _defaultLimitCtrl.dispose();
    _sampleQuestionCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadDiagnostics() async {
    setState(() => _loading = true);
    try {
      try {
        final callable = _functions.httpsCallable('manageAiPlatformConfig');
        final res = await callable.call({'action': 'getPlatformAiConfig'});
        final data = Map<String, dynamic>.from(res.data as Map);
        if (data['ok'] == true) {
          final vec = Map<String, dynamic>.from((data['vectorSettings'] as Map?) ?? {});
          _vectorMode = vec['mode']?.toString() ?? 'shadow';
          _defaultLimitCtrl.text = (vec['default_limit'] ?? 5).toString();
          _fallbackOnError = (vec['fallback_on_error'] as bool?) ?? true;
          _backfillState = Map<String, dynamic>.from((data['backfillState'] as Map?) ?? {});

          final eCfg = Map<String, dynamic>.from((data['examConfig'] as Map?) ?? {});
          _activeExamProvider = eCfg['providerId']?.toString() ?? 'google';
          _activeExamModel = eCfg['model']?.toString() ?? 'gemini-2.5-flash';

          final tel = Map<String, dynamic>.from((data['telemetry'] as Map?) ?? {});
          if (tel['recentLogs'] is List) {
            _examLogs = (tel['recentLogs'] as List)
                .whereType<Map>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList();
          }
          return;
        }
      } catch (_) {}

      final vecSnap = await _db.doc('app_config/vector_settings').get();
      if (vecSnap.exists) {
        final v = vecSnap.data() ?? {};
        _vectorMode = v['mode']?.toString() ?? 'shadow';
        _defaultLimitCtrl.text = (v['default_limit'] ?? 5).toString();
        _fallbackOnError = (v['fallback_on_error'] as bool?) ?? true;
      }
      final bfSnap = await _db.doc('scheduler_state/vectorBackfill').get();
      if (bfSnap.exists) _backfillState = bfSnap.data() ?? {};
    } catch (e) {
      debugPrint('[ExamRAG] Load warning: $e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveVectorSettings() async {
    setState(() => _savingVec = true);
    try {
      await _db.doc('app_config/vector_settings').set({
        'mode': _vectorMode,
        'default_limit': int.tryParse(_defaultLimitCtrl.text.trim()) ?? 5,
        'fallback_on_error': _fallbackOnError,
        'updated_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('RAG Vector mode updated to $_vectorMode'),
          backgroundColor: Colors.green.shade700,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to save vector settings: $e'), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _savingVec = false);
    }
  }

  Future<void> _runVectorBackfill() async {
    setState(() {
      _runningBackfill = true;
      _vectorActionOutput = 'Running resumable question vector backfill slice...';
    });
    try {
      final res = await _functions
          .httpsCallable(
            'backfillQuestionVectors',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
          )
          .call({'maxSlices': 3});
      setState(() {
        _vectorActionOutput = 'Backfill response: ${res.data}';
      });
      await _loadDiagnostics();
    } catch (e) {
      setState(() {
        _vectorActionOutput = 'Backfill error: $e';
      });
    } finally {
      if (mounted) setState(() => _runningBackfill = false);
    }
  }

  Future<void> _verifyVectors() async {
    setState(() {
      _verifyingVec = true;
      _vectorActionOutput = 'Verifying question_vectors index coverage...';
    });
    try {
      final res = await _functions.httpsCallable('verifyVectorBackfill').call({});
      setState(() {
        _vectorActionOutput = 'Vector coverage report: ${res.data}';
      });
    } catch (e) {
      setState(() {
        _vectorActionOutput = 'Verification error: $e';
      });
    } finally {
      if (mounted) setState(() => _verifyingVec = false);
    }
  }

  Future<void> _runExamHintTest() async {
    setState(() {
      _testingHint = true;
      _testHintOutput = 'Testing Exam Prep AI (${_activeExamProvider.toUpperCase()} / $_activeExamModel)...';
    });
    try {
      final res = await _functions.httpsCallable('manageAiPlatformConfig').call({
        'action': 'testAiPrompt',
        'providerId': _activeExamProvider,
        'model': _activeExamModel,
        'temperature': 0.4,
        'maxTokens': 320,
        'systemPrompt': 'You are Akeko+ WAEC/JAMB Exam Coach. Give a concise Socratic hint without spoiling the final answer.',
        'userPrompt': _sampleQuestionCtrl.text.trim(),
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      setState(() {
        _testHintOutput =
            '[${data['providerUsed']?.toString().toUpperCase()} · ${data['modelUsed']} · ${data['latencyMs']}ms]\n\n${data['output'] ?? ''}';
      });
    } catch (e) {
      setState(() {
        _testHintOutput = 'Deploy manageAiPlatformConfig to run live server tests ($e)';
      });
    } finally {
      if (mounted) setState(() => _testingHint = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final stats = (_backfillState['stats'] as Map?) ?? {};

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Text(
                '1. Firestore Native Vector RAG Mode (app_config/vector_settings)',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
              ),
              const Spacer(),
              IconButton(onPressed: _loadDiagnostics, icon: const Icon(Icons.refresh)),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _modeTile(
                  'legacy',
                  'Legacy Subcollection Mode',
                  'Samples 3 past questions from subject collection without vector search',
                  Colors.grey.shade700,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _modeTile(
                  'shadow',
                  'Shadow Benchmark Mode',
                  'Runs 768-dim vector search asynchronously & logs latency to ai_logs',
                  Colors.amber.shade800,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _modeTile(
                  'firestore_native',
                  'Firestore Native Vector RAG',
                  'Live semantic nearest-neighbor retrieval on question_vectors',
                  Colors.green.shade700,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Row(
              children: [
                SizedBox(
                  width: 180,
                  child: TextField(
                    controller: _defaultLimitCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Top-K Retrieval Limit',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ),
                const SizedBox(width: 18),
                Row(
                  children: [
                    const Text('Auto-Fallback on Vector Error', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                    Switch(
                      value: _fallbackOnError,
                      onChanged: (v) => setState(() => _fallbackOnError = v),
                    ),
                  ],
                ),
                const Spacer(),
                ElevatedButton.icon(
                  onPressed: _savingVec ? null : _saveVectorSettings,
                  icon: const Icon(Icons.save, size: 16),
                  label: Text(_savingVec ? 'Saving...' : 'Save RAG Mode'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _navy,
                    foregroundColor: Colors.white,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 26),

          const Text(
            '2. Question Bank Vector Indexing & Backfill Operations',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 20,
                  runSpacing: 8,
                  children: [
                    Text('Phase: ${_backfillState['phase'] ?? 'idle'}', style: const TextStyle(fontWeight: FontWeight.bold)),
                    Text('Embedded: ${stats['questionsEmbedded'] ?? 0}'),
                    Text('Skipped (Unchanged): ${stats['questionsSkipped'] ?? 0}'),
                    Text('Queue Migrated: ${stats['queueMigrated'] ?? 0}'),
                    Text('Failed: ${stats['questionsFailed'] ?? 0}'),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    ElevatedButton.icon(
                      onPressed: _runningBackfill ? null : _runVectorBackfill,
                      icon: _runningBackfill
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.playlist_add_check, size: 18),
                      label: Text(_runningBackfill ? 'Indexing...' : 'Run Vector Backfill Slice'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.teal.shade700,
                        foregroundColor: Colors.white,
                      ),
                    ),
                    const SizedBox(width: 12),
                    OutlinedButton.icon(
                      onPressed: _verifyingVec ? null : _verifyVectors,
                      icon: const Icon(Icons.fact_check_outlined, size: 18),
                      label: Text(_verifyingVec ? 'Checking...' : 'Verify Vector Coverage'),
                    ),
                  ],
                ),
                if (_vectorActionOutput != null) ...[
                  const SizedBox(height: 12),
                  SelectableText(
                    _vectorActionOutput!,
                    style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 26),

          const Text(
            '3. Live Exam Prep AI Sandbox & Recent Logs',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: _navy),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _sampleQuestionCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Sample Exam Question for Hint Test',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    ElevatedButton.icon(
                      onPressed: _testingHint ? null : _runExamHintTest,
                      icon: const Icon(Icons.play_arrow, size: 18),
                      label: Text(_testingHint ? 'Running...' : 'Test Exam AI'),
                    ),
                  ],
                ),
                if (_testHintOutput != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: Colors.grey.shade300),
                    ),
                    child: SelectableText(_testHintOutput!, style: const TextStyle(fontSize: 12.5)),
                  ),
                ],
              ],
            ),
          ),
          if (_examLogs.isNotEmpty) ...[
            const SizedBox(height: 16),
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: BorderSide(color: Colors.grey.shade300),
              ),
              child: Column(
                children: _examLogs.take(6).map((l) {
                  return ListTile(
                    dense: true,
                    leading: const Icon(Icons.analytics_outlined, size: 18),
                    title: Text(
                      '${l['function'] ?? 'exam_ai'} · ${l['step'] ?? l['provider'] ?? ''}',
                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(
                      l['error']?.toString() ?? l['reason']?.toString() ?? 'OK',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11.5),
                    ),
                  );
                }).toList(),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _modeTile(String mode, String title, String desc, Color color) {
    final selected = _vectorMode == mode;
    return InkWell(
      onTap: () => setState(() => _vectorMode = mode),
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? color.withValues(alpha: 0.08) : Colors.white,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: selected ? color : Colors.grey.shade300,
            width: selected ? 2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    title,
                    style: TextStyle(fontWeight: FontWeight.bold, color: selected ? color : _navy),
                  ),
                ),
                if (selected) Icon(Icons.check_circle, color: color, size: 18),
              ],
            ),
            const SizedBox(height: 6),
            Text(desc, style: TextStyle(fontSize: 11.5, color: Colors.grey.shade700)),
          ],
        ),
      ),
    );
  }
}
