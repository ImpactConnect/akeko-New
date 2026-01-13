import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../providers/theme_provider.dart';
import '../../routes/app_routes.dart';

class AppSettingsScreen extends StatefulWidget {
  const AppSettingsScreen({super.key});

  @override
  State<AppSettingsScreen> createState() => _AppSettingsScreenState();
}

class _AppSettingsScreenState extends State<AppSettingsScreen> {
  // Settings state
  bool _allowAnalytics = true;
  bool _personalizedRecommendations = true;
  bool _pushNotifications = true;
  bool _mentorshipNotifications = true;
  bool _scholarshipNotifications = true;
  bool _communityNotifications = false;
  bool _dataSaverEnabled = false;
  bool _wifiOnlyDownload = true;
  double _textScaleFactor = 1.0;
  String _selectedLanguage = 'English (US)';
  
  // ignore: unused_field
  final _db = FirebaseFirestore.instance;

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  Future<void> _loadSettings() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _allowAnalytics = prefs.getBool('allowAnalytics') ?? true;
      _personalizedRecommendations = prefs.getBool('personalizedRecommendations') ?? true;
      _pushNotifications = prefs.getBool('pushNotifications') ?? true;
      _mentorshipNotifications = prefs.getBool('mentorshipNotifications') ?? true;
      _scholarshipNotifications = prefs.getBool('scholarshipNotifications') ?? true;
      _communityNotifications = prefs.getBool('communityNotifications') ?? false;
      _dataSaverEnabled = prefs.getBool('dataSaverEnabled') ?? false;
      _wifiOnlyDownload = prefs.getBool('wifiOnlyDownload') ?? true;
      _textScaleFactor = prefs.getDouble('textScaleFactor') ?? 1.0;
      _selectedLanguage = prefs.getString('language') ?? 'English (US)';
    });
  }

  Future<void> _saveSetting(String key, dynamic value) async {
    final prefs = await SharedPreferences.getInstance();
    if (value is bool) {
      await prefs.setBool(key, value);
    } else if (value is double) {
      await prefs.setDouble(key, value);
    } else if (value is String) {
      await prefs.setString(key, value);
    }
  }

  @override
  Widget build(BuildContext context) {
    final themeProvider = context.watch<ThemeProvider>();
    final mode = themeProvider.mode;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;
    final user = FirebaseAuth.instance.currentUser;

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF0D0D15) : const Color(0xFFF8F9FC),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: const Text('Settings'),
        centerTitle: true,
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Profile Section
          if (user != null) ...[
            _SettingsSection(
              title: 'Account',
              isDark: isDark,
              children: [
                _SettingsTile(
                  icon: Icons.person_outline,
                  title: 'Profile',
                  subtitle: user.email ?? 'Manage your profile',
                  onTap: () => Navigator.pushNamed(context, '/profile/view', arguments: user.uid),
                  colors: colors,
                  isDark: isDark,
                ),
                _SettingsTile(
                  icon: Icons.security_outlined,
                  title: 'Privacy & Security',
                  subtitle: 'Manage your data and permissions',
                  onTap: () => _showPrivacySettings(context),
                  colors: colors,
                  isDark: isDark,
                ),
                _SettingsTile(
                  icon: Icons.notifications_outlined,
                  title: 'Notifications',
                  subtitle: 'Manage push notifications',
                  onTap: () => _showNotificationSettings(context),
                  colors: colors,
                  isDark: isDark,
                ),
              ],
            ),
            const SizedBox(height: 16),
            
            // Subscription Section
            _buildSubscriptionSection(user.uid, isDark, colors),
            const SizedBox(height: 16),
          ],

          // Appearance Section
          _SettingsSection(
            title: 'Appearance',
            isDark: isDark,
            children: [
              _SettingsTile(
                icon: Icons.palette_outlined,
                title: 'Theme',
                subtitle: _getThemeText(mode),
                onTap: () => _showThemeDialog(context, themeProvider, mode),
                colors: colors,
                isDark: isDark,
                trailing: Icon(
                  mode == ThemeMode.dark ? Icons.dark_mode : (mode == ThemeMode.light ? Icons.light_mode : Icons.brightness_auto),
                  color: colors.primary,
                ),
              ),
              _SettingsTile(
                icon: Icons.text_fields_outlined,
                title: 'Text Size',
                subtitle: _getTextSizeLabel(_textScaleFactor),
                onTap: () => _showTextSizeDialog(context),
                colors: colors,
                isDark: isDark,
              ),
            ],
          ),
          const SizedBox(height: 16),

          // App Features Section
          _SettingsSection(
            title: 'Features',
            isDark: isDark,
            children: [
              _SettingsTile(
                icon: Icons.download_outlined,
                title: 'Offline Mode',
                subtitle: 'Download content for offline use',
                onTap: () => _showOfflineSettings(context),
                colors: colors,
                isDark: isDark,
              ),
              _SettingsTile(
                icon: Icons.data_saver_off_outlined,
                title: 'Data Saver',
                subtitle: _dataSaverEnabled ? 'Enabled' : 'Disabled',
                onTap: () => _showDataSaverSettings(context),
                colors: colors,
                isDark: isDark,
              ),
              _SettingsTile(
                icon: Icons.language_outlined,
                title: 'Language',
                subtitle: _selectedLanguage,
                onTap: () => _showLanguageSettings(context),
                colors: colors,
                isDark: isDark,
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Support Section
          _SettingsSection(
            title: 'Support',
            isDark: isDark,
            children: [
              _SettingsTile(
                icon: Icons.help_outline,
                title: 'Help Center',
                subtitle: 'FAQs and tutorials',
                onTap: () => _showHelpCenter(context),
                colors: colors,
                isDark: isDark,
              ),
              _SettingsTile(
                icon: Icons.feedback_outlined,
                title: 'Send Feedback',
                subtitle: 'Report bugs or suggest features',
                onTap: () => _showFeedbackDialog(context),
                colors: colors,
                isDark: isDark,
              ),
              _SettingsTile(
                icon: Icons.star_outline,
                title: 'Rate the App',
                subtitle: 'Leave a review on the store',
                onTap: () => _rateApp(context),
                colors: colors,
                isDark: isDark,
              ),
            ],
          ),
          const SizedBox(height: 16),

          // About Section
          _SettingsSection(
            title: 'About',
            isDark: isDark,
            children: [
              _SettingsTile(
                icon: Icons.info_outline,
                title: 'About Akeko',
                subtitle: 'Version 1.0.0',
                onTap: () => _showAboutAppDialog(context),
                colors: colors,
                isDark: isDark,
              ),
              _SettingsTile(
                icon: Icons.description_outlined,
                title: 'Terms of Service',
                subtitle: 'Read our terms',
                onTap: () => _showTermsOfService(context),
                colors: colors,
                isDark: isDark,
              ),
              _SettingsTile(
                icon: Icons.privacy_tip_outlined,
                title: 'Privacy Policy',
                subtitle: 'How we handle your data',
                onTap: () => _showPrivacyPolicy(context),
                colors: colors,
                isDark: isDark,
              ),
            ],
          ),
          const SizedBox(height: 16),

          // Logout Section
          if (user != null)
            Container(
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
                borderRadius: BorderRadius.circular(16),
              ),
              child: ListTile(
                leading: Icon(Icons.logout, color: Colors.red[400]),
                title: Text('Sign Out', style: TextStyle(color: Colors.red[400], fontWeight: FontWeight.w600)),
                onTap: () => _confirmSignOut(context),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              ),
            ),
          const SizedBox(height: 32),
        ],
      ),
    );
  }

  Widget _buildSubscriptionSection(String userId, bool isDark, ColorScheme colors) {
    return StreamBuilder<DocumentSnapshot>(
      stream: _db.collection('users').doc(userId).snapshots(),
      builder: (context, snapshot) {
        if (!snapshot.hasData) return const SizedBox.shrink();

        final data = snapshot.data!.data() as Map<String, dynamic>? ?? {};
        final credits = data['ai_credits'] ?? 0;
        final isUnlimited = data['ai_unlimited'] == true;

        return _SettingsSection(
          title: 'Subscription',
          isDark: isDark,
          children: [
            _SettingsTile(
              icon: Icons.auto_awesome,
              title: 'AI Access Plan',
              subtitle: isUnlimited ? 'Pro Plan Active' : '$credits Credits Remaining',
              colors: colors,
              isDark: isDark,
              onTap: () => _showUpgradeDialog(context, isUnlimited),
              trailing: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: isUnlimited ? Colors.amber.withOpacity(0.2) : colors.primary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isUnlimited ? Colors.amber : colors.primary.withOpacity(0.3),
                  ),
                ),
                child: Text(
                  isUnlimited ? 'PRO' : '$credits CR',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: isUnlimited ? Colors.amber[800] : colors.primary,
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  void _showUpgradeDialog(BuildContext context, bool isUnlimited) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isUnlimited ? 'You are a Pro!' : 'Upgrade to Pro'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(isUnlimited 
              ? 'You have unlimited access to all AI features.' 
              : 'Get unlimited access to all AI features:'),
            const SizedBox(height: 12),
            if (!isUnlimited) ...[
              const ListTile(
                leading: Icon(Icons.check_circle, color: Colors.green),
                title: Text('Unlimited AI Tutor Chat'),
                dense: true,
                contentPadding: EdgeInsets.zero,
              ),
              const ListTile(
                leading: Icon(Icons.check_circle, color: Colors.green),
                title: Text('Unlimited Resume Audits'),
                dense: true,
                contentPadding: EdgeInsets.zero,
              ),
              const ListTile(
                leading: Icon(Icons.check_circle, color: Colors.green),
                title: Text('Unlimited Exam Calculations'),
                dense: true,
                contentPadding: EdgeInsets.zero,
              ),
              const SizedBox(height: 12),
              const Text(
                'Only \$9.99/month',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
            ] else
              const Text('Enjoy your learning journey without limits!'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
          if (!isUnlimited)
            FilledButton(
              onPressed: () {
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Payment System integration coming soon!')),
                );
              },
              child: const Text('Subscribe Now'),
            ),
        ],
      ),
    );
  }

  String _getThemeText(ThemeMode mode) {
    switch (mode) {
      case ThemeMode.dark:
        return 'Dark mode';
      case ThemeMode.light:
        return 'Light mode';
      case ThemeMode.system:
      default:
        return 'System default';
    }
  }

  String _getTextSizeLabel(double scale) {
    if (scale <= 0.85) return 'Small';
    if (scale <= 1.0) return 'Normal';
    if (scale <= 1.15) return 'Large';
    return 'Extra Large';
  }

  void _showThemeDialog(BuildContext context, ThemeProvider provider, ThemeMode current) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Choose Theme', style: Theme.of(ctx).textTheme.titleLarge),
              const SizedBox(height: 16),
              RadioListTile<ThemeMode>(
                title: const Text('System Default'),
                subtitle: const Text('Follows device settings'),
                value: ThemeMode.system,
                groupValue: current,
                onChanged: (val) {
                  if (val != null) provider.setMode(val);
                  Navigator.pop(ctx);
                },
              ),
              RadioListTile<ThemeMode>(
                title: const Text('Light Mode'),
                value: ThemeMode.light,
                groupValue: current,
                onChanged: (val) {
                  if (val != null) provider.setMode(val);
                  Navigator.pop(ctx);
                },
              ),
              RadioListTile<ThemeMode>(
                title: const Text('Dark Mode'),
                value: ThemeMode.dark,
                groupValue: current,
                onChanged: (val) {
                  if (val != null) provider.setMode(val);
                  Navigator.pop(ctx);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPrivacySettings(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Privacy & Security', style: Theme.of(ctx).textTheme.titleLarge),
                const SizedBox(height: 16),
                SwitchListTile(
                  title: const Text('Allow Analytics'),
                  subtitle: const Text('Help us improve the app'),
                  value: _allowAnalytics,
                  onChanged: (v) {
                    setModalState(() => _allowAnalytics = v);
                    setState(() => _allowAnalytics = v);
                    _saveSetting('allowAnalytics', v);
                  },
                ),
                SwitchListTile(
                  title: const Text('Personalized Recommendations'),
                  subtitle: const Text('Get tailored content'),
                  value: _personalizedRecommendations,
                  onChanged: (v) {
                    setModalState(() => _personalizedRecommendations = v);
                    setState(() => _personalizedRecommendations = v);
                    _saveSetting('personalizedRecommendations', v);
                  },
                ),
                const SizedBox(height: 8),
                ListTile(
                  leading: const Icon(Icons.delete_outline, color: Colors.red),
                  title: const Text('Delete My Data'),
                  subtitle: const Text('Request account data deletion'),
                  onTap: () {
                    Navigator.pop(ctx);
                    _showDeleteDataDialog(context);
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showDeleteDataDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Account Data'),
        content: const Text(
          'This will permanently delete all your data including:\n\n'
          '• Your profile information\n'
          '• Saved resumes\n'
          '• Assessment history\n'
          '• Mentorship sessions\n\n'
          'This action cannot be undone.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Data deletion request submitted. We\'ll process it within 30 days.')),
              );
            },
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Request Deletion'),
          ),
        ],
      ),
    );
  }

  void _showNotificationSettings(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Notifications', style: Theme.of(ctx).textTheme.titleLarge),
                const SizedBox(height: 16),
                SwitchListTile(
                  title: const Text('Push Notifications'),
                  subtitle: const Text('Receive app notifications'),
                  value: _pushNotifications,
                  onChanged: (v) {
                    setModalState(() => _pushNotifications = v);
                    setState(() => _pushNotifications = v);
                    _saveSetting('pushNotifications', v);
                  },
                ),
                SwitchListTile(
                  title: const Text('Mentorship Updates'),
                  subtitle: const Text('Session reminders and messages'),
                  value: _mentorshipNotifications,
                  onChanged: _pushNotifications ? (v) {
                    setModalState(() => _mentorshipNotifications = v);
                    setState(() => _mentorshipNotifications = v);
                    _saveSetting('mentorshipNotifications', v);
                  } : null,
                ),
                SwitchListTile(
                  title: const Text('Scholarship Alerts'),
                  subtitle: const Text('New opportunities matching your profile'),
                  value: _scholarshipNotifications,
                  onChanged: _pushNotifications ? (v) {
                    setModalState(() => _scholarshipNotifications = v);
                    setState(() => _scholarshipNotifications = v);
                    _saveSetting('scholarshipNotifications', v);
                  } : null,
                ),
                SwitchListTile(
                  title: const Text('Community Activity'),
                  subtitle: const Text('Likes, comments, and mentions'),
                  value: _communityNotifications,
                  onChanged: _pushNotifications ? (v) {
                    setModalState(() => _communityNotifications = v);
                    setState(() => _communityNotifications = v);
                    _saveSetting('communityNotifications', v);
                  } : null,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showTextSizeDialog(BuildContext context) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Text Size', style: Theme.of(ctx).textTheme.titleLarge),
                const SizedBox(height: 8),
                Text('Preview: ${_getTextSizeLabel(_textScaleFactor)}', style: TextStyle(color: Colors.grey[600])),
                const SizedBox(height: 16),
                Text(
                  'This is how text will appear in the app.',
                  style: TextStyle(fontSize: 16 * _textScaleFactor),
                ),
                const SizedBox(height: 24),
                Row(
                  children: [
                    const Text('A', style: TextStyle(fontSize: 12)),
                    Expanded(
                      child: Slider(
                        value: _textScaleFactor,
                        min: 0.85,
                        max: 1.3,
                        divisions: 3,
                        label: _getTextSizeLabel(_textScaleFactor),
                        onChanged: (v) {
                          setModalState(() => _textScaleFactor = v);
                        },
                      ),
                    ),
                    const Text('A', style: TextStyle(fontSize: 24)),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () {
                      setState(() {});
                      _saveSetting('textScaleFactor', _textScaleFactor);
                      Navigator.pop(ctx);
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('Text size set to ${_getTextSizeLabel(_textScaleFactor)}')),
                      );
                    },
                    child: const Text('Apply'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showOfflineSettings(BuildContext context) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Offline Mode', style: Theme.of(ctx).textTheme.titleLarge),
              const SizedBox(height: 16),
              ListTile(
                leading: const Icon(Icons.download_for_offline),
                title: const Text('Downloaded Content'),
                subtitle: const Text('0 items saved'),
                trailing: TextButton(
                  onPressed: () {},
                  child: const Text('Manage'),
                ),
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.storage),
                title: const Text('Storage Used'),
                subtitle: const Text('0 MB'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () {
                    Navigator.pop(ctx);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Offline downloads coming soon!')),
                    );
                  },
                  icon: const Icon(Icons.download),
                  label: const Text('Download Study Materials'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showDataSaverSettings(BuildContext context) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Data Saver', style: Theme.of(ctx).textTheme.titleLarge),
                const SizedBox(height: 16),
                SwitchListTile(
                  title: const Text('Enable Data Saver'),
                  subtitle: const Text('Reduces image quality and limits auto-play'),
                  value: _dataSaverEnabled,
                  onChanged: (v) {
                    setModalState(() => _dataSaverEnabled = v);
                    setState(() => _dataSaverEnabled = v);
                    _saveSetting('dataSaverEnabled', v);
                  },
                ),
                SwitchListTile(
                  title: const Text('Download on WiFi Only'),
                  subtitle: const Text('Prevents downloads on mobile data'),
                  value: _wifiOnlyDownload,
                  onChanged: (v) {
                    setModalState(() => _wifiOnlyDownload = v);
                    setState(() => _wifiOnlyDownload = v);
                    _saveSetting('wifiOnlyDownload', v);
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showLanguageSettings(BuildContext context) {
    final languages = [
      'English (US)',
      'English (UK)',
      'French',
      'Spanish',
      'Portuguese',
      'Arabic',
      'Hausa',
      'Yoruba',
      'Igbo',
    ];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(ctx).size.height * 0.6,
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Select Language', style: Theme.of(ctx).textTheme.titleLarge),
                const SizedBox(height: 16),
                Flexible(
                  child: ListView(
                    shrinkWrap: true,
                    children: languages.map((lang) => RadioListTile<String>(
                      title: Text(lang),
                      value: lang,
                      groupValue: _selectedLanguage,
                      onChanged: (v) {
                        setState(() => _selectedLanguage = v!);
                        _saveSetting('language', v!);
                        Navigator.pop(ctx);
                        if (v != 'English (US)') {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('$v translation coming soon!')),
                          );
                        }
                      },
                    )).toList(),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showHelpCenter(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Help Center', style: Theme.of(ctx).textTheme.titleLarge),
              const SizedBox(height: 16),
              _HelpItem(
                icon: Icons.school,
                title: 'Getting Started',
                onTap: () {},
              ),
              _HelpItem(
                icon: Icons.people,
                title: 'Mentorship Guide',
                onTap: () {},
              ),
              _HelpItem(
                icon: Icons.description,
                title: 'Resume Builder Tips',
                onTap: () {},
              ),
              _HelpItem(
                icon: Icons.quiz,
                title: 'Exam Prep Guide',
                onTap: () {},
              ),
              _HelpItem(
                icon: Icons.contact_support,
                title: 'Contact Support',
                onTap: () {
                  Navigator.pop(ctx);
                  _openUrl('mailto:support@akeko.app');
                },
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: () => _openUrl('https://akeko.app/help'),
                  child: const Text('Visit Help Website'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showFeedbackDialog(BuildContext context) {
    final controller = TextEditingController();
    String feedbackType = 'Bug Report';
    
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => Padding(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Send Feedback', style: Theme.of(ctx).textTheme.titleLarge),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                value: feedbackType,
                decoration: const InputDecoration(
                  labelText: 'Feedback Type',
                  border: OutlineInputBorder(),
                ),
                items: ['Bug Report', 'Feature Request', 'General Feedback', 'Other']
                    .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                    .toList(),
                onChanged: (v) => setModalState(() => feedbackType = v!),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: controller,
                maxLines: 4,
                decoration: const InputDecoration(
                  hintText: 'Tell us what you think...',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    if (controller.text.isEmpty) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Please enter your feedback')),
                      );
                      return;
                    }
                    Navigator.pop(ctx);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Thank you for your feedback!')),
                    );
                  },
                  child: const Text('Submit Feedback'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _rateApp(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Enjoying Akeko?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('If you like using Akeko, please take a moment to rate us. It helps us grow!'),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(5, (i) => IconButton(
                icon: const Icon(Icons.star, color: Colors.amber, size: 32),
                onPressed: () {
                  Navigator.pop(ctx);
                  _openUrl('https://play.google.com/store/apps/details?id=com.akeko.app');
                },
              )),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Maybe Later')),
        ],
      ),
    );
  }

  void _showAboutAppDialog(BuildContext context) {
    showAboutDialog(
      context: context,
      applicationName: 'Akeko',
      applicationVersion: '1.0.0',
      applicationLegalese: '© 2024 Akeko Inc. All rights reserved.',
      applicationIcon: Container(
        width: 48,
        height: 48,
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.primary,
          borderRadius: BorderRadius.circular(12),
        ),
        child: const Icon(Icons.school, color: Colors.white),
      ),
      children: const [
        SizedBox(height: 16),
        Text('Akeko is your AI-powered career companion, helping you discover opportunities, prepare for exams, build professional resumes, and connect with mentors.'),
      ],
    );
  }

  void _showTermsOfService(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(ctx).size.height * 0.8,
            maxWidth: 500,
          ),
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: Theme.of(ctx).colorScheme.primary,
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.description, color: Colors.white),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'Terms of Service',
                        style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, color: Colors.white),
                      onPressed: () => Navigator.pop(ctx),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text('Last Updated: January 2024', style: TextStyle(color: Colors.grey)),
                      SizedBox(height: 16),
                      
                      Text('1. Acceptance of Terms', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('By accessing or using Akeko ("the App"), you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the App.'),
                      SizedBox(height: 16),
                      
                      Text('2. Description of Service', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Akeko provides:\n• AI-powered career assessment and guidance\n• Resume building and optimization tools\n• Exam preparation and study assistance\n• Mentorship connection services\n• Scholarship and opportunity discovery\n• Community forums and networking'),
                      SizedBox(height: 16),
                      
                      Text('3. User Accounts', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('You are responsible for:\n• Maintaining the confidentiality of your account\n• All activities that occur under your account\n• Providing accurate and up-to-date information\n• Notifying us of any unauthorized access'),
                      SizedBox(height: 16),
                      
                      Text('4. Acceptable Use', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('You agree NOT to:\n• Use the App for any unlawful purpose\n• Harass, abuse, or harm other users\n• Upload malicious content or viruses\n• Attempt to gain unauthorized access\n• Impersonate others or provide false information\n• Use automated systems to access the App\n• Interfere with the proper operation of the App'),
                      SizedBox(height: 16),
                      
                      Text('5. AI-Generated Content', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Our AI features provide suggestions and guidance. You acknowledge that:\n• AI-generated content should be reviewed before use\n• We do not guarantee accuracy of AI suggestions\n• You are responsible for verifying information\n• Career advice is for informational purposes only'),
                      SizedBox(height: 16),
                      
                      Text('6. Mentorship Services', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Akeko facilitates connections between mentors and mentees. We:\n• Do not guarantee outcomes from mentorship\n• Are not responsible for mentor/mentee conduct\n• Reserve the right to remove inappropriate users\n• Encourage reporting of any misconduct'),
                      SizedBox(height: 16),
                      
                      Text('7. Intellectual Property', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('All content, features, and functionality of the App are owned by Akeko Inc. and protected by intellectual property laws. You may not copy, modify, or distribute our content without permission.'),
                      SizedBox(height: 16),
                      
                      Text('8. Limitation of Liability', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Akeko is provided "as is" without warranties. We shall not be liable for any indirect, incidental, special, or consequential damages arising from your use of the App.'),
                      SizedBox(height: 16),
                      
                      Text('9. Termination', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We may terminate or suspend your account at our discretion, without notice, for conduct that violates these Terms or is harmful to other users or the App.'),
                      SizedBox(height: 16),
                      
                      Text('10. Changes to Terms', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We reserve the right to modify these terms at any time. Continued use of the App after changes constitutes acceptance of the new terms.'),
                      SizedBox(height: 16),
                      
                      Text('11. Contact Us', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('For questions about these Terms, contact us at:\nEmail: legal@akeko.app\nAddress: Akeko Inc., Lagos, Nigeria'),
                      SizedBox(height: 24),
                    ],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('I Understand'),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPrivacyPolicy(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: Container(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(ctx).size.height * 0.8,
            maxWidth: 500,
          ),
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: Theme.of(ctx).colorScheme.primary,
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.privacy_tip, color: Colors.white),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'Privacy Policy',
                        style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, color: Colors.white),
                      onPressed: () => Navigator.pop(ctx),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text('Last Updated: January 2024', style: TextStyle(color: Colors.grey)),
                      SizedBox(height: 16),
                      
                      Text('1. Information We Collect', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Personal Information:\n• Name, email address, and profile photo\n• Educational background and career interests\n• Resume content and assessment responses\n• Mentorship session details and communications\n\nUsage Information:\n• App usage patterns and preferences\n• Device information and IP address\n• Crash reports and performance data'),
                      SizedBox(height: 16),
                      
                      Text('2. How We Use Your Information', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We use your information to:\n• Provide and personalize our services\n• Generate AI-powered career recommendations\n• Facilitate mentorship connections\n• Send relevant notifications and updates\n• Improve our App and develop new features\n• Ensure security and prevent fraud'),
                      SizedBox(height: 16),
                      
                      Text('3. AI Data Processing', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Your data may be processed by AI systems to:\n• Generate personalized career suggestions\n• Create and optimize resumes\n• Provide study materials and exam prep\n• Match you with suitable mentors\n\nImportant: Your personal data is NOT used to train our AI models without your explicit consent.'),
                      SizedBox(height: 16),
                      
                      Text('4. Data Sharing', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We may share your information with:\n• Mentors (only information you choose to share)\n• Service providers who assist our operations\n• Legal authorities when required by law\n\nWe do NOT:\n• Sell your personal information\n• Share data with advertisers\n• Disclose your identity in the community without consent'),
                      SizedBox(height: 16),
                      
                      Text('5. Data Security', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We protect your data using:\n• Encryption in transit and at rest\n• Secure cloud infrastructure (Firebase/Google Cloud)\n• Access controls and authentication\n• Regular security audits and monitoring'),
                      SizedBox(height: 16),
                      
                      Text('6. Your Rights', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('You have the right to:\n• Access your personal data\n• Correct inaccurate information\n• Delete your account and data\n• Export your data\n• Opt-out of marketing communications\n• Withdraw consent for data processing'),
                      SizedBox(height: 16),
                      
                      Text('7. Data Retention', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We retain your data:\n• While your account is active\n• As needed for legal obligations\n• For dispute resolution purposes\n\nYou can request data deletion anytime through Settings > Privacy & Security > Delete My Data.'),
                      SizedBox(height: 16),
                      
                      Text('8. Children\'s Privacy', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('Akeko is intended for users 13 years and older. We do not knowingly collect information from children under 13. If you believe we have collected such information, please contact us.'),
                      SizedBox(height: 16),
                      
                      Text('9. Third-Party Services', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We use third-party services including:\n• Firebase (Authentication & Database)\n• Google Cloud (AI Processing)\n• Analytics services\n\nThese services have their own privacy policies.'),
                      SizedBox(height: 16),
                      
                      Text('10. Updates to This Policy', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('We may update this Privacy Policy periodically. We will notify you of significant changes through the App or email.'),
                      SizedBox(height: 16),
                      
                      Text('11. Contact Us', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      SizedBox(height: 8),
                      Text('For privacy questions or concerns:\nEmail: privacy@akeko.app\nData Protection Officer: dpo@akeko.app\nAddress: Akeko Inc., Lagos, Nigeria'),
                      SizedBox(height: 24),
                    ],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('I Understand'),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _openUrl(String url) async {
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  void _confirmSignOut(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign Out'),
        content: const Text('Are you sure you want to sign out?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          TextButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await FirebaseAuth.instance.signOut();
              } catch (_) {}
              if (context.mounted) {
                Navigator.of(context).pushNamedAndRemoveUntil(AppRoutes.welcome, (route) => false);
              }
            },
            style: TextButton.styleFrom(foregroundColor: Colors.red),
            child: const Text('Sign Out'),
          ),
        ],
      ),
    );
  }
}

class _SettingsSection extends StatelessWidget {
  final String title;
  final List<Widget> children;
  final bool isDark;

  const _SettingsSection({
    required this.title,
    required this.children,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text(
            title,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: isDark ? Colors.grey[400] : Colors.grey[600],
            ),
          ),
        ),
        Container(
          decoration: BoxDecoration(
            color: isDark ? const Color(0xFF1A1A2E) : Colors.white,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(children: children),
        ),
      ],
    );
  }
}

class _SettingsTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final ColorScheme colors;
  final bool isDark;
  final Widget? trailing;

  const _SettingsTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    required this.colors,
    required this.isDark,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: colors.primary.withAlpha(20),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(icon, color: colors.primary, size: 22),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: Text(subtitle, style: TextStyle(fontSize: 12, color: Colors.grey[500])),
      trailing: trailing ?? Icon(Icons.chevron_right, color: Colors.grey[400]),
      onTap: onTap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    );
  }
}

class _HelpItem extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;

  const _HelpItem({
    required this.icon,
    required this.title,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      trailing: const Icon(Icons.chevron_right, size: 20),
      onTap: onTap,
    );
  }
}
