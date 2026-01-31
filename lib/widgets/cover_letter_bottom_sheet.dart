import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:path_provider/path_provider.dart';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../utils/constants.dart';

class CoverLetterBottomSheet extends StatefulWidget {
  final String resumeId;
  final Map<String, dynamic>? resumeData;

  const CoverLetterBottomSheet({
    super.key,
    required this.resumeId,
    this.resumeData,
  });

  @override
  State<CoverLetterBottomSheet> createState() => _CoverLetterBottomSheetState();
}

class _CoverLetterBottomSheetState extends State<CoverLetterBottomSheet> {
  final _db = FirebaseFirestore.instance;
  
  // Job details
  final _jobTitleController = TextEditingController();
  final _companyController = TextEditingController();
  final _industryController = TextEditingController();
  final _jobDescriptionController = TextEditingController();
  
  // Company address
  final _companyAddressController = TextEditingController();
  final _companyCityController = TextEditingController();
  final _companyStateController = TextEditingController();
  final _companyZipController = TextEditingController();
  
  // Candidate info (auto-filled)
  final _candidateNameController = TextEditingController();
  final _candidateAddressController = TextEditingController();
  final _candidateCityController = TextEditingController();
  final _candidatePhoneController = TextEditingController();
  final _candidateEmailController = TextEditingController();
  
  final _coverLetterController = TextEditingController();

  String _selectedTone = 'professional';
  bool _loading = false;
  bool _generated = false;
  bool _regenerating = false;

  @override
  void initState() {
    super.initState();
    _loadCachedLetter();
  }

  Future<void> _loadCachedLetter() async {
    // First, prefill from resume data
    _prefillFromResume();
    
    // Then, load any cached cover letter data
    try {
      final doc = await _db
          .collection('resumes')
          .doc(widget.resumeId)
          .collection('coverLetters')
          .doc('latest')
          .get();

      if (doc.exists && mounted) {
        final data = doc.data()!;
        
        setState(() {
          // Only override if we have cached data
          if (data['jobTitle'] != null) {
            _jobTitleController.text = data['jobTitle'] ?? '';
          }
          if (data['company'] != null) {
            _companyController.text = data['company'] ?? '';
          }
          if (data['industry'] != null) {
            _industryController.text = data['industry'] ?? '';
          }
          if (data['jobDescription'] != null) {
            _jobDescriptionController.text = data['jobDescription'] ?? '';
          }
          if (data['companyAddress'] != null) {
            _companyAddressController.text = data['companyAddress'] ?? '';
          }
          if (data['companyCity'] != null) {
            _companyCityController.text = data['companyCity'] ?? '';
          }
          if (data['companyState'] != null) {
            _companyStateController.text = data['companyState'] ?? '';
          }
          if (data['companyZip'] != null) {
            _companyZipController.text = data['companyZip'] ?? '';
          }
          if (data['tone'] != null) {
            _selectedTone = data['tone'] ?? 'professional';
          }
          if (data['generatedLetter'] != null && data['generatedLetter'].toString().isNotEmpty) {
            _coverLetterController.text = data['generatedLetter'] ?? '';
            _generated = true;
          }
        });
      }
    } catch (e) {
      debugPrint('Error loading cached cover letter: $e');
    }
  }

  void _prefillFromResume() {
    if (widget.resumeData != null) {
      final data = widget.resumeData!;
      
      // Candidate info from contact
      final contact = data['contact'];
      if (contact is Map<String, dynamic>) {
        final firstName = contact['firstName'] ?? '';
        final lastName = contact['lastName'] ?? '';
        _candidateNameController.text = '$firstName $lastName'.trim();
        _candidateAddressController.text = contact['location'] ?? '';
        _candidatePhoneController.text = contact['phone'] ?? '';
        _candidateEmailController.text = contact['email'] ?? '';
      }
      
      // Job details from target
      final target = data['target'];
      if (target is Map<String, dynamic>) {
        // Job title
        final titles = target['titles'];
        if (titles is List && titles.isNotEmpty) {
          _jobTitleController.text = titles[0].toString();
        }
        
        // Company name from target
        final company = target['company'];
        if (company is String && company.isNotEmpty) {
          _companyController.text = company;
        }
        
        // Industry keywords
        final industryKeywords = target['industryKeywords'];
        if (industryKeywords is List && industryKeywords.isNotEmpty) {
          _industryController.text = industryKeywords.join(', ');
        }
        
        // Prefer job description over requirements
        final jobDescription = target['jobDescription'];
        if (jobDescription is String && jobDescription.isNotEmpty) {
          _jobDescriptionController.text = jobDescription;
        } else {
          final requirements = target['requirements'];
          if (requirements is String && requirements.isNotEmpty) {
            _jobDescriptionController.text = requirements;
          }
        }
      }
    }
  }

  @override
  void dispose() {
    _jobTitleController.dispose();
    _companyController.dispose();
    _industryController.dispose();
    _jobDescriptionController.dispose();
    _companyAddressController.dispose();
    _companyCityController.dispose();
    _companyStateController.dispose();
    _companyZipController.dispose();
    _candidateNameController.dispose();
    _candidateAddressController.dispose();
    _candidateCityController.dispose();
    _candidatePhoneController.dispose();
    _candidateEmailController.dispose();
    _coverLetterController.dispose();
    super.dispose();
  }

  Future<void> _generateCoverLetter() async {
    if (_jobTitleController.text.trim().isEmpty ||
        _companyController.text.trim().isEmpty) {
      _showSnackBar(
        'Please enter job title and company',
        backgroundColor: Colors.orange,
      );
      return;
    }

    setState(() => _loading = true);

    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.generateCoverLetterEndpoint,
      );

      final response = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'resumeId': widget.resumeId,
          'jobTitle': _jobTitleController.text.trim(),
          'company': _companyController.text.trim(),
          'industry': _industryController.text.trim(),
          'jobDescription': _jobDescriptionController.text.trim(),
          'tone': _selectedTone,
          'companyAddress': {
            'street': _companyAddressController.text.trim(),
            'city': _companyCityController.text.trim(),
            'state': _companyStateController.text.trim(),
            'zip': _companyZipController.text.trim(),
          },
          'candidateInfo': {
            'name': _candidateNameController.text.trim(),
            'address': _candidateAddressController.text.trim(),
            'city': _candidateCityController.text.trim(),
            'phone': _candidatePhoneController.text.trim(),
            'email': _candidateEmailController.text.trim(),
          },
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        
        // Format the cover letter with proper structure
        final formattedLetter = _formatCoverLetter(
          data['fullText'] ?? '',
          data['generatedAt'] ?? DateTime.now().toIso8601String(),
        );
        
        setState(() {
          _coverLetterController.text = formattedLetter;
          _generated = true;
        });
        
        // Save to Firestore for future sessions
        await _saveCoverLetterToFirestore(formattedLetter);
      } else {
        throw Exception('Server returned: ${response.statusCode}');
      }
    } catch (e) {
      debugPrint('Error generating cover letter: $e');
      if (mounted) {
        _showSnackBar(
          '❌ Failed to generate: ${e.toString().contains('SocketException') ? 'Network error' : e.toString()}',
          backgroundColor: Colors.red,
          duration: const Duration(seconds: 4),
        );
      }
    } finally {
      if (mounted) setState(() {
        _loading = false;
        _regenerating = false;
      });
    }
  }

  String _formatCoverLetter(String content, String generatedAt) {
    final date = DateFormat('MMMM d, yyyy').format(DateTime.now());
    final candidateName = _candidateNameController.text.trim();
    final candidateAddress = _candidateAddressController.text.trim();
    final candidateCity = _candidateCityController.text.trim();
    final candidatePhone = _candidatePhoneController.text.trim();
    final candidateEmail = _candidateEmailController.text.trim();
    
    final companyName = _companyController.text.trim();
    final companyAddress = _companyAddressController.text.trim();
    final companyCity = _companyCityController.text.trim();
    final companyState = _companyStateController.text.trim();
    final companyZip = _companyZipController.text.trim();
    
    final buffer = StringBuffer();
    
    // Candidate info (only if data exists)
    if (candidateName.isNotEmpty) {
      buffer.writeln(candidateName);
    }
    if (candidateAddress.isNotEmpty) {
      buffer.writeln(candidateAddress);
    }
    if (candidateCity.isNotEmpty) {
      buffer.writeln(candidateCity);
    }
    if (candidatePhone.isNotEmpty) {
      buffer.writeln(candidatePhone);
    }
    if (candidateEmail.isNotEmpty) {
      buffer.writeln(candidateEmail);
    }
    
    if (candidateName.isNotEmpty || candidateAddress.isNotEmpty) {
      buffer.writeln();
    }
    
    buffer.writeln(date);
    buffer.writeln();
    
    // Company info (only if data exists)
    if (companyAddress.isNotEmpty || companyCity.isNotEmpty) {
      buffer.writeln('Hiring Manager');
      if (companyName.isNotEmpty) {
        buffer.writeln(companyName);
      }
      if (companyAddress.isNotEmpty) {
        buffer.writeln(companyAddress);
      }
      if (companyCity.isNotEmpty || companyState.isNotEmpty) {
        final cityStateZip = [companyCity, companyState, companyZip]
            .where((s) => s.isNotEmpty)
            .join(' ')
            .trim();
        if (cityStateZip.isNotEmpty) {
          buffer.writeln(cityStateZip);
        }
      }
      buffer.writeln();
    }
    
    // Letter content (clean up placeholders, signatures, AND duplicate names)
    String cleanContent = content
        .replaceAll('[Your Name]', '')
        .replaceAll('[Your Address]', '')
        .replaceAll('[City, State, Zip]', '')
        .replaceAll('[Email Address]', '')
        .replaceAll('[Phone Number]', '')
        .replaceAll('[Date]', '')
        .replaceAll('[Company Address]', '')
        .replaceAll('[Company Name]', '')
        .replaceAll('[Hiring Manager]', '')
        // Remove AI-generated signatures to prevent duplicates
        .replaceAll(RegExp(r'Warm regards,?\s*', caseSensitive: false), '')
        .replaceAll(RegExp(r'Best regards,?\s*', caseSensitive: false), '')
        .replaceAll(RegExp(r'Sincerely,?\s*', caseSensitive: false), '')
        .replaceAll(RegExp(r'Regards,?\s*', caseSensitive: false), '')
        .replaceAll(RegExp(r'\n{3,}'), '\n\n'); // Remove extra blank lines
    
    // Remove candidate name from end if AI added it
    if (candidateName.isNotEmpty) {
      cleanContent = cleanContent.replaceAll(
        RegExp(r'\s*' + RegExp.escape(candidateName) + r'\s*$', caseSensitive: false),
        '',
      );
    }
    
    buffer.writeln(cleanContent.trim());
    buffer.writeln();
    buffer.writeln();
    
    // Add our formatted closing with candidate name
    buffer.writeln('Warm regards,');
    buffer.writeln();
    if (candidateName.isNotEmpty) {
      buffer.writeln(candidateName);
    }
    
    return buffer.toString();
  }

  Future<void> _saveCoverLetterToFirestore(String generatedLetter) async {
    try {
      await _db
          .collection('resumes')
          .doc(widget.resumeId)
          .collection('coverLetters')
          .doc('latest')
          .set({
        'jobTitle': _jobTitleController.text.trim(),
        'company': _companyController.text.trim(),
        'industry': _industryController.text.trim(),
        'jobDescription': _jobDescriptionController.text.trim(),
        'companyAddress': _companyAddressController.text.trim(),
        'companyCity': _companyCityController.text.trim(),
        'companyState': _companyStateController.text.trim(),
        'companyZip': _companyZipController.text.trim(),
        'tone': _selectedTone,
        'generatedLetter': generatedLetter,
        'lastGenerated': FieldValue.serverTimestamp(),
      });
      
      debugPrint('Cover letter saved to Firestore');
    } catch (e) {
      debugPrint('Error saving cover letter: $e');
    }
  }

  void _copyCoverLetter() {
    Clipboard.setData(ClipboardData(text: _coverLetterController.text));
    if (mounted) {
      _showSnackBar(
        '✅ Cover letter copied to clipboard!',
        backgroundColor: Colors.green,
      );
    }
  }

  Future<void> _exportCoverLetterAsPdf() async {
    if (_coverLetterController.text.isEmpty) {
      _showSnackBar(
        'No cover letter to export',
        backgroundColor: Colors.orange,
      );
      return;
    }

    try {
      final pdf = pw.Document();
      final text = _coverLetterController.text;

      pdf.addPage(
        pw.Page(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(40),
          build: (pw.Context context) {
            return pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  text,
                  style: pw.TextStyle(
                    fontSize: 11,
                    lineSpacing: 1.5,
                  ),
                ),
              ],
            );
          },
        ),
      );

      final bytes = await pdf.save();
      
      // Save to downloads (Android-specific path)
      Directory? directory;
      if (Platform.isAndroid) {
        directory = Directory('/storage/emulated/0/Download');
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }

      if (directory == null) {
        throw Exception('Could not access storage directory');
      }

      final timestamp = DateFormat('yyyyMMdd_HHmmss').format(DateTime.now());
      final companyName = _companyController.text.trim().replaceAll(' ', '_');
      final fileName = companyName.isNotEmpty 
          ? 'CoverLetter_${companyName}_$timestamp.pdf'
          : 'CoverLetter_$timestamp.pdf';
      final file = File('${directory.path}/$fileName');
      
      await file.writeAsBytes(bytes);

      if (mounted) {
        _showSnackBar(
          '✅ Saved to Downloads/$fileName',
          backgroundColor: Colors.green,
          duration: const Duration(seconds: 3),
        );
      }
    } catch (e) {
      debugPrint('Error exporting PDF: $e');
      if (mounted) {
        _showSnackBar(
          '❌ Export failed: ${e.toString().contains('permission') ? 'Storage permission denied' : 'Error saving file'}',
          backgroundColor: Colors.red,
        );
      }
    }
  }

  /// Show snackbar above the bottom sheet
  void _showSnackBar(String message, {Color? backgroundColor, Duration? duration}) {
    // Close any existing snackbar first
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    
    // Use overlay to show above bottom sheet
    final overlay = Overlay.of(context);
    late OverlayEntry overlayEntry;
    
    overlayEntry = OverlayEntry(
      builder: (context) => Positioned(
        top: MediaQuery.of(context).padding.top + 16,
        left: 16,
        right: 16,
        child: Material(
          elevation: 6,
          borderRadius: BorderRadius.circular(8),
          color: backgroundColor ?? Colors.black87,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    message,
                    style: const TextStyle(color: Colors.white, fontSize: 14),
                  ),
                ),
                GestureDetector(
                  onTap: () => overlayEntry.remove(),
                  child: const Icon(Icons.close, color: Colors.white70, size: 18),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    
    overlay.insert(overlayEntry);
    
    // Auto-remove after duration
    Future.delayed(duration ?? const Duration(seconds: 3), () {
      if (overlayEntry.mounted) {
        overlayEntry.remove();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      height: MediaQuery.of(context).size.height * 0.9,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        children: [
          // Handle bar
          Container(
            margin: const EdgeInsets.symmetric(vertical: 12),
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey[300],
              borderRadius: BorderRadius.circular(2),
            ),
          ),

          // Title
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
            child: Row(
              children: [
                Icon(
                  Icons.description,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(width: 12),
                Text(
                  'Cover Letter Generator',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
              ],
            ),
          ),

          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Candidate Info Section
                  _buildSectionHeader('Your Information', Icons.person),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _candidateNameController,
                    decoration: const InputDecoration(
                      labelText: 'Full Name',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _candidateAddressController,
                          decoration: const InputDecoration(
                            labelText: 'Address',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: _candidateCityController,
                          decoration: const InputDecoration(
                            labelText: 'City, State, Zip',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),

                  // Job Details Section
                  _buildSectionHeader('Job Details', Icons.work),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _jobTitleController,
                    decoration: const InputDecoration(
                      labelText: 'Job Title *',
                      hintText: 'e.g., Frontend Engineer',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _companyController,
                    decoration: const InputDecoration(
                      labelText: 'Company Name *',
                      hintText: 'e.g., Google',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _industryController,
                    decoration: const InputDecoration(
                      labelText: 'Industry (Optional)',
                      hintText: 'e.g., Technology, Finance',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 24),

                  // Company Address Section
                  _buildSectionHeader('Company Address (Optional)', Icons.location_on),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _companyAddressController,
                    decoration: const InputDecoration(
                      labelText: 'Street Address',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: TextField(
                          controller: _companyCityController,
                          decoration: const InputDecoration(
                            labelText: 'City',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: _companyStateController,
                          decoration: const InputDecoration(
                            labelText: 'State',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: _companyZipController,
                          decoration: const InputDecoration(
                            labelText: 'Zip',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),

                  // Job Description
                  _buildSectionHeader('Job Description', Icons.description_outlined),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _jobDescriptionController,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      hintText: 'Paste job description for better results...',
                      border: OutlineInputBorder(),
                      alignLabelWithHint: true,
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Tone Selection
                  Text(
                    'Tone',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      _buildToneChip('Formal', 'formal'),
                      const SizedBox(width: 8),
                      _buildToneChip('Professional', 'professional'),
                      const SizedBox(width: 8),
                      _buildToneChip('Casual', 'casual'),
                    ],
                  ),
                  const SizedBox(height: 24),

                  // Generate Button
                  if (!_generated)
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: _loading ? null : _generateCoverLetter,
                        icon: _loading
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.auto_awesome),
                        label: Text(_loading
                            ? 'Generating...'
                            : 'Generate Cover Letter'),
                        style: FilledButton.styleFrom(
                          padding: const EdgeInsets.all(16),
                        ),
                      ),
                    ),

                  // Generated Cover Letter
                  if (_generated) ...[
                    const Divider(height: 32),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Generated Cover Letter',
                          style:
                              Theme.of(context).textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.bold,
                                  ),
                        ),
                        TextButton.icon(
                          onPressed: _regenerating ? null : () async {
                            setState(() => _regenerating = true);
                            await _generateCoverLetter();
                          },
                          icon: _regenerating
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(Icons.restart_alt, size: 18),
                          label: Text(_regenerating ? 'Regenerating...' : 'New'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _coverLetterController,
                      maxLines: 20,
                      decoration: const InputDecoration(
                        border: OutlineInputBorder(),
                        hintText: 'Edit your cover letter...',
                      ),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _copyCoverLetter,
                            icon: const Icon(Icons.copy),
                            label: const Text('Copy'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: _exportCoverLetterAsPdf,
                            icon: const Icon(Icons.picture_as_pdf),
                            label: const Text('Export PDF'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 20, color: Theme.of(context).colorScheme.primary),
        const SizedBox(width: 8),
        Text(
          title,
          style: Theme.of(context).textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.primary,
              ),
        ),
      ],
    );
  }

  Widget _buildToneChip(String label, String value) {
    final isSelected = _selectedTone == value;
    return ChoiceChip(
      label: Text(label),
      selected: isSelected,
      onSelected: (selected) {
        if (selected) {
          setState(() => _selectedTone = value);
        }
      },
    );
  }
}
