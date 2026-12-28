import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../shared/admin_components.dart';
import '../shared/admin_theme.dart';

/// Admin studio for creating (AI / Document Upload / Paste), reviewing, editing,
/// publishing, and managing Official (NERDC/WAEC/JAMB/NUC), School, Parent, and
/// Sponsor `curriculum_templates`.
class CurriculumTemplatesTab extends StatefulWidget {
  final bool showPageHeader;

  const CurriculumTemplatesTab({
    super.key,
    this.showPageHeader = false,
  });

  @override
  State<CurriculumTemplatesTab> createState() => _CurriculumTemplatesTabState();
}

class _CurriculumTemplatesTabState extends State<CurriculumTemplatesTab> {
  final FirebaseFirestore _db = FirebaseFirestore.instance;
  final TextEditingController _searchCtrl = TextEditingController();

  String _scopeFilter = 'all'; // 'all' | 'official' | 'institution' | 'parent' | 'sponsor'
  String _searchQuery = '';

  static const List<String> _levels = [
    'JSS1',
    'JSS2',
    'JSS3',
    'SS1',
    'SS2',
    'SS3',
    '100 Level',
    '200 Level',
    '300 Level',
    '400 Level',
    '500 Level',
    '600 Level',
    'Graduate / Professional',
  ];

  static const List<String> _terms = [
    'First Term',
    'Second Term',
    'Third Term',
    'WAEC / SSCE',
    'JAMB UTME',
    'NECO',
    'BECE',
    'First Semester',
    'Second Semester',
    'Full Course Syllabus',
  ];

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  void _toast(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).clearSnackBars();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? Colors.red.shade700 : const Color(0xFF0A66C2),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  List<Map<String, dynamic>> _cloneModules(dynamic raw) {
    if (raw is! List) return [];
    final seenModIds = <String>{};
    final seenTopIds = <String>{};
    final result = <Map<String, dynamic>>[];

    for (int mIdx = 0; mIdx < raw.length; mIdx++) {
      final m = raw[mIdx];
      if (m is! Map) continue;
      final modOrder = result.length + 1;
      var modId = (m['id']?.toString().trim() ?? '');
      if (modId.isEmpty || seenModIds.contains(modId)) {
        modId = 'mod_$modOrder';
        while (seenModIds.contains(modId)) {
          modId = '${modId}_$modOrder';
        }
      }
      seenModIds.add(modId);

      final rawTopics = (m['topics'] is List) ? (m['topics'] as List) : const [];
      final topics = <Map<String, dynamic>>[];
      for (int tIdx = 0; tIdx < rawTopics.length; tIdx++) {
        final t = rawTopics[tIdx];
        if (t is! Map) continue;
        final topOrder = topics.length + 1;
        var topId = (t['id']?.toString().trim() ?? '');
        if (topId.isEmpty || seenTopIds.contains(topId)) {
          topId = 'top_${modOrder}_$topOrder';
          while (seenTopIds.contains(topId)) {
            topId = '${topId}_$topOrder';
          }
        }
        seenTopIds.add(topId);

        topics.add(<String, dynamic>{
          'id': topId,
          'title': t['title']?.toString() ?? '',
          'weekNumber': (t['weekNumber'] as num?)?.toInt() ?? 1,
          'order': topOrder,
          'estimatedHours': (t['estimatedHours'] as num?)?.toDouble() ?? 2.0,
          'isHighYield': t['isHighYield'] == true,
          'highYieldNote': t['highYieldNote']?.toString() ?? '',
          'subtopics': (t['subtopics'] is List)
              ? (t['subtopics'] as List).map((e) => e.toString()).where((s) => s.trim().isNotEmpty).toList()
              : <String>[],
          'objectives': (t['objectives'] is List)
              ? (t['objectives'] as List).map((e) => e.toString()).where((s) => s.trim().isNotEmpty).toList()
              : <String>[],
          'learningSteps': (t['learningSteps'] is List)
              ? (t['learningSteps'] as List).map((e) => e.toString()).where((s) => s.trim().isNotEmpty).toList()
              : <String>[],
          'examFocusNotes': t['examFocusNotes']?.toString() ?? '',
        });
      }

      result.add(<String, dynamic>{
        'id': modId,
        'title': m['title']?.toString() ?? '',
        'order': modOrder,
        'estimatedHours': (m['estimatedHours'] as num?)?.toDouble() ?? 4.0,
        'topics': topics,
      });
    }
    return result;
  }

  static const List<String> _jssLevels = ['JSS1', 'JSS2', 'JSS3'];
  static const List<String> _ssLevels = ['SS1', 'SS2', 'SS3'];
  static const List<String> _undergradLevels = [
    '100 Level',
    '200 Level',
    '300 Level',
    '400 Level',
    '500 Level',
    '600 Level',
  ];

  List<String> _orderedTargetLevels(Set<String> set) {
    final ordered = _levels.where(set.contains).toList();
    for (final item in set) {
      if (!ordered.contains(item)) ordered.add(item);
    }
    return ordered.isEmpty ? ['SS3'] : ordered;
  }

  String _formatTargetLevelsLabel(Set<String> selected) {
    final list = _orderedTargetLevels(selected);
    final s = list.toSet();
    if (s.length == 3 && _jssLevels.every(s.contains)) return 'JSS Classes (JSS1–JSS3)';
    if (s.length == 3 && _ssLevels.every(s.contains)) return 'SS Classes (SS1–SS3)';
    if (s.length == 6 && _jssLevels.every(s.contains) && _ssLevels.every(s.contains)) {
      return 'All Secondary (JSS1–SS3)';
    }
    if (s.length == 6 && _undergradLevels.every(s.contains)) {
      return 'Undergraduate (100L–600L)';
    }
    return list.join(', ');
  }

  Set<String> _parseInitialTargetLevels(Map<String, dynamic>? existingData) {
    if (existingData == null) return {'SS1', 'SS2', 'SS3'};
    final rawList = existingData['targetLevels'];
    if (rawList is List && rawList.isNotEmpty) {
      final cleaned = rawList
          .map((e) => e.toString().trim())
          .where((e) => e.isNotEmpty)
          .toSet();
      if (cleaned.isNotEmpty) return cleaned;
    }
    final rawLevel = (existingData['level'] ?? '').toString().trim();
    final lower = rawLevel.toLowerCase();
    if (lower.contains('all secondary')) return {..._jssLevels, ..._ssLevels};
    if (lower.contains('jss class')) return {..._jssLevels};
    if (lower.contains('ss class')) return {..._ssLevels};
    if (lower.contains('undergrad') && lower.contains('100')) return {..._undergradLevels};
    if (rawLevel.contains(',')) {
      final parts = rawLevel.split(',').map((p) => p.trim()).where(_levels.contains).toSet();
      if (parts.isNotEmpty) return parts;
    }
    if (_levels.contains(rawLevel)) return {rawLevel};
    return {'SS3'};
  }

  Widget _buildTargetClassesSelector(
    BuildContext context,
    Set<String> selectedLevels,
    void Function(void Function()) setDialogState,
  ) {
    final cs = Theme.of(context).colorScheme;
    final label = _formatTargetLevelsLabel(selectedLevels);

    void applyPreset(List<String> preset) {
      setDialogState(() {
        final allSelected = preset.every(selectedLevels.contains) && selectedLevels.length == preset.length;
        if (allSelected) return;
        selectedLevels
          ..clear()
          ..addAll(preset);
      });
    }

    final isJssPreset = selectedLevels.length == 3 && _jssLevels.every(selectedLevels.contains);
    final isSsPreset = selectedLevels.length == 3 && _ssLevels.every(selectedLevels.contains);
    final isAllSecPreset = selectedLevels.length == 6 &&
        _jssLevels.every(selectedLevels.contains) &&
        _ssLevels.every(selectedLevels.contains);
    final isUgPreset =
        selectedLevels.length == 6 && _undergradLevels.every(selectedLevels.contains);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: cs.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: cs.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.groups_2_outlined, size: 16),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'Target Classes: $label',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('JSS Classes', style: TextStyle(fontSize: 11.5)),
                selected: isJssPreset,
                onSelected: (_) => applyPreset(_jssLevels),
              ),
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('SS Classes', style: TextStyle(fontSize: 11.5)),
                selected: isSsPreset,
                onSelected: (_) => applyPreset(_ssLevels),
              ),
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('All Secondary', style: TextStyle(fontSize: 11.5)),
                selected: isAllSecPreset,
                onSelected: (_) => applyPreset([..._jssLevels, ..._ssLevels]),
              ),
              ChoiceChip(
                visualDensity: VisualDensity.compact,
                label: const Text('All Undergrad', style: TextStyle(fontSize: 11.5)),
                selected: isUgPreset,
                onSelected: (_) => applyPreset(_undergradLevels),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 5,
            runSpacing: 5,
            children: _levels.map((lv) {
              final active = selectedLevels.contains(lv);
              return FilterChip(
                visualDensity: VisualDensity.compact,
                label: Text(lv, style: const TextStyle(fontSize: 11)),
                selected: active,
                onSelected: (checked) {
                  setDialogState(() {
                    if (checked) {
                      selectedLevels.add(lv);
                    } else if (selectedLevels.length > 1) {
                      selectedLevels.remove(lv);
                    }
                  });
                },
              );
            }).toList(),
          ),
        ],
      ),
    );
  }

  Future<void> _openCreateOrEditDialog({
    String? existingDocId,
    Map<String, dynamic>? existingData,
  }) async {
    final isEdit = existingDocId != null && existingData != null;

    // Step 1 inputs (when creating new)
    final subjectCtrl = TextEditingController(
      text: isEdit ? (existingData['subject']?.toString() ?? '') : '',
    );
    final overviewCtrl = TextEditingController(
      text: isEdit ? (existingData['overview']?.toString() ?? '') : '',
    );
    final schemeCtrl = TextEditingController();

    String selectedEdLevel = isEdit
        ? (existingData['educationLevel']?.toString() ?? 'Secondary')
        : 'Secondary';
    final Set<String> selectedLevels = _parseInitialTargetLevels(existingData);

    String selectedTerm = isEdit
        ? (existingData['term']?.toString() ??
            existingData['examType']?.toString() ??
            'WAEC / SSCE')
        : 'WAEC / SSCE';
    if (!_terms.contains(selectedTerm)) selectedTerm = _terms.first;

    bool strictSequential =
        isEdit ? (existingData['strictSequential'] == true) : true;
    bool published = isEdit ? (existingData['published'] != false) : true;
    bool syncToAssigned = false;

    String step = isEdit ? 'editor' : 'input'; // 'input' | 'editor'
    List<Map<String, dynamic>> draftModules =
        isEdit ? _cloneModules(existingData['modules']) : [];
    Map<String, dynamic>? coverageReport;
    final Set<String> expandedTopicIds = <String>{};
    String? expandingTopicKey;
    bool extracting = false;
    bool generating = false;
    bool saving = false;
    String? uploadedFileName;
    bool usedOcr = false;

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (dialogCtx) {
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            Future<void> pickAndExtractDocument() async {
              try {
                final picked = await FilePicker.platform.pickFiles(
                  type: FileType.custom,
                  allowedExtensions: ['pdf', 'docx', 'csv', 'tsv', 'txt', 'md', 'png', 'jpg', 'jpeg', 'webp'],
                  withData: true,
                );
                if (picked == null || picked.files.isEmpty) return;
                final f = picked.files.first;
                final bytes = f.bytes;
                if (bytes == null || bytes.isEmpty) {
                  _toast('Could not read file bytes.', isError: true);
                  return;
                }
                if (bytes.length > 5 * 1024 * 1024) {
                  _toast('File exceeds 5 MB maximum limit.', isError: true);
                  return;
                }

                setDialogState(() {
                  extracting = true;
                  uploadedFileName = f.name;
                  usedOcr = false;
                });

                final ext = (f.extension ?? '').toLowerCase();
                if (ext == 'txt' || ext == 'md') {
                  final text = utf8.decode(bytes, allowMalformed: true);
                  setDialogState(() {
                    schemeCtrl.text = text.length > 80000 ? text.substring(0, 80000) : text;
                    extracting = false;
                  });
                  return;
                }

                String mime = 'application/pdf';
                if (ext == 'docx') {
                  mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                } else if (ext == 'csv') {
                  mime = 'text/csv';
                } else if (ext == 'tsv') {
                  mime = 'text/tab-separated-values';
                } else if (ext == 'png') {
                  mime = 'image/png';
                } else if (ext == 'jpg' || ext == 'jpeg') {
                  mime = 'image/jpeg';
                } else if (ext == 'webp') {
                  mime = 'image/webp';
                }

                final fn = FirebaseFunctions.instance.httpsCallable(
                  'extractStudyDocumentText',
                  options: HttpsCallableOptions(timeout: const Duration(seconds: 120)),
                );
                final res = await fn.call({
                  'fileBase64': base64Encode(bytes),
                  'fileName': f.name,
                  'mimeType': mime,
                  'fileSize': bytes.length,
                });
                final data = Map<String, dynamic>.from(res.data as Map? ?? {});
                final extracted =
                    (data['extractedText'] ?? data['text'] ?? '').toString().trim();
                if (extracted.isEmpty) {
                  throw Exception('No readable text extracted.');
                }
                setDialogState(() {
                  schemeCtrl.text = extracted;
                  usedOcr = data['usedOcrFallback'] == true;
                  extracting = false;
                });
                _toast('Extracted text from ${f.name}${usedOcr ? ' (AI OCR)' : ''}.');
              } catch (e) {
                setDialogState(() => extracting = false);
                _toast('Extraction failed: $e', isError: true);
              }
            }

            Future<void> generateDraft() async {
              final subj = subjectCtrl.text.trim();
              final rawScheme = schemeCtrl.text.trim();
              if (subj.isEmpty && rawScheme.isEmpty) {
                _toast('Enter a subject title or upload/paste a scheme document.', isError: true);
                return;
              }
              setDialogState(() => generating = true);
              try {
                final fn = FirebaseFunctions.instance.httpsCallable(
                  'parseSchemeOfWork',
                  options: HttpsCallableOptions(timeout: const Duration(seconds: 300)),
                );
                final formattedLevel = _formatTargetLevelsLabel(selectedLevels);
                final orderedLevels = _orderedTargetLevels(selectedLevels);
                final res = await fn.call({
                  if (subj.isNotEmpty) 'subject': subj,
                  'examType': selectedTerm,
                  'level': formattedLevel,
                  'targetLevels': orderedLevels,
                  'term': selectedTerm,
                  'educationLevel': selectedEdLevel,
                  if (rawScheme.isNotEmpty) 'schemeText': rawScheme,
                  'strictSequential': strictSequential,
                  'saveToStudent': false,
                  'saveAsTemplate': false,
                });
                final payload = Map<String, dynamic>.from(res.data as Map? ?? {});
                final syl = Map<String, dynamic>.from(payload['syllabus'] as Map? ?? {});
                final cov = payload['coverageReport'] is Map
                    ? Map<String, dynamic>.from(payload['coverageReport'] as Map)
                    : null;
                setDialogState(() {
                  if (subjectCtrl.text.trim().isEmpty && (syl['subject']?.toString().isNotEmpty ?? false)) {
                    subjectCtrl.text = syl['subject'].toString();
                  }
                  overviewCtrl.text = syl['overview']?.toString() ?? '';
                  draftModules = _cloneModules(syl['modules']);
                  coverageReport = cov;
                  expandedTopicIds.clear();
                  if (draftModules.isNotEmpty) {
                    final firstTopics = draftModules.first['topics'] as List<Map<String, dynamic>>?;
                    if (firstTopics != null && firstTopics.isNotEmpty) {
                      expandedTopicIds.add(firstTopics.first['id'].toString());
                    }
                  }
                  step = 'editor';
                  generating = false;
                });
              } catch (e) {
                setDialogState(() => generating = false);
                _toast('AI structuring failed: $e', isError: true);
              }
            }

            Future<void> aiRefineTopic(int mIdx, int tIdx, String actionMode) async {
              final mod = draftModules[mIdx];
              final topics = mod['topics'] as List<Map<String, dynamic>>;
              final topic = topics[tIdx];
              final key = '${mod['id']}_${topic['id']}_$actionMode';
              if ((topic['title']?.toString().trim() ?? '').isEmpty) {
                _toast('Give this topic a title first.', isError: true);
                return;
              }
              setDialogState(() => expandingTopicKey = key);
              try {
                final fn = FirebaseFunctions.instance.httpsCallable(
                  'parseSchemeOfWork',
                  options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
                );
                final res = await fn.call({
                  'action': actionMode,
                  'subject': subjectCtrl.text.trim().isNotEmpty ? subjectCtrl.text.trim() : 'Subject',
                  'level': _formatTargetLevelsLabel(selectedLevels),
                  'examType': selectedTerm,
                  'term': selectedTerm,
                  'moduleTitle': mod['title']?.toString() ?? 'Module',
                  'topic': topic,
                });
                final payload = Map<String, dynamic>.from(res.data as Map? ?? {});
                final rawNew = (payload['topics'] as List?) ?? const [];
                if (rawNew.isEmpty) {
                  throw Exception('AI returned no expanded topics.');
                }
                final parsedNew = rawNew.whereType<Map>().map((t) {
                  return <String, dynamic>{
                    'id': t['id']?.toString() ?? 'top_${DateTime.now().microsecondsSinceEpoch}',
                    'title': t['title']?.toString() ?? topic['title'].toString(),
                    'weekNumber': (t['weekNumber'] as num?)?.toInt() ?? (topic['weekNumber'] as num?)?.toInt() ?? 1,
                    'order': (t['order'] as num?)?.toInt() ?? tIdx + 1,
                    'estimatedHours': (t['estimatedHours'] as num?)?.toDouble() ?? 2.0,
                    'isHighYield': t['isHighYield'] == true,
                    'highYieldNote': t['highYieldNote']?.toString() ?? '',
                    'subtopics': (t['subtopics'] is List)
                        ? (t['subtopics'] as List).map((e) => e.toString()).toList()
                        : <String>[],
                    'objectives': (t['objectives'] is List)
                        ? (t['objectives'] as List).map((e) => e.toString()).toList()
                        : <String>[],
                    'learningSteps': (t['learningSteps'] is List)
                        ? (t['learningSteps'] as List).map((e) => e.toString()).toList()
                        : <String>[],
                    'examFocusNotes': t['examFocusNotes']?.toString() ?? '',
                  };
                }).toList();

                setDialogState(() {
                  topics.removeAt(tIdx);
                  topics.insertAll(tIdx, parsedNew);
                  for (final nt in parsedNew) {
                    expandedTopicIds.add(nt['id'].toString());
                  }
                  expandingTopicKey = null;
                });
                _toast(actionMode == 'split_topic'
                    ? 'Split into ${parsedNew.length} focused topics.'
                    : 'Deepened topic with sub-concepts & objectives.');
              } catch (e) {
                setDialogState(() => expandingTopicKey = null);
                _toast('Could not refine topic: $e', isError: true);
              }
            }

            Future<void> saveTemplate() async {
              final subj = subjectCtrl.text.trim();
              if (subj.isEmpty || draftModules.isEmpty) {
                _toast('Provide a subject title and at least one module.', isError: true);
                return;
              }
              setDialogState(() => saving = true);
              try {
                int totalTopics = 0;
                double totalHours = 0;
                final cleanedModules = <Map<String, dynamic>>[];
                for (int mIdx = 0; mIdx < draftModules.length; mIdx++) {
                  final mod = draftModules[mIdx];
                  final rawTopics = (mod['topics'] as List<Map<String, dynamic>>?) ?? [];
                  final cleanTopics = <Map<String, dynamic>>[];
                  double modHours = 0;
                  for (int tIdx = 0; tIdx < rawTopics.length; tIdx++) {
                    final top = rawTopics[tIdx];
                    final tTitle = (top['title'] ?? '').toString().trim();
                    if (tTitle.isEmpty) continue;
                    final hrs = (top['estimatedHours'] as num?)?.toDouble() ?? 2.0;
                    modHours += hrs;
                    totalHours += hrs;
                    totalTopics += 1;
                    cleanTopics.add({
                      ...top,
                      'id': 'top_${cleanedModules.length + 1}_${cleanTopics.length + 1}',
                      'title': tTitle,
                      'order': cleanTopics.length + 1,
                    });
                  }
                  if (cleanTopics.isEmpty) continue;
                  final nextModOrder = cleanedModules.length + 1;
                  cleanedModules.add({
                    'id': 'mod_$nextModOrder',
                    'title': (mod['title'] ?? 'Module $nextModOrder').toString().trim(),
                    'order': nextModOrder,
                    'estimatedHours': modHours,
                    'topics': cleanTopics,
                  });
                }

                if (cleanedModules.isEmpty) {
                  setDialogState(() => saving = false);
                  _toast('Add at least one titled topic before saving.', isError: true);
                  return;
                }

                final orderedLevels = _orderedTargetLevels(selectedLevels);
                final formattedLevel = _formatTargetLevelsLabel(selectedLevels);
                final docPayload = <String, dynamic>{
                  'subject': subj,
                  'examType': selectedTerm,
                  'level': formattedLevel,
                  'targetLevels': orderedLevels,
                  'term': selectedTerm,
                  'educationLevel': selectedEdLevel,
                  'overview': overviewCtrl.text.trim(),
                  'strictSequential': strictSequential,
                  'modules': cleanedModules,
                  'totalTopics': totalTopics,
                  'estimatedTotalHours': totalHours.round(),
                  'scope': isEdit ? (existingData['scope'] ?? 'official') : 'official',
                  'published': published,
                  'updatedAt': FieldValue.serverTimestamp(),
                  if (!isEdit) ...{
                    'createdByRole': 'admin',
                    'createdByName': 'Akeko Admin',
                    'createdAt': FieldValue.serverTimestamp(),
                  },
                };

                if (isEdit) {
                  await _db.collection('curriculum_templates').doc(existingDocId).update(docPayload);
                  if (syncToAssigned) {
                    try {
                      final fn = FirebaseFunctions.instance.httpsCallable('syncTemplateEditsToStudents');
                      await fn.call({'templateId': existingDocId});
                    } catch (_) {}
                  }
                } else {
                  await _db.collection('curriculum_templates').add(docPayload);
                }

                if (dialogCtx.mounted) Navigator.pop(dialogCtx);
                _toast(isEdit ? 'Updated "$subj".' : 'Saved official curriculum "$subj".');
              } catch (e) {
                setDialogState(() => saving = false);
                _toast('Could not save curriculum: $e', isError: true);
              }
            }

            return AlertDialog(
              title: Row(
                children: [
                  Icon(
                    step == 'editor' ? Icons.edit_note : Icons.auto_awesome,
                    color: const Color(0xFF0A66C2),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      isEdit
                          ? 'Edit Curriculum Template'
                          : step == 'editor'
                              ? 'Review & Edit Curriculum Draft'
                              : 'Create Official Curriculum Template',
                    ),
                  ),
                ],
              ),
              content: SizedBox(
                width: 780,
                height: 590,
                child: SingleChildScrollView(
                  child: step == 'input'
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            TextField(
                              controller: subjectCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Subject / Course Title (Auto-detected if file uploaded)',
                                border: OutlineInputBorder(),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              children: [
                                Expanded(
                                  child: DropdownButtonFormField<String>(
                                    initialValue: selectedEdLevel,
                                    isExpanded: true,
                                    decoration: const InputDecoration(
                                      labelText: 'Education Track',
                                      border: OutlineInputBorder(),
                                    ),
                                    items: const [
                                      DropdownMenuItem(value: 'Secondary', child: Text('Secondary', overflow: TextOverflow.ellipsis)),
                                      DropdownMenuItem(value: 'Undergraduate', child: Text('Undergraduate', overflow: TextOverflow.ellipsis)),
                                      DropdownMenuItem(value: 'Graduate', child: Text('Graduate / Pro', overflow: TextOverflow.ellipsis)),
                                    ],
                                    onChanged: (v) {
                                      if (v != null) setDialogState(() => selectedEdLevel = v);
                                    },
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: DropdownButtonFormField<String>(
                                    initialValue: selectedTerm,
                                    isExpanded: true,
                                    decoration: const InputDecoration(
                                      labelText: 'Term / Exam Track',
                                      border: OutlineInputBorder(),
                                    ),
                                    items: _terms
                                        .map((t) => DropdownMenuItem(value: t, child: Text(t, overflow: TextOverflow.ellipsis)))
                                        .toList(),
                                    onChanged: (v) {
                                      if (v != null) setDialogState(() => selectedTerm = v);
                                    },
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            _buildTargetClassesSelector(ctx, selectedLevels, setDialogState),
                            const SizedBox(height: 14),
                            Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: const Color(0xFF0A66C2).withValues(alpha: 0.4)),
                                color: const Color(0xFF0A66C2).withValues(alpha: 0.05),
                              ),
                              child: Row(
                                children: [
                                  const Icon(Icons.upload_file, color: Color(0xFF0A66C2)),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Text(
                                      extracting
                                          ? 'Extracting text from $uploadedFileName...'
                                          : uploadedFileName != null
                                              ? 'Loaded: $uploadedFileName${usedOcr ? ' (AI OCR)' : ''}'
                                              : 'Upload Official Scheme (PDF, Scanned PDF, DOCX, CSV, TXT, or Photo · max 5 MB)',
                                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  OutlinedButton.icon(
                                    onPressed: extracting ? null : pickAndExtractDocument,
                                    icon: extracting
                                        ? const SizedBox(
                                            width: 14,
                                            height: 14,
                                            child: CircularProgressIndicator(strokeWidth: 2),
                                          )
                                        : const Icon(Icons.folder_open, size: 16),
                                    label: const Text('Browse'),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            TextField(
                              controller: schemeCtrl,
                              maxLines: 7,
                              decoration: const InputDecoration(
                                labelText: 'Scheme of Work / Topics Text (Leave blank for AI auto-generation)',
                                border: OutlineInputBorder(),
                                alignLabelWithHint: true,
                              ),
                            ),
                            const SizedBox(height: 8),
                            SwitchListTile(
                              contentPadding: EdgeInsets.zero,
                              title: const Text(
                                'Mastery-Gated Progression',
                                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                              ),
                              value: strictSequential,
                              onChanged: (v) => setDialogState(() => strictSequential = v),
                            ),
                          ],
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (coverageReport != null) ...[
                              Builder(builder: (cCtx) {
                                final pct = (coverageReport!['coveragePercent'] as num?)?.toInt() ?? 100;
                                final mods = (coverageReport!['modulesCreated'] as num?)?.toInt() ?? draftModules.length;
                                final tops = (coverageReport!['topicsCreated'] as num?)?.toInt() ?? 0;
                                final subs = (coverageReport!['subtopicsCaptured'] as num?)?.toInt() ?? 0;
                                final objs = (coverageReport!['objectivesCaptured'] as num?)?.toInt() ?? 0;
                                final rec = (coverageReport!['recoveredItemsCount'] as num?)?.toInt() ?? 0;
                                final missing = (coverageReport!['missingSignals'] as List?) ?? const [];
                                final isHigh = pct >= 90;
                                final toneColor = isHigh
                                    ? AdminTheme.positiveColor(cCtx)
                                    : Colors.amber.shade800;

                                return Container(
                                  margin: const EdgeInsets.only(bottom: 12),
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: toneColor.withValues(alpha: 0.08),
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(color: toneColor.withValues(alpha: 0.35)),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(
                                            isHigh ? Icons.verified_outlined : Icons.warning_amber_rounded,
                                            size: 18,
                                            color: toneColor,
                                          ),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: Text(
                                              '$pct% Source Coverage  •  $mods modules  •  $tops topics  •  $subs sub-concepts  •  $objs objectives${rec > 0 ? ' (+$rec auto-recovered)' : ''}',
                                              style: TextStyle(
                                                fontSize: 12.5,
                                                fontWeight: FontWeight.w600,
                                                color: toneColor,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      if (missing.isNotEmpty) ...[
                                        const SizedBox(height: 6),
                                        Text(
                                          'Review potentially unmapped source phrases: ${missing.take(5).map((m) => (m is Map ? m['text'] : m).toString()).join(' · ')}',
                                          style: Theme.of(cCtx).textTheme.bodySmall,
                                        ),
                                      ],
                                    ],
                                  ),
                                );
                              }),
                            ],
                            TextField(
                              controller: subjectCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Subject / Course Title *',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                            const SizedBox(height: 10),
                            _buildTargetClassesSelector(ctx, selectedLevels, setDialogState),
                            const SizedBox(height: 10),
                            TextField(
                              controller: overviewCtrl,
                              maxLines: 2,
                              decoration: const InputDecoration(
                                labelText: 'Curriculum Overview',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 16,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Switch(
                                      value: published,
                                      onChanged: (v) => setDialogState(() => published = v),
                                    ),
                                    Text(published ? 'Published' : 'Draft'),
                                  ],
                                ),
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Switch(
                                      value: strictSequential,
                                      onChanged: (v) => setDialogState(() => strictSequential = v),
                                    ),
                                    const Text('Mastery-Gated'),
                                  ],
                                ),
                                if (isEdit)
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Checkbox(
                                        value: syncToAssigned,
                                        onChanged: (v) =>
                                            setDialogState(() => syncToAssigned = v ?? false),
                                      ),
                                      const Text('Sync edits to assigned learners'),
                                    ],
                                  ),
                              ],
                            ),
                            const Divider(height: 20),
                            for (int mIdx = 0; mIdx < draftModules.length; mIdx++)
                              Card(
                                margin: const EdgeInsets.only(bottom: 12),
                                elevation: 0,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(10),
                                  side: const BorderSide(color: Color(0xFFE2E8F0)),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Expanded(
                                            child: TextFormField(
                                              key: ValueKey('mod_${draftModules[mIdx]['id']}'),
                                              initialValue:
                                                  draftModules[mIdx]['title']?.toString() ?? '',
                                              decoration: InputDecoration(
                                                labelText: 'Module ${mIdx + 1}',
                                                isDense: true,
                                                border: const OutlineInputBorder(),
                                              ),
                                              onChanged: (v) => draftModules[mIdx]['title'] = v,
                                            ),
                                          ),
                                          if (draftModules.length > 1)
                                            IconButton(
                                              icon: Icon(Icons.delete_outline,
                                                  size: 18, color: Colors.red.shade600),
                                              onPressed: () => setDialogState(
                                                  () => draftModules.removeAt(mIdx)),
                                            ),
                                        ],
                                      ),
                                      const SizedBox(height: 8),
                                      for (int tIdx = 0;
                                          tIdx <
                                              ((draftModules[mIdx]['topics']
                                                          as List<Map<String, dynamic>>?)
                                                      ?.length ??
                                                  0);
                                          tIdx++)
                                        Builder(builder: (tCtx) {
                                          final topic = (draftModules[mIdx]['topics']
                                              as List<Map<String, dynamic>>)[tIdx];
                                          final tId = topic['id'].toString();
                                          final isExpanded = expandedTopicIds.contains(tId);
                                          final subs = (topic['subtopics'] as List<String>?) ?? <String>[];
                                          final objs = (topic['objectives'] as List<String>?) ?? <String>[];
                                          final steps = (topic['learningSteps'] as List<String>?) ?? <String>[];
                                          final deepenKey = '${draftModules[mIdx]['id']}_${tId}_expand_topic';
                                          final splitKey = '${draftModules[mIdx]['id']}_${tId}_split_topic';
                                          final isRefining =
                                              expandingTopicKey == deepenKey || expandingTopicKey == splitKey;

                                          return Container(
                                            margin: const EdgeInsets.only(bottom: 8),
                                            padding: const EdgeInsets.all(8),
                                            decoration: BoxDecoration(
                                              color: Theme.of(tCtx).colorScheme.surfaceContainerLowest,
                                              borderRadius: BorderRadius.circular(8),
                                              border: Border.all(
                                                color: Theme.of(tCtx).colorScheme.outlineVariant,
                                              ),
                                            ),
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    IconButton(
                                                      tooltip: isExpanded ? 'Collapse details' : 'Edit sub-concepts & objectives',
                                                      visualDensity: VisualDensity.compact,
                                                      icon: Icon(
                                                        isExpanded ? Icons.expand_less : Icons.expand_more,
                                                        size: 18,
                                                      ),
                                                      onPressed: () {
                                                        setDialogState(() {
                                                          if (isExpanded) {
                                                            expandedTopicIds.remove(tId);
                                                          } else {
                                                            expandedTopicIds.add(tId);
                                                          }
                                                        });
                                                      },
                                                    ),
                                                    SizedBox(
                                                      width: 56,
                                                      child: TextFormField(
                                                        key: ValueKey('wk_$tId'),
                                                        initialValue:
                                                            (topic['weekNumber'] ?? tIdx + 1).toString(),
                                                        keyboardType: TextInputType.number,
                                                        decoration: const InputDecoration(
                                                          labelText: 'Wk',
                                                          isDense: true,
                                                          border: OutlineInputBorder(),
                                                        ),
                                                        onChanged: (v) =>
                                                            topic['weekNumber'] = int.tryParse(v) ?? 1,
                                                      ),
                                                    ),
                                                    const SizedBox(width: 8),
                                                    Expanded(
                                                      child: TextFormField(
                                                        key: ValueKey('top_$tId'),
                                                        initialValue: topic['title']?.toString() ?? '',
                                                        decoration: const InputDecoration(
                                                          labelText: 'Topic Title',
                                                          isDense: true,
                                                          border: OutlineInputBorder(),
                                                        ),
                                                        onChanged: (v) => topic['title'] = v,
                                                      ),
                                                    ),
                                                    IconButton(
                                                      tooltip: 'Toggle High-Yield',
                                                      icon: Icon(
                                                        Icons.star,
                                                        size: 18,
                                                        color: topic['isHighYield'] == true
                                                            ? Colors.amber.shade700
                                                            : Colors.grey.shade400,
                                                      ),
                                                      onPressed: () {
                                                        setDialogState(() {
                                                          topic['isHighYield'] =
                                                              !(topic['isHighYield'] == true);
                                                        });
                                                      },
                                                    ),
                                                    IconButton(
                                                      tooltip: 'Remove Topic',
                                                      icon: const Icon(Icons.close, size: 16),
                                                      onPressed: () {
                                                        setDialogState(() {
                                                          (draftModules[mIdx]['topics'] as List)
                                                              .removeAt(tIdx);
                                                        });
                                                      },
                                                    ),
                                                  ],
                                                ),
                                                Padding(
                                                  padding: const EdgeInsets.only(left: 40, top: 4),
                                                  child: Wrap(
                                                    spacing: 8,
                                                    runSpacing: 4,
                                                    crossAxisAlignment: WrapCrossAlignment.center,
                                                    children: [
                                                      Text(
                                                        '${subs.length} sub-concept${subs.length == 1 ? '' : 's'} · ${objs.length} objective${objs.length == 1 ? '' : 's'} · ${steps.length} steps · ${topic['estimatedHours'] ?? 2}h',
                                                        style: Theme.of(tCtx).textTheme.bodySmall,
                                                      ),
                                                      if (!isExpanded && subs.isNotEmpty)
                                                        Text(
                                                          '(${subs.take(3).join(', ')}${subs.length > 3 ? ', +${subs.length - 3} more' : ''})',
                                                          style: TextStyle(
                                                            fontSize: 11,
                                                            color: Theme.of(tCtx).colorScheme.primary,
                                                          ),
                                                          overflow: TextOverflow.ellipsis,
                                                        ),
                                                    ],
                                                  ),
                                                ),
                                                if (isExpanded) ...[
                                                  const SizedBox(height: 10),
                                                  Padding(
                                                    padding: const EdgeInsets.only(left: 8, right: 8, bottom: 4),
                                                    child: Column(
                                                      crossAxisAlignment: CrossAxisAlignment.start,
                                                      children: [
                                                        Row(
                                                          children: [
                                                            SizedBox(
                                                              width: 110,
                                                              child: TextFormField(
                                                                key: ValueKey('hrs_$tId'),
                                                                initialValue: (topic['estimatedHours'] ?? 2).toString(),
                                                                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                                                decoration: const InputDecoration(
                                                                  labelText: 'Est. Hours',
                                                                  isDense: true,
                                                                  border: OutlineInputBorder(),
                                                                ),
                                                                onChanged: (v) => topic['estimatedHours'] =
                                                                    double.tryParse(v) ?? 2.0,
                                                              ),
                                                            ),
                                                            const SizedBox(width: 8),
                                                            Expanded(
                                                              child: TextFormField(
                                                                key: ValueKey('notes_$tId'),
                                                                initialValue: topic['examFocusNotes']?.toString() ?? '',
                                                                decoration: const InputDecoration(
                                                                  labelText: 'Exam Focus / Distinction Notes',
                                                                  isDense: true,
                                                                  border: OutlineInputBorder(),
                                                                ),
                                                                onChanged: (v) => topic['examFocusNotes'] = v,
                                                              ),
                                                            ),
                                                          ],
                                                        ),
                                                        const SizedBox(height: 8),
                                                        TextFormField(
                                                          key: ValueKey('subs_$tId'),
                                                          initialValue: subs.join('\n'),
                                                          maxLines: 3,
                                                          decoration: const InputDecoration(
                                                            labelText: 'Sub-Concepts / Methods to Master (one per line)',
                                                            isDense: true,
                                                            border: OutlineInputBorder(),
                                                          ),
                                                          onChanged: (v) {
                                                            topic['subtopics'] = v
                                                                .split(RegExp(r'[\n,]'))
                                                                .map((s) => s.trim())
                                                                .where((s) => s.isNotEmpty)
                                                                .toList();
                                                          },
                                                        ),
                                                        const SizedBox(height: 8),
                                                        TextFormField(
                                                          key: ValueKey('objs_$tId'),
                                                          initialValue: objs.join('\n'),
                                                          maxLines: 3,
                                                          decoration: const InputDecoration(
                                                            labelText: 'Exam Objectives (one per line)',
                                                            isDense: true,
                                                            border: OutlineInputBorder(),
                                                          ),
                                                          onChanged: (v) {
                                                            topic['objectives'] = v
                                                                .split('\n')
                                                                .map((s) => s.trim())
                                                                .where((s) => s.isNotEmpty)
                                                                .toList();
                                                          },
                                                        ),
                                                        const SizedBox(height: 8),
                                                        TextFormField(
                                                          key: ValueKey('steps_$tId'),
                                                          initialValue: steps.join('\n'),
                                                          maxLines: 3,
                                                          decoration: const InputDecoration(
                                                            labelText: 'Study Learning Steps (one per line)',
                                                            isDense: true,
                                                            border: OutlineInputBorder(),
                                                          ),
                                                          onChanged: (v) {
                                                            topic['learningSteps'] = v
                                                                .split('\n')
                                                                .map((s) => s.trim())
                                                                .where((s) => s.isNotEmpty)
                                                                .toList();
                                                          },
                                                        ),
                                                        const SizedBox(height: 8),
                                                        Wrap(
                                                          spacing: 8,
                                                          runSpacing: 6,
                                                          children: [
                                                            OutlinedButton.icon(
                                                              onPressed: isRefining
                                                                  ? null
                                                                  : () => aiRefineTopic(mIdx, tIdx, 'expand_topic'),
                                                              icon: expandingTopicKey == deepenKey
                                                                  ? const SizedBox(
                                                                      width: 13,
                                                                      height: 13,
                                                                      child: CircularProgressIndicator(strokeWidth: 2),
                                                                    )
                                                                  : const Icon(Icons.auto_awesome, size: 15),
                                                              label: const Text('AI Deepen Topic'),
                                                            ),
                                                            OutlinedButton.icon(
                                                              onPressed: isRefining
                                                                  ? null
                                                                  : () => aiRefineTopic(mIdx, tIdx, 'split_topic'),
                                                              icon: expandingTopicKey == splitKey
                                                                  ? const SizedBox(
                                                                      width: 13,
                                                                      height: 13,
                                                                      child: CircularProgressIndicator(strokeWidth: 2),
                                                                    )
                                                                  : const Icon(Icons.call_split, size: 15),
                                                              label: const Text('AI Split into Sub-Topics'),
                                                            ),
                                                          ],
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                ],
                                              ],
                                            ),
                                          );
                                        }),
                                      TextButton.icon(
                                        onPressed: () {
                                          setDialogState(() {
                                            final list = draftModules[mIdx]['topics']
                                                as List<Map<String, dynamic>>;
                                            list.add({
                                              'id':
                                                  'top_${DateTime.now().microsecondsSinceEpoch}',
                                              'title': '',
                                              'weekNumber': list.length + 1,
                                              'order': list.length + 1,
                                              'estimatedHours': 2.0,
                                              'isHighYield': false,
                                              'subtopics': <String>[],
                                              'objectives': <String>[],
                                              'learningSteps': <String>[],
                                              'examFocusNotes': '',
                                            });
                                          });
                                        },
                                        icon: const Icon(Icons.add, size: 16),
                                        label: const Text('Add Topic'),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            OutlinedButton.icon(
                              onPressed: () {
                                setDialogState(() {
                                  draftModules.add({
                                    'id': 'mod_${DateTime.now().microsecondsSinceEpoch}',
                                    'title': 'Module ${draftModules.length + 1}',
                                    'order': draftModules.length + 1,
                                    'estimatedHours': 4.0,
                                    'topics': <Map<String, dynamic>>[
                                      {
                                        'id': 'top_${DateTime.now().microsecondsSinceEpoch}',
                                        'title': '',
                                        'weekNumber': draftModules.length + 1,
                                        'order': 1,
                                        'estimatedHours': 2.0,
                                        'isHighYield': false,
                                        'subtopics': <String>[],
                                        'objectives': <String>[],
                                        'learningSteps': <String>[],
                                        'examFocusNotes': '',
                                      },
                                    ],
                                  });
                                });
                              },
                              icon: const Icon(Icons.add_circle_outline, size: 18),
                              label: const Text('Add Module'),
                            ),
                          ],
                        ),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: (generating || saving) ? null : () => Navigator.pop(dialogCtx),
                  child: const Text('Cancel'),
                ),
                if (step == 'input') ...[
                  OutlinedButton(
                    onPressed: generating
                        ? null
                        : () {
                            setDialogState(() {
                              if (draftModules.isEmpty) {
                                draftModules = [
                                  {
                                    'id': 'mod_1',
                                    'title': 'Module 1',
                                    'order': 1,
                                    'estimatedHours': 4.0,
                                    'topics': <Map<String, dynamic>>[
                                      {
                                        'id': 'top_1_1',
                                        'title': '',
                                        'weekNumber': 1,
                                        'order': 1,
                                        'estimatedHours': 2.0,
                                        'isHighYield': false,
                                        'subtopics': <String>[],
                                        'objectives': <String>[],
                                        'learningSteps': <String>[],
                                        'examFocusNotes': '',
                                      },
                                    ],
                                  },
                                ];
                              }
                              step = 'editor';
                            });
                          },
                    child: const Text('Build Manually'),
                  ),
                  FilledButton.icon(
                    onPressed: (generating || extracting) ? null : generateDraft,
                    icon: generating
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.auto_awesome, size: 18),
                    label: Text(generating ? 'Structuring Draft...' : 'Generate Editable Draft'),
                  ),
                ] else ...[
                  if (!isEdit)
                    TextButton(
                      onPressed: saving ? null : () => setDialogState(() => step = 'input'),
                      child: const Text('Back'),
                    ),
                  FilledButton.icon(
                    onPressed: saving ? null : saveTemplate,
                    icon: saving
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.save_outlined, size: 18),
                    label: Text(saving
                        ? 'Saving...'
                        : isEdit
                            ? 'Save Changes'
                            : published
                                ? 'Publish Official Curriculum'
                                : 'Save as Draft'),
                  ),
                ],
              ],
            );
          },
        );
      },
    );

    subjectCtrl.dispose();
    overviewCtrl.dispose();
    schemeCtrl.dispose();
  }

  Future<void> _togglePublished(String docId, bool nextPublished) async {
    try {
      await _db.collection('curriculum_templates').doc(docId).update({
        'published': nextPublished,
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _toast(nextPublished ? 'Template published' : 'Template set to draft');
    } catch (e) {
      _toast('Could not update publish status: $e', isError: true);
    }
  }

  Future<bool> _deleteTemplate(String docId, String title) async {
    final confirmed = await showAdminConfirmDialog(
      context,
      title: 'Delete Curriculum Template?',
      message:
          'Remove "$title" from the template library? Existing student copies will not be deleted.',
      confirmLabel: 'Delete',
      destructive: true,
    );
    if (!confirmed) return false;
    try {
      await _db.collection('curriculum_templates').doc(docId).delete();
      _toast('Deleted "$title".');
      return true;
    } catch (e) {
      _toast('Could not delete template: $e', isError: true);
      return false;
    }
  }

  AdminBadgeTone _scopeTone(String scope) => switch (scope) {
        'official' => AdminBadgeTone.info,
        'institution' => AdminBadgeTone.positive,
        'parent' => AdminBadgeTone.neutral,
        'sponsor' => AdminBadgeTone.warning,
        _ => AdminBadgeTone.neutral,
      };

  String _scopeLabel(String scope) => switch (scope) {
        'official' => 'Official',
        'institution' => 'School',
        'parent' => 'Parent',
        'sponsor' => 'Sponsor',
        _ => scope,
      };

  Future<void> _openCurriculumDetailDialog(
    String docId,
    Map<String, dynamic> data,
  ) async {
    final cs = Theme.of(context).colorScheme;
    final subject = (data['subject'] ?? 'Untitled Curriculum').toString();
    final termOrExam = (data['term'] ?? data['examType'] ?? '').toString();
    final level = (data['level'] ?? '').toString();
    final edLevel = (data['educationLevel'] ?? '').toString();
    final overview = (data['overview'] ?? '').toString().trim();
    final scope = (data['scope'] ?? 'official').toString();
    final strictSeq = data['strictSequential'] == true;
    final totalTopics = (data['totalTopics'] as num?)?.toInt() ?? 0;
    final totalHours = (data['estimatedTotalHours'] as num?)?.toInt() ?? 0;
    final createdByName = (data['createdByName'] ?? '').toString().trim();
    final modules = _cloneModules(data['modules']);

    bool isPublished = data['published'] != false;
    bool togglingPublish = false;
    bool syncing = false;

    await showDialog<void>(
      context: context,
      builder: (dialogCtx) {
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            final dCs = Theme.of(ctx).colorScheme;
            return Dialog(
              insetPadding: const EdgeInsets.all(24),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(color: dCs.outlineVariant),
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 820, maxHeight: 680),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Modal Header
                    Container(
                      padding: const EdgeInsets.fromLTRB(22, 18, 16, 16),
                      decoration: BoxDecoration(
                        border: Border(bottom: BorderSide(color: dCs.outlineVariant)),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 42,
                            height: 42,
                            decoration: BoxDecoration(
                              color: dCs.primary.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Icon(Icons.menu_book_outlined, color: dCs.primary),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 6,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Text(
                                      subject,
                                      style: AdminTheme.headingStyle(ctx, fontSize: 20),
                                    ),
                                    AdminStatusPill(
                                      label: _scopeLabel(scope),
                                      tone: _scopeTone(scope),
                                    ),
                                    AdminStatusPill(
                                      label: isPublished ? 'Published' : 'Draft',
                                      tone: isPublished
                                          ? AdminBadgeTone.positive
                                          : AdminBadgeTone.neutral,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Wrap(
                                  spacing: 12,
                                  runSpacing: 4,
                                  children: [
                                    if (termOrExam.isNotEmpty)
                                      Text(termOrExam, style: Theme.of(ctx).textTheme.bodySmall),
                                    if (level.isNotEmpty)
                                      Text(
                                        edLevel.isNotEmpty ? '$level ($edLevel)' : level,
                                        style: Theme.of(ctx).textTheme.bodySmall,
                                      ),
                                    Text(
                                      '${modules.length} module(s) • $totalTopics topic(s) • ~${totalHours}h',
                                      style: AdminTheme.monoStyle(
                                        ctx,
                                        fontSize: 12,
                                        color: dCs.onSurfaceVariant,
                                      ),
                                    ),
                                    if (createdByName.isNotEmpty)
                                      Text(
                                        'By $createdByName',
                                        style: Theme.of(ctx).textTheme.bodySmall,
                                      ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            tooltip: 'Close',
                            onPressed: () => Navigator.pop(dialogCtx),
                            icon: const Icon(Icons.close),
                          ),
                        ],
                      ),
                    ),

                    // Scrollable Curriculum Body
                    Expanded(
                      child: ListView(
                        padding: const EdgeInsets.all(22),
                        children: [
                          Wrap(
                            spacing: 10,
                            runSpacing: 10,
                            children: [
                              _metaBadge(
                                ctx,
                                icon: strictSeq ? Icons.lock_clock_outlined : Icons.alt_route,
                                label: strictSeq ? 'Strict Sequential Order' : 'Flexible Topic Order',
                              ),
                              _metaBadge(
                                ctx,
                                icon: Icons.view_module_outlined,
                                label: '${modules.length} Modules',
                              ),
                              _metaBadge(
                                ctx,
                                icon: Icons.topic_outlined,
                                label: '$totalTopics Topics',
                              ),
                              _metaBadge(
                                ctx,
                                icon: Icons.schedule_outlined,
                                label: '~$totalHours Hours',
                              ),
                            ],
                          ),
                          if (overview.isNotEmpty) ...[
                            const SizedBox(height: 16),
                            Container(
                              padding: const EdgeInsets.all(14),
                              decoration: AdminTheme.cardDecoration(
                                ctx,
                                radius: 10,
                                elevated: true,
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Curriculum Overview',
                                    style: Theme.of(ctx).textTheme.labelMedium,
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    overview,
                                    style: Theme.of(ctx).textTheme.bodyMedium,
                                  ),
                                ],
                              ),
                            ),
                          ],
                          const SizedBox(height: 18),
                          Text(
                            'Modules & Topics',
                            style: Theme.of(ctx).textTheme.titleSmall,
                          ),
                          const SizedBox(height: 10),
                          if (modules.isEmpty)
                            Container(
                              padding: const EdgeInsets.all(16),
                              decoration: AdminTheme.cardDecoration(ctx, radius: 10),
                              child: Text(
                                'No modules have been added to this curriculum yet.',
                                style: Theme.of(ctx).textTheme.bodySmall,
                              ),
                            )
                          else
                            ...List.generate(modules.length, (mIdx) {
                              final mod = modules[mIdx];
                              final modTitle = (mod['title'] ?? 'Module ${mIdx + 1}').toString();
                              final modHrs = (mod['estimatedHours'] as num?)?.toDouble() ?? 0;
                              final topics = (mod['topics'] as List<Map<String, dynamic>>?) ?? [];

                              return Container(
                                margin: const EdgeInsets.only(bottom: 12),
                                decoration: AdminTheme.cardDecoration(ctx, radius: 10),
                                child: ExpansionTile(
                                  initiallyExpanded: mIdx == 0,
                                  shape: const Border(),
                                  collapsedShape: const Border(),
                                  leading: CircleAvatar(
                                    radius: 15,
                                    backgroundColor: dCs.primary.withValues(alpha: 0.12),
                                    child: Text(
                                      '${mIdx + 1}',
                                      style: AdminTheme.monoStyle(
                                        ctx,
                                        fontSize: 12,
                                        color: dCs.primary,
                                      ),
                                    ),
                                  ),
                                  title: Text(
                                    modTitle,
                                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                                  ),
                                  subtitle: Text(
                                    '${topics.length} topic(s) • ~${modHrs.toStringAsFixed(modHrs % 1 == 0 ? 0 : 1)}h',
                                    style: Theme.of(ctx).textTheme.bodySmall,
                                  ),
                                  children: [
                                    Divider(height: 1, color: dCs.outlineVariant),
                                    if (topics.isEmpty)
                                      Padding(
                                        padding: const EdgeInsets.all(14),
                                        child: Text(
                                          'No topics in this module.',
                                          style: Theme.of(ctx).textTheme.bodySmall,
                                        ),
                                      )
                                    else
                                      ...List.generate(topics.length, (tIdx) {
                                        final top = topics[tIdx];
                                        final tTitle = (top['title'] ?? '').toString();
                                        final week = (top['weekNumber'] as num?)?.toInt() ?? 1;
                                        final tHrs = (top['estimatedHours'] as num?)?.toDouble() ?? 2.0;
                                        final isHighYield = top['isHighYield'] == true;
                                        final subtopics =
                                            (top['subtopics'] as List<String>?) ?? const [];
                                        final objectives =
                                            (top['objectives'] as List<String>?) ?? const [];
                                        final steps =
                                            (top['learningSteps'] as List<String>?) ?? const [];
                                        final examFocusNotes =
                                            (top['examFocusNotes'] ?? '').toString().trim();

                                        return Container(
                                          padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                                          decoration: BoxDecoration(
                                            border: tIdx < topics.length - 1
                                                ? Border(bottom: BorderSide(color: dCs.outlineVariant))
                                                : null,
                                          ),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Row(
                                                children: [
                                                  Container(
                                                    padding: const EdgeInsets.symmetric(
                                                      horizontal: 8,
                                                      vertical: 2,
                                                    ),
                                                    decoration: BoxDecoration(
                                                      color: dCs.surfaceContainerHighest,
                                                      borderRadius: BorderRadius.circular(5),
                                                    ),
                                                    child: Text(
                                                      'Wk $week',
                                                      style: AdminTheme.monoStyle(ctx, fontSize: 11),
                                                    ),
                                                  ),
                                                  const SizedBox(width: 8),
                                                  Expanded(
                                                    child: Text(
                                                      tTitle.isEmpty ? 'Untitled Topic' : tTitle,
                                                      style: const TextStyle(
                                                        fontWeight: FontWeight.w600,
                                                        fontSize: 13,
                                                      ),
                                                    ),
                                                  ),
                                                  if (isHighYield) ...[
                                                    const AdminStatusPill(
                                                      label: 'High-Yield',
                                                      tone: AdminBadgeTone.warning,
                                                    ),
                                                    const SizedBox(width: 8),
                                                  ],
                                                  Text(
                                                    '${tHrs.toStringAsFixed(tHrs % 1 == 0 ? 0 : 1)}h',
                                                    style: AdminTheme.monoStyle(
                                                      ctx,
                                                      fontSize: 12,
                                                      color: dCs.onSurfaceVariant,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              if (subtopics.isNotEmpty) ...[
                                                const SizedBox(height: 6),
                                                Wrap(
                                                  spacing: 6,
                                                  runSpacing: 4,
                                                  children: subtopics.map((sub) {
                                                    return Container(
                                                      padding: const EdgeInsets.symmetric(
                                                        horizontal: 8,
                                                        vertical: 3,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: dCs.primary.withValues(alpha: 0.09),
                                                        borderRadius: BorderRadius.circular(6),
                                                        border: Border.all(
                                                          color: dCs.primary.withValues(alpha: 0.25),
                                                        ),
                                                      ),
                                                      child: Text(
                                                        sub,
                                                        style: TextStyle(
                                                          fontSize: 11,
                                                          fontWeight: FontWeight.w500,
                                                          color: dCs.primary,
                                                        ),
                                                      ),
                                                    );
                                                  }).toList(),
                                                ),
                                              ],
                                              if (objectives.isNotEmpty) ...[
                                                const SizedBox(height: 6),
                                                ...objectives.map(
                                                  (obj) => Padding(
                                                    padding: const EdgeInsets.only(left: 6, top: 2),
                                                    child: Row(
                                                      crossAxisAlignment: CrossAxisAlignment.start,
                                                      children: [
                                                        Text(
                                                          '• ',
                                                          style: TextStyle(color: dCs.primary),
                                                        ),
                                                        Expanded(
                                                          child: Text(
                                                            obj,
                                                            style: Theme.of(ctx).textTheme.bodySmall,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                ),
                                              ],
                                              if (examFocusNotes.isNotEmpty) ...[
                                                const SizedBox(height: 6),
                                                Text(
                                                  'Exam Focus: $examFocusNotes',
                                                  style: TextStyle(
                                                    fontSize: 11.5,
                                                    fontStyle: FontStyle.italic,
                                                    color: dCs.onSurfaceVariant,
                                                  ),
                                                ),
                                              ],
                                              if (steps.isNotEmpty) ...[
                                                const SizedBox(height: 6),
                                                Wrap(
                                                  spacing: 6,
                                                  runSpacing: 4,
                                                  children: steps.map((s) {
                                                    return Container(
                                                      padding: const EdgeInsets.symmetric(
                                                        horizontal: 8,
                                                        vertical: 3,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: dCs.surfaceContainerHighest,
                                                        borderRadius: BorderRadius.circular(6),
                                                      ),
                                                      child: Text(
                                                        s,
                                                        style: const TextStyle(fontSize: 11),
                                                      ),
                                                    );
                                                  }).toList(),
                                                ),
                                              ],
                                            ],
                                          ),
                                        );
                                      }),
                                  ],
                                ),
                              );
                            }),
                        ],
                      ),
                    ),

                    // Action Footer
                    Container(
                      padding: const EdgeInsets.fromLTRB(22, 12, 22, 14),
                      decoration: BoxDecoration(
                        color: cs.surface,
                        border: Border(top: BorderSide(color: dCs.outlineVariant)),
                        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(14)),
                      ),
                      child: Wrap(
                        spacing: 10,
                        runSpacing: 10,
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              OutlinedButton.icon(
                                onPressed: togglingPublish
                                    ? null
                                    : () async {
                                        final next = !isPublished;
                                        setDialogState(() => togglingPublish = true);
                                        await _togglePublished(docId, next);
                                        if (ctx.mounted) {
                                          setDialogState(() {
                                            isPublished = next;
                                            togglingPublish = false;
                                          });
                                        }
                                      },
                                icon: Icon(
                                  isPublished
                                      ? Icons.visibility_off_outlined
                                      : Icons.publish_outlined,
                                  size: 17,
                                ),
                                label: Text(isPublished ? 'Unpublish' : 'Publish'),
                              ),
                              OutlinedButton.icon(
                                onPressed: syncing
                                    ? null
                                    : () async {
                                        setDialogState(() => syncing = true);
                                        try {
                                          final fn = FirebaseFunctions.instance
                                              .httpsCallable('syncTemplateEditsToStudents');
                                          await fn.call({'templateId': docId});
                                          _toast('Synced curriculum updates to assigned students.');
                                        } catch (e) {
                                          _toast('Sync failed: $e', isError: true);
                                        } finally {
                                          if (ctx.mounted) setDialogState(() => syncing = false);
                                        }
                                      },
                                icon: syncing
                                    ? const SizedBox(
                                        width: 14,
                                        height: 14,
                                        child: CircularProgressIndicator(strokeWidth: 2),
                                      )
                                    : const Icon(Icons.sync, size: 17),
                                label: Text(syncing ? 'Syncing...' : 'Sync to Students'),
                              ),
                              OutlinedButton.icon(
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: AdminTheme.dangerColor(ctx),
                                ),
                                onPressed: () async {
                                  final deleted = await _deleteTemplate(
                                    docId,
                                    termOrExam.isNotEmpty ? '$subject · $termOrExam' : subject,
                                  );
                                  if (deleted && dialogCtx.mounted) {
                                    Navigator.pop(dialogCtx);
                                  }
                                },
                                icon: const Icon(Icons.delete_outline, size: 17),
                                label: const Text('Delete'),
                              ),
                            ],
                          ),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              TextButton(
                                onPressed: () => Navigator.pop(dialogCtx),
                                child: const Text('Close'),
                              ),
                              FilledButton.icon(
                                onPressed: () {
                                  Navigator.pop(dialogCtx);
                                  _openCreateOrEditDialog(
                                    existingDocId: docId,
                                    existingData: {
                                      ...data,
                                      'published': isPublished,
                                    },
                                  );
                                },
                                icon: const Icon(Icons.edit_outlined, size: 17),
                                label: const Text('Edit Curriculum'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Widget _metaBadge(BuildContext context, {required IconData icon, required String label}) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: cs.outlineVariant),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: cs.onSurfaceVariant),
          const SizedBox(width: 6),
          Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (widget.showPageHeader)
          AdminPageHeader(
            title: 'Curriculum Builder',
            actions: [
              FilledButton.icon(
                onPressed: () => _openCreateOrEditDialog(),
                icon: const Icon(Icons.add_circle_outline, size: 18),
                label: const Text('Create Official Curriculum'),
              ),
            ],
          ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    SizedBox(
                      width: 260,
                      child: TextField(
                        controller: _searchCtrl,
                        onChanged: (v) => setState(() => _searchQuery = v.trim().toLowerCase()),
                        decoration: InputDecoration(
                          prefixIcon: const Icon(Icons.search, size: 18),
                          hintText: 'Search subject, level, term...',
                          isDense: true,
                          border: const OutlineInputBorder(),
                          filled: true,
                          fillColor: cs.surface,
                        ),
                      ),
                    ),
                    SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(value: 'all', label: Text('All')),
                        ButtonSegment(value: 'official', label: Text('Official')),
                        ButtonSegment(value: 'institution', label: Text('Schools')),
                        ButtonSegment(value: 'parent', label: Text('Parents')),
                        ButtonSegment(value: 'sponsor', label: Text('Sponsors')),
                      ],
                      selected: {_scopeFilter},
                      onSelectionChanged: (sel) => setState(() => _scopeFilter = sel.first),
                    ),
                    if (!widget.showPageHeader)
                      FilledButton.icon(
                        onPressed: () => _openCreateOrEditDialog(),
                        icon: const Icon(Icons.add_circle_outline, size: 18),
                        label: const Text('Create Official Curriculum'),
                      ),
                  ],
                ),
                const SizedBox(height: 16),
                Expanded(
                  child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                    stream: _db
                        .collection('curriculum_templates')
                        .orderBy('createdAt', descending: true)
                        .limit(100)
                        .snapshots(),
                    builder: (context, snapshot) {
                      if (snapshot.connectionState == ConnectionState.waiting) {
                        return const Center(child: CircularProgressIndicator());
                      }
                      if (snapshot.hasError) {
                        return Center(child: Text('Error loading templates: ${snapshot.error}'));
                      }
                      final docs = (snapshot.data?.docs ?? const []).where((doc) {
                        final d = doc.data();
                        final scope = (d['scope'] ?? 'official').toString();
                        if (_scopeFilter != 'all' && scope != _scopeFilter) return false;
                        if (_searchQuery.isNotEmpty) {
                          final hay =
                              '${d['subject'] ?? ''} ${d['level'] ?? ''} ${d['term'] ?? ''} ${d['examType'] ?? ''}'
                                  .toLowerCase();
                          return hay.contains(_searchQuery);
                        }
                        return true;
                      }).toList();

                      if (docs.isEmpty) {
                        return const Center(
                          child: Text('No curriculum templates match your current filter.'),
                        );
                      }

                      return LayoutBuilder(
                        builder: (context, constraints) {
                          return Align(
                            alignment: Alignment.topCenter,
                            child: Container(
                              width: double.infinity,
                              decoration: AdminTheme.cardDecoration(context),
                              clipBehavior: Clip.antiAlias,
                              child: SingleChildScrollView(
                                child: SingleChildScrollView(
                                  scrollDirection: Axis.horizontal,
                                  child: ConstrainedBox(
                                    constraints: BoxConstraints(minWidth: constraints.maxWidth),
                                    child: DataTable(
                                    showCheckboxColumn: false,
                                    headingRowColor: WidgetStatePropertyAll(
                                      cs.surfaceContainerHighest.withValues(alpha: 0.65),
                                    ),
                                    columnSpacing: 22,
                                    horizontalMargin: 20,
                                    dataRowMinHeight: 58,
                                    dataRowMaxHeight: 68,
                                    columns: const [
                                      DataColumn(label: Text('Subject / Curriculum')),
                                      DataColumn(label: Text('Scope')),
                                      DataColumn(label: Text('Level')),
                                      DataColumn(label: Text('Term / Exam')),
                                      DataColumn(label: Text('Topics'), numeric: true),
                                      DataColumn(label: Text('Hours'), numeric: true),
                                      DataColumn(label: Text('Status')),
                                      DataColumn(label: Text('Actions')),
                                    ],
                                    rows: docs.map((doc) {
                                      final d = doc.data();
                                      final subject = (d['subject'] ?? 'Untitled').toString();
                                      final termOrExam = (d['term'] ?? d['examType'] ?? '—').toString();
                                      final level = (d['level'] ?? '—').toString();
                                      final edLevel = (d['educationLevel'] ?? '').toString();
                                      final topics = (d['totalTopics'] as num?)?.toInt() ?? 0;
                                      final hours = (d['estimatedTotalHours'] as num?)?.toInt() ?? 0;
                                      final modulesCount =
                                          (d['modules'] is List) ? (d['modules'] as List).length : 0;
                                      final isPublished = d['published'] != false;
                                      final scope = (d['scope'] ?? 'official').toString();
                                      final fullTitle =
                                          termOrExam != '—' ? '$subject · $termOrExam' : subject;

                                      return DataRow(
                                        onSelectChanged: (_) => _openCurriculumDetailDialog(doc.id, d),
                                        cells: [
                                          DataCell(
                                            Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Container(
                                                  width: 32,
                                                  height: 32,
                                                  decoration: BoxDecoration(
                                                    color: isPublished
                                                        ? cs.primary.withValues(alpha: 0.12)
                                                        : cs.surfaceContainerHighest,
                                                    borderRadius: BorderRadius.circular(8),
                                                  ),
                                                  child: Icon(
                                                    Icons.menu_book_outlined,
                                                    size: 17,
                                                    color: isPublished
                                                        ? cs.primary
                                                        : cs.onSurfaceVariant,
                                                  ),
                                                ),
                                                const SizedBox(width: 10),
                                                Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  mainAxisAlignment: MainAxisAlignment.center,
                                                  children: [
                                                    Text(
                                                      subject,
                                                      style: const TextStyle(
                                                        fontWeight: FontWeight.w600,
                                                        fontSize: 13.5,
                                                      ),
                                                    ),
                                                    Text(
                                                      '$modulesCount module${modulesCount == 1 ? '' : 's'}',
                                                      style: Theme.of(context).textTheme.bodySmall,
                                                    ),
                                                  ],
                                                ),
                                              ],
                                            ),
                                          ),
                                          DataCell(
                                            AdminStatusPill(
                                              label: _scopeLabel(scope),
                                              tone: _scopeTone(scope),
                                            ),
                                          ),
                                          DataCell(
                                            Text(
                                              edLevel.isNotEmpty ? '$level · $edLevel' : level,
                                              style: const TextStyle(fontSize: 13),
                                            ),
                                          ),
                                          DataCell(
                                            Text(
                                              termOrExam,
                                              style: const TextStyle(fontSize: 13),
                                            ),
                                          ),
                                          DataCell(
                                            Text(
                                              '$topics',
                                              style: AdminTheme.monoStyle(context, fontSize: 13),
                                            ),
                                          ),
                                          DataCell(
                                            Text(
                                              '~${hours}h',
                                              style: AdminTheme.monoStyle(context, fontSize: 13),
                                            ),
                                          ),
                                          DataCell(
                                            Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Switch(
                                                  value: isPublished,
                                                  onChanged: (v) => _togglePublished(doc.id, v),
                                                ),
                                                const SizedBox(width: 4),
                                                AdminStatusPill(
                                                  label: isPublished ? 'Published' : 'Draft',
                                                  tone: isPublished
                                                      ? AdminBadgeTone.positive
                                                      : AdminBadgeTone.neutral,
                                                ),
                                              ],
                                            ),
                                          ),
                                          DataCell(
                                            Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                IconButton(
                                                  tooltip: 'View Details',
                                                  icon: const Icon(Icons.open_in_new, size: 18),
                                                  onPressed: () =>
                                                      _openCurriculumDetailDialog(doc.id, d),
                                                ),
                                                IconButton(
                                                  tooltip: 'Edit Curriculum',
                                                  icon: const Icon(Icons.edit_outlined, size: 18),
                                                  onPressed: () => _openCreateOrEditDialog(
                                                    existingDocId: doc.id,
                                                    existingData: d,
                                                  ),
                                                ),
                                                IconButton(
                                                  tooltip: 'Delete Curriculum',
                                                  icon: Icon(
                                                    Icons.delete_outline,
                                                    size: 18,
                                                    color: AdminTheme.dangerColor(context),
                                                  ),
                                                  onPressed: () =>
                                                      _deleteTemplate(doc.id, fullTitle),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ],
                                      );
                                    }).toList(),
                                  ),
                                ),
                              ),
                            ),
                            ),
                          );
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
