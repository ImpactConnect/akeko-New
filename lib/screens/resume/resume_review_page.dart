import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import '../../utils/constants.dart';
import 'package:http/http.dart' as http;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:share_plus/share_plus.dart';
import 'resume_chat_page.dart';
import '../../routes/app_routes.dart';

class ResumeReviewPage extends StatefulWidget {
  final String resumeId;
  const ResumeReviewPage({super.key, required this.resumeId});

  @override
  State<ResumeReviewPage> createState() => _ResumeReviewPageState();
}

class _ResumeReviewPageState extends State<ResumeReviewPage> {
  final _db = FirebaseFirestore.instance;
  bool _busy = false;
  Map<String, dynamic>? _resumeData;
  Map<String, dynamic>? _generatedData;
  String _selectedTemplate = 'ATS';
  final TransformationController _transformController =
      TransformationController();

  @override
  void initState() {
    super.initState();
    _fetchData();
  }

  @override
  void dispose() {
    _transformController.dispose();
    super.dispose();
  }

  Future<void> _fetchData() async {
    setState(() => _busy = true);
    try {
      // Fetch draft data
      final doc = await _db.collection('resumes').doc(widget.resumeId).get();
      if (doc.exists) {
        _resumeData = doc.data();
        if (_resumeData != null && _resumeData!['template'] != null) {
          _selectedTemplate = _resumeData!['template'];
        }
      }

      // Fetch latest generated data
      final genDoc = await _db
          .collection('resumes')
          .doc(widget.resumeId)
          .collection('generated')
          .doc('latest')
          .get();
      if (genDoc.exists) {
        _generatedData = genDoc.data()?['payload'];
      }
    } catch (e) {
      debugPrint('Error fetching data: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _regenerateResume() async {
    setState(() => _busy = true);
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.generateResumeEndpoint,
      );
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'resumeId': widget.resumeId}),
      ).timeout(const Duration(seconds: 45)); // Increased timeout for AI generation

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() => _generatedData = data['generated']);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Resume regenerated successfully!')),
          );
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Regenerate failed: ${res.statusCode}')),
          );
        }
      }
    } on SocketException {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No internet connection. Please check your network and try again.'),
            duration: Duration(seconds: 4),
          ),
        );
      }
    } on TimeoutException {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Request timed out. Please try again.'),
            duration: Duration(seconds: 4),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error: ${e.toString().contains('Failed host lookup') ? 'No internet connection' : e.toString()}'),
            duration: const Duration(seconds: 4),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _handleExport() async {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => Container(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Export Resume',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 16),
            ListTile(
              leading: const Icon(Icons.picture_as_pdf, color: Colors.red),
              title: const Text('Export as PDF'),
              subtitle: const Text('Best for sharing and printing'),
              onTap: () {
                Navigator.pop(ctx);
                _exportAsPdf();
              },
            ),
            ListTile(
              leading: const Icon(Icons.description, color: Colors.blue),
              title: const Text('Export as Word (.docx)'),
              subtitle: const Text('Best for further editing'),
              onTap: () {
                Navigator.pop(ctx);
                _exportFormat('docx');
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _exportFormat(String format) async {
    setState(() => _busy = true);
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.exportResumeEndpoint,
      );
      // Request storage permission
      if (Platform.isAndroid) {
        var status = await Permission.storage.status;
        if (!status.isGranted) {
          status = await Permission.storage.request();
          if (!status.isGranted) {
             // For Android 13+ (SDK 33+), storage permission might not be needed for public directories 
             // or might be split into photos/audio/video. 
             // If denied, we might still try or show a message.
             // Proceeding to try download anyway as some scoped storage doesn't need explicit permission.
          }
        }
      }

      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'resumeId': widget.resumeId, 'format': format}),
      ).timeout(const Duration(seconds: 30));

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final downloadUrl = data['url'];
        
        if (downloadUrl != null) {
          // Download the file from the URL
          final fileResponse = await http.get(Uri.parse(downloadUrl));
          
          if (fileResponse.statusCode == 200) {
            // Get Downloads directory
            Directory? directory;
            if (Platform.isAndroid) {
              directory = Directory('/storage/emulated/0/Download');
              if (!await directory.exists()) {
                directory = await getExternalStorageDirectory();
              }
            } else {
              directory = await getApplicationDocumentsDirectory();
            }
            
            // Create filename with timestamp
            final timestamp = DateTime.now().millisecondsSinceEpoch;
            final extension = format == 'pdf' ? 'pdf' : 'docx';
            final fileName = 'resume_$timestamp.$extension';
            final filePath = '${directory!.path}/$fileName';
            
            // Save the file
            final file = File(filePath);
            await file.writeAsBytes(fileResponse.bodyBytes);
            
            if (mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text('Resume saved to Downloads: $fileName'),
                  duration: const Duration(seconds: 4),
                ),
              );
            }
          } else {
            throw Exception('Failed to download file');
          }
        } else {
          throw Exception('No download URL in response');
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Export failed: ${res.statusCode}')),
          );
        }
      }
    } on SocketException {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No internet connection. Please check your network and try again.'),
            duration: Duration(seconds: 4),
          ),
        );
      }
    } on TimeoutException {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Request timed out. Please try again.'),
            duration: Duration(seconds: 4),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error: ${e.toString().contains('Failed host lookup') ? 'No internet connection' : e.toString()}'),
            duration: const Duration(seconds: 4),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  // Generate PDF from resume data
  Future<pw.Document> _generatePdf() async {
    final pdf = pw.Document();
    
    // Extract resume data
    final contact = _resumeData?['contact'] ?? {};
    final summary = _resumeData?['summary'] ?? '';
    final experience = _resumeData?['experience'] as List? ?? [];
    final education = _resumeData?['education'] as List? ?? [];
    final skills = _resumeData?['skills'] ?? {};
    final certs = _resumeData?['certifications'] as List? ?? [];
    
    // Create PDF pages
    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(32),
        build: (context) {
          return [
            // Header with name
            pw.Header(
              level: 0,
              child: pw.Text(
                '${contact['firstName'] ?? ''} ${contact['lastName'] ?? ''}',
                style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold),
              ),
            ),
            pw.SizedBox(height: 10),
            
            // Contact info
            pw.Text('${contact['email'] ?? ''} | ${contact['phone'] ?? ''}'),
            if (contact['location'] != null && contact['location'].toString().isNotEmpty)
              pw.Text('${contact['location']}'),
            if (contact['linkedin'] != null && contact['linkedin'].toString().isNotEmpty)
              pw.Text('LinkedIn: ${contact['linkedin']}'),
            pw.SizedBox(height: 20),
            
            // Professional Summary
            if (summary.toString().isNotEmpty) ...[
              pw.Header(level: 1, text: 'PROFESSIONAL SUMMARY'),
              pw.SizedBox(height: 5),
              pw.Text(summary.toString()),
              pw.SizedBox(height: 15),
            ],
            
            // Experience
            if (experience.isNotEmpty) ...[
              pw.Header(level: 1, text: 'EXPERIENCE'),
              pw.SizedBox(height: 5),
              ...experience.map((exp) {
                return pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      exp['title'] ?? 'Position',
                      style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 12),
                    ),
                    pw.Text(
                      '${exp['company'] ?? 'Company'} | ${exp['start'] ?? ''} - ${exp['end'] ?? ''}',
                      style: const pw.TextStyle(fontSize: 10),
                    ),
                    if (exp['responsibilities'] != null && exp['responsibilities'].toString().isNotEmpty)
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(left: 10, top: 5),
                        child: pw.Text(exp['responsibilities'].toString(), style: const pw.TextStyle(fontSize: 10)),
                      ),
                    pw.SizedBox(height: 10),
                  ],
                );
              }).toList(),
              pw.SizedBox(height: 10),
            ],
            
            // Education
            if (education.isNotEmpty) ...[
              pw.Header(level: 1, text: 'EDUCATION'),
              pw.SizedBox(height: 5),
              ...education.map((edu) {
                return pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      '${edu['degree'] ?? 'Degree'} in ${edu['field'] ?? 'Field'}',
                      style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 11),
                    ),
                    pw.Text(
                      '${edu['school'] ?? 'School'} | ${edu['start'] ?? ''} - ${edu['end'] ?? ''}',
                      style: const pw.TextStyle(fontSize: 10),
                    ),
                    pw.SizedBox(height: 8),
                  ],
                );
              }).toList(),
              pw.SizedBox(height: 10),
            ],
            
            // Skills
            if (skills['technical'] != null || skills['soft'] != null) ...[
              pw.Header(level: 1, text: 'SKILLS'),
              pw.SizedBox(height: 5),
              if (skills['technical'] != null && (skills['technical'] as List).isNotEmpty)
                pw.Text(
                  'Technical: ${(skills['technical'] as List).join(', ')}',
                  style: const pw.TextStyle(fontSize: 10),
                ),
              if (skills['soft'] != null && (skills['soft'] as List).isNotEmpty)
                pw.Text(
                  'Soft Skills: ${(skills['soft'] as List).join(', ')}',
                  style: const pw.TextStyle(fontSize: 10),
                ),
              pw.SizedBox(height: 10),
            ],
            
            // Certifications
            if (certs.isNotEmpty) ...[
              pw.Header(level: 1, text: 'CERTIFICATIONS'),
              pw.SizedBox(height: 5),
              ...certs.map((cert) {
                return pw.Text(
                  '• ${cert['name'] ?? 'Certificate'} - ${cert['issuer'] ?? ''}',
                  style: const pw.TextStyle(fontSize: 10),
                );
              }).toList(),
            ],
          ];
        },
      ),
    );
    
    return pdf;
  }

  // Export resume as PDF to device
  Future<void> _exportAsPdf() async {
    setState(() => _busy = true);
    try {
      // Request storage permission
      if (Platform.isAndroid) {
        var status = await Permission.storage.status;
        if (!status.isGranted) {
          status = await Permission.storage.request();
        }
      }

      // Generate PDF
      final pdf = await _generatePdf();
      final bytes = await pdf.save();
      
      // Get Downloads directory
      Directory? directory;
      if (Platform.isAndroid) {
        directory = Directory('/storage/emulated/0/Download');
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }
      
      // Create filename with timestamp
      final timestamp = DateTime.now().millisecondsSinceEpoch;
      final fileName = 'resume_$timestamp.pdf';
      final filePath = '${directory!.path}/$fileName';
      
      // Save the file
      final file = File(filePath);
      await file.writeAsBytes(bytes);
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Resume saved to Downloads: $fileName'),
            duration: const Duration(seconds: 4),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error exporting PDF: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  // Share resume
  Future<void> _shareResume() async {
    setState(() => _busy = true);
    try {
      // Generate PDF
      final pdf = await _generatePdf();
      final bytes = await pdf.save();
      
      // Get temp directory
      final directory = await getTemporaryDirectory();
      final timestamp = DateTime.now().millisecondsSinceEpoch;
      final fileName = 'resume_$timestamp.pdf';
      final filePath = '${directory.path}/$fileName';
      
      // Save temp file
      final file = File(filePath);
      await file.writeAsBytes(bytes);
      
      // Share the file
      await Share.shareXFiles(
        [XFile(filePath)],
        subject: 'My Resume',
        text: 'Here is my resume',
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error sharing resume: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _editResume() {
    final displayData = _generatedData ?? _resumeData ?? {};
    Navigator.pushNamed(
      context,
      AppRoutes.resumeGuided,
      arguments: {
        'resumeId': widget.resumeId,
        'initialData': displayData,
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final displayData = _generatedData ?? _resumeData ?? {};

    return Scaffold(
      appBar: AppBar(
        title: const Text('Resume Review'),
        actions: [
          IconButton(
            icon: const Icon(Icons.chat_bubble_outline),
            tooltip: 'Chat with AI Assistant',
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => ResumeChatPage(resumeId: widget.resumeId),
                ),
              );
            },
          ),
        ],
      ),
      body: _busy && _resumeData == null
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                _buildTemplateSelector(),
                Expanded(
                  child: Container(
                    color: Theme.of(context).brightness == Brightness.dark
                        ? Colors.grey[900]
                        : Colors.grey[200],
                    child: InteractiveViewer(
                      transformationController: _transformController,
                      minScale: 0.1,
                      maxScale: 4.0,
                      constrained: false,
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: _ResumePreviewWidget(
                          data: displayData,
                          template: _selectedTemplate,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
      bottomNavigationBar: _buildBottomBar(),
    );
  }

  Widget _buildTemplateSelector() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          Text('Template: ', style: TextStyle(fontWeight: FontWeight.bold, color: isDark ? Colors.white : Colors.black)),
          const SizedBox(width: 8),
          Expanded(
            child: DropdownButton<String>(
              isExpanded: true,
              dropdownColor: isDark ? const Color(0xFF2C2C2C) : Colors.white,
              style: TextStyle(color: isDark ? Colors.white : Colors.black),
              value: ['ATS', 'Modern', 'One-page', 'Skill-based']
                      .contains(_selectedTemplate)
                  ? _selectedTemplate
                  : 'ATS',
              items: ['ATS', 'Modern', 'One-page', 'Skill-based']
                  .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                  .toList(),
              onChanged: (v) {
                if (v != null) setState(() => _selectedTemplate = v);
              },
              underline: Container(height: 1, color: isDark ? Colors.grey[600] : Colors.grey[300]),
            ),
          ),
          const SizedBox(width: 16),
          IconButton(
            icon: const Icon(Icons.zoom_in),
            onPressed: () {
              _transformController.value = Matrix4.identity()..scale(1.2);
            },
            tooltip: 'Reset Zoom',
          ),
          IconButton(
            icon: const Icon(Icons.restart_alt),
            onPressed: () {
               _transformController.value = Matrix4.identity();
            },
            tooltip: 'Reset View',
          ),
        ],
      ),
    );
  }

  Widget _buildBottomBar() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BottomAppBar(
      color: isDark ? const Color(0xFF1E1E1E) : Colors.white,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8.0, vertical: 4.0),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: [
            _BottomBarButton(
              icon: Icons.edit,
              label: 'Edit',
              onTap: _editResume,
            ),
            _BottomBarButton(
              icon: Icons.auto_awesome,
              label: 'Regenerate',
              onTap: _busy ? null : _regenerateResume,
              isPrimary: true,
            ),
            _BottomBarButton(
              icon: Icons.download,
              label: 'Export',
              onTap: _handleExport,
            ),
            _BottomBarButton(
              icon: Icons.share,
              label: 'Share',
              onTap: _shareResume,
            ),
          ],
        ),
      ),
    );
  }
}

class _BottomBarButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final bool isPrimary;

  const _BottomBarButton({
    required this.icon,
    required this.label,
    this.onTap,
    this.isPrimary = false,
  });

  @override
  Widget build(BuildContext context) {
    final color = isPrimary ? Theme.of(context).primaryColor : Colors.black87;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 20, color: onTap == null ? Colors.grey : color),
            const SizedBox(height: 2),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                color: onTap == null ? Colors.grey : color,
                fontWeight: isPrimary ? FontWeight.bold : FontWeight.normal,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ResumePreviewWidget extends StatelessWidget {
  final Map<String, dynamic> data;
  final String template;
  const _ResumePreviewWidget({required this.data, required this.template});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 800,
      constraints: const BoxConstraints(minHeight: 1000),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.1),
            blurRadius: 10,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      child: _buildLayout(context),
    );
  }

  Widget _buildLayout(BuildContext context) {
    switch (template) {
      case 'Modern':
        return _ModernLayout(data: data);
      case 'One-page':
        return _OnePageLayout(data: data);
      case 'Skill-based':
        return _SkillBasedLayout(data: data);
      case 'ATS':
      default:
        return _AtsLayout(data: data);
    }
  }
}

// --- Layouts (Unchanged from previous step, included for completeness) ---

class _AtsLayout extends StatelessWidget {
  final Map<String, dynamic> data;
  const _AtsLayout({required this.data});

  @override
  Widget build(BuildContext context) {
    final contact = data['contact'] as Map<String, dynamic>? ?? {};
    final firstName = contact['firstName'] ?? data['firstName'] ?? '';
    final lastName = contact['lastName'] ?? data['lastName'] ?? '';
    final email = contact['email'] ?? data['email'] ?? '';
    final phone = contact['phone'] ?? data['phone'] ?? '';
    final location = contact['location'] ?? data['location'] ?? '';
    final summary = data['summary'] ?? '';

    final education = _getList(data['education']);
    final experience = _getList(data['experience']);
    final skills = _getSkills(data['skills']);

    return Padding(
      padding: const EdgeInsets.all(48),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Column(
              children: [
                Text(
                  '$firstName $lastName'.toUpperCase(),
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.bold,
                    letterSpacing: 1.2,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  [email, phone, location]
                      .where((e) => e.toString().isNotEmpty)
                      .join(' | '),
                  style: TextStyle(color: Colors.grey[800]),
                ),
              ],
            ),
          ),
          const Divider(height: 32, thickness: 1, color: Colors.black),
          if (summary.toString().isNotEmpty) ...[
            _SectionHeader(title: 'Professional Summary'),
            Text(summary.toString(), style: const TextStyle(height: 1.5)),
            const SizedBox(height: 24),
          ],
          if (experience.isNotEmpty) ...[
            _SectionHeader(title: 'Experience'),
            ...experience.map((e) => _ExperienceItem(data: e)),
            const SizedBox(height: 16),
          ],
          if (education.isNotEmpty) ...[
            _SectionHeader(title: 'Education'),
            ...education.map((e) => _EducationItem(data: e)),
            const SizedBox(height: 16),
          ],
          if (skills.isNotEmpty) ...[
            _SectionHeader(title: 'Skills'),
            Text(skills.join(' • '), style: const TextStyle(height: 1.5)),
          ],
        ],
      ),
    );
  }
}

class _ModernLayout extends StatelessWidget {
  final Map<String, dynamic> data;
  const _ModernLayout({required this.data});

  @override
  Widget build(BuildContext context) {
    final contact = data['contact'] as Map<String, dynamic>? ?? {};
    final firstName = contact['firstName'] ?? data['firstName'] ?? '';
    final lastName = contact['lastName'] ?? data['lastName'] ?? '';
    final email = contact['email'] ?? data['email'] ?? '';
    final phone = contact['phone'] ?? data['phone'] ?? '';
    final location = contact['location'] ?? data['location'] ?? '';
    final summary = data['summary'] ?? '';

    final education = _getList(data['education']);
    final experience = _getList(data['experience']);
    final skills = _getSkills(data['skills']);

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Sidebar
          Container(
            width: 260,
            color: const Color(0xFF2C3E50),
            padding: const EdgeInsets.all(32),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (data['profilePicture'] != null && data['profilePicture'].toString().isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 24),
                    child: Center(
                      child: Container(
                        width: 120,
                        height: 120,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          image: DecorationImage(
                            image: FileImage(File(data['profilePicture'])),
                            fit: BoxFit.cover,
                          ),
                          border: Border.all(color: Colors.white, width: 3),
                        ),
                      ),
                    ),
                  ),
                Text(
                  '$firstName\n$lastName'.toUpperCase(),
                  style: const TextStyle(
                    fontSize: 32,
                    fontWeight: FontWeight.bold,
                    color: Colors.white,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 48),
                _ModernSidebarSection(title: 'Contact', children: [
                  _ModernContactItem(icon: Icons.email, text: email),
                  _ModernContactItem(icon: Icons.phone, text: phone),
                  _ModernContactItem(icon: Icons.location_on, text: location),
                ]),
                const SizedBox(height: 48),
                if (skills.isNotEmpty)
                  _ModernSidebarSection(title: 'Skills', children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: skills
                          .map((s) => Chip(
                                label: Text(s,
                                    style: const TextStyle(
                                        fontSize: 11,
                                        color: Color(0xFF2C3E50))),
                                backgroundColor: Colors.white,
                                padding: EdgeInsets.zero,
                                materialTapTargetSize:
                                    MaterialTapTargetSize.shrinkWrap,
                              ))
                          .toList(),
                    )
                  ]),
                const SizedBox(height: 48),
                if (education.isNotEmpty)
                  _ModernSidebarSection(title: 'Education', children: [
                    ...education.map((e) => Padding(
                          padding: const EdgeInsets.only(bottom: 16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(e['school'] ?? '',
                                  style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,
                                      fontSize: 14)),
                              Text(e['degree'] ?? '',
                                  style: const TextStyle(
                                      color: Colors.white70, fontSize: 13)),
                              Text('${e['start']} - ${e['end']}',
                                  style: const TextStyle(
                                      color: Colors.white54, fontSize: 12)),
                            ],
                          ),
                        ))
                  ]),
              ],
            ),
          ),
          // Main Content
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(40),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (summary.toString().isNotEmpty) ...[
                    _ModernSectionHeader(title: 'Profile'),
                    Text(summary.toString(),
                        style: const TextStyle(
                            height: 1.6, fontSize: 14, color: Colors.black87)),
                    const SizedBox(height: 40),
                  ],
                  if (experience.isNotEmpty) ...[
                    _ModernSectionHeader(title: 'Experience'),
                    ...experience.map((e) => Padding(
                          padding: const EdgeInsets.only(bottom: 32),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(e['title'] ?? '',
                                  style: const TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.bold,
                                      color: Color(0xFF2C3E50))),
                              const SizedBox(height: 4),
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(e['company'] ?? '',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w600,
                                          fontSize: 15)),
                                  Text('${e['start']} - ${e['end']}',
                                      style: const TextStyle(
                                          color: Colors.grey, fontSize: 13)),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Text(
                                  e['responsibilities'] ??
                                      e['description'] ??
                                      '',
                                  style: const TextStyle(
                                      height: 1.5,
                                      fontSize: 14,
                                      color: Colors.black87)),
                            ],
                          ),
                        )),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _OnePageLayout extends StatelessWidget {
  final Map<String, dynamic> data;
  const _OnePageLayout({required this.data});

  @override
  Widget build(BuildContext context) {
    final contact = data['contact'] as Map<String, dynamic>? ?? {};
    final firstName = contact['firstName'] ?? data['firstName'] ?? '';
    final lastName = contact['lastName'] ?? data['lastName'] ?? '';
    final email = contact['email'] ?? data['email'] ?? '';
    final phone = contact['phone'] ?? data['phone'] ?? '';
    final summary = data['summary'] ?? '';

    final education = _getList(data['education']);
    final experience = _getList(data['experience']);
    final skills = _getSkills(data['skills']);

    return Padding(
      padding: const EdgeInsets.all(40),
      child: Column(
        children: [
          // Header
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '$firstName $lastName',
                    style: const TextStyle(
                        fontSize: 36, fontWeight: FontWeight.bold),
                  ),
                  Text(
                    'Software Developer', // Placeholder or derive from target title
                    style: TextStyle(fontSize: 18, color: Colors.grey[600]),
                  ),
                ],
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(email, style: const TextStyle(fontSize: 12)),
                  Text(phone, style: const TextStyle(fontSize: 12)),
                  Text(contact['location'] ?? '',
                      style: const TextStyle(fontSize: 12)),
                ],
              ),
            ],
          ),
          const SizedBox(height: 24),
          const Divider(thickness: 2, color: Colors.black),
          const SizedBox(height: 24),

          // Two Column Layout
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Left Column (Main)
              Expanded(
                flex: 2,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (summary.toString().isNotEmpty) ...[
                      _CompactSectionHeader(title: 'Profile'),
                      Text(summary.toString(),
                          style: const TextStyle(fontSize: 13, height: 1.4)),
                      const SizedBox(height: 24),
                    ],
                    if (experience.isNotEmpty) ...[
                      _CompactSectionHeader(title: 'Experience'),
                      ...experience.map((e) => Padding(
                            padding: const EdgeInsets.only(bottom: 16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(e['title'] ?? '',
                                    style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 14)),
                                Text(
                                    '${e['company']} | ${e['start']} - ${e['end']}',
                                    style: TextStyle(
                                        fontSize: 12, color: Colors.grey[700])),
                                const SizedBox(height: 4),
                                Text(
                                    e['responsibilities'] ??
                                        e['description'] ??
                                        '',
                                    style: const TextStyle(
                                        fontSize: 13, height: 1.4)),
                              ],
                            ),
                          )),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 32),
              // Right Column (Sidebar)
              Expanded(
                flex: 1,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (skills.isNotEmpty) ...[
                      _CompactSectionHeader(title: 'Skills'),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: skills
                            .map((s) => Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: Colors.grey[200],
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: Text(s,
                                      style: const TextStyle(fontSize: 11)),
                                ))
                            .toList(),
                      ),
                      const SizedBox(height: 24),
                    ],
                    if (education.isNotEmpty) ...[
                      _CompactSectionHeader(title: 'Education'),
                      ...education.map((e) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(e['school'] ?? '',
                                    style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 13)),
                                Text(e['degree'] ?? '',
                                    style: const TextStyle(fontSize: 12)),
                                Text('${e['start']} - ${e['end']}',
                                    style: TextStyle(
                                        fontSize: 11, color: Colors.grey[600])),
                              ],
                            ),
                          )),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SkillBasedLayout extends StatelessWidget {
  final Map<String, dynamic> data;
  const _SkillBasedLayout({required this.data});

  @override
  Widget build(BuildContext context) {
    final contact = data['contact'] as Map<String, dynamic>? ?? {};
    final firstName = contact['firstName'] ?? data['firstName'] ?? '';
    final lastName = contact['lastName'] ?? data['lastName'] ?? '';
    final email = contact['email'] ?? data['email'] ?? '';
    final phone = contact['phone'] ?? data['phone'] ?? '';
    final summary = data['summary'] ?? '';

    final education = _getList(data['education']);
    final experience = _getList(data['experience']);
    final skills = _getSkills(data['skills']);

    return Padding(
      padding: const EdgeInsets.all(40),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Column(
              children: [
                Text(
                  '$firstName $lastName',
                  style: const TextStyle(
                      fontSize: 32,
                      fontWeight: FontWeight.bold,
                      color: Colors.teal),
                ),
                const SizedBox(height: 8),
                Text('$email • $phone • ${contact['location'] ?? ''}',
                    style: const TextStyle(fontSize: 14)),
              ],
            ),
          ),
          const SizedBox(height: 32),

          // Skills First
          if (skills.isNotEmpty) ...[
            _SkillSectionHeader(title: 'Core Competencies'),
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: skills
                  .map((s) => Chip(
                        label: Text(s,
                            style: const TextStyle(color: Colors.white)),
                        backgroundColor: Colors.teal,
                      ))
                  .toList(),
            ),
            const SizedBox(height: 32),
          ],

          if (summary.toString().isNotEmpty) ...[
            _SkillSectionHeader(title: 'Summary'),
            Text(summary.toString(),
                style: const TextStyle(fontSize: 14, height: 1.5)),
            const SizedBox(height: 32),
          ],

          if (experience.isNotEmpty) ...[
            _SkillSectionHeader(title: 'Professional Experience'),
            ...experience.map((e) => Padding(
                  padding: const EdgeInsets.only(bottom: 20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(e['title'] ?? '',
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold, fontSize: 16)),
                          Text('${e['start']} - ${e['end']}',
                              style: const TextStyle(color: Colors.grey)),
                        ],
                      ),
                      Text(e['company'] ?? '',
                          style: const TextStyle(
                              fontStyle: FontStyle.italic, color: Colors.teal)),
                      const SizedBox(height: 8),
                      Text(e['responsibilities'] ?? e['description'] ?? '',
                          style: const TextStyle(height: 1.5)),
                    ],
                  ),
                )),
            const SizedBox(height: 32),
          ],

          if (education.isNotEmpty) ...[
            _SkillSectionHeader(title: 'Education'),
            ...education.map((e) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(e['school'] ?? '',
                              style:
                                  const TextStyle(fontWeight: FontWeight.bold)),
                          Text(e['degree'] ?? ''),
                        ],
                      ),
                      Text('${e['start']} - ${e['end']}'),
                    ],
                  ),
                )),
          ],
        ],
      ),
    );
  }
}

// --- Helpers & Components ---

class _ModernSidebarSection extends StatelessWidget {
  final String title;
  final List<Widget> children;
  const _ModernSidebarSection({required this.title, required this.children});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title.toUpperCase(),
            style: const TextStyle(
                color: Colors.white54,
                fontWeight: FontWeight.bold,
                letterSpacing: 1.5,
                fontSize: 12)),
        const SizedBox(height: 16),
        ...children,
      ],
    );
  }
}

class _ModernContactItem extends StatelessWidget {
  final IconData icon;
  final String text;
  const _ModernContactItem({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    if (text.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        children: [
          Icon(icon, color: Colors.white70, size: 16),
          const SizedBox(width: 12),
          Expanded(
              child: Text(text,
                  style: const TextStyle(color: Colors.white, fontSize: 13))),
        ],
      ),
    );
  }
}

class _ModernSectionHeader extends StatelessWidget {
  final String title;
  const _ModernSectionHeader({required this.title});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title.toUpperCase(),
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: Color(0xFF2C3E50),
            letterSpacing: 1.2,
          ),
        ),
        Container(
          margin: const EdgeInsets.only(top: 8, bottom: 16),
          height: 3,
          width: 40,
          color: const Color(0xFF2C3E50),
        ),
      ],
    );
  }
}

class _CompactSectionHeader extends StatelessWidget {
  final String title;
  const _CompactSectionHeader({required this.title});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Text(
        title.toUpperCase(),
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.bold,
          color: Colors.black87,
          letterSpacing: 1.0,
          decoration: TextDecoration.underline,
        ),
      ),
    );
  }
}

class _SkillSectionHeader extends StatelessWidget {
  final String title;
  const _SkillSectionHeader({required this.title});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: Colors.teal,
          ),
        ),
        const Divider(color: Colors.teal, thickness: 2),
        const SizedBox(height: 16),
      ],
    );
  }
}

// Helpers
List<dynamic> _getList(dynamic val) {
  if (val is List) return val;
  if (val is String) {
    try {
      return jsonDecode(val);
    } catch (_) {}
  }
  return [];
}

List<String> _getSkills(dynamic val) {
  if (val is List) return val.map((e) => e.toString()).toList();
  if (val is Map) {
    final List<String> all = [];
    if (val['technical'] is List)
      all.addAll((val['technical'] as List).map((e) => e.toString()));
    if (val['soft'] is List)
      all.addAll((val['soft'] as List).map((e) => e.toString()));
    if (val['languages'] is List)
      all.addAll((val['languages'] as List).map((e) => e.toString()));
    return all;
  }
  return [];
}

class _SectionHeader extends StatelessWidget {
  final String title;
  const _SectionHeader({required this.title});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title.toUpperCase(),
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
            color: Colors.blueGrey,
          ),
        ),
        const Divider(thickness: 1, color: Colors.blueGrey),
        const SizedBox(height: 8),
      ],
    );
  }
}

class _ExperienceItem extends StatelessWidget {
  final Map<String, dynamic> data;
  const _ExperienceItem({required this.data});

  @override
  Widget build(BuildContext context) {
    final title = data['title'] ?? '';
    final company = data['company'] ?? '';
    final start = data['start'] ?? '';
    final end = data['end'] ?? '';
    final desc = data['responsibilities'] ?? data['description'] ?? '';

    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(title,
                  style: const TextStyle(
                      fontWeight: FontWeight.bold, fontSize: 15)),
              Text('$start - $end', style: const TextStyle(color: Colors.grey)),
            ],
          ),
          Text(company, style: const TextStyle(fontStyle: FontStyle.italic)),
          const SizedBox(height: 4),
          Text(desc.toString(), style: const TextStyle(height: 1.4)),
        ],
      ),
    );
  }
}

class _EducationItem extends StatelessWidget {
  final Map<String, dynamic> data;
  const _EducationItem({required this.data});

  @override
  Widget build(BuildContext context) {
    final school = data['school'] ?? '';
    final degree = data['degree'] ?? '';
    final start = data['start'] ?? '';
    final end = data['end'] ?? '';

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(school, style: const TextStyle(fontWeight: FontWeight.bold)),
              Text(degree),
            ],
          ),
          Text('$start - $end', style: const TextStyle(color: Colors.grey)),
        ],
      ),
    );
  }
}
