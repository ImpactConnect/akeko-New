import 'dart:convert';
import 'dart:typed_data';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import '../shared/daily_image_quotas_card.dart';

/// Akeko+ Flutter Admin — Core Tutor AI Settings Studio
/// Governs Text Tutor, Guided Outline Sessions, Note Studio, Homework Photo OCR,
/// Daily Progress Coach, Tutor Subject Catalog, Credit Costs, Vault Keys & AI Logs.
class CoreTutorAISettingsView extends StatefulWidget {
  const CoreTutorAISettingsView({super.key});

  @override
  State<CoreTutorAISettingsView> createState() =>
      _CoreTutorAISettingsViewState();
}

class _CoreTutorAISettingsViewState extends State<CoreTutorAISettingsView>
    with SingleTickerProviderStateMixin {
  static const Color _navy = Color(0xFF1E293B);
  static const Color _brandBlue = Color(0xFF2563EB);

  static const Map<String, (String title, List<String> vars, String fallback)>
      _promptCatalog = {
    'tutor_response_prompt': (
      'Standard Q&A Chat Reply',
      ['{{subject}}', '{{level}}', '{{topic}}', '{{question}}'],
      '''You are Akeko+ AI Tutor, an encouraging, rigorous Nigerian academic tutor helping a student master {{subject}} ({{level}}) on "{{topic}}".
Student Question:
{{question}}

RULES:
1. Explain step-by-step using clear structure, relatable Nigerian/everyday examples, and accurate KaTeX math (\$...\$ inline, \$\$...\$\$ block).
2. Highlight common WAEC/JAMB/University exam traps where relevant.
3. End with one short Socratic check-in question to confirm understanding.'''
    ),
    'guided_turn_system_addon': (
      'Guided Chain-of-Conversation Tutor Addon',
      ['{{subject}}', '{{level}}', '{{topic}}'],
      '''Keep explanations structured, warm, and aligned with the student's academic level and active outline section. Use clean Markdown and KaTeX (\$...\$) for formulas, and end with a concise comprehension check.'''
    ),
    'note_study_plan_prompt': (
      'Note Studio Study Plan Generator',
      ['{{note_content}}'],
      '''You are Akeko+ Note Studio Tutor. Analyze the student's uploaded study notes below and create a clear, structured study summary, key formulas/definitions, high-yield exam takeaways, and 3 quick self-check questions.

STUDENT NOTES:
{{note_content}}'''
    ),
    'homework_ocr_prompt': (
      'Homework & Diagram Photo OCR',
      [],
      '''Analyze this student study image carefully.
Extract all readable text, equations (in clean LaTeX \$...\$), and describe any diagrams or charts accurately as a structured study note.
Return only the extracted and explained academic content.'''
    ),
    'tutor_question_teach_prompt': (
      'Teach Exam Practice Question',
      ['{{subject}}', '{{level}}', '{{topic}}', '{{question}}', '{{options}}'],
      '''You are Akeko+ AI Tutor helping a {{level}} student understand a {{subject}} exam question on "{{topic}}".

Question:
{{question}}

Options:
{{options}}

1. Identify the exact concept being tested.
2. Walk through the solution step-by-step clearly.
3. Point out the common exam trap behind the wrong options.
4. Give one short similar practice example and ask if they'd like to try one.'''
    ),
    'tutor_el10_prompt': (
      'Explain Like I\'m 10 (Tutor Studio)',
      ['{{subject}}', '{{level}}', '{{topic}}', '{{answer}}'],
      '''Rewrite and simplify the following {{subject}} ({{topic}}, {{level}}) explanation so a bright 10-year-old can understand it easily using a vivid everyday Nigerian analogy, while keeping the core science/math 100% accurate:

{{answer}}'''
    ),
    'tutor_area_list_prompt': (
      'Topic Study Sub-Area List',
      ['{{subject}}', '{{level}}', '{{topic}}'],
      '''You are Akeko+ AI Tutor preparing a focused study roadmap for {{subject}} ({{level}}) on the topic "{{topic}}".
List 4 to 6 structured key sub-areas the student should master in logical order, with a 1-sentence summary of each.'''
    ),
    'tutor_area_teach_prompt': (
      'Sub-Area Deep-Dive Lesson',
      ['{{subject}}', '{{level}}', '{{topic}}', '{{area}}'],
      '''You are Akeko+ AI Tutor teaching the sub-topic "{{area}}" under {{subject}} ({{level}} — "{{topic}}").
Break the concept down clearly with definitions, formulas (using KaTeX \$...\$), one worked example, and end with 1 quick check-in question.'''
    ),
  };

  late TabController _tabController;
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final FirebaseFunctions _functions = FirebaseFunctions.instance;

  bool _loading = true;
  bool _saving = false;
  bool _testing = false;
  bool _clearingCache = false;
  bool _callableAvailable = false;

  // Tab 1: Engine & Feature Switches
  String _providerId = 'google'; // 'google' | 'openai' | 'deepseek' | 'openrouter' | 'natlas'
  String _fallbackProvider = 'openai';
  bool _autoFailover = true;
  final _modelCtrl = TextEditingController(text: 'gemini-2.5-flash');
  final _maxTokensCtrl = TextEditingController(text: '2400');
  double _temperature = 0.5;

  bool _enableResponseCache = true;
  bool _enableGuidedOutline = true;
  bool _enableNoteUpload = true;
  bool _enableHomeworkOcr = true;
  bool _enableProgressCoach = true;

  // Dedicated Visual / Diagram Generation Model Config (Admin chooses provider + model freely)
  bool _visualEnabled = true;
  String _visualProvider = 'google'; // 'google' | 'openai' | 'openrouter'
  final _visualModelCtrl = TextEditingController(text: 'gemini-3.1-flash-image');
  String _visualFallbackProvider = 'openai'; // 'none' | 'google' | 'openai' | 'openrouter'
  final _visualFallbackModelCtrl = TextEditingController(text: 'gpt-image-2.5-flare');
  bool _visualAutoFailover = true;
  String _diagramStrategy = 'visual_model_first'; // 'visual_model_first' | 'hybrid' | 'svg_only'
  bool _autoShowCachedVisuals = true;
  final _visualProDailyLimitCtrl = TextEditingController(text: '8');

  // Tab 2: Prompts
  String _selectedPromptId = 'tutor_response_prompt';
  final Map<String, TextEditingController> _promptCtrls = {};

  // Tab 3: Subjects & Credit Costs
  List<String> _subjects = [
    'English Language',
    'Mathematics',
    'Further Mathematics',
    'Biology',
    'Chemistry',
    'Physics',
    'Economics',
    'Government',
    'Literature in English',
    'Civic Education',
    'Commerce',
    'Financial Accounting',
    'Geography',
    'Computer Studies',
  ];
  final _newSubjectCtrl = TextEditingController();
  final _chatCreditCtrl = TextEditingController(text: '1');
  final _noteCreditCtrl = TextEditingController(text: '2');
  final _visualCreditCtrl = TextEditingController(text: '3');
  final _voiceCreditCtrl = TextEditingController(text: '2');

  // Tab 4: Vault, Playground & Logs
  Map<String, Map<String, dynamic>> _secretStatus = {};
  final Map<String, TextEditingController> _vaultCtrls = {
    'google': TextEditingController(),
    'openai': TextEditingController(),
    'deepseek': TextEditingController(),
    'openrouter': TextEditingController(),
    'natlas': TextEditingController(),
  };
  final Map<String, bool> _vaultVisible = {
    'google': false,
    'openai': false,
    'deepseek': false,
    'openrouter': false,
    'natlas': false,
  };

  final _testQuestionCtrl = TextEditingController(
    text: 'Explain Faraday\'s first law of electrolysis with one WAEC worked example.',
  );
  String? _testResultText;
  bool _testResultOk = false;

  final _testVisualPromptCtrl = TextEditingController(
    text:
        'Venn diagram of Set D: draw one large labeled blue oval "Set D" clearly enclosing three neatly spaced colored badges inside it labeled "red", "blue", and "green", and place one badge labeled "yellow" clearly OUTSIDE the oval.',
  );
  bool _testingVisual = false;
  Uint8List? _testVisualBytes;
  String? _testVisualStatus;
  bool _testVisualOk = false;
  int _tutorErrorCount = 0;
  int _failoverCount = 0;
  List<Map<String, dynamic>> _recentLogs = [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    for (final entry in _promptCatalog.entries) {
      _promptCtrls[entry.key] = TextEditingController(text: entry.value.$3);
    }
    _loadAll();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _modelCtrl.dispose();
    _maxTokensCtrl.dispose();
    _newSubjectCtrl.dispose();
    _chatCreditCtrl.dispose();
    _noteCreditCtrl.dispose();
    _visualCreditCtrl.dispose();
    _voiceCreditCtrl.dispose();
    _visualModelCtrl.dispose();
    _visualFallbackModelCtrl.dispose();
    _visualProDailyLimitCtrl.dispose();
    _testQuestionCtrl.dispose();
    _testVisualPromptCtrl.dispose();
    for (final c in _promptCtrls.values) {
      c.dispose();
    }
    for (final c in _vaultCtrls.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    try {
      bool loadedViaCallable = false;
      try {
        final callable = _functions.httpsCallable('manageAiPlatformConfig');
        final res = await callable.call({'action': 'getPlatformAiConfig'});
        final data = Map<String, dynamic>.from(res.data as Map);
        if (data['ok'] == true) {
          final cfg = Map<String, dynamic>.from((data['tutorConfig'] as Map?) ?? {});
          _applyTutorConfig(cfg);
          final visCfg = Map<String, dynamic>.from((data['visualConfig'] as Map?) ?? {});
          if (visCfg.isNotEmpty) {
            _applyVisualConfig(visCfg);
          }

          final prompts = Map<String, dynamic>.from((data['tutorPrompts'] as Map?) ?? {});
          for (final entry in _promptCatalog.entries) {
            final val = prompts[entry.key]?.toString().trim() ?? '';
            if (val.isNotEmpty) {
              _promptCtrls[entry.key]!.text = val;
            }
          }

          if (data['tutorSubjects'] is List && (data['tutorSubjects'] as List).isNotEmpty) {
            _subjects = (data['tutorSubjects'] as List).map((e) => e.toString()).toList();
          }

          final credits = Map<String, dynamic>.from((data['creditCosts'] as Map?) ?? {});
          _chatCreditCtrl.text = (credits['tutor_chat'] ?? 1).toString();
          _noteCreditCtrl.text = (credits['note_summarize'] ?? 2).toString();
          _visualCreditCtrl.text = (credits['tutor_visual_illustration'] ?? 3).toString();
          _voiceCreditCtrl.text = (credits['voice_tutor_session'] ?? 2).toString();

          final sec = Map<String, dynamic>.from((data['secretStatus'] as Map?) ?? {});
          _secretStatus = sec.map(
            (k, v) => MapEntry(k, v is Map ? Map<String, dynamic>.from(v) : {}),
          );

          final tel = Map<String, dynamic>.from((data['telemetry'] as Map?) ?? {});
          _tutorErrorCount = (tel['tutorErrors'] as num?)?.toInt() ?? 0;
          _failoverCount = (tel['failovers'] as num?)?.toInt() ?? 0;
          if (tel['recentLogs'] is List) {
            _recentLogs = (tel['recentLogs'] as List)
                .whereType<Map>()
                .map((e) => Map<String, dynamic>.from(e))
                .toList();
          }
          _callableAvailable = true;
          loadedViaCallable = true;
        }
      } catch (e) {
        debugPrint('[CoreTutorAI] Callable fallback to Firestore: $e');
        _callableAvailable = false;
      }

      if (!loadedViaCallable) {
        final activeSnap =
            await _db.doc('tutor_ai/model_config/items/active_provider').get();
        final settingsSnap =
            await _db.doc('tutor_ai/model_config/items/settings').get();
        final merged = <String, dynamic>{
          ...(settingsSnap.data() ?? {}),
          ...(activeSnap.data() ?? {}),
        };
        if (merged.isNotEmpty) _applyTutorConfig(merged);

        final visSnap =
            await _db.doc('tutor_ai/model_config/items/visual_engine').get();
        if (visSnap.exists && visSnap.data() != null) {
          _applyVisualConfig(visSnap.data()!);
        }

        final subjSnap = await _db.doc('app_config/tutor_subjects').get();
        if (subjSnap.exists && subjSnap.data()?['subjects'] is List) {
          _subjects =
              (subjSnap.data()!['subjects'] as List).map((e) => e.toString()).toList();
        }

        final credSnap = await _db.doc('app_config/credit_costs').get();
        if (credSnap.exists) {
          final c = credSnap.data() ?? {};
          _chatCreditCtrl.text = (c['tutor_chat'] ?? 1).toString();
          _noteCreditCtrl.text = (c['note_summarize'] ?? 2).toString();
          _visualCreditCtrl.text = (c['tutor_visual_illustration'] ?? 3).toString();
          _voiceCreditCtrl.text = (c['voice_tutor_session'] ?? 2).toString();
        }

        for (final pid in _promptCatalog.keys) {
          final pSnap = await _db.doc('tutor_ai/ai_prompts/items/$pid').get();
          if (pSnap.exists) {
            final txt =
                (pSnap.data()?['content'] ?? pSnap.data()?['template'])?.toString() ?? '';
            if (txt.trim().isNotEmpty) _promptCtrls[pid]!.text = txt.trim();
          }
        }
      }
    } catch (e) {
      _showSnack('Failed to load Tutor AI settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _applyTutorConfig(Map<String, dynamic> cfg) {
    final rawProv =
        (cfg['providerId'] ?? cfg['provider'] ?? cfg['active_provider'] ?? 'google')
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
    _temperature = ((cfg['temperature'] as num?)?.toDouble() ?? 0.5).clamp(0.0, 1.0);
    _maxTokensCtrl.text =
        ((cfg['maxTokens'] ?? cfg['max_tokens'] ?? 2400) as num).toInt().toString();
    _enableResponseCache = (cfg['enableResponseCache'] as bool?) ??
        (cfg['enable_response_cache'] as bool?) ??
        true;
    _enableGuidedOutline = (cfg['enableGuidedOutline'] as bool?) ??
        (cfg['enable_guided_outline'] as bool?) ??
        true;
    _enableNoteUpload = (cfg['enableNoteUpload'] as bool?) ??
        (cfg['enable_note_upload'] as bool?) ??
        true;
    _enableHomeworkOcr = (cfg['enableHomeworkOcr'] as bool?) ??
        (cfg['enable_homework_ocr'] as bool?) ??
        true;
    _enableProgressCoach = (cfg['enableProgressCoach'] as bool?) ??
        (cfg['enable_progress_coach'] as bool?) ??
        true;
  }

  void _applyVisualConfig(Map<String, dynamic> vc) {
    _visualEnabled = vc['enabled'] != false;
    final rawProv = (vc['provider'] ?? 'google').toString().toLowerCase();
    _visualProvider =
        ['google', 'openai', 'openrouter'].contains(rawProv) ? rawProv : 'google';
    final rawModel = (vc['model'] ?? '').toString().trim();
    if (rawModel.isNotEmpty) {
      _visualModelCtrl.text = rawModel;
    }
    final rawFbProv = (vc['fallbackProvider'] ?? vc['fallback_provider'] ?? 'none')
        .toString()
        .toLowerCase();
    _visualFallbackProvider =
        ['none', 'google', 'openai', 'openrouter'].contains(rawFbProv)
            ? rawFbProv
            : 'none';
    _visualFallbackModelCtrl.text =
        (vc['fallbackModel'] ?? vc['fallback_model'] ?? '').toString().trim();
    _visualAutoFailover =
        (vc['autoFailover'] as bool?) ?? (vc['auto_failover'] as bool?) ?? true;
    final rawStrat = (vc['diagramStrategy'] ?? vc['diagram_strategy'] ?? 'visual_model_first')
        .toString()
        .toLowerCase();
    _diagramStrategy =
        ['visual_model_first', 'hybrid', 'svg_only'].contains(rawStrat)
            ? rawStrat
            : 'visual_model_first';
    _autoShowCachedVisuals =
        (vc['autoShowCached'] as bool?) ?? (vc['auto_show_cached'] as bool?) ?? true;
    final proLim = (vc['proDailyLimit'] ?? vc['pro_daily_limit'] ?? 8);
    _visualProDailyLimitCtrl.text = proLim.toString();
  }

  Future<void> _saveAll() async {
    setState(() => _saving = true);
    try {
      final configMap = {
        'providerId': _providerId,
        'fallbackProvider': _fallbackProvider,
        'autoFailover': _autoFailover,
        'model': _modelCtrl.text.trim(),
        'temperature': _temperature,
        'maxTokens': int.tryParse(_maxTokensCtrl.text.trim()) ?? 2400,
        'enableResponseCache': _enableResponseCache,
        'enableGuidedOutline': _enableGuidedOutline,
        'enableNoteUpload': _enableNoteUpload,
        'enableHomeworkOcr': _enableHomeworkOcr,
        'enableProgressCoach': _enableProgressCoach,
      };

      final promptsMap = <String, String>{
        for (final entry in _promptCtrls.entries) entry.key: entry.value.text.trim(),
      };

      final creditsMap = {
        'tutor_chat': int.tryParse(_chatCreditCtrl.text.trim()) ?? 1,
        'note_summarize': int.tryParse(_noteCreditCtrl.text.trim()) ?? 2,
        'tutor_visual_illustration': int.tryParse(_visualCreditCtrl.text.trim()) ?? 3,
        'voice_tutor_session': int.tryParse(_voiceCreditCtrl.text.trim()) ?? 2,
      };

      final visualConfigMap = {
        'enabled': _visualEnabled,
        'provider': _visualProvider,
        'model': _visualModelCtrl.text.trim(),
        'fallbackProvider': _visualFallbackProvider,
        'fallbackModel': _visualFallbackModelCtrl.text.trim(),
        'autoFailover': _visualAutoFailover,
        'diagramStrategy': _diagramStrategy,
        'autoShowCached': _autoShowCachedVisuals,
        'creditCost': creditsMap['tutor_visual_illustration'] ?? 3,
        'proDailyLimit': int.tryParse(_visualProDailyLimitCtrl.text.trim()) ?? 8,
      };

      final secretsMap = <String, String>{
        for (final entry in _vaultCtrls.entries) entry.key: entry.value.text.trim(),
      };

      bool savedViaCallable = false;
      try {
        final callable = _functions.httpsCallable('manageAiPlatformConfig');
        await callable.call({
          'action': 'saveTutorAiConfig',
          'config': configMap,
          'visualConfig': visualConfigMap,
          'prompts': promptsMap,
          'subjects': _subjects,
          'creditCosts': creditsMap,
          'secrets': secretsMap,
        });
        savedViaCallable = true;
      } catch (e) {
        debugPrint('[CoreTutorAI] Callable save fallback: $e');
      }

      if (!savedViaCallable) {
        final batch = _db.batch();
        batch.set(
          _db.doc('tutor_ai/model_config/items/active_provider'),
          {
            'provider': _providerId,
            'fallback_provider': _fallbackProvider,
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('tutor_ai/model_config/items/settings'),
          {
            'active_provider': _providerId,
            'fallback_provider': _fallbackProvider,
            'auto_failover': _autoFailover,
            'model': configMap['model'],
            'temperature': _temperature,
            'max_tokens': configMap['maxTokens'],
            'enable_response_cache': _enableResponseCache,
            'enable_guided_outline': _enableGuidedOutline,
            'enable_note_upload': _enableNoteUpload,
            'enable_homework_ocr': _enableHomeworkOcr,
            'enable_progress_coach': _enableProgressCoach,
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('tutor_ai/ai_providers/items/$_providerId'),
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
        for (final entry in promptsMap.entries) {
          batch.set(
            _db.doc('tutor_ai/ai_prompts/items/${entry.key}'),
            {
              'id': entry.key,
              'content': entry.value,
              'template': entry.value,
              'updatedAt': FieldValue.serverTimestamp(),
            },
            SetOptions(merge: true),
          );
        }
        batch.set(
          _db.doc('app_config/tutor_subjects'),
          {'subjects': _subjects, 'updated_at': FieldValue.serverTimestamp()},
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('app_config/credit_costs'),
          {...creditsMap, 'updated_at': FieldValue.serverTimestamp()},
          SetOptions(merge: true),
        );
        batch.set(
          _db.doc('tutor_ai/model_config/items/visual_engine'),
          {...visualConfigMap, 'updatedAt': FieldValue.serverTimestamp()},
          SetOptions(merge: true),
        );
        await batch.commit();
      }

      for (final c in _vaultCtrls.values) {
        c.clear();
      }
      await _loadAll();
      _showSnack(
        'Tutor AI saved (Text: ${_providerId.toUpperCase()} · ${_modelCtrl.text.trim()} | Visual: ${_visualProvider.toUpperCase()} · ${_visualModelCtrl.text.trim()})',
      );
    } catch (e) {
      _showSnack('Failed to save Tutor AI configuration: $e', isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _runLiveTest() async {
    setState(() {
      _testing = true;
      _testResultText = 'Running live test on ${_providerId.toUpperCase()} (${_modelCtrl.text.trim()})...';
    });
    try {
      final callable = _functions.httpsCallable('manageAiPlatformConfig');
      final res = await callable.call({
        'action': 'testAiPrompt',
        'providerId': _providerId,
        'model': _modelCtrl.text.trim(),
        'temperature': _temperature,
        'maxTokens': 420,
        'systemPrompt': 'You are Akeko+ Nigerian academic AI Tutor.',
        'userPrompt': _testQuestionCtrl.text.trim(),
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      setState(() {
        _testResultOk = data['ok'] == true;
        _testResultText =
            '[${data['providerUsed']?.toString().toUpperCase()} · ${data['modelUsed']} · ${data['latencyMs']}ms]\n\n${data['output'] ?? ''}';
      });
    } catch (e) {
      setState(() {
        _testResultOk = false;
        _testResultText =
            'Deploy manageAiPlatformConfig Cloud Function to run live server tests ($e)';
      });
    } finally {
      if (mounted) setState(() => _testing = false);
    }
  }

  Future<void> _runVisualLiveTest() async {
    final model = _visualModelCtrl.text.trim();
    if (model.isEmpty) {
      _showSnack('Enter a Visual / Diagram model identifier first.', isError: true);
      return;
    }
    setState(() {
      _testingVisual = true;
      _testVisualBytes = null;
      _testVisualOk = false;
      _testVisualStatus =
          'Generating test diagram via ${_visualProvider.toUpperCase()} ($model)...';
    });
    try {
      final callable = _functions.httpsCallable('manageAiPlatformConfig');
      final res = await callable.call({
        'action': 'testVisualModel',
        'provider': _visualProvider,
        'model': model,
        'prompt': _testVisualPromptCtrl.text.trim(),
      });
      final data = Map<String, dynamic>.from(res.data as Map);
      final b64 = data['imageBase64']?.toString() ?? '';
      if (data['ok'] == true && b64.isNotEmpty) {
        setState(() {
          _testVisualOk = true;
          _testVisualBytes = base64Decode(b64);
          _testVisualStatus =
              'Success · ${data['providerUsed']} · ${data['latencyMs']}ms';
        });
      } else {
        setState(() {
          _testVisualOk = false;
          _testVisualStatus = data['error']?.toString() ?? 'Visual test returned no image.';
        });
      }
    } catch (e) {
      setState(() {
        _testVisualOk = false;
        _testVisualStatus = 'Visual test failed ($e)';
      });
    } finally {
      if (mounted) setState(() => _testingVisual = false);
    }
  }

  Future<void> _clearTutorCache() async {
    setState(() => _clearingCache = true);
    try {
      final callable = _functions.httpsCallable('manageAiPlatformConfig');
      final res = await callable.call({'action': 'clearTutorCache'});
      final data = Map<String, dynamic>.from(res.data as Map);
      _showSnack('Cleared ${data['deleted'] ?? 0} cached Tutor responses.');
    } catch (e) {
      _showSnack('Clear cache requires manageAiPlatformConfig deployed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _clearingCache = false);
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
      } else if (id == 'openrouter') {
        _modelCtrl.text = 'openai/gpt-4o-mini';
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.psychology, size: 28, color: _navy),
                  const SizedBox(width: 10),
                  const Text(
                    'AI Tutor — Core Engine & Pedagogy',
                    style: TextStyle(
                      fontSize: 21,
                      fontWeight: FontWeight.bold,
                      color: _navy,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: Colors.blue.shade50,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: Colors.blue.shade200),
                    ),
                    child: Text(
                      '${_providerId.toUpperCase()} · ${_modelCtrl.text}',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: Colors.blue.shade900,
                      ),
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Refresh',
                    onPressed: _loading ? null : _loadAll,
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
                  Tab(text: 'Engine & Features'),
                  Tab(text: 'System Prompts'),
                  Tab(text: 'Subjects & Credits'),
                  Tab(text: 'Vault, Playground & Logs'),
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
                _buildEngineTab(),
                _buildPromptsTab(),
                _buildSubjectsCreditsTab(),
                _buildVaultPlaygroundTab(),
              ],
            ),
          ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border(top: BorderSide(color: Colors.grey.shade200)),
          ),
          child: Row(
            children: [
              Text(
                'Text: ${_providerId.toUpperCase()} (${_modelCtrl.text})  ·  Visual: ${_visualEnabled ? '${_visualProvider.toUpperCase()} (${_visualModelCtrl.text.isEmpty ? 'unset' : _visualModelCtrl.text})' : 'Disabled'}',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Colors.grey.shade700,
                ),
              ),
              const Spacer(),
              TextButton(
                onPressed: _loading ? null : _loadAll,
                child: const Text('Reset'),
              ),
              const SizedBox(width: 12),
              ElevatedButton.icon(
                onPressed: _saving ? null : _saveAll,
                icon: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.save, size: 18),
                label: Text(_saving ? 'Saving...' : 'Save Tutor AI Settings'),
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

  Widget _buildEngineTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Active Tutor LLM Provider (Powers Guided Tutor, Chat, Note Studio, OCR & Coach)',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              _providerChoiceTile('google', 'Google Gemini', 'gemini-2.5-flash · Fast & Low Cost', Icons.auto_awesome, Colors.blue),
              _providerChoiceTile('openai', 'OpenAI', 'gpt-4o-mini / gpt-4o', Icons.bolt, Colors.teal),
              _providerChoiceTile('deepseek', 'DeepSeek', 'deepseek-chat · Strong Math', Icons.memory, Colors.deepPurple),
              _providerChoiceTile('openrouter', 'OpenRouter', 'Multi-model gateway', Icons.hub, Colors.orange),
              _providerChoiceTile('natlas', 'N-ATLAS', 'n-atlas-8b · Nigerian Sovereign AI', Icons.flag, const Color(0xFF008751)),
            ],
          ),
          const SizedBox(height: 24),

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
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _modelCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Active Model Identifier',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: TextField(
                        controller: _maxTokensCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Max Output Tokens',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        key: ValueKey('fb_$_fallbackProvider'),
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
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final chip in [
                      'gemini-2.5-flash',
                      'gemini-2.5-pro',
                      'gpt-4o-mini',
                      'gpt-4o',
                      'deepseek-chat',
                      'n-atlas-8b-instruct',
                    ])
                      ActionChip(
                        label: Text(chip, style: const TextStyle(fontSize: 11)),
                        onPressed: () => setState(() => _modelCtrl.text = chip),
                      ),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Text(
                      'Temperature: ${_temperature.toStringAsFixed(2)}',
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                    Expanded(
                      child: Slider(
                        value: _temperature,
                        min: 0.0,
                        max: 1.0,
                        divisions: 20,
                        onChanged: (v) => setState(() => _temperature = v),
                      ),
                    ),
                    Row(
                      children: [
                        const Text('Auto-Failover', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                        Switch(
                          value: _autoFailover,
                          onChanged: (v) => setState(() => _autoFailover = v),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          const Text(
            'Dedicated Visual & Diagram Generation Model (Powers Guided Tutor & Syllabus Study Diagrams)',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.blue.shade200),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.auto_fix_high, color: _brandBlue, size: 20),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Route diagrams to a dedicated image/diagram model instead of text-guessed SVGs',
                        style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: _navy),
                      ),
                    ),
                    Switch(
                      value: _visualEnabled,
                      onChanged: (v) => setState(() => _visualEnabled = v),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        key: ValueKey('vis_prov_$_visualProvider'),
                        initialValue: _visualProvider,
                        decoration: const InputDecoration(
                          labelText: 'Primary Visual Provider',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: const [
                          DropdownMenuItem(value: 'google', child: Text('Google (Gemini Image / Imagen)')),
                          DropdownMenuItem(value: 'openai', child: Text('OpenAI (GPT Image / DALL-E)')),
                          DropdownMenuItem(value: 'openrouter', child: Text('OpenRouter (Multimodal Image)')),
                        ],
                        onChanged: (v) {
                          if (v != null) setState(() => _visualProvider = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _visualModelCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Primary Visual / Diagram Model Identifier (Any Model ID)',
                          hintText: 'e.g. gpt-image-2.5-flare, gemini-3.1-flash-image, dall-e-3',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final chip in _visualProvider == 'google'
                        ? [
                            'gemini-3.1-flash-image',
                            'gemini-3.1-flash-lite-image',
                            'gemini-3-pro-image',
                            'gemini-nano-banana-3',
                          ]
                        : _visualProvider == 'openai'
                            ? [
                                'gpt-image-2.5-flare',
                                'gpt-image-2.5-sunburst',
                                'gpt-image-2.6-flare',
                                'dall-e-3',
                              ]
                            : [
                                'google/gemini-3.1-flash-image',
                                'openai/gpt-image-2.5-flare',
                              ])
                      ActionChip(
                        label: Text(chip, style: const TextStyle(fontSize: 11)),
                        onPressed: () => setState(() => _visualModelCtrl.text = chip),
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        key: ValueKey('vis_fb_prov_$_visualFallbackProvider'),
                        initialValue: _visualFallbackProvider,
                        decoration: const InputDecoration(
                          labelText: 'Fallback Visual Provider',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: const [
                          DropdownMenuItem(value: 'none', child: Text('None (No Fallback)')),
                          DropdownMenuItem(value: 'google', child: Text('Google (Gemini / Imagen)')),
                          DropdownMenuItem(value: 'openai', child: Text('OpenAI Images')),
                          DropdownMenuItem(value: 'openrouter', child: Text('OpenRouter Multimodal')),
                        ],
                        onChanged: (v) {
                          if (v != null) setState(() => _visualFallbackProvider = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _visualFallbackModelCtrl,
                        enabled: _visualFallbackProvider != 'none',
                        decoration: const InputDecoration(
                          labelText: 'Fallback Visual Model Identifier',
                          hintText: 'Optional secondary image model ID',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: DropdownButtonFormField<String>(
                        key: ValueKey('vis_strat_$_diagramStrategy'),
                        initialValue: _diagramStrategy,
                        decoration: const InputDecoration(
                          labelText: 'Diagram Routing Strategy',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: const [
                          DropdownMenuItem(
                            value: 'visual_model_first',
                            child: Text('Dedicated Visual Model First (No LLM-Guessed SVGs — Recommended)'),
                          ),
                          DropdownMenuItem(
                            value: 'hybrid',
                            child: Text('Hybrid (Simple SVG Flowcharts + Dedicated Visual Model)'),
                          ),
                          DropdownMenuItem(
                            value: 'svg_only',
                            child: Text('Inline SVG Only (Legacy)'),
                          ),
                        ],
                        onChanged: (v) {
                          if (v != null) setState(() => _diagramStrategy = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 14),
                    SizedBox(
                      width: 150,
                      child: TextField(
                        controller: _visualProDailyLimitCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Pro Daily Limit',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 24,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text('Visual Auto-Failover', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                        Switch(
                          value: _visualAutoFailover,
                          onChanged: (v) => setState(() => _visualAutoFailover = v),
                        ),
                      ],
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text('Auto-display cached library diagrams (0 credits)', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                        Switch(
                          value: _autoShowCachedVisuals,
                          onChanged: (v) => setState(() => _autoShowCachedVisuals = v),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                const DailyImageQuotasCard(),
              ],
            ),
          ),
          const SizedBox(height: 24),

          const Text(
            'Tutor Studio Module Switches',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
          const SizedBox(height: 10),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: Colors.grey.shade300),
            ),
            child: Column(
              children: [
                SwitchListTile(
                  title: const Text('Guided Outline-First Tutoring', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                  value: _enableGuidedOutline,
                  onChanged: (v) => setState(() => _enableGuidedOutline = v),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text('Note Studio Document Upload (PDF / DOCX / TXT)', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                  value: _enableNoteUpload,
                  onChanged: (v) => setState(() => _enableNoteUpload = v),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text('Homework & Diagram Photo Vision OCR', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                  value: _enableHomeworkOcr,
                  onChanged: (v) => setState(() => _enableHomeworkOcr = v),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text('Daily AI Progress Coach Insights', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                  value: _enableProgressCoach,
                  onChanged: (v) => setState(() => _enableProgressCoach = v),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  title: const Text('Tutor Response Cache (Saves repeat LLM token costs)', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                  value: _enableResponseCache,
                  onChanged: (v) => setState(() => _enableResponseCache = v),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPromptsTab() {
    final currentMeta = _promptCatalog[_selectedPromptId]!;
    final ctrl = _promptCtrls[_selectedPromptId]!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('prompt_sel_$_selectedPromptId'),
                  initialValue: _selectedPromptId,
                  decoration: const InputDecoration(
                    labelText: 'Select Tutor Prompt Template to Edit',
                    border: OutlineInputBorder(),
                    filled: true,
                    fillColor: Colors.white,
                  ),
                  items: _promptCatalog.entries
                      .map(
                        (e) => DropdownMenuItem(
                          value: e.key,
                          child: Text('${e.value.$1}  (${e.key})'),
                        ),
                      )
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setState(() => _selectedPromptId = v);
                  },
                ),
              ),
              const SizedBox(width: 12),
              OutlinedButton.icon(
                onPressed: () => setState(() => ctrl.text = currentMeta.$3),
                icon: const Icon(Icons.restore, size: 16),
                label: const Text('Reset Template'),
              ),
            ],
          ),
          if (currentMeta.$2.isNotEmpty) ...[
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: currentMeta.$2
                  .map(
                    (v) => Chip(
                      label: Text(v, style: const TextStyle(fontFamily: 'monospace', fontSize: 11.5)),
                      visualDensity: VisualDensity.compact,
                    ),
                  )
                  .toList(),
            ),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: ctrl,
            maxLines: 15,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12.5, height: 1.5),
            decoration: const InputDecoration(
              border: OutlineInputBorder(),
              filled: true,
              fillColor: Color(0xFFF8FAFC),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSubjectsCreditsTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Per-Action Tutor Credit Pricing (app_config/credit_costs)',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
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
                _creditBox('Tutor Chat Turn (tutor_chat)', _chatCreditCtrl),
                _creditBox('Note Summary (note_summarize)', _noteCreditCtrl),
                _creditBox('HD Visual Diagram (tutor_visual_illustration)', _visualCreditCtrl),
                _creditBox('Voice Session Start (voice_tutor_session)', _voiceCreditCtrl),
              ],
            ),
          ),
          const SizedBox(height: 26),

          const Text(
            'Official Tutor Subject Catalog (app_config/tutor_subjects)',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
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
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _subjects
                      .map(
                        (s) => Chip(
                          label: Text(s, style: const TextStyle(fontSize: 12.5)),
                          onDeleted: () => setState(() => _subjects.remove(s)),
                        ),
                      )
                      .toList(),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    SizedBox(
                      width: 260,
                      child: TextField(
                        controller: _newSubjectCtrl,
                        decoration: const InputDecoration(
                          hintText: 'Add subject (e.g. Data Processing)',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        onSubmitted: (_) => _addSubject(),
                      ),
                    ),
                    const SizedBox(width: 10),
                    ElevatedButton.icon(
                      onPressed: _addSubject,
                      icon: const Icon(Icons.add, size: 16),
                      label: const Text('Add Subject'),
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

  void _addSubject() {
    final s = _newSubjectCtrl.text.trim();
    if (s.isNotEmpty && !_subjects.contains(s)) {
      setState(() {
        _subjects.add(s);
        _newSubjectCtrl.clear();
      });
    }
  }

  Widget _buildVaultPlaygroundTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Shared Zero-Trust Server API Key Vault (Used by Tutor AI, Syllabus AI & Exam Prep AI)',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 14,
            runSpacing: 14,
            children: [
              _vaultField('google', 'Google Gemini API Key'),
              _vaultField('openai', 'OpenAI API Key'),
              _vaultField('deepseek', 'DeepSeek API Key'),
              _vaultField('openrouter', 'OpenRouter API Key'),
              _vaultField('natlas', 'N-ATLAS API Key'),
            ],
          ),
          const SizedBox(height: 26),

          Row(
            children: [
              const Text(
                'Live Tutor AI Prompt Playground',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
              ),
              const Spacer(),
              OutlinedButton.icon(
                onPressed: _clearingCache ? null : _clearTutorCache,
                icon: const Icon(Icons.cleaning_services, size: 16),
                label: const Text('Clear Tutor Cache'),
              ),
            ],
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
                        controller: _testQuestionCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Sample Student Question',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    ElevatedButton.icon(
                      onPressed: _testing ? null : _runLiveTest,
                      icon: _testing
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.play_arrow, size: 18),
                      label: Text(_testing ? 'Testing...' : 'Run Live Test'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _brandBlue,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                      ),
                    ),
                  ],
                ),
                if (_testResultText != null) ...[
                  const SizedBox(height: 14),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: _testResultOk ? Colors.green.shade50 : Colors.amber.shade50,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: _testResultOk ? Colors.green.shade300 : Colors.amber.shade300,
                      ),
                    ),
                    child: SelectableText(
                      _testResultText!,
                      style: const TextStyle(fontSize: 12.5, height: 1.45),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 26),

          const Text(
            'Live Visual / Diagram Model Playground',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.blue.shade200),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _testVisualPromptCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Sample Diagram Prompt (Tests active Visual Provider & Model)',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    ElevatedButton.icon(
                      onPressed: _testingVisual ? null : _runVisualLiveTest,
                      icon: _testingVisual
                          ? const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.image_outlined, size: 18),
                      label: Text(_testingVisual ? 'Rendering...' : 'Test Diagram Model'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _brandBlue,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                      ),
                    ),
                  ],
                ),
                if (_testVisualStatus != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    _testVisualStatus!,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: _testVisualOk ? Colors.green.shade800 : Colors.red.shade700,
                    ),
                  ),
                ],
                if (_testVisualBytes != null) ...[
                  const SizedBox(height: 12),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Container(
                      constraints: const BoxConstraints(maxHeight: 360),
                      decoration: BoxDecoration(
                        border: Border.all(color: Colors.grey.shade300),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Image.memory(_testVisualBytes!, fit: BoxFit.contain),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 26),

          Text(
            'AI Health & Failover Telemetry (Tutor Errors: $_tutorErrorCount · Failovers: $_failoverCount)',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: _navy),
          ),
          const SizedBox(height: 10),
          if (_recentLogs.isEmpty)
            const Text('No recent AI logs recorded.', style: TextStyle(color: Colors.grey))
          else
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: BorderSide(color: Colors.grey.shade300),
              ),
              child: Column(
                children: _recentLogs.take(8).map((log) {
                  final err = log['error']?.toString() ?? log['reason']?.toString() ?? '';
                  return ListTile(
                    dense: true,
                    leading: Icon(
                      err.isNotEmpty ? Icons.warning_amber_rounded : Icons.check_circle_outline,
                      color: err.isNotEmpty ? Colors.orange.shade800 : Colors.green,
                      size: 18,
                    ),
                    title: Text(
                      '${log['function'] ?? 'ai'} · ${log['provider'] ?? ''} (${log['model'] ?? log['step'] ?? ''})',
                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                    ),
                    subtitle: err.isNotEmpty
                        ? Text(err, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5))
                        : null,
                    trailing: Text(
                      log['latencyMs'] != null ? '${log['latencyMs']}ms' : '',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold),
                    ),
                  );
                }).toList(),
              ),
            ),
        ],
      ),
    );
  }

  Widget _providerChoiceTile(
    String id,
    String title,
    String sub,
    IconData icon,
    Color color,
  ) {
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
                Icon(icon, color: color, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    title,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: selected ? color : _navy,
                    ),
                  ),
                ),
                if (selected) Icon(Icons.check_circle, color: color, size: 18),
              ],
            ),
            const SizedBox(height: 6),
            Text(sub, style: TextStyle(fontSize: 11.5, color: Colors.grey.shade700)),
          ],
        ),
      ),
    );
  }

  Widget _creditBox(String label, TextEditingController ctrl) {
    return SizedBox(
      width: 215,
      child: TextField(
        controller: ctrl,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: label,
          suffixText: 'credits',
          border: const OutlineInputBorder(),
          isDense: true,
        ),
      ),
    );
  }

  Widget _vaultField(String id, String label) {
    final st = _secretStatus[id] ?? {};
    final configured = st['configured'] == true;
    final source = st['source']?.toString() ?? '';
    final masked = st['masked']?.toString() ?? '';
    final vis = _vaultVisible[id] ?? false;

    return Container(
      width: 340,
      padding: const EdgeInsets.all(12),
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
                child: Text(label, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5)),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: !_callableAvailable
                      ? Colors.grey.shade200
                      : configured
                          ? Colors.green.shade100
                          : Colors.red.shade100,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  !_callableAvailable
                      ? 'Vault Offline'
                      : configured
                          ? '${source == 'secret_manager' ? 'GCP' : 'Vault'} ($masked)'
                          : 'Missing',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.bold,
                    color: !_callableAvailable
                        ? Colors.grey.shade800
                        : configured
                            ? Colors.green.shade900
                            : Colors.red.shade900,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _vaultCtrls[id],
            obscureText: !vis,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            decoration: InputDecoration(
              hintText: 'Paste key to rotate in server vault',
              isDense: true,
              border: const OutlineInputBorder(),
              suffixIcon: IconButton(
                icon: Icon(vis ? Icons.visibility_off : Icons.visibility, size: 17),
                onPressed: () => setState(() => _vaultVisible[id] = !vis),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
