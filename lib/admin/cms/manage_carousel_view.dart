import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:image_picker/image_picker.dart';
import 'dart:typed_data';

class ManageCarouselView extends StatefulWidget {
  const ManageCarouselView({super.key});

  @override
  State<ManageCarouselView> createState() => _ManageCarouselViewState();
}

class _ManageCarouselViewState extends State<ManageCarouselView> {
  bool _isLoading = false;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(32.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Manage Carousel',
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
              ),
              FilledButton.icon(
                onPressed: () => _showEditDialog(context),
                icon: const Icon(Icons.add),
                label: const Text('Add Slide'),
              ),
            ],
          ),
          const SizedBox(height: 24),
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: FirebaseFirestore.instance
                  .collection('featured_content')
                  .orderBy('priority')
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(child: Text('Error: ${snapshot.error}'));
                }

                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                final docs = snapshot.data?.docs ?? [];

                if (docs.isEmpty) {
                  return const Center(child: Text('No slides found. Add one to get started.'));
                }

                return ListView.separated(
                  itemCount: docs.length,
                  separatorBuilder: (context, index) => const SizedBox(height: 12),
                  itemBuilder: (context, index) {
                    final doc = docs[index];
                    final data = doc.data() as Map<String, dynamic>;
                    
                    return Card(
                      child: ListTile(
                        leading: Container(
                          width: 80,
                          height: 50,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(4),
                            color: Colors.grey[200],
                            image: data['imageUrl'] != null
                                ? DecorationImage(
                                    image: NetworkImage(data['imageUrl']),
                                    fit: BoxFit.cover,
                                  )
                                : null,
                          ),
                          child: data['imageUrl'] == null
                              ? const Icon(Icons.image_not_supported)
                              : null,
                        ),
                        title: Text(data['title'] ?? 'Untitled'),
                        subtitle: Text(
                          'Priority: ${data['priority'] ?? 0} • ${data['isActive'] == true ? 'Active' : 'Inactive'} • Type: ${data['linkType'] ?? 'N/A'}',
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            IconButton(
                              icon: const Icon(Icons.edit),
                              onPressed: () => _showEditDialog(context, doc: doc),
                            ),
                            IconButton(
                              icon: const Icon(Icons.delete, color: Colors.red),
                              onPressed: () => _deleteSlide(doc.id),
                            ),
                          ],
                        ),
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

  Future<void> _deleteSlide(String docId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Slide'),
        content: const Text('Are you sure you want to delete this slide?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      await FirebaseFirestore.instance
          .collection('featured_content')
          .doc(docId)
          .delete();
      
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Slide deleted')),
        );
      }
    }
  }

  void _showEditDialog(BuildContext context, {DocumentSnapshot? doc}) {
    showDialog(
      context: context,
      builder: (context) => _EditSlideDialog(doc: doc),
    );
  }
}

class _EditSlideDialog extends StatefulWidget {
  final DocumentSnapshot? doc;

  const _EditSlideDialog({this.doc});

  @override
  State<_EditSlideDialog> createState() => _EditSlideDialogState();
}

class _EditSlideDialogState extends State<_EditSlideDialog> {
  final _formKey = GlobalKey<FormState>();
  late TextEditingController _titleController;
  late TextEditingController _priorityController;
  late TextEditingController _linkValueController;
  late TextEditingController _imageUrlController;
  
  String _linkType = 'internal'; // internal or external
  bool _isActive = true;
  final Set<String> _targetRoles = {'student'};
  final Set<String> _targetEducationLevels = {'Secondary', 'Undergraduate', 'Graduate'};
  String? _imageUrl; // The final URL to save
  Uint8List? _newImageBytes; // For upload
  bool _isUploading = false;
  bool _useUrlInput = false;

  @override
  void initState() {
    super.initState();
    final data = widget.doc?.data() as Map<String, dynamic>?;
    
    _titleController = TextEditingController(text: data?['title'] ?? '');
    _priorityController = TextEditingController(text: (data?['priority'] ?? 0).toString());
    _linkValueController = TextEditingController(text: data?['linkValue'] ?? '');
    _imageUrlController = TextEditingController();
    
    _linkType = data?['linkType'] ?? 'internal';
    _isActive = data?['isActive'] ?? true;
    _imageUrl = data?['imageUrl'];
    if (data?['targetRoles'] is List && (data!['targetRoles'] as List).isNotEmpty) {
      _targetRoles
        ..clear()
        ..addAll((data['targetRoles'] as List).map((e) => e.toString()));
    }
    if (data?['targetEducationLevels'] is List &&
        (data!['targetEducationLevels'] as List).isNotEmpty) {
      _targetEducationLevels
        ..clear()
        ..addAll((data['targetEducationLevels'] as List).map((e) => e.toString()));
    }
    
    // If editing and has URL, default to showing it
    if (_imageUrl != null) {
      _imageUrlController.text = _imageUrl!;
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _priorityController.dispose();
    _linkValueController.dispose();
    _imageUrlController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(source: ImageSource.gallery);
    if (picked != null) {
      final bytes = await picked.readAsBytes();
      setState(() {
        _newImageBytes = bytes;
        _useUrlInput = false;
      });
    }
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (_isUploading) return;

    setState(() => _isUploading = true);

    try {
      String? finalUrl = _imageUrl;

      // Logic:
      // 1. If Upload selected (_newImageBytes != null), upload it.
      // 2. Else if URL Input selected, use text field value.
      // 3. Keep existing if neither (existing logic usually holds _imageUrl).

      if (_newImageBytes != null) {
        final ref = FirebaseStorage.instance
            .ref()
            .child('featured_content')
            .child('slide_${DateTime.now().millisecondsSinceEpoch}.png');
        
        await ref.putData(_newImageBytes!, SettableMetadata(contentType: 'image/png'));
        finalUrl = await ref.getDownloadURL();
      } else if (_useUrlInput && _imageUrlController.text.isNotEmpty) {
        finalUrl = _imageUrlController.text.trim();
      }
      // If we are not uploading and not using a new URL input, 'finalUrl' remains the old 'imageUrl' 
      // which is correct.

      final data = {
        'title': _titleController.text.trim(),
        'priority': int.tryParse(_priorityController.text) ?? 0,
        'linkType': _linkType,
        'linkValue': _linkValueController.text.trim(),
        'isActive': _isActive,
        'targetRoles': _targetRoles.toList(),
        'targetEducationLevels': _targetEducationLevels.toList(),
        'imageUrl': finalUrl,
        'updatedAt': FieldValue.serverTimestamp(),
      };

      if (widget.doc != null) {
        await widget.doc!.reference.update(data);
      } else {
        // Create new
        data['createdAt'] = FieldValue.serverTimestamp(); // Can't add FieldValue to map directly if type is Map<String, dynamic> in update
        // Actually, just save it.
        await FirebaseFirestore.instance.collection('featured_content').add(data);
      }

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Slide saved successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isUploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 600, maxHeight: 800),
        padding: const EdgeInsets.all(24),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                widget.doc != null ? 'Edit Slide' : 'Add New Slide',
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 16),
              Expanded(
                child: SingleChildScrollView(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Active Switch
                      SwitchListTile(
                        title: const Text('Active'),
                        value: _isActive,
                        onChanged: (v) => setState(() => _isActive = v),
                        contentPadding: EdgeInsets.zero,
                      ),
                      
                      // Priority
                      TextFormField(
                        controller: _priorityController,
                        decoration: const InputDecoration(
                          labelText: 'Priority (Order)', 
                          hintText: 'e.g. 1, 2, 3',
                          border: OutlineInputBorder(),
                        ),
                        keyboardType: TextInputType.number,
                        validator: (v) => v!.isEmpty ? 'Required' : null,
                      ),
                      const SizedBox(height: 16),
                      
                      // Title
                      TextFormField(
                        controller: _titleController,
                        decoration: const InputDecoration(labelText: 'Title', border: OutlineInputBorder()),
                        validator: (v) => v!.isEmpty ? 'Required' : null,
                      ),
                      const SizedBox(height: 16),

                      // Image Section
                      const Text('Slide Image', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 8),
                      
                      // Toggle Source
                      Row(
                        children: [
                          ChoiceChip(
                            label: const Text('Upload'),
                            selected: !_useUrlInput,
                            onSelected: (selected) => setState(() => _useUrlInput = false),
                          ),
                          const SizedBox(width: 12),
                          ChoiceChip(
                            label: const Text('Image URL'),
                            selected: _useUrlInput,
                            onSelected: (selected) => setState(() => _useUrlInput = true),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),

                      if (_useUrlInput)
                        TextFormField(
                          controller: _imageUrlController,
                          decoration: const InputDecoration(
                            labelText: 'Image URL',
                            border: OutlineInputBorder(),
                            hintText: 'https://example.com/image.png'
                          ),
                          onChanged: (v) => setState(() {}), // Update preview
                        )
                      else
                        Row(
                          children: [
                            FilledButton.icon(
                              onPressed: _pickImage,
                              icon: const Icon(Icons.upload),
                              label: const Text('Choose Image'),
                            ),
                            if (_newImageBytes != null)
                              Padding(
                                padding: const EdgeInsets.only(left: 12),
                                child: Text('Image selected (${(_newImageBytes!.length / 1024).toStringAsFixed(1)} KB)'),
                              ),
                          ],
                        ),
                      
                      const SizedBox(height: 12),
                      
                      // Preview
                      Container(
                        height: 150,
                        width: double.infinity,
                        decoration: BoxDecoration(
                          border: Border.all(color: Colors.grey.shade300),
                          borderRadius: BorderRadius.circular(8),
                          color: Colors.grey.shade100,
                        ),
                        alignment: Alignment.center,
                        child: _newImageBytes != null
                            ? Image.memory(_newImageBytes!, fit: BoxFit.cover)
                            : (_useUrlInput && _imageUrlController.text.isNotEmpty)
                                ? Image.network(
                                    _imageUrlController.text, 
                                    fit: BoxFit.cover,
                                    errorBuilder: (_,__,___) => const Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        Icon(Icons.broken_image, color: Colors.grey),
                                        Text('Invalid URL', style: TextStyle(color: Colors.grey)),
                                      ],
                                    ),
                                  )
                                : (_imageUrl != null && !_useUrlInput) 
                                    ? Image.network(_imageUrl!, fit: BoxFit.cover)
                                    : const Column(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        children: [
                                          Icon(Icons.image, size: 40, color: Colors.grey),
                                          Text('No Image Preview', style: TextStyle(color: Colors.grey)),
                                        ],
                                      ),
                      ),

                      const SizedBox(height: 16),
                      const Text('Audience Targeting', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: ['student', 'parent', 'institution_admin', 'mentor'].map((r) {
                          return FilterChip(
                            label: Text(r.replaceAll('_', ' '), style: const TextStyle(fontSize: 11)),
                            selected: _targetRoles.contains(r),
                            onSelected: (v) => setState(() {
                              if (v) {
                                _targetRoles.add(r);
                              } else {
                                _targetRoles.remove(r);
                              }
                            }),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: ['Secondary', 'Undergraduate', 'Graduate'].map((lvl) {
                          return FilterChip(
                            label: Text(lvl, style: const TextStyle(fontSize: 11)),
                            selected: _targetEducationLevels.contains(lvl),
                            onSelected: (v) => setState(() {
                              if (v) {
                                _targetEducationLevels.add(lvl);
                              } else {
                                _targetEducationLevels.remove(lvl);
                              }
                            }),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 16),
                      const Divider(),
                      const SizedBox(height: 16),
                      
                      // Action / Link
                      const Text('Action on Tap', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              decoration: const InputDecoration(labelText: 'Type', border: OutlineInputBorder()),
                              value: _linkType,
                              items: const [
                                DropdownMenuItem(value: 'internal', child: Text('App Route')),
                                DropdownMenuItem(value: 'external', child: Text('Web Link')),
                              ],
                              onChanged: (v) => setState(() => _linkType = v!),
                            ),
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            flex: 2,
                            child: TextFormField(
                              controller: _linkValueController,
                              decoration: InputDecoration(
                                labelText: _linkType == 'internal' ? 'Route (e.g. /home)' : 'URL (https://...)',
                                border: const OutlineInputBorder(),
                                hintText: _linkType == 'internal' ? '/scholarship/list' : 'https://google.com',
                              ),
                              validator: (v) => v!.isEmpty ? 'Required' : null,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Cancel'),
                  ),
                  const SizedBox(width: 12),
                  FilledButton(
                    onPressed: _isUploading ? null : _save,
                    child: _isUploading 
                        ? const SizedBox(
                            width: 20, 
                            height: 20, 
                            child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2)
                          )
                        : const Text('Save Slide'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
