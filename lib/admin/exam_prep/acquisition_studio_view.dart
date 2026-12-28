import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/math_markdown_body.dart';
import 'question_chain_dialogs.dart';

/// Compliant Exam Question Acquisition Studio & Staging Review Workbench.
/// Supports:
///  1. Permitted Web URL Fetcher (respects robots.txt, stops cleanly on WAF/CAPTCHA/403)
///  2. Admin HTML / Text Paste or .html File Structural Importer
///  3. Open / Licensed Past-Question API Connector (e.g., ALOC / Partner JSON feeds)
/// All channels strip third-party answers (Answer-Key-Free), reconstruct chains/diagrams
/// into Akeko+ JSON v2.0, and stage into `harvest_staging_batches` for review before publish.
class AcquisitionStudioView extends StatefulWidget {
  const AcquisitionStudioView({super.key});

  @override
  State<AcquisitionStudioView> createState() => _AcquisitionStudioViewState();
}

class _AcquisitionStudioViewState extends State<AcquisitionStudioView> {
  final _service = ExamPrepService();
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instance;

  List<String> _examTypes = [];
  List<String> _subjects = [];
  String? _selectedExamType;
  String? _selectedSubject;
  String _defaultType = 'MCQ';
  final _yearCtrl = TextEditingController();

  // Channel: 'web_url' | 'html_text' | 'open_api'
  String _channel = 'web_url';
  final _urlCtrl = TextEditingController();
  final _targetCountCtrl = TextEditingController(text: '20');
  final _maxPagesCtrl = TextEditingController(text: '10');
  final _licenseCtrl = TextEditingController(text: 'admin_permitted_source');
  final _htmlCtrl = TextEditingController();
  final _sourceLabelCtrl = TextEditingController(text: 'Admin HTML / Text Paste');
  final _apiUrlCtrl = TextEditingController();
  final _apiTokenCtrl = TextEditingController();
  final _apiHeaderCtrl = TextEditingController(text: 'AccessToken');

  bool _loadingConfig = true;
  bool _running = false;
  String? _statusMsg;
  bool _statusIsError = false;
  String? _discoveredNextPageUrl;

  late final Stream<QuerySnapshot<Map<String, dynamic>>> _stagingStream;

  @override
  void initState() {
    super.initState();
    _stagingStream = _db
        .collection('harvest_staging_batches')
        .orderBy('createdAt', descending: true)
        .limit(40)
        .snapshots();
    _loadBoards();
  }

  @override
  void dispose() {
    _yearCtrl.dispose();
    _urlCtrl.dispose();
    _targetCountCtrl.dispose();
    _maxPagesCtrl.dispose();
    _licenseCtrl.dispose();
    _htmlCtrl.dispose();
    _sourceLabelCtrl.dispose();
    _apiUrlCtrl.dispose();
    _apiTokenCtrl.dispose();
    _apiHeaderCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadBoards() async {
    try {
      final types = await _service.getExamTypes();
      if (!mounted) return;
      setState(() {
        _examTypes = types;
        _selectedExamType = types.isNotEmpty ? types.first : null;
        _loadingConfig = false;
      });
      if (_selectedExamType != null) {
        await _loadSubjects(_selectedExamType!);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadingConfig = false;
          _statusIsError = true;
          _statusMsg = 'Failed to load exam boards: $e';
        });
      }
    }
  }

  Future<void> _loadSubjects(String board) async {
    try {
      final subs = await _service.getSubjectsForExam(board);
      if (!mounted) return;
      setState(() {
        _subjects = subs;
        _selectedSubject = subs.isNotEmpty ? subs.first : null;
      });
    } catch (_) {}
  }

  Future<void> _pickHtmlFile() async {
    final picked = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['html', 'htm', 'txt', 'md'],
      withData: true,
    );
    final bytes = picked?.files.single.bytes;
    if (bytes != null && mounted) {
      setState(() {
        _htmlCtrl.text = utf8.decode(bytes, allowMalformed: true);
        _sourceLabelCtrl.text = picked!.files.single.name;
      });
    }
  }

  Future<void> _runHarvest({String? overrideUrl}) async {
    if (_selectedExamType == null || _selectedSubject == null) {
      setState(() {
        _statusIsError = true;
        _statusMsg = 'Select an Exam Board and Subject first.';
      });
      return;
    }

    final parsedTargetCount = (int.tryParse(_targetCountCtrl.text.trim()) ?? 20).clamp(1, 100);
    final parsedMaxPages = (int.tryParse(_maxPagesCtrl.text.trim()) ?? 10).clamp(1, 25);

    setState(() {
      _running = true;
      _statusIsError = false;
      _statusMsg = _channel == 'web_url'
          ? 'Checking robots.txt, navigating pages & extracting up to $parsedTargetCount questions into JSON v2.0...'
          : _channel == 'open_api'
              ? 'Connecting to API & normalizing up to $parsedTargetCount questions into JSON v2.0...'
              : 'Structuring HTML/Text & detecting multi-question chains...';
      _discoveredNextPageUrl = null;
    });

    try {
      final callable = _functions.httpsCallable(
        'harvestExamSource',
        options: HttpsCallableOptions(timeout: const Duration(minutes: 9)),
      );

      final Map<String, dynamic> payload;
      if (_channel == 'web_url') {
        final targetUrl = (overrideUrl ?? _urlCtrl.text).trim();
        if (targetUrl.isEmpty) throw Exception('Enter a public https:// URL.');
        payload = {
          'action': 'analyze_and_stage_url',
          'url': targetUrl,
          'exam_type': _selectedExamType,
          'subject': _selectedSubject,
          if (_yearCtrl.text.trim().isNotEmpty) 'year': _yearCtrl.text.trim(),
          'question_type': _defaultType,
          'license_note': _licenseCtrl.text.trim(),
          'target_count': parsedTargetCount,
          'max_pages': parsedMaxPages,
        };
      } else if (_channel == 'html_text') {
        final raw = _htmlCtrl.text.trim();
        if (raw.length < 20) throw Exception('Paste HTML or exam text (or load a file) first.');
        payload = {
          'action': 'parse_and_stage_html_text',
          'content': raw,
          'exam_type': _selectedExamType,
          'subject': _selectedSubject,
          if (_yearCtrl.text.trim().isNotEmpty) 'year': _yearCtrl.text.trim(),
          'question_type': _defaultType,
          'source_label': _sourceLabelCtrl.text.trim(),
        };
      } else {
        final apiUrl = _apiUrlCtrl.text.trim();
        if (apiUrl.isEmpty) throw Exception('Enter an API endpoint URL.');
        payload = {
          'action': 'import_open_api_pack',
          'api_url': apiUrl,
          'api_token': _apiTokenCtrl.text.trim(),
          'token_header': _apiHeaderCtrl.text.trim().isEmpty
              ? 'AccessToken'
              : _apiHeaderCtrl.text.trim(),
          'exam_type': _selectedExamType,
          'subject': _selectedSubject,
          if (_yearCtrl.text.trim().isNotEmpty) 'year': _yearCtrl.text.trim(),
          'question_type': _defaultType,
          'target_count': parsedTargetCount,
        };
      }

      final res = await callable.call(payload);
      final data = Map<String, dynamic>.from(res.data as Map);

      if (data['blocked'] == true) {
        setState(() {
          _statusIsError = true;
          _statusMsg = (data['reason'] ?? 'Target URL blocked automated access.').toString();
        });
        return;
      }

      final qCount = data['questionCount'] ?? 0;
      final sCount = data['stimuliCount'] ?? 0;
      final pagesFetched = data['pagesFetched'];
      final imgCount = data['detectedImageCount'] ?? 0;
      final stoppedReason = data['stoppedReason']?.toString() ?? '';
      final totalAvailable = data['totalAvailable'];
      final pagesAvailable = data['pagesAvailable'];
      final nextUrl = data['nextPageUrl']?.toString();
      setState(() {
        _statusIsError = false;
        _discoveredNextPageUrl = nextUrl;
        _statusMsg =
            'Staged $qCount question(s), $sCount exhibit(s), & $imgCount image(s)'
            '${pagesFetched != null ? ' across $pagesFetched page(s)' : ''}'
            '${totalAvailable != null ? ' (source has $totalAvailable questions over ${pagesAvailable ?? '?'} pages)' : ''}!'
            '${stoppedReason.isNotEmpty ? ' $stoppedReason' : ''} Review and click Approve & Publish.';
      });
    } on FirebaseFunctionsException catch (e) {
      setState(() {
        _statusIsError = true;
        _statusMsg = e.message ?? 'Acquisition failed (${e.code}).';
      });
    } catch (e) {
      setState(() {
        _statusIsError = true;
        _statusMsg = 'Error: $e';
      });
    } finally {
      if (mounted) setState(() => _running = false);
    }
  }

  void _openBatchInspector(String batchId, Map<String, dynamic> batchData) {
    showDialog(
      context: context,
      builder: (_) => _StagingBatchInspectorDialog(
        batchId: batchId,
        batchData: batchData,
      ),
    );
  }

  Future<void> _discardBatch(String batchId) async {
    try {
      await _functions.httpsCallable('harvestExamSource').call({
        'action': 'discard_staging_batch',
        'batch_id': batchId,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Staging batch discarded.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Discard failed: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_loadingConfig) {
      return const Center(child: CircularProgressIndicator());
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 1020;
        final sourcePane = _buildSourceConfigurator(theme);
        final queuePane = _buildStagingQueue(theme);
        if (wide) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(flex: 5, child: SingleChildScrollView(padding: const EdgeInsets.all(20), child: sourcePane)),
              const VerticalDivider(width: 1),
              Expanded(flex: 6, child: queuePane),
            ],
          );
        }
        return SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              sourcePane,
              const SizedBox(height: 16),
              SizedBox(height: 520, child: queuePane),
            ],
          ),
        );
      },
    );
  }

  Widget _buildSourceConfigurator(ThemeData theme) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Exam Acquisition Studio (JSON v2.0 Pipeline)',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 4),
        Text(
          'Structure questions from permitted URLs, HTML/Text pastes, or open/licensed APIs into Answer-Key-Free JSON v2.0 with automatic chain & diagram detection.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: theme.colorScheme.primaryContainer.withValues(alpha: 0.25),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: theme.colorScheme.primary.withValues(alpha: 0.25)),
          ),
          child: const Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.verified_user_outlined, size: 18),
              SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Compliance Guardrails Active: Honors robots.txt, stops cleanly on Cloudflare/CAPTCHA/WAF blocks, strips third-party explanations (100% Answer-Key-Free), and stages batches for human QA before publishing.',
                  style: TextStyle(fontSize: 12),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        // Target Bank Scope
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                value: _examTypes.contains(_selectedExamType) ? _selectedExamType : null,
                decoration: const InputDecoration(
                  labelText: 'Target Board',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: _examTypes.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                onChanged: (v) {
                  setState(() {
                    _selectedExamType = v;
                    _selectedSubject = null;
                    _subjects = [];
                  });
                  if (v != null) _loadSubjects(v);
                },
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: DropdownButtonFormField<String>(
                value: _subjects.contains(_selectedSubject) ? _selectedSubject : null,
                decoration: const InputDecoration(
                  labelText: 'Target Subject',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: _subjects.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                onChanged: (v) => setState(() => _selectedSubject = v),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _yearCtrl,
                decoration: const InputDecoration(
                  labelText: 'Default Year (Optional)',
                  hintText: 'e.g., 2024',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: DropdownButtonFormField<String>(
                value: _defaultType,
                decoration: const InputDecoration(
                  labelText: 'Default Type',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: const [
                  DropdownMenuItem(value: 'MCQ', child: Text('MCQ')),
                  DropdownMenuItem(value: 'Theory', child: Text('Theory')),
                ],
                onChanged: (v) => setState(() => _defaultType = v ?? 'MCQ'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'web_url', icon: Icon(Icons.public, size: 16), label: Text('Permitted URL')),
            ButtonSegment(value: 'html_text', icon: Icon(Icons.code, size: 16), label: Text('HTML / Paste')),
            ButtonSegment(value: 'open_api', icon: Icon(Icons.api, size: 16), label: Text('Open API')),
          ],
          selected: {_channel},
          onSelectionChanged: (s) => setState(() => _channel = s.first),
        ),
        const SizedBox(height: 14),
        if (_channel == 'web_url') ...[
          TextField(
            controller: _urlCtrl,
            decoration: const InputDecoration(
              labelText: 'Permitted Public Question Page URL',
              hintText: 'https://...',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _targetCountCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(
                    labelText: 'Target Questions (1–100)',
                    hintText: 'e.g., 20',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: _maxPagesCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(
                    labelText: 'Max Pages to Follow (1–25)',
                    hintText: 'e.g., 10',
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
            children: [10, 20, 40, 60].map((preset) {
              return ActionChip(
                visualDensity: VisualDensity.compact,
                label: Text('$preset Qs', style: const TextStyle(fontSize: 11)),
                onPressed: () {
                  setState(() {
                    _targetCountCtrl.text = '$preset';
                    _maxPagesCtrl.text = '${(preset / 4).ceil().clamp(2, 20) + 2}';
                  });
                },
              );
            }).toList(),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _licenseCtrl,
            decoration: const InputDecoration(
              labelText: 'Source Permission / Attribution Note',
              border: OutlineInputBorder(),
              isDense: true,
            ),
          ),
        ] else if (_channel == 'html_text') ...[
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _sourceLabelCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Source Label',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton.icon(
                onPressed: _pickHtmlFile,
                icon: const Icon(Icons.upload_file, size: 16),
                label: const Text('Load .html / .txt'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _htmlCtrl,
            maxLines: 8,
            style: const TextStyle(fontFamily: 'IBMPlexMono', fontSize: 12),
            decoration: const InputDecoration(
              labelText: 'Paste Raw HTML or Exam Questions Text',
              hintText: 'Paste raw webpage HTML (tables, <img>, <sup>/<sub> preserved) or plain text...',
              alignLabelWithHint: true,
              border: OutlineInputBorder(),
            ),
          ),
        ] else ...[
          TextField(
            controller: _apiUrlCtrl,
            decoration: const InputDecoration(
              labelText: 'Open / Licensed JSON API Endpoint URL',
              hintText: 'e.g., https://questions.aloc.com.ng/api/v2/m?subject=mathematics&year=2020&type=utme',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _apiHeaderCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Token Header Name',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: TextField(
                  controller: _apiTokenCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'API Access Token (Optional)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
            ],
          ),
        ],
        const SizedBox(height: 14),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: _running ? null : () => _runHarvest(),
            icon: _running
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                  )
                : const Icon(Icons.auto_awesome, size: 18),
            label: Text(_running ? 'Analyzing & Staging...' : 'Analyze, Structure & Stage for Review'),
          ),
        ),
        if (_statusMsg != null) ...[
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: _statusIsError
                  ? Colors.red.withValues(alpha: 0.08)
                  : Colors.green.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color: _statusIsError
                    ? Colors.red.withValues(alpha: 0.4)
                    : Colors.green.withValues(alpha: 0.4),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _statusMsg!,
                  style: TextStyle(
                    fontSize: 12,
                    color: _statusIsError ? Colors.red.shade800 : Colors.green.shade800,
                  ),
                ),
                if (_discoveredNextPageUrl != null) ...[
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: _running
                        ? null
                        : () {
                            _urlCtrl.text = _discoveredNextPageUrl!;
                            _runHarvest(overrideUrl: _discoveredNextPageUrl);
                          },
                    icon: const Icon(Icons.navigate_next, size: 16),
                    label: Text(
                      'Fetch Next Page (${_discoveredNextPageUrl!.length > 48 ? '${_discoveredNextPageUrl!.substring(0, 48)}...' : _discoveredNextPageUrl})',
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStagingQueue(ThemeData theme) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
          child: Row(
            children: [
              const Expanded(
                child: Text(
                  'Staging Review Queue',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                ),
              ),
              TextButton.icon(
                onPressed: () {
                  Clipboard.setData(const ClipboardData(text: kAkekoExamPackV2Template));
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Copied JSON v2.0 schema template.')),
                  );
                },
                icon: const Icon(Icons.copy, size: 15),
                label: const Text('JSON v2 Template'),
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: _stagingStream,
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return Center(child: Text('Error loading staging queue: ${snapshot.error}'));
              }
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Text(
                      'No staged batches yet. Use a source connector on the left to extract & stage questions into JSON v2.0.',
                      textAlign: TextAlign.center,
                    ),
                  ),
                );
              }
              return ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: docs.length,
                itemBuilder: (context, idx) {
                  final doc = docs[idx];
                  final d = doc.data();
                  final status = (d['status'] ?? 'staged').toString();
                  final isPublished = status == 'published';
                  final ts = (d['createdAt'] as Timestamp?)?.toDate();
                  final dateStr = ts != null ? DateFormat('MMM d · HH:mm').format(ts) : '';
                  final warnings = (d['warnings'] as List?) ?? [];

                  return Card(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: ListTile(
                      onTap: () => _openBatchInspector(doc.id, d),
                      leading: CircleAvatar(
                        backgroundColor: isPublished
                            ? Colors.green.withValues(alpha: 0.14)
                            : theme.colorScheme.primaryContainer,
                        child: Icon(
                          isPublished ? Icons.check_circle_outline : Icons.pending_actions,
                          color: isPublished ? Colors.green.shade700 : theme.colorScheme.primary,
                        ),
                      ),
                      title: Text(
                        '${d['examType'] ?? ''} · ${d['subject'] ?? ''}${d['year'] != null ? ' (${d['year']})' : ''} — ${d['questionCount'] ?? 0} Qs',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      subtitle: Text(
                        'Source: ${d['sourceLabel'] ?? d['sourceType']}'
                        '${d['pagesFetched'] != null ? ' · ${d['pagesFetched']} pg(s)' : ''}'
                        ' · ${d['stimuliCount'] ?? 0} exhibits · ${d['chainedCount'] ?? 0} chained'
                        '${(d['detectedImageCount'] ?? 0) > 0 ? ' · ${d['detectedImageCount']} img(s)' : ''}'
                        '${warnings.isNotEmpty ? ' · ${warnings.length} warning(s)' : ''}'
                        '${dateStr.isNotEmpty ? ' · $dateStr' : ''}',
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Chip(
                            visualDensity: VisualDensity.compact,
                            label: Text(status.toUpperCase(), style: const TextStyle(fontSize: 10)),
                          ),
                          const SizedBox(width: 4),
                          IconButton(
                            tooltip: 'Inspect & Publish',
                            icon: const Icon(Icons.open_in_new, size: 18),
                            onPressed: () => _openBatchInspector(doc.id, d),
                          ),
                          if (!isPublished)
                            IconButton(
                              tooltip: 'Discard Batch',
                              icon: const Icon(Icons.delete_outline, color: Colors.red, size: 18),
                              onPressed: () => _discardBatch(doc.id),
                            ),
                        ],
                      ),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

class _StagingBatchInspectorDialog extends StatefulWidget {
  final String batchId;
  final Map<String, dynamic> batchData;

  const _StagingBatchInspectorDialog({
    required this.batchId,
    required this.batchData,
  });

  @override
  State<_StagingBatchInspectorDialog> createState() => _StagingBatchInspectorDialogState();
}

class _StagingBatchInspectorDialogState extends State<_StagingBatchInspectorDialog> {
  bool _editJsonMode = false;
  bool _publishing = false;
  late TextEditingController _jsonCtrl;
  late Map<String, dynamic> _pack;

  @override
  void initState() {
    super.initState();
    _pack = Map<String, dynamic>.from((widget.batchData['pack'] as Map?) ?? {});
    _jsonCtrl = TextEditingController(
      text: const JsonEncoder.withIndent('  ').convert(_pack),
    );
  }

  @override
  void dispose() {
    _jsonCtrl.dispose();
    super.dispose();
  }

  Future<void> _publish() async {
    Map<String, dynamic> publishPack = _pack;
    if (_editJsonMode) {
      try {
        final decoded = jsonDecode(_jsonCtrl.text);
        if (decoded is! Map<String, dynamic>) {
          throw Exception('Pack must be a JSON object.');
        }
        publishPack = decoded;
      } catch (e) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Invalid JSON: $e'), backgroundColor: Colors.red),
        );
        return;
      }
    }

    setState(() => _publishing = true);
    try {
      final res = await FirebaseFunctions.instance
          .httpsCallable(
            'harvestExamSource',
            options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
          )
          .call({
        'action': 'publish_staging_batch',
        'batch_id': widget.batchId,
        'override_pack': publishPack,
      });
      final d = Map<String, dynamic>.from(res.data as Map);
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Published ${d['count']} questions (${d['createdCount']} new, ${d['updatedCount']} updated) & ${d['stimuliCount']} exhibits to Exam Bank!',
          ),
          backgroundColor: Colors.green,
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Publish failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final stimuli = ((_pack['stimuli'] as List?) ?? []).whereType<Map>().toList();
    final questions = ((_pack['questions'] as List?) ?? []).whereType<Map>().toList();
    final warnings = ((widget.batchData['warnings'] as List?) ?? []).map((e) => e.toString()).toList();
    final isPublished = widget.batchData['status'] == 'published';

    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 880, maxHeight: 780),
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Review Staged Pack — ${widget.batchData['examType']} · ${widget.batchData['subject']} (${questions.length} Qs · ${stimuli.length} Exhibits)',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                ),
                SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(value: false, label: Text('Visual QA')),
                    ButtonSegment(value: true, label: Text('Edit JSON v2')),
                  ],
                  selected: {_editJsonMode},
                  onSelectionChanged: (s) => setState(() => _editJsonMode = s.first),
                ),
                const SizedBox(width: 8),
                IconButton(
                  tooltip: 'Copy JSON v2.0',
                  icon: const Icon(Icons.copy),
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: _jsonCtrl.text));
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Copied JSON v2.0 pack.')),
                    );
                  },
                ),
              ],
            ),
            if (warnings.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.orange.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  'Warnings: ${warnings.take(4).join(' | ')}',
                  style: TextStyle(fontSize: 12, color: Colors.orange.shade900),
                ),
              ),
            ],
            const SizedBox(height: 12),
            Expanded(
              child: _editJsonMode
                  ? TextField(
                      controller: _jsonCtrl,
                      maxLines: null,
                      expands: true,
                      textAlignVertical: TextAlignVertical.top,
                      style: const TextStyle(fontFamily: 'IBMPlexMono', fontSize: 12),
                      decoration: const InputDecoration(border: OutlineInputBorder()),
                    )
                  : ListView(
                      children: [
                        if (stimuli.isNotEmpty) ...[
                          const Text('Shared Exhibits / Chains:',
                              style: TextStyle(fontWeight: FontWeight.bold)),
                          const SizedBox(height: 6),
                          ...stimuli.map((st) => Card(
                                margin: const EdgeInsets.only(bottom: 8),
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '[${(st['stimulus_type'] ?? 'exhibit').toString().toUpperCase()}] ${st['title'] ?? st['id']} · Qs: ${(st['assigned_questions'] as List?)?.join(', ') ?? ''}',
                                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                      ),
                                      if ((st['instruction'] ?? '').toString().isNotEmpty) ...[
                                        const SizedBox(height: 6),
                                        MathMarkdownBody(data: st['instruction'].toString()),
                                      ],
                                      if ((st['content_markdown'] ?? '').toString().isNotEmpty) ...[
                                        const SizedBox(height: 6),
                                        MathMarkdownBody(data: st['content_markdown'].toString()),
                                      ],
                                      if ((st['media_url'] ?? '').toString().trim().isNotEmpty) ...[
                                        const SizedBox(height: 8),
                                        _buildMediaPreview(
                                          context,
                                          st['media_url'].toString().trim(),
                                          alt: st['media_alt']?.toString(),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              )),
                          const SizedBox(height: 12),
                        ],
                        const Text('Extracted Questions (Answer-Key-Free):',
                            style: TextStyle(fontWeight: FontWeight.bold)),
                        const SizedBox(height: 6),
                        ...questions.map((q) {
                          final opts = ((q['options'] as List?) ?? []).map((e) => e.toString()).toList();
                          final stimRef = (q['stimulus_ref'] ?? '').toString();
                          final qMediaUrl = (q['media_url'] ?? q['image_url'] ?? '').toString().trim();
                          return Card(
                            margin: const EdgeInsets.only(bottom: 8),
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Wrap(
                                    spacing: 6,
                                    children: [
                                      Chip(
                                        visualDensity: VisualDensity.compact,
                                        label: Text('Q#${q['question_number'] ?? '?'}'),
                                      ),
                                      if (q['year'] != null)
                                        Chip(visualDensity: VisualDensity.compact, label: Text('${q['year']}')),
                                      if (stimRef.isNotEmpty)
                                        Chip(
                                          visualDensity: VisualDensity.compact,
                                          label: Text('Chain: $stimRef (#${q['group_order'] ?? ''})'),
                                        ),
                                      if (qMediaUrl.isNotEmpty)
                                        const Chip(
                                          visualDensity: VisualDensity.compact,
                                          avatar: Icon(Icons.image_outlined, size: 14),
                                          label: Text('Has Image'),
                                        ),
                                      if ((q['topic'] ?? '').toString().isNotEmpty)
                                        Chip(visualDensity: VisualDensity.compact, label: Text('${q['topic']}')),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  MathMarkdownBody(data: (q['question_text'] ?? '').toString()),
                                  if (qMediaUrl.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    _buildMediaPreview(
                                      context,
                                      qMediaUrl,
                                      alt: q['media_alt']?.toString(),
                                    ),
                                  ],
                                  if (opts.isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    ...opts.asMap().entries.map((e) => Padding(
                                          padding: const EdgeInsets.only(bottom: 2),
                                          child: Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Text('${String.fromCharCode(65 + e.key)}. ',
                                                  style: const TextStyle(fontWeight: FontWeight.bold)),
                                              Expanded(child: MathMarkdownBody(data: e.value)),
                                            ],
                                          ),
                                        )),
                                  ],
                                ],
                              ),
                            ),
                          );
                        }),
                      ],
                    ),
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _publishing ? null : () => Navigator.pop(context),
                  child: const Text('Close'),
                ),
                const SizedBox(width: 8),
                if (!isPublished)
                  FilledButton.icon(
                    onPressed: _publishing ? null : _publish,
                    icon: _publishing
                        ? const SizedBox(
                            width: 15,
                            height: 15,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.publish, size: 18),
                    label: Text(_publishing ? 'Publishing & Re-hosting Images...' : 'Approve & Publish to Exam Bank'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMediaPreview(BuildContext context, String url, {String? alt}) {
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Theme.of(context).dividerColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 180),
              child: Image.network(
                url,
                fit: BoxFit.contain,
                errorBuilder: (context, error, stackTrace) => const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.broken_image_outlined, size: 16),
                    SizedBox(width: 6),
                    Text('Image URL captured (preview blocked by CORS — will re-host on Publish)',
                        style: TextStyle(fontSize: 11)),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              const Icon(Icons.link, size: 14),
              const SizedBox(width: 4),
              Expanded(
                child: SelectableText(
                  url,
                  style: const TextStyle(fontFamily: 'IBMPlexMono', fontSize: 11),
                ),
              ),
              IconButton(
                tooltip: 'Copy image URL',
                icon: const Icon(Icons.copy, size: 14),
                visualDensity: VisualDensity.compact,
                onPressed: () {
                  Clipboard.setData(ClipboardData(text: url));
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Copied image URL.')),
                  );
                },
              ),
            ],
          ),
          if (alt != null && alt.trim().isNotEmpty)
            Text('Alt: $alt', style: const TextStyle(fontSize: 11, color: Colors.grey)),
        ],
      ),
    );
  }
}
