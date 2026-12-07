import 'dart:convert';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:just_audio/just_audio.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:file_saver/file_saver.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import '../../routes/app_routes.dart';
import '../../utils/constants.dart';
import '../../widgets/common/gradient_scaffold.dart';

class AITutorSummaryPage extends StatefulWidget {
  final String sessionId;
  final String noteText;
  final String fileName;
  final String? fileUrl;

  const AITutorSummaryPage({
    super.key,
    required this.sessionId,
    required this.noteText,
    required this.fileName,
    this.fileUrl,
  });

  @override
  State<AITutorSummaryPage> createState() => _AITutorSummaryPageState();
}

class _AITutorSummaryPageState extends State<AITutorSummaryPage> {
  final _db = FirebaseFirestore.instance;
  bool _isLoading = true;
  String _summary = '';
  List<String> _insights = [];
  List<String> _focusAreas = [];
  String? _error;
  String _currentDisplayLang = 'en-US';
  
  // Audio player for TTS
  final AudioPlayer _audioPlayer = AudioPlayer();
  bool _isPlayingAudio = false;
  String? _currentAudioUrl;

  @override
  void initState() {
    super.initState();
    _generateSummary();
    _audioPlayer.playerStateStream.listen((state) {
      if (mounted) {
        setState(() {
          _isPlayingAudio = state.playing;
        });
      }
    });
  }
  
  @override
  void dispose() {
    _audioPlayer.dispose();
    super.dispose();
  }

  Future<void> _generateSummary() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      // FIRST: Check if summary already exists in study_history
      debugPrint('[Summary] Checking study_history for sessionId: ${widget.sessionId}');
      final historyDoc = await _db
          .collection('users')
          .doc(user.uid)
          .collection('study_history')
          .doc(widget.sessionId)
          .get();
      
      if (historyDoc.exists) {
        final data = historyDoc.data();
        if (data != null && data['summary'] != null) {
          debugPrint('[Summary] Found existing summary in study_history');
          setState(() {
            _summary = data['summary'] as String;
            _insights = List<String>.from(data['insights'] ?? []);
            _focusAreas = List<String>.from(data['focus_areas'] ?? []);
            _isLoading = false;
          });
          return; // Use existing summary
        }
      }
      debugPrint('[Summary] No existing summary found, generating new one');
      
      String textToSummarize = widget.noteText;
      debugPrint('[Summary] Initial noteText length: ${textToSummarize.length}');
      debugPrint('[Summary] SessionId: ${widget.sessionId}');
      
      // If noteText is empty (document upload), fetch/extract text
      if (textToSummarize.isEmpty) {
        debugPrint('[Summary] NoteText is empty, checking for file...');
        
        if (widget.fileUrl != null && widget.fileUrl!.isNotEmpty) {
          // Have file URL - call backend to extract and summarize directly
          debugPrint('[Summary] Using fileUrl for extraction: ${widget.fileUrl}');
          debugPrint('[Summary] Calling Cloud Run URL: ${Constants.noteSummaryUrl}');
          
          final requestBody = {
            'file_url': widget.fileUrl,
            'file_name': widget.fileName,
          };
          debugPrint('[Summary] Request body: ${jsonEncode(requestBody)}');
          
          final extractResponse = await http.post(
            Uri.parse(Constants.noteSummaryUrl),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(requestBody),
          ).timeout(const Duration(seconds: 60));
          
          debugPrint('[Summary] Response status: ${extractResponse.statusCode}');
          debugPrint('[Summary] Response headers: ${extractResponse.headers}');
          debugPrint('[Summary] Response body (first 500 chars): ${extractResponse.body.substring(0, extractResponse.body.length > 500 ? 500 : extractResponse.body.length)}');
          
          if (extractResponse.statusCode == 200) {
            final data = jsonDecode(extractResponse.body);
            
            // Clean the summary - remove markdown code block wrapper if present
            String cleanedSummary = (data['summary'] ?? '').toString().trim();
            if (cleanedSummary.startsWith('```markdown')) {
              cleanedSummary = cleanedSummary.replaceFirst('```markdown', '').trim();
            }
            if (cleanedSummary.startsWith('```')) {
              cleanedSummary = cleanedSummary.replaceFirst('```', '').trim();
            }
            if (cleanedSummary.endsWith('```')) {
              cleanedSummary = cleanedSummary.substring(0, cleanedSummary.lastIndexOf('```')).trim();
            }
            
            setState(() {
              _summary = cleanedSummary.isEmpty ? 'No summary generated.' : cleanedSummary;
              _insights = List<String>.from(data['insights'] ?? []);
              _focusAreas = List<String>.from(data['focus_areas'] ?? []);
              _isLoading = false;
            });
            
            // Save to study history
            await _saveToHistory(user.uid);
            return; // Done, exit early
          } else {
            throw Exception('Failed to extract and summarize: ${extractResponse.statusCode}');
          }
        }
        
        // Fallback: Try fetching from session metadata (for pasted notes)
        debugPrint('[Summary] Checking session metadata...');
        final sessionDoc = await _db
            .collection('users')
            .doc(user.uid)
            .collection('tutor_sessions')
            .doc(widget.sessionId)
            .get();
        
        if (sessionDoc.exists) {
          final sessionData = sessionDoc.data();
          textToSummarize = sessionData?['note_text'] ?? '';
          debugPrint('[Summary] Found note_text in session: ${textToSummarize.length} chars');
        }
        
        if (textToSummarize.isEmpty) {
          throw Exception('No file URL or text found to summarize.');
        }
      }
      
      final response = await http.post(
        Uri.parse('${Constants.functionsBaseUrl}${Constants.examSummarizeNotesEndpoint}'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'note_text': textToSummarize,  // Changed from 'text' to 'note_text'
          'subject': 'General',
        }),
      ).timeout(const Duration(seconds: 60));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          _summary = data['summary'] ?? 'No summary generated.';
          _insights = List<String>.from(data['insights'] ?? []);
          _focusAreas = List<String>.from(data['focus_areas'] ?? []);
          _isLoading = false;
        });
        
        // Save to study history
        await _saveToHistory(user.uid);
      } else {
        throw Exception('Failed to generate summary: ${response.statusCode}');
      }
    } catch (e) {
      setState(() {
        _error = 'Failed to generate summary: $e';
        _isLoading = false;
      });
    }
  }
  
  Future<void> _saveToHistory(String uid) async {
    try {
      await _db
          .collection('users')
          .doc(uid)
          .collection('study_history')
          .doc(widget.sessionId)
          .set({
        'type': 'note_summary',
        'session_name': widget.fileName.replaceAll(RegExp(r'\.[^.]+$'), ''), // Remove file extension
        'note_title': widget.fileName,
        'summary': _summary,
        'insights': _insights, // Save full array
        'focus_areas': _focusAreas, // Save full array
        'insights_count': _insights.length,
        'focus_areas_count': _focusAreas.length,
        'created_at': FieldValue.serverTimestamp(),
        'last_accessed': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      debugPrint('[Summary] Saved to study history');
    } catch (e) {
      debugPrint('[Summary] Failed to save to history: $e');
    }
  }

  void _copyToClipboard() {
    Clipboard.setData(ClipboardData(text: _summary));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Summary copied to clipboard')),
    );
  }

  void _startChatSession() {
    Navigator.pushReplacementNamed(
      context,
      AppRoutes.aiTutorChat,
      arguments: {
        'sessionId': widget.sessionId,
        'subject': 'Note Study',
        'level': 'General',
        'topic': '',
        'fileName': widget.fileName,
      },
    );
  }

  Future<void> _explainLike10() async {
    setState(() => _isLoading = true);
    try {
      final response = await http.post(
        Uri.parse('${Constants.functionsBaseUrl}/examExplainLike10'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'text': _summary,
        }),
      ).timeout(const Duration(seconds: 60));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          _summary = data['explanation'] ?? _summary;
          _isLoading = false;
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Simplified explanation generated!')),
          );
        }
      } else {
        throw Exception('Failed: ${response.statusCode}');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to simplify: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _translate(String targetLang) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    setState(() => _isLoading = true);
    try {
      final response = await http.post(
        Uri.parse(Constants.translateTextUrl),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'uid': user.uid,
          'sessionId': widget.sessionId,
          'text': _summary,
          'target': targetLang,
        }),
      ).timeout(const Duration(seconds: 30));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          _summary = data['translated_text'] ?? _summary;
          _currentDisplayLang = targetLang;
          _isLoading = false;
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Translation complete!')),
          );
        }
      } else {
        throw Exception('Failed: ${response.statusCode}');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Translation failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _showTranslateMenu() {
    showModalBottomSheet(
      context: context,
      builder: (context) => Container(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Translate to:',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            ListTile(
              leading: const Icon(Icons.translate),
              title: const Text('English (Original)'),
              onTap: () {
                Navigator.pop(context);
                _translate('en-US');
              },
            ),
            ListTile(
              leading: const Icon(Icons.translate),
              title: const Text('Nigerian Pidgin'),
              onTap: () {
                Navigator.pop(context);
                _translate('pcm');
              },
            ),
            ListTile(
              leading: const Icon(Icons.translate),
              title: const Text('Yoruba'),
              onTap: () {
                Navigator.pop(context);
                _translate('yo');
              },
            ),
            ListTile(
              leading: const Icon(Icons.translate),
              title: const Text('Hausa'),
              onTap: () {
                Navigator.pop(context);
                _translate('ha');
              },
            ),
            ListTile(
              leading: const Icon(Icons.translate),
              title: const Text('Igbo'),
              onTap: () {
                Navigator.pop(context);
                _translate('ig');
              },
            ),
          ],
        ),
      ),
    );
  }
  
  Future<void> _readAloud() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    
    if (_isPlayingAudio) {
      await _audioPlayer.stop();
      return;
    }
    
    setState(() => _isLoading = true);
    try {
      final response = await http.post(
        Uri.parse('${Constants.functionsBaseUrl}${Constants.generateTutorTtsEndpoint}'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'uid': user.uid,
          'sessionId': widget.sessionId,
          'text': _summary,
          'lang': _currentDisplayLang,
        }),
      ).timeout(const Duration(seconds: 30));
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final audioUrl = data['audio_url'] as String?;
        
        if (audioUrl != null) {
          setState(() => _currentAudioUrl = audioUrl);
          await _audioPlayer.setUrl(audioUrl);
          await _audioPlayer.play();
        }
      } else {
        throw Exception('TTS failed: ${response.statusCode}');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Read aloud failed: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }
  
  Future<void> _exportAsPdf() async {
    try {
      final doc = pw.Document();
      
      doc.addPage(
        pw.Page(
          pageFormat: PdfPageFormat.a4,
          build: (context) => pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text(
                'Note Summary',
                style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold),
              ),
              pw.SizedBox(height: 8),
              pw.Text(
                widget.fileName,
                style: pw.TextStyle(fontSize: 12, color: PdfColors.grey700),
              ),
              pw.SizedBox(height: 24),
              pw.Text(
                _summary,
                style: const pw.TextStyle(fontSize: 12, lineSpacing: 1.5),
              ),
            ],
          ),
        ),
      );
      
      final bytes = await doc.save();
      final fileName = 'Summary_${DateTime.now().toIso8601String().replaceAll(':', '-')}.pdf';
      
      // Use same save logic as AI Tutor chat
      Directory? directory;
      if (Theme.of(context).platform == TargetPlatform.android) {
        directory = Directory('/storage/emulated/0/Download');
        if (!await directory.exists()) {
          directory = await getExternalStorageDirectory();
        }
      } else {
        directory = await getApplicationDocumentsDirectory();
      }
      
      if (directory != null) {
        try {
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
          return;
        } catch (e) {
          debugPrint('Direct save failed: $e');
        }
      }
      
      // Fallback to FileSaver
      await FileSaver.instance.saveFile(
        name: fileName,
        bytes: bytes,
        mimeType: MimeType.pdf,
      );
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('PDF exported successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Export failed: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    
    return PopScope(
      canPop: false,
      onPopInvoked: (bool didPop) {
        if (didPop) return;
        // Navigate to intro page instead of going back to upload
        Navigator.pushReplacementNamed(
          context,
          AppRoutes.aiTutorNoteIntro,
          arguments: {'sessionId': widget.sessionId},
        );
      },
      child: GradientScaffold(
      appBar: AppBar(
        title: const Text('Note Summary'),
        elevation: 0,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.error_outline, size: 64, color: Colors.red),
                        const SizedBox(height: 16),
                        Text(
                          _error!,
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Colors.red),
                        ),
                        const SizedBox(height: 24),
                        ElevatedButton.icon(
                          onPressed: _generateSummary,
                          icon: const Icon(Icons.refresh),
                          label: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : Column(
                  children: [
                    // Summary Content
                    Expanded(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // File name badge
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                              decoration: BoxDecoration(
                                color: theme.primaryColor.withOpacity(0.1),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.description, size: 16, color: theme.primaryColor),
                                  const SizedBox(width: 6),
                                  Flexible(
                                    child: Text(
                                      widget.fileName,
                                      style: TextStyle(
                                        color: theme.primaryColor,
                                        fontWeight: FontWeight.w600,
                                        fontSize: 12,
                                      ),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 24),
                            
                            // Summary content - plain display like insights
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                // Summary Section - No Card
                                Text(
                                  'Summary',
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                    color: theme.primaryColor,
                                  ),
                                ),
                                const SizedBox(height: 12),
                                
                                // DEBUG: Print summary to check format
                                Builder(
                                  builder: (context) {
                                    debugPrint('[Summary] Length: ${_summary.length}');
                                    debugPrint('[Summary] First 200 chars: ${_summary.substring(0, _summary.length > 200 ? 200 : _summary.length)}');
                                    debugPrint('[Summary] Contains ###: ${_summary.contains('###')}');
                                    debugPrint('[Summary] Contains ##: ${_summary.contains('##')}');
                                    return const SizedBox.shrink();
                                  },
                                ),
                                
                                // Markdown content - properly rendered
                                MarkdownBody(
                                  data: _summary,
                                  selectable: true,
                                  onTapLink: (text, href, title) {
                                    debugPrint('[Markdown] Link tapped: $text');
                                  },
                                  styleSheet: MarkdownStyleSheet(
                                      p: TextStyle(
                                        fontSize: 15,
                                        height: 1.7,
                                        color: theme.textTheme.bodyMedium?.color,
                                        letterSpacing: 0.2,
                                      ),
                                    h1: TextStyle(
                                      fontSize: 26,
                                      fontWeight: FontWeight.bold,
                                      color: theme.primaryColor,
                                      height: 1.3,
                                    ),
                                    h1Padding: const EdgeInsets.only(top: 20, bottom: 12),
                                    h2: TextStyle(
                                      fontSize: 22,
                                      fontWeight: FontWeight.w700,
                                      color: theme.primaryColor,
                                      height: 1.3,
                                    ),
                                    h2Padding: const EdgeInsets.only(top: 18, bottom: 10),
                                      h3: TextStyle(
                                        fontSize: 18,
                                        fontWeight: FontWeight.w600,
                                        color: theme.textTheme.titleMedium?.color,
                                        height: 1.3,
                                      ),
                                    h3Padding: const EdgeInsets.only(top: 16, bottom: 8),
                                      h4: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w600,
                                        color: theme.textTheme.titleSmall?.color,
                                      ),
                                    h4Padding: const EdgeInsets.only(top: 12, bottom: 6),
                                    listBullet: TextStyle(
                                      fontSize: 15,
                                      height: 1.6,
                                      color: theme.primaryColor,
                                    ),
                                    listIndent: 24,
                                    code: TextStyle(
                                      backgroundColor: theme.primaryColor.withOpacity(0.08),
                                      color: theme.primaryColor,
                                      fontFamily: 'monospace',
                                      fontSize: 13,
                                    ),
                                    codeblockPadding: const EdgeInsets.all(12),
                                    codeblockDecoration: BoxDecoration(
                                      color: Colors.grey.shade100,
                                      borderRadius: BorderRadius.circular(8),
                                      border: Border.all(color: Colors.grey.shade300),
                                    ),
                                    blockquote: TextStyle(
                                      fontStyle: FontStyle.italic,
                                      color: Colors.grey.shade700,
                                      fontSize: 14,
                                    ),
                                    blockquotePadding: const EdgeInsets.all(12),
                                    blockquoteDecoration: BoxDecoration(
                                      border: Border(
                                        left: BorderSide(
                                          color: theme.primaryColor,
                                          width: 4,
                                        ),
                                      ),
                                      color: Colors.grey.shade50,
                                    ),
                                    tableBody: const TextStyle(
                                      fontSize: 14,
                                      height: 1.5,
                                    ),
                                    tableHead: TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.bold,
                                      color: theme.primaryColor,
                                    ),
                                    tableBorder: TableBorder.all(
                                      color: Colors.grey.shade300,
                                      width: 1,
                                    ),
                                    tableCellsPadding: const EdgeInsets.all(8),
                                  ),
                                ),
                                
                                // Insights Section
                                if (_insights.isNotEmpty) ...[
                                  const SizedBox(height: 24),
                                  Text(
                                    '💡 Key Insights',
                                    style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.bold,
                                      color: theme.primaryColor,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  ..._insights.map((insight) => Padding(
                                    padding: const EdgeInsets.only(bottom: 8),
                                    child: Row(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text('• ', style: TextStyle(color: theme.primaryColor, fontSize: 16)),
                                        Expanded(
                                          child: Text(
                                            insight,
                                            style: const TextStyle(fontSize: 14, height: 1.5),
                                          ),
                                        ),
                                      ],
                                    ),
                                  )),
                                ],
                                
                                // Focus Areas Section
                                if (_focusAreas.isNotEmpty) ...[
                                  const SizedBox(height: 24),
                                  Text(
                                    '🎯 Focus Areas',
                                    style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.bold,
                                      color: theme.primaryColor,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: _focusAreas.map((area) => Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                                      decoration: BoxDecoration(
                                        color: theme.primaryColor.withOpacity(0.1),
                                        borderRadius: BorderRadius.circular(16),
                                        border: Border.all(color: theme.primaryColor.withOpacity(0.3)),
                                      ),
                                      child: Text(
                                        area,
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w500,
                                          color: theme.primaryColor,
                                        ),
                                      ),
                                    )).toList(),
                                  ),
                                ],
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                    
                    // Modern Action Buttons
                    Container(
                      margin: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: theme.cardColor,
                        borderRadius: BorderRadius.circular(16),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withOpacity(0.08),
                            blurRadius: 20,
                            offset: const Offset(0, 4),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          // Primary Actions
                          Padding(
                            padding: const EdgeInsets.all(16),
                            child: Row(
                              children: [
                                // Single full-width info text instead of buttons
                                Expanded(
                                  child: Text(
                                    'Use the actions below to work with your summary',
                                    style: TextStyle(
                                      color: Colors.grey.shade600,
                                      fontSize: 14,
                                    ),
                                    textAlign: TextAlign.center,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          
                          const Divider(height: 1),
                          
                          // Secondary Actions
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                              children: [
                                _IconAction(
                                  icon: _isPlayingAudio ? Icons.stop : Icons.volume_up_outlined,
                                  label: _isPlayingAudio ? 'Stop' : 'Listen',
                                  onPressed: _readAloud,
                                ),
                                _IconAction(
                                  icon: Icons.translate,
                                  label: 'Translate',
                                  onPressed: _showTranslateMenu,
                                ),
                                _IconAction(
                                  icon: Icons.file_download_outlined,
                                  label: 'Export',
                                  onPressed: _exportAsPdf,
                                ),
                                _IconAction(
                                  icon: Icons.content_copy,
                                  label: 'Copy',
                                  onPressed: () {
                                    Clipboard.setData(ClipboardData(text: _summary));
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: const Text('Summary copied!'),
                                        behavior: SnackBarBehavior.floating,
                                        shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(8),
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
      ), // Close PopScope child (Scaffold)
    ); // Close PopScope
  }
}

// Modern Action Button Widget
class _ModernActionButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final Color color;

  const _ModernActionButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: onPressed,
      icon: Icon(icon, size: 18),
      label: Text(label),
      style: OutlinedButton.styleFrom(
        foregroundColor: color,
        padding: const EdgeInsets.symmetric(vertical: 14),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
        side: BorderSide(color: color.withOpacity(0.3)),
      ),
    );
  }
}

// Icon Action Widget  
class _IconAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  const _IconAction({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    
    return InkWell(
      onTap: onPressed,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 24,
              color: theme.primaryColor,
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                color: Colors.grey.shade700,
                fontWeight: FontWeight.w500,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
