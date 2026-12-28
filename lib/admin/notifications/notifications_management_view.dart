import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:intl/intl.dart';
import 'package:image_picker/image_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';

/// Admin panel view for sending notifications to users
class NotificationsManagementView extends StatefulWidget {
  const NotificationsManagementView({super.key});

  @override
  State<NotificationsManagementView> createState() => _NotificationsManagementViewState();
}

class _NotificationsManagementViewState extends State<NotificationsManagementView> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _bodyController = TextEditingController();
  final _actionLabelController = TextEditingController();
  final _routeController = TextEditingController();
  final _imageUrlController = TextEditingController();

  String _selectedAudience = 'all';
  String _selectedEducationLevel = 'All';
  String _selectedStream = 'All';
  final _stateFilterController = TextEditingController();
  bool _missingCareerOnly = false;
  bool _isSending = false;
  bool _isUploading = false;

  final List<Map<String, String>> _audienceOptions = [
    {'value': 'all', 'label': 'All Users'},
    {'value': 'students', 'label': 'Students'},
    {'value': 'parents', 'label': 'Parents'},
    {'value': 'institutions', 'label': 'Schools'},
    {'value': 'mentors', 'label': 'Mentors'},
  ];

  final List<String> _educationLevelOptions = [
    'All',
    'Secondary',
    'Undergraduate',
    'Graduate',
  ];

  final List<String> _streamOptions = [
    'All',
    'Science',
    'Art',
    'Humanities',
    'Commercial',
  ];

  final List<Map<String, String>> _routeOptions = [
    {'value': '', 'label': 'None (Default)'},
    {'value': '/dashboard', 'label': 'Dashboard'},
    {'value': '/onboarding', 'label': 'Complete Registration'},
    {'value': '/exam-prep', 'label': 'Exam Prep & JAMB /400'},
    {'value': '/tutor', 'label': 'AI Tutor Studio'},
    {'value': '/learning', 'label': 'Study Goals & Syllabus'},
    {'value': '/career', 'label': 'AI Career Advisor'},
    {'value': '/cgpa', 'label': 'CGPA Forecaster'},
    {'value': '/opportunities', 'label': 'Opportunities'},
    {'value': '/applications', 'label': 'Application Tracker'},
    {'value': '/resume', 'label': 'Resume Studio'},
    {'value': '/interview', 'label': 'AI Mock Interview'},
    {'value': '/mentorship', 'label': 'Mentorship'},
    {'value': '/community', 'label': 'Community'},
    {'value': '/parent', 'label': 'Parent Portal'},
    {'value': '/institution', 'label': 'School Portal'},
  ];

  @override
  void dispose() {
    _titleController.dispose();
    _bodyController.dispose();
    _actionLabelController.dispose();
    _routeController.dispose();
    _imageUrlController.dispose();
    _stateFilterController.dispose();
    super.dispose();
  }

  Future<void> _pickAndUploadImage() async {
    final picker = ImagePicker();
    final XFile? image = await picker.pickImage(source: ImageSource.gallery);
    
    if (image == null) return;

    setState(() => _isUploading = true);

    try {
      final storageRef = FirebaseStorage.instance
          .ref()
          .child('admin_uploads/${DateTime.now().millisecondsSinceEpoch}_${image.name}');
      
      final bytes = await image.readAsBytes();
      await storageRef.putData(bytes);

      final url = await storageRef.getDownloadURL();
      
      if (mounted) {
        setState(() {
          _imageUrlController.text = url;
          _isUploading = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Image uploaded successfully!'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      debugPrint('Upload failed: $e');
      if (mounted) {
        setState(() => _isUploading = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Upload failed: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  Future<void> _sendNotification() async {
    if (!_formKey.currentState!.validate()) return;

    final audienceLabel = _audienceOptions
        .firstWhere((o) => o['value'] == _selectedAudience, orElse: () => {'label': _selectedAudience})['label'];
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm Broadcast Notification'),
        content: Text(
          'Send "${_titleController.text.trim()}" to $audienceLabel'
          '${_selectedAudience == 'students' && _selectedEducationLevel != 'All' ? ' ($_selectedEducationLevel)' : ''}'
          '${_stateFilterController.text.trim().isNotEmpty ? ' in ${_stateFilterController.text.trim()}' : ''}?',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton.icon(
            onPressed: () => Navigator.pop(ctx, true),
            icon: const Icon(Icons.send, size: 16),
            label: const Text('Send Broadcast'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _isSending = true);

    // Debug: Log current user
    final currentUser = FirebaseAuth.instance.currentUser;
    debugPrint('[AdminNotification] Current user UID: ${currentUser?.uid}');
    debugPrint('[AdminNotification] Current user email: ${currentUser?.email}');

    if (currentUser == null) {
      debugPrint('[AdminNotification] ERROR: No authenticated user!');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Error: Not authenticated. Please log in again.'),
            backgroundColor: Colors.red,
          ),
        );
        setState(() => _isSending = false);
      }
      return;
    }

    final payload = {
      'title': _titleController.text.trim(),
      'body': _bodyController.text.trim(),
      'audience': _selectedAudience,
      'educationLevel': _selectedAudience == 'students' && _selectedEducationLevel != 'All'
          ? _selectedEducationLevel
          : null,
      'academicStream': _selectedAudience == 'students' &&
              _selectedEducationLevel == 'Secondary' &&
              _selectedStream != 'All'
          ? _selectedStream
          : null,
      'stateFilter': _stateFilterController.text.trim().isNotEmpty
          ? _stateFilterController.text.trim()
          : null,
      'missingCareerOnly': _selectedAudience == 'students' && _missingCareerOnly,
      'actionLabel': _actionLabelController.text.trim(),
      'actionRoute': _routeController.text.trim(),
      'imageUrl': _imageUrlController.text.trim(),
    };
    debugPrint('[AdminNotification] Sending payload: $payload');

    try {
      final callable = FirebaseFunctions.instance.httpsCallable(
        'sendAdminNotification',
        options: HttpsCallableOptions(timeout: const Duration(minutes: 5)),
      );
      debugPrint('[AdminNotification] Calling Cloud Function with 5m timeout...');
      final result = await callable.call(payload);
      debugPrint('[AdminNotification] Result: ${result.data}');

      final data = result.data as Map<String, dynamic>;
      final recipientCount = data['recipientCount'] ?? 0;

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Notification sent to $recipientCount users!'),
            backgroundColor: Colors.green,
          ),
        );
        _clearForm();
      }
    } on FirebaseFunctionsException catch (e) {
      debugPrint('[AdminNotification] FirebaseFunctionsException:');
      debugPrint('  code: ${e.code}');
      debugPrint('  message: ${e.message}');
      debugPrint('  details: ${e.details}');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed: [${e.code}] ${e.message}'),
            backgroundColor: Colors.red,
          ),
        );
      }
    } catch (e, stackTrace) {
      debugPrint('[AdminNotification] Unexpected error: $e');
      debugPrint('[AdminNotification] Stack trace: $stackTrace');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to send: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isSending = false);
    }
  }

  void _clearForm() {
    _titleController.clear();
    _bodyController.clear();
    _actionLabelController.clear();
    _routeController.clear();
    _imageUrlController.clear();
    _stateFilterController.clear();
    setState(() {
      _selectedAudience = 'all';
      _selectedEducationLevel = 'All';
      _selectedStream = 'All';
      _missingCareerOnly = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: LayoutBuilder(
        builder: (context, constraints) {
          if (constraints.maxWidth < 900) {
            return SingleChildScrollView(
              child: Column(
                children: [
                  _buildComposeForm(),
                  SizedBox(height: 500, child: _buildHistoryPanel()),
                ],
              ),
            );
          }
          return Row(
            children: [
              Expanded(flex: 2, child: _buildComposeForm()),
              Expanded(flex: 1, child: _buildHistoryPanel()),
            ],
          );
        },
      ),
    );
  }

  Widget _buildComposeForm() {
    return Container(
      margin: const EdgeInsets.all(24),
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Form(
        key: _formKey,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.deepPurple.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(Icons.notifications_active, color: Colors.deepPurple, size: 28),
                  ),
                  const SizedBox(width: 16),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text(
                        'Send Notification',
                        style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                      ),
                      Text(
                        'Compose and send push notifications to users',
                        style: TextStyle(color: Colors.grey),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 32),

              // Audience Selector
              const Text('Target Audience', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _audienceOptions.map((opt) {
                  final val = opt['value']!;
                  final selected = _selectedAudience == val;
                  return ChoiceChip(
                    avatar: Icon(
                      _getAudienceIcon(val),
                      size: 16,
                      color: selected ? Colors.white : Colors.deepPurple,
                    ),
                    label: Text(opt['label']!),
                    selected: selected,
                    selectedColor: Colors.deepPurple,
                    labelStyle: TextStyle(
                      color: selected ? Colors.white : Colors.black87,
                      fontWeight: FontWeight.w600,
                    ),
                    onSelected: (_) => setState(() => _selectedAudience = val),
                  );
                }).toList(),
              ),
              const SizedBox(height: 16),

              // Granular Student / Location Targeting Filters
              if (_selectedAudience == 'students' || _selectedAudience == 'all') ...[
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.deepPurple.shade50.withValues(alpha: 0.4),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.deepPurple.shade100),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Precision Segment Filters (Optional)',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          if (_selectedAudience == 'students')
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                value: _selectedEducationLevel,
                                decoration: const InputDecoration(
                                  labelText: 'Education Level',
                                  border: OutlineInputBorder(),
                                  filled: true,
                                  fillColor: Colors.white,
                                  contentPadding: EdgeInsets.symmetric(horizontal: 10),
                                ),
                                items: _educationLevelOptions
                                    .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                                    .toList(),
                                onChanged: (v) => setState(() {
                                  _selectedEducationLevel = v ?? 'All';
                                  if (_selectedEducationLevel != 'Secondary') {
                                    _selectedStream = 'All';
                                  }
                                }),
                              ),
                            ),
                          if (_selectedAudience == 'students' &&
                              _selectedEducationLevel == 'Secondary') ...[
                            const SizedBox(width: 10),
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                value: _selectedStream,
                                decoration: const InputDecoration(
                                  labelText: 'SS Stream',
                                  border: OutlineInputBorder(),
                                  filled: true,
                                  fillColor: Colors.white,
                                  contentPadding: EdgeInsets.symmetric(horizontal: 10),
                                ),
                                items: _streamOptions
                                    .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                                    .toList(),
                                onChanged: (v) =>
                                    setState(() => _selectedStream = v ?? 'All'),
                              ),
                            ),
                          ],
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: _stateFilterController,
                              decoration: const InputDecoration(
                                labelText: 'State Filter (e.g. Lagos)',
                                border: OutlineInputBorder(),
                                filled: true,
                                fillColor: Colors.white,
                                contentPadding: EdgeInsets.symmetric(horizontal: 10),
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (_selectedAudience == 'students')
                        CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          title: const Text(
                            'Only students missing Career Path / Specialization (Career Advisor nudge)',
                            style: TextStyle(fontSize: 12),
                          ),
                          value: _missingCareerOnly,
                          onChanged: (v) =>
                              setState(() => _missingCareerOnly = v ?? false),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
              ],

              // Title
              const Text('Notification Title *', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              TextFormField(
                controller: _titleController,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  hintText: 'Enter notification title',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.title),
                ),
                validator: (v) => v == null || v.trim().isEmpty ? 'Title is required' : null,
              ),
              const SizedBox(height: 20),

              // Body
              const Text('Message Body *', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              TextFormField(
                controller: _bodyController,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  hintText: 'Enter notification message',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.message),
                ),
                maxLines: 4,
                validator: (v) => v == null || v.trim().isEmpty ? 'Message is required' : null,
              ),
              const SizedBox(height: 20),

              // Action Button Label
              const Text('Action Button Label (Optional)', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              TextFormField(
                controller: _actionLabelController,
                decoration: const InputDecoration(
                  hintText: 'e.g., "View Now", "Learn More"',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.touch_app),
                ),
              ),
              const SizedBox(height: 20),

              // Route Dropdown
              const Text('Click Action Route (Optional)', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                value: _routeController.text.isEmpty ? '' : _routeController.text,
                decoration: const InputDecoration(
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.link),
                ),
                items: _routeOptions.map((opt) => DropdownMenuItem(
                  value: opt['value'],
                  child: Text(opt['label']!),
                )).toList(),
                onChanged: (v) => setState(() => _routeController.text = v ?? ''),
              ),
              const SizedBox(height: 20),

              // Image URL
              const Text('Image URL (Optional)', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              TextFormField(
                controller: _imageUrlController,
                decoration: const InputDecoration(
                  hintText: 'https://example.com/image.png',
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.image),
                ),
              ),
              const SizedBox(height: 8),
              if (_isUploading)
                const LinearProgressIndicator()
              else
                OutlinedButton.icon(
                  onPressed: _pickAndUploadImage,
                  icon: const Icon(Icons.upload_file),
                  label: const Text('Upload Image'),
                ),
              const SizedBox(height: 32),

              // Preview Card
              _buildPreviewCard(),
              const SizedBox(height: 32),

              // Send Button
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: _isSending ? null : _sendNotification,
                      icon: _isSending
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.send),
                      label: Text(_isSending ? 'Sending...' : 'Send Notification'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.deepPurple,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 16),
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  OutlinedButton.icon(
                    onPressed: _clearForm,
                    icon: const Icon(Icons.clear),
                    label: const Text('Clear'),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 24),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPreviewCard() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.grey[100],
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.grey[300]!),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Preview', style: TextStyle(fontWeight: FontWeight.w600, color: Colors.grey)),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withOpacity(0.1),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: Colors.deepPurple.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(Icons.school, color: Colors.deepPurple),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _titleController.text.isEmpty ? 'Notification Title' : _titleController.text,
                        style: const TextStyle(fontWeight: FontWeight.bold),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        _bodyController.text.isEmpty ? 'Notification message will appear here...' : _bodyController.text,
                        style: TextStyle(color: Colors.grey[600], fontSize: 13),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHistoryPanel() {
    return Container(
      margin: const EdgeInsets.only(top: 24, right: 24, bottom: 24),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: const [
              Icon(Icons.history, color: Colors.deepPurple),
              SizedBox(width: 8),
              Text('Recent Notifications', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            ],
          ),
          const SizedBox(height: 16),
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: FirebaseFirestore.instance
                  .collection('admin_notifications')
                  .orderBy('sentAt', descending: true)
                  .limit(20)
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(
                    child: Text(
                      'Failed to load history: ${snapshot.error}',
                      style: const TextStyle(color: Colors.red, fontSize: 12),
                    ),
                  );
                }
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.notifications_off, size: 48, color: Colors.grey[300]),
                        const SizedBox(height: 8),
                        Text('No notifications sent yet', style: TextStyle(color: Colors.grey[500])),
                      ],
                    ),
                  );
                }

                return ListView.separated(
                  itemCount: snapshot.data!.docs.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final doc = snapshot.data!.docs[index];
                    final data = doc.data() as Map<String, dynamic>;
                    final sentAt = (data['sentAt'] as Timestamp?)?.toDate();

                    return ListTile(
                      contentPadding: const EdgeInsets.symmetric(vertical: 8),
                      leading: CircleAvatar(
                        backgroundColor: _getAudienceColor(data['audience'] ?? 'all').withOpacity(0.1),
                        child: Icon(
                          _getAudienceIcon(data['audience'] ?? 'all'),
                          color: _getAudienceColor(data['audience'] ?? 'all'),
                          size: 20,
                        ),
                      ),
                      title: Text(
                        data['title'] ?? 'Untitled',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      subtitle: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            data['body'] ?? '',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                          ),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 10,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.people, size: 12, color: Colors.grey[500]),
                                  const SizedBox(width: 4),
                                  Text(
                                    '${data['recipientCount'] ?? 0} users',
                                    style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                                  ),
                                ],
                              ),
                              if (data['successCount'] != null || data['failureCount'] != null)
                                Text(
                                  'FCM: ${data['successCount'] ?? 0} ok / ${data['failureCount'] ?? 0} fail',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: ((data['failureCount'] as num?) ?? 0) > 0
                                        ? Colors.orange.shade800
                                        : Colors.green.shade700,
                                  ),
                                ),
                              if (data['status'] != null)
                                Text(
                                  data['status'].toString().toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: data['status'] == 'failed'
                                        ? Colors.red.shade700
                                        : Colors.blueGrey,
                                  ),
                                ),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.access_time, size: 12, color: Colors.grey[400]),
                                  const SizedBox(width: 4),
                                  Text(
                                    sentAt != null ? DateFormat('MMM d, HH:mm').format(sentAt) : 'Unknown',
                                    style: TextStyle(fontSize: 11, color: Colors.grey[500]),
                                  ),
                                ],
                              ),
                            ],
                          ),
                          if (data['error'] != null && data['error'].toString().isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                'Error: ${data['error']}',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 11, color: Colors.red.shade700),
                              ),
                            ),
                        ],
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  IconData _getAudienceIcon(String audience) {
    switch (audience) {
      case 'students':
        return Icons.school;
      case 'parents':
        return Icons.family_restroom;
      case 'institutions':
        return Icons.apartment;
      case 'mentors':
        return Icons.psychology;
      default:
        return Icons.people;
    }
  }

  Color _getAudienceColor(String audience) {
    switch (audience) {
      case 'students':
        return Colors.blue;
      case 'parents':
        return Colors.teal;
      case 'institutions':
        return Colors.indigo;
      case 'mentors':
        return Colors.orange;
      default:
        return Colors.deepPurple;
    }
  }
}
