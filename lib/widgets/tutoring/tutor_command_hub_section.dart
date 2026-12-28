import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../screens/tutoring/guided_tutor_session_screen.dart';
import '../../screens/tutoring/voice_tutor_page.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';
import 'tutor_launch_sheet.dart';
import 'tutor_response_parser.dart';

/// Mobile AI Tutor Command Center section:
/// 1) Header with Credits / Top-Up pill + Language selector (`EN/YO/IG/HA/Pidgin`)
/// 2) Daily-cached AI Progress Coach + Live Streak & Study Goals stats
/// 3) 4-Mode Study Session Launcher (Curriculum Syllabus, Open Tutor, Note Lab, Voice)
/// 4) Quick Subject Launch chips
class TutorCommandHubSection extends StatefulWidget {
  const TutorCommandHubSection({super.key});

  @override
  State<TutorCommandHubSection> createState() => _TutorCommandHubSectionState();
}

class _TutorCommandHubSectionState extends State<TutorCommandHubSection> {
  static const List<String> _defaultSubjects = [
    'Mathematics',
    'English Language',
    'Physics',
    'Chemistry',
    'Biology',
    'Economics',
  ];

  final SyllabusService _service = SyllabusService();
  Map<String, dynamic>? _coach;
  Map<String, dynamic>? _stats;
  bool _loadingCoach = true;
  bool _launching = false;

  String _firstName = '';
  String _studentLevel = '';
  String _language = 'en';
  bool _isUnlimited = false;
  int _spendableCredits = 0;
  List<String> _quickSubjects = List<String>.from(_defaultSubjects);

  @override
  void initState() {
    super.initState();
    _loadProfile();
    _loadCoach();
  }

  Future<void> _loadProfile() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;
    try {
      final snap = await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .get();
      final d = snap.data() ?? const <String, dynamic>{};

      final fullName = (d['fullName'] ?? d['name'] ?? user.displayName ?? '')
          .toString()
          .trim();
      final first = fullName.isNotEmpty ? fullName.split(' ').first : '';

      final cls = (d['currentClass'] ?? d['currentLevel'] ?? '').toString().trim();
      final stream = (d['academicStream'] ?? d['discipline'] ?? '').toString().trim();
      final level = [cls, stream].where((e) => e.isNotEmpty).join(' • ');

      final rawSubjs =
          (d['currentSubjects'] as List<dynamic>?) ??
          (d['currentCourses'] as List<dynamic>?) ??
          const [];
      final profileSubjects = rawSubjs
          .map((e) => e.toString().trim())
          .where((e) => e.isNotEmpty)
          .toList();

      final mergedSubjects = <String>[
        ...profileSubjects,
        ..._defaultSubjects.where((s) => !profileSubjects.contains(s)),
      ].take(8).toList();

      final aiCredits = (d['ai_credits'] as num?)?.toInt() ?? 0;
      final orgCredits = (d['org_credits'] as num?)?.toInt() ?? 0;
      final savedLang =
          (d['preferredLanguage'] ?? d['preferred_voice_language'] ?? 'en')
              .toString();

      if (!mounted) return;
      setState(() {
        _firstName = first;
        _studentLevel = level;
        _language = tutorLanguageByCode(savedLang).code;
        _isUnlimited = d['is_unlimited'] == true || d['ai_unlimited'] == true;
        _spendableCredits = aiCredits + orgCredits;
        _quickSubjects = mergedSubjects;
      });
    } catch (_) {}
  }

  Future<void> _loadCoach({bool forceRefresh = false}) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) {
      if (mounted) setState(() => _loadingCoach = false);
      return;
    }
    setState(() => _loadingCoach = true);
    try {
      final res = await _service.fetchTutorProgressCoach(
        forceRefresh: forceRefresh,
      );
      if (mounted) {
        setState(() {
          _coach = res['coach'] is Map
              ? Map<String, dynamic>.from(res['coach'] as Map)
              : null;
          _stats = res['stats'] is Map
              ? Map<String, dynamic>.from(res['stats'] as Map)
              : null;
        });
      }
    } catch (_) {
      // Silent graceful fallback
    } finally {
      if (mounted) setState(() => _loadingCoach = false);
    }
  }

  Future<void> _pickLanguage() async {
    final selected = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'Tutor Language',
                    style: AppTextStyles.heading2(ctx),
                  ),
                ),
              ),
              ...kTutorLanguages.map((lang) {
                final active = lang.code == _language;
                return ListTile(
                  title: Text(lang.label),
                  trailing: active
                      ? Icon(
                          Icons.check_circle_rounded,
                          color: Theme.of(ctx).colorScheme.primary,
                        )
                      : null,
                  onTap: () => Navigator.pop(ctx, lang.code),
                );
              }),
              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );

    if (selected == null || selected == _language) return;
    setState(() => _language = selected);
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid != null) {
      _service.savePreferredLanguage(uid, selected);
    }
  }

  Future<void> _launchSession(
    String mode, {
    String? initialSubject,
    String? initialTopic,
  }) async {
    if (_launching) return;
    final launch = await TutorLaunchSheet.show(
      context,
      mode: mode,
      service: _service,
      initialSubject: initialSubject,
      initialTopic: initialTopic,
      initialLanguage: _language,
    );
    if (launch == null || !mounted) return;

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return;

    if (launch.mode == 'voice') {
      final sessionId = 'voice_${DateTime.now().millisecondsSinceEpoch}';
      await FirebaseFirestore.instance
          .collection('users')
          .doc(user.uid)
          .collection('tutor_sessions')
          .doc(sessionId)
          .set({
        'subject': launch.subject,
        'topic': launch.topic,
        'level': launch.level,
        'mode': 'voice',
        'language': launch.language,
        'voice': launch.voice,
        'session_name': '${launch.subject} • ${launch.topic}',
        'createdAt': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
      });
      if (!mounted) return;
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => VoiceTutorPage(
            sessionId: sessionId,
            subject: launch.subject,
            level: launch.level,
            topic: launch.topic,
            language: launch.language,
            voice: launch.voice,
          ),
        ),
      );
      return;
    }

    setState(() => _launching = true);
    try {
      final res = await _service.startGuidedTutorSession(
        mode: launch.mode,
        subject: launch.subject,
        topic: launch.topic,
        level: launch.level,
        educationLevel: launch.educationLevel,
        studentName: user.displayName,
        language: launch.language,
        diagramMode: launch.diagramMode,
        noteText: launch.noteText,
        fileName: launch.fileName,
        fileUrl: launch.fileUrl,
      );
      final sessionId = (res['sessionId'] ?? '').toString();
      if (sessionId.isEmpty) {
        throw Exception('Failed to create tutor session.');
      }
      if (!mounted) return;
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => GuidedTutorSessionScreen(
            sessionId: sessionId,
            subject: launch.subject,
            topic: launch.topic,
            level: launch.level,
            mode: launch.mode,
            language: launch.language,
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(TutorResponseParser.cleanErrorMessage('$e')),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _launching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final teal = isDark ? AppColors.highlightTealDark : AppColors.highlightTeal;
    final cardBg = isDark ? AppColors.darkCardBg : Colors.white;
    final surfaceAlt = isDark ? AppColors.darkElevatedBg : AppColors.lightCanvas;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;
    final langOpt = tutorLanguageByCode(_language);

    final streak = (_stats?['streakDays'] ?? 0).toString();
    final sessionsCount = (_stats?['totalSessions'] ?? 0).toString();
    final mastered = (_stats?['masteredTopics'] ?? 0).toString();
    final goalAvg = (_stats?['avgGoalProgress'] ?? 0).toString();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // 1. Clean Top Header: Greeting + Credits Pill + Language Switcher
        Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _firstName.isNotEmpty
                        ? 'AI Tutor · Hi, $_firstName'
                        : 'AI Tutor Studio',
                    style: AppTextStyles.heading2(context),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  if (_studentLevel.isNotEmpty)
                    Text(
                      _studentLevel,
                      style: AppTextStyles.caption(context),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            // Credits / Pro Pill
            InkWell(
              onTap: () =>
                  Navigator.pushNamed(context, AppRoutes.aiCreditPurchase),
              borderRadius: BorderRadius.circular(999),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: (!_isUnlimited && _spendableCredits <= 0)
                      ? (isDark ? AppColors.errorRedDark : AppColors.errorRed)
                          .withValues(alpha: 0.14)
                      : accent.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.bolt_rounded,
                      size: 14,
                      color: (!_isUnlimited && _spendableCredits <= 0)
                          ? (isDark ? AppColors.errorRedDark : AppColors.errorRed)
                          : accent,
                    ),
                    const SizedBox(width: 3),
                    Text(
                      _isUnlimited
                          ? 'Pro'
                          : _spendableCredits <= 0
                              ? 'Top Up'
                              : '$_spendableCredits Cr',
                      style: AppTextStyles.caption(context).copyWith(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: (!_isUnlimited && _spendableCredits <= 0)
                            ? (isDark
                                ? AppColors.errorRedDark
                                : AppColors.errorRed)
                            : accent,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 6),
            // Language Pill
            InkWell(
              onTap: _pickLanguage,
              borderRadius: BorderRadius.circular(999),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: borderColor),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.translate_rounded, size: 14, color: accent),
                    const SizedBox(width: 4),
                    Text(
                      langOpt.shortLabel,
                      style: AppTextStyles.caption(context).copyWith(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),

        if (_launching) ...[
          const SizedBox(height: 10),
          LinearProgressIndicator(
            color: accent,
            borderRadius: BorderRadius.circular(4),
          ),
        ],

        const SizedBox(height: 14),

        // 2. Academic Progress Coach + Telemetry Strip
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: BorderRadius.circular(AppRadius.md),
            border: Border.all(color: borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.auto_awesome_rounded, size: 16, color: accent),
                  const SizedBox(width: 6),
                  Text(
                    'Academic Coach',
                    style: AppTextStyles.caption(context).copyWith(
                      fontWeight: FontWeight.w700,
                      color: accent,
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    constraints: const BoxConstraints(),
                    padding: EdgeInsets.zero,
                    tooltip: 'Refresh coach remark',
                    icon: Icon(
                      Icons.refresh_rounded,
                      size: 18,
                      color: _loadingCoach ? Colors.grey : accent,
                    ),
                    onPressed: _loadingCoach
                        ? null
                        : () => _loadCoach(forceRefresh: true),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              if (_loadingCoach && _coach == null)
                const LinearProgressIndicator()
              else ...[
                Text(
                  _coach?['headline']?.toString() ??
                      'Keep building your study momentum!',
                  style: AppTextStyles.body(context).copyWith(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  _coach?['report']?.toString() ??
                      'Start a guided syllabus or outline session today to track your mastery.',
                  style: AppTextStyles.caption(context).copyWith(fontSize: 13),
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  _statChip(context, '${streak}d', 'Streak', surfaceAlt),
                  const SizedBox(width: 8),
                  _statChip(context, sessionsCount, 'Sessions', surfaceAlt),
                  const SizedBox(width: 8),
                  _statChip(context, mastered, 'Mastered', surfaceAlt),
                  const SizedBox(width: 8),
                  _statChip(context, '$goalAvg%', 'Goals', surfaceAlt),
                ],
              ),
            ],
          ),
        ),

        const SizedBox(height: 16),

        // 3. 4-Mode Study Session Launcher (2x2 Grid)
        Text(
          'Start a Study Session',
          style: AppTextStyles.subheading(context).copyWith(
            fontWeight: FontWeight.w700,
            color: isDark ? AppColors.darkText : AppColors.darkGray,
          ),
        ),
        const SizedBox(height: 10),
        GridView.count(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisCount: 2,
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.52,
          children: [
            _modeCard(
              context: context,
              icon: Icons.explore_outlined,
              color: teal,
              title: 'Curriculum Syllabus',
              subtitle: 'Roadmap & mastery quiz',
              cardBg: cardBg,
              borderColor: borderColor,
              onTap: () => Navigator.pushNamed(context, AppRoutes.syllabusJourney),
            ),
            _modeCard(
              context: context,
              icon: Icons.menu_book_outlined,
              color: accent,
              title: 'Open Tutor',
              subtitle: 'Outline + diagrams',
              cardBg: cardBg,
              borderColor: borderColor,
              onTap: () => _launchSession('free_topic'),
            ),
            _modeCard(
              context: context,
              icon: Icons.document_scanner_outlined,
              color: const Color(0xFF0891B2),
              title: 'Note & PDF Lab',
              subtitle: 'Camera, photo or PDF',
              cardBg: cardBg,
              borderColor: borderColor,
              onTap: () => _launchSession('upload_note'),
            ),
            _modeCard(
              context: context,
              icon: Icons.mic_none_rounded,
              color: const Color(0xFF7C3AED),
              title: 'Voice Tutor',
              subtitle: 'Live spoken coaching',
              cardBg: cardBg,
              borderColor: borderColor,
              onTap: () => _launchSession('voice'),
            ),
          ],
        ),

        const SizedBox(height: 14),

        // 4. Quick Subject Launch Strip
        Text(
          'Quick Subject Launch',
          style: AppTextStyles.caption(context).copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: _quickSubjects.map((subj) {
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ActionChip(
                  label: Text(subj),
                  avatar: Icon(Icons.play_arrow_rounded, size: 16, color: accent),
                  onPressed: () =>
                      _launchSession('free_topic', initialSubject: subj),
                ),
              );
            }).toList(),
          ),
        ),
      ],
    );
  }

  Widget _statChip(
    BuildContext context,
    String value,
    String label,
    Color bg,
  ) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: AppTextStyles.monoMetric(context, fontSize: 14),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: AppTextStyles.caption(context).copyWith(fontSize: 11.5),
            ),
          ],
        ),
      ),
    );
  }

  Widget _modeCard({
    required BuildContext context,
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required Color cardBg,
    required Color borderColor,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: BorderRadius.circular(AppRadius.md),
          border: Border.all(color: borderColor),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(9),
              ),
              child: Icon(icon, color: color, size: 19),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTextStyles.body(context).copyWith(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTextStyles.caption(context).copyWith(fontSize: 11.5),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
