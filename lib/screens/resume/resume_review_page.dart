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
import 'resume_auditor_page.dart';
import '../../routes/app_routes.dart';
import '../../services/resume_service.dart';
import '../../widgets/resume_auditor_panel.dart';
import '../../widgets/cover_letter_bottom_sheet.dart';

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

  Map<String, dynamic> _sanitizeData(Map<String, dynamic> data) {
    final sanitized = <String, dynamic>{};
    data.forEach((key, value) {
      if (value is Timestamp) {
        sanitized[key] = value.toDate().toIso8601String();
      } else if (value is Map) {
        sanitized[key] = _sanitizeData(Map<String, dynamic>.from(value));
      } else if (value is List) {
        sanitized[key] = value.map((e) {
          if (e is Map) return _sanitizeData(Map<String, dynamic>.from(e));
          if (e is Timestamp) return e.toDate().toIso8601String();
          return e;
        }).toList();
      } else {
        sanitized[key] = value;
      }
    });
    return sanitized;
  }

  Future<void> _regenerateResume() async {
    if (_resumeData == null) return;

    setState(() => _busy = true);
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Regenerating resume with AI... this may take a moment.')),
    );
    
    try {
      // Sanitize data to handle Firestore Timestamps
      final cleanData = _sanitizeData(_resumeData!);
      
      final targetJob = cleanData['target'] is Map 
          ? cleanData['target'] as Map<String, dynamic> 
          : <String, dynamic>{};
          
      // Use the service that is known to work
      final optimized = await ResumeService().optimizeResumeOnSubmit(
        resumeData: cleanData,
        targetJob: targetJob,
      );

      if (optimized != null) {
        setState(() => _generatedData = optimized);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Resume regenerated and optimized successfully!')),
          );
        }
      } else {
        throw Exception('AI optimization returned null');
      }
    } catch (e) {
      debugPrint('Error regenerating resume: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Regenerate failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }


  Future<void> _handleExport() async {
    // Directly call PDF export (removed DOCX option)
    _exportAsPdf();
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
    // Switch based on selected template (normalize to lowercase for comparison)
    final template = _selectedTemplate.toLowerCase().replaceAll('-', '-');
    switch (template) {
      case 'modern':
        return _generateModernPdf();
      case 'one-page':
        return _generateOnePagePdf();
      case 'skill-based':
      case 'skillbased':
        return _generateSkillBasedPdf();
      case 'ats':
      default:
        return _generateAtsPdf();
    }
  }

  // ATS Template PDF Generator (matches preview exactly)
  Future<pw.Document> _generateAtsPdf() async {
    final pdf = pw.Document();
    
    // Extract resume data
    final contact = _resumeData?['contact'] ?? {};
    final firstName = contact['firstName'] ?? '';
    final lastName = contact['lastName'] ?? '';
    final email = contact['email'] ?? '';
    final phone = contact['phone'] ?? '';
    final location = contact['location'] ?? '';
    final summary = _resumeData?['summary'] ?? '';
    final experience = _resumeData?['experience'] as List? ?? [];
    final education = _resumeData?['education'] as List? ?? [];
    final skills = _resumeData?['skills'] ?? {};
    final technicalSkills = (skills['technical'] as List?) ?? [];
    final softSkills = (skills['soft'] as List?) ?? [];
    final languages = (skills['languages'] as List?) ?? [];
    final tools = (skills['tools'] as List?) ?? [];
    final certs = _resumeData?['certifications'] as List? ?? [];
    
    // Define blueGrey color (matches preview)
    final blueGrey = PdfColor.fromInt(0xFF607D8B);
    
    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(48),
        footer: (context) => pw.Container(
          alignment: pw.Alignment.center,
          margin: const pw.EdgeInsets.only(top: 10),
          child: pw.Text(
            'Page ${context.pageNumber} of ${context.pagesCount}',
            style: pw.TextStyle(fontSize: 9, color: PdfColors.grey600),
          ),
        ),
        build: (context) {
          return [
            // Centered Name and Contact
            pw.Center(
              child: pw.Column(
                children: [
                  pw.Text(
                    '$firstName $lastName'.toUpperCase(),
                    style: pw.TextStyle(
                      fontSize: 24,
                      fontWeight: pw.FontWeight.bold,
                      letterSpacing: 1.2,
                    ),
                  ),
                  pw.SizedBox(height: 8),
                  pw.Text(
                    [email, phone, location].where((e) => e.toString().isNotEmpty).join(' | '),
                    style: pw.TextStyle(color: PdfColors.grey800, fontSize: 11),
                  ),
                ],
              ),
            ),
            pw.Container(height: 1, color: PdfColors.black, margin: const pw.EdgeInsets.only(top: 16, bottom: 16)),
            
            // Professional Summary
            if (summary.toString().isNotEmpty) ...[
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'PROFESSIONAL SUMMARY',
                    style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: blueGrey),
                  ),
                  pw.Container(height: 1, color: blueGrey, margin: const pw.EdgeInsets.only(bottom: 8)),
                  pw.Text(summary.toString(), style: const pw.TextStyle(height: 1.5, fontSize: 11)),
                  pw.SizedBox(height: 24),
                ],
              ),
            ],
            
            // Experience
            if (experience.isNotEmpty) ...[
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'EXPERIENCE',
                    style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: blueGrey),
                  ),
                  pw.Container(height: 1, color: blueGrey, margin: const pw.EdgeInsets.only(bottom: 8)),
                ],
              ),
              ...experience.map((exp) {
                return pw.Padding(
                  padding: const pw.EdgeInsets.only(bottom: 16),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        children: [
                          pw.Text(
                            exp['title'] ?? '',
                            style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 14),
                          ),
                          pw.Text(
                            '${exp['start'] ?? ''} - ${exp['end'] ?? ''}',
                            style: pw.TextStyle(color: PdfColors.grey, fontSize: 11),
                          ),
                        ],
                      ),
                      pw.Text(
                        exp['company'] ?? '',
                        style: pw.TextStyle(fontStyle: pw.FontStyle.italic, fontSize: 12),
                      ),
                      pw.SizedBox(height: 4),
                      if (exp['responsibilities'] != null && exp['responsibilities'].toString().isNotEmpty) ...[
                        pw.Text(
                          exp['responsibilities'].toString(),
                          style: const pw.TextStyle(height: 1.4, fontSize: 11),
                        ),
                        pw.SizedBox(height: 8),
                      ],
                      if (exp['achievements'] != null && exp['achievements'].toString().isNotEmpty) ...[
                        pw.Text('Key Achievements:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 13)),
                        pw.SizedBox(height: 4),
                        pw.Text(
                          exp['achievements'].toString(),
                          style: pw.TextStyle(height: 1.4, fontSize: 11, color: PdfColors.grey900),
                        ),
                        pw.SizedBox(height: 8),
                      ],
                      if (exp['metrics'] != null && exp['metrics'].toString().isNotEmpty) ...[
                        pw.Text('Metrics:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 13)),
                        pw.SizedBox(height: 4),
                        pw.Text(
                          exp['metrics'].toString(),
                          style: pw.TextStyle(height: 1.4, fontSize: 11, color: PdfColors.grey900),
                        ),
                      ],
                    ],
                  ),
                );
              }).toList(),
              pw.SizedBox(height: 16),
            ],
            
            // Education
            if (education.isNotEmpty) ...[
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'EDUCATION',
                    style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: blueGrey),
                  ),
                  pw.Container(height: 1, color: blueGrey, margin: const pw.EdgeInsets.only(bottom: 8)),
                ],
              ),
              ...education.map((edu) {
                return pw.Padding(
                  padding: const pw.EdgeInsets.only(bottom: 12),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        children: [
                          pw.Text(
                            edu['school'] ?? '',
                            style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 12),
                          ),
                          pw.Text(
                            '${edu['start'] ?? ''} - ${edu['end'] ?? ''}',
                            style: pw.TextStyle(color: PdfColors.grey700, fontSize: 10),
                          ),
                        ],
                      ),
                      pw.Text(
                        edu['degree'] ?? '',
                        style: const pw.TextStyle(fontSize: 11),
                      ),
                      pw.SizedBox(height: 4),
                    ],
                  ),
                );
              }).toList(),
              pw.SizedBox(height: 16),
            ],
            
            // Certifications
            if (certs.isNotEmpty) ...[
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'CERTIFICATIONS',
                    style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: blueGrey),
                  ),
                  pw.Container(height: 1, color: blueGrey, margin: const pw.EdgeInsets.only(bottom: 8)),
                ],
              ),
              ...certs.map((cert) {
                return pw.Padding(
                  padding: const pw.EdgeInsets.only(bottom: 12),
                  child: pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Expanded(
                        child: pw.Column(
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: [
                            pw.Text(cert['name'] ?? cert['title'] ?? '',
                                    style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 11)),
                            if ((cert['issuer']?.toString() ?? '').isNotEmpty)
                              pw.Text(cert['issuer'].toString(),
                                      style: const pw.TextStyle(fontSize: 10)),
                          ],
                        ),
                      ),
                      if ((cert['date']?.toString() ?? '').isNotEmpty || 
                          (cert['year']?.toString() ?? '').isNotEmpty)
                        pw.Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '',
                                style: const pw.TextStyle(fontSize: 10, color: PdfColors.grey700)),
                    ],
                  ),
                );
              }).toList(),
              pw.SizedBox(height: 16),
            ],
            
            // Skills
            if (technicalSkills.isNotEmpty || softSkills.isNotEmpty || languages.isNotEmpty) ...[
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'SKILLS',
                    style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: blueGrey),
                  ),
                  pw.Container(height: 1, color: blueGrey, margin: const pw.EdgeInsets.only(bottom: 8)),
                  pw.Text(
                    [...technicalSkills, ...softSkills, ...languages].where((s) => s.toString().isNotEmpty).join(' | '),
                    style: const pw.TextStyle(height: 1.5, fontSize: 11),
                  ),
                ],
              ),
            ],
          ];
        },
      ),
    );
    
    return pdf;
  }

  // Modern Template PDF Generator (Two-column dark sidebar - matches preview)
  Future<pw.Document> _generateModernPdf() async {
    final pdf = pw.Document();
    
    final contact = _resumeData?['contact'] ?? {};
    final firstName = contact['firstName'] ?? '';
    final lastName = contact['lastName'] ?? '';
    final email = contact['email'] ?? '';
    final phone = contact['phone'] ?? '';
    final location = contact['location'] ?? '';
    final summary = _resumeData?['summary'] ?? '';
    final experience = _resumeData?['experience'] as List? ?? [];
    final education = _resumeData?['education'] as List? ?? [];
    final skills = _resumeData?['skills'] ?? {};
    final technical = (skills['technical'] as List?) ?? [];
    final soft = (skills['soft'] as List?) ?? [];
    final language = (skills['languages'] as List?) ?? [];
    final tools = (skills['tools'] as List?) ?? [];
    final allSkills = [...technical, ...soft, ...language, ...tools].where((s) => s.toString().isNotEmpty).toList();
    final certs = _resumeData?['certifications'] as List? ?? [];
    
    final darkBlue = PdfColor.fromHex('#2C3E50');
    final sidebarWidth = 180.0;

    // Load profile image if available
    pw.MemoryImage? profileImage;
    if (_resumeData?['profilePicture'] != null && _resumeData!['profilePicture'].toString().isNotEmpty) {
      try {
        final file = File(_resumeData!['profilePicture']);
        if (await file.exists()) {
          final bytes = await file.readAsBytes();
          profileImage = pw.MemoryImage(bytes);
        }
      } catch (e) {
        print('Error loading profile image: $e');
      }
    }

    // SVG Icons
    final emailIcon = pw.SvgImage(svg: '<svg viewBox="0 0 24 24"><path fill="#ffffff" d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>');
    final phoneIcon = pw.SvgImage(svg: '<svg viewBox="0 0 24 24"><path fill="#ffffff" d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 1.25 0 2.45.19 3.57.57.35.11.74.03 1.02-.24l2.2-2.2z"/></svg>');
    final locationIcon = pw.SvgImage(svg: '<svg viewBox="0 0 24 24"><path fill="#ffffff" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>');
    
    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: pw.EdgeInsets.zero,
        footer: (context) => pw.Container(
          alignment: pw.Alignment.center,
          margin: const pw.EdgeInsets.only(top: 10, bottom: 20),
          child: pw.Text(
            'Page ${context.pageNumber} of ${context.pagesCount}',
            style: pw.TextStyle(fontSize: 9, color: PdfColors.grey600),
          ),
        ),
        build: (context) => [
          pw.FullPage(
            ignoreMargins: true,
            child: pw.Stack(
              children: [
                // Full-height dark sidebar background
                pw.Positioned(
                  left: 0,
                  top: 0,
                  bottom: 0,
                  child: pw.Container(
                    width: sidebarWidth,
                    color: darkBlue,
                  ),
                ),
                // Content row
                pw.Row(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    // Sidebar content
                    pw.Container(
                      width: sidebarWidth,
                      padding: const pw.EdgeInsets.all(28),
                      child: pw.Column(
                        crossAxisAlignment: pw.CrossAxisAlignment.start,
                        children: [
                          // Circular profile image
                          pw.Center(
                            child: pw.Container(
                              width: 100,
                              height: 100,
                              decoration: pw.BoxDecoration(
                                shape: pw.BoxShape.circle,
                                border: pw.Border.all(color: PdfColors.white, width: 3),
                                color: PdfColor.fromInt(0xFF4A5F7F),
                                image: profileImage != null ? pw.DecorationImage(image: profileImage, fit: pw.BoxFit.cover) : null,
                              ),
                            ),
                          ),
                          pw.SizedBox(height: 24),
                          
                          // Name (multiline, uppercase, auto-sized)
                          pw.FittedBox(
                            fit: pw.BoxFit.scaleDown,
                            alignment: pw.Alignment.centerLeft,
                            child: pw.Text(
                              '$firstName\n$lastName'.toUpperCase(),
                              style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold, color: PdfColors.white, height: 1.1),
                            ),
                          ),
                          pw.SizedBox(height: 40),
                          
                          // Contact section
                          pw.Text('CONTACT', style: pw.TextStyle(color: PdfColors.white, fontWeight: pw.FontWeight.bold, fontSize: 13)),
                          pw.SizedBox(height: 12),
                          if (email.isNotEmpty) ...[
                            pw.Row(children: [
                              pw.Container(width: 14, height: 14, child: emailIcon),
                              pw.SizedBox(width: 6),
                              pw.Expanded(child: pw.Text(email, style: const pw.TextStyle(color: PdfColors.white, fontSize: 10))),
                            ]),
                            pw.SizedBox(height: 8),
                          ],
                          if (phone.isNotEmpty) ...[
                            pw.Row(children: [
                              pw.Container(width: 14, height: 14, child: phoneIcon),
                              pw.SizedBox(width: 6),
                              pw.Expanded(child: pw.Text(phone, style: const pw.TextStyle(color: PdfColors.white, fontSize: 10))),
                            ]),
                            pw.SizedBox(height: 8),
                          ],
                          if (location.isNotEmpty)
                            pw.Row(children: [
                              pw.Container(width: 14, height: 14, child: locationIcon),
                              pw.SizedBox(width: 6),
                              pw.Expanded(child: pw.Text(location, style: const pw.TextStyle(color: PdfColors.white, fontSize: 10))),
                            ]),
                          pw.SizedBox(height: 28),
                          
                          // Skills as chips
                          if (allSkills.isNotEmpty) ...[
                            pw.Text('SKILLS', style: pw.TextStyle(color: PdfColors.white, fontWeight: pw.FontWeight.bold, fontSize: 13)),
                            pw.SizedBox(height: 12),
                            pw.Wrap(
                              spacing: 5,
                              runSpacing: 5,
                              children: allSkills.map((skill) => pw.Container(
                                padding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                decoration: pw.BoxDecoration(
                                  color: PdfColors.white,
                                  borderRadius: const pw.BorderRadius.all(pw.Radius.circular(12)),
                                ),
                                child: pw.Text(skill.toString(), style: pw.TextStyle(color: darkBlue, fontSize: 9)),
                              )).toList(),
                            ),
                            pw.SizedBox(height: 28),
                          ],
                          
                          // Education
                          if (education.isNotEmpty) ...[
                            pw.Text('EDUCATION', style: pw.TextStyle(color: PdfColors.white, fontWeight: pw.FontWeight.bold, fontSize: 13)),
                            pw.SizedBox(height: 12),
                            ...education.map((edu) => pw.Padding(
                              padding: const pw.EdgeInsets.only(bottom: 16),
                              child: pw.Column(
                                crossAxisAlignment: pw.CrossAxisAlignment.start,
                                children: [
                                  pw.Text(edu['school'] ?? '', style: pw.TextStyle(color: PdfColors.white, fontWeight: pw.FontWeight.bold, fontSize: 11)),
                                  pw.SizedBox(height: 3),
                                  pw.Text(edu['degree'] ?? '', style: pw.TextStyle(color: PdfColor.fromInt(0xFFCCCCCC), fontSize: 10)),
                                  pw.Text('${edu['start'] ?? ''} - ${edu['end'] ?? ''}', style: pw.TextStyle(color: PdfColor.fromInt(0xFFAAAAAA), fontSize: 9)),
                                ],
                              ),
                            )).toList(),
                            pw.SizedBox(height: 28),
                          ],
                          
                          // Certifications
                          if (certs.isNotEmpty) ...[
                            pw.Text('CERTIFICATIONS', style: pw.TextStyle(color: PdfColors.white, fontWeight: pw.FontWeight.bold, fontSize: 13)),
                            pw.SizedBox(height: 12),
                            ...certs.map((cert) => pw.Padding(
                              padding: const pw.EdgeInsets.only(bottom: 16),
                              child: pw.Column(
                                crossAxisAlignment: pw.CrossAxisAlignment.start,
                                children: [
                                  pw.Text(cert['name'] ?? cert['title'] ?? '', style: pw.TextStyle(color: PdfColors.white, fontWeight: pw.FontWeight.bold, fontSize: 11)),
                                  if ((cert['issuer']?.toString() ?? '').isNotEmpty)
                                    pw.Text(cert['issuer'].toString(), style: pw.TextStyle(color: PdfColor.fromInt(0xFFCCCCCC), fontSize: 10)),
                                  if ((cert['date']?.toString() ?? '').isNotEmpty || (cert['year']?.toString() ?? '').isNotEmpty)
                                    pw.Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '', style: pw.TextStyle(color: PdfColor.fromInt(0xFFAAAAAA), fontSize: 9)),
                                ],
                              ),
                            )),
                          ],
                        ],
                      ),
                    ),
                    
                    // Main content area
                    pw.Expanded(
                      child: pw.Padding(
                        padding: const pw.EdgeInsets.all(36),
                        child: pw.Column(
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: [
                            if (summary.toString().isNotEmpty) ...[
                              pw.Text('PROFILE', style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: darkBlue)),
                              pw.Container(height: 3, width: 60, color: darkBlue, margin: const pw.EdgeInsets.only(top: 4, bottom: 12)),
                              pw.Text(summary.toString(), style: const pw.TextStyle(fontSize: 11, height: 1.5)),
                              pw.SizedBox(height: 24),
                            ],
                            if (certs.isNotEmpty)
                              pw.Padding(
                                padding: const pw.EdgeInsets.only(bottom: 32),
                                child: pw.Column(
                                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                                  children: [
                                    pw.Row(
                                      children: [
                                        pw.Container(
                                          width: 4,
                                          height: 24,
                                          color: PdfColor.fromHex('00897B'),
                                        ),
                                        pw.SizedBox(width: 12),
                                        pw.Text('CERTIFICATIONS',
                                            style: pw.TextStyle(
                                                fontSize: 18,
                                                fontWeight: pw.FontWeight.bold,
                                                color: PdfColor.fromHex('00897B'))),
                                      ],
                                    ),
                                    pw.SizedBox(height: 16),
                                    ...certs.map((cert) => pw.Padding(
                                          padding: const pw.EdgeInsets.only(bottom: 16),
                                          child: pw.Column(
                                            crossAxisAlignment: pw.CrossAxisAlignment.start,
                                            children: [
                                              pw.Text(cert['name'] ?? cert['title'] ?? '',
                                                  style: const pw.TextStyle(
                                                      fontWeight: pw.FontWeight.bold,
                                                      fontSize: 15)),
                                              pw.SizedBox(height: 4),
                                              pw.Row(
                                                mainAxisAlignment:
                                                    pw.MainAxisAlignment.spaceBetween,
                                                children: [
                                                  if ((cert['issuer']?.toString() ?? '')
                                                      .isNotEmpty)
                                                    pw.Expanded(
                                                      child: pw.Text(cert['issuer'].toString(),
                                                          style: const pw.TextStyle(
                                                              fontStyle: pw.FontStyle.italic,
                                                              fontSize: 13)),
                                                    ),
                                                  if ((cert['date']?.toString() ?? '')
                                                          .isNotEmpty ||
                                                      (cert['year']?.toString() ?? '')
                                                          .isNotEmpty)
                                                    pw.Text(
                                                        cert['date']?.toString() ??
                                                            cert['year']?.toString() ??
                                                            '',
                                                        style: const pw.TextStyle(
                                                            color: PdfColors.grey, fontSize: 13)),
                                                ],
                                              ),
                                            ],
                                          ),
                                        )),
                                  ],
                                ),
                              ),
                            pw.SizedBox(height: 24), // Added to maintain spacing if certs are present
                            
                            if (experience.isNotEmpty) ...[
                              pw.Text('EXPERIENCE', style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold, color: darkBlue)),
                              pw.Container(height: 3, width: 60, color: darkBlue, margin: const pw.EdgeInsets.only(top: 4, bottom: 12)),
                              ...experience.map((exp) => pw.Padding(
                                padding: const pw.EdgeInsets.only(bottom: 18),
                                child: pw.Column(
                                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                                  children: [
                                    pw.Text(exp['title'] ?? '', style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold)),
                                    pw.Text('${exp['company'] ?? ''} | ${exp['start'] ?? ''} - ${exp['end'] ?? ''}', style: const pw.TextStyle(fontSize: 10, color: PdfColors.grey700)),
                                    pw.SizedBox(height: 6),
                                    if (exp['responsibilities'] != null && exp['responsibilities'].toString().isNotEmpty) ...[
                                      pw.Text(exp['responsibilities'].toString(), style: const pw.TextStyle(fontSize: 10, height: 1.4)),
                                      pw.SizedBox(height: 6),
                                    ],
                                    if (exp['achievements'] != null && exp['achievements'].toString().isNotEmpty) ...[
                                      pw.Text('Key Achievements:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 10)),
                                      pw.SizedBox(height: 3),
                                      pw.Text(exp['achievements'].toString(), style: const pw.TextStyle(fontSize: 10, height: 1.4)),
                                      pw.SizedBox(height: 6),
                                    ],
                                    if (exp['metrics'] != null && exp['metrics'].toString().isNotEmpty) ...[
                                      pw.Text('Metrics:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 10)),
                                      pw.SizedBox(height: 3),
                                      pw.Text(exp['metrics'].toString(), style: const pw.TextStyle(fontSize: 10, height: 1.4)),
                                    ],
                                  ],
                                ),
                              )).toList(),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
    
    return pdf;
  }



  // One-Page Template PDF Generator (Two-column compact layout - matches preview)
  Future<pw.Document> _generateOnePagePdf() async {
    final pdf = pw.Document();
    
    final contact = _resumeData?['contact'] ?? {};
    final firstName = contact['firstName'] ?? '';
    final lastName = contact['lastName'] ?? '';
    final email = contact['email'] ?? '';
    final phone = contact['phone'] ?? '';
    final location = contact['location'] ?? '';
    final summary = _resumeData?['summary'] ?? '';
    final experience = _resumeData?['experience'] as List? ?? [];
    final education = _resumeData?['education'] as List? ?? [];
    final skills = _resumeData?['skills'] ?? {};
    final technicalSkills = (skills['technical'] as List?) ?? [];
    final softSkills = (skills['soft'] as List?) ?? [];
    final languages = (skills['languages'] as List?) ?? [];
    final tools = (skills['tools'] as List?) ?? [];
    final certs = _resumeData?['certifications'] as List? ?? [];
    final allSkills = [...technicalSkills, ...softSkills, ...languages, ...tools].where((s) => s.toString().isNotEmpty).toList();
    
    pdf.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(32),
        build: (context) {
          return pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              // Header
              pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text('$firstName $lastName', style: pw.TextStyle(fontSize: 28, fontWeight: pw.FontWeight.bold)),
                      pw.Text('Software Developer', style: pw.TextStyle(fontSize: 14, color: PdfColors.grey600)),
                    ],
                  ),
                  pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.end,
                    children: [
                      pw.Text(email, style: const pw.TextStyle(fontSize: 10)),
                      pw.Text(phone, style: const pw.TextStyle(fontSize: 10)),
                      pw.Text(location, style: const pw.TextStyle(fontSize: 10)),
                    ],
                  ),
                ],
              ),
              pw.SizedBox(height: 16),
              pw.Divider(thickness: 1.5, color: PdfColors.grey800),
              pw.SizedBox(height: 16),
              
              // Two Column Layout
              pw.Row(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  // Left column: Profile and Experience
                  pw.Expanded(
                    flex: 3,
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        if (summary.toString().isNotEmpty) ...[
                          pw.Text('PROFILE', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
                          pw.SizedBox(height: 6),
                          pw.Text(summary.toString(), style: const pw.TextStyle(fontSize: 10, height: 1.4)),
                          pw.SizedBox(height: 16),
                        ],
                        
                        if (experience.isNotEmpty) ...[
                          pw.Text('EXPERIENCE', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
                          pw.SizedBox(height: 6),
                          ...experience.map((exp) => pw.Padding(
                            padding: const pw.EdgeInsets.only(bottom: 12),
                            child: pw.Column(
                              crossAxisAlignment: pw.CrossAxisAlignment.start,
                              children: [
                                pw.Text(exp['title'] ?? '', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
                                pw.Text('${exp['company'] ?? ''}', style: pw.TextStyle(fontSize: 10, color: PdfColors.grey700, fontStyle: pw.FontStyle.italic)),
                                pw.Text('${exp['start'] ?? ''} - ${exp['end'] ?? ''}', style: pw.TextStyle(fontSize: 9, color: PdfColors.grey600)),
                                if (exp['responsibilities'] != null && exp['responsibilities'].toString().isNotEmpty) ...[
                                  pw.SizedBox(height: 3),
                                  pw.Text(exp['responsibilities'].toString(), style: const pw.TextStyle(fontSize: 9, height: 1.3)),
                                ],
                                if (exp['achievements'] != null && exp['achievements'].toString().isNotEmpty) ...[
                                  pw.SizedBox(height: 3),
                                  pw.Text('Key Achievements:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 9)),
                                  pw.Text(exp['achievements'].toString(), style: const pw.TextStyle(fontSize: 9, height: 1.3)),
                                ],
                                if (exp['metrics'] != null && exp['metrics'].toString().isNotEmpty) ...[
                                  pw.SizedBox(height: 2),
                                  pw.Text('Metrics:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 9)),
                                  pw.Text(exp['metrics'].toString(), style: const pw.TextStyle(fontSize: 9, height: 1.3)),
                                ],
                              ],
                            ),
                          )).toList(),
                        ],
                      ],
                    ),
                  ),
                  
                  pw.SizedBox(width: 24),
                  
                  // Right column: Skills and Education
                  pw.Expanded(
                    flex: 2,
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        if (certs.isNotEmpty) ...[ 
                          pw.Text('CERTIFICATIONS', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
                          pw.Container(height: 2, width: 40, color: PdfColors.black, margin: const pw.EdgeInsets.only(top: 2, bottom: 6)),
                          ...certs.map((cert) => pw.Padding(
                            padding: const pw.EdgeInsets.only(bottom: 6),
                            child: pw.Row(
                              children: [
                                pw.Expanded(
                                  child: pw.Text(
                                    '${cert['name'] ?? cert['title'] ?? ''} - ${cert['issuer']?.toString() ?? ''}',
                                    style: const pw.TextStyle(fontSize: 9),
                                  ),
                                ),
                                if ((cert['date']?.toString() ?? '').isNotEmpty || 
                                    (cert['year']?.toString() ?? '').isNotEmpty)
                                  pw.Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '',
                                          style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700)),
                              ],
                            ),
                          )),
                          pw.SizedBox(height: 16),
                        ],
                        if (allSkills.isNotEmpty) ...[
                          pw.Text('SKILLS', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
                          pw.SizedBox(height: 6),
                          pw.Wrap(
                            spacing: 4,
                            runSpacing: 4,
                            children: allSkills.map((skill) => pw.Container(
                              padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                              decoration: pw.BoxDecoration(
                                border: pw.Border.all(color: PdfColors.grey400),
                                borderRadius: const pw.BorderRadius.all(pw.Radius.circular(3)),
                              ),
                              child: pw.Text(skill.toString(), style: const pw.TextStyle(fontSize: 8)),
                            )).toList(),
                          ),
                          pw.SizedBox(height: 16),
                        ],
                        
                        if (education.isNotEmpty) ...[
                          pw.Text('EDUCATION', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
                          pw.SizedBox(height: 6),
                          ...education.map((edu) => pw.Padding(
                            padding: const pw.EdgeInsets.only(bottom: 10),
                            child: pw.Column(
                              crossAxisAlignment: pw.CrossAxisAlignment.start,
                              children: [
                                pw.Text(edu['school'] ?? '', style: pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold)),
                                pw.Text(edu['degree'] ?? '', style: const pw.TextStyle(fontSize: 9)),
                                pw.Text('${edu['start'] ?? ''} - ${edu['end'] ?? ''}', style: pw.TextStyle(fontSize: 8, color: PdfColors.grey600)),
                              ],
                            ),
                          )).toList(),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ],
          );
        },
      ),
    );
    
    return pdf;
  }

  // Skill-Based Template PDF Generator (Skills-focused layout)
  Future<pw.Document> _generateSkillBasedPdf() async {
    final pdf = pw.Document();
    
    // Extract resume data
    final contact = _resumeData?['contact'] ?? {};
    final summary = _resumeData?['summary'] ?? '';
    final experience = _resumeData?['experience'] as List? ?? [];
    final education = _resumeData?['education'] as List? ?? [];
    final skills = _resumeData?['skills'] ?? {};
    final technicalSkills = (skills['technical'] as List?) ?? [];
    final softSkills = (skills['soft'] as List?) ?? [];
    final languages = (skills['languages'] as List?) ?? [];
    final tools = (skills['tools'] as List?) ?? [];
    final certs = _resumeData?['certifications'] as List? ?? [];
    
    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(28),
        footer: (context) => pw.Container(
          alignment: pw.Alignment.center,
          margin: const pw.EdgeInsets.only(top: 10),
          child: pw.Text(
            'Page ${context.pageNumber} of ${context.pagesCount}',
            style: pw.TextStyle(fontSize: 9, color: PdfColors.grey600),
          ),
        ),
        build: (context) {
          return [
            // Header
            pw.Center(
              child: pw.Text(
                '${contact['firstName'] ?? ''} ${contact['lastName'] ?? ''}',
                style: pw.TextStyle(fontSize: 22, fontWeight: pw.FontWeight.bold),
              ),
            ),
            pw.SizedBox(height: 6),
            pw.Center(
              child: pw.Text(
                '${contact['email'] ?? ''} | ${contact['phone'] ?? ''} | ${contact['location'] ?? ''}',
                style: const pw.TextStyle(fontSize: 9),
              ),
            ),
            pw.SizedBox(height: 16),
            
            // Summary
            if (summary.toString().isNotEmpty) ...[
              pw.Text(summary.toString(), textAlign: pw.TextAlign.center, style: const pw.TextStyle(fontSize: 10)),
              pw.SizedBox(height: 16),
            ],
            
            // Skills sections (prominently featured)
            pw.Text('CORE COMPETENCIES', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
            pw.Divider(thickness: 2),
            pw.SizedBox(height: 8),
            
            if (technicalSkills.isNotEmpty) ...[
              pw.Text('Technical Skills', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
              pw.SizedBox(height: 4),
              pw.Wrap(
                spacing: 8,
                runSpacing: 4,
                children: technicalSkills.map((skill) => pw.Container(
                  padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(color: PdfColors.grey600),
                    borderRadius: const pw.BorderRadius.all(pw.Radius.circular(3)),
                  ),
                  child: pw.Text(skill.toString(), style: const pw.TextStyle(fontSize: 9)),
                )).toList(),
              ),
              pw.SizedBox(height: 12),
            ],
            
            if (softSkills.isNotEmpty) ...[
              pw.Text('Soft Skills', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
              pw.SizedBox(height: 4),
              pw.Wrap(
                spacing: 8,
                runSpacing: 4,
                children: softSkills.map((skill) => pw.Container(
                  padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(color: PdfColors.grey600),
                    borderRadius: const pw.BorderRadius.all(pw.Radius.circular(3)),
                  ),
                  child: pw.Text(skill.toString(), style: const pw.TextStyle(fontSize: 9)),
                )).toList(),
              ),
              pw.SizedBox(height: 12),
            ],
            
            if (languages.isNotEmpty) ...[
              pw.Text('Languages', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
              pw.SizedBox(height: 4),
              pw.Wrap(
                spacing: 8,
                runSpacing: 4,
                children: languages.map((lang) => pw.Container(
                  padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(color: PdfColors.grey600),
                    borderRadius: const pw.BorderRadius.all(pw.Radius.circular(3)),
                  ),
                  child: pw.Text(lang.toString(), style: const pw.TextStyle(fontSize: 9)),
                )).toList(),
              ),
            ],
            pw.SizedBox(height: 24),
            
            // Certifications
            if (certs.isNotEmpty) ...[
              pw.Text('CERTIFICATIONS',
                      style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
              pw.Divider(thickness: 2),
              pw.SizedBox(height: 8),
              ...certs.map((cert) => pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 12),
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(cert['name'] ?? cert['title'] ?? '',
                            style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 11)),
                    pw.Row(
                      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                      children: [
                        if ((cert['issuer']?.toString() ?? '').isNotEmpty)
                          pw.Expanded(child: pw.Text(cert['issuer'].toString(),
                                  style: const pw.TextStyle(fontStyle: pw.FontStyle.italic, fontSize: 10))),
                        if ((cert['date']?.toString() ?? '').isNotEmpty || 
                            (cert['year']?.toString() ?? '').isNotEmpty)
                          pw.Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '',
                                  style: const pw.TextStyle(color: PdfColors.grey700, fontSize: 10)),
                      ],
                    ),
                  ],
                ),
              )).toList(),
              pw.SizedBox(height: 12),
            ],
            
            // Experience
            if (experience.isNotEmpty) ...[
              pw.Text('PROFESSIONAL EXPERIENCE', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
              pw.Divider(thickness: 2),
              pw.SizedBox(height: 8),
              ...experience.map((exp) => pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 14),
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(exp['title'] ?? '', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
                    pw.Text('${exp['company']} | ${exp['start']} - ${exp['end']}', style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700)),
                    if (exp['responsibilities'] != null && exp['responsibilities'].toString().isNotEmpty)
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(top: 4),
                        child: pw.Text(exp['responsibilities'], style: const pw.TextStyle(fontSize: 9)),
                      ),
                    if (exp['achievements'] != null && exp['achievements'].toString().isNotEmpty) ...[
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(top: 6),
                        child: pw.Text('Key Achievements:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 9)),
                      ),
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(top: 2),
                        child: pw.Text(exp['achievements'], style: const pw.TextStyle(fontSize: 9)),
                      ),
                    ],
                    if (exp['metrics'] != null && exp['metrics'].toString().isNotEmpty) ...[
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(top: 6),
                        child: pw.Text('Metrics:', style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 9)),
                      ),
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(top: 2),
                        child: pw.Text(exp['metrics'], style: const pw.TextStyle(fontSize: 9)),
                      ),
                    ],
                  ],
                ),
              )).toList(),
              pw.SizedBox(height: 12),
            ],
            
            // Education
            if (education.isNotEmpty) ...[
              pw.Text('EDUCATION', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
              pw.Divider(thickness: 2),
              pw.SizedBox(height: 8),
              ...education.map((edu) => pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 8),
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text('${edu['degree']} in ${edu['field']}', style: pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold)),
                    pw.Text('${edu['school']} | ${edu['start']} - ${edu['end']}', style: const pw.TextStyle(fontSize: 9)),
                  ],
                ),
              )).toList(),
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

  void _showAuditorPanel() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => ResumeAuditorPanel(
        resumeId: widget.resumeId,
        onApplied: () {
          // Refresh resume data after optimization
          _fetchData();
        },
      ),
    );
  }

  void _showCoverLetterSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => CoverLetterBottomSheet(
        resumeId: widget.resumeId,
        resumeData: _resumeData,
      ),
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
            icon: const Icon(Icons.share),
            tooltip: 'Share',
            onPressed: _shareResume,
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Regenerate Resume',
            onPressed: _busy ? null : _regenerateResume,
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
                      minScale: 0.3,
                      maxScale: 4.0,
                      boundaryMargin: const EdgeInsets.all(double.infinity),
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
              icon: Icons.analytics_outlined,
              label: 'AI Auditor',
              onTap: _showAuditorPanel,
              isPrimary: true,
            ),
            _BottomBarButton(
              icon: Icons.download,
              label: 'Export',
              onTap: _handleExport,
            ),
            _BottomBarButton(
              icon: Icons.description,
              label: 'Cover Letter',
              onTap: _showCoverLetterSheet,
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
    final tools = _getTools(data['skills']);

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
          if (_getList(data['certifications']).isNotEmpty) ...[
            _SectionHeader(title: 'Certifications'),
            ..._getList(data['certifications']).map((cert) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(cert['name'] ?? cert['title'] ?? '',
                             style: const TextStyle(fontWeight: FontWeight.bold)),
                        if ((cert['issuer']?.toString() ?? '').isNotEmpty)
                          Text(cert['issuer'].toString()),
                      ],
                    ),
                  ),
                  if ((cert['date']?.toString() ?? '').isNotEmpty || 
                      (cert['year']?.toString() ?? '').isNotEmpty)
                    Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '',
                         style: const TextStyle(color: Colors.grey)),
                ],
              ),
            )),
            const SizedBox(height: 16),
          ],
          if (skills.isNotEmpty) ...[
            _SectionHeader(title: 'Skills'),
            Text(skills.join(' • '), style: const TextStyle(height: 1.5)),
            if (tools.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text('Tools: ${tools.join(' • ')}', 
                   style: const TextStyle(height: 1.5, fontStyle: FontStyle.italic)),
            ],
          ],
        ],
      ),
    );
  }
}

// Helper function to extract tools from skills
List<String> _getTools(dynamic skillsData) {
  if (skillsData is Map && skillsData['tools'] is List) {
    return (skillsData['tools'] as List)
        .map((e) => e.toString())
        .where((e) => e.isNotEmpty)
        .toList();
  }
  return [];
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
    final tools = _getTools(data['skills']);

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
                const SizedBox(height: 28),
                if (tools.isNotEmpty)
                  _ModernSidebarSection(title: 'Tools', children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: tools
                          .map((s) => Chip(
                                label: Text(s,
                                    style: const TextStyle(
                                        fontSize: 11,
                                        color: Color(0xFF2C3E50))),
                                backgroundColor: Colors.white70,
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
                        )),
                  ]),
                if (_getList(data['certifications']).isNotEmpty)
                  _ModernSidebarSection(title: 'Certifications', children: [
                    ..._getList(data['certifications']).map((cert) => Padding(
                          padding: const EdgeInsets.only(bottom: 16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(cert['name'] ?? cert['title'] ?? '',
                                  style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,
                                      fontSize: 14)),
                              if ((cert['issuer']?.toString() ?? '').isNotEmpty)
                                Text(cert['issuer'].toString(),
                                    style: const TextStyle(
                                        color: Colors.white70, fontSize: 13)),
                              if ((cert['date']?.toString() ?? '').isNotEmpty || 
                                  (cert['year']?.toString() ?? '').isNotEmpty)
                                Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '',
                                    style: const TextStyle(
                                        color: Colors.white54, fontSize: 12)),
                            ],
                          ),
                        )),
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
                              if (e['responsibilities'] != null && e['responsibilities'].toString().isNotEmpty)
                                Text(
                                    e['responsibilities'] ??
                                        e['description'] ??
                                        '',
                                    style: const TextStyle(
                                        height: 1.5,
                                        fontSize: 14,
                                        color: Colors.black87)),
                              if (e['achievements'] != null && e['achievements'].toString().isNotEmpty) ...[
                                const SizedBox(height: 8),
                                const Text(
                                  'Key Achievements:',
                                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF2C3E50)),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  e['achievements'].toString(),
                                  style: const TextStyle(height: 1.5, fontSize: 14, color: Colors.black87),
                                ),
                              ],
                              if (e['metrics'] != null && e['metrics'].toString().isNotEmpty) ...[
                                const SizedBox(height: 8),
                                const Text(
                                  'Metrics:',
                                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF2C3E50)),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  e['metrics'].toString(),
                                  style: const TextStyle(height: 1.5, fontSize: 14, color: Colors.black87),
                                ),
                              ],
                            ],
                          ),
                        )),
                  ],
                  const SizedBox(height: 32),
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
    final tools = _getTools(data['skills']);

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
                                if (e['responsibilities'] != null && e['responsibilities'].toString().isNotEmpty)
                                  Text(
                                      e['responsibilities'] ??
                                          e['description'] ??
                                          '',
                                      style: const TextStyle(
                                          fontSize: 13, height: 1.4)),
                                if (e['achievements'] != null && e['achievements'].toString().isNotEmpty) ...[
                                  const SizedBox(height: 6),
                                  const Text(
                                    'Key Achievements:',
                                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    e['achievements'].toString(),
                                    style: const TextStyle(fontSize: 12, height: 1.4),
                                  ),
                                ],
                                if (e['metrics'] != null && e['metrics'].toString().isNotEmpty) ...[
                                  const SizedBox(height: 6),
                                  const Text(
                                    'Metrics:',
                                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    e['metrics'].toString(),
                                    style: const TextStyle(fontSize: 12, height: 1.4),
                                  ),
                                ],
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
                    if (_getList(data['certifications']).isNotEmpty) ...[
                      _CompactSectionHeader(title: 'Certifications'),
                      ..._getList(data['certifications']).map((cert) => Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${cert['name'] ?? cert['title'] ?? ''} - ${cert['issuer']?.toString() ?? ''}',
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                ),
                                if ((cert['date']?.toString() ?? '').isNotEmpty || 
                                    (cert['year']?.toString() ?? '').isNotEmpty)
                                  Text(cert['date']?.toString() ?? cert['year']?.toString() ?? '',
                                       style: TextStyle(fontSize: 11, color: Colors.grey[600])),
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
    final tools = _getTools(data['skills']);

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
            if (tools.isNotEmpty) ...[
              const SizedBox(height: 12),
              const Text('Tools', 
                  style: TextStyle(fontSize: 12, fontStyle: FontStyle.italic)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 12,
                runSpacing: 12,
                children: tools
                    .map((s) => Chip(
                          label: Text(s,
                              style: const TextStyle(color: Colors.white, fontSize: 12)),
                          backgroundColor: Colors.teal.shade300,
                        ))
                    .toList(),
              ),
            ],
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
                      if (e['responsibilities'] != null && e['responsibilities'].toString().isNotEmpty)
                        Text(e['responsibilities'] ?? e['description'] ?? '',
                            style: const TextStyle(height: 1.5)),
                      if (e['achievements'] != null && e['achievements'].toString().isNotEmpty) ...[
                        const SizedBox(height: 8),
                        const Text(
                          'Key Achievements:',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          e['achievements'].toString(),
                          style: const TextStyle(height: 1.5),
                        ),
                      ],
                      if (e['metrics'] != null && e['metrics'].toString().isNotEmpty) ...[
                        const SizedBox(height: 8),
                        const Text(
                          'Metrics:',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          e['metrics'].toString(),
                          style: const TextStyle(height: 1.5),
                        ),
                      ],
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
    final achievements = data['achievements'] ?? '';
    final metrics = data['metrics'] ?? '';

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
          if (desc.toString().isNotEmpty) ...[
            Text(desc.toString(), style: const TextStyle(height: 1.4)),
            const SizedBox(height: 8),
          ],
          if (achievements.toString().isNotEmpty) ...[
            Text('Key Achievements:', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
            const SizedBox(height: 4),
            Text(achievements.toString(), style: const TextStyle(height: 1.4, color: Colors.black87)),
            const SizedBox(height: 8),
          ],
          if (metrics.toString().isNotEmpty) ...[
            Text('Metrics:', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
            const SizedBox(height: 4),
            Text(metrics.toString(), style: const TextStyle(height: 1.4, color: Colors.black87)),
          ],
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

