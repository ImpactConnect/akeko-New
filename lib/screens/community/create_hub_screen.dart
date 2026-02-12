import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:image_picker/image_picker.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'dart:io';
import '../../services/community_service.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../models/community_hub_model.dart';

import 'package:cloud_firestore/cloud_firestore.dart';

class CreateHubScreen extends StatefulWidget {
  final CommunityHub? existingHub; // If provided, we are in Edit mode

  const CreateHubScreen({Key? key, this.existingHub}) : super(key: key);

  @override
  State<CreateHubScreen> createState() => _CreateHubScreenState();
}

class _CreateHubScreenState extends State<CreateHubScreen> {
  final _formKey = GlobalKey<FormState>();
  final _communityService = CommunityService();
  final _picker = ImagePicker();

  late String _name;
  late String _description;
  late String _coverImageUrl;
  late String _iconUrl;
  late bool _isPrivate;
  late List<String> _topics;
  final TextEditingController _topicController = TextEditingController();

  File? _iconFile;
  File? _coverFile;

  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    // Initialize fields based on existingHub or defaults
    _name = widget.existingHub?.name ?? '';
    _description = widget.existingHub?.description ?? '';
    _coverImageUrl = widget.existingHub?.coverImageUrl ?? '';
    _iconUrl = widget.existingHub?.iconUrl ?? '';
    _isPrivate = widget.existingHub?.isPrivate ?? false;
    _topics = widget.existingHub != null
        ? List.from(widget.existingHub!.topics)
        : [];
  }

  Future<void> _pickImage(bool isIcon) async {
    final XFile? pickedFile = await _picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1024,
      maxHeight: 1024,
    );

    if (pickedFile != null) {
      final file = File(pickedFile.path);
      final sizeInBytes = await file.length();
      final sizeInMB = sizeInBytes / (1024 * 1024);

      if (sizeInMB > 3) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Image must be less than 3MB')),
          );
        }
        return;
      }

      setState(() {
        if (isIcon) {
          _iconFile = file;
          // Don't clear URL immediately if editing, just override visual
        } else {
          _coverFile = file;
        }
      });
    }
  }

  Future<String?> _uploadImage(File file, String folder) async {
    try {
      final String fileName =
          '${DateTime.now().millisecondsSinceEpoch}_${file.path.split('/').last}';
      final Reference ref = FirebaseStorage.instance.ref().child(
        '$folder/$fileName',
      );

      final UploadTask uploadTask = ref.putFile(file);
      final TaskSnapshot snapshot = await uploadTask;
      return await snapshot.ref.getDownloadURL();
    } catch (e) {
      print('Error uploading image: $e');
      return null;
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_topics.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please add at least one topic')),
      );
      return;
    }

    _formKey.currentState!.save();
    setState(() => _isLoading = true);

    try {
      final user = FirebaseAuth.instance.currentUser;
      if (user == null) throw Exception('User not signed in');

      // Debug: Check user role
      final userDoc = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();
      final role = userDoc.data()?['role'];
      debugPrint(
        'Attempting to create/update hub. UserID: ${user.uid}, Role: $role',
      );

      // Upload images if selected
      if (_iconFile != null) {
        final url = await _uploadImage(
          _iconFile!,
          'community_hubs/${widget.existingHub?.id ?? user.uid}',
        );
        if (url != null) _iconUrl = url;
      }
      if (_coverFile != null) {
        final url = await _uploadImage(
          _coverFile!,
          'community_hubs/${widget.existingHub?.id ?? user.uid}',
        );
        if (url != null) _coverImageUrl = url;
      }

      // Use default icons if NEW and still empty
      if (widget.existingHub == null) {
        if (_iconUrl.isEmpty) {
          _iconUrl = 'https://cdn-icons-png.flaticon.com/512/1005/1005141.png';
        }
        if (_coverImageUrl.isEmpty) {
          _coverImageUrl =
              'https://images.unsplash.com/photo-1517694712202-14dd9538aa97';
        }
      }

      if (widget.existingHub != null) {
        // UPDATE
        await _communityService.updateHub(
          hubId: widget.existingHub!.id,
          name: _name,
          description: _description,
          iconUrl: _iconUrl,
          coverImageUrl: _coverImageUrl,
          topics: _topics,
          // We generally don't change creatorId or isPrivate easily, but for now allows
        );
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Hub updated successfully!')),
          );
          Navigator.pop(context);
        }
      } else {
        // CREATE
        await _communityService.createHub(
          name: _name,
          description: _description,
          iconUrl: _iconUrl,
          coverImageUrl: _coverImageUrl,
          topics: _topics,
          isPrivate: _isPrivate,
          creatorId: user.uid,
        );
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Hub created successfully!')),
          );
          Navigator.pop(context);
        }
      }
    } catch (e) {
      debugPrint('❌ UI Error in _submit: $e');
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _addTopic() {
    final topic = _topicController.text.trim();
    if (topic.isNotEmpty && !_topics.contains(topic)) {
      setState(() {
        _topics.add(topic);
        _topicController.clear();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final isEditing = widget.existingHub != null;

    return GradientScaffold(
      body: Scaffold(
        backgroundColor: Colors.transparent,
        appBar: AppBar(
          title: Text(isEditing ? 'Edit Hub' : 'Create New Hub'),
          backgroundColor: Colors.transparent,
        ),
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _buildSectionTitle('Hub Details'),
                TextFormField(
                  initialValue: _name,
                  decoration: const InputDecoration(
                    labelText: 'Hub Name',
                    hintText: 'e.g. Mobile Dev Mentorship',
                    border: OutlineInputBorder(),
                    filled: true,
                  ),
                  validator: (v) => v!.isEmpty ? 'Name is required' : null,
                  onSaved: (v) => _name = v!.trim(),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  initialValue: _description,
                  decoration: const InputDecoration(
                    labelText: 'Description',
                    hintText: 'What is this hub about?',
                    border: OutlineInputBorder(),
                    filled: true,
                  ),
                  maxLines: 3,
                  validator: (v) =>
                      v!.isEmpty ? 'Description is required' : null,
                  onSaved: (v) => _description = v!.trim(),
                ),

                const SizedBox(height: 24),
                _buildSectionTitle('Visuals'),

                // Icon Picker
                Row(
                  children: [
                    InkWell(
                      onTap: () => _pickImage(true),
                      child: Container(
                        width: 80,
                        height: 80,
                        decoration: BoxDecoration(
                          color: Colors.grey[200],
                          shape: BoxShape.circle,
                          image: _iconFile != null
                              ? DecorationImage(
                                  image: FileImage(_iconFile!),
                                  fit: BoxFit.cover,
                                )
                              : _iconUrl.isNotEmpty
                              ? DecorationImage(
                                  image: NetworkImage(_iconUrl),
                                  fit: BoxFit.cover,
                                )
                              : null,
                        ),
                        child: _iconFile == null && _iconUrl.isEmpty
                            ? const Icon(Icons.add_a_photo, color: Colors.grey)
                            : null,
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Text(
                        isEditing
                            ? 'Tap to update Icon'
                            : 'Tap to upload Hub Icon (Max 3MB)',
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // Cover Image Picker
                InkWell(
                  onTap: () => _pickImage(false),
                  child: Container(
                    height: 150,
                    decoration: BoxDecoration(
                      color: Colors.grey[200],
                      borderRadius: BorderRadius.circular(12),
                      image: _coverFile != null
                          ? DecorationImage(
                              image: FileImage(_coverFile!),
                              fit: BoxFit.cover,
                            )
                          : _coverImageUrl.isNotEmpty
                          ? DecorationImage(
                              image: NetworkImage(_coverImageUrl),
                              fit: BoxFit.cover,
                            )
                          : null,
                    ),
                    child: _coverFile == null && _coverImageUrl.isEmpty
                        ? Center(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                const Icon(
                                  Icons.add_photo_alternate,
                                  size: 40,
                                  color: Colors.grey,
                                ),
                                Text(
                                  isEditing
                                      ? 'Tap to update Cover'
                                      : 'Tap to upload Cover Image (Max 3MB)',
                                ),
                              ],
                            ),
                          )
                        : null,
                  ),
                ),

                const SizedBox(height: 24),
                // Only allow setting Privacy on creation to avoid logical issues with existing members
                // OR allow it but warn. For now, let's keep it editable.
                _buildSectionTitle('Privacy'),
                SwitchListTile(
                  title: const Text('Private Hub'),
                  subtitle: const Text(
                    'Only members can see content. Users must request to join.',
                  ),
                  value: _isPrivate,
                  onChanged: (val) => setState(() => _isPrivate = val),
                  activeColor: Theme.of(context).primaryColor,
                ),

                const SizedBox(height: 24),
                _buildSectionTitle('Topics'),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _topicController,
                        decoration: const InputDecoration(
                          labelText: 'Add Topic',
                          hintText: 'e.g. Flutter',
                          border: OutlineInputBorder(),
                          filled: true,
                        ),
                        onSubmitted: (_) => _addTopic(),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton(
                      icon: const Icon(Icons.add_circle, size: 32),
                      color: Theme.of(context).primaryColor,
                      onPressed: _addTopic,
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: _topics
                      .map(
                        (t) => Chip(
                          label: Text(t),
                          onDeleted: () => setState(() => _topics.remove(t)),
                        ),
                      )
                      .toList(),
                ),

                const SizedBox(height: 32),
                ElevatedButton(
                  onPressed: _isLoading ? null : _submit,
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  child: _isLoading
                      ? const CircularProgressIndicator(color: Colors.white)
                      : Text(
                          isEditing ? 'Update Hub' : 'Create Hub',
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSectionTitle(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Text(
        title,
        style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
      ),
    );
  }
}
