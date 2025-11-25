import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import '../../utils/constants.dart';
import 'package:http/http.dart' as http;

class ResumeReviewPage extends StatefulWidget {
  final String resumeId;
  const ResumeReviewPage({super.key, required this.resumeId});

  @override
  State<ResumeReviewPage> createState() => _ResumeReviewPageState();
}

class _ResumeReviewPageState extends State<ResumeReviewPage> {
  final _db = FirebaseFirestore.instance;
  bool _busy = false;
  Map<String, dynamic>? _generated;

  Future<void> _generateResume() async {
    setState(() => _busy = true);
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.generateResumeEndpoint,
      );
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'resumeId': widget.resumeId}),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() => _generated = data);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Generate failed: ${res.statusCode}')),
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error: $e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _exportDocx() async {
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.exportResumeEndpoint,
      );
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'resumeId': widget.resumeId, 'format': 'docx'}),
      );
      if (res.statusCode == 200) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Export requested')));
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Export failed: ${res.statusCode}')),
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }

  Future<void> _calculateAtsScore() async {
    try {
      final url = Uri.parse(
        Constants.functionsBaseUrl + Constants.calculateAtsScoreEndpoint,
      );
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'resumeId': widget.resumeId}),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final score = data['score'];
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('ATS score: $score')));
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('ATS failed: ${res.statusCode}')),
        );
      }
    } catch (e) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Error: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Resume Review')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ElevatedButton(
                  onPressed: _busy ? null : _generateResume,
                  child: const Text('Generate Resume'),
                ),
                const SizedBox(width: 8),
                ElevatedButton(
                  onPressed: _exportDocx,
                  child: const Text('Export .docx'),
                ),
                const SizedBox(width: 8),
                ElevatedButton(
                  onPressed: _calculateAtsScore,
                  child: const Text('ATS Score'),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Expanded(
              child: _generated == null
                  ? const Center(child: Text('No generated content yet'))
                  : SingleChildScrollView(child: Text(jsonEncode(_generated))),
            ),
          ],
        ),
      ),
    );
  }
}
