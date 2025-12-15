import 'package:flutter/material.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'dart:typed_data';
import 'manage_questions_view.dart';

class ExamPrepDashboard extends StatefulWidget {
  const ExamPrepDashboard({super.key});

  @override
  State<ExamPrepDashboard> createState() => _ExamPrepDashboardState();
}

class _ExamPrepDashboardState extends State<ExamPrepDashboard> with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          color: Colors.white,
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Text(
                'Exam Prep Management',
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
              ),
              const Spacer(),
              TabBar(
                controller: _tabController,
                isScrollable: true,
                tabs: const [
                  Tab(text: 'Bulk Upload (PDF)'),
                  Tab(text: 'Manage Questions'),
                ],
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: TabBarView(
            controller: _tabController,
            children: const [
              BulkUploadView(),
              ManageQuestionsView(),
            ],
          ),
        ),
      ],
    );
  }
}

class BulkUploadView extends StatefulWidget {
  const BulkUploadView({super.key});

  @override
  State<BulkUploadView> createState() => _BulkUploadViewState();
}

class _BulkUploadViewState extends State<BulkUploadView> {
  String? _selectedExamType;
  String? _selectedSubject;
  PlatformFile? _selectedFile;
  bool _uploading = false;
  String? _statusMessage;

  // Hardcoded for MVP, should be fetched from Firestore
  final List<String> _examTypes = ['JAMB', 'WAEC', 'NECO', 'POST-UTME'];
  final List<String> _subjects = [
    'Mathematics', 'English', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Government'
  ];

  Future<void> _pickFile() async {
    FilePickerResult? result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf'],
    );

    if (result != null) {
      setState(() {
        _selectedFile = result.files.first;
        _statusMessage = null;
      });
    }
  }

  Future<void> _uploadAndProcess() async {
    if (_selectedFile == null || _selectedExamType == null || _selectedSubject == null) return;

    setState(() {
      _uploading = true;
      _statusMessage = 'Uploading PDF...';
    });

    try {
      // 1. Upload to Firebase Storage
      final storageRef = FirebaseStorage.instance
          .ref()
          .child('exam_uploads/${DateTime.now().millisecondsSinceEpoch}_${_selectedFile!.name}');
      
      // Handle bytes for web/desktop
      if (_selectedFile!.bytes != null) {
        await storageRef.putData(_selectedFile!.bytes!);
      } else {
        throw Exception('File bytes not found. Ensure you are picking files correctly on Desktop.');
      }

      final downloadUrl = await storageRef.getDownloadURL();

      setState(() => _statusMessage = 'Processing with AI (this may take a minute)...');

      // 2. Call Cloud Function
      final result = await FirebaseFunctions.instance.httpsCallable('ingestExamPdf').call({
        'file_url': downloadUrl,
        'exam_type': _selectedExamType,
        'subject': _selectedSubject,
      });

      final data = result.data as Map<String, dynamic>;
      setState(() {
        _statusMessage = 'Success! Processed ${data['count']} questions.';
        _selectedFile = null;
      });

    } catch (e) {
      setState(() => _statusMessage = 'Error: $e');
    } finally {
      setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(32.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Upload Past Questions PDF',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          const Text(
            'Upload a PDF containing past questions. AI will extract questions, options, and answers automatically.\nIf answers are missing, AI will solve the questions.',
            style: TextStyle(color: Colors.grey),
          ),
          const SizedBox(height: 32),
          
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Exam Type',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedExamType,
                  items: _examTypes.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                  onChanged: (v) => setState(() => _selectedExamType = v),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: DropdownButtonFormField<String>(
                  decoration: const InputDecoration(
                    labelText: 'Subject',
                    border: OutlineInputBorder(),
                  ),
                  value: _selectedSubject,
                  items: _subjects.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                  onChanged: (v) => setState(() => _selectedSubject = v),
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),
          
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              border: Border.all(color: Colors.grey.shade300),
              borderRadius: BorderRadius.circular(8),
              color: Colors.grey.shade50,
            ),
            child: Column(
              children: [
                if (_selectedFile != null) ...[
                  Icon(Icons.description, size: 48, color: Theme.of(context).primaryColor),
                  const SizedBox(height: 8),
                  Text(_selectedFile!.name, style: const TextStyle(fontWeight: FontWeight.bold)),
                  Text('${(_selectedFile!.size / 1024).toStringAsFixed(1)} KB'),
                  const SizedBox(height: 16),
                  TextButton.icon(
                    onPressed: _pickFile,
                    icon: const Icon(Icons.change_circle),
                    label: const Text('Change File'),
                  ),
                ] else ...[
                  const Icon(Icons.cloud_upload_outlined, size: 48, color: Colors.grey),
                  const SizedBox(height: 8),
                  const Text('Drag & drop PDF here or click to browse'),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: _pickFile,
                    child: const Text('Select PDF'),
                  ),
                ],
              ],
            ),
          ),
          
          const SizedBox(height: 32),
          
          if (_statusMessage != null)
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: _statusMessage!.startsWith('Error') ? Colors.red.shade50 : Colors.green.shade50,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(
                  color: _statusMessage!.startsWith('Error') ? Colors.red.shade200 : Colors.green.shade200,
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    _statusMessage!.startsWith('Error') ? Icons.error_outline : Icons.check_circle_outline,
                    color: _statusMessage!.startsWith('Error') ? Colors.red : Colors.green,
                  ),
                  const SizedBox(width: 12),
                  Expanded(child: Text(_statusMessage!)),
                ],
              ),
            ),

          SizedBox(
            width: double.infinity,
            height: 50,
            child: FilledButton.icon(
              onPressed: (_uploading || _selectedFile == null || _selectedExamType == null || _selectedSubject == null)
                  ? null
                  : _uploadAndProcess,
              icon: _uploading 
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.auto_awesome),
              label: Text(_uploading ? 'Processing...' : 'Upload & Process with AI'),
            ),
          ),
        ],
      ),
    );
  }
}
