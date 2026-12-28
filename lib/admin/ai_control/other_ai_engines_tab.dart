import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../shared/admin_components.dart';

/// Unified configuration & prompt version history for secondary AI engines:
/// Resume Studio AI, Career Advisor AI, Smart Learning & Study Planner AI,
/// and AI Mock Interview Coach.
class OtherAiEnginesTab extends StatefulWidget {
  const OtherAiEnginesTab({super.key});

  @override
  State<OtherAiEnginesTab> createState() => _OtherAiEnginesTabState();
}

class _OtherAiEnginesTabState extends State<OtherAiEnginesTab> {
  final _db = FirebaseFirestore.instance;

  static const _domains = <Map<String, String>>[
    {
      'id': 'resume_ai',
      'label': 'Resume Studio AI',
      'desc': 'ATS resume generation, tailoring, job URL extraction, and resume coach.',
      'docPath': 'app_config/resume_ai_config',
    },
    {
      'id': 'career_ai',
      'label': 'Career Advisor AI',
      'desc': 'Stage-adaptive career assessments, dossiers, and career coach.',
      'docPath': 'app_config/career_ai_config',
    },
    {
      'id': 'smart_learning',
      'label': 'Smart Learning & Study Planner',
      'desc': 'Study schedule insights, goal tracking, and academic coaching.',
      'docPath': 'app_config/smart_learning_ai_config',
    },
    {
      'id': 'mock_interview',
      'label': 'AI Mock Interview Coach',
      'desc': 'Role-specific interview questions, scoring rubrics, and feedback.',
      'docPath': 'app_config/mock_interview_ai_config',
    },
  ];

  static const _providers = <String>[
    'inherit_global',
    'google',
    'openai',
    'openrouter',
    'anthropic',
  ];

  static const _quickModels = <String>[
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gpt-4o-mini',
    'gpt-4o',
    'claude-3-5-sonnet-latest',
  ];

  String _selectedDomainId = 'resume_ai';
  bool _loading = true;
  bool _saving = false;

  String _provider = 'inherit_global';
  final _modelCtrl = TextEditingController();
  final _systemPromptCtrl = TextEditingController();
  final _changeNoteCtrl = TextEditingController();
  double _temperature = 0.5;
  int _maxTokens = 2500;
  bool _enabled = true;

  List<Map<String, dynamic>> _versions = [];

  Map<String, String> get _activeDomain =>
      _domains.firstWhere((d) => d['id'] == _selectedDomainId);

  @override
  void initState() {
    super.initState();
    _loadDomain();
  }

  @override
  void dispose() {
    _modelCtrl.dispose();
    _systemPromptCtrl.dispose();
    _changeNoteCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadDomain() async {
    setState(() => _loading = true);
    try {
      final docPath = _activeDomain['docPath']!;
      final [cfgSnap, verSnap] = await Future.wait([
        _db.doc(docPath).get(),
        _db
            .collection('ai_prompt_versions')
            .where('domain', isEqualTo: _selectedDomainId)
            .limit(20)
            .get(),
      ]);

      final d = (cfgSnap as DocumentSnapshot<Map<String, dynamic>>).data() ?? {};
      final vDocs = (verSnap as QuerySnapshot<Map<String, dynamic>>).docs
          .map((e) => {'id': e.id, ...e.data()})
          .toList()
        ..sort((a, b) {
          final at = (a['createdAt'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
          final bt = (b['createdAt'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
          return bt.compareTo(at);
        });

      if (!mounted) return;
      setState(() {
        final rawProv = (d['provider'] ?? 'inherit_global').toString();
        _provider = _providers.contains(rawProv) ? rawProv : 'inherit_global';
        _modelCtrl.text = (d['model'] ?? '').toString();
        _systemPromptCtrl.text = (d['systemPrompt'] ?? '').toString();
        _temperature = ((d['temperature'] as num?)?.toDouble() ?? 0.5).clamp(0.0, 1.5);
        _maxTokens = ((d['maxTokens'] as num?)?.toInt() ?? 2500).clamp(256, 8192);
        _enabled = d['enabled'] != false;
        _changeNoteCtrl.clear();
        _versions = vDocs;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to load config: $e'), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _saveDomain() async {
    setState(() => _saving = true);
    try {
      final adminEmail = FirebaseAuth.instance.currentUser?.email ?? 'admin';
      final docPath = _activeDomain['docPath']!;
      final promptText = _systemPromptCtrl.text.trim();
      final modelText = _modelCtrl.text.trim();

      await _db.doc(docPath).set({
        'domain': _selectedDomainId,
        'provider': _provider,
        'model': modelText,
        'systemPrompt': promptText,
        'temperature': _temperature,
        'maxTokens': _maxTokens,
        'enabled': _enabled,
        'updatedBy': adminEmail,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      // Mirror active provider to resume_ai legacy path when Resume AI is overridden
      if (_selectedDomainId == 'resume_ai' && _provider != 'inherit_global') {
        await _db.doc('resume_ai/model_config/items/active_provider').set({
          'provider': _provider,
          if (modelText.isNotEmpty) 'model': modelText,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
        if (modelText.isNotEmpty) {
          await _db.doc('resume_ai/ai_providers/items/$_provider').set({
            'model': modelText,
            'temperature': _temperature,
            'maxTokens': _maxTokens,
            'updatedAt': FieldValue.serverTimestamp(),
          }, SetOptions(merge: true));
        }
      }

      // Snapshot version history for 1-click rollback
      await _db.collection('ai_prompt_versions').add({
        'domain': _selectedDomainId,
        'provider': _provider,
        'model': modelText,
        'systemPrompt': promptText,
        'temperature': _temperature,
        'maxTokens': _maxTokens,
        'enabled': _enabled,
        'note': _changeNoteCtrl.text.trim().isNotEmpty
            ? _changeNoteCtrl.text.trim()
            : 'Updated configuration',
        'savedBy': adminEmail,
        'createdAt': FieldValue.serverTimestamp(),
      });

      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Saved ${_activeDomain['label']} & created version snapshot.'),
          backgroundColor: Colors.green,
        ),
      );
      await _loadDomain();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Save failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _restoreVersion(Map<String, dynamic> version) {
    setState(() {
      final rawProv = (version['provider'] ?? 'inherit_global').toString();
      _provider = _providers.contains(rawProv) ? rawProv : 'inherit_global';
      _modelCtrl.text = (version['model'] ?? '').toString();
      _systemPromptCtrl.text = (version['systemPrompt'] ?? '').toString();
      _temperature = ((version['temperature'] as num?)?.toDouble() ?? 0.5).clamp(0.0, 1.5);
      _maxTokens = ((version['maxTokens'] as num?)?.toInt() ?? 2500).clamp(256, 8192);
      _enabled = version['enabled'] != false;
      _changeNoteCtrl.text = 'Rollback to snapshot ${version['id']}';
    });
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Snapshot loaded into editor. Click "Save & Snapshot" to publish rollback.'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _domains.map((d) {
            final selected = d['id'] == _selectedDomainId;
            return ChoiceChip(
              label: Text(d['label']!),
              selected: selected,
              onSelected: (_) {
                setState(() => _selectedDomainId = d['id']!);
                _loadDomain();
              },
            );
          }).toList(),
        ),
        const SizedBox(height: 16),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(40),
            child: Center(child: CircularProgressIndicator()),
          )
        else ...[
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.6)),
            ),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _activeDomain['label']!,
                              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              _activeDomain['desc']!,
                              style: theme.textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                      AdminStatusPill(
                        label: _enabled ? 'ENABLED' : 'PAUSED',
                        tone: _enabled ? AdminBadgeTone.positive : AdminBadgeTone.warning,
                      ),
                      const SizedBox(width: 8),
                      Switch(
                        value: _enabled,
                        onChanged: (v) => setState(() => _enabled = v),
                      ),
                    ],
                  ),
                  const Divider(height: 24),
                  Wrap(
                    spacing: 14,
                    runSpacing: 14,
                    children: [
                      SizedBox(
                        width: 240,
                        child: DropdownButtonFormField<String>(
                          value: _provider,
                          decoration: const InputDecoration(
                            labelText: 'Provider Routing',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: const [
                            DropdownMenuItem(
                              value: 'inherit_global',
                              child: Text('Inherit Global Tutor Default'),
                            ),
                            DropdownMenuItem(value: 'google', child: Text('Google Gemini')),
                            DropdownMenuItem(value: 'openai', child: Text('OpenAI')),
                            DropdownMenuItem(value: 'openrouter', child: Text('OpenRouter')),
                            DropdownMenuItem(value: 'anthropic', child: Text('Anthropic Claude')),
                          ],
                          onChanged: (v) => setState(() => _provider = v ?? 'inherit_global'),
                        ),
                      ),
                      SizedBox(
                        width: 280,
                        child: TextField(
                          controller: _modelCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Model Override (blank = default)',
                            hintText: 'e.g., gemini-2.5-flash or gpt-4o-mini',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: _quickModels
                        .map((m) => ActionChip(
                              label: Text(m, style: const TextStyle(fontSize: 11)),
                              visualDensity: VisualDensity.compact,
                              onPressed: () => setState(() => _modelCtrl.text = m),
                            ))
                        .toList(),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Temperature: ${_temperature.toStringAsFixed(2)}'),
                            Slider(
                              value: _temperature,
                              min: 0.0,
                              max: 1.5,
                              divisions: 15,
                              onChanged: (v) => setState(() => _temperature = v),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 24),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Max Output Tokens: $_maxTokens'),
                            Slider(
                              value: _maxTokens.toDouble(),
                              min: 512,
                              max: 8192,
                              divisions: 15,
                              onChanged: (v) => setState(() => _maxTokens = v.round()),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _systemPromptCtrl,
                    maxLines: 8,
                    style: const TextStyle(fontFamily: 'IBMPlexMono', fontSize: 12),
                    decoration: const InputDecoration(
                      labelText: 'Domain System Prompt / Policy Add-on',
                      hintText:
                          'Leave blank to use default production prompt, or enter custom rubric/policy directives...',
                      alignLabelWithHint: true,
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _changeNoteCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Version Snapshot Note (Optional)',
                            hintText: 'e.g., Tightened ATS keyword rubric',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      FilledButton.icon(
                        onPressed: _saving ? null : _saveDomain,
                        icon: _saving
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.save_outlined, size: 18),
                        label: Text(_saving ? 'Saving...' : 'Save & Snapshot'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),
          Text(
            'Prompt & Config Version History (${_versions.length})',
            style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          if (_versions.isEmpty)
            const Card(
              elevation: 0,
              child: ListTile(
                leading: Icon(Icons.history),
                title: Text('No snapshots saved yet for this domain.'),
              ),
            )
          else
            ..._versions.map((v) {
              final ts = (v['createdAt'] as Timestamp?)?.toDate();
              final dateStr = ts != null ? DateFormat('MMM d, y · HH:mm').format(ts) : 'Pending';
              return Card(
                elevation: 0,
                margin: const EdgeInsets.only(bottom: 8),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                  side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
                ),
                child: ListTile(
                  leading: const Icon(Icons.history_outlined),
                  title: Text((v['note'] ?? 'Snapshot').toString()),
                  subtitle: Text(
                    '$dateStr • by ${v['savedBy'] ?? 'admin'} • ${v['provider'] ?? 'inherit_global'} / ${(v['model'] ?? '').toString().isEmpty ? 'default' : v['model']}',
                  ),
                  trailing: OutlinedButton.icon(
                    onPressed: () => _restoreVersion(v),
                    icon: const Icon(Icons.restore, size: 16),
                    label: const Text('Load'),
                  ),
                ),
              );
            }),
        ],
      ],
    );
  }
}
