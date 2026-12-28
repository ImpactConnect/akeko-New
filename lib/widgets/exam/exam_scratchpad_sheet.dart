import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Persistent rough-work scratchpad bottom sheet for CBT exams.
class ExamScratchpadSheet extends StatefulWidget {
  final String initialNotes;
  final ValueChanged<String> onChanged;

  const ExamScratchpadSheet({
    super.key,
    required this.initialNotes,
    required this.onChanged,
  });

  static Future<void> show(
    BuildContext context, {
    required String initialNotes,
    required ValueChanged<String> onChanged,
  }) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkDialogBg
          : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => ExamScratchpadSheet(
        initialNotes: initialNotes,
        onChanged: onChanged,
      ),
    );
  }

  @override
  State<ExamScratchpadSheet> createState() => _ExamScratchpadSheetState();
}

class _ExamScratchpadSheetState extends State<ExamScratchpadSheet> {
  late final TextEditingController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = TextEditingController(text: widget.initialNotes);
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 4, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Icon(Icons.edit_note_rounded, size: 20, color: accent),
                  const SizedBox(width: 8),
                  Text(
                    'Rough-Work Scratchpad',
                    style: AppTextStyles.body(context).copyWith(
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                    ),
                  ),
                  const Spacer(),
                  if (_ctrl.text.isNotEmpty)
                    TextButton(
                      onPressed: () {
                        setState(() => _ctrl.clear());
                        widget.onChanged('');
                      },
                      child: const Text('Clear'),
                    ),
                  IconButton(
                    icon: const Icon(Icons.close, size: 20),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _ctrl,
                minLines: 6,
                maxLines: 10,
                autofocus: true,
                onChanged: (v) {
                  setState(() {});
                  widget.onChanged(v);
                },
                decoration: const InputDecoration(
                  hintText:
                      'Jot down formulas, working steps, or elimination notes here. Saved during this exam...',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
