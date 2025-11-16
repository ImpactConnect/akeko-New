import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../routes/app_routes.dart';
import '../../services/ai_career_service.dart';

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
      if (mounted) {
        if (url == null || url.isEmpty) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('PDF export not available right now.'),
            ),
          );
        } else {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(const SnackBar(content: Text('PDF export complete.')));
        }
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Failed to export PDF.')));
      }
    } finally {
      setState(() => _exporting = false);
    }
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
    final title = widget.careerTitle;
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
          ? Center(child: Text(_error!))
          : _report == null
          ? const Center(child: Text('No detail available'))
          : RefreshIndicator(
              onRefresh: () => _load(force: true),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  _header(context, _report!),
                  const SizedBox(height: 12),
                  _actions(context),
                  const SizedBox(height: 12),
                  _accordionView(context, _report!),
                ],
              ),
            ),
    );
  }

  Widget _header(BuildContext context, Map<String, dynamic> report) {
    final generatedAt = report['generatedAt'];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.careerTitle,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            Text('Last updated: ${generatedAt ?? '—'}'),
          ],
        ),
      ),
    );
  }

  Widget _actions(BuildContext context) {
    final saved = (_report?['saved'] as bool?) ?? false;
    final pdfUrl = (_report?['pdfUrl'] as String?);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Wrap(
          spacing: 12,
          runSpacing: 8,
          children: [
            ElevatedButton.icon(
              onPressed: _saving ? null : _toggleSave,
              icon: Icon(
                saved ? Icons.bookmark_added : Icons.bookmark_add_outlined,
              ),
              label: Text(saved ? 'Saved' : 'Save'),
            ),
            ElevatedButton.icon(
              onPressed: _exporting ? null : _exportPdf,
              icon: const Icon(Icons.picture_as_pdf_outlined),
              label: const Text('Export PDF'),
            ),
            ElevatedButton.icon(
              onPressed: _askAI,
              icon: const Icon(Icons.psychology_alt_outlined),
              label: const Text('Ask AI'),
            ),
            if (pdfUrl != null && pdfUrl.isNotEmpty)
              TextButton.icon(
                onPressed: () {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('PDF ready — check downloads or browser.'),
                    ),
                  );
                },
                icon: const Icon(Icons.link_outlined),
                label: const Text('Open PDF'),
              ),
          ],
        ),
      ),
    );
  }

  Widget _accordionView(BuildContext context, Map<String, dynamic> report) {
    final json = Map<String, dynamic>.from(report['detailJson'] ?? {});
    if (json.isEmpty) return const Text('No details');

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
}
