import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:file_saver/file_saver.dart';
import 'package:pdf/widgets.dart' as pw;
import 'dart:typed_data';
import 'dart:convert';
import 'dart:io'; // Create file/directory
import 'package:http/http.dart' as http;
import 'package:permission_handler/permission_handler.dart'; // Request storage permission
import 'package:path_provider/path_provider.dart';

import '../../routes/app_routes.dart';
import '../../services/ai_career_service.dart';
import '../../utils/formatters.dart';
import '../mentorship/mentor_list_screen.dart';

class CareerDetailScreen extends StatefulWidget {
  final String assessmentId;
  final String careerTitle;
  const CareerDetailScreen({
    super.key,
    required this.assessmentId,
    required this.careerTitle,
  });

  @override
  State<CareerDetailScreen> createState() => _CareerDetailScreenState();
}

class _CareerDetailScreenState extends State<CareerDetailScreen> {
  bool _loading = true;
  Map<String, dynamic>? _report;
  String? _error;
  bool _saving = false;
  bool _exporting = false;

  String _sanitizeTitle(String raw) {
    var t = raw.trim();
    t = t.replaceAll('**', '');
    t = t.replaceAll('*', '');
    t = t.replaceAll('_', '');
    t = t.replaceAll(RegExp(r'\s+'), ' ').trim();
    return t;
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool force = false}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final uid = FirebaseAuth.instance.currentUser!.uid;
      final res = await AICareerService().fetchCareerDetail(
        uid: uid,
        assessmentId: widget.assessmentId,
        careerTitle: widget.careerTitle,
        force: force,
      );
      setState(() {
        _report = res;
        _loading = false;
      });
    } catch (e) {
      setState(() {
        _error = 'Failed to load career detail';
        _loading = false;
      });
    }
  }

  Future<void> _toggleSave() async {
    if (_report == null) return;
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final reportId = _report!['id'] as String?;
    if (reportId == null) return;
    final current = (_report!['saved'] as bool?) ?? false;
    setState(() => _saving = true);
    try {
      await AICareerService().setReportSaved(
        uid: uid,
        reportId: reportId,
        saved: !current,
      );
      setState(() => _report!['saved'] = !current);
    } finally {
      setState(() => _saving = false);
    }
  }

  Future<void> _exportPdf() async {
    if (_report == null) return;
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final reportId = _report!['id'] as String?;
    if (reportId == null) return;
    setState(() => _exporting = true);

    // Helper to get formatted date string
    String getFormattedDate() {
      final now = DateTime.now();
      return '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}_${now.hour.toString().padLeft(2, '0')}${now.minute.toString().padLeft(2, '0')}';
    }

    try {
      final url = await AICareerService().exportCareerReportPdf(
        uid: uid,
        reportId: reportId,
      );
      setState(() => _report!['pdfUrl'] = url);

      // Get the bytes (either from URL or locally generated)
      Uint8List bytes;
      if (url != null && url.isNotEmpty) {
        try {
          final resp = await http.get(Uri.parse(url));
          if (resp.statusCode == 200) {
            bytes = resp.bodyBytes;
          } else {
            // Fallback to local gen if download fails
            bytes = await _buildLocalPdfBytes(_report!);
          }
        } catch (_) {
          bytes = await _buildLocalPdfBytes(_report!);
        }
      } else {
        bytes = await _buildLocalPdfBytes(_report!);
      }

      final fileName =
          '${_sanitizeTitle(widget.careerTitle)}_${getFormattedDate()}.pdf';

      // Platform specific saving logic copied from Resume Builder
      Directory? directory;
      if (Theme.of(context).platform == TargetPlatform.android) {
        // Try getting the public download folder first
        directory = Directory('/storage/emulated/0/Download');
        // If not accessible/existing, fallback to authorized external storage
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }

      // If for some reason directory is still null (rare cases), fallback to FileSaver
      if (directory != null) {
        try {
          // Request storage permission specifically for Android if potentially needed
          if (Theme.of(context).platform == TargetPlatform.android) {
            var status = await Permission.storage.status;
            if (!status.isGranted) {
              status = await Permission.storage.request();
            }
          }

          final filePath = '${directory.path}/$fileName';
          final file = File(filePath);
          await file.writeAsBytes(bytes);

          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text('Saved to Downloads: $fileName'),
                duration: const Duration(seconds: 4),
              ),
            );
          }
          return; // Success, skip FileSaver
        } catch (e) {
          debugPrint('Direct save failed, trying FileSaver: $e');
        }
      }

      // Fallback / Other Platforms (iOS, Web)
      final path = await FileSaver.instance.saveFile(
        name: fileName,
        bytes: bytes,
        mimeType: MimeType.pdf,
      );

      if (mounted) {
        final msg = (path != null && path.isNotEmpty)
            ? 'Saved to: $path'
            : 'Saved to Downloads.';
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(msg)));
      }
    } catch (e) {
      debugPrint('Export failed: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Failed to export PDF.')));
      }
    } finally {
      setState(() => _exporting = false);
    }
  }

  Future<Uint8List> _buildLocalPdfBytes(Map<String, dynamic> report) async {
    final title = _sanitizeTitle(widget.careerTitle);
    var detailJson = Map<String, dynamic>.from(report['detailJson'] ?? {});
    final detailText = (report['detailText'] as String?)?.trim() ?? '';
    final generatedAt = report['generatedAt'];
    final when = Formatters.timeAgoFrom(generatedAt);

    // Try to parse detailed JSON from text if main json is empty
    if (detailJson.isEmpty && detailText.isNotEmpty) {
      String cleanTxt = detailText.trim();
      if (cleanTxt.startsWith('```json')) {
        cleanTxt = cleanTxt
            .replaceFirst('```json', '')
            .replaceFirst('```', '')
            .trim();
      } else if (cleanTxt.startsWith('```')) {
        cleanTxt = cleanTxt
            .replaceFirst('```', '')
            .replaceFirst('```', '')
            .trim();
      }
      try {
        if (cleanTxt.startsWith('{') || cleanTxt.startsWith('[')) {
          if (cleanTxt.startsWith('{') &&
              !cleanTxt.startsWith('[{') &&
              cleanTxt.contains('},{')) {
            cleanTxt = '[$cleanTxt]';
          }
          final parsed = jsonDecode(cleanTxt);
          if (parsed is Map) {
            detailJson = Map<String, dynamic>.from(parsed);
          } else if (parsed is List) {
            for (var item in parsed) {
              if (item is Map) {
                final key =
                    item['step'] ?? item['title'] ?? item['name'] ?? 'Section';
                detailJson[key.toString()] = item;
              }
            }
          }
        }
      } catch (_) {}
    }

    final doc = pw.Document();

    // Title Page
    doc.addPage(
      pw.Page(
        build: (ctx) => pw.Center(
          child: pw.Column(
            mainAxisAlignment: pw.MainAxisAlignment.center,
            children: [
              pw.Text(
                'Career Report',
                style: pw.TextStyle(
                  fontSize: 28,
                  fontWeight: pw.FontWeight.bold,
                ),
              ),
              pw.SizedBox(height: 24),
              pw.Container(
                width: 400,
                padding: const pw.EdgeInsets.all(20),
                decoration: pw.BoxDecoration(
                  border: pw.Border.all(width: 2),
                  borderRadius: const pw.BorderRadius.all(
                    pw.Radius.circular(8),
                  ),
                ),
                child: pw.Column(
                  children: [
                    pw.Text(
                      title,
                      style: pw.TextStyle(
                        fontSize: 22,
                        fontWeight: pw.FontWeight.bold,
                      ),
                      textAlign: pw.TextAlign.center,
                    ),
                    pw.SizedBox(height: 16),
                    pw.Divider(),
                    pw.SizedBox(height: 16),
                    pw.Text(
                      'Generated: ${when.isNotEmpty ? "$when ago" : "Recently"}',
                      style: const pw.TextStyle(fontSize: 12),
                    ),
                    pw.SizedBox(height: 8),
                    pw.Text(
                      'Powered by Akeko+ AI Career Assistant',
                      style: pw.TextStyle(
                        fontSize: 10,
                        fontStyle: pw.FontStyle.italic,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );

    // Content Pages
    doc.addPage(
      pw.MultiPage(
        header: (ctx) => pw.Container(
          alignment: pw.Alignment.centerRight,
          margin: const pw.EdgeInsets.only(bottom: 12),
          padding: const pw.EdgeInsets.only(bottom: 8),
          decoration: const pw.BoxDecoration(
            border: pw.Border(bottom: pw.BorderSide(width: 0.5)),
          ),
          child: pw.Text(
            title,
            style: pw.TextStyle(fontSize: 10, fontStyle: pw.FontStyle.italic),
          ),
        ),
        footer: (ctx) => pw.Container(
          alignment: pw.Alignment.centerRight,
          margin: const pw.EdgeInsets.only(top: 12),
          child: pw.Text(
            'Page ${ctx.pageNumber} of ${ctx.pagesCount}',
            style: const pw.TextStyle(fontSize: 10),
          ),
        ),
        build: (ctx) {
          final content = <pw.Widget>[];

          if (detailJson.isNotEmpty) {
            // Render structured JSON sections
            for (final e in detailJson.entries) {
              content.add(
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    // Section Header
                    pw.Container(
                      width: double.infinity,
                      padding: const pw.EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      decoration: pw.BoxDecoration(
                        border: pw.Border.all(width: 1),
                        borderRadius: const pw.BorderRadius.all(
                          pw.Radius.circular(4),
                        ),
                      ),
                      child: pw.Text(
                        _formatTitle(e.key), // Capitalized title
                        style: pw.TextStyle(
                          fontSize: 16,
                          fontWeight: pw.FontWeight.bold,
                        ),
                      ),
                    ),
                    pw.SizedBox(height: 8),
                    // Section Content
                    pw.Padding(
                      padding: const pw.EdgeInsets.only(left: 8),
                      child: _pdfRenderValue(e.value),
                    ),
                    pw.SizedBox(height: 20),
                  ],
                ),
              );
            }
          } else if (detailText.isNotEmpty) {
            // Fallback to text rendering
            content.add(
              pw.Text(
                detailText,
                style: const pw.TextStyle(fontSize: 12),
                textAlign: pw.TextAlign.justify,
              ),
            );
          } else {
            content.add(
              pw.Center(
                child: pw.Text(
                  'No details available',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontStyle: pw.FontStyle.italic,
                  ),
                ),
              ),
            );
          }

          return content;
        },
      ),
    );

    final bytes = await doc.save();
    return Uint8List.fromList(bytes);
  }

  pw.Widget _pdfRenderValue(dynamic val) {
    if (val is List) {
      return pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          for (final item in val)
            if (item is Map)
              pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 8),
                child: _pdfRenderValue(item),
              )
            else
              pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 4, left: 4),
                child: pw.Row(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      '• ',
                      style: pw.TextStyle(fontWeight: pw.FontWeight.bold),
                    ),
                    pw.Expanded(
                      child: pw.Text(
                        item.toString(),
                        style: const pw.TextStyle(fontSize: 12),
                      ),
                    ),
                  ],
                ),
              ),
        ],
      );
    } else if (val is Map) {
      return pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          for (final e in val.entries)
            pw.Padding(
              padding: const pw.EdgeInsets.only(bottom: 6),
              child: pw.Row(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Container(
                    width: 150,
                    child: pw.Text(
                      '${_formatTitle(e.key.toString())}:', // Capitalized nested keys
                      style: pw.TextStyle(
                        fontSize: 12,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                  ),
                  pw.Expanded(
                    child: pw.Text(
                      e.value.toString(),
                      style: const pw.TextStyle(fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
        ],
      );
    }

    String textVal = val?.toString() ?? '—';
    // Clean up JSON-like strings if they appear
    if (textVal.trim().startsWith('{') || textVal.trim().startsWith('[')) {
      try {
        final parsed = jsonDecode(textVal);
        // If it's valid JSON, recurse (simple case) implementation
        // But since we can't easily recurse cleanly without widget structure changes, just return string
        // Actually, let's keep it simple for now to avoid complexity in PDF
      } catch (_) {}
    }

    return pw.Text(
      textVal,
      style: const pw.TextStyle(fontSize: 12),
      textAlign: pw.TextAlign.justify,
    );
  }

  Future<void> _askAI() async {
    if (_report == null) return;
    final uid = FirebaseAuth.instance.currentUser!.uid;
    final reportId = _report!['id'] as String?;
    if (reportId == null) return;
    final chatId = await AICareerService().startChat(
      uid: uid,
      reportId: reportId,
    );
    if (!mounted) return;
    Navigator.pushNamed(
      context,
      AppRoutes.careerChat,
      arguments: {
        'chatId': chatId,
        'reportId': reportId,
        'careerTitle': widget.careerTitle,
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final title = _sanitizeTitle(widget.careerTitle);
    final saved = (_report?['saved'] as bool?) ?? false;
    return Scaffold(
      appBar: AppBar(
        title: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            tooltip: saved ? 'Saved' : 'Save',
            onPressed: _saving ? null : _toggleSave,
            icon: Icon(
              saved ? Icons.bookmark_added : Icons.bookmark_add_outlined,
            ),
          ),
          IconButton(
            tooltip: 'Export PDF',
            onPressed: _exporting ? null : _exportPdf,
            icon: const Icon(Icons.picture_as_pdf_outlined),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? Center(child: Text(_error!))
          : _report == null
          ? const Center(child: Text('No detail available'))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                _header(context, _report!),
                const SizedBox(height: 12),
                _accordionView(context, _report!),
              ],
            ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _askAI,
        icon: const Icon(Icons.psychology_alt_outlined),
        label: const Text('Ask More question'),
      ),
    );
  }

  Widget _header(BuildContext context, Map<String, dynamic> report) {
    final generatedAt = report['generatedAt'];
    final when = Formatters.timeAgoFrom(generatedAt);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _sanitizeTitle(widget.careerTitle),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            Text('Last updated: ${when.isNotEmpty ? when : '—'} ago'),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => MentorListScreen(
                        initialQuery: _sanitizeTitle(widget.careerTitle),
                      ),
                    ),
                  );
                },
                icon: const Icon(Icons.person_search_outlined),
                label: const Text('Find Mentors in this Field'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Actions moved to AppBar and FAB

  String _capitalize(String s) {
    if (s.isEmpty) return s;
    return s[0].toUpperCase() + s.substring(1);
  }

  // Helper to split CamelCase into separate words (e.g. "careerDescription" -> "Career Description")
  String _formatTitle(String s) {
    if (s.isEmpty) return s;
    // Replace CamelCase with separate words
    String spaced = s.replaceAllMapped(RegExp(r'([a-z])([A-Z])'), (Match m) {
      return '${m[1]} ${m[2]}';
    });
    // Capitalize first letter
    return _capitalize(spaced);
  }

  Widget _accordionView(BuildContext context, Map<String, dynamic> report) {
    var json = Map<String, dynamic>.from(report['detailJson'] ?? {});
    final txt = (report['detailText'] as String?)?.trim() ?? '';

    // Debug: print what we have
    print('=== CAREER DETAIL DEBUG ===');
    print('Initial keys: ${json.keys.toList()}');
    print('JSON isEmpty: ${json.isEmpty}');
    print('Text length: ${txt.length}');

    // If structured JSON is not available, try to parse detailText if it looks like JSON
    if (json.isEmpty && txt.isNotEmpty) {
      String cleanTxt = txt.trim();
      // Remove markdown code blocks if present
      if (cleanTxt.startsWith('```json')) {
        cleanTxt = cleanTxt
            .replaceFirst('```json', '')
            .replaceFirst('```', '')
            .trim();
      } else if (cleanTxt.startsWith('```')) {
        cleanTxt = cleanTxt
            .replaceFirst('```', '')
            .replaceFirst('```', '')
            .trim();
      }

      // Try parsing
      try {
        if (cleanTxt.startsWith('{') || cleanTxt.startsWith('[')) {
          // Handle common malformed cases (comma separated objects)
          if (cleanTxt.startsWith('{') &&
              !cleanTxt.startsWith('[{') &&
              cleanTxt.contains('},{')) {
            cleanTxt = '[$cleanTxt]';
          }

          final parsed = jsonDecode(cleanTxt);

          if (parsed is Map) {
            json = Map<String, dynamic>.from(parsed);
            print('Successfully parsed JSON from text (Map)');
          } else if (parsed is List) {
            // Convert list to map using step/title as keys
            for (var item in parsed) {
              if (item is Map) {
                final key =
                    item['step'] ?? item['title'] ?? item['name'] ?? 'Section';
                json[key.toString()] = item;
              }
            }
            print('Successfully parsed JSON from text (List -> Map)');
          }
        }
      } catch (e) {
        print('Failed to parse text as JSON: $e');
      }
    }

    print('Final JSON keys: ${json.keys.toList()}');
    print('==========================');

    // If still empty, fall back to parsing markdown text
    if (json.isEmpty) {
      if (txt.isEmpty) return const Text('No details');
      return _accordionFromText(context, txt);
    }

    // Simple approach: iterate through entries and create sections
    List<Widget> sections = [];
    for (final e in json.entries) {
      String title = _formatTitle(e.key); // Apply capitalization and spacing
      dynamic value = e.value;

      // If value is a string that looks like JSON, try to parse it
      if (value is String && value.trim().startsWith('{')) {
        try {
          final parsed = jsonDecode(value);
          value = parsed;
        } catch (_) {}
      }

      sections.add(
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          elevation: 1,
          child: ExpansionTile(
            title: Text(
              title,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
            ),
            childrenPadding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            children: [_renderValue(context, value)],
          ),
        ),
      );
    }
    return Column(children: sections);
  }

  Widget _renderValue(BuildContext context, dynamic val) {
    if (val is List) {
      if (val.isEmpty) return const Text('—');
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: val.map<Widget>((item) {
          if (item is Map) {
            // Render as key-value pairs
            final itemMap = Map<String, dynamic>.from(item as Map);
            return Card(
              margin: const EdgeInsets.only(bottom: 8, top: 4),
              color: Theme.of(context).cardColor,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: itemMap.entries.map((e) {
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: RichText(
                        text: TextSpan(
                          style: TextStyle(
                            color: Theme.of(
                              context,
                            ).textTheme.bodyMedium?.color,
                            fontSize: 14,
                          ),
                          children: [
                            TextSpan(
                              text: '${_formatTitle(e.key)}: ',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            TextSpan(text: e.value.toString()),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
            );
          }
          return Padding(
            padding: const EdgeInsets.only(bottom: 6, left: 4),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('• ', style: TextStyle(fontWeight: FontWeight.bold)),
                Expanded(child: Text(item.toString())),
              ],
            ),
          );
        }).toList(),
      );
    } else if (val is Map) {
      if (val.isEmpty) return const Text('—');
      final valMap = Map<String, dynamic>.from(val);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: valMap.entries
            .map<Widget>(
              (x) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: RichText(
                  text: TextSpan(
                    style: TextStyle(
                      color: Theme.of(context).textTheme.bodyMedium?.color,
                      fontSize: 14,
                    ),
                    children: [
                      TextSpan(
                        text: '${_formatTitle(x.key)}: ',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      TextSpan(text: x.value.toString()),
                    ],
                  ),
                ),
              ),
            )
            .toList(),
      );
    } else {
      final text = (val?.toString().isNotEmpty ?? false) ? val.toString() : '—';
      return SelectableText(
        text,
        style: const TextStyle(fontSize: 14, height: 1.5),
      );
    }
  }

  // Simple text renderer fallback when the detailJson is unavailable.
  // Parse lightweight markdown (###/#### headings, bullet lists) into
  // ExpansionTile sections.
  Widget _accordionFromText(BuildContext context, String text) {
    final lines = text.split('\n');
    final headingRe = RegExp(r'^(#{2,6})\s+(.*)$');
    final sections =
        <Map<String, dynamic>>[]; // {title, blocks: [ {type, lines[]} ] }

    String? currentTitle;
    List<Map<String, dynamic>> currentBlocks = [];
    List<String> currentPara = [];
    List<String> currentList = [];

    void flushPara() {
      if (currentPara.isNotEmpty) {
        currentBlocks.add({
          'type': 'paragraph',
          'lines': List<String>.from(currentPara),
        });
        currentPara.clear();
      }
    }

    void flushList() {
      if (currentList.isNotEmpty) {
        currentBlocks.add({
          'type': 'list',
          'lines': List<String>.from(currentList),
        });
        currentList.clear();
      }
    }

    void startSection(String title) {
      flushPara();
      flushList();
      if (currentTitle != null) {
        sections.add({
          'title': currentTitle!,
          'blocks': List<Map<String, dynamic>>.from(currentBlocks),
        });
      }
      currentTitle = title.trim();
      currentBlocks = [];
    }

    for (final raw in lines) {
      final s = raw.trimRight();
      final m = headingRe.firstMatch(s);
      if (m != null) {
        // New section heading
        startSection(m.group(2) ?? 'Section');
        continue;
      }

      if (s.isEmpty) {
        // Blank line separates paragraphs
        flushPara();
        flushList();
        continue;
      }

      if (s.startsWith('- ') || s.startsWith('* ')) {
        // Bullet item
        if (currentPara.isNotEmpty) flushPara();
        currentList.add(s.substring(2).trim());
      } else {
        // Paragraph content
        if (currentList.isNotEmpty) flushList();
        currentPara.add(s);
      }
    }
    // Flush last section
    flushPara();
    flushList();
    if (currentTitle != null) {
      sections.add({'title': currentTitle!, 'blocks': currentBlocks});
    }

    if (sections.isEmpty) {
      // No headings found; show as a single section
      sections.add({
        'title': _sanitizeTitle(widget.careerTitle),
        'blocks': [
          {
            'type': 'paragraph',
            'lines': text
                .split('\n')
                .map((e) => e.trim())
                .where((e) => e.isNotEmpty)
                .toList(),
          },
        ],
      });
    }

    return Column(
      children: [
        for (final sec in sections)
          Card(
            child: ExpansionTile(
              title: Text(sec['title'] as String),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              children: [
                for (final block
                    in (sec['blocks'] as List<Map<String, dynamic>>))
                  if (block['type'] == 'list')
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (final item in (block['lines'] as List<String>))
                          Padding(
                            padding: const EdgeInsets.only(bottom: 6),
                            child: Text('- $item'),
                          ),
                      ],
                    )
                  else
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: SelectableText(
                        (block['lines'] as List<String>).join('\n'),
                      ),
                    ),
              ],
            ),
          ),
      ],
    );
  }
}
