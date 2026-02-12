import 'package:flutter/material.dart';
import '../../widgets/common/gradient_scaffold.dart';

/// Terms of Service page for Akeko+
///
/// This page displays the app's terms of service. For production,
/// you should have these reviewed by a legal professional.
class TermsOfServicePage extends StatelessWidget {
  const TermsOfServicePage({super.key});

  @override
  Widget build(BuildContext context) {
    return GradientScaffold(
      appBar: AppBar(
        title: const Text('Terms of Service'),
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      body: const TermsOfServiceContent(),
    );
  }
}

/// Reusable content widget for Terms of Service
/// Can be used in pages, dialogs, or bottom sheets
class TermsOfServiceContent extends StatelessWidget {
  const TermsOfServiceContent({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Terms of Service',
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
            'Acceptance of Terms',
            'By accessing or using Akeko+ ("the App"), you agree to be bound by these '
                'Terms of Service. If you do not agree to these terms, please do not use the App.',
          ),

          _buildSection(
            theme,
            'Description of Service',
            'Akeko+ is an educational platform that provides:\n\n'
                '• AI-powered tutoring and exam preparation\n'
                '• Career assessment and guidance\n'
                '• Mentorship connections\n'
                '• Community features and learning hubs\n'
                '• Scholarship and opportunity discovery',
          ),

          _buildSection(
            theme,
            'User Accounts',
            'To use certain features, you must create an account. You agree to:\n\n'
                '• Provide accurate and complete information\n'
                '• Maintain the security of your account credentials\n'
                '• Notify us immediately of any unauthorized use\n'
                '• Be responsible for all activities under your account',
          ),

          _buildSection(
            theme,
            'Acceptable Use',
            'You agree not to:\n\n'
                '• Violate any laws or regulations\n'
                '• Post harmful, offensive, or inappropriate content\n'
                '• Harass, bully, or intimidate other users\n'
                '• Attempt to gain unauthorized access to our systems\n'
                '• Use the App for any commercial purpose without permission\n'
                '• Share account credentials with others',
          ),

          _buildSection(
            theme,
            'Content and Intellectual Property',
            'The App and its content are protected by copyright and other intellectual '
                'property laws. You may not copy, modify, distribute, or create derivative '
                'works without our permission.\n\n'
                'Content you create (posts, comments) remains yours, but you grant us a '
                'license to use it within the App.',
          ),

          _buildSection(
            theme,
            'AI-Generated Content',
            'The App uses artificial intelligence to provide educational content and '
                'recommendations. While we strive for accuracy, AI-generated content may '
                'contain errors. You should verify important information independently.\n\n'
                'AI features are tools to assist learning, not replacements for professional advice.',
          ),

          _buildSection(
            theme,
            'Payments and Credits',
            'Some features require AI credits or payments. All purchases are:\n\n'
                '• Non-refundable unless required by law\n'
                '• Subject to our current pricing\n'
                '• Processed through secure payment providers',
          ),

          _buildSection(
            theme,
            'Termination',
            'We may suspend or terminate your account if you violate these terms. '
                'You may delete your account at any time through the App settings.',
          ),

          _buildSection(
            theme,
            'Disclaimers',
            'THE APP IS PROVIDED "AS IS" WITHOUT WARRANTIES OF ANY KIND. '
                'We do not guarantee that the App will be error-free or uninterrupted.\n\n'
                'Educational content is for informational purposes only and does not '
                'constitute professional career, academic, or legal advice.',
          ),

          _buildSection(
            theme,
            'Limitation of Liability',
            'To the maximum extent permitted by law, we shall not be liable for any '
                'indirect, incidental, special, or consequential damages arising from '
                'your use of the App.',
          ),

          _buildSection(
            theme,
            'Changes to Terms',
            'We may modify these terms at any time. Continued use of the App after '
                'changes constitutes acceptance of the new terms.',
          ),

          _buildSection(
            theme,
            'Contact Us',
            'If you have questions about these Terms, please contact us at:\n\n'
                'Email: support@akeko.app\n'
                'Website: https://akeko.app',
          ),

          const SizedBox(height: 40),
        ],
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
