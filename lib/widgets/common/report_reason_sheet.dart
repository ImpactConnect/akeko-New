import 'package:flutter/material.dart';

class ReportReasonSheet extends StatefulWidget {
  final Function(String reason, String? description) onSubmit;

  const ReportReasonSheet({super.key, required this.onSubmit});

  @override
  State<ReportReasonSheet> createState() => _ReportReasonSheetState();
}

class _ReportReasonSheetState extends State<ReportReasonSheet> {
  String _selectedReason = 'Spam';
  final TextEditingController _descriptionController = TextEditingController();
  final List<String> _reasons = [
    'Spam',
    'Harassment or Hate Speech',
    'Nudity or Sexual Activity',
    'Violence or Dangerous Organizations',
    'Bullying or Harassment',
    'Intellectual Property Violation',
    'Scam or Fraud',
    'Other',
  ];

  @override
  void dispose() {
    _descriptionController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Handle
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.grey[300],
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),

          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Text(
              'Report Content',
              style: Theme.of(
                context,
              ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
          ),

          const Divider(),

          Flexible(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                    child: Text(
                      'Why are you reporting this?',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  ..._reasons.map(
                    (reason) => RadioListTile<String>(
                      title: Text(reason),
                      value: reason,
                      groupValue: _selectedReason,
                      activeColor: Theme.of(context).primaryColor,
                      onChanged: (value) {
                        if (value != null) {
                          setState(() => _selectedReason = value);
                        }
                      },
                    ),
                  ),

                  if (_selectedReason == 'Other')
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: TextField(
                        controller: _descriptionController,
                        decoration: const InputDecoration(
                          labelText: 'Additional Details',
                          border: OutlineInputBorder(),
                          hintText: 'Please describe the issue...',
                        ),
                        maxLines: 3,
                      ),
                    ),
                ],
              ),
            ),
          ),

          Padding(
            padding: const EdgeInsets.all(16),
            child: SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: () {
                  widget.onSubmit(
                    _selectedReason,
                    _descriptionController.text.trim().isEmpty
                        ? null
                        : _descriptionController.text.trim(),
                  );
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.red,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                child: const Text('Submit Report'),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
