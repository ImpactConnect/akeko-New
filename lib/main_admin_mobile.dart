import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'dart:io';
import 'firebase_options.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );
  runApp(const AkekoAdminApp());
}

class AkekoAdminApp extends StatelessWidget {
  const AkekoAdminApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Akeko Admin',
      theme: ThemeData(
        primarySwatch: Colors.deepPurple,
        useMaterial3: true,
      ),
      home: const AdminHomePage(),
    );
  }
}

class AdminHomePage extends StatefulWidget {
  const AdminHomePage({super.key});

  @override
  State<AdminHomePage> createState() => _AdminHomePageState();
}

class _AdminHomePageState extends State<AdminHomePage> {
  int _selectedIndex = 0;

  final List<Widget> _pages = [
    const ExamUploadPage(),
    const QuestionManagementPage(),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Akeko Admin Panel'),
        backgroundColor: Theme.of(context).primaryColor,
        foregroundColor: Colors.white,
      ),
      body: _pages[_selectedIndex],
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) => setState(() => _selectedIndex = index),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.upload_file),
            label: 'Upload Questions',
          ),
          NavigationDestination(
            icon: Icon(Icons.library_books),
            label: 'Manage Questions',
          ),
        ],
      ),
    );
  }
}

// EXAM UPLOAD PAGE
class ExamUploadPage extends StatefulWidget {
  const ExamUploadPage({super.key});

  @override
  State<ExamUploadPage> createState() => _ExamUploadPageState();
}

class _ExamUploadPageState extends State<ExamUploadPage> {
  // Match your main app's exam types
  final examTypes = ['JAMB', 'WAEC', 'NECO', 'GCE', 'WASSCE (Ghana)', 'BECE (Ghana)', 'KCSE (Kenya)', 'GRE', 'IELTS'];
  
  // Subjects by exam type (pulled from your screenshots)
  final Map<String, List<String>> subjects = {
    'WAEC': [
      'Agricultural Science', 'Animal Husbandry', 'Biology', 'Bookkeeping', 'Chemistry',
      'Christian Religious Studies (CRS)', 'Civic Education', 'Commerce', 'Computer Studies',
      'Data Processing', 'Dyeing & Bleaching', 'Economics', 'English Language', 'Financial Accounting',
      'French', 'Geography', 'Government', 'Hausa', 'History', 'Igbo', 'Literature in English',
      'Mathematics', 'Physics', 'Yoruba'
    ],
    'JAMB': ['English Language', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Government', 'Literature', 'Geography'],
    'NECO': ['English Language', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Government'],
  };

  String? selectedExam;
  String? selectedSubject;
  PlatformFile? selectedFile;
  bool uploading = false;
  String? statusMessage;

  Future<void> _pickFile() async {
    FilePickerResult? result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf'],
    );

    if (result != null) {
      setState(() {
        selectedFile = result.files.first;
        statusMessage = null;
      });
    }
  }

  Future<void> _uploadAndProcess() async {
    if (selectedFile == null || selectedExam == null || selectedSubject == null) return;

    setState(() {
      uploading = true;
      statusMessage = 'Uploading PDF...';
    });

    try {
      // Upload to Firebase Storage
      final storageRef = FirebaseStorage.instance
          .ref()
          .child('exam_uploads/${DateTime.now().millisecondsSinceEpoch}_${selectedFile!.name}');
      
      if (selectedFile!.bytes != null) {
        await storageRef.putData(selectedFile!.bytes!);
      } else if (selectedFile!.path != null) {
        await storageRef.putFile(File(selectedFile!.path!));
      }

      final downloadUrl = await storageRef.getDownloadURL();

      setState(() => statusMessage = 'Processing with AI (this may take 1-2 minutes)...');

      // Call Cloud Function
      final result = await FirebaseFunctions.instance.httpsCallable('ingestExamPdf').call({
        'file_url': downloadUrl,
        'exam_type': selectedExam,
        'subject': selectedSubject,
      });

      final data = result.data as Map<String, dynamic>;
      setState(() {
        statusMessage = '✅ Success! Processed ${data['count']} questions.';
        selectedFile = null;
      });

    } catch (e) {
      setState(() => statusMessage = '❌ Error: $e');
    } finally {
      setState(() => uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final availableSubjects = selectedExam != null ? subjects[selectedExam] ?? [] : [];

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'Upload Past Questions PDF',
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          const Text(
            'Upload a PDF containing past questions. AI will extract questions, solve them if answers are missing, and categorize by year automatically.',
            style: TextStyle(color: Colors.grey),
          ),
          const SizedBox(height: 24),

          // Exam Type Dropdown
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Exam Type',
              border: OutlineInputBorder(),
            ),
            value: selectedExam,
            items: examTypes.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
            onChanged: (v) => setState(() {
              selectedExam = v;
              selectedSubject = null; // Reset subject when exam changes
            }),
          ),
          const SizedBox(height: 16),

          // Subject Dropdown
          DropdownButtonFormField<String>(
            decoration: const InputDecoration(
              labelText: 'Subject',
              border: OutlineInputBorder(),
            ),
            value: selectedSubject,
            items: availableSubjects.map((e) => DropdownMenuItem<String>(value: e, child: Text(e))).toList(),
            onChanged: selectedExam != null ? (v) => setState(() => selectedSubject = v) : null,
          ),
          const SizedBox(height: 24),

          // File Picker
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              border: Border.all(color: Colors.grey.shade300),
              borderRadius: BorderRadius.circular(8),
              color: Colors.grey.shade50,
            ),
            child: Column(
              children: [
                if (selectedFile != null) ...[
                  Icon(Icons.description, size: 48, color: Theme.of(context).primaryColor),
                  const SizedBox(height: 8),
                  Text(selectedFile!.name, style: const TextStyle(fontWeight: FontWeight.bold)),
                  Text('${(selectedFile!.size / 1024).toStringAsFixed(1)} KB'),
                  const SizedBox(height: 16),
                  TextButton.icon(
                    onPressed: _pickFile,
                    icon: const Icon(Icons.change_circle),
                    label: const Text('Change File'),
                  ),
                ] else ...[
                  const Icon(Icons.cloud_upload_outlined, size: 48, color: Colors.grey),
                  const SizedBox(height: 8),
                  const Text('Tap to select PDF'),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _pickFile,
                    child: const Text('Select PDF'),
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 24),

          // Status Message
          if (statusMessage != null)
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(
                color: statusMessage!.startsWith('❌') ? Colors.red.shade50 : Colors.green.shade50,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(
                  color: statusMessage!.startsWith('❌') ? Colors.red.shade200 : Colors.green.shade200,
                ),
              ),
              child: Text(statusMessage!),
            ),

          // Upload Button
          FilledButton.icon(
            onPressed: (uploading || selectedFile == null || selectedExam == null || selectedSubject == null)
                ? null
                : _uploadAndProcess,
            icon: uploading
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.auto_awesome),
            label: Text(uploading ? 'Processing...' : 'Upload & Process with AI'),
            style: FilledButton.styleFrom(
              padding: const EdgeInsets.all(16),
            ),
          ),
        ],
      ),
    );
  }
}

// QUESTION MANAGEMENT PAGE (Placeholder for now)
class QuestionManagementPage extends StatelessWidget {
  const QuestionManagementPage({super.key});

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.construction, size: 64, color: Colors.grey),
          SizedBox(height: 16),
          Text(
            'Question Management',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
          ),
          SizedBox(height: 8),
          Text(
            'Browse and edit questions\n(Coming soon)',
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.grey),
          ),
        ],
      ),
    );
  }
}
