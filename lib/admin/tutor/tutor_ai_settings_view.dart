import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';

/// Akeko+ Flutter Admin — AI Tutor Voice Settings Studio
/// Canonical Firestore config: `tutor_ai/voice_settings` (Admin-only)
/// Sanitized student status: `tutor_ai/public_voice_status` (Signed-in read)
/// Server-only secret vault: `tutor_ai_secrets/provider_keys` (Zero client read, managed via `manageVoiceEngineConfig`)
///
/// Locked-in Production Engines:
/// - STT (Admin chooses default + auto-failover): Google Gemini (Native Audio) | OpenAI Whisper
/// - LLM (Admin chooses default + auto-failover): Google Gemini 2.5 Flash | OpenAI GPT-4o-mini
/// - TTS (Admin chooses default + auto-failover): Spitch Nigerian TTS | 9jaLingo Nigerian TTS

class TutorAISettingsView extends StatefulWidget {
  const TutorAISettingsView({super.key});

  @override
  State<TutorAISettingsView> createState() => _TutorAISettingsViewState();
}

class _TutorAISettingsViewState extends State<TutorAISettingsView>
    with SingleTickerProviderStateMixin {
  static const Color _navy = Color(0xFF1E293B);
  static const Color _brandBlue = Color(0xFF2563EB);
  static const Color _nigerianGreen = Color(0xFF008751);
  static const Color _spitchTeal = Color(0xFF0D9488);
  static const Color _amber = Color(0xFFD97706);

  static const String _recommendedVoicePrompt = '''You are Akeko Tutor, a warm, patient Nigerian AI Tutor teaching {{subject}} at {{level}} level.
Topic: "{{topic}}".
Target Language: {{language}}.
{{context}}

PEDAGOGICAL RULES:
- Teach conversationally like a real face-to-face tutor in 2 to 3 short spoken sentences, then end with ONE brief comprehension question.
- When explaining in Yoruba, Igbo, Hausa, or Nigerian Pidgin, keep core exam technical terms (like photosynthesis, quadratic equation, electrolysis) in English while explaining clearly in {{language}}.
- If writing Yoruba, ALWAYS include accurate Yoruba tone marks and subdots (ẹ, ọ, ṣ, á, à, é, è, ó, ò). If writing Igbo, ALWAYS include proper subdots (ị, ọ, ụ, ṅ).
- If the student asks for simplification, an example, repetition, or a quick quiz question, respond directly in that mode.
- Stay strictly within {{subject}} and "{{topic}}".

VOICE FORMATTING RULES:
- Keep every answer SHORT (maximum 55 words, 2–3 spoken sentences + 1 short follow-up question).
- Never use bullet points, numbered lists, Markdown symbols (*, #, ```), or raw LaTeX. Speak equations in plain words (e.g., "x squared" instead of "x^2").
- Never start with filler phrases like "Certainly!" or "Great question!".''';

  static const List<(String, String)> _languages = [
    ('en', 'English (Nigerian)'),
    ('yo', 'Yorùbá'),
    ('ig', 'Ìgbò'),
    ('ha', 'Hausa'),
    ('pidgin', 'Nigerian Pidgin'),
  ];

  static const Map<String, List<String>> _spitchFemaleOptions = {
    'en': ['remi', 'kani', 'lucy', 'lina'],
    'yo': ['sade', 'funmi'],
    'ig': ['ngozi', 'amara'],
    'ha': ['amina', 'zainab'],
    'pidgin': ['remi', 'kani', 'lucy'],
  };

  static const Map<String, List<String>> _spitchMaleOptions = {
    'en': ['jude', 'kingsley', 'john', 'henry'],
    'yo': ['segun', 'femi'],
    'ig': ['obinna', 'ebuka'],
    'ha': ['hasan', 'aliyu'],
    'pidgin': ['jude', 'kingsley', 'john'],
  };

  static const Map<String, List<String>> _jalingoFemaleOptions = {
    'en': ['Blessing', 'Funke'],
    'yo': ['Funke', 'Blessing'],
    'ig': ['Chidinma', 'Blessing'],
    'ha': ['Amina', 'Blessing'],
    'pidgin': ['Blessing', 'Funke'],
  };

  static const Map<String, List<String>> _jalingoMaleOptions = {
    'en': ['Osas', 'Tunde'],
    'yo': ['Tunde', 'Osas'],
    'ig': ['Emeka', 'Osas'],
    'ha': ['Musa', 'Osas'],
    'pidgin': ['Osas', 'Tunde'],
  };

  late TabController _tabController;
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseFunctions _functions = FirebaseFunctions.instance;
  final AudioPlayer _previewPlayer = AudioPlayer();

  bool _loading = true;
  bool _saving = false;
  bool _clearingCache = false;
  String? _testingProvider;

  // Core routing state
  bool _voiceModeEnabled = true;
  String _defaultSttProvider = 'gemini'; // 'gemini' | 'whisper'
  bool _sttAutoFailover = true;
  String _whisperModel = 'gpt-4o-mini-transcribe'; // 'gpt-4o-mini-transcribe' | 'whisper-1'

  String _defaultLlmProvider = 'gemini'; // 'gemini' | 'openai'

  String _defaultTtsProvider = 'spitch'; // 'spitch' | '9jalingo'
  bool _ttsAutoFailover = true;
  bool _enableSpitchDiacritics = true;
  bool _enableOpenAiEmergencyTts = false;

  // Model & endpoint controllers
  final _geminiSttModelCtrl = TextEditingController(text: 'gemini-2.5-flash');
  final _geminiLlmModelCtrl = TextEditingController(text: 'gemini-2.5-flash');
  final _openaiLlmModelCtrl = TextEditingController(text: 'gpt-4o-mini');
  final _spitchBaseUrlCtrl = TextEditingController(text: 'https://api.spitch.app');
  final _jalingoEndpointCtrl = TextEditingController(text: 'https://api.9jalingo.com/v1/tts');

  // Cost & credit metering controllers
  final _sessionStartCreditsCtrl = TextEditingController(text: '2');
  final _includedTurnsCtrl = TextEditingController(text: '3');
  final _perTurnCreditsCtrl = TextEditingController(text: '1');
  final _maxOutputTokensCtrl = TextEditingController(text: '200');
  final _ttsTimeoutMsCtrl = TextEditingController(text: '4500');

  // Write-only API vault controllers
  final _geminiKeyCtrl = TextEditingController();
  final _openaiKeyCtrl = TextEditingController();
  final _spitchKeyCtrl = TextEditingController();
  final _jalingoKeyCtrl = TextEditingController();
  bool _geminiKeyVisible = false;
  bool _openaiKeyVisible = false;
  bool _spitchKeyVisible = false;
  bool _jalingoKeyVisible = false;

  // Masked vault status returned by server
  Map<String, Map<String, dynamic>> _secretStatus = {
    'gemini': {'configured': false, 'source': 'unknown', 'masked': ''},
    'openai': {'configured': false, 'source': 'unknown', 'masked': ''},
    'spitch': {'configured': false, 'source': 'unknown', 'masked': ''},
    'jalingo': {'configured': false, 'source': 'unknown', 'masked': ''},
  };
  bool _cloudVaultReachable = false;

  // Telemetry & live diagnostics
  int _sttFailovers = 0;
  int _ttsFailovers = 0;
  int _cacheCount = 0;
  List<Map<String, dynamic>> _recentLogs = [];
  String _testLanguage = 'yo';
  final _testSampleCtrl = TextEditingController(
    text: 'Ẹ káabọ̀ sí Akeko Tutor! Báwo ni mo ṣe lè ràn ọ́ lọ́wọ́ lónìí?',
  );
  final Map<String, String> _testMessages = {};
  final Map<String, bool> _testOk = {};

  // Per-language voice persona maps
  Map<String, Map<String, String>> _spitchVoices = {
    'en': {'female': 'remi', 'male': 'jude'},
    'yo': {'female': 'sade', 'male': 'segun'},
    'ig': {'female': 'ngozi', 'male': 'obinna'},
    'ha': {'female': 'amina', 'male': 'hasan'},
    'pidgin': {'female': 'remi', 'male': 'jude'},
  };

  Map<String, Map<String, String>> _jalingoVoices = {
    'en': {'female': 'Blessing', 'male': 'Osas'},
    'yo': {'female': 'Funke', 'male': 'Tunde'},
    'ig': {'female': 'Chidinma', 'male': 'Emeka'},
    'ha': {'female': 'Amina', 'male': 'Musa'},
    'pidgin': {'female': 'Blessing', 'male': 'Osas'},
  };

  // System prompt controller
  final _voicePromptCtrl = TextEditingController(text: _recommendedVoicePrompt);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 5, vsync: this);
    _loadSettings();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _previewPlayer.dispose();
    _geminiSttModelCtrl.dispose();
    _geminiLlmModelCtrl.dispose();
    _openaiLlmModelCtrl.dispose();
    _spitchBaseUrlCtrl.dispose();
    _jalingoEndpointCtrl.dispose();
    _sessionStartCreditsCtrl.dispose();
    _includedTurnsCtrl.dispose();
    _perTurnCreditsCtrl.dispose();
    _maxOutputTokensCtrl.dispose();
    _ttsTimeoutMsCtrl.dispose();
    _geminiKeyCtrl.dispose();
    _openaiKeyCtrl.dispose();
    _spitchKeyCtrl.dispose();
    _jalingoKeyCtrl.dispose();
    _testSampleCtrl.dispose();
    _voicePromptCtrl.dispose();
    super.dispose();
  }

  Map<String, Map<String, String>> _parseVoiceMatrix(
    dynamic raw,
    Map<String, Map<String, String>> defaults,
  ) {
    final result = <String, Map<String, String>>{};
    for (final entry in defaults.entries) {
      result[entry.key] = Map<String, String>.from(entry.value);
    }
    if (raw is Map) {
      for (final langEntry in raw.entries) {
        final k = langEntry.key.toString();
        final v = langEntry.value;
        if (result.containsKey(k) && v is Map) {
          if (v['female'] != null && v['female'].toString().isNotEmpty) {
            result[k]!['female'] = v['female'].toString();
          }
          if (v['male'] != null && v['male'].toString().isNotEmpty) {
            result[k]!['male'] = v['male'].toString();
          }
        }
      }
    }
    return result;
  }

  void _applyConfigMap(Map<String, dynamic> data) {
    final rawStt = (data['default_stt_provider'] ?? data['stt_engine'] ?? 'gemini')
        .toString()
        .toLowerCase();
    final rawLlm = (data['default_llm_provider'] ?? data['llm_engine'] ?? 'gemini')
        .toString()
        .toLowerCase();
    final rawTts = (data['default_tts_provider'] ?? data['tts_engine'] ?? 'spitch')
        .toString()
        .toLowerCase();

    _voiceModeEnabled = (data['voice_mode_enabled'] as bool?) ?? true;
    _defaultSttProvider = (rawStt == 'whisper' || rawStt == 'openai') ? 'whisper' : 'gemini';
    _sttAutoFailover = (data['stt_auto_failover'] as bool?) ?? true;
    _whisperModel = data['whisper_model'] == 'whisper-1'
        ? 'whisper-1'
        : 'gpt-4o-mini-transcribe';
    _geminiSttModelCtrl.text =
        (data['gemini_stt_model']?.toString().trim().isNotEmpty ?? false)
            ? data['gemini_stt_model'].toString().trim()
            : 'gemini-2.5-flash';

    _defaultLlmProvider = rawLlm == 'openai' ? 'openai' : 'gemini';
    _geminiLlmModelCtrl.text =
        (data['gemini_llm_model']?.toString().trim().isNotEmpty ?? false)
            ? data['gemini_llm_model'].toString().trim()
            : 'gemini-2.5-flash';
    _openaiLlmModelCtrl.text =
        (data['openai_llm_model']?.toString().trim().isNotEmpty ?? false)
            ? data['openai_llm_model'].toString().trim()
            : 'gpt-4o-mini';

    _defaultTtsProvider =
        (rawTts == '9jalingo' || rawTts == 'jalingo') ? '9jalingo' : 'spitch';
    _ttsAutoFailover = (data['tts_auto_failover'] as bool?) ?? true;
    _enableSpitchDiacritics = (data['enable_spitch_diacritics'] as bool?) ?? true;
    _enableOpenAiEmergencyTts =
        (data['enable_openai_emergency_tts'] as bool?) ?? false;

    _spitchBaseUrlCtrl.text =
        (data['spitch_base_url']?.toString().trim().isNotEmpty ?? false)
            ? data['spitch_base_url'].toString().trim()
            : 'https://api.spitch.app';

    final legacyJalingo = data['jalingo'] is Map ? (data['jalingo'] as Map)['endpoint'] : null;
    _jalingoEndpointCtrl.text =
        (data['jalingo_endpoint']?.toString().trim().isNotEmpty ?? false)
            ? data['jalingo_endpoint'].toString().trim()
            : (legacyJalingo?.toString().trim().isNotEmpty ?? false)
                ? legacyJalingo.toString().trim()
                : 'https://api.9jalingo.com/v1/tts';

    _spitchVoices = _parseVoiceMatrix(data['spitch_voices'], _spitchVoices);
    _jalingoVoices = _parseVoiceMatrix(data['jalingo_voices'], _jalingoVoices);

    _sessionStartCreditsCtrl.text = (data['session_start_credits'] ?? 2).toString();
    _includedTurnsCtrl.text = (data['included_turns'] ?? 3).toString();
    _perTurnCreditsCtrl.text = (data['per_turn_credits'] ?? 1).toString();
    _maxOutputTokensCtrl.text = (data['max_output_tokens'] ?? 200).toString();
    _ttsTimeoutMsCtrl.text = (data['tts_timeout_ms'] ?? 4500).toString();
  }

  Future<void> _loadSettings() async {
    setState(() => _loading = true);
    try {
      // 1. Try secure Cloud Function `manageVoiceEngineConfig` first (returns config + masked vault status + telemetry)
      bool loadedFromCallable = false;
      try {
        final callable = _functions.httpsCallable('manageVoiceEngineConfig');
        final res = await callable.call({'action': 'getConfig'});
        final body = Map<String, dynamic>.from(res.data as Map);
        if (body['ok'] == true && body['config'] is Map) {
          _applyConfigMap(Map<String, dynamic>.from(body['config'] as Map));
          final prompt = body['promptTemplate']?.toString() ?? '';
          if (prompt.trim().isNotEmpty) {
            _voicePromptCtrl.text = prompt.trim();
          }
          if (body['secretStatus'] is Map) {
            final rawSec = Map<String, dynamic>.from(body['secretStatus'] as Map);
            final nextSec = <String, Map<String, dynamic>>{};
            for (final k in ['gemini', 'openai', 'spitch', 'jalingo']) {
              nextSec[k] = rawSec[k] is Map
                  ? Map<String, dynamic>.from(rawSec[k] as Map)
                  : {'configured': false, 'source': 'missing', 'masked': ''};
            }
            _secretStatus = nextSec;
          }
          if (body['telemetry'] is Map) {
            final tel = Map<String, dynamic>.from(body['telemetry'] as Map);
            _sttFailovers = (tel['sttFailovers'] as num?)?.toInt() ?? 0;
            _ttsFailovers = (tel['ttsFailovers'] as num?)?.toInt() ?? 0;
            _cacheCount = (tel['cacheCount'] as num?)?.toInt() ?? 0;
            if (tel['recentLogs'] is List) {
              _recentLogs = (tel['recentLogs'] as List)
                  .whereType<Map>()
                  .map((e) => Map<String, dynamic>.from(e))
                  .toList();
            }
          }
          _cloudVaultReachable = true;
          loadedFromCallable = true;
        }
      } catch (callableErr) {
        debugPrint('[VoiceSettings] Callable fallback to Firestore: $callableErr');
        _cloudVaultReachable = false;
      }

      // 2. Fallback direct Firestore read if Cloud Function is not yet deployed
      if (!loadedFromCallable) {
        final doc = await _db.doc('tutor_ai/voice_settings').get();
        if (doc.exists && doc.data() != null) {
          _applyConfigMap(doc.data()!);
        }
        final promptDoc =
            await _db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').get();
        if (promptDoc.exists) {
          final p = (promptDoc.data()?['template'] ?? promptDoc.data()?['content'])
              ?.toString();
          if (p != null && p.trim().isNotEmpty) {
            _voicePromptCtrl.text = p.trim();
          }
        }
      }
    } catch (e) {
      _showSnack('Failed to load Voice AI settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Map<String, dynamic> _buildConfigPayload() {
    return {
      'voice_mode_enabled': _voiceModeEnabled,
      'default_stt_provider': _defaultSttProvider,
      'stt_engine': _defaultSttProvider,
      'stt_auto_failover': _sttAutoFailover,
      'whisper_model': _whisperModel,
      'gemini_stt_model': _geminiSttModelCtrl.text.trim().isEmpty
          ? 'gemini-2.5-flash'
          : _geminiSttModelCtrl.text.trim(),
      'default_llm_provider': _defaultLlmProvider,
      'llm_engine': _defaultLlmProvider,
      'gemini_llm_model': _geminiLlmModelCtrl.text.trim().isEmpty
          ? 'gemini-2.5-flash'
          : _geminiLlmModelCtrl.text.trim(),
      'openai_llm_model': _openaiLlmModelCtrl.text.trim().isEmpty
          ? 'gpt-4o-mini'
          : _openaiLlmModelCtrl.text.trim(),
      'default_tts_provider': _defaultTtsProvider,
      'tts_engine': _defaultTtsProvider,
      'active_provider':
          _defaultTtsProvider == '9jalingo' ? 'hybrid_9jalingo' : 'hybrid_spitch',
      'tts_auto_failover': _ttsAutoFailover,
      'enable_spitch_diacritics': _enableSpitchDiacritics,
      'enable_openai_emergency_tts': _enableOpenAiEmergencyTts,
      'spitch_base_url': _spitchBaseUrlCtrl.text.trim().isEmpty
          ? 'https://api.spitch.app'
          : _spitchBaseUrlCtrl.text.trim(),
      'jalingo_endpoint': _jalingoEndpointCtrl.text.trim().isEmpty
          ? 'https://api.9jalingo.com/v1/tts'
          : _jalingoEndpointCtrl.text.trim(),
      'spitch_voices': _spitchVoices,
      'jalingo_voices': _jalingoVoices,
      'session_start_credits':
          int.tryParse(_sessionStartCreditsCtrl.text.trim()) ?? 2,
      'included_turns': int.tryParse(_includedTurnsCtrl.text.trim()) ?? 3,
      'per_turn_credits': int.tryParse(_perTurnCreditsCtrl.text.trim()) ?? 1,
      'max_output_tokens': int.tryParse(_maxOutputTokensCtrl.text.trim()) ?? 200,
      'tts_timeout_ms': int.tryParse(_ttsTimeoutMsCtrl.text.trim()) ?? 4500,
    };
  }

  Future<void> _saveSettings() async {
    setState(() => _saving = true);
    try {
      final configPayload = _buildConfigPayload();
      final promptText = _voicePromptCtrl.text.trim();
      final hasSecretInputs = _geminiKeyCtrl.text.trim().isNotEmpty ||
          _openaiKeyCtrl.text.trim().isNotEmpty ||
          _spitchKeyCtrl.text.trim().isNotEmpty ||
          _jalingoKeyCtrl.text.trim().isNotEmpty;

      bool savedViaCallable = false;
      try {
        final callable = _functions.httpsCallable('manageVoiceEngineConfig');
        await callable.call({
          'action': 'saveConfig',
          'config': configPayload,
          'promptTemplate': promptText,
          'secrets': {
            'gemini': _geminiKeyCtrl.text.trim(),
            'openai': _openaiKeyCtrl.text.trim(),
            'spitch': _spitchKeyCtrl.text.trim(),
            'jalingo': _jalingoKeyCtrl.text.trim(),
          },
        });
        savedViaCallable = true;
      } catch (callableErr) {
        debugPrint('[VoiceSettings] Callable save fallback: $callableErr');
        if (hasSecretInputs) {
          _showSnack(
            'Deploy manageVoiceEngineConfig Cloud Function to store new API keys in the server vault.',
            isError: true,
          );
        }
      }

      if (!savedViaCallable) {
        // Direct Firestore save of non-secret configuration
        await _db.doc('tutor_ai/voice_settings').set({
          ...configPayload,
          'updated_at': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));

        await _db.doc('tutor_ai/public_voice_status').set({
          'voice_mode_enabled': _voiceModeEnabled,
          'supported_languages': ['en', 'yo', 'ig', 'ha', 'pidgin'],
          'session_start_credits': configPayload['session_start_credits'],
          'included_turns': configPayload['included_turns'],
          'per_turn_credits': configPayload['per_turn_credits'],
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));

        await _db.doc('tutor_ai/tts_model_config/items/active_provider').set({
          'provider': _defaultTtsProvider,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));

        if (promptText.isNotEmpty) {
          await _db.doc('tutor_ai/ai_prompts/items/voice_mode_prompt').set({
            'id': 'voice_mode_prompt',
            'name': 'Voice Mode AI Tutor Prompt',
            'template': promptText,
            'content': promptText,
            'updated_at': FieldValue.serverTimestamp(),
          }, SetOptions(merge: true));
        }
      }

      _geminiKeyCtrl.clear();
      _openaiKeyCtrl.clear();
      _spitchKeyCtrl.clear();
      _jalingoKeyCtrl.clear();

      await _loadSettings();
      _showSnack(
        'Voice AI routing saved (STT: ${_defaultSttProvider.toUpperCase()} · LLM: ${_defaultLlmProvider.toUpperCase()} · TTS: ${_defaultTtsProvider.toUpperCase()})',
      );
    } catch (e) {
      _showSnack('Failed to save settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _testProvider(String provider) async {
    setState(() {
      _testingProvider = provider;
      _testMessages[provider] = 'Testing $provider...';
    });

    try {
      final callable = _functions.httpsCallable('manageVoiceEngineConfig');
      final res = await callable.call({
        'action': 'testProvider',
        'provider': provider,
        'language': _testLanguage,
        'voice': 'female_01',
        'text': _testSampleCtrl.text.trim(),
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      final ok = data['ok'] == true;
      setState(() {
        _testOk[provider] = ok;
        _testMessages[provider] =
            data['message']?.toString() ?? (ok ? 'Connected' : 'Failed');
      });

      final b64 = data['previewAudioBase64']?.toString();
      final mime = data['mimeType']?.toString() ?? 'audio/mpeg';
      if (ok && b64 != null && b64.isNotEmpty) {
        await _previewPlayer.stop();
        await _previewPlayer.setUrl('data:$mime;base64,$b64');
        await _previewPlayer.play();
      }
    } catch (e) {
      setState(() {
        _testOk[provider] = false;
        _testMessages[provider] =
            'Test unavailable until manageVoiceEngineConfig function is deployed ($e)';
      });
    } finally {
      if (mounted) setState(() => _testingProvider = null);
    }
  }

  Future<void> _clearTtsCache() async {
    setState(() => _clearingCache = true);
    try {
      final callable = _functions.httpsCallable('manageVoiceEngineConfig');
      final res = await callable.call({'action': 'clearTtsCache'});
      final data = Map<String, dynamic>.from(res.data as Map);
      _showSnack('Cleared ${data['deleted'] ?? 0} cached TTS audio clips.');
      await _loadSettings();
    } catch (e) {
      _showSnack('Failed to clear TTS cache: $e', isError: true);
    } finally {
      if (mounted) setState(() => _clearingCache = false);
    }
  }

  void _onTestLanguageChanged(String? lang) {
    if (lang == null) return;
    const samples = {
      'yo': 'Ẹ káabọ̀ sí Akeko Tutor! Báwo ni mo ṣe lè ràn ọ́ lọ́wọ́ lónìí?',
      'ig': 'Ndewo na Akeko Tutor! Kedu ka m ga-esi nyere gị aka taa?',
      'ha': 'Sannu da zuwa Akeko Tutor! Ta yaya zan taimake ka yau?',
      'pidgin': 'How far! Welcome to Akeko Tutor. Which topic you wan make we study today?',
      'en': 'Welcome to Akeko Tutor! Which subject would you like to master today?',
    };
    setState(() {
      _testLanguage = lang;
      _testSampleCtrl.text = samples[lang] ?? samples['en']!;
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Top Header + Tabs
        Container(
          color: Colors.white,
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.record_voice_over, size: 26, color: _navy),
                  const SizedBox(width: 10),
                  const Text(
                    'AI Tutor — Voice Settings',
                    style: TextStyle(
                      fontSize: 21,
                      fontWeight: FontWeight.bold,
                      color: _navy,
                    ),
                  ),
                  const SizedBox(width: 14),
                  _activeSummaryChip(),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Reload settings',
                    onPressed: _loading ? null : _loadSettings,
                    icon: const Icon(Icons.refresh, size: 20),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              TabBar(
                controller: _tabController,
                isScrollable: true,
                indicatorColor: _brandBlue,
                labelColor: _brandBlue,
                unselectedLabelColor: Colors.grey.shade700,
                labelStyle: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                tabs: const [
                  Tab(text: 'Engine Routing'),
                  Tab(text: 'Nigerian TTS & Voices'),
                  Tab(text: 'STT & LLM Models'),
                  Tab(text: 'API Vault & Diagnostics'),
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
                _buildRoutingTab(),
                _buildTtsVoicesTab(),
                _buildSttLlmModelsTab(),
                _buildVaultDiagnosticsTab(),
                _buildSystemPromptTab(),
              ],
            ),
          ),
        // Bottom Save Bar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: Colors.grey.shade200)),
          ),
          child: Row(
            children: [
              Text(
                'Active Pipeline: ${_defaultSttProvider.toUpperCase()} STT  →  ${_defaultLlmProvider.toUpperCase()} LLM  →  ${_defaultTtsProvider.toUpperCase()} TTS',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Colors.grey.shade700,
                ),
              ),
              const Spacer(),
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
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.save, size: 18),
                label: Text(_saving ? 'Saving...' : 'Save All Settings'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: _navy,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 13),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _activeSummaryChip() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: _voiceModeEnabled ? Colors.green.shade50 : Colors.red.shade50,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: _voiceModeEnabled ? Colors.green.shade300 : Colors.red.shade300,
        ),
      ),
      child: Text(
        _voiceModeEnabled
            ? 'LIVE · STT: ${_defaultSttProvider.toUpperCase()} · TTS: ${_defaultTtsProvider.toUpperCase()}'
            : 'PAUSED',
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.bold,
          color: _voiceModeEnabled ? Colors.green.shade800 : Colors.red.shade800,
        ),
      ),
    );
  }

  // ─────────────────────── TAB 1: ENGINE ROUTING & METERING ──────────────────

  Widget _buildRoutingTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Enable Voice Mode Switch
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: Colors.grey.shade300),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              child: Row(
                children: [
                  const Icon(Icons.mic, size: 24, color: _navy),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Text(
                      'Enable Real-Time Voice Tutor Mode (Web & Mobile)',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                    ),
                  ),
                  Switch(
                    value: _voiceModeEnabled,
                    onChanged: (v) => setState(() => _voiceModeEnabled = v),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),

          // 1. Default STT Provider
          Row(
            children: [
              _sectionHeader('1. Default Speech-to-Text (STT) Provider'),
              const Spacer(),
              Row(
                children: [
                  const Text(
                    'Auto-Failover between Gemini & Whisper',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                  Switch(
                    value: _sttAutoFailover,
                    onChanged: (v) => setState(() => _sttAutoFailover = v),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _selectableEngineCard(
                  selected: _defaultSttProvider == 'gemini',
                  onTap: () => setState(() => _defaultSttProvider = 'gemini'),
                  title: 'Google Gemini (Native Audio)',
                  badge: 'LOW-COST 1-HOP',
                  color: _brandBlue,
                  icon: Icons.auto_awesome,
                  bullets:
                      '• Model: gemini-2.5-flash multimodal audio\n'
                      '• Single-hop Audio → Transcript + Tutor Reply when Gemini LLM is active (\$0 extra STT fee)\n'
                      '• Best accuracy on Nigerian English + Pidgin + Yorùbá/Ìgbò/Hausa code-switching',
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _selectableEngineCard(
                  selected: _defaultSttProvider == 'whisper',
                  onTap: () => setState(() => _defaultSttProvider = 'whisper'),
                  title: 'OpenAI Whisper Transcription',
                  badge: 'DEDICATED ASR',
                  color: const Color(0xFF10A37F),
                  icon: Icons.hearing,
                  bullets:
                      '• Supports gpt-4o-mini-transcribe (~\$0.003/min) & whisper-1 (\$0.006/min)\n'
                      '• Full WebM/Opus, OGG, MP4, MP3 & WAV support + silence hallucination filter\n'
                      '• Nigerian language prompt hints for Yorùbá, Ìgbò, Hausa & Pidgin',
                ),
              ),
            ],
          ),
          const SizedBox(height: 26),

          // 2. Default TTS Provider
          Row(
            children: [
              _sectionHeader('2. Default Nigerian Text-to-Speech (TTS) Provider'),
              const Spacer(),
              Row(
                children: [
                  const Text(
                    'Auto-Failover between Spitch & 9jaLingo',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                  Switch(
                    value: _ttsAutoFailover,
                    onChanged: (v) => setState(() => _ttsAutoFailover = v),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _selectableEngineCard(
                  selected: _defaultTtsProvider == 'spitch',
                  onTap: () => setState(() => _defaultTtsProvider = 'spitch'),
                  title: 'Spitch Nigerian TTS',
                  badge: 'TONAL & DIACRITICS',
                  color: _spitchTeal,
                  icon: Icons.graphic_eq,
                  bullets:
                      '• Native Yorùbá (sade/segun), Ìgbò (ngozi/obinna), Hausa (amina/hasan), NG-English/Pidgin (remi/jude)\n'
                      '• Conditional Yorùbá diacritic restoration (/v1/diacritics) for accurate tonal speech\n'
                      '• Shared SHA-256 MP3 chunk cache serves repeated phrases & greetings at \$0',
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _selectableEngineCard(
                  selected: _defaultTtsProvider == '9jalingo',
                  onTap: () => setState(() => _defaultTtsProvider = '9jalingo'),
                  title: '9jaLingo Nigerian TTS',
                  badge: 'NIGERIAN NATIVE',
                  color: _nigerianGreen,
                  icon: Icons.record_voice_over,
                  bullets:
                      '• Authentic Nigerian personas: Funke/Tunde (YO), Chidinma/Emeka (IG), Amina/Musa (HA), Blessing/Osas (EN/Pidgin)\n'
                      '• Supports binary MP3 streaming & JSON base64 payloads\n'
                      '• 4.5s timeout guard with automatic failover to Spitch',
                ),
              ),
            ],
          ),
          const SizedBox(height: 26),

          // 3. Tutor Reasoning LLM & Exam Explainer
          _sectionHeader('3. Tutor Reasoning (LLM) & Exam Explainer Brain'),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _dropdownCard(
                  title: 'Voice Tutor Reasoning LLM',
                  icon: Icons.psychology,
                  value: _defaultLlmProvider,
                  items: const [
                    ('gemini', 'Google Gemini 2.5 Flash (Fastest · Enables 1-Hop Audio)'),
                    ('openai', 'OpenAI GPT-4o-mini (Modular Fallback)'),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _defaultLlmProvider = v);
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 26),

          // 4. Credit Metering & Cost Guardrails
          _sectionHeader('4. Credit Metering & Cost Optimization Guardrails'),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.grey.shade300),
            ),
            child: Wrap(
              spacing: 16,
              runSpacing: 16,
              children: [
                _compactNumberField(
                  label: 'Session Start Credits',
                  controller: _sessionStartCreditsCtrl,
                  helper: 'Charged after pre-check',
                ),
                _compactNumberField(
                  label: 'Included Free Turns',
                  controller: _includedTurnsCtrl,
                  helper: 'Turns covered by entry',
                ),
                _compactNumberField(
                  label: 'Per-Turn Credits',
                  controller: _perTurnCreditsCtrl,
                  helper: 'After included turns',
                ),
                _compactNumberField(
                  label: 'Max Spoken Tokens',
                  controller: _maxOutputTokensCtrl,
                  helper: '200 ≈ 2–3 sentences',
                ),
                _compactNumberField(
                  label: 'TTS Timeout (ms)',
                  controller: _ttsTimeoutMsCtrl,
                  helper: 'Before failover fires',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ─────────────────── TAB 2: NIGERIAN TTS & VOICE MATRIX ────────────────────

  Widget _buildTtsVoicesTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionHeader('Nigerian Language Voice Persona Matrix (Live Voice & Read-Aloud)'),
          const SizedBox(height: 12),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: Colors.grey.shade300),
            ),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Table(
                columnWidths: const {
                  0: FlexColumnWidth(1.4),
                  1: FlexColumnWidth(1.5),
                  2: FlexColumnWidth(1.5),
                  3: FlexColumnWidth(1.5),
                  4: FlexColumnWidth(1.5),
                },
                defaultVerticalAlignment: TableCellVerticalAlignment.middle,
                children: [
                  TableRow(
                    decoration: BoxDecoration(
                      border: Border(bottom: BorderSide(color: Colors.grey.shade300)),
                    ),
                    children: const [
                      Padding(
                        padding: EdgeInsets.only(bottom: 10),
                        child: Text('Language', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                      Padding(
                        padding: EdgeInsets.only(bottom: 10),
                        child: Text('Spitch Female', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                      Padding(
                        padding: EdgeInsets.only(bottom: 10),
                        child: Text('Spitch Male', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                      Padding(
                        padding: EdgeInsets.only(bottom: 10),
                        child: Text('9jaLingo Female', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                      Padding(
                        padding: EdgeInsets.only(bottom: 10),
                        child: Text('9jaLingo Male', style: TextStyle(fontWeight: FontWeight.bold)),
                      ),
                    ],
                  ),
                  for (final lang in _languages)
                    TableRow(
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Text(
                            lang.$2,
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                        ),
                        _voiceCellDropdown(
                          options: _spitchFemaleOptions[lang.$1]!,
                          current: _spitchVoices[lang.$1]!['female']!,
                          onChanged: (v) => setState(() => _spitchVoices[lang.$1]!['female'] = v),
                        ),
                        _voiceCellDropdown(
                          options: _spitchMaleOptions[lang.$1]!,
                          current: _spitchVoices[lang.$1]!['male']!,
                          onChanged: (v) => setState(() => _spitchVoices[lang.$1]!['male'] = v),
                        ),
                        _voiceCellDropdown(
                          options: _jalingoFemaleOptions[lang.$1]!,
                          current: _jalingoVoices[lang.$1]!['female']!,
                          onChanged: (v) => setState(() => _jalingoVoices[lang.$1]!['female'] = v),
                        ),
                        _voiceCellDropdown(
                          options: _jalingoMaleOptions[lang.$1]!,
                          current: _jalingoVoices[lang.$1]!['male']!,
                          onChanged: (v) => setState(() => _jalingoVoices[lang.$1]!['male'] = v),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),

          _sectionHeader('TTS Endpoints & Pronunciation Controls'),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _textSettingCard(
                  title: 'Spitch API Base URL',
                  controller: _spitchBaseUrlCtrl,
                  defaultVal: 'https://api.spitch.app',
                  helper: 'Uses POST /v1/speech (MP3) and conditional POST /v1/diacritics',
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _textSettingCard(
                  title: '9jaLingo TTS Endpoint URL',
                  controller: _jalingoEndpointCtrl,
                  defaultVal: 'https://api.9jalingo.com/v1/tts',
                  helper: 'Supports binary audio/mpeg stream and JSON base64 responses',
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: Colors.grey.shade300),
            ),
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text(
                    'Conditional Yorùbá Diacritic Restoration (Spitch /v1/diacritics)',
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  subtitle: const Text(
                    'Cost-saving: Calls /v1/diacritics ONLY when language is Yorùbá and tone marks/subdots are missing',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: _enableSpitchDiacritics,
                  onChanged: (v) => setState(() => _enableSpitchDiacritics = v),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text(
                    'OpenAI Emergency TTS Safety Net (gpt-4o-mini-tts)',
                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  subtitle: const Text(
                    'Only used if BOTH Spitch and 9jaLingo time out; otherwise live text captions are shown',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: _enableOpenAiEmergencyTts,
                  onChanged: (v) => setState(() => _enableOpenAiEmergencyTts = v),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ─────────────────────── TAB 3: STT & LLM MODELS ───────────────────────────

  Widget _buildSttLlmModelsTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionHeader('Speech-to-Text (STT) & Reasoning Model Identifiers'),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _dropdownCard(
                  title: 'OpenAI Whisper Model Tier',
                  icon: Icons.hearing,
                  value: _whisperModel,
                  items: const [
                    (
                      'gpt-4o-mini-transcribe',
                      'gpt-4o-mini-transcribe (~\$0.003/min · 50% cheaper & stronger code-switching)',
                    ),
                    ('whisper-1', 'whisper-1 (\$0.006/min · Legacy Whisper baseline)'),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _whisperModel = v);
                  },
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _textSettingCard(
                  title: 'Google Gemini Native Audio STT Model',
                  controller: _geminiSttModelCtrl,
                  defaultVal: 'gemini-2.5-flash',
                  helper: 'Handles direct audio-in multimodal turns & standalone STT',
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _textSettingCard(
                  title: 'Google Gemini Tutor LLM Model',
                  controller: _geminiLlmModelCtrl,
                  defaultVal: 'gemini-2.5-flash',
                  helper: 'Recommended for fast STEM reasoning + Nigerian language fluency',
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: _textSettingCard(
                  title: 'OpenAI Tutor LLM Model',
                  controller: _openaiLlmModelCtrl,
                  defaultVal: 'gpt-4o-mini',
                  helper: 'Used when OpenAI LLM is active or on Gemini failover',
                ),
              ),
            ],
          ),
          const SizedBox(height: 28),

          _sectionHeader('Approved Engine Architecture Matrix'),
          const SizedBox(height: 12),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: Colors.grey.shade300),
            ),
            child: Table(
              border: TableBorder.symmetric(inside: BorderSide(color: Colors.grey.shade200)),
              children: [
                TableRow(
                  decoration: const BoxDecoration(color: _navy),
                  children: [
                    _tableCell('Layer / Engine', isHeader: true),
                    _tableCell('Nigerian Language Strength', isHeader: true),
                    _tableCell('Latency & Cost Profile', isHeader: true),
                    _tableCell('Failover Target', isHeader: true),
                  ],
                ),
                TableRow(children: [
                  _tableCell('STT: Gemini 2.5 Flash'),
                  _tableCell('Excellent Eng + Pidgin + YO/IG/HA code-switching'),
                  _tableCell('Single-hop with Gemini LLM (\$0 extra STT hop)'),
                  _tableCell('OpenAI Whisper'),
                ]),
                TableRow(children: [
                  _tableCell('STT: OpenAI Whisper'),
                  _tableCell('Strong with gpt-4o-mini-transcribe + language prompts'),
                  _tableCell('~\$0.003–\$0.006/min + silence hallucination gate'),
                  _tableCell('Google Gemini STT'),
                ]),
                TableRow(children: [
                  _tableCell('TTS: Spitch'),
                  _tableCell('Native YO/IG/HA/Pidgin/NG-EN + Yorùbá diacritics API'),
                  _tableCell('Low-latency MP3 + 7-day shared SHA-256 cache'),
                  _tableCell('9jaLingo TTS'),
                ]),
                TableRow(children: [
                  _tableCell('TTS: 9jaLingo'),
                  _tableCell('Authentic Nigerian male/female teacher personas'),
                  _tableCell('Streaming MP3 + 7-day shared SHA-256 cache'),
                  _tableCell('Spitch TTS'),
                ]),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ─────────────────── TAB 4: API VAULT & DIAGNOSTICS ────────────────────────

  Widget _buildVaultDiagnosticsTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Vault Security Banner
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: _cloudVaultReachable ? Colors.green.shade50 : Colors.amber.shade50,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: _cloudVaultReachable ? Colors.green.shade300 : Colors.amber.shade300,
              ),
            ),
            child: Row(
              children: [
                Icon(
                  _cloudVaultReachable ? Icons.verified_user : Icons.info_outline,
                  color: _cloudVaultReachable ? Colors.green.shade800 : _amber,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    _cloudVaultReachable
                        ? 'Zero-Trust Server Vault Active: API keys are stored exclusively in GCP Secret Manager or tutor_ai_secrets (client read/write denied). Student apps can never read raw keys.'
                        : 'Cloud Function manageVoiceEngineConfig is not yet deployed to Firebase. Engine routing saves directly to Firestore; deploy functions to rotate vault keys or run live server audio previews.',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: _cloudVaultReachable
                          ? Colors.green.shade900
                          : Colors.amber.shade900,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          _sectionHeader('Provider API Key Vault (Write-Only Rotation)'),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  children: [
                    _vaultKeyCard(
                      id: 'gemini',
                      label: 'Google Gemini API Key (STT & LLM)',
                      hint: 'AIza... (leave blank to keep existing key)',
                      controller: _geminiKeyCtrl,
                      visible: _geminiKeyVisible,
                      onToggle: () => setState(() => _geminiKeyVisible = !_geminiKeyVisible),
                    ),
                    const SizedBox(height: 14),
                    _vaultKeyCard(
                      id: 'openai',
                      label: 'OpenAI API Key (Whisper STT & Fallback LLM)',
                      hint: 'sk-... (leave blank to keep existing key)',
                      controller: _openaiKeyCtrl,
                      visible: _openaiKeyVisible,
                      onToggle: () => setState(() => _openaiKeyVisible = !_openaiKeyVisible),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  children: [
                    _vaultKeyCard(
                      id: 'spitch',
                      label: 'Spitch Nigerian TTS API Key',
                      hint: 'spitch_... (leave blank to keep existing key)',
                      controller: _spitchKeyCtrl,
                      visible: _spitchKeyVisible,
                      onToggle: () => setState(() => _spitchKeyVisible = !_spitchKeyVisible),
                    ),
                    const SizedBox(height: 14),
                    _vaultKeyCard(
                      id: 'jalingo',
                      label: '9jaLingo Nigerian TTS API Key',
                      hint: '9ja_... (leave blank to keep existing key)',
                      controller: _jalingoKeyCtrl,
                      visible: _jalingoKeyVisible,
                      onToggle: () => setState(() => _jalingoKeyVisible = !_jalingoKeyVisible),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 28),

          _sectionHeader('Live Provider Connectivity & Audio Preview Bench'),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(18),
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
                    SizedBox(
                      width: 220,
                      child: DropdownButtonFormField<String>(
                        key: ValueKey('test_lang_$_testLanguage'),
                        initialValue: _testLanguage,
                        decoration: const InputDecoration(
                          labelText: 'Preview Language',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: _languages
                            .map((l) => DropdownMenuItem(value: l.$1, child: Text(l.$2)))
                            .toList(),
                        onChanged: _onTestLanguageChanged,
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: TextField(
                        controller: _testSampleCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Sample Phrase for TTS Audio Preview',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    _testButton('gemini', 'Test Gemini STT', Icons.auto_awesome, _brandBlue),
                    _testButton('whisper', 'Test Whisper STT', Icons.hearing, const Color(0xFF10A37F)),
                    _testButton('spitch', 'Preview Spitch Audio', Icons.volume_up, _spitchTeal),
                    _testButton('9jalingo', 'Preview 9jaLingo Audio', Icons.play_circle_fill, _nigerianGreen),
                  ],
                ),
                if (_testMessages.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  for (final entry in _testMessages.entries)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Row(
                        children: [
                          Icon(
                            _testOk[entry.key] == true
                                ? Icons.check_circle
                                : Icons.warning_amber_rounded,
                            size: 16,
                            color: _testOk[entry.key] == true
                                ? Colors.green.shade700
                                : Colors.orange.shade800,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              '[${entry.key.toUpperCase()}] ${entry.value}',
                              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w500),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 28),

          // Telemetry & Cache Operations
          Row(
            children: [
              _sectionHeader('Failover Telemetry & Shared Audio Cache'),
              const Spacer(),
              OutlinedButton.icon(
                onPressed: _clearingCache ? null : _clearTtsCache,
                icon: _clearingCache
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.delete_sweep, size: 18, color: Colors.red),
                label: Text(
                  'Clear TTS Cache ($_cacheCount clips)',
                  style: const TextStyle(color: Colors.red),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: _statTile('STT Failovers (Recent)', '$_sttFailovers', Icons.swap_horiz)),
              const SizedBox(width: 14),
              Expanded(child: _statTile('TTS Failovers (Recent)', '$_ttsFailovers', Icons.autorenew)),
              const SizedBox(width: 14),
              Expanded(child: _statTile('Shared Cached Clips', '$_cacheCount', Icons.bolt)),
            ],
          ),
          if (_recentLogs.isNotEmpty) ...[
            const SizedBox(height: 14),
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: BorderSide(color: Colors.grey.shade300),
              ),
              child: Column(
                children: _recentLogs.take(6).map((log) {
                  return ListTile(
                    dense: true,
                    leading: const Icon(Icons.history, size: 18),
                    title: Text(
                      '${log['step'] ?? 'event'}: ${log['from'] ?? ''} → ${log['to'] ?? ''}',
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12.5),
                    ),
                    subtitle: Text(
                      log['reason']?.toString() ?? '',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11.5),
                    ),
                    trailing: Text(
                      log['timestamp']?.toString().split('T').first ?? '',
                      style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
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

  // ─────────────────────── TAB 5: SYSTEM PROMPT ──────────────────────────────

  Widget _buildSystemPromptTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Voice Tutor System Prompt Template (tutor_ai/ai_prompts/items/voice_mode_prompt)',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: _navy),
                ),
              ),
              OutlinedButton.icon(
                onPressed: () => setState(() => _voicePromptCtrl.text = _recommendedVoicePrompt),
                icon: const Icon(Icons.restore, size: 16),
                label: const Text('Load Recommended Nigerian Voice Prompt'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: const [
              Chip(label: Text('{{subject}}', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
              Chip(label: Text('{{level}}', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
              Chip(label: Text('{{topic}}', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
              Chip(label: Text('{{language}}', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
              Chip(label: Text('{{context}}', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
            ],
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _voicePromptCtrl,
            maxLines: 16,
            style: const TextStyle(fontSize: 13, fontFamily: 'monospace', height: 1.5),
            decoration: const InputDecoration(
              border: OutlineInputBorder(),
              filled: true,
              fillColor: Color(0xFFF8FAFC),
              alignLabelWithHint: true,
            ),
          ),
        ],
      ),
    );
  }

  // ─────────────────────────── REUSABLE WIDGETS ──────────────────────────────

  Widget _sectionHeader(String title) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 14,
        fontWeight: FontWeight.bold,
        color: _navy,
        letterSpacing: 0.3,
      ),
    );
  }

  Widget _selectableEngineCard({
    required bool selected,
    required VoidCallback onTap,
    required String title,
    required String badge,
    required Color color,
    required IconData icon,
    required String bullets,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          color: selected ? color.withValues(alpha: 0.07) : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? color : Colors.grey.shade300,
            width: selected ? 2.2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(9),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(icon, color: color, size: 22),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    title,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 15,
                      color: selected ? color : Colors.black87,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: color,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    badge,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              bullets,
              style: TextStyle(color: Colors.grey.shade800, fontSize: 12.5, height: 1.55),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Icon(
                  selected ? Icons.radio_button_checked : Icons.radio_button_off,
                  size: 18,
                  color: selected ? color : Colors.grey,
                ),
                const SizedBox(width: 6),
                Text(
                  selected ? 'Default Active Provider' : 'Set as Default',
                  style: TextStyle(
                    fontWeight: selected ? FontWeight.bold : FontWeight.w500,
                    fontSize: 12.5,
                    color: selected ? color : Colors.grey.shade700,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _dropdownCard({
    required String title,
    required IconData icon,
    required String value,
    required List<(String, String)> items,
    required ValueChanged<String?> onChanged,
  }) {
    final valid = items.any((i) => i.$1 == value) ? value : items.first.$1;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: _navy),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            key: ValueKey('${title}_$valid'),
            initialValue: valid,
            isExpanded: true,
            decoration: const InputDecoration(
              isDense: true,
              border: OutlineInputBorder(),
              contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            ),
            items: items
                .map(
                  (e) => DropdownMenuItem(
                    value: e.$1,
                    child: Text(
                      e.$2,
                      style: const TextStyle(fontSize: 12.5),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                )
                .toList(),
            onChanged: onChanged,
          ),
        ],
      ),
    );
  }

  Widget _textSettingCard({
    required String title,
    required TextEditingController controller,
    required String defaultVal,
    required String helper,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
          const SizedBox(height: 8),
          TextField(
            controller: controller,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12.5),
            decoration: InputDecoration(
              isDense: true,
              border: const OutlineInputBorder(),
              suffixIcon: IconButton(
                icon: const Icon(Icons.refresh, size: 18),
                tooltip: 'Reset to $defaultVal',
                onPressed: () => setState(() => controller.text = defaultVal),
              ),
            ),
          ),
          const SizedBox(height: 6),
          Text(helper, style: TextStyle(fontSize: 11.5, color: Colors.grey.shade600)),
        ],
      ),
    );
  }

  Widget _compactNumberField({
    required String label,
    required TextEditingController controller,
    required String helper,
  }) {
    return SizedBox(
      width: 175,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12.5)),
          const SizedBox(height: 6),
          TextField(
            controller: controller,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              isDense: true,
              border: OutlineInputBorder(),
              contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            ),
          ),
          const SizedBox(height: 4),
          Text(helper, style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
        ],
      ),
    );
  }

  Widget _voiceCellDropdown({
    required List<String> options,
    required String current,
    required ValueChanged<String> onChanged,
  }) {
    final items = options.contains(current) ? options : [current, ...options];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
      child: DropdownButtonFormField<String>(
        key: ValueKey('voice_${items.join("_")}_$current'),
        initialValue: current,
        isExpanded: true,
        decoration: const InputDecoration(
          isDense: true,
          border: OutlineInputBorder(),
          contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8),
        ),
        items: items
            .map((v) => DropdownMenuItem(value: v, child: Text(v, style: const TextStyle(fontSize: 12.5))))
            .toList(),
        onChanged: (v) {
          if (v != null) onChanged(v);
        },
      ),
    );
  }

  Widget _vaultKeyCard({
    required String id,
    required String label,
    required String hint,
    required TextEditingController controller,
    required bool visible,
    required VoidCallback onToggle,
  }) {
    final st = _secretStatus[id] ?? {};
    final configured = st['configured'] == true;
    final source = st['source']?.toString() ?? 'unknown';
    final masked = st['masked']?.toString() ?? '';

    String badgeText = 'Unverified';
    Color badgeBg = Colors.grey.shade200;
    Color badgeFg = Colors.grey.shade800;
    if (_cloudVaultReachable) {
      if (configured) {
        badgeText =
            '${source == 'secret_manager' ? 'GCP Secret' : 'Server Vault'} ($masked)';
        badgeBg = Colors.green.shade100;
        badgeFg = Colors.green.shade900;
      } else {
        badgeText = 'Missing';
        badgeBg = Colors.red.shade100;
        badgeFg = Colors.red.shade900;
      }
    }

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  badgeText,
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.bold,
                    color: badgeFg,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          TextField(
            controller: controller,
            obscureText: !visible,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12.5),
            decoration: InputDecoration(
              hintText: hint,
              isDense: true,
              border: const OutlineInputBorder(),
              suffixIcon: IconButton(
                icon: Icon(visible ? Icons.visibility_off : Icons.visibility, size: 18),
                onPressed: onToggle,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _testButton(String provider, String label, IconData icon, Color color) {
    final busy = _testingProvider == provider;
    return ElevatedButton.icon(
      onPressed: busy ? null : () => _testProvider(provider),
      icon: busy
          ? const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
            )
          : Icon(icon, size: 16),
      label: Text(label),
      style: ElevatedButton.styleFrom(
        backgroundColor: color,
        foregroundColor: Colors.white,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      ),
    );
  }

  Widget _statTile(String label, String value, IconData icon) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Row(
        children: [
          Icon(icon, color: _navy, size: 22),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              Text(label, style: TextStyle(fontSize: 11.5, color: Colors.grey.shade600)),
            ],
          ),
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
          fontSize: 12.5,
        ),
      ),
    );
  }
}
