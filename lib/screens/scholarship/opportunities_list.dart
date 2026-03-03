import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../theme/app_colors.dart';
import '../../routes/app_routes.dart';
import '../../widgets/appbar_global.dart';
import '../../services/scholarship_service.dart';
import '../../widgets/common/bottom_nav_global.dart';

class OpportunitiesListScreen extends StatefulWidget {
  const OpportunitiesListScreen({super.key});

  @override
  State<OpportunitiesListScreen> createState() =>
      _OpportunitiesListScreenState();
}

class _OpportunitiesListScreenState extends State<OpportunitiesListScreen> {
  String? _type;
  String? _country;
  String? _level;
  String? _fundType;
  String? _location;
  String _search = '';

  final _types = const ['Scholarship', 'Internship', 'Fellowship', 'Job'];
  final _levels = const [
    'Post-secondary',
    'Undergraduate',
    'Postgraduate',
    'Graduate',
    'OND',
    'HND',
    'Masters',
    'PhD',
  ];
  final _funds = const [
    'Fully Funded',
    'Partially Funded',
    'Grants',
    'Tuition Only',
    'Stipend',
    'Travel Grant',
  ];
  final _locations = const ['Local', 'Abroad'];

  String _buildFiltersSummary() {
    final parts = <String>[];
    if (_type != null) parts.add('Type: ${_type!}');
    if (_country != null) parts.add('Country: ${_country!}');
    if (_fundType != null) parts.add('Fund: ${_fundType!}');
    if (_level != null) parts.add('Level: ${_level!}');
    if (_location != null) parts.add('Location: ${_location!}');
    if (_search.isNotEmpty) parts.add("Search: '$_search'");
    return parts.join(' • ');
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: const AppbarGlobal(),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Single-row smart filter bar (LinkedIn-style): search + Filters button + Clear
            Row(
              children: [
                Expanded(
                  child: TextFormField(
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.search),
                      labelText: 'Search opportunities',
                    ),
                    onChanged: (v) => setState(() => _search = v.trim()),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton.icon(
                  onPressed: () => _openFiltersSheet(context),
                  icon: const Icon(Icons.tune),
                  label: const Text('Filters'),
                ),
                const SizedBox(width: 8),
                IconButton(
                  tooltip: 'Clear Filters',
                  onPressed: () => setState(() {
                    _type = null;
                    _country = null;
                    _fundType = null;
                    _level = null;
                    _location = null;
                    _search = '';
                  }),
                  icon: const Icon(Icons.clear_all),
                ),
              ],
            ),
            // Active filters summary line
            if (_type != null ||
                _country != null ||
                _fundType != null ||
                _level != null ||
                _location != null ||
                _search.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  _buildFiltersSummary(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: isDark ? Colors.white70 : Colors.black54,
                  ),
                ),
              ),
            const SizedBox(height: 16),
            Expanded(
              child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                stream: FirebaseFirestore.instance
                    .collection('opportunities')
                    .snapshots(),
                builder: (context, snapshot) {
                  if (snapshot.connectionState == ConnectionState.waiting) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  final allDocs = snapshot.data?.docs ?? [];

                  // Filter out explicitly inactive/archived opportunities
                  // Documents with no 'status' field are treated as active
                  final docs = allDocs.where((doc) {
                    final status = doc.data()['status']?.toString();
                    return status == null ||
                        status.isEmpty ||
                        status == 'active';
                  }).toList();

                  // Sort by createdAt or postedAt (newest first)
                  docs.sort((a, b) {
                    final aTime = a.data()['createdAt'] ?? a.data()['postedAt'];
                    final bTime = b.data()['createdAt'] ?? b.data()['postedAt'];
                    if (aTime == null && bTime == null) return 0;
                    if (aTime == null) return 1;
                    if (bTime == null) return -1;
                    if (aTime is Timestamp && bTime is Timestamp) {
                      return bTime.compareTo(aTime);
                    }
                    return 0;
                  });

                  if (docs.isEmpty) {
                    return Center(
                      child: Text(
                        'No opportunities yet',
                        style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                          color: isDark ? AppColors.lightGray : AppColors.gray,
                        ),
                      ),
                    );
                  }

                  // Client-side filtering to avoid Firestore composite-index constraints
                  final filtered = docs.where((doc) {
                    final d = doc.data();
                    bool ok = true;
                    if (_type != null && (d['type']?.toString() ?? '') != _type)
                      ok = false;
                    if (_country != null &&
                        !(d['country']?.toString() ?? '')
                            .toLowerCase()
                            .contains(_country!.toLowerCase()))
                      ok = false;
                    if (_fundType != null &&
                        (d['fundType']?.toString() ?? '') != _fundType)
                      ok = false;
                    if (_level != null &&
                        (d['level']?.toString() ?? '') != _level)
                      ok = false;
                    if (_location != null &&
                        (d['location']?.toString() ?? '') != _location)
                      ok = false;
                    if (_search.isNotEmpty) {
                      final title = d['title']?.toString() ?? '';
                      final org =
                          d['organization']?.toString() ??
                          d['institution']?.toString() ??
                          '';
                      final desc = d['description']?.toString() ?? '';
                      final hay = '$title $org $desc'.toLowerCase();
                      ok = ok && hay.contains(_search.toLowerCase());
                    }
                    return ok;
                  }).toList();

                  return ListView.separated(
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (context, i) {
                      final doc = filtered[i];
                      final d = doc.data();
                      final title = d['title']?.toString() ?? 'Untitled';
                      final deadline = d['deadline']?.toString();
                      final thumb = d['thumbnailUrl']?.toString();
                      final dueText = (deadline != null && deadline.isNotEmpty)
                          ? 'Due $deadline'
                          : 'Due —';
                      Widget leading;
                      if (thumb != null && thumb.isNotEmpty) {
                        leading = ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Image.network(
                            thumb,
                            width: 48,
                            height: 48,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) =>
                                const Icon(Icons.image_not_supported_outlined),
                          ),
                        );
                      } else {
                        leading = const Icon(Icons.photo_outlined);
                      }
                      return Card(
                        elevation: 2,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: ListTile(
                          leading: leading,
                          title: Text(
                            title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          subtitle: Text(
                            dueText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          isThreeLine: true,
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () {
                            ScholarshipService().incrementView(
                              opportunityId: doc.id,
                            );
                            Navigator.pushNamed(
                              context,
                              AppRoutes.scholarshipDetail,
                              arguments: {'id': doc.id, 'data': d},
                            );
                          },
                        ),
                      );
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: const BottomNavGlobal(currentIndex: 1),
    );
  }

  void _openFiltersSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            return Padding(
              padding: EdgeInsets.only(
                left: 16,
                right: 16,
                top: 16,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
              ),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: const [
                        Icon(Icons.tune),
                        SizedBox(width: 8),
                        Text(
                          'Refine filters',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _type,
                      decoration: const InputDecoration(labelText: 'Category'),
                      items: _types
                          .map(
                            (e) => DropdownMenuItem(value: e, child: Text(e)),
                          )
                          .toList(),
                      onChanged: (v) => setLocal(() => _type = v),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      initialValue: _country ?? '',
                      decoration: const InputDecoration(labelText: 'Country'),
                      onChanged: (v) => setLocal(
                        () => _country = v.trim().isEmpty ? null : v.trim(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _fundType,
                      decoration: const InputDecoration(labelText: 'Fund Type'),
                      items: _funds
                          .map(
                            (e) => DropdownMenuItem(value: e, child: Text(e)),
                          )
                          .toList(),
                      onChanged: (v) => setLocal(() => _fundType = v),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _level,
                      decoration: const InputDecoration(labelText: 'Level'),
                      items: _levels
                          .map(
                            (e) => DropdownMenuItem(value: e, child: Text(e)),
                          )
                          .toList(),
                      onChanged: (v) => setLocal(() => _level = v),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _location,
                      decoration: const InputDecoration(labelText: 'Location'),
                      items: _locations
                          .map(
                            (e) => DropdownMenuItem(value: e, child: Text(e)),
                          )
                          .toList(),
                      onChanged: (v) => setLocal(() => _location = v),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () {
                              setState(() {}); // reflect changes in parent
                              Navigator.pop(ctx);
                            },
                            child: const Text('Apply'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextButton(
                            onPressed: () {
                              setLocal(() {
                                _type = null;
                                _country = null;
                                _fundType = null;
                                _level = null;
                                _location = null;
                              });
                            },
                            child: const Text('Reset'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    ).then((_) => setState(() {}));
  }
}
