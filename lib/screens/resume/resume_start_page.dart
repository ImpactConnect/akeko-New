import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';

class ResumeStartPage extends StatelessWidget {
  const ResumeStartPage({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Start Resume')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Choose how you want to build your resume',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 16),
            Card(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              child: ListTile(
                leading: Icon(
                  Icons.upload_file_outlined,
                  color: colors.primary,
                ),
                title: const Text('Upload Existing Resume'),
                subtitle: const Text(
                  'Paste or upload your resume and tailor it for a target role.',
                ),
                onTap: () => Navigator.pushNamed(
                  context,
                  AppRoutes.resumeExistingOptimize,
                ),
              ),
            ),
            const SizedBox(height: 12),
            Card(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              child: ListTile(
                leading: Icon(Icons.auto_awesome, color: colors.primary),
                title: const Text('Generate New Resume'),
                subtitle: const Text(
                  'Start with a guided form. Import details from your profile or fill fresh.',
                ),
                onTap: () =>
                    Navigator.pushNamed(context, AppRoutes.resumeGuided),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
