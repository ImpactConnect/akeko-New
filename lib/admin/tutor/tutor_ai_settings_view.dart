import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Firestore path: tutor_ai/voice_settings
/// Structure:
/// {
///   active_provider: 'elevenlabs' | 'openai',
///   voice_mode_enabled: true,
///   elevenlabs: {
///     api_key: '...',
///     agent_id: '...',
///     model: 'eleven_flash_v2_5',
///     stt_model: 'scribe_v1',
///   },
///   openai: {
///     api_key: '...',
///     model: 'gpt-4o-realtime-preview',
///     voice: 'alloy',
///   },
///   language_defaults: {
///     english: 'en',
///     yoruba: 'yo',
///     igbo: 'ig',
///     hausa: 'ha',
///   },
///   updated_at: Timestamp,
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
  String _activeProvider = 'elevenlabs'; // 'elevenlabs' | 'openai'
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

  // Visibility toggles for API keys
  bool _elKeyVisible = false;
  bool _oaiKeyVisible = false;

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
    _tabController = TabController(length: 3, vsync: this);
    _loadSettings();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _elApiKeyCtrl.dispose();
    _elAgentIdCtrl.dispose();
    _oaiApiKeyCtrl.dispose();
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
        setState(() {
          _activeProvider = (data['active_provider'] as String?) ?? 'elevenlabs';
          _voiceModeEnabled = (data['voice_mode_enabled'] as bool?) ?? true;
          _elApiKeyCtrl.text = (el['api_key'] as String?) ?? '';
          _elAgentIdCtrl.text = (el['agent_id'] as String?) ?? '';
          _elModel = (el['model'] as String?) ?? 'eleven_flash_v2_5';
          _elSttModel = (el['stt_model'] as String?) ?? 'scribe_v1';
          _oaiApiKeyCtrl.text = (oai['api_key'] as String?) ?? '';
          _oaiModel = (oai['model'] as String?) ?? 'gpt-4o-realtime-preview';
          _oaiVoice = (oai['voice'] as String?) ?? 'alloy';
        });
      }
    } catch (e) {
      _showSnack('Failed to load settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _saveSettings() async {
    setState(() => _saving = true);
    try {
      await _db.doc('tutor_ai/voice_settings').set({
        'active_provider': _activeProvider,
        'voice_mode_enabled': _voiceModeEnabled,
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
        'updated_at': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      _showSnack('Voice settings saved successfully ✓');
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
                  Tab(text: 'ElevenLabs'),
                  Tab(text: 'OpenAI Realtime'),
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
                _buildElevenLabsTab(),
                _buildOpenAITab(),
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
          Row(
            children: [
              Expanded(
                child: _providerCard(
                  id: 'elevenlabs',
                  title: 'ElevenLabs',
                  subtitle: 'Conversational AI',
                  description:
                      '~75ms latency\nNative Yoruba, Igbo & Hausa STT+TTS\nWebSocket streaming\nBest for Nigerian languages',
                  icon: Icons.graphic_eq,
                  color: const Color(0xFF6C3F9E),
                  badge: 'RECOMMENDED',
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _providerCard(
                  id: 'openai',
                  title: 'OpenAI',
                  subtitle: 'Realtime API',
                  description:
                      '~300–500ms latency\nEnglish best quality\nWebRTC/WebSocket\nGPT-4o powered',
                  icon: Icons.auto_awesome,
                  color: const Color(0xFF10A37F),
                  badge: null,
                ),
              ),
            ],
          ),
          const SizedBox(height: 28),
          _sectionHeader('Provider Comparison'),
          const SizedBox(height: 12),
          _buildComparisonTable(),
        ],
      ),
    );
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
      onTap: () => setState(() => _activeProvider = id),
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
              onTap: () => setState(() => _activeProvider = id),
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

  Widget _buildComparisonTable() {
    final rows = [
      ['Latency', '~75ms', '~300–500ms'],
      ['Yoruba STT', '✅ Supported', '⚠️ Fair'],
      ['Igbo STT', '✅ Supported', '❌ Weak'],
      ['Hausa STT', '✅ Supported', '✅ Good'],
      ['English STT', '✅ Excellent', '✅ Excellent'],
      ['TTS Voices', 'Multilingual v3', 'OpenAI voices'],
      ['Free Tier', '10k credits/mo', 'None'],
      ['Character limit', 'None', 'None'],
    ];
    return Card(
      child: Table(
        border: TableBorder.symmetric(inside: BorderSide(color: Colors.grey.shade200)),
        columnWidths: const {
          0: FlexColumnWidth(2),
          1: FlexColumnWidth(1.5),
          2: FlexColumnWidth(1.5),
        },
        children: [
          TableRow(
            decoration: const BoxDecoration(color: Color(0xFF2C3E50)),
            children: [
              _tableCell('Feature', isHeader: true),
              _tableCell('ElevenLabs', isHeader: true),
              _tableCell('OpenAI Realtime', isHeader: true),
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
            isActive: _activeProvider == 'openai',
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

  Widget _providerHeader(String title, String subtitle, Color color,
      {required bool isActive}) {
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
              onPressed: () => setState(() => _activeProvider =
                  title.toLowerCase().contains('eleven') ? 'elevenlabs' : 'openai'),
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
