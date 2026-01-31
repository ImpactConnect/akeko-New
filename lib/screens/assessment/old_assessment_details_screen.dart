import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:file_saver/file_saver.dart';
import 'package:pdf/widgets.dart' as pw;
import 'dart:typed_data';
import 'package:http/http.dart' as http;

import '../../routes/app_routes.dart';
import '../../services/ai_career_service.dart';
import '../../utils/formatters.dart';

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
    try {
      final url = await AICareerService().exportCareerReportPdf(
        uid: uid,
        reportId: reportId,
      );
      setState(() => _report!['pdfUrl'] = url);
      if (url == null || url.isEmpty) {
        // Fallback: generate local PDF and save
        try {
          final bytes = await _buildLocalPdfBytes(_report!);
          final name = '${_sanitizeTitle(widget.careerTitle)}-${DateTime.now().millisecondsSinceEpoch}';
          await FileSaver.instance.saveFile(
            name: name,
            bytes: bytes,
            ext: 'pdf',
            mimeType: MimeType.pdf,
          );
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('PDF generated locally and saved.')),
            );
          }
        } catch (_) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('PDF export not available right now.')),
            );
          }
        }
      } else {
        try {
          final resp = await http.get(Uri.parse(url));
          if (resp.statusCode == 200) {
            final bytes = resp.bodyBytes;
            final name = '${_sanitizeTitle(widget.careerTitle)}-${DateTime.now().millisecondsSinceEpoch}';
            await FileSaver.instance.saveFile(
              name: name,
              bytes: Uint8List.fromList(bytes),
              ext: 'pdf',
              mimeType: MimeType.pdf,
            );
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('PDF saved to Downloads.')),
              );
            }
          } else {
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Failed to fetch PDF (HTTP ${resp.statusCode}).')),
              );
            }
          }
        } catch (_) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Failed to save PDF.')),
            );
          }
        }
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Failed to export PDF.')),
        );
      }
    } finally {
      setState(() => _exporting = false);
    }
  }

  Future<Uint8List> _buildLocalPdfBytes(Map<String, dynamic> report) async {
    final title = _sanitizeTitle(widget.careerTitle);
    final detailJson = Map<String, dynamic>.from(report['detailJson'] ?? {});
    final detailText = (report['detailText'] as String?)?.trim() ?? '';

    final doc = pw.Document();
    doc.addPage(
      pw.MultiPage(
        build: (ctx) {
          final content = <pw.Widget>[
            pw.Text(title, style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 12),
          ];
          if (detailJson.isNotEmpty) {
            for (final e in detailJson.entries) {
              content.add(
                pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                  pw.Text(e.key, style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold)),
                  pw.SizedBox(height: 4),
                  _pdfRenderValue(e.value),
                  pw.SizedBox(height: 10),
                ]),
              );
            }
          } else {
            content.add(pw.Text(detailText.isNotEmpty ? detailText : 'No details provided'));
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
        children: [for (final item in val) pw.Text('- ${item.toString()}')],
      );
    } else if (val is Map) {
      return pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [for (final e in val.entries) pw.Text('${e.key}: ${e.value}')],
      );
    }
    return pw.Text(val?.toString() ?? '—');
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
        title: Text(
          title,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
        ),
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
          ],
        ),
      ),
    );
  }

  // Actions moved to AppBar and FAB

  Widget _accordionView(BuildContext context, Map<String, dynamic> report) {
    final json = Map<String, dynamic>.from(report['detailJson'] ?? {});
    // If structured JSON is not available, fall back to parsing markdown text
    // into collapsible sections.
    if (json.isEmpty) {
      final txt = (report['detailText'] as String?)?.trim() ?? '';
      if (txt.isEmpty) return const Text('No details');
      return _accordionFromText(context, txt);
    }

    List<Widget> sections = [];
    List<MapEntry<String, dynamic>> entries = json.entries.toList();
    for (final e in entries) {
      sections.add(
        Card(
          child: ExpansionTile(
            title: Text(e.key),
            childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            children: [_renderValue(context, e.value)],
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
        children: val
            .map<Widget>(
              (item) => Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Text('- $item'),
              ),
            )
            .toList(),
      );
    } else if (val is Map) {
      if (val.isEmpty) return const Text('—');
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: val.entries
            .map<Widget>(
              (x) => Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Text('${x.key}: ${x.value}'),
              ),
            )
            .toList(),
      );
    } else {
      final text = (val?.toString().isNotEmpty ?? false) ? val.toString() : '—';
      return Text(text);
    }
  }

  // Simple text renderer fallback when the detailJson is unavailable.
  // Parse lightweight markdown (###/#### headings, bullet lists) into
  // ExpansionTile sections.
  Widget _accordionFromText(BuildContext context, String text) {
    final lines = text.split('\n');
    final headingRe = RegExp(r'^(#{2,6})\s+(.*)$');
    final sections = <Map<String, dynamic>>[]; // {title, blocks: [ {type, lines[]} ] }

    String? currentTitle;
    List<Map<String, dynamic>> currentBlocks = [];
    List<String> currentPara = [];
    List<String> currentList = [];

    void flushPara() {
      if (currentPara.isNotEmpty) {
        currentBlocks.add({'type': 'paragraph', 'lines': List<String>.from(currentPara)});
        currentPara.clear();
      }
    }

    void flushList() {
      if (currentList.isNotEmpty) {
        currentBlocks.add({'type': 'list', 'lines': List<String>.from(currentList)});
        currentList.clear();
      }
    }

    void startSection(String title) {
      flushPara();
      flushList();
      if (currentTitle != null) {
        sections.add({'title': currentTitle!, 'blocks': List<Map<String, dynamic>>.from(currentBlocks)});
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
      sections.add({'title': _sanitizeTitle(widget.careerTitle), 'blocks': [
        {'type': 'paragraph', 'lines': text.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList()}
      ]});
    }

    return Column(
      children: [
        for (final sec in sections)
          Card(
            child: ExpansionTile(
              title: Text(sec['title'] as String),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              children: [
                for (final block in (sec['blocks'] as List<Map<String, dynamic>>))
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
                      child: SelectableText((block['lines'] as List<String>).join('\n')),
                    ),
              ],
            ),
          ),
      ],
    );
  }
}