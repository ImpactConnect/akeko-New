import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/toolkits_sheet.dart';

class ExamPrepCustomMethodSelectionPage extends StatefulWidget {
  const ExamPrepCustomMethodSelectionPage({super.key});

  @override
  State<ExamPrepCustomMethodSelectionPage> createState() =>
      _ExamPrepCustomMethodSelectionPageState();
}

class _ExamPrepCustomMethodSelectionPageState
    extends State<ExamPrepCustomMethodSelectionPage> {
  bool _shown = false;
  bool _selected = false;

  @override
  void initState() {
    super.initState();
    // Show as a modal pop-up when this route is opened
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !_shown) {
        _shown = true;
        _showOptionsSheet();
      }
    });
  }

  Future<void> _showOptionsSheet() async {
    final methods = [
      {
        'label': 'Course/Topic-based Practice',
        'route': AppRoutes.examPrepCourseTopicForm,
        'icon': Icons.class_,
      },
      {
        'label': 'Practice from My Notes',
        'route': AppRoutes.examPrepUploadNotes,
        'icon': Icons.note,
      },
    ];

    await showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: Theme.of(ctx).dividerColor,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const Text(
                'Custom Prep',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 8),
              const Text('Choose how you want to practice:'),
              const SizedBox(height: 12),
              ...methods.map(
                (m) => Column(
                  children: [
                    ListTile(
                      leading: Icon(m['icon'] as IconData),
                      title: Text(m['label']!.toString()),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () {
                        _selected =
                            true; // mark selection to avoid popping route later
                        Navigator.pop(ctx); // close sheet
                        Navigator.pushReplacementNamed(
                          context,
                          m['route']!.toString(),
                        );
                      },
                    ),
                    const Divider(height: 1),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );

    // If the sheet was dismissed (tap outside or device back) with no selection,
    // return to the previous page instead of showing a blank screen.
    if (mounted && !_selected) {
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Render nothing; the modal sheet acts as the UI
    return const SizedBox.shrink();
  }
}
