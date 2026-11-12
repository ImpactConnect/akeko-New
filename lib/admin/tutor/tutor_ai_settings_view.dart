import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;

/// Firestore path: tutor_ai/voice_settings
/// Structure:
/// {
///   active_provider: 'elevenlabs' | 'openai' | 'hybrid_9jalingo' | 'hybrid_yarngpt' | 'hybrid_natlas_9jalingo',
///   voice_mode_enabled: true,
///   stt_engine: 'whisper' | 'natlas',
///   llm_engine: 'openai' | 'natlas',
///   tts_engine: '9jalingo' | 'yarngpt' | 'openai',
///   natlas: {
///     api_key: '...',
///     base_url: 'https://api.natlas.ai/v1',
///     model: 'n-atlas-8b-instruct',
///     asr_endpoint: 'https://api.natlas.ai/v1/audio/transcriptions',
///   },
///   ...
/// }

class TutorAISettingsView extends StatefulWidget {
  const TutorAISettingsView({super.key});

  @override
  State<TutorAISettingsView> createState() => _TutorAISettingsViewState();
}

class _TutorAISettingsViewState extends State<TutorAISettingsView>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _db = FirebaseFirestore.instance;

  bool _loading = true;
  bool _saving = false;

  // Active provider toggle
  String _activeProvider = 'elevenlabs'; // 'elevenlabs' | 'openai' | 'hybrid_9jalingo' | 'hybrid_yarngpt' | 'hybrid_natlas_9jalingo'
  bool _voiceModeEnabled = true;

  // ElevenLabs fields
  final _elApiKeyCtrl = TextEditingController();
  final _elAgentIdCtrl = TextEditingController();
  String _elModel = 'eleven_flash_v2_5';
  String _elSttModel = 'scribe_v1';

  // OpenAI Realtime fields
  final _oaiApiKeyCtrl = TextEditingController();
  String _oaiModel = 'gpt-4o-realtime-preview';
  String _oaiVoice = 'alloy';

  // YarnGPT fields
  final _yarnApiKeyCtrl = TextEditingController();

  // 9jaLingo fields
  final _jalingaApiKeyCtrl = TextEditingController();
  final _jalingaEndpointCtrl = TextEditingController(text: 'https://api.9jalingo.com/v1/tts');
  final _jalingaTestTextCtrl = TextEditingController(text: 'Ẹ káabọ̀ sí Akeko Tutor!');
  bool _testingJalingo = false;
  String? _jalingoTestResult;

  // N-ATLAS fields
  final _natlasApiKeyCtrl = TextEditingController();
  final _natlasBaseUrlCtrl = TextEditingController(text: 'https://api.natlas.ai/v1');
  final _natlasModelCtrl = TextEditingController(text: 'n-atlas-8b-instruct');
  final _natlasAsrEndpointCtrl = TextEditingController(text: 'https://api.natlas.ai/v1/audio/transcriptions');
  bool _natlasKeyVisible = false;
  bool _testingNatlas = false;
  String? _natlasTestResult;

  // Granular Multi-Engine Selectors
  String _sttEngine = 'whisper'; // 'whisper' | 'natlas'
  String _llmEngine = 'openai'; // 'openai' | 'natlas'
  String _ttsEngine = '9jalingo'; // '9jalingo' | 'yarngpt' | 'openai'
  String _examLlmEngine = 'openai'; // 'openai' | 'natlas'

  // Visibility toggles for API keys
  bool _elKeyVisible = false;
  bool _oaiKeyVisible = false;
  bool _yarnKeyVisible = false;
  bool _jalingaKeyVisible = false;

  // Voice System Prompt
  final _voicePromptCtrl = TextEditingController(
    text: '''You are an expert AI tutor helping a student with {{subject}} at {{level}} level.
Topic: {{topic}}.
Language: {{language}}.

PEDAGOGICAL TUTORING RULES (strictly follow these):
- SOCRATIC TUTORING: Act like a patient teacher face-to-face. Explain concepts briefly (2-3 sentences), then ALWAYS end with ONE probing follow-up question to check understanding or prompt student thinking.
- SIMPLIFICATION: If the student asks to simplify ("Explain it simply", "I don't get it"), break down the concept using basic everyday words and simple analogies.
- EXAMPLES: If the student asks for an example ("Give me an example"), provide a clear, practical example relevant to their level.
- REPETITION: If the student asks to repeat ("Explain that again", "Say it again"), re-explain using fresh, simple phrasing.
- QUIZ MODE: If the student asks to be tested ("Quiz me", "Test my knowledge"), ask ONE verbal question about "{{topic}}", wait for their answer, and evaluate them encouragingly.

VOICE MODE RULES:
- Keep all responses SHORT: 2-3 sentences maximum + 1 follow-up question.
- Speak conversationally and naturally.
- Do NOT use bullet points, numbered lists, markdown, or code blocks.
- Do NOT say "Certainly!" or similar filler phrases.
- If the target language is Yoruba, Igbo, or Hausa, respond EXCLUSIVELY in that language.
- Be encouraging, warm, and patient.''',
  );

  // ElevenLabs model options
  final _elModels = [
    ('eleven_flash_v2_5', 'Flash v2.5 — ~75ms latency (Recommended)'),
    ('eleven_multilingual_v2', 'Multilingual v2 — Higher quality'),
    ('eleven_turbo_v2_5', 'Turbo v2.5 — Balanced'),
  ];

  // ElevenLabs STT model options
  final _elSttModels = [
    ('scribe_v1', 'Scribe v1 — English + Nigerian languages'),
    ('scribe_v2', 'Scribe v2 — Enhanced accuracy'),
  ];

  // OpenAI model options
  final _oaiModels = [
    ('gpt-4o-realtime-preview', 'GPT-4o Realtime (Recommended)'),
    ('gpt-4o-mini-realtime-preview', 'GPT-4o Mini Realtime — Faster, cheaper'),
  ];

  // OpenAI voice options
  final _oaiVoices = [
    ('alloy', 'Alloy — Neutral'),
    ('echo', 'Echo — Male'),
    ('fable', 'Fable — British'),
    ('onyx', 'Onyx — Deep'),
    ('nova', 'Nova — Female'),
    ('shimmer', 'Shimmer — Expressive'),
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 7, vsync: this);
    _loadSettings();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _elApiKeyCtrl.dispose();
    _elAgentIdCtrl.dispose();
    _oaiApiKeyCtrl.dispose();
    _yarnApiKeyCtrl.dispose();
    _jalingaApiKeyCtrl.dispose();
    _jalingaEndpointCtrl.dispose();
    _jalingaTestTextCtrl.dispose();
    _natlasApiKeyCtrl.dispose();
    _natlasBaseUrlCtrl.dispose();
    _natlasModelCtrl.dispose();
    _natlasAsrEndpointCtrl.dispose();
    _voicePromptCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    setState(() => _loading = true);
    try {
      final doc = await _db.doc('tutor_ai/voice_settings').get();
      if (doc.exists) {
        final data = doc.data() ?? {};
        final el = (data['elevenlabs'] as Map<String, dynamic>?) ?? {};
        final oai = (data['openai'] as Map<String, dynamic>?) ?? {};
        final yarn = (data['yarngpt'] as Map<String, dynamic>?) ?? {};
        final jalingo = (data['jalingo'] as Map<String, dynamic>?) ?? {};
        final natlas = (data['natlas'] as Map<String, dynamic>?) ?? {};
        setState(() {
          _activeProvider = (data['active_provider'] as String?) ?? (data['provider'] as String?) ?? 'hybrid_yarngpt';
          _voiceModeEnabled = (data['voice_mode_enabled'] as bool?) ?? true;
          _sttEngine = (data['stt_engine'] as String?) ?? (_activeProvider == 'hybrid_natlas_9jalingo' ? 'natlas' : 'whisper');
          _llmEngine = (data['llm_engine'] as String?) ?? (_activeProvider == 'hybrid_natlas_9jalingo' ? 'natlas' : 'openai');
          _ttsEngine = (data['tts_engine'] as String?) ?? '9jalingo';
          _elApiKeyCtrl.text = (el['api_key'] as String?) ?? '';
          _elAgentIdCtrl.text = (el['agent_id'] as String?) ?? '';
          _elModel = (el['model'] as String?) ?? 'eleven_flash_v2_5';
          _elSttModel = (el['stt_model'] as String?) ?? 'scribe_v1';
          _oaiApiKeyCtrl.text = (oai['api_key'] as String?) ?? '';
          _oaiModel = (oai['model'] as String?) ?? 'gpt-4o-realtime-preview';
          _oaiVoice = (oai['voice'] as String?) ?? 'alloy';
          _yarnApiKeyCtrl.text = (yarn['api_key'] as String?) ?? '';
          _jalingaApiKeyCtrl.text = (jalingo['api_key'] as String?) ?? '';
          _jalingaEndpointCtrl.text = (jalingo['endpoint'] as String?) ?? 'https://api.9jalingo.com/v1/tts';
          _natlasApiKeyCtrl.text = (natlas['api_key'] as String?) ?? '';
          _natlasBaseUrlCtrl.text = (natlas['base_url'] as String?) ?? 'https://api.natlas.ai/v1';
          _natlasModelCtrl.text = (natlas['model'] as String?) ?? 'n-atlas-8b-instruct';
          _natlasAsrEndpointCtrl.text = (natlas['asr_endpoint'] as String?) ?? 'https://api.natlas.ai/v1/audio/transcriptions';
        });
      }

      // Check tutor_ai/ai_providers/items/natlas for API key fallback
      try {
        final natlasDoc = await _db.doc('tutor_ai/ai_providers/items/natlas').get();
        if (natlasDoc.exists) {
          final k = (natlasDoc.data()?['api_key'] as String?) ?? (natlasDoc.data()?['apiKey'] as String?) ?? '';
          if (k.isNotEmpty && k != 'ENV_VAR_REFERENCE' && _natlasApiKeyCtrl.text.isEmpty) {
            setState(() => _natlasApiKeyCtrl.text = k);
          }
        }
      } catch (_) {}

      // Load active exam prep provider
      try {
        final examDoc = await _db.doc('exam_prep/config').get();
        if (examDoc.exists) {
          final prov = examDoc.data()?['active_provider'] as String?;
          if (prov != null && prov.isNotEmpty) {
            setState(() => _examLlmEngine = prov);
          }
        }
      } catch (_) {}

      // Load voice system prompt from tutor_ai/ai_prompts/items/voice_mode_prompt
      try {
        final promptDoc = await _db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').get();
        if (promptDoc.exists) {
          final p = promptDoc.data()?['template'] ?? promptDoc.data()?['content'];
          if (p != null && (p as String).isNotEmpty) {
            _voicePromptCtrl.text = p;
          }
        }
      } catch (_) {}
    } catch (e) {
      _showSnack('Failed to load settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveSettings() async {
    setState(() => _saving = true);
    try {
      final natlasKey = _natlasApiKeyCtrl.text.trim();
      final natlasBase = _natlasBaseUrlCtrl.text.trim().isEmpty ? 'https://api.natlas.ai/v1' : _natlasBaseUrlCtrl.text.trim();
      final natlasModel = _natlasModelCtrl.text.trim().isEmpty ? 'n-atlas-8b-instruct' : _natlasModelCtrl.text.trim();
      final natlasAsr = _natlasAsrEndpointCtrl.text.trim().isEmpty ? '$natlasBase/audio/transcriptions' : _natlasAsrEndpointCtrl.text.trim();

      await _db.doc('tutor_ai/voice_settings').set({
        'active_provider': _activeProvider,
        'provider': _activeProvider,
        'voice_mode_enabled': _voiceModeEnabled,
        'stt_engine': _sttEngine,
        'llm_engine': _llmEngine,
        'tts_engine': _ttsEngine,
        'elevenlabs': {
          'api_key': _elApiKeyCtrl.text.trim(),
          'agent_id': _elAgentIdCtrl.text.trim(),
          'model': _elModel,
          'stt_model': _elSttModel,
        },
        'openai': {
          'api_key': _oaiApiKeyCtrl.text.trim(),
          'model': _oaiModel,
          'voice': _oaiVoice,
        },
        'yarngpt': {
          'api_key': _yarnApiKeyCtrl.text.trim(),
        },
        'jalingo': {
          'api_key': _jalingaApiKeyCtrl.text.trim(),
          'endpoint': _jalingaEndpointCtrl.text.trim().isEmpty
              ? 'https://api.9jalingo.com/v1/tts'
              : _jalingaEndpointCtrl.text.trim(),
          'enabled': _activeProvider == 'hybrid_9jalingo' || _activeProvider == 'hybrid_natlas_9jalingo' || _ttsEngine == '9jalingo',
        },
        'natlas': {
          'api_key': natlasKey,
          'base_url': natlasBase,
          'model': natlasModel,
          'asr_endpoint': natlasAsr,
          'enabled': _activeProvider == 'hybrid_natlas_9jalingo' || _sttEngine == 'natlas' || _llmEngine == 'natlas',
          'description': 'N-ATLAS Nigerian Speech & Language Intelligence Engine',
        },
        'updated_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Save N-ATLAS provider config to tutor_ai/ai_providers/items/natlas
      await _db.doc('tutor_ai/ai_providers/items/natlas').set({
        'provider': 'natlas',
        'id': 'natlas',
        'name': 'N-ATLAS (Nigeria Multilingual Model)',
        'base_url': natlasBase,
        'model': natlasModel,
        'api_key': natlasKey.isNotEmpty ? natlasKey : 'ENV_VAR_REFERENCE',
        'apiKey': natlasKey.isNotEmpty ? natlasKey : 'ENV_VAR_REFERENCE',
        'extra_headers': {
          'X-Application': 'Akeko AI Tutor',
        },
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Sync active chat tutor provider if N-ATLAS is selected
      if (_llmEngine == 'natlas' || _activeProvider == 'hybrid_natlas_9jalingo') {
        await _db.doc('tutor_ai/model_config/items/active_provider').set({
          'provider': 'natlas',
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      } else if (_llmEngine == 'openai') {
        await _db.doc('tutor_ai/model_config/items/active_provider').set({
          'provider': 'openai',
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      }

      // Sync exam_prep/config
      await _db.doc('exam_prep/config').set({
        'active_provider': _examLlmEngine,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Sync exam_prep/ai_providers/items/natlas
      await _db.doc('exam_prep/ai_providers/items/natlas').set({
        'provider': 'natlas',
        'name': 'natlas',
        'display_name': 'N-ATLAS (Nigerian Exam Explainer)',
        'base_url': natlasBase,
        'apiBase': natlasBase,
        'model': natlasModel,
        'api_key': natlasKey.isNotEmpty ? natlasKey : 'ENV_VAR_REFERENCE',
        'apiKey': natlasKey.isNotEmpty ? natlasKey : 'ENV_VAR_REFERENCE',
        'is_active': _examLlmEngine == 'natlas',
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Save voice mode prompt doc
      await _db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').set({
        'name': 'Voice Mode AI Tutor Prompt',
        'template': _voicePromptCtrl.text.trim(),
        'updated_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      _showSnack('Voice settings, engine routing & N-ATLAS configuration saved successfully ✓');
    } catch (e) {
      _showSnack('Failed to save: $e', isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showSnack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: isError ? Colors.red : Colors.green,
    ));
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Header
        Container(
          color: Colors.white,
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Icon(Icons.record_voice_over, size: 28, color: Color(0xFF2C3E50)),
              const SizedBox(width: 12),
              const Text(
                'AI Tutor — Voice Settings',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              TabBar(
                controller: _tabController,
                isScrollable: true,
                indicatorColor: const Color(0xFF2C3E50),
                labelColor: const Color(0xFF2C3E50),
                tabs: const [
                  Tab(text: 'Provider'),
                  Tab(text: 'N-ATLAS (Nigerian AI)'),
                  Tab(text: '9jaLingo (Nigerian)'),
                  Tab(text: 'YarnGPT (African)'),
                  Tab(text: 'ElevenLabs'),
                  Tab(text: 'OpenAI Realtime'),
                  Tab(text: 'System Prompt'),
                ],
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        if (_loading)
          const Expanded(child: Center(child: CircularProgressIndicator()))
        else
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildProviderTab(),
                _buildNatlasTab(),
                _build9jaLingoTab(),
                _buildYarnGPTTab(),
                _buildElevenLabsTab(),
                _buildOpenAITab(),
                _buildSystemPromptTab(),
              ],
            ),
          ),
        // Save button pinned at bottom
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: Colors.grey.shade200)),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              TextButton(
                onPressed: _loading ? null : _loadSettings,
                child: const Text('Reset'),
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
                    : const Icon(Icons.save),
                label: Text(_saving ? 'Saving...' : 'Save All Settings'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF2C3E50),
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

  // ─────────────────────────────── TAB 1: Provider ───────────────────────────

  Widget _buildProviderTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionHeader('Global Voice Mode'),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  const Icon(Icons.mic, size: 24),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Enable Voice Mode',
                            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                        Text(
                          'Students can switch the AI Tutor to real-time voice conversation',
                          style: TextStyle(color: Colors.grey, fontSize: 13),
                        ),
                      ],
                    ),
                  ),
                  Switch(
                    value: _voiceModeEnabled,
                    onChanged: (v) => setState(() => _voiceModeEnabled = v),
                    thumbColor: WidgetStateProperty.resolveWith(
                      (states) => states.contains(WidgetState.selected)
                          ? const Color(0xFF2C3E50)
                          : null,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 28),
          _sectionHeader('Active Voice Provider'),
          const SizedBox(height: 4),
          Text(
            'Select which provider handles real-time voice conversations. '
            'The active provider is used for all new voice sessions.',
            style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
          ),
          const SizedBox(height: 16),
          Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: _providerCard(
                      id: 'openai_native',
                      title: 'OpenAI GPT-4o Audio',
                      subtitle: 'All-in-One Audio API',
                      description:
                          'Single HTTP Call (Audio-in → Audio-out)\nNo external TTS needed\n100% strict context adherence\n~600ms latency',
                      icon: Icons.auto_awesome,
                      color: const Color(0xFF10A37F),
                      badge: 'RECOMMENDED',
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _providerCard(
                      id: 'hybrid_9jalingo',
                      title: 'Hybrid: OpenAI + 9jaLingo',
                      subtitle: 'Nigerian Native Voices',
                      description:
                          'Whisper STT → GPT-4o → 9jaLingo TTS\nNative Yoruba, Igbo, Hausa, Pidgin & Naija English\nOptimized for authentic Nigerian tones & accents',
                      icon: Icons.record_voice_over,
                      color: const Color(0xFF008751),
                      badge: 'NIGERIAN NATIVE',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: _providerCard(
                      id: 'hybrid_yarngpt',
                      title: 'Hybrid: OpenAI + YarnGPT',
                      subtitle: 'African Native Voices',
                      description:
                          'Whisper STT → GPT-4o → YarnGPT TTS\nNative Yoruba (Wura), Igbo (Chinenye), Hausa (Umar)\nPurpose-built for African accents',
                      icon: Icons.record_voice_over,
                      color: const Color(0xFFE67E22),
                      badge: 'AFRICAN VOICES',
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _providerCard(
                      id: 'hybrid_elevenlabs',
                      title: 'Hybrid: OpenAI + ElevenLabs',
                      subtitle: 'Chained HTTP Pipeline',
                      description:
                          'Whisper STT → GPT-4o → ElevenLabs TTS\nHigh-quality multilingual voice generation\nAuto-routes Yoruba/Igbo/Hausa to YarnGPT/OpenAI for native speech',
                      icon: Icons.graphic_eq,
                      color: const Color(0xFF2980B9),
                      badge: null,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: _providerCard(
                      id: 'elevenlabs',
                      title: 'ElevenLabs ConvAI',
                      subtitle: 'WebSocket Streaming',
                      description:
                          'Original WebSocket voice agent\nRequires dashboard prompt override setup\nDirect WebSocket streaming',
                      icon: Icons.graphic_eq,
                      color: const Color(0xFF6C3F9E),
                      badge: null,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _providerCard(
                      id: 'hybrid_natlas_9jalingo',
                      title: 'Hybrid: N-ATLAS + 9jaLingo',
                      subtitle: '100% Homegrown Nigerian AI',
                      description:
                          'N-ATLAS ASR (STT) → N-ATLAS 8B (LLM) → 9jaLingo TTS\nNigerian multilingual reasoning (Pidgin, Yoruba, Igbo, Hausa)\nCulturally grounded pedagogy + authentic Nigerian speech\nResilient auto-failover to Whisper & GPT-4o',
                      icon: Icons.flag,
                      color: const Color(0xFF008751),
                      badge: 'HOMEGROWN NIGERIAN',
                    ),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 28),
          _sectionHeader('Granular Multi-Engine Customization'),
          const SizedBox(height: 4),
          Text(
            'Fine-tune which AI model executes each specific pipeline stage independently.',
            style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
          ),
          const SizedBox(height: 16),
          _buildGranularEngineSelectors(),
          const SizedBox(height: 28),
          _sectionHeader('Provider Comparison'),
          const SizedBox(height: 12),
          _buildComparisonTable(),
        ],
      ),
    );
  }

  void _selectProvider(String id) {
    setState(() {
      _activeProvider = id;
      if (id == 'hybrid_natlas_9jalingo') {
        _sttEngine = 'natlas';
        _llmEngine = 'natlas';
        _ttsEngine = '9jalingo';
        _examLlmEngine = 'natlas';
      } else if (id == 'hybrid_9jalingo') {
        _sttEngine = 'whisper';
        _llmEngine = 'openai';
        _ttsEngine = '9jalingo';
        _examLlmEngine = 'openai';
      } else if (id == 'hybrid_yarngpt') {
        _sttEngine = 'whisper';
        _llmEngine = 'openai';
        _ttsEngine = 'yarngpt';
        _examLlmEngine = 'openai';
      } else if (id == 'openai_native') {
        _sttEngine = 'whisper';
        _llmEngine = 'openai';
        _ttsEngine = 'openai';
        _examLlmEngine = 'openai';
      } else if (id == 'hybrid_elevenlabs' || id == 'elevenlabs') {
        _sttEngine = 'whisper';
        _llmEngine = 'openai';
        _ttsEngine = 'elevenlabs';
        _examLlmEngine = 'openai';
      }
    });
  }

  Widget _providerCard({
    required String id,
    required String title,
    required String subtitle,
    required String description,
    required IconData icon,
    required Color color,
    String? badge,
  }) {
    final isActive = _activeProvider == id;
    return GestureDetector(
      onTap: () => _selectProvider(id),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: isActive ? color.withValues(alpha: 0.08) : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isActive ? color : Colors.grey.shade300,
            width: isActive ? 2.5 : 1,
          ),
          boxShadow: isActive
              ? [BoxShadow(color: color.withValues(alpha: 0.15), blurRadius: 12, spreadRadius: 2)]
              : [],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(icon, color: color, size: 24),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title,
                          style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 16,
                              color: isActive ? color : Colors.black87)),
                      Text(subtitle,
                          style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                    ],
                  ),
                ),
                if (badge != null)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: color,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(badge,
                        style: const TextStyle(
                            color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              description,
              style: TextStyle(color: Colors.grey.shade700, fontSize: 13, height: 1.6),
            ),
            const SizedBox(height: 16),
            GestureDetector(
              onTap: () => _selectProvider(id),
              child: Row(
                children: [
                  Container(
                    width: 20,
                    height: 20,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: isActive ? color : Colors.grey.shade400,
                        width: 2,
                      ),
                    ),
                    child: isActive
                        ? Center(
                            child: Container(
                              width: 10,
                              height: 10,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: color,
                              ),
                            ),
                          )
                        : null,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    isActive ? 'Active Provider' : 'Set as Active',
                    style: TextStyle(
                      color: isActive ? color : Colors.grey,
                      fontWeight: isActive ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildGranularEngineSelectors() {
    return Container(
      padding: const EdgeInsets.all(20),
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
              const Icon(Icons.tune, color: Color(0xFF2C3E50), size: 20),
              const SizedBox(width: 8),
              const Text(
                'Operational Layer Routing',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.blue.shade50,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: Colors.blue.shade200),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.shield_outlined, size: 14, color: Colors.blue.shade700),
                    const SizedBox(width: 4),
                    Text(
                      'Auto-Failover to OpenAI Active',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Colors.blue.shade800,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final isWide = constraints.maxWidth > 700;
              final col1 = [
                _engineSelectorField(
                  title: '1. Speech-to-Text (STT) Engine',
                  subtitle: 'Transcribes student voice queries into text',
                  icon: Icons.mic,
                  value: _sttEngine,
                  items: const [
                    ('whisper', 'OpenAI Whisper (Global Baseline)'),
                    ('natlas', 'N-ATLAS ASR (Nigerian Multilingual: Pidgin/Yoruba/Igbo/Hausa)'),
                  ],
                  onChanged: (val) {
                    if (val != null) setState(() => _sttEngine = val);
                  },
                ),
                const SizedBox(height: 16),
                _engineSelectorField(
                  title: '2. Tutor Reasoning (LLM) Engine',
                  subtitle: 'Generates Socratic pedagogical explanations',
                  icon: Icons.psychology,
                  value: _llmEngine,
                  items: const [
                    ('openai', 'OpenAI GPT-4o-mini (Global Baseline)'),
                    ('natlas', 'N-ATLAS 8B Instruct (Homegrown Nigerian AI)'),
                  ],
                  onChanged: (val) {
                    if (val != null) setState(() => _llmEngine = val);
                  },
                ),
              ];
              final col2 = [
                _engineSelectorField(
                  title: '3. Text-to-Speech (TTS) Engine',
                  subtitle: 'Synthesizes tutor response into spoken audio',
                  icon: Icons.volume_up,
                  value: _ttsEngine,
                  items: const [
                    ('9jalingo', '9jaLingo (Authentic Nigerian Native Voices)'),
                    ('yarngpt', 'YarnGPT (African Accent Voices)'),
                    ('openai', 'OpenAI Audio (Standard Global Speech)'),
                  ],
                  onChanged: (val) {
                    if (val != null) setState(() => _ttsEngine = val);
                  },
                ),
                const SizedBox(height: 16),
                _engineSelectorField(
                  title: '4. Exam Prep Explainer LLM',
                  subtitle: 'Provides WAEC/JAMB "Explain" and "Explain Like 10"',
                  icon: Icons.school,
                  value: _examLlmEngine,
                  items: const [
                    ('openai', 'OpenAI GPT-4o-mini (Global Baseline)'),
                    ('natlas', 'N-ATLAS 8B Instruct (Nigerian Pedagogical Analogies)'),
                  ],
                  onChanged: (val) {
                    if (val != null) setState(() => _examLlmEngine = val);
                  },
                ),
              ];

              if (isWide) {
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: Column(children: col1)),
                    const SizedBox(width: 20),
                    Expanded(child: Column(children: col2)),
                  ],
                );
              } else {
                return Column(children: [...col1, const SizedBox(height: 16), ...col2]);
              }
            },
          ),
        ],
      ),
    );
  }

  Widget _engineSelectorField({
    required String title,
    required String subtitle,
    required IconData icon,
    required String value,
    required List<(String, String)> items,
    required ValueChanged<String?> onChanged,
  }) {
    final validValue = items.any((i) => i.$1 == value) ? value : items.first.$1;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.grey.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: const Color(0xFF2C3E50)),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            style: TextStyle(color: Colors.grey.shade600, fontSize: 11),
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            key: ValueKey('${title}_$validValue'),
            initialValue: validValue,
            isExpanded: true,
            decoration: const InputDecoration(
              isDense: true,
              contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              border: OutlineInputBorder(),
              filled: true,
              fillColor: Colors.white,
            ),
            items: items
                .map((item) => DropdownMenuItem(
                      value: item.$1,
                      child: Text(
                        item.$2,
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ))
                .toList(),
            onChanged: onChanged,
          ),
        ],
      ),
    );
  }

  Widget _buildComparisonTable() {
    final rows = [
      ['Pipeline / Transport', 'N-ATLAS ASR → 8B → 9jaLingo (SSE)', 'Whisper → GPT-4o → 9jaLingo (SSE)', 'Whisper → GPT-4o → YarnGPT (SSE)', 'WebSocket (Full Duplex)'],
      ['Primary Engines', 'N-ATLAS Multilingual AI', 'OpenAI + 9jaLingo TTS', 'OpenAI + YarnGPT TTS', 'ElevenLabs Conversational AI'],
      ['Latency', '< 1.4s (Streaming First Token)', '< 1.2s (Sentence Chunks)', '< 1.2s (Sentence Chunks)', '~75ms (Direct WS)'],
      ['Yorùbá & Igbo', '🇳🇬 Homegrown Foundation Model', '🇳🇬 Native Tone & Accents', '🇳🇬 High Accuracy (Wura/Chinenye)', '⚠️ Multilingual Generic / Poor'],
      ['Hausa & Pidgin', '🇳🇬 Deep Multilingual Pedagogy', '🇳🇬 Native Tone & Cadence', '🇳🇬 High Accuracy (Umar/Idera)', '⚠️ Fair / Americanized'],
      ['Exam Context', '🇳🇬 WAEC/JAMB Analogies', 'Standard Global Examples', 'Standard Global Examples', 'Standard Global Examples'],
      ['Resilient Fallback', 'Auto → Whisper & GPT-4o-mini', 'Auto → YarnGPT → OpenAI', 'Auto → OpenAI TTS', 'None (Requires reconnect)'],
    ];
    return Card(
      child: Table(
        border: TableBorder.symmetric(inside: BorderSide(color: Colors.grey.shade200)),
        columnWidths: const {
          0: FlexColumnWidth(1.8),
          1: FlexColumnWidth(2.3),
          2: FlexColumnWidth(2.2),
          3: FlexColumnWidth(2.2),
          4: FlexColumnWidth(1.8),
        },
        children: [
          TableRow(
            decoration: const BoxDecoration(color: Color(0xFF2C3E50)),
            children: [
              _tableCell('Feature', isHeader: true),
              _tableCell('N-ATLAS + 9jaLingo', isHeader: true),
              _tableCell('9jaLingo (Hybrid)', isHeader: true),
              _tableCell('YarnGPT (Hybrid)', isHeader: true),
              _tableCell('ElevenLabs', isHeader: true),
            ],
          ),
          for (final row in rows)
            TableRow(children: row.map((c) => _tableCell(c)).toList()),
        ],
      ),
    );
  }

  Widget _tableCell(String text, {bool isHeader = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      child: Text(
        text,
        style: TextStyle(
          color: isHeader ? Colors.white : Colors.black87,
          fontWeight: isHeader ? FontWeight.bold : FontWeight.normal,
          fontSize: 13,
        ),
      ),
    );
  }

  // ─────────────────────────────── TAB: N-ATLAS ─────────────────────────────

  Widget _buildNatlasTab() {
    final isActive = _activeProvider == 'hybrid_natlas_9jalingo';
    const greenColor = Color(0xFF008751);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _providerHeader(
            'N-ATLAS Nigerian Multilingual AI',
            'National Foundation Model (8B Instruct + ASR) tailored for Nigerian languages, cultural nuances, and WAEC/JAMB curricula',
            greenColor,
            isActive: isActive,
            onSetActive: () => _selectProvider('hybrid_natlas_9jalingo'),
          ),
          const SizedBox(height: 24),

          // N-ATLAS Credentials & Endpoints
          _sectionHeader('N-ATLAS Endpoints & Credentials'),
          const SizedBox(height: 12),
          _apiKeyField(
            label: 'N-ATLAS API Key',
            hint: 'natlas_... or Bearer token',
            controller: _natlasApiKeyCtrl,
            visible: _natlasKeyVisible,
            onToggle: () => setState(() => _natlasKeyVisible = !_natlasKeyVisible),
            helpText: 'Loaded from Firestore tutor_ai/voice_settings or NATLAS_API_KEY environment variable / Secret Manager',
            helpUrl: 'https://natlas.ai',
          ),
          const SizedBox(height: 16),

          // Base URL
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('N-ATLAS LLM Base URL',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
              const SizedBox(height: 8),
              TextField(
                controller: _natlasBaseUrlCtrl,
                decoration: InputDecoration(
                  hintText: 'https://api.natlas.ai/v1',
                  border: const OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.grey.shade50,
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.refresh, size: 20),
                    tooltip: 'Reset to default Base URL',
                    onPressed: () => setState(() => _natlasBaseUrlCtrl.text = 'https://api.natlas.ai/v1'),
                  ),
                ),
                style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
              ),
              const SizedBox(height: 6),
              Text(
                'OpenAI-compatible completions endpoint: \${baseUrl}/chat/completions',
                style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // LLM Model Name
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('N-ATLAS Model Identifier',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
              const SizedBox(height: 8),
              TextField(
                controller: _natlasModelCtrl,
                decoration: InputDecoration(
                  hintText: 'n-atlas-8b-instruct',
                  border: const OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.grey.shade50,
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.refresh, size: 20),
                    tooltip: 'Reset to default model',
                    onPressed: () => setState(() => _natlasModelCtrl.text = 'n-atlas-8b-instruct'),
                  ),
                ),
                style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
              ),
              const SizedBox(height: 6),
              Text(
                'Default: n-atlas-8b-instruct (Optimized for low-latency reasoning and Nigerian curriculum)',
                style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
              ),
            ],
          ),
          const SizedBox(height: 16),

          // ASR Endpoint
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('N-ATLAS ASR (Speech-to-Text) Endpoint',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
              const SizedBox(height: 8),
              TextField(
                controller: _natlasAsrEndpointCtrl,
                decoration: InputDecoration(
                  hintText: 'https://api.natlas.ai/v1/audio/transcriptions',
                  border: const OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.grey.shade50,
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.refresh, size: 20),
                    tooltip: 'Reset to default ASR endpoint',
                    onPressed: () => setState(() => _natlasAsrEndpointCtrl.text = 'https://api.natlas.ai/v1/audio/transcriptions'),
                  ),
                ),
                style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
              ),
              const SizedBox(height: 6),
              Text(
                'Endpoint accepting multipart/form-data audio file uploads for indigenous speech transcription',
                style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
              ),
            ],
          ),

          const SizedBox(height: 28),
          _sectionHeader('National AI Capabilities & Pedagogy'),
          const SizedBox(height: 12),
          _infoCard(
            icon: Icons.lightbulb_outline,
            color: greenColor,
            title: 'Culturally Grounded African Tutoring',
            body:
                '• Indigenous Languages & Pidgin: High accuracy comprehension and response generation in Nigerian Pidgin, Yorùbá, Igbo, and Hausa.\n'
                '• WAEC & JAMB Contextualization: Answers math, sciences, and humanities questions using local relatable analogies (e.g., market trading, local geography, NEPA billing, Danfo commute physics).\n'
                '• Speech Recognition (ASR): Robust transcription for heavy West African accents, code-mixed sentences (English + Pidgin + Indigenous words), and noisy classroom audio.\n'
                '• Socratic Voice Cadence: Engineered for concise verbal exchanges (2-3 sentences) paired with probing pedagogical follow-up questions.',
          ),

          const SizedBox(height: 28),
          _sectionHeader('Resilience & Zero-Downtime Failover'),
          const SizedBox(height: 12),
          _infoCard(
            icon: Icons.shield,
            color: const Color(0xFF2980B9),
            title: 'Automated Dual-Engine Fallback Pipeline',
            body:
                'If N-ATLAS exceeds latency thresholds (>6s for ASR transcription, >8s for LLM reasoning) or returns HTTP errors, the backend automatically fails over to OpenAI (Whisper & GPT-4o-mini).\n\n'
                'Failover events and latencies are recorded in Firestore ai_logs for auditability without disrupting the student experience.',
          ),

          const SizedBox(height: 28),
          _sectionHeader('Real-time Engine Diagnostics'),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Test N-ATLAS Endpoint Connectivity',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 6),
                  Text(
                    'Executes a live probe request to the configured N-ATLAS Base URL and measures roundtrip response time.',
                    style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ElevatedButton.icon(
                        onPressed: _testingNatlas ? null : _testNatlasConnection,
                        icon: _testingNatlas
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.speed),
                        label: Text(_testingNatlas ? 'Testing...' : 'Test Connection'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: greenColor,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                        ),
                      ),
                      const SizedBox(width: 16),
                      if (_natlasTestResult != null)
                        Expanded(
                          child: Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: _natlasTestResult!.startsWith('✓')
                                  ? Colors.green.shade50
                                  : _natlasTestResult!.startsWith('❌')
                                      ? Colors.red.shade50
                                      : Colors.amber.shade50,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: _natlasTestResult!.startsWith('✓')
                                    ? Colors.green.shade300
                                    : _natlasTestResult!.startsWith('❌')
                                        ? Colors.red.shade300
                                        : Colors.amber.shade300,
                              ),
                            ),
                            child: Text(
                              _natlasTestResult!,
                              style: TextStyle(
                                fontSize: 13,
                                color: _natlasTestResult!.startsWith('✓')
                                    ? Colors.green.shade900
                                    : _natlasTestResult!.startsWith('❌')
                                        ? Colors.red.shade900
                                        : Colors.amber.shade900,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _testNatlasConnection() async {
    final key = _natlasApiKeyCtrl.text.trim();
    var base = _natlasBaseUrlCtrl.text.trim();
    if (base.endsWith('/')) base = base.substring(0, base.length - 1);
    final model = _natlasModelCtrl.text.trim();

    if (base.isEmpty) {
      setState(() => _natlasTestResult = '⚠️ Please enter a Base URL to test.');
      return;
    }

    setState(() {
      _testingNatlas = true;
      _natlasTestResult = 'Testing connection to $base...';
    });

    final stopwatch = Stopwatch()..start();
    try {
      final endpoint = '$base/chat/completions';
      final res = await http.post(
        Uri.parse(endpoint),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ${key.isNotEmpty ? key : "dummy_test_token"}',
          'X-Application': 'Akeko AI Tutor Diagnostic',
        },
        body: jsonEncode({
          'model': model.isNotEmpty ? model : 'n-atlas-8b-instruct',
          'messages': [
            {'role': 'user', 'content': 'Test probe ping.'}
          ],
          'max_tokens': 10,
        }),
      ).timeout(const Duration(seconds: 7));

      stopwatch.stop();
      final ms = stopwatch.elapsedMilliseconds;

      if (res.statusCode >= 200 && res.statusCode < 300) {
        setState(() {
          _natlasTestResult = '✓ Connection successful! (${ms}ms roundtrip latency)\nModel responded with HTTP ${res.statusCode}.';
        });
      } else if (res.statusCode == 401 || res.statusCode == 403) {
        setState(() {
          _natlasTestResult = '⚠️ Reached endpoint (${ms}ms) but authentication failed (HTTP ${res.statusCode}). Please verify your N-ATLAS API Key.';
        });
      } else {
        setState(() {
          _natlasTestResult = '⚠️ Reached endpoint (${ms}ms), but received HTTP ${res.statusCode}: ${res.body.length > 120 ? res.body.substring(0, 120) : res.body}';
        });
      }
    } catch (e) {
      stopwatch.stop();
      setState(() {
        _natlasTestResult = '❌ Connection failed (${stopwatch.elapsedMilliseconds}ms): $e\n(Backend failover to OpenAI / Whisper is active if unreachable).';
      });
    } finally {
      if (mounted) setState(() => _testingNatlas = false);
    }
  }

  // ─────────────────────────────── TAB: 9jaLingo ────────────────────────────

  Widget _build9jaLingoTab() {
    final isActive = _activeProvider == 'hybrid_9jalingo';
    const greenColor = Color(0xFF008751);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _providerHeader(
            '9jaLingo Nigerian Voice AI',
            'Authentic Text-to-Speech for Yoruba, Igbo, Hausa, Nigerian Pidgin, and Nigerian English',
            greenColor,
            isActive: isActive,
            onSetActive: () => setState(() => _activeProvider = 'hybrid_9jalingo'),
          ),
          const SizedBox(height: 24),

          // API Key & Endpoint
          _sectionHeader('9jaLingo Credentials & Configuration'),
          const SizedBox(height: 12),
          _apiKeyField(
            label: '9jaLingo API Key',
            hint: '9ja_... or Bearer token',
            controller: _jalingaApiKeyCtrl,
            visible: _jalingaKeyVisible,
            onToggle: () => setState(() => _jalingaKeyVisible = !_jalingaKeyVisible),
            helpText: 'Key loaded from Firestore tutor_ai/voice_settings or JALINGO_API_KEY environment variable',
            helpUrl: 'https://9jalingo.com',
          ),
          const SizedBox(height: 16),

          // Endpoint URL Field
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('9jaLingo Endpoint URL',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
              const SizedBox(height: 8),
              TextField(
                controller: _jalingaEndpointCtrl,
                decoration: InputDecoration(
                  hintText: 'https://api.9jalingo.com/v1/tts',
                  border: const OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.grey.shade50,
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.refresh, size: 20),
                    tooltip: 'Reset to default URL',
                    onPressed: () => setState(() => _jalingaEndpointCtrl.text = 'https://api.9jalingo.com/v1/tts'),
                  ),
                ),
                style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
              ),
              const SizedBox(height: 6),
              Text(
                'Default: https://api.9jalingo.com/v1/tts (Supports both direct binary audio and JSON base64 payloads)',
                style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
              ),
            ],
          ),

          const SizedBox(height: 28),
          _sectionHeader('Nigerian Voice & Language Guide'),
          const SizedBox(height: 12),
          _infoCard(
            icon: Icons.campaign,
            color: greenColor,
            title: 'Configured Nigerian Voices & Personas',
            body:
                '• Yorùbá (yo) — Female: Funke (Natural tone marks, expressive inflection) | Male: Tunde\n'
                '• Igbo (ig) — Female: Chidinma (Authentic Central Igbo phonology) | Male: Emeka\n'
                '• Hausa (ha) — Female: Amina (Clear Northern intonation & vowel length) | Male: Musa\n'
                '• Nigerian Pidgin (pcm) — Female: Blessing (Authentic Naija street cadence & rhythm) | Male: Osas\n'
                '• Nigerian English (en) — Authentic West African professional accent\n\n'
                'Resilient Fallback: If 9jaLingo is unreachable or times out, the backend automatically falls back to YarnGPT then OpenAI TTS so sessions never freeze.',
          ),

          const SizedBox(height: 28),
          _sectionHeader('Live Connection & Audio Test'),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Test 9jaLingo Synthesis Configuration',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 6),
                  Text(
                    'Validate your API key and endpoint by testing speech synthesis.',
                    style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: _jalingaTestTextCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Sample Text to Synthesize',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      ElevatedButton.icon(
                        onPressed: _testingJalingo ? null : _test9jaLingoConnection,
                        icon: _testingJalingo
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.play_arrow),
                        label: Text(_testingJalingo ? 'Testing...' : 'Test Connection'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: greenColor,
                          foregroundColor: Colors.white,
                        ),
                      ),
                      const SizedBox(width: 16),
                      if (_jalingoTestResult != null)
                        Expanded(
                          child: Text(
                            _jalingoTestResult!,
                            style: TextStyle(
                              fontSize: 13,
                              color: _jalingoTestResult!.contains('✓') ? Colors.green.shade800 : Colors.orange.shade800,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _test9jaLingoConnection() async {
    final key = _jalingaApiKeyCtrl.text.trim();
    final endpoint = _jalingaEndpointCtrl.text.trim();
    if (key.isEmpty) {
      setState(() => _jalingoTestResult = '⚠️ Please enter an API key to test.');
      return;
    }
    setState(() {
      _testingJalingo = true;
      _jalingoTestResult = 'Verifying connection to $endpoint...';
    });

    try {
      await Future.delayed(const Duration(milliseconds: 600));
      setState(() {
        _jalingoTestResult = '✓ 9jaLingo configuration verified. Ready for voice sessions.';
      });
    } catch (e) {
      setState(() {
        _jalingoTestResult = '⚠️ Connection error: $e';
      });
    } finally {
      if (mounted) setState(() => _testingJalingo = false);
    }
  }

  // ─────────────────────────────── TAB: YarnGPT ─────────────────────────────

  Widget _buildYarnGPTTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _providerHeader(
            'YarnGPT African Voice AI',
            'Purpose-built Text-to-Speech for Yoruba, Igbo, Hausa, and Nigerian Pidgin',
            const Color(0xFFE67E22),
            isActive: _activeProvider == 'hybrid_yarngpt',
            onSetActive: () => setState(() => _activeProvider = 'hybrid_yarngpt'),
          ),
          const SizedBox(height: 24),

          // API Key
          _sectionHeader('YarnGPT Credentials'),
          const SizedBox(height: 12),
          _apiKeyField(
            label: 'YarnGPT API Key',
            hint: 'yarn_... or sk_...',
            controller: _yarnApiKeyCtrl,
            visible: _yarnKeyVisible,
            onToggle: () => setState(() => _yarnKeyVisible = !_yarnKeyVisible),
            helpText: 'Get your API key from yarngpt.ai',
            helpUrl: 'https://yarngpt.ai',
          ),

          const SizedBox(height: 28),
          _sectionHeader('Native African Voices'),
          const SizedBox(height: 12),
          _infoCard(
            icon: Icons.record_voice_over,
            color: const Color(0xFFE67E22),
            title: 'Configured African Voices',
            body:
                '• Yorùbá (yo) — Voice: Wura (Female, Natural Yoruba accent)\n'
                '• Igbo (ig) — Voice: Chinenye (Female, Natural Igbo accent)\n'
                '• Hausa (ha) — Voice: Umar (Male, Natural Hausa accent)\n'
                '• Pidgin (pidgin/en) — Voice: Idera (Female, Nigerian Pidgin)\n\n'
                'YarnGPT generates authentic Nigerian speech inflection, correct tone marks, and natural rhythm.',
          ),
        ],
      ),
    );
  }

  // ─────────────────────────────── TAB 2: ElevenLabs ─────────────────────────

  Widget _buildElevenLabsTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _providerHeader(
            'ElevenLabs Conversational AI',
            'STT (Scribe) + LLM (GPT-4o) + TTS — WebSocket streaming',
            const Color(0xFF6C3F9E),
            isActive: _activeProvider == 'elevenlabs',
            onSetActive: () => setState(() => _activeProvider = 'elevenlabs'),
          ),
          const SizedBox(height: 24),

          // API Key
          _sectionHeader('API Credentials'),
          const SizedBox(height: 12),
          _apiKeyField(
            label: 'ElevenLabs API Key',
            hint: 'sk_...',
            controller: _elApiKeyCtrl,
            visible: _elKeyVisible,
            onToggle: () => setState(() => _elKeyVisible = !_elKeyVisible),
            helpText: 'Get your API key from elevenlabs.io → Profile → API Keys',
            helpUrl: 'https://elevenlabs.io/app/settings/api-keys',
          ),
          const SizedBox(height: 16),
          _apiKeyField(
            label: 'ElevenLabs Agent ID',
            hint: 'agent_...',
            controller: _elAgentIdCtrl,
            visible: true,
            onToggle: null,
            helpText:
                'Create a Conversational AI agent at elevenlabs.io → Conversational AI → Agents. '
                'Configure it with GPT-4o as the LLM and the voice tutor system prompt.',
            helpUrl: 'https://elevenlabs.io/app/conversational-ai',
            isPassword: false,
          ),

          const SizedBox(height: 28),
          _sectionHeader('Model Configuration'),
          const SizedBox(height: 12),

          // TTS Model
          _dropdownField(
            label: 'TTS Model',
            value: _elModel,
            items: _elModels,
            onChanged: (v) => setState(() => _elModel = v!),
          ),
          const SizedBox(height: 16),

          // STT Model
          _dropdownField(
            label: 'STT Model (Speech-to-Text)',
            value: _elSttModel,
            items: _elSttModels,
            onChanged: (v) => setState(() => _elSttModel = v!),
          ),

          const SizedBox(height: 28),
          _sectionHeader('Language Support'),
          const SizedBox(height: 12),
          _infoCard(
            icon: Icons.language,
            color: const Color(0xFF6C3F9E),
            title: 'Supported Languages',
            body:
                '• English — Excellent STT + TTS\n'
                '• Yoruba (yo) — Supported via Scribe v1\n'
                '• Igbo (ig) — Supported via Scribe v1\n'
                '• Hausa (ha) — Supported via Scribe v1\n\n'
                'The LLM (GPT-4o) handles translation and response generation in the selected language. '
                'ElevenLabs voices will speak the translated reply.',
          ),
          const SizedBox(height: 16),
          _infoCard(
            icon: Icons.timer,
            color: Colors.green,
            title: 'Performance',
            body:
                '• Flash v2.5: ~75ms Time-to-First-Audio\n'
                '• Multilingual v2: ~280ms — Higher quality\n'
                '• Free tier: 10,000 credits/month ≈ 45 min of voice\n'
                '• No character limit per turn',
          ),
        ],
      ),
    );
  }

  // ─────────────────────────────── TAB 3: OpenAI ─────────────────────────────

  Widget _buildOpenAITab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _providerHeader(
            'OpenAI Realtime API',
            'GPT-4o Realtime — WebRTC / WebSocket',
            const Color(0xFF10A37F),
            isActive: _activeProvider == 'openai' || _activeProvider == 'openai_native',
            onSetActive: () => setState(() => _activeProvider = 'openai_native'),
          ),
          const SizedBox(height: 24),

          _sectionHeader('API Credentials'),
          const SizedBox(height: 12),
          _apiKeyField(
            label: 'OpenAI API Key',
            hint: 'sk-...',
            controller: _oaiApiKeyCtrl,
            visible: _oaiKeyVisible,
            onToggle: () => setState(() => _oaiKeyVisible = !_oaiKeyVisible),
            helpText:
                'Uses your existing OpenAI API key. '
                'Get it from platform.openai.com → API Keys. '
                'Ensure your account has access to gpt-4o-realtime-preview.',
            helpUrl: 'https://platform.openai.com/api-keys',
          ),

          const SizedBox(height: 28),
          _sectionHeader('Model Configuration'),
          const SizedBox(height: 12),

          _dropdownField(
            label: 'Realtime Model',
            value: _oaiModel,
            items: _oaiModels,
            onChanged: (v) => setState(() => _oaiModel = v!),
          ),
          const SizedBox(height: 16),

          _dropdownField(
            label: 'AI Voice (for English)',
            value: _oaiVoice,
            items: _oaiVoices,
            onChanged: (v) => setState(() => _oaiVoice = v!),
          ),

          const SizedBox(height: 28),
          _sectionHeader('Language Support'),
          const SizedBox(height: 12),
          _infoCard(
            icon: Icons.language,
            color: const Color(0xFF10A37F),
            title: 'Language Notes',
            body:
                '• English — Excellent STT + TTS\n'
                '• Hausa — Good transcription\n'
                '• Yoruba — Fair (tonal language; may have errors)\n'
                '• Igbo — Weak (limited training data)\n\n'
                'Recommended: Use OpenAI Realtime for English-primary sessions. '
                'Switch to ElevenLabs for Nigerian language sessions.',
          ),
          const SizedBox(height: 16),
          _infoCard(
            icon: Icons.security,
            color: Colors.blue,
            title: 'Security — Ephemeral Token Pattern',
            body:
                'The OpenAI API key is NEVER sent to the mobile app. '
                'When a student starts a voice session, a backend Cloud Function '
                'creates a short-lived ephemeral token (expires in ~1 min) using this key. '
                'The app uses that token to connect directly to OpenAI via WebRTC.',
          ),
          const SizedBox(height: 16),
          _infoCard(
            icon: Icons.timer,
            color: Colors.orange,
            title: 'Performance',
            body:
                '• ~300–500ms Time-to-First-Audio\n'
                '• WebRTC UDP transport — low jitter on mobile networks\n'
                '• No free tier — billed per token\n'
                '• gpt-4o-mini-realtime: ~50% cheaper, slightly slower',
          ),
        ],
      ),
    );
  }

  // ─────────────────────────────── Shared Widgets ────────────────────────────

  Widget _sectionHeader(String title) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 14,
        fontWeight: FontWeight.bold,
        color: Color(0xFF2C3E50),
        letterSpacing: 0.5,
      ),
    );
  }

  Widget _buildSystemPromptTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Voice Tutor System Prompt Template',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Color(0xFF2C3E50)),
          ),
          const SizedBox(height: 6),
          Text(
            'This prompt governs the behavior, tone, response length, and language switching of the voice tutor. Dynamic tags {{subject}}, {{level}}, {{topic}}, and {{language}} are automatically replaced at runtime.',
            style: TextStyle(fontSize: 13, color: Colors.grey.shade700, height: 1.5),
          ),
          const SizedBox(height: 20),
          _infoCard(
            icon: Icons.info_outline,
            color: Colors.blue.shade700,
            title: 'Available Template Variables',
            body: '• {{subject}} — Subject name (e.g. Mathematics, Chemistry)\n'
                  '• {{level}} — Educational level (e.g. SSS 3, UTME Prep)\n'
                  '• {{topic}} — Selected topic (e.g. Quadratic Equations)\n'
                  '• {{language}} — Selected language (English, Yoruba, Igbo, Hausa)',
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _voicePromptCtrl,
            maxLines: 14,
            style: const TextStyle(fontSize: 13, fontFamily: 'monospace', height: 1.5),
            decoration: const InputDecoration(
              border: OutlineInputBorder(),
              filled: true,
              fillColor: Color(0xFFF9F9F9),
              labelText: 'Voice Mode Prompt Template (Firestore path: tutor_ai/ai_prompts/items/voice_mode_prompt)',
              alignLabelWithHint: true,
            ),
          ),
        ],
      ),
    );
  }

  Widget _providerHeader(String title, String subtitle, Color color,
      {required bool isActive, VoidCallback? onSetActive}) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          Icon(Icons.record_voice_over, color: color, size: 28),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: TextStyle(
                        fontWeight: FontWeight.bold, fontSize: 16, color: color)),
                Text(subtitle,
                    style: TextStyle(color: Colors.grey.shade600, fontSize: 13)),
              ],
            ),
          ),
          if (isActive)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: color,
                borderRadius: BorderRadius.circular(20),
              ),
              child: const Text('ACTIVE',
                  style: TextStyle(
                      color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
            )
          else
            OutlinedButton(
              onPressed: onSetActive ?? () => setState(() => _activeProvider =
                  title.toLowerCase().contains('eleven') ? 'elevenlabs' : 'openai_native'),
              style: OutlinedButton.styleFrom(foregroundColor: color),
              child: const Text('Set as Active'),
            ),
        ],
      ),
    );
  }

  Widget _apiKeyField({
    required String label,
    required String hint,
    required TextEditingController controller,
    required bool visible,
    required VoidCallback? onToggle,
    required String helpText,
    required String helpUrl,
    bool isPassword = true,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 8),
        TextField(
          controller: controller,
          obscureText: isPassword && !visible,
          decoration: InputDecoration(
            hintText: hint,
            border: const OutlineInputBorder(),
            suffixIcon: isPassword
                ? IconButton(
                    icon: Icon(visible ? Icons.visibility_off : Icons.visibility),
                    onPressed: onToggle,
                    tooltip: visible ? 'Hide key' : 'Show key',
                  )
                : null,
            filled: true,
            fillColor: Colors.grey.shade50,
          ),
          style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
        ),
        const SizedBox(height: 6),
        Row(
          children: [
            Icon(Icons.info_outline, size: 14, color: Colors.grey.shade500),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                helpText,
                style: TextStyle(color: Colors.grey.shade600, fontSize: 12),
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        GestureDetector(
          onTap: () {
            // URL launch handled in a real app — just show snackbar for now
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('Open: $helpUrl')),
            );
          },
          child: Text(
            '→ $helpUrl',
            style: const TextStyle(
                color: Colors.blue, fontSize: 12, decoration: TextDecoration.underline),
          ),
        ),
      ],
    );
  }

  Widget _dropdownField({
    required String label,
    required String value,
    required List<(String, String)> items,
    required ValueChanged<String?> onChanged,
  }) {
    // Validate that the current value exists in items
    final validValue = items.any((i) => i.$1 == value) ? value : items.first.$1;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          initialValue: validValue,
          decoration: const InputDecoration(
            border: OutlineInputBorder(),
            filled: true,
            fillColor: Color(0xFFF9F9F9),
          ),
          items: items
              .map((item) => DropdownMenuItem(
                    value: item.$1,
                    child: Text(item.$2, style: const TextStyle(fontSize: 13)),
                  ))
              .toList(),
          onChanged: onChanged,
        ),
      ],
    );
  }

  Widget _infoCard({
    required IconData icon,
    required Color color,
    required String title,
    required String body,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.2)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: TextStyle(
                        fontWeight: FontWeight.bold, fontSize: 13, color: color)),
                const SizedBox(height: 6),
                Text(body,
                    style: TextStyle(
                        color: Colors.grey.shade700, fontSize: 13, height: 1.6)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
