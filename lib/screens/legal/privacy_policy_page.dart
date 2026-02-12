import 'package:flutter/material.dart';
import '../../widgets/common/gradient_scaffold.dart';

/// Privacy Policy page for Akeko+
///
/// This page displays the app's privacy policy. For production,
/// you should host this content at a URL and potentially load it
/// dynamically or via a WebView.
class PrivacyPolicyPage extends StatelessWidget {
  const PrivacyPolicyPage({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Privacy Policy'),
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Privacy Policy',
              style: theme.textTheme.headlineMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Last updated: February 2026',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
              ),
            ),
            const SizedBox(height: 24),

            _buildSection(
              theme,
              'Introduction',
              'Welcome to Akeko+ ("we," "our," or "us"). We are committed to protecting '
                  'your personal information and your right to privacy. This Privacy Policy '
                  'explains how we collect, use, disclose, and safeguard your information '
                  'when you use our mobile application.',
            ),

            _buildSection(
              theme,
              'Information We Collect',
              'We collect information that you provide directly to us, including:\n\n'
                  '• Account information (name, email, profile picture)\n'
                  '• Educational information (institution, course of study, education level)\n'
                  '• Career preferences and goals\n'
                  '• Usage data and app interactions\n'
                  '• Device information and identifiers',
            ),

            _buildSection(
              theme,
              'How We Use Your Information',
              'We use the information we collect to:\n\n'
                  '• Provide and maintain our services\n'
                  '• Personalize your learning experience\n'
                  '• Generate AI-powered recommendations\n'
                  '• Communicate with you about updates and features\n'
                  '• Improve our services and develop new features\n'
                  '• Ensure the security of our platform',
            ),

            _buildSection(
              theme,
              'Data Sharing',
              'We do not sell your personal information. We may share your information with:\n\n'
                  '• Service providers who assist in operating our app\n'
                  '• Analytics partners to improve our services\n'
                  '• Law enforcement when required by law\n'
                  '• Other users only when you choose to share (e.g., community posts)',
            ),

            _buildSection(
              theme,
              'Data Security',
              'We implement appropriate technical and organizational measures to protect '
                  'your personal information. However, no method of transmission over the '
                  'Internet is 100% secure, and we cannot guarantee absolute security.',
            ),

            _buildSection(
              theme,
              'Your Rights',
              'You have the right to:\n\n'
                  '• Access your personal data\n'
                  '• Correct inaccurate data\n'
                  '• Delete your account and data\n'
                  '• Opt out of marketing communications\n'
                  '• Export your data',
            ),

            _buildSection(
              theme,
              'Children\'s Privacy',
              'Our service is not intended for children under 13 years of age. '
                  'We do not knowingly collect personal information from children under 13.',
            ),

            _buildSection(
              theme,
              'Changes to This Policy',
              'We may update this Privacy Policy from time to time. We will notify you '
                  'of any changes by posting the new Privacy Policy on this page and updating '
                  'the "Last updated" date.',
            ),

            _buildSection(
              theme,
              'Contact Us',
              'If you have questions about this Privacy Policy, please contact us at:\n\n'
                  'Email: support@akeko.app\n'
                  'Website: https://akeko.app',
            ),

            const SizedBox(height: 40),
          ],
        ),
      ),
    );
  }

  Widget _buildSection(ThemeData theme, String title, String content) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            content,
            style: theme.textTheme.bodyMedium?.copyWith(height: 1.6),
          ),
        ],
      ),
    );
  }
}
