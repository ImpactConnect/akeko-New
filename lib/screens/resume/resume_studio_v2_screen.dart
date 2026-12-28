import 'package:flutter/material.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import '../../routes/app_routes.dart';
import '../../services/resume_service.dart';

/// Native Akeko+ Resume Studio V2 wired directly to 2nd Gen `resumeStudioV2` callables:
/// - AI Resume from Scratch (`generateAiResumeFromScratch`)
/// - Upload / Paste & Optimize (`parseAndOptimizeUploadedResume`)
/// - Candidate Positioning Kit (`generateCandidatePositioningKit`)
/// - Full-Draft AI Fine-Tune (`finetuneEntireResumeDraft`)
/// - Multi-page ATS PDF export (`pdf` + `printing`)
class ResumeStudioV2Screen extends StatefulWidget {
  const ResumeStudioV2Screen({super.key});

  @override
  State<ResumeStudioV2Screen> createState() => _ResumeStudioV2ScreenState();
}

class _ResumeStudioV2ScreenState extends State<ResumeStudioV2Screen> {
  final _service = ResumeService();
  final _roleCtrl = TextEditingController();
  final _skillsCtrl = TextEditingController();
  final _eduCtrl = TextEditingController();
  final _jdCtrl = TextEditingController();
  final _rawCvCtrl = TextEditingController();
  final _finetuneCtrl = TextEditingController();

  String _experienceLevel = 'Entry-Level / Graduate';
  bool _busy = false;
  Map<String, dynamic>? _draftResume;
  Map<String, dynamic>? _positioningKit;

  @override
  void dispose() {
    _roleCtrl.dispose();
    _skillsCtrl.dispose();
    _eduCtrl.dispose();
    _jdCtrl.dispose();
    _rawCvCtrl.dispose();
    _finetuneCtrl.dispose();
    super.dispose();
  }

  Future<void> _generateFromScratch() async {
    if (_roleCtrl.text.trim().isEmpty || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await _service.generateAiResumeFromScratch(
        targetRole: _roleCtrl.text.trim(),
        experienceLevel: _experienceLevel,
        skillsSummary: _skillsCtrl.text.trim(),
        educationSummary: _eduCtrl.text.trim(),
        jobDescription: _jdCtrl.text.trim(),
      );
      if (mounted) {
        setState(() {
          _draftResume = res['resume'] is Map
              ? Map<String, dynamic>.from(res['resume'] as Map)
              : res;
          _busy = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not generate resume: $e')),
        );
      }
    }
  }

  Future<void> _optimizeExistingText() async {
    if (_rawCvCtrl.text.trim().length < 40 || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await _service.parseAndOptimizeUploadedResume(
        rawResumeText: _rawCvCtrl.text.trim(),
        targetRole: _roleCtrl.text.trim(),
        jobDescription: _jdCtrl.text.trim(),
      );
      if (mounted) {
        setState(() {
          _draftResume = res['resume'] is Map
              ? Map<String, dynamic>.from(res['resume'] as Map)
              : res;
          _busy = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Optimization error: $e')),
        );
      }
    }
  }

  Future<void> _buildPositioningKit() async {
    if (_draftResume == null || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await _service.generateCandidatePositioningKit(
        resumeData: _draftResume!,
        targetRole: _roleCtrl.text.trim().isEmpty ? 'Target Role' : _roleCtrl.text.trim(),
        jobDescription: _jdCtrl.text.trim(),
      );
      if (mounted) {
        setState(() {
          _positioningKit = res;
          _busy = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Positioning kit error: $e')),
        );
      }
    }
  }

  Future<void> _finetuneDraft() async {
    if (_draftResume == null || _finetuneCtrl.text.trim().isEmpty || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await _service.finetuneEntireResumeDraft(
        resumeData: _draftResume!,
        instruction: _finetuneCtrl.text.trim(),
        targetRole: _roleCtrl.text.trim(),
      );
      if (mounted) {
        setState(() {
          _draftResume = res['resume'] is Map
              ? Map<String, dynamic>.from(res['resume'] as Map)
              : res;
          _finetuneCtrl.clear();
          _busy = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Fine-tune error: $e')),
        );
      }
    }
  }

  Future<void> _exportAtsPdf() async {
    if (_draftResume == null) return;
    final d = _draftResume!;
    final pdf = pw.Document();
    final summary = (d['summary'] ?? d['professionalSummary'] ?? '').toString();
    final skills = d['skills'] is List ? (d['skills'] as List).join(', ') : (d['skills'] ?? '').toString();
    final expList = d['experience'] is List ? d['experience'] as List : const [];

    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(32),
        build: (_) => [
          pw.Text(
            (d['fullName'] ?? d['name'] ?? _roleCtrl.text.trim()).toString(),
            style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold),
          ),
          if ((d['headline'] ?? _roleCtrl.text.trim()).toString().isNotEmpty)
            pw.Text(
              (d['headline'] ?? _roleCtrl.text.trim()).toString(),
              style: const pw.TextStyle(fontSize: 12, color: PdfColors.grey700),
            ),
          pw.Divider(height: 18),
          if (summary.isNotEmpty) ...[
            pw.Text('PROFESSIONAL SUMMARY',
                style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 4),
            pw.Text(summary, style: const pw.TextStyle(fontSize: 10.5)),
            pw.SizedBox(height: 12),
          ],
          if (skills.isNotEmpty) ...[
            pw.Text('CORE SKILLS',
                style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 4),
            pw.Text(skills, style: const pw.TextStyle(fontSize: 10.5)),
            pw.SizedBox(height: 12),
          ],
          if (expList.isNotEmpty) ...[
            pw.Text('EXPERIENCE',
                style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 6),
            ...expList.whereType<Map>().map((e) {
              final bullets = e['bullets'] is List ? e['bullets'] as List : const [];
              return pw.Container(
                margin: const pw.EdgeInsets.only(bottom: 10),
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      '${e['role'] ?? e['title'] ?? ''} — ${e['company'] ?? ''}',
                      style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold),
                    ),
                    ...bullets.map((b) => pw.Bullet(text: b.toString(), style: const pw.TextStyle(fontSize: 10))),
                  ],
                ),
              );
            }),
          ],
        ],
      ),
    );

    await Printing.layoutPdf(
      name: 'Akeko_ATS_Resume.pdf',
      onLayout: (_) async => pdf.save(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Resume Studio V2'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pushNamed(context, AppRoutes.resumeBuilder),
            child: const Text('Saved CVs'),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Build or Optimize an ATS-Ready CV',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _roleCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Target Role (e.g. Junior Data Analyst)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  value: _experienceLevel,
                  decoration: const InputDecoration(
                    labelText: 'Career Stage',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: const [
                    'Student / Intern',
                    'Entry-Level / Graduate',
                    'Mid-Level Professional',
                    'Senior / Lead',
                  ].map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                  onChanged: (v) {
                    if (v != null) setState(() => _experienceLevel = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _skillsCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Key Skills & Tools',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _eduCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Education / Degree',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _jdCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Optional Job Description to Tailor Against',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: _busy ? null : _generateFromScratch,
                    icon: const Icon(Icons.auto_awesome_outlined, size: 18),
                    label: Text(_busy ? 'Working...' : 'Generate ATS Resume with AI'),
                  ),
                ),
                const Divider(height: 24),
                TextField(
                  controller: _rawCvCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Or Paste Existing CV Text to Parse & Optimize',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: _busy ? null : _optimizeExistingText,
                    child: const Text('Parse & Optimize Pasted CV'),
                  ),
                ),
              ],
            ),
          ),
          if (_draftResume != null) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: colors.surface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: colors.primary.withValues(alpha: 0.45)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'AI Resume Draft Ready',
                          style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                      FilledButton.tonalIcon(
                        onPressed: _exportAtsPdf,
                        icon: const Icon(Icons.picture_as_pdf_outlined, size: 16),
                        label: const Text('Export PDF'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    (_draftResume?['summary'] ??
                            _draftResume?['professionalSummary'] ??
                            'Draft generated. Export to multi-page ATS PDF or fine-tune below.')
                        .toString(),
                    style: theme.textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _finetuneCtrl,
                          decoration: const InputDecoration(
                            hintText: 'e.g. Emphasize Python & leadership impact',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        onPressed: _busy ? null : _finetuneDraft,
                        child: const Text('Refine'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _buildPositioningKit,
                    icon: const Icon(Icons.campaign_outlined, size: 17),
                    label: const Text('Generate Positioning Kit & Pitch'),
                  ),
                  if (_positioningKit != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: colors.surfaceContainerHighest,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        (_positioningKit?['elevatorPitch'] ??
                                _positioningKit?['linkedinSummary'] ??
                                _positioningKit.toString())
                            .toString(),
                        style: theme.textTheme.bodySmall,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
