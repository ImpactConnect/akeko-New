import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import '../../providers/theme_provider.dart';
import '../../routes/app_routes.dart';
import '../../models/user_feedback.dart';
import '../../services/feedback_service.dart';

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
      _personalizedRecommendations =
          prefs.getBool('personalizedRecommendations') ?? true;
      _pushNotifications = prefs.getBool('pushNotifications') ?? true;
      _mentorshipNotifications =
          prefs.getBool('mentorshipNotifications') ?? true;
      _scholarshipNotifications =
          prefs.getBool('scholarshipNotifications') ?? true;
      _communityNotifications =
          prefs.getBool('communityNotifications') ?? false;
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
      backgroundColor: theme.scaffoldBackgroundColor,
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
                  onTap: () => Navigator.pushNamed(
                    context,
                    '/profile/view',
                    arguments: user.uid,
                  ),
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
                  mode == ThemeMode.dark
                      ? Icons.dark_mode
                      : (mode == ThemeMode.light
                            ? Icons.light_mode
                            : Icons.brightness_auto),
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
                title: Text(
                  'Sign Out',
                  style: TextStyle(
                    color: Colors.red[400],
                    fontWeight: FontWeight.w600,
                  ),
                ),
                onTap: () => _confirmSignOut(context),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
            ),
          const SizedBox(height: 32),
        ],
      ),
    );
  }

  Widget _buildSubscriptionSection(
    String userId,
    bool isDark,
    ColorScheme colors,
  ) {
    return StreamBuilder<DocumentSnapshot>(
      stream: _db.collection('users').doc(userId).snapshots(),
      builder: (context, snapshot) {
        if (!snapshot.hasData) return const SizedBox.shrink();

        final data = snapshot.data!.data() as Map<String, dynamic>? ?? {};
        final credits = ((data['ai_credits'] as num?)?.toInt() ?? 0) +
            ((data['org_credits'] as num?)?.toInt() ?? 0);
        final isUnlimited =
            data['ai_unlimited'] == true || data['is_unlimited'] == true;

        return _SettingsSection(
          title: 'Subscription',
          isDark: isDark,
          children: [
            _SettingsTile(
              icon: Icons.menu_book_rounded,
              title: 'AI Access Plan',
              subtitle: isUnlimited
                  ? 'Pro Plan Active'
                  : '$credits Credits Remaining',
              colors: colors,
              isDark: isDark,
              onTap: () =>
                  Navigator.pushNamed(context, AppRoutes.aiCreditPurchase),
              trailing: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: isUnlimited
                      ? Color(0xFF005A9C).withValues(alpha: 0.2)
                      : colors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: isUnlimited
                        ? Color(0xFF005A9C)
                        : colors.primary.withValues(alpha: 0.3),
                  ),
                ),
                child: Text(
                  isUnlimited ? 'PRO' : '$credits CR',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: isUnlimited ? Color(0xFF005A9C) : colors.primary,
                  ),
                ),
              ),
            ),
          ],
        );
      },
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

  void _showThemeDialog(
    BuildContext context,
    ThemeProvider provider,
    ThemeMode current,
  ) {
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
                Text(
                  'Privacy & Security',
                  style: Theme.of(ctx).textTheme.titleLarge,
                ),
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
    final confirmCtrl = TextEditingController();
    final reasonCtrl = TextEditingController();
    bool deleting = false;
    String? errorMsg;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (dialogCtx, setDialogState) => AlertDialog(
          title: const Text('Permanently Delete Account (NDPR)'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Under NDPR / NDPA 2023 Right to Erasure, this permanently removes your profile, AI tutor sessions, syllabuses, exam history, saved resumes, uploaded files, and sign-in credentials. This action cannot be undone.',
                  style: TextStyle(fontSize: 13),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: reasonCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Optional reason for leaving',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: confirmCtrl,
                  onChanged: (_) => setDialogState(() => errorMsg = null),
                  decoration: const InputDecoration(
                    labelText: 'Type DELETE to confirm',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                if (errorMsg != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    errorMsg!,
                    style: const TextStyle(color: Colors.red, fontSize: 12),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: deleting ? null : () => Navigator.pop(dialogCtx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
              onPressed: deleting || confirmCtrl.text.trim() != 'DELETE'
                  ? null
                  : () async {
                      setDialogState(() {
                        deleting = true;
                        errorMsg = null;
                      });
                      try {
                        final fn = FirebaseFunctions.instance.httpsCallable(
                          'deleteOwnAccount',
                          options: HttpsCallableOptions(
                            timeout: const Duration(seconds: 90),
                          ),
                        );
                        await fn.call({
                          'confirmation': 'DELETE',
                          'reason': reasonCtrl.text.trim(),
                        });
                        await FirebaseAuth.instance.signOut();
                        if (!context.mounted) return;
                        Navigator.pop(dialogCtx);
                        Navigator.pushNamedAndRemoveUntil(
                          context,
                          AppRoutes.welcome,
                          (route) => false,
                        );
                      } catch (e) {
                        setDialogState(() {
                          deleting = false;
                          errorMsg = e.toString().replaceFirst('Exception: ', '');
                        });
                      }
                    },
              child: deleting
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text('Delete Forever'),
            ),
          ],
        ),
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
                Text(
                  'Notifications',
                  style: Theme.of(ctx).textTheme.titleLarge,
                ),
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
                  onChanged: _pushNotifications
                      ? (v) {
                          setModalState(() => _mentorshipNotifications = v);
                          setState(() => _mentorshipNotifications = v);
                          _saveSetting('mentorshipNotifications', v);
                        }
                      : null,
                ),
                SwitchListTile(
                  title: const Text('Scholarship Alerts'),
                  subtitle: const Text(
                    'New opportunities matching your profile',
                  ),
                  value: _scholarshipNotifications,
                  onChanged: _pushNotifications
                      ? (v) {
                          setModalState(() => _scholarshipNotifications = v);
                          setState(() => _scholarshipNotifications = v);
                          _saveSetting('scholarshipNotifications', v);
                        }
                      : null,
                ),
                SwitchListTile(
                  title: const Text('Community Activity'),
                  subtitle: const Text('Likes, comments, and mentions'),
                  value: _communityNotifications,
                  onChanged: _pushNotifications
                      ? (v) {
                          setModalState(() => _communityNotifications = v);
                          setState(() => _communityNotifications = v);
                          _saveSetting('communityNotifications', v);
                        }
                      : null,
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
                Text(
                  'Preview: ${_getTextSizeLabel(_textScaleFactor)}',
                  style: TextStyle(color: Colors.grey[600]),
                ),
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
                        SnackBar(
                          content: Text(
                            'Text size set to ${_getTextSizeLabel(_textScaleFactor)}',
                          ),
                        ),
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
                      const SnackBar(
                        content: Text('Offline downloads coming soon!'),
                      ),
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
                  subtitle: const Text(
                    'Reduces image quality and limits auto-play',
                  ),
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
                Text(
                  'Select Language',
                  style: Theme.of(ctx).textTheme.titleLarge,
                ),
                const SizedBox(height: 16),
                Flexible(
                  child: ListView(
                    shrinkWrap: true,
                    children: languages
                        .map(
                          (lang) => RadioListTile<String>(
                            title: Text(lang),
                            value: lang,
                            groupValue: _selectedLanguage,
                            onChanged: (v) {
                              setState(() => _selectedLanguage = v!);
                              _saveSetting('language', v!);
                              Navigator.pop(ctx);
                              if (v != 'English (US)') {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    content: Text(
                                      '$v translation coming soon!',
                                    ),
                                  ),
                                );
                              }
                            },
                          ),
                        )
                        .toList(),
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
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: isDark ? const Color(0xFF1E1E2E) : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => DraggableScrollableSheet(
        initialChildSize: 0.85,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        expand: false,
        builder: (context, scrollController) => SafeArea(
          child: Column(
            children: [
              // Drag handle
              Container(
                margin: const EdgeInsets.only(top: 12, bottom: 8),
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: isDark ? Colors.white24 : Colors.grey[300],
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              // Header
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Row(
                  children: [
                    Icon(
                      Icons.help_outline_rounded,
                      color: theme.colorScheme.primary,
                      size: 28,
                    ),
                    const SizedBox(width: 12),
                    Text(
                      'Help Center',
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              // Collapsible sections
              Expanded(
                child: ListView(
                  controller: scrollController,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  children: [
                    // Getting Started
                    _HelpSection(
                      icon: Icons.rocket_launch_rounded,
                      title: 'Getting Started',
                      content: '''
Welcome to Akeko+! Here's how to get started:

1. **Complete Your Profile** - Add your interests, education level, and career goals to get personalized recommendations.

2. **Explore Features** - Use the bottom navigation to access Home, Learning, Community, and Profile.

3. **Set Study Goals** - Create goals with deadlines to stay organized and track your progress.

4. **Connect with Mentors** - Browse approved mentors and request guidance.

5. **Enable Notifications** - Stay updated on opportunities and study reminders.
''',
                      isDark: isDark,
                    ),

                    // AI Tutor
                    _HelpSection(
                      icon: Icons.menu_book_rounded,
                      title: 'AI Tutor',
                      content: '''
Your personal AI learning companion:

**Starting a Session:**
• Tap "AI Tutor" from the home screen
• Choose a subject and level
• Upload notes or documents to discuss

**Key Features:**
• **Explain Like I'm 10 (EL10):** Simplify complex topics with a single tap
• **Text-to-Speech (TTS):** Listen to explanations in English, Yoruba, Hausa, or Igbo
• **Translation:** Translate content to local languages for better understanding
• **Export Options:** Save your tutor session as PDF or DOCX for offline study

**Interactive Tools:**
• Ask any academic question
• Get step-by-step solutions
• Request practice problems
• Take comprehension tests
''',
                      isDark: isDark,
                    ),

                    // Exam Prep
                    _HelpSection(
                      icon: Icons.quiz_rounded,
                      title: 'Exam Preparation',
                      content: '''
Ace your exams with smart practice:

**Practice Mode:**
• **Instant Feedback:** Get immediate AI-powered feedback and explanations after each question
• **Question Types:** Support for both Multi-Choice Questions (MCQ) and Theory
• **Adaptive Learning:** AI identifies your weak areas and suggests targeted practice

**Assessment & Analytics:**
• **AI Assessment:** Get a detailed analysis of your performance after every session
• **Result Export:** Download your test results and performance report as PDF
• **Progress Tracking:** Monitor your improvement over time with visual charts

**How to Use:**
1. Select your exam body (JAMB, WAEC, etc.)
2. Choose Subject and Year
3. Select Mode (Practice or Simulation)
4. Start your session
''',
                      isDark: isDark,
                    ),

                    // Smart Goal Planner
                    _HelpSection(
                      icon: Icons.task_alt_rounded,
                      title: 'Smart Goal Planner',
                      content: '''
Achieve your academic targets with structured planning:

**Setting Goals:**
• Create a main goal (e.g., "Score 300+ in JAMB" or "Learn Python")
• Set a realistic deadline
• AI will suggest a study roadmap based on your goal

**Daily Tasks:**
• Break down big goals into manageable daily tasks
• Track completion status for each task
• Get reminders to stay on track

**Tips:**
• Review your goals weekly
• Adjust tasks if you fall behind
• Celebrate small wins!
''',
                      isDark: isDark,
                    ),

                    // Career Advisor
                    _HelpSection(
                      icon: Icons.work_outline_rounded,
                      title: 'Career Advisor',
                      content: '''
Discover your perfect career path:

**Assessment:**
1. Take the comprehensive career assessment
2. Answer questions about your interests, strengths, and personality
3. AI analyzes your profile to suggest matching careers

**Career Roadmap:**
• View detailed roadmaps for each suggested career
• See required exams, skills, and certifications
• Get a timeline for achieving career milestones

** guidance:**
• Explore potential industries
• Understand different job roles
''',
                      isDark: isDark,
                    ),

                    // Resume Builder
                    _HelpSection(
                      icon: Icons.description_rounded,
                      title: 'Resume Builder',
                      content: '''
Create professional resumes with AI:

**Getting Started:**
1. Go to Resume Builder from Home
2. Choose "Create New" or "Upload Existing"
3. Fill in your details section by section

**AI Features:**
• **Smart Suggestions** - Get role-specific bullet points
• **Optimization** - Improve existing resumes
• **Multiple Templates** - Professional designs

**Sections Include:**
• Personal Information
• Education & Certifications
• Work Experience
• Skills & Languages
• References

**Export Options:**
• Download as PDF
• Share directly to employers
''',
                      isDark: isDark,
                    ),

                    // Mentorship
                    _HelpSection(
                      icon: Icons.people_rounded,
                      title: 'Mentorship',
                      content: '''
Connect with experienced mentors:

**Finding Mentors:**
1. Browse the Mentor Directory
2. Filter by expertise, industry, or availability
3. View mentor profiles and reviews

**Requesting Mentorship:**
1. Tap "Request Mentorship" on a mentor's profile
2. Write a brief introduction about yourself
3. Explain what guidance you're seeking

**During Mentorship:**
• Schedule sessions via the app
• Chat with your mentor directly
• Share documents for feedback
• Rate your experience after sessions

**Tips:**
• Be respectful of mentor's time
• Come prepared with questions
• Follow up on advice given
''',
                      isDark: isDark,
                    ),

                    // Contact Support
                    _HelpSection(
                      icon: Icons.contact_support_rounded,
                      title: 'Contact Support',
                      content: '''
Need more help? We're here for you!

**Email Support:**
tryakekoai@gmail.com

**Phone Support:**
+234 703 219 6863

**Response Time:**
Typically within 24-48 hours

**When Contacting Support:**
• Describe your issue clearly
• Include screenshots if helpful
• Mention the app version

**Common Issues:**
• Login problems - Try resetting password
• Content not loading - Check internet connection
• AI not responding - Check your AI credits balance
''',
                      isDark: isDark,
                    ),

                    const SizedBox(height: 16),
                    // Visit Website button
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            _openUrl('https://wa.me/2347032196863'),
                        icon: const Icon(Icons.chat_bubble_outline, size: 18),
                        label: const Text('Chat on WhatsApp'),
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 24),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ... (other methods _showFeedbackDialog etc remain unchanged)

  // I will targeting only the END of the _HelpSection class to replace the build method.
  // But wait, _HelpSection is at the end of the file.
  // I need to target the _HelpSection class implementation.

  // ... (intermediate code not shown)
  // I will just replace the _HelpSection class entirely.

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
                items:
                    [
                          'Bug Report',
                          'Feature Request',
                          'General Feedback',
                          'Other',
                        ]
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
                  onPressed: () async {
                    if (controller.text.isEmpty) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Please enter your feedback'),
                        ),
                      );
                      return;
                    }

                    // Show loading indicator or simple UI feedback immediately
                    Navigator.pop(ctx);

                    try {
                      final user = FirebaseAuth.instance.currentUser;
                      if (user == null) return;

                      // Generate ID
                      final id = FirebaseFirestore.instance
                          .collection('feedback')
                          .doc()
                          .id;

                      final feedback = UserFeedback(
                        id: id,
                        userId: user.uid,
                        userEmail: user.email,
                        userName: user.displayName,
                        feature: 'general', // Default for settings feedback
                        rating: 0, // No rating provided in this form
                        comment: controller.text,
                        timestamp: DateTime.now(),
                        metadata: {
                          'type': feedbackType,
                          'source': 'app_settings',
                        },
                      );

                      await FeedbackService().submitFeedback(feedback);

                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text(
                              'Thank you! Your feedback has been sent.',
                            ),
                            backgroundColor: Colors.green,
                          ),
                        );
                      }
                    } catch (e) {
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text('Failed to send: $e'),
                            backgroundColor: Colors.red,
                          ),
                        );
                      }
                    }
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
            const Text(
              'If you like using Akeko, please take a moment to rate us. It helps us grow!',
            ),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(
                5,
                (i) => IconButton(
                  icon: const Icon(Icons.star, color: Color(0xFF005A9C), size: 32),
                  onPressed: () {
                    Navigator.pop(ctx);
                    _openUrl(
                      'https://play.google.com/store/apps/details?id=com.akeko.app',
                    );
                  },
                ),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Maybe Later'),
          ),
        ],
      ),
    );
  }

  void _showAboutAppDialog(BuildContext context) {
    showAboutDialog(
      context: context,
      applicationName: 'Akeko+',
      applicationVersion: '1.0.0+5',
      applicationLegalese:
          '© 2026 Akeko Inc. All rights reserved.\n\nDeveloped by Impacttech Solutions Lab, Kaduna, Nigeria.',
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
        Text(
          'Akeko is your AI-powered career companion, helping you discover opportunities, prepare for exams, build professional resumes, and connect with mentors.',
        ),
      ],
    );
  }

  void _showTermsOfService(BuildContext context) {
    Navigator.pushNamed(context, AppRoutes.termsOfService);
  }

  void _showPrivacyPolicy(BuildContext context) {
    Navigator.pushNamed(context, AppRoutes.privacyPolicy);
  }

  void _openUrl(String url) async {
    final uri = Uri.parse(url);
    try {
      // Try external application first (good for WhatsApp/Play Store)
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        // Fallback to platform default
        await launchUrl(uri);
      }
    } catch (e) {
      debugPrint('Could not launch $url: $e');
      // Last resort fallback
      try {
        await launchUrl(uri);
      } catch (_) {}
    }
  }

  void _confirmSignOut(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign Out'),
        content: const Text('Are you sure you want to sign out?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await FirebaseAuth.instance.signOut();
              } catch (_) {}
              if (context.mounted) {
                Navigator.of(
                  context,
                ).pushNamedAndRemoveUntil(AppRoutes.welcome, (route) => false);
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
      subtitle: Text(
        subtitle,
        style: TextStyle(fontSize: 12, color: Colors.grey[500]),
      ),
      trailing: trailing ?? Icon(Icons.chevron_right, color: Colors.grey[400]),
      onTap: onTap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    );
  }
}

/// Collapsible help section with detailed guide content
class _HelpSection extends StatelessWidget {
  final IconData icon;
  final String title;
  final String content;
  final bool isDark;

  const _HelpSection({
    required this.icon,
    required this.title,
    required this.content,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: isDark ? Colors.white12 : Colors.grey.shade200),
      ),
      child: Theme(
        data: theme.copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          leading: Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: theme.colorScheme.primary.withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(icon, color: theme.colorScheme.primary, size: 22),
          ),
          title: Text(
            title,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          expandedCrossAxisAlignment: CrossAxisAlignment.start,
          children: [
            RichText(
              text: TextSpan(
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: isDark ? Colors.white70 : Colors.grey[700],
                  height: 1.6,
                ),
                children: _parseContent(content.trim()),
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<InlineSpan> _parseContent(String content) {
    final List<InlineSpan> spans = [];
    final RegExp boldRegex = RegExp(r'\*\*(.*?)\*\*');
    int lastMatchEnd = 0;

    for (final Match match in boldRegex.allMatches(content)) {
      if (match.start > lastMatchEnd) {
        spans.add(TextSpan(text: content.substring(lastMatchEnd, match.start)));
      }
      spans.add(
        TextSpan(
          text: match.group(1),
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
      );
      lastMatchEnd = match.end;
    }

    if (lastMatchEnd < content.length) {
      spans.add(TextSpan(text: content.substring(lastMatchEnd)));
    }

    return spans;
  }
}
