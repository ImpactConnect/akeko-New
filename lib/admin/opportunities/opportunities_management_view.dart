import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';

/// Admin view for managing scholarship/opportunity posts
class OpportunitiesManagementView extends StatefulWidget {
  const OpportunitiesManagementView({super.key});

  @override
  State<OpportunitiesManagementView> createState() =>
      _OpportunitiesManagementViewState();
}

class _OpportunitiesManagementViewState
    extends State<OpportunitiesManagementView> {
  final _db = FirebaseFirestore.instance;
  final _searchController = TextEditingController();
  String _searchQuery = '';
  String? _categoryFilter;

  // Available categories
  final List<String> _categories = [
    'All',
    'Technology',
    'Science',
    'Engineering',
    'Entrepreneurship',
    'General',
    'Arts',
    'Medicine',
    'Law',
    'Business',
  ];

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Column(
        children: [
          // Header with search and filters
          Container(
            padding: const EdgeInsets.all(16),
            color: Theme.of(context).colorScheme.surfaceContainerLowest,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      Icons.school_outlined,
                      size: 26,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    const SizedBox(width: 12),
                    Text(
                      'Opportunities Management',
                      style: Theme.of(context).textTheme.headlineSmall
                          ?.copyWith(fontWeight: FontWeight.bold),
                    ),
                    const Spacer(),
                    FilledButton.icon(
                      onPressed: () => _showOpportunityForm(context),
                      icon: const Icon(Icons.add),
                      label: const Text('Add Opportunity'),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _searchController,
                        decoration: InputDecoration(
                          hintText: 'Search by title or organization...',
                          prefixIcon: const Icon(Icons.search),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                          filled: true,
                          fillColor: Colors.white,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 12,
                          ),
                        ),
                        onChanged: (val) =>
                            setState(() => _searchQuery = val.toLowerCase()),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _categoryFilter,
                        decoration: InputDecoration(
                          labelText: 'Category',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                          filled: true,
                          fillColor: Colors.white,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 12,
                          ),
                        ),
                        items: _categories.map((cat) {
                          return DropdownMenuItem(
                            value: cat == 'All' ? null : cat,
                            child: Text(cat),
                          );
                        }).toList(),
                        onChanged: (val) =>
                            setState(() => _categoryFilter = val),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          // Opportunities list
          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: _db.collection('opportunities').snapshots(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return Center(
                    child: Text(
                      'Failed to load opportunities: ${snapshot.error}',
                      style: const TextStyle(color: Colors.red),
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
                        Icon(
                          Icons.school_outlined,
                          size: 64,
                          color: Colors.grey.shade400,
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'No opportunities found',
                          style: TextStyle(
                            fontSize: 18,
                            color: Colors.grey.shade600,
                          ),
                        ),
                        const SizedBox(height: 8),
                        ElevatedButton.icon(
                          onPressed: () => _showOpportunityForm(context),
                          icon: const Icon(Icons.add),
                          label: const Text('Add First Opportunity'),
                        ),
                      ],
                    ),
                  );
                }

                // Filter opportunities
                var docs = snapshot.data!.docs.where((doc) {
                  final data = doc.data() as Map<String, dynamic>;
                  final title = (data['title'] ?? '').toString().toLowerCase();
                  final org =
                      (data['organization'] ?? data['institution'] ?? '')
                          .toString()
                          .toLowerCase();

                  // Search filter
                  if (_searchQuery.isNotEmpty &&
                      !title.contains(_searchQuery) &&
                      !org.contains(_searchQuery)) {
                    return false;
                  }

                  // Category filter
                  if (_categoryFilter != null &&
                      data['category'] != _categoryFilter) {
                    return false;
                  }

                  return true;
                }).toList();

                return ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: docs.length + 1,
                  itemBuilder: (context, index) {
                    if (index == 0) {
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Text(
                          '${docs.length} opportunities',
                          style: TextStyle(color: Colors.grey.shade600),
                        ),
                      );
                    }
                    final doc = docs[index - 1];
                    final data = doc.data() as Map<String, dynamic>;
                    return _buildOpportunityCard(context, doc.id, data);
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOpportunityCard(
    BuildContext context,
    String id,
    Map<String, dynamic> data,
  ) {
    final title = data['title']?.toString() ?? 'Untitled';
    final org =
        data['organization']?.toString() ??
        data['institution']?.toString() ??
        '—';
    final category = data['category']?.toString() ?? '—';

    // Parse deadline - can be Timestamp, string, or null
    final deadlineRaw = data['deadline'];
    DateTime? deadlineDate;
    String deadlineStr = 'No deadline';
    if (deadlineRaw != null) {
      if (deadlineRaw is Timestamp) {
        deadlineDate = deadlineRaw.toDate();
      } else if (deadlineRaw is String && deadlineRaw.isNotEmpty) {
        deadlineDate = DateTime.tryParse(deadlineRaw);
      }
      if (deadlineDate != null) {
        deadlineStr = DateFormat('MMM dd, yyyy').format(deadlineDate);
      }
    }
    final thumbnailUrl = data['thumbnailUrl']?.toString();
    final status = (data['status'] ?? 'active').toString().toLowerCase();
    final isExpired =
        deadlineDate != null && deadlineDate.isBefore(DateTime.now());

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 2,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Thumbnail
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: thumbnailUrl != null && thumbnailUrl.isNotEmpty
                  ? Image.network(
                      thumbnailUrl,
                      width: 100,
                      height: 80,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => Container(
                        width: 100,
                        height: 80,
                        color: Colors.grey.shade200,
                        child: const Icon(Icons.image_not_supported),
                      ),
                    )
                  : Container(
                      width: 100,
                      height: 80,
                      color: Colors.deepPurple.shade50,
                      child: const Icon(Icons.school, color: Colors.deepPurple),
                    ),
            ),
            const SizedBox(width: 16),
            // Details
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          title,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (status != 'active') ...[
                        Container(
                          margin: const EdgeInsets.only(right: 6),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: status == 'draft'
                                ? Colors.amber.shade100
                                : Colors.grey.shade200,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            status.toUpperCase(),
                            style: TextStyle(
                              color: status == 'draft'
                                  ? Colors.amber.shade900
                                  : Colors.grey.shade700,
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      ],
                      if (isExpired)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.red.shade100,
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: const Text(
                            'EXPIRED',
                            style: TextStyle(
                              color: Colors.red,
                              fontSize: 10,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(org, style: TextStyle(color: Colors.grey.shade700)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      _infoChip(Icons.category, category),
                      if (data['type'] != null && data['type'].toString().isNotEmpty)
                        _infoChip(Icons.work_outline, data['type'].toString()),
                      _infoChip(Icons.calendar_today, deadlineStr),
                      if (data['amount'] != null && data['amount'].toString().isNotEmpty)
                        _infoChip(Icons.payments, data['amount'].toString()),
                    ],
                  ),
                ],
              ),
            ),
            // Actions
            Column(
              children: [
                IconButton(
                  icon: const Icon(Icons.edit, color: Colors.blue),
                  tooltip: 'Edit',
                  onPressed: () =>
                      _showOpportunityForm(context, id: id, data: data),
                ),
                IconButton(
                  icon: const Icon(Icons.delete, color: Colors.red),
                  tooltip: 'Delete',
                  onPressed: () => _confirmDelete(context, id, title),
                ),
                IconButton(
                  icon: const Icon(Icons.visibility, color: Colors.grey),
                  tooltip: 'Preview',
                  onPressed: () => _showPreview(context, data),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _infoChip(IconData icon, String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.grey.shade100,
        borderRadius: BorderRadius.circular(4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: Colors.grey.shade600),
          const SizedBox(width: 4),
          Text(
            text,
            style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmDelete(
    BuildContext context,
    String id,
    String title,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Opportunity?'),
        content: Text(
          'Are you sure you want to delete "$title"? This action cannot be undone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      try {
        await _db.collection('opportunities').doc(id).delete();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Opportunity deleted successfully')),
          );
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('Failed to delete: $e')));
        }
      }
    }
  }

  void _showPreview(BuildContext context, Map<String, dynamic> data) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(data['title']?.toString() ?? 'Opportunity'),
        content: SizedBox(
          width: 500,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (data['thumbnailUrl'] != null)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.network(
                      data['thumbnailUrl'].toString(),
                      height: 150,
                      width: double.infinity,
                      fit: BoxFit.cover,
                    ),
                  ),
                const SizedBox(height: 12),
                _previewField(
                  'Organization',
                  data['organization'] ?? data['institution'],
                ),
                _previewField('Category', data['category']),
                _previewField('Amount', data['amount']),
                _previewField('Country', data['country']),
                _previewField('Level', data['level']),
                _previewField('Fund Type', data['fundType']),
                _previewField('Description', data['description']),
                _previewField(
                  'Eligibility',
                  _formatListOrString(data['eligibility']),
                ),
                _previewField(
                  'Requirements',
                  _formatListOrString(data['requirements']),
                ),
                _previewField(
                  'Benefits',
                  _formatListOrString(data['benefits']),
                ),
                _previewField('Application Link', data['applicationLink']),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Widget _previewField(String label, dynamic value) {
    if (value == null || (value is String && value.isEmpty)) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontWeight: FontWeight.bold)),
          Text(value.toString()),
        ],
      ),
    );
  }

  String _formatListOrString(dynamic value) {
    if (value == null) return '';
    if (value is List) return value.join(', ');
    return value.toString();
  }

  void _showOpportunityForm(
    BuildContext context, {
    String? id,
    Map<String, dynamic>? data,
  }) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => _OpportunityFormDialog(
        id: id,
        initialData: data,
        categories: _categories.where((c) => c != 'All').toList(),
      ),
    );
  }
}

/// Dialog form for creating/editing opportunities
class _OpportunityFormDialog extends StatefulWidget {
  final String? id;
  final Map<String, dynamic>? initialData;
  final List<String> categories;

  const _OpportunityFormDialog({
    this.id,
    this.initialData,
    required this.categories,
  });

  @override
  State<_OpportunityFormDialog> createState() => _OpportunityFormDialogState();
}

class _OpportunityFormDialogState extends State<_OpportunityFormDialog> {
  final _formKey = GlobalKey<FormState>();
  final _db = FirebaseFirestore.instance;
  bool _saving = false;

  // Form controllers
  late final TextEditingController _titleCtrl;
  late final TextEditingController _orgCtrl;
  late final TextEditingController _descCtrl;
  late final TextEditingController _amountCtrl;
  late final TextEditingController _thumbnailCtrl;
  late final TextEditingController _linkCtrl;
  late final TextEditingController _eligibilityCtrl;
  late final TextEditingController _requirementsCtrl;
  late final TextEditingController _benefitsCtrl;
  late final TextEditingController _howToApplyCtrl;
  late final TextEditingController _countryCtrl;
  late final TextEditingController _levelCtrl;
  late final TextEditingController _fundTypeCtrl;
  late final TextEditingController _locationCtrl;
  late final TextEditingController _fieldCtrl;

  String? _selectedCategory;
  String _opportunityType = 'Scholarship';
  String _status = 'active';
  final Set<String> _targetLevels = {'Undergraduate', 'Graduate'};
  DateTime? _deadline;

  static const List<String> _oppTypes = [
    'Scholarship',
    'Internship',
    'Fellowship',
    'Job',
    'Competition',
  ];

  static const List<String> _fundTypePresets = [
    'Fully Funded',
    'Partially Funded',
    'Paid Stipend',
    'Self-Funded',
  ];

  static const List<String> _locationPresets = [
    'Local',
    'Abroad',
    'Remote',
    'Hybrid',
  ];

  static const List<String> _statusOptions = [
    'active',
    'draft',
    'archived',
  ];

  static const List<String> _edLevels = [
    'Secondary',
    'Undergraduate',
    'Graduate',
  ];

  bool get isEditing => widget.id != null;

  @override
  void initState() {
    super.initState();
    final d = widget.initialData ?? {};
    _titleCtrl = TextEditingController(text: d['title']?.toString() ?? '');
    _orgCtrl = TextEditingController(
      text: d['organization']?.toString() ?? d['institution']?.toString() ?? '',
    );
    _descCtrl = TextEditingController(text: d['description']?.toString() ?? '');
    _amountCtrl = TextEditingController(text: d['amount']?.toString() ?? '');
    _thumbnailCtrl = TextEditingController(
      text: d['thumbnailUrl']?.toString() ?? '',
    );
    _linkCtrl = TextEditingController(
      text: d['applicationLink']?.toString() ?? '',
    );
    _eligibilityCtrl = TextEditingController(
      text: _formatListOrString(d['eligibility']),
    );
    _requirementsCtrl = TextEditingController(
      text: _formatListOrString(d['requirements'] ?? d['qualification']),
    );
    _benefitsCtrl = TextEditingController(
      text: _formatListOrString(d['benefits']),
    );
    _howToApplyCtrl = TextEditingController(
      text:
          d['howToApply']?.toString() ??
          d['applicationInstructions']?.toString() ??
          '',
    );
    _countryCtrl = TextEditingController(text: d['country']?.toString() ?? '');
    _levelCtrl = TextEditingController(text: d['level']?.toString() ?? '');
    _fundTypeCtrl = TextEditingController(
      text: d['fundType']?.toString() ?? '',
    );
    _locationCtrl = TextEditingController(
      text: d['location']?.toString() ?? '',
    );
    _fieldCtrl = TextEditingController(text: _formatListOrString(d['field']));
    _selectedCategory = d['category']?.toString();
    final rawType = d['type']?.toString();
    if (rawType != null) {
      if (rawType.toLowerCase().contains('intern')) {
        _opportunityType = 'Internship';
      } else if (_oppTypes.contains(rawType)) {
        _opportunityType = rawType;
      }
    }
    final rawStatus = d['status']?.toString().toLowerCase();
    if (rawStatus != null && _statusOptions.contains(rawStatus)) {
      _status = rawStatus;
    }
    final rawTargets = d['targetEducationLevels'];
    if (rawTargets is List && rawTargets.isNotEmpty) {
      _targetLevels
        ..clear()
        ..addAll(rawTargets.map((e) => e.toString()));
    }
    // Parse deadline - can be Timestamp, string, or null
    final deadlineRaw = d['deadline'];
    if (deadlineRaw != null) {
      if (deadlineRaw is Timestamp) {
        _deadline = deadlineRaw.toDate();
      } else if (deadlineRaw is String && deadlineRaw.isNotEmpty) {
        _deadline = DateTime.tryParse(deadlineRaw);
      }
    }
  }

  String _formatListOrString(dynamic value) {
    if (value == null) return '';
    if (value is List) return value.join('\n');
    return value.toString();
  }

  List<String> _parseListFromText(String text) {
    return text
        .split('\n')
        .map((e) => e.trim())
        .where((e) => e.isNotEmpty)
        .toList();
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _orgCtrl.dispose();
    _descCtrl.dispose();
    _amountCtrl.dispose();
    _thumbnailCtrl.dispose();
    _linkCtrl.dispose();
    _eligibilityCtrl.dispose();
    _requirementsCtrl.dispose();
    _benefitsCtrl.dispose();
    _howToApplyCtrl.dispose();
    _countryCtrl.dispose();
    _levelCtrl.dispose();
    _fundTypeCtrl.dispose();
    _locationCtrl.dispose();
    _fieldCtrl.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _saving = true);

    try {
      final data = <String, dynamic>{
        'title': _titleCtrl.text.trim(),
        'organization': _orgCtrl.text.trim(),
        'description': _descCtrl.text.trim(),
        'amount': _amountCtrl.text.trim(),
        'thumbnailUrl': _thumbnailCtrl.text.trim(),
        'applicationLink': _linkCtrl.text.trim(),
        'eligibility': _parseListFromText(_eligibilityCtrl.text),
        'requirements': _parseListFromText(_requirementsCtrl.text),
        'benefits': _parseListFromText(_benefitsCtrl.text),
        'howToApply': _howToApplyCtrl.text.trim(),
        'country': _countryCtrl.text.trim(),
        'level': _levelCtrl.text.trim(),
        'type': _opportunityType,
        'targetEducationLevels': _targetLevels.toList(),
        'fundType': _fundTypeCtrl.text.trim(),
        'location': _locationCtrl.text.trim(),
        'field': _parseListFromText(_fieldCtrl.text),
        'category': _selectedCategory,
        'status': _status,
        'deadline': _deadline != null ? Timestamp.fromDate(_deadline!) : null,
        'updatedAt': FieldValue.serverTimestamp(),
      };

      if (isEditing) {
        await _db.collection('opportunities').doc(widget.id).update(data);
      } else {
        data['createdAt'] = FieldValue.serverTimestamp();
        data['postedAt'] = FieldValue.serverTimestamp();
        await _db.collection('opportunities').add(data);
      }

      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              isEditing ? 'Opportunity updated' : 'Opportunity created',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Failed to save: $e')));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Row(
        children: [
          Icon(isEditing ? Icons.edit : Icons.add, color: Colors.deepPurple),
          const SizedBox(width: 8),
          Text(isEditing ? 'Edit Opportunity' : 'Add Opportunity'),
        ],
      ),
      content: SizedBox(
        width: 700,
        child: Form(
          key: _formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Basic Info Section
                _sectionHeader('Basic Information'),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      flex: 2,
                      child: _textField(
                        controller: _titleCtrl,
                        label: 'Title *',
                        validator: (v) =>
                            v?.isEmpty == true ? 'Required' : null,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _textField(
                        controller: _orgCtrl,
                        label: 'Organization *',
                        validator: (v) =>
                            v?.isEmpty == true ? 'Required' : null,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _selectedCategory,
                        decoration: const InputDecoration(
                          labelText: 'Category',
                          border: OutlineInputBorder(),
                        ),
                        items: widget.categories.map((cat) {
                          return DropdownMenuItem(value: cat, child: Text(cat));
                        }).toList(),
                        onChanged: (val) =>
                            setState(() => _selectedCategory = val),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _textField(
                        controller: _amountCtrl,
                        label: 'Amount/Value',
                        hint: 'e.g., ₦500,000 or Full tuition',
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                _textField(
                  controller: _descCtrl,
                  label: 'Description',
                  maxLines: 3,
                ),

                const SizedBox(height: 16),
                _sectionHeader('Location & Details'),
                Row(
                  children: [
                    Expanded(
                      child: _textField(
                        controller: _countryCtrl,
                        label: 'Country',
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _locationPresets.contains(_locationCtrl.text.trim())
                            ? _locationCtrl.text.trim()
                            : null,
                        decoration: const InputDecoration(
                          labelText: 'Location Scope (Local / Abroad)',
                          border: OutlineInputBorder(),
                        ),
                        items: _locationPresets
                            .map((loc) => DropdownMenuItem(value: loc, child: Text(loc)))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _locationCtrl.text = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: _textField(
                        controller: _levelCtrl,
                        label: 'Level',
                        hint: 'e.g., Undergraduate, Masters',
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _fundTypePresets.contains(_fundTypeCtrl.text.trim())
                            ? _fundTypeCtrl.text.trim()
                            : null,
                        decoration: const InputDecoration(
                          labelText: 'Funding Type',
                          border: OutlineInputBorder(),
                        ),
                        items: _fundTypePresets
                            .map((ft) => DropdownMenuItem(value: ft, child: Text(ft)))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _fundTypeCtrl.text = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _status,
                        decoration: const InputDecoration(
                          labelText: 'Status',
                          border: OutlineInputBorder(),
                        ),
                        items: _statusOptions
                            .map((s) => DropdownMenuItem(value: s, child: Text(s.toUpperCase())))
                            .toList(),
                        onChanged: (v) => setState(() => _status = v ?? 'active'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: _opportunityType,
                        decoration: const InputDecoration(
                          labelText: 'Opportunity Type',
                          border: OutlineInputBorder(),
                        ),
                        items: _oppTypes
                            .map((t) => DropdownMenuItem(value: t, child: Text(t)))
                            .toList(),
                        onChanged: (v) =>
                            setState(() => _opportunityType = v ?? 'Scholarship'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      flex: 2,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Target Student Tracks',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 6,
                            children: _edLevels.map((lvl) {
                              final selected = _targetLevels.contains(lvl);
                              return FilterChip(
                                label: Text(lvl, style: const TextStyle(fontSize: 12)),
                                selected: selected,
                                onSelected: (v) {
                                  setState(() {
                                    if (v) {
                                      _targetLevels.add(lvl);
                                    } else {
                                      _targetLevels.remove(lvl);
                                    }
                                  });
                                },
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                _textField(
                  controller: _fieldCtrl,
                  label: 'Fields of Study (one per line)',
                  maxLines: 2,
                  hint: 'e.g., Engineering\nComputer Science\nMedicine',
                ),

                const SizedBox(height: 16),
                _sectionHeader('Eligibility & Requirements'),
                _textField(
                  controller: _eligibilityCtrl,
                  label: 'Eligibility Criteria (one per line)',
                  maxLines: 3,
                  hint: 'e.g., Undergraduate students\nGPA 3.0 or higher',
                ),
                const SizedBox(height: 12),
                _textField(
                  controller: _requirementsCtrl,
                  label: 'Requirements (one per line)',
                  maxLines: 3,
                ),
                const SizedBox(height: 12),
                _textField(
                  controller: _benefitsCtrl,
                  label: 'Benefits (one per line)',
                  maxLines: 3,
                ),

                const SizedBox(height: 16),
                _sectionHeader('Application'),
                Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: _textField(
                        controller: _linkCtrl,
                        label: 'Application Link',
                        hint: 'https://...',
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: InkWell(
                        onTap: () async {
                          final minDate = DateTime(2020);
                          final maxDate = DateTime.now().add(
                            const Duration(days: 365 * 5),
                          );
                          final rawInitial =
                              _deadline ??
                              DateTime.now().add(const Duration(days: 30));
                          final safeInitial = rawInitial.isBefore(minDate)
                              ? minDate
                              : (rawInitial.isAfter(maxDate)
                                    ? maxDate
                                    : rawInitial);
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: safeInitial,
                            firstDate: minDate,
                            lastDate: maxDate,
                          );
                          if (picked != null) {
                            setState(() => _deadline = picked);
                          }
                        },
                        child: InputDecorator(
                          decoration: const InputDecoration(
                            labelText: 'Deadline',
                            border: OutlineInputBorder(),
                            suffixIcon: Icon(Icons.calendar_today),
                          ),
                          child: Text(
                            _deadline != null
                                ? DateFormat('MMM dd, yyyy').format(_deadline!)
                                : 'Select date',
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                _textField(
                  controller: _howToApplyCtrl,
                  label: 'How to Apply Instructions',
                  maxLines: 2,
                ),

                const SizedBox(height: 16),
                _sectionHeader('Media'),
                TextFormField(
                  controller: _thumbnailCtrl,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Thumbnail Image URL',
                    hintText: 'https://...',
                    border: OutlineInputBorder(),
                    contentPadding: EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 12,
                    ),
                  ),
                ),
                if (_thumbnailCtrl.text.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.network(
                      _thumbnailCtrl.text,
                      height: 100,
                      width: 150,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => Container(
                        height: 100,
                        width: 150,
                        color: Colors.grey.shade200,
                        child: const Icon(Icons.broken_image),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: _saving ? null : _save,
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.deepPurple,
            foregroundColor: Colors.white,
          ),
          child: _saving
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Colors.white,
                  ),
                )
              : Text(isEditing ? 'Update' : 'Create'),
        ),
      ],
    );
  }

  Widget _sectionHeader(String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        title,
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.bold,
          color: Colors.deepPurple,
        ),
      ),
    );
  }

  Widget _textField({
    required TextEditingController controller,
    required String label,
    String? hint,
    int maxLines = 1,
    String? Function(String?)? validator,
  }) {
    return TextFormField(
      controller: controller,
      maxLines: maxLines,
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        border: const OutlineInputBorder(),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 12,
          vertical: 12,
        ),
      ),
      validator: validator,
    );
  }
}
