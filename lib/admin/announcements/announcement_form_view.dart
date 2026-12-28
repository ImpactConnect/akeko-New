import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import '../../models/announcement_model.dart';
import '../shared/admin_components.dart';

class AnnouncementFormView extends StatefulWidget {
  final AnnouncementModel? announcement;

  const AnnouncementFormView({super.key, this.announcement});

  @override
  State<AnnouncementFormView> createState() => _AnnouncementFormViewState();
}

class _AnnouncementFormViewState extends State<AnnouncementFormView> {
  final _formKey = GlobalKey<FormState>();

  late TextEditingController _titleController;
  late TextEditingController _contentController;
  late TextEditingController _imageUrlController;
  late TextEditingController _videoUrlController;
  late TextEditingController _actionTextController;
  late TextEditingController _actionUrlController;
  late TextEditingController _minVersionController;
  late TextEditingController _maxVersionController;

  late DateTime _validFrom;
  late DateTime _validTo;
  AnnouncementPriority _priority = AnnouncementPriority.info;
  AnnouncementActionType _actionType = AnnouncementActionType.none;

  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    final a = widget.announcement;
    _titleController = TextEditingController(text: a?.title);
    _contentController = TextEditingController(text: a?.content);
    _imageUrlController = TextEditingController(text: a?.imageUrl);
    _videoUrlController = TextEditingController(text: a?.videoUrl);
    _actionTextController = TextEditingController(text: a?.actionText);
    _actionUrlController = TextEditingController(text: a?.actionUrl);
    _minVersionController = TextEditingController(text: a?.minAppVersion);
    _maxVersionController = TextEditingController(text: a?.maxAppVersion);

    _validFrom = a?.validFrom ?? DateTime.now();
    _validTo = a?.validTo ?? DateTime.now().add(const Duration(days: 7));
    _priority = a?.priority ?? AnnouncementPriority.info;
    _actionType = a?.actionType ?? AnnouncementActionType.none;
  }

  @override
  void dispose() {
    _titleController.dispose();
    _contentController.dispose();
    _imageUrlController.dispose();
    _videoUrlController.dispose();
    _actionTextController.dispose();
    _actionUrlController.dispose();
    _minVersionController.dispose();
    _maxVersionController.dispose();
    super.dispose();
  }

  Future<void> _selectDate(BuildContext context, bool isFrom) async {
    final initialDate = isFrom ? _validFrom : _validTo;
    final picked = await showDatePicker(
      context: context,
      initialDate: initialDate,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );

    if (picked != null) {
      setState(() {
        if (isFrom) {
          _validFrom = DateTime(picked.year, picked.month, picked.day, 0, 0, 0);
          if (_validTo.isBefore(_validFrom)) {
            final end = _validFrom.add(const Duration(days: 7));
            _validTo = DateTime(end.year, end.month, end.day, 23, 59, 59);
          }
        } else {
          _validTo = DateTime(picked.year, picked.month, picked.day, 23, 59, 59);
        }
      });
    }
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;

    if (_validTo.isBefore(_validFrom)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('End date must be after Start date')),
      );
      return;
    }

    if (_actionType != AnnouncementActionType.none &&
        (_actionTextController.text.trim().isEmpty ||
            _actionUrlController.text.trim().isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Button Text and Action URL / Route are required when Action Type is set.'),
        ),
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      final id = widget.announcement?.id; // If null, auto-id will be used

      final data = {
        'title': _titleController.text.trim(),
        'content': _contentController.text.trim(),
        'imageUrl': _imageUrlController.text.trim().isEmpty
            ? null
            : _imageUrlController.text.trim(),
        'videoUrl': _videoUrlController.text.trim().isEmpty
            ? null
            : _videoUrlController.text.trim(),
        'actionText': _actionTextController.text.trim().isEmpty
            ? null
            : _actionTextController.text.trim(),
        'actionUrl': _actionUrlController.text.trim().isEmpty
            ? null
            : _actionUrlController.text.trim(),
        'actionType': _actionType.name,
        'minAppVersion': _minVersionController.text.trim().isEmpty
            ? null
            : _minVersionController.text.trim(),
        'maxAppVersion': _maxVersionController.text.trim().isEmpty
            ? null
            : _maxVersionController.text.trim(),
        'validFrom': Timestamp.fromDate(_validFrom),
        'validTo': Timestamp.fromDate(_validTo),
        'priority': _priority.name,
      };

      if (id != null) {
        await FirebaseFirestore.instance
            .collection('announcements')
            .doc(id)
            .update(data);
      } else {
        await FirebaseFirestore.instance.collection('announcements').add(data);
      }

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Announcement saved successfully!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.announcement == null
              ? 'Create Announcement'
              : 'Edit Announcement',
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Basic Info Card
              _buildSectionCard('Basic Info', [
                TextFormField(
                  controller: _titleController,
                  decoration: const InputDecoration(
                    labelText: 'Title',
                    border: OutlineInputBorder(),
                  ),
                  validator: (v) => v == null || v.isEmpty ? 'Required' : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _contentController,
                  maxLines: 5,
                  decoration: const InputDecoration(
                    labelText: 'Content (Markdown supported)',
                    border: OutlineInputBorder(),
                    alignLabelWithHint: true,
                  ),
                  validator: (v) => v == null || v.isEmpty ? 'Required' : null,
                ),
              ]),

              const SizedBox(height: 24),

              // Targeting & Priority
              _buildSectionCard('Targeting & Schedule', [
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<AnnouncementPriority>(
                        value: _priority,
                        decoration: const InputDecoration(
                          labelText: 'Priority',
                          border: OutlineInputBorder(),
                        ),
                        items: AnnouncementPriority.values
                            .map(
                              (e) => DropdownMenuItem(
                                value: e,
                                child: Text(e.name.toUpperCase()),
                              ),
                            )
                            .toList(),
                        onChanged: (v) => setState(() => _priority = v!),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: InkWell(
                        onTap: () => _selectDate(context, true),
                        child: InputDecorator(
                          decoration: const InputDecoration(
                            labelText: 'Valid From',
                            border: OutlineInputBorder(),
                          ),
                          child: Text(
                            DateFormat('MMM d, yyyy').format(_validFrom),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: InkWell(
                        onTap: () => _selectDate(context, false),
                        child: InputDecorator(
                          decoration: const InputDecoration(
                            labelText: 'Valid To',
                            border: OutlineInputBorder(),
                          ),
                          child: Text(
                            DateFormat('MMM d, yyyy').format(_validTo),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        controller: _minVersionController,
                        decoration: const InputDecoration(
                          labelText: 'Min App Version (e.g. 1.0.0)',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: TextFormField(
                        controller: _maxVersionController,
                        decoration: const InputDecoration(
                          labelText: 'Max App Version',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                  ],
                ),
              ]),

              const SizedBox(height: 24),

              // Media & Action
              _buildSectionCard('Media & Action', [
                TextFormField(
                  controller: _imageUrlController,
                  decoration: const InputDecoration(
                    labelText: 'Image URL (Optional)',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _videoUrlController,
                  decoration: const InputDecoration(
                    labelText: 'Video URL (Optional)',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      flex: 1,
                      child: DropdownButtonFormField<AnnouncementActionType>(
                        value: _actionType,
                        decoration: const InputDecoration(
                          labelText: 'Action Type',
                          border: OutlineInputBorder(),
                        ),
                        items: AnnouncementActionType.values
                            .map(
                              (e) => DropdownMenuItem(
                                value: e,
                                child: Text(e.name),
                              ),
                            )
                            .toList(),
                        onChanged: (v) => setState(() => _actionType = v!),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      flex: 2,
                      child: TextFormField(
                        controller: _actionTextController,
                        decoration: const InputDecoration(
                          labelText: 'Button Text',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _actionUrlController,
                  decoration: const InputDecoration(
                    labelText: 'Action URL / Route',
                    border: OutlineInputBorder(),
                  ),
                ),
                if (_actionType == AnnouncementActionType.route) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: AdminAppRoutes.destinations
                        .where((d) => d.$1.isNotEmpty)
                        .take(8)
                        .map((d) => ActionChip(
                              label: Text(d.$2, style: const TextStyle(fontSize: 11)),
                              visualDensity: VisualDensity.compact,
                              onPressed: () => setState(
                                () => _actionUrlController.text = d.$1,
                              ),
                            ))
                        .toList(),
                  ),
                ],
              ]),

              const SizedBox(height: 32),

              SizedBox(
                width: double.infinity,
                height: 50,
                child: ElevatedButton.icon(
                  onPressed: _isLoading ? null : _save,
                  icon: _isLoading
                      ? const SizedBox.shrink()
                      : const Icon(Icons.save),
                  label: _isLoading
                      ? const CircularProgressIndicator(color: Colors.white)
                      : const Text('Save Announcement'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.deepPurple,
                    foregroundColor: Colors.white,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSectionCard(String title, List<Widget> children) {
    return Card(
      elevation: 2,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Colors.deepPurple,
              ),
            ),
            const Divider(),
            const SizedBox(height: 16),
            ...children,
          ],
        ),
      ),
    );
  }
}
