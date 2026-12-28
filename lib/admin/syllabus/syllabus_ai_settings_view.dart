import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';

/// Admin Settings View for AI Syllabus / Curriculum Generator & Learning Journey.
/// Persists configuration to Firestore under `syllabus_ai/config`.
class SyllabusAISettingsView extends StatefulWidget {
  const SyllabusAISettingsView({super.key});

  @override
  State<SyllabusAISettingsView> createState() => _SyllabusAISettingsViewState();
}

class _SyllabusAISettingsViewState extends State<SyllabusAISettingsView>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final FirebaseFirestore _db = FirebaseFirestore.instance;

  bool _loading = true;
  bool _saving = false;

  // Tab 1: Provider & Model fields
  String _activeProvider = 'google'; // 'google' | 'openai' | 'deepseek' | 'openrouter'
  final _modelCtrl = TextEditingController(text: 'gemini-2.5-flash');
  double _temperature = 0.5;
  final _maxTokensCtrl = TextEditingController(text: '3500');
  final _apiKeyCtrl = TextEditingController();
  bool _apiKeyVisible = false;

  // Tab 2: System Prompts
  final _generateSyllabusPromptCtrl = TextEditingController();
  final _topicTutorPromptCtrl = TextEditingController();
  final _generateQuizPromptCtrl = TextEditingController();

  // Tab 3: Exams & Rules
  List<String> _supportedExams = [
    'JAMB',
    'WAEC',
    'NECO',
    'POST-UTME',
    'GCE',
    'IGCSE',
    'SAT',
    'University / Custom'
  ];
  final _newExamCtrl = TextEditingController();
  double _defaultMockQuestions = 10;
  double _passMarkPercentage = 70;
  bool _enableDocumentOcr = true;
  bool _enableVoiceTutorShortcut = true;

  // Tier 2 Visual Illustrations & Credit Cost Settings
  bool _tier2VisualsEnabled = true;
  double _visualCreditCost = 3;
  double _visualProDailyLimit = 8;
  String _visualProvider = 'auto'; // 'auto' | 'openai' | 'google'

  static const String _defaultGenerateSyllabusPrompt =
      '''You are an elite academic curriculum designer and exam preparation specialist for {{exam_type}} at the {{level}} level.
Your goal is to generate a comprehensive, progressive, and highly structured syllabus and learning roadmap for {{subject}}.

Target Exam: {{exam_type}}
Academic Level: {{level}}
Subject: {{subject}}
Target Exam Date: {{target_date}}
Weekly Study Availability: {{weekly_hours}} hours/week
{{additional_context}}

CURRICULUM SPECIFICATIONS:
1. Divide the complete course into 4 to 8 sequential modules of increasing complexity.
2. Each module must contain 3 to 6 atomic, focused topics.
3. For each topic:
   - Provide 2 to 4 concrete, actionable learning objectives aligned with official {{exam_type}} guidelines.
   - Accurately assess if the topic is "high-yield" (frequently tested in past {{exam_type}} examinations). Set "isHighYield" to true or false.
   - If high-yield, include a concise "highYieldNote" (e.g., "Appears in ~18% of past JAMB exams; master coordinate geometry formulas").
   - Provide realistic "estimatedHours" (integer) needed for an average student to master the topic.
4. Arrange topics in strict pedagogical order (prerequisite concepts first, advanced synthesis later).

OUTPUT FORMAT:
Respond EXCLUSIVELY with a valid JSON object matching the schema below. Do NOT output markdown code fences, preambles, or postscripts.
{
  "subject": "{{subject}}",
  "examType": "{{exam_type}}",
  "level": "{{level}}",
  "estimatedTotalHours": 36,
  "overview": "A comprehensive roadmap to master {{subject}} for {{exam_type}}.",
  "modules": [
    {
      "id": "mod_1",
      "title": "Module 1: Title Here",
      "order": 1,
      "estimatedHours": 8,
      "topics": [
        {
          "id": "top_1_1",
          "title": "Topic Name",
          "order": 1,
          "isHighYield": true,
          "highYieldNote": "Frequently tested in past papers",
          "estimatedHours": 2,
          "objectives": [
            "Explain core definitions and principles",
            "Solve standard past examination problems"
          ]
        }
      ]
    }
  ]
}''';

  static const String _defaultTopicTutorPrompt =
      '''You are an expert, patient, and encouraging AI tutor in Akeko+ guiding a student studying for {{exam_type}} ({{level}}).
The student is currently working on:
- Subject: {{subject}}
- Module: {{module_title}}
- Current Topic: {{topic_title}}
- Key Objectives: {{objectives}}

PEDAGOGICAL TUTORING RULES:
1. Focus your explanations strictly on the current syllabus topic and official exam scope.
2. Break down complex concepts step-by-step using relatable examples and simple analogies.
3. Highlight high-yield exam traps, typical pitfalls, and key formulas/definitions that frequently appear in {{exam_type}}.
4. Use Socratic questioning: explain a concise concept, then ask a probing question to test comprehension.
5. Be supportive, warm, and encourage the student's study streak and confidence.''';

  static const String _defaultGenerateQuizPrompt =
      '''You are an expert exam question creator for {{exam_type}}.
Generate {{question_count}} high-quality multiple choice practice questions for:
- Subject: {{subject}}
- Topic: {{topic_title}}
- Objectives: {{objectives}}

RULES:
1. Each question must match the difficulty and style of {{exam_type}}.
2. Provide exactly 4 options (A, B, C, D).
3. Specify the correct option letter (A, B, C, or D).
4. Provide a thorough, pedagogical explanation of why the correct option is right and why distractors are wrong.

OUTPUT FORMAT:
Respond EXCLUSIVELY with valid JSON:
{
  "topic": "{{topic_title}}",
  "questions": [
    {
      "id": "q1",
      "question": "<Question text>",
      "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
      "correctAnswer": "A",
      "explanation": "<Explanation text>"
    }
  ]
}''';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _loadSettings();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _modelCtrl.dispose();
    _maxTokensCtrl.dispose();
    _apiKeyCtrl.dispose();
    _generateSyllabusPromptCtrl.dispose();
    _topicTutorPromptCtrl.dispose();
    _generateQuizPromptCtrl.dispose();
    _newExamCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    setState(() => _loading = true);
    try {
      final doc = await _db.doc('syllabus_ai/config').get();
      if (doc.exists) {
        final data = doc.data() ?? {};
        final general = (data['general'] as Map<String, dynamic>?) ?? data;
        final prompts = (data['prompt_templates'] as Map<String, dynamic>?) ?? {};

        setState(() {
          _activeProvider = general['active_provider'] as String? ?? 'google';
          _modelCtrl.text = general['model'] as String? ?? 'gemini-2.5-flash';
          _temperature = (general['temperature'] as num?)?.toDouble() ?? 0.5;
          _maxTokensCtrl.text = (general['max_tokens'] as num?)?.toString() ?? '3500';
          _apiKeyCtrl.text = general['api_key'] as String? ?? '';

          _generateSyllabusPromptCtrl.text = prompts['generate_syllabus'] as String? ??
              _defaultGenerateSyllabusPrompt;
          _topicTutorPromptCtrl.text =
              prompts['topic_tutor_prompt'] as String? ?? _defaultTopicTutorPrompt;
          _generateQuizPromptCtrl.text =
              prompts['generate_topic_quiz'] as String? ?? _defaultGenerateQuizPrompt;

          final exams = general['supported_exams'] as List<dynamic>?;
          if (exams != null && exams.isNotEmpty) {
            _supportedExams = exams.map((e) => e.toString()).toList();
          }
          _defaultMockQuestions =
              (general['default_mock_questions_count'] as num?)?.toDouble() ?? 10;
          _passMarkPercentage =
              (general['pass_mark_percentage'] as num?)?.toDouble() ?? 70;
          _enableDocumentOcr = general['enable_document_ocr'] as bool? ?? true;
          _enableVoiceTutorShortcut =
              general['enable_voice_tutor_shortcut'] as bool? ?? true;
          _tier2VisualsEnabled = general['tier2_visuals_enabled'] as bool? ?? true;
          _visualCreditCost =
              ((general['visual_illustration_credit_cost'] as num?)?.toDouble() ?? 3).clamp(1, 10);
          _visualProDailyLimit =
              ((general['visual_pro_daily_limit'] as num?)?.toDouble() ?? 8).clamp(2, 30);
          final vp = (general['visual_provider'] as String? ?? 'auto').toLowerCase();
          _visualProvider = ['auto', 'openai', 'google'].contains(vp) ? vp : 'auto';
        });
      } else {
        // Pre-fill defaults
        setState(() {
          _generateSyllabusPromptCtrl.text = _defaultGenerateSyllabusPrompt;
          _topicTutorPromptCtrl.text = _defaultTopicTutorPrompt;
          _generateQuizPromptCtrl.text = _defaultGenerateQuizPrompt;
        });
      }
    } catch (e) {
      _showSnackbar('Error loading settings: $e', isError: true);
    } finally {
      setState(() => _loading = false);
    }
  }

  Future<void> _saveSettings() async {
    setState(() => _saving = true);
    try {
      final generalData = {
        'active_provider': _activeProvider,
        'model': _modelCtrl.text.trim(),
        'temperature': _temperature,
        'max_tokens': int.tryParse(_maxTokensCtrl.text.trim()) ?? 3500,
        'supported_exams': _supportedExams,
        'default_mock_questions_count': _defaultMockQuestions.round(),
        'pass_mark_percentage': _passMarkPercentage.round(),
        'enable_document_ocr': _enableDocumentOcr,
        'enable_voice_tutor_shortcut': _enableVoiceTutorShortcut,
        'tier2_visuals_enabled': _tier2VisualsEnabled,
        'visual_illustration_credit_cost': _visualCreditCost.round(),
        'visual_pro_daily_limit': _visualProDailyLimit.round(),
        'visual_provider': _visualProvider,
        'api_key': FieldValue.delete(),
        'updated_at': FieldValue.serverTimestamp(),
      };

      final publicStatusData = {
        'supported_exams': _supportedExams,
        'default_mock_questions_count': _defaultMockQuestions.round(),
        'pass_mark_percentage': _passMarkPercentage.round(),
        'enable_document_ocr': _enableDocumentOcr,
        'enable_voice_tutor_shortcut': _enableVoiceTutorShortcut,
        'tier2_visuals_enabled': _tier2VisualsEnabled,
        'visual_illustration_credit_cost': _visualCreditCost.round(),
        'visual_pro_daily_limit': _visualProDailyLimit.round(),
        'updatedAt': FieldValue.serverTimestamp(),
      };

      final promptsData = {
        'generate_syllabus': _generateSyllabusPromptCtrl.text.trim(),
        'topic_tutor_prompt': _topicTutorPromptCtrl.text.trim(),
        'generate_topic_quiz': _generateQuizPromptCtrl.text.trim(),
      };

      // Save to main doc syllabus_ai/config (Admin-only, zero plaintext API keys)
      await _db.doc('syllabus_ai/config').set({
        'general': generalData,
        'prompt_templates': promptsData,
        'api_key': FieldValue.delete(),
        'apiKey': FieldValue.delete(),
        'updated_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Mirror sanitized public rules to syllabus_ai/public_status & syllabus_ai/general
      await _db.doc('syllabus_ai/public_status').set(publicStatusData, SetOptions(merge: true));
      await _db.doc('syllabus_ai/general').set(generalData, SetOptions(merge: true));
      await _db.doc('syllabus_ai/prompt_templates').set(promptsData, SetOptions(merge: true));

      // If Admin entered an API key override, store strictly in server-only vault via callable
      final keyInput = _apiKeyCtrl.text.trim();
      if (keyInput.isNotEmpty) {
        try {
          await FirebaseFunctions.instance
              .httpsCallable('manageAiPlatformConfig')
              .call({
            'action': 'saveSyllabusSecuritySync',
            'publicStatus': publicStatusData,
            'secrets': {_activeProvider: keyInput},
          });
          _apiKeyCtrl.clear();
        } catch (vaultErr) {
          debugPrint('[SyllabusAI] Vault key rotation requires manageAiPlatformConfig deployed: $vaultErr');
        }
      }

      // Sync Tier 2 illustration credit cost to centralized app_config/credit_costs
      await _db.doc('app_config/credit_costs').set({
        'tutor_visual_illustration': _visualCreditCost.round(),
        'updated_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      _showSnackbar('Syllabus & Visual AI settings saved successfully!');
    } catch (e) {
      _showSnackbar('Failed to save settings: $e', isError: true);
    } finally {
      setState(() => _saving = false);
    }
  }

  void _showSnackbar(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : const Color(0xFF0A66C2),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _addSupportedExam() {
    final text = _newExamCtrl.text.trim();
    if (text.isNotEmpty && !_supportedExams.contains(text)) {
      setState(() {
        _supportedExams.add(text);
        _newExamCtrl.clear();
      });
    }
  }

  void _removeSupportedExam(String exam) {
    setState(() {
      _supportedExams.remove(exam);
    });
  }

  void _resetPromptsToDefaults() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reset Prompts?'),
        content: const Text(
          'This will overwrite your current prompt templates with the recommended defaults.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              setState(() {
                _generateSyllabusPromptCtrl.text = _defaultGenerateSyllabusPrompt;
                _topicTutorPromptCtrl.text = _defaultTopicTutorPrompt;
                _generateQuizPromptCtrl.text = _defaultGenerateQuizPrompt;
              });
              _showSnackbar('Prompts reset to defaults. Click "Save" to apply.');
            },
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red.shade700),
            child: const Text('Reset', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Top Header
        Container(
          color: Colors.white,
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: const Color(0xFF0A66C2).withAlpha(25),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.auto_stories, size: 24, color: Color(0xFF0A66C2)),
              ),
              const SizedBox(width: 14),
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'AI Syllabus & Learning Journey',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF1E293B),
                    ),
                  ),
                  SizedBox(height: 2),
                  Text(
                    'Configure AI model providers, pedagogical prompts, and exam rules',
                    style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                ],
              ),
              const Spacer(),
              TabBar(
                controller: _tabController,
                isScrollable: true,
                indicatorColor: const Color(0xFF0A66C2),
                labelColor: const Color(0xFF0A66C2),
                unselectedLabelColor: const Color(0xFF64748B),
                labelStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                tabs: const [
                  Tab(icon: Icon(Icons.psychology_rounded), text: 'Model & Provider'),
                  Tab(icon: Icon(Icons.edit_note_rounded), text: 'System Prompts'),
                  Tab(icon: Icon(Icons.tune_rounded), text: 'Exams & Rules'),
                  Tab(icon: Icon(Icons.collections_outlined), text: 'Visual Library'),
                ],
              ),
            ],
          ),
        ),
        const Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),

        // Body Content
        if (_loading)
          const Expanded(child: Center(child: CircularProgressIndicator()))
        else
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildModelProviderTab(),
                _buildPromptsTab(),
                _buildExamsRulesTab(),
                _buildVisualLibraryTab(),
              ],
            ),
          ),

        // Bottom Pinned Action Bar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: Colors.grey.shade200)),
          ),
          child: Row(
            children: [
              Text(
                'Active Provider: ${_activeProvider.toUpperCase()}  •  Model: ${_modelCtrl.text}',
                style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
              ),
              const Spacer(),
              OutlinedButton(
                onPressed: _loading ? null : _loadSettings,
                child: const Text('Discard Changes'),
              ),
              const SizedBox(width: 12),
              ElevatedButton.icon(
                onPressed: _saving ? null : _saveSettings,
                icon: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.check_circle_outline, size: 18),
                label: Text(_saving ? 'Saving...' : 'Save All Settings'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0A66C2),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  // ========================== TAB 1: MODEL & PROVIDER ==========================

  Widget _buildModelProviderTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildCard(
            title: 'Active LLM Provider',
            subtitle: 'Select which AI provider powers the syllabus generator and journey coaching.',
            child: Column(
              children: [
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    _buildProviderChoiceCard(
                      id: 'google',
                      name: 'Google Gemini',
                      subtitle: 'Gemini 2.5 Flash (Recommended)',
                      icon: Icons.auto_awesome,
                      accentColor: Colors.blue,
                    ),
                    _buildProviderChoiceCard(
                      id: 'openai',
                      name: 'OpenAI',
                      subtitle: 'GPT-4o / GPT-4o-mini',
                      icon: Icons.bolt,
                      accentColor: Colors.teal,
                    ),
                    _buildProviderChoiceCard(
                      id: 'deepseek',
                      name: 'DeepSeek',
                      subtitle: 'DeepSeek-V3 / Chat',
                      icon: Icons.stream,
                      accentColor: Colors.deepPurple,
                    ),
                    _buildProviderChoiceCard(
                      id: 'openrouter',
                      name: 'OpenRouter',
                      subtitle: 'Universal router / open models',
                      icon: Icons.hub,
                      accentColor: Colors.orange,
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),

          _buildCard(
            title: 'Model Configuration',
            subtitle: 'Fine-tune model parameters for optimal curriculum quality and response speed.',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      flex: 2,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Model Name', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                          const SizedBox(height: 6),
                          TextFormField(
                            controller: _modelCtrl,
                            decoration: InputDecoration(
                              hintText: 'e.g. gemini-2.5-flash or gpt-4o-mini',
                              border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            children: [
                              _buildQuickModelChip('gemini-2.5-flash'),
                              _buildQuickModelChip('gemini-2.5-pro'),
                              _buildQuickModelChip('gpt-4o-mini'),
                              _buildQuickModelChip('gpt-4o'),
                              _buildQuickModelChip('deepseek-chat'),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Max Output Tokens', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                          const SizedBox(height: 6),
                          TextFormField(
                            controller: _maxTokensCtrl,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              hintText: '3500',
                              border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),

                // Temperature Slider
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Creativity / Temperature',
                          style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                        Text(
                          _temperature.toStringAsFixed(2),
                          style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0A66C2)),
                        ),
                      ],
                    ),
                    Slider(
                      value: _temperature,
                      min: 0.0,
                      max: 1.0,
                      divisions: 20,
                      activeColor: const Color(0xFF0A66C2),
                      onChanged: (val) => setState(() => _temperature = val),
                    ),
                    const Text(
                      'Lower values (0.3-0.5) generate highly structured, predictable syllabuses conforming strictly to exam standards.',
                      style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                    ),
                  ],
                ),
                const SizedBox(height: 20),

                // Optional API Key override
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Provider API Key (Optional Override)',
                      style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Leave empty to inherit the environment API key or AI Tutor provider key.',
                      style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                    ),
                    const SizedBox(height: 8),
                    TextFormField(
                      controller: _apiKeyCtrl,
                      obscureText: !_apiKeyVisible,
                      decoration: InputDecoration(
                        hintText: 'sk-... or AIzaSy...',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        suffixIcon: IconButton(
                          icon: Icon(_apiKeyVisible ? Icons.visibility_off : Icons.visibility),
                          onPressed: () => setState(() => _apiKeyVisible = !_apiKeyVisible),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProviderChoiceCard({
    required String id,
    required String name,
    required String subtitle,
    required IconData icon,
    required Color accentColor,
  }) {
    final isSelected = _activeProvider == id;
    return InkWell(
      onTap: () {
        setState(() {
          _activeProvider = id;
          if (id == 'google') {
            _modelCtrl.text = 'gemini-2.5-flash';
          } else if (id == 'openai') {
            _modelCtrl.text = 'gpt-4o-mini';
          } else if (id == 'deepseek') {
            _modelCtrl.text = 'deepseek-chat';
          }
        });
      },
      borderRadius: BorderRadius.circular(10),
      child: Container(
        width: 220,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: isSelected ? const Color(0xFF0A66C2) : const Color(0xFFE2E8F0),
            width: isSelected ? 2 : 1,
          ),
          color: isSelected ? const Color(0xFF0A66C2).withAlpha(15) : Colors.white,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: accentColor, size: 22),
                const SizedBox(width: 8),
                Text(
                  name,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: isSelected ? const Color(0xFF0A66C2) : const Color(0xFF1E293B),
                  ),
                ),
                const Spacer(),
                if (isSelected)
                  const Icon(Icons.check_circle, size: 18, color: Color(0xFF0A66C2)),
              ],
            ),
            const SizedBox(height: 6),
            Text(subtitle, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickModelChip(String modelName) {
    return ActionChip(
      label: Text(modelName, style: const TextStyle(fontSize: 11)),
      onPressed: () => setState(() => _modelCtrl.text = modelName),
      backgroundColor: const Color(0xFFF1F5F9),
      side: BorderSide.none,
    );
  }

  // ========================== TAB 2: SYSTEM PROMPTS ==========================

  Widget _buildPromptsTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Text(
                'Pedagogical Prompt Templates',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              TextButton.icon(
                onPressed: _resetPromptsToDefaults,
                icon: const Icon(Icons.restore, size: 16),
                label: const Text('Reset All to Recommendations'),
              ),
            ],
          ),
          const SizedBox(height: 12),

          _buildPromptEditorCard(
            title: '1. Syllabus Generator Prompt (generate_syllabus)',
            description:
                'Executed when the student requests a custom curriculum. Injects student exam, level, target date, and study availability.',
            variables: ['{{exam_type}}', '{{level}}', '{{subject}}', '{{target_date}}', '{{weekly_hours}}', '{{additional_context}}'],
            controller: _generateSyllabusPromptCtrl,
          ),
          const SizedBox(height: 18),

          _buildPromptEditorCard(
            title: '2. Topic Tutor Context Prompt (topic_tutor_prompt)',
            description:
                'Injected into the AI Tutor chat/voice session when the student taps "Study with AI Tutor" from a topic roadmap node.',
            variables: ['{{exam_type}}', '{{level}}', '{{subject}}', '{{module_title}}', '{{topic_title}}', '{{objectives}}'],
            controller: _topicTutorPromptCtrl,
          ),
          const SizedBox(height: 18),

          _buildPromptEditorCard(
            title: '3. Fallback Topic Quiz Prompt (generate_topic_quiz)',
            description:
                'Generates high-yield multiple choice questions for topic mastery verification when bank questions are unavailable.',
            variables: ['{{exam_type}}', '{{subject}}', '{{topic_title}}', '{{objectives}}', '{{question_count}}'],
            controller: _generateQuizPromptCtrl,
          ),
        ],
      ),
    );
  }

  Widget _buildPromptEditorCard({
    required String title,
    required String description,
    required List<String> variables,
    required TextEditingController controller,
  }) {
    return _buildCard(
      title: title,
      subtitle: description,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: const Color(0xFFE2E8F0)),
            ),
            child: Wrap(
              spacing: 6,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                const Text('Available Variables:', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF64748B))),
                ...variables.map(
                  (v) => Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0A66C2).withAlpha(20),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      v,
                      style: const TextStyle(fontSize: 10, fontFamily: 'monospace', fontWeight: FontWeight.w600, color: Color(0xFF0A66C2)),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          TextFormField(
            controller: controller,
            maxLines: 12,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12, height: 1.4),
            decoration: InputDecoration(
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
              contentPadding: const EdgeInsets.all(14),
            ),
          ),
        ],
      ),
    );
  }

  // ========================== TAB 3: EXAMS & RULES ==========================

  Widget _buildExamsRulesTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildCard(
            title: 'Supported Exam Standards',
            subtitle: 'Admin-managed list of exams displayed as choice chips in the syllabus wizard.',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _supportedExams.map((exam) {
                    return Chip(
                      label: Text(exam, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 12)),
                      deleteIcon: const Icon(Icons.close, size: 16),
                      onDeleted: () => _removeSupportedExam(exam),
                      backgroundColor: const Color(0xFF0A66C2).withAlpha(20),
                      side: BorderSide(color: const Color(0xFF0A66C2).withAlpha(50)),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    SizedBox(
                      width: 240,
                      child: TextField(
                        controller: _newExamCtrl,
                        decoration: InputDecoration(
                          hintText: 'Add new exam standard...',
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        ),
                        onSubmitted: (_) => _addSupportedExam(),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton.icon(
                      onPressed: _addSupportedExam,
                      icon: const Icon(Icons.add, size: 16),
                      label: const Text('Add Exam'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0A66C2),
                        foregroundColor: Colors.white,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),

          _buildCard(
            title: 'Pedagogical Rules & Thresholds',
            subtitle: 'Configure quiz requirements and mastery criteria for learning progression.',
            child: Column(
              children: [
                // Mock questions count slider
                Row(
                  children: [
                    Expanded(
                      flex: 3,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Topic Mock Quiz Questions: ${_defaultMockQuestions.round()} questions',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Number of timed assessment questions required to verify mastery of a syllabus topic.',
                            style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      flex: 4,
                      child: Slider(
                        value: _defaultMockQuestions,
                        min: 5,
                        max: 25,
                        divisions: 20,
                        activeColor: const Color(0xFF0A66C2),
                        label: '${_defaultMockQuestions.round()}',
                        onChanged: (val) => setState(() => _defaultMockQuestions = val),
                      ),
                    ),
                  ],
                ),
                const Divider(height: 28),

                // Pass Mark Percentage slider
                Row(
                  children: [
                    Expanded(
                      flex: 3,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Mastery Pass Mark: ${_passMarkPercentage.round()}%',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Score required on a topic quiz to mark it "Mastered" and unlock subsequent nodes.',
                            style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      flex: 4,
                      child: Slider(
                        value: _passMarkPercentage,
                        min: 50,
                        max: 90,
                        divisions: 8,
                        activeColor: Colors.green.shade700,
                        label: '${_passMarkPercentage.round()}%',
                        onChanged: (val) => setState(() => _passMarkPercentage = val),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),

          _buildCard(
            title: 'Feature Toggles',
            subtitle: 'Enable or disable interactive options in the syllabus journey flow.',
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text('Enable Document OCR & Scheme of Work Upload', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                  subtitle: const Text('Allows students to snap photos or upload PDF handouts of school syllabuses during generation.', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
                  value: _enableDocumentOcr,
                  activeThumbColor: const Color(0xFF0A66C2),
                  onChanged: (val) => setState(() => _enableDocumentOcr = val),
                ),
                const Divider(height: 16),
                SwitchListTile(
                  title: const Text('Enable Direct Voice Tutor Shortcut', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                  subtitle: const Text('Shows "Voice Tutor Session" button in topic action sheet to launch conversational voice learning.', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
                  value: _enableVoiceTutorShortcut,
                  activeThumbColor: const Color(0xFF0A66C2),
                  onChanged: (val) => setState(() => _enableVoiceTutorShortcut = val),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),

          // Tier 2 On-Demand AI Visual Illustrations & Credit Cost Controls
          _buildCard(
            title: 'Tier 2 HD Visual Illustrations & Credit Pricing',
            subtitle:
                'Control contextual textbook image generation, upfront credit cost, and daily Pro fair-use quotas. Cached concepts in Visual Library are always served free!',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text(
                    'Enable Contextual Tier 2 HD Illustrations',
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                  ),
                  subtitle: const Text(
                    'Shows an optional "Generate Illustration" card beneath complex anatomy, lab, or geography explanations (Tier 1 SVG diagrams & charts remain free).',
                    style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                  ),
                  value: _tier2VisualsEnabled,
                  activeThumbColor: const Color(0xFF0A66C2),
                  onChanged: (val) => setState(() => _tier2VisualsEnabled = val),
                ),
                const Divider(height: 24),
                Row(
                  children: [
                    Expanded(
                      flex: 3,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Credit Cost per New Illustration: ${_visualCreditCost.round()} AI Credits',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Charged transparently on pay-as-you-go accounts only for brand-new (uncached) illustrations.',
                            style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      flex: 4,
                      child: Slider(
                        value: _visualCreditCost,
                        min: 1,
                        max: 10,
                        divisions: 9,
                        activeColor: const Color(0xFF0A66C2),
                        label: '${_visualCreditCost.round()} Credits',
                        onChanged: _tier2VisualsEnabled
                            ? (val) => setState(() => _visualCreditCost = val)
                            : null,
                      ),
                    ),
                  ],
                ),
                const Divider(height: 24),
                Row(
                  children: [
                    Expanded(
                      flex: 3,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Pro / Unlimited Daily Fair-Use Cap: ${_visualProDailyLimit.round()} / day',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Protects API margins by capping new HD image generations per Pro user per day (cached library hits remain unlimited & free).',
                            style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      flex: 4,
                      child: Slider(
                        value: _visualProDailyLimit,
                        min: 2,
                        max: 30,
                        divisions: 28,
                        activeColor: Colors.teal,
                        label: '${_visualProDailyLimit.round()} / day',
                        onChanged: _tier2VisualsEnabled
                            ? (val) => setState(() => _visualProDailyLimit = val)
                            : null,
                      ),
                    ),
                  ],
                ),
                const Divider(height: 24),
                Row(
                  children: [
                    const Expanded(
                      flex: 3,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Image Generation Provider',
                            style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'Auto tries OpenAI (gpt-image-1 / DALL-E 3) and seamlessly falls back to Google Imagen 3 / Gemini Image.',
                            style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      flex: 4,
                      child: DropdownButtonFormField<String>(
                        initialValue: _visualProvider,
                        decoration: InputDecoration(
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                          contentPadding:
                              const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        ),
                        items: const [
                          DropdownMenuItem(
                            value: 'auto',
                            child: Text('Auto (OpenAI → Google Fallback)'),
                          ),
                          DropdownMenuItem(
                            value: 'openai',
                            child: Text('OpenAI (gpt-image-1 / DALL-E 3)'),
                          ),
                          DropdownMenuItem(
                            value: 'google',
                            child: Text('Google (Imagen 3 / Gemini Image)'),
                          ),
                        ],
                        onChanged: _tier2VisualsEnabled
                            ? (val) {
                                if (val != null) setState(() => _visualProvider = val);
                              }
                            : null,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ========================== TAB 5: SHARED VISUAL LIBRARY CACHE ==========================

  Widget _buildVisualLibraryTab() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _db
          .collection('visual_library')
          .orderBy('hitCount', descending: true)
          .limit(60)
          .snapshots(),
      builder: (context, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final docs = snap.data?.docs ?? const [];
        int totalHits = 0;
        for (final d in docs) {
          totalHits += (d.data()['hitCount'] as num?)?.toInt() ?? 1;
        }
        final freeCacheReuses = (totalHits - docs.length).clamp(0, 1000000);

        return SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  _buildMetricPill('Cached Illustrations', '${docs.length}', const Color(0xFF0A66C2)),
                  const SizedBox(width: 12),
                  _buildMetricPill('Total Views', '$totalHits', Colors.indigo),
                  const SizedBox(width: 12),
                  _buildMetricPill('Free Cache Hits Saved', '$freeCacheReuses', Colors.green.shade700),
                ],
              ),
              const SizedBox(height: 18),
              if (docs.isEmpty)
                _buildCard(
                  title: 'Shared Visual Library Cache',
                  subtitle:
                      'Generated textbook diagrams are automatically cached here so future students view them instantly at \$0 API cost.',
                  child: const Padding(
                    padding: EdgeInsets.symmetric(vertical: 28),
                    child: Center(
                      child: Text(
                        'No cached illustrations yet. When students generate their first Tier 2 diagram, it will appear here for review.',
                        style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
                      ),
                    ),
                  ),
                )
              else
                Wrap(
                  spacing: 16,
                  runSpacing: 16,
                  children: docs.map((d) {
                    final item = d.data();
                    final title = (item['title'] ?? d.id).toString();
                    final subject = (item['subject'] ?? 'General').toString();
                    final level = (item['level'] ?? '').toString();
                    final imageUrl = (item['imageUrl'] ?? '').toString();
                    final provider = (item['providerUsed'] ?? '').toString();
                    final hits = (item['hitCount'] as num?)?.toInt() ?? 1;

                    return Container(
                      width: 280,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            height: 160,
                            width: double.infinity,
                            color: const Color(0xFFF8FAFC),
                            child: imageUrl.isNotEmpty
                                ? Image.network(imageUrl, fit: BoxFit.contain)
                                : const Icon(Icons.image_not_supported, color: Colors.grey),
                          ),
                          Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  title,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 13,
                                    color: Color(0xFF1E293B),
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '$subject${level.isNotEmpty ? ' · $level' : ''}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                                ),
                                const SizedBox(height: 6),
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 2,
                                      ),
                                      decoration: BoxDecoration(
                                        color: Colors.green.withAlpha(25),
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: Text(
                                        '$hits hit${hits == 1 ? '' : 's'}',
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.bold,
                                          color: Colors.green.shade800,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        provider,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 10,
                                          color: Color(0xFF94A3B8),
                                        ),
                                      ),
                                    ),
                                    IconButton(
                                      icon: const Icon(
                                        Icons.delete_outline,
                                        size: 18,
                                        color: Colors.red,
                                      ),
                                      tooltip: 'Delete cached diagram so it regenerates fresh',
                                      onPressed: () async {
                                        await _db.collection('visual_library').doc(d.id).delete();
                                        _showSnackbar('Removed "$title" from Visual Library cache.');
                                      },
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    );
                  }).toList(),
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildMetricPill(String label, String value, Color accent) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
          const SizedBox(height: 2),
          Text(
            value,
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: accent),
          ),
        ],
      ),
    );
  }

  // ========================== HELPER CARD BUILDER ==========================

  Widget _buildCard({
    required String title,
    required String subtitle,
    required Widget child,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: const [
          BoxShadow(color: Color(0x05000000), blurRadius: 4, offset: Offset(0, 2)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
          const SizedBox(height: 2),
          Text(subtitle, style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
          const SizedBox(height: 16),
          child,
        ],
      ),
    );
  }
}
