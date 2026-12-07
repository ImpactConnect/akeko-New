// Top-level imports
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/bottom_nav_global.dart';
import '../../widgets/common/gradient_scaffold.dart';
import '../../utils/constants.dart';
import '../../widgets/appbar_global.dart';
import '../../services/tutor_service.dart';
import '../../services/syllabus_service.dart';
import '../../models/syllabus/syllabus.dart';
import '../../widgets/syllabus/add_syllabus_sheet.dart';
import '../syllabus/syllabus_topic_tutor_screen.dart';
import '../syllabus/flashcards_review_screen.dart';
import '../../widgets/tutoring/tutor_command_hub_section.dart';
import 'guided_tutor_session_screen.dart';

class AITutorHomePage extends StatefulWidget {
  const AITutorHomePage({super.key});

  @override
  State<AITutorHomePage> createState() => _AITutorHomePageState();
}

class _AITutorHomePageState extends State<AITutorHomePage> {
  final _db = FirebaseFirestore.instance;
  final SyllabusService _syllabusService = SyllabusService();
  String _searchQuery = '';

  Stream<QuerySnapshot<Map<String, dynamic>>> _sessionsStream(String uid) {
    return _db
        .collection('users')
        .doc(uid)
        .collection('tutor_sessions')
        .orderBy('last_updated', descending: true)
        .snapshots();
  }

  Future<void> _startNewSession() async {
    await showDialog(
      context: context,
      builder: (ctx) {
        final theme = Theme.of(ctx);
        final isDark = theme.brightness == Brightness.dark;
        return AlertDialog(
          backgroundColor: theme.colorScheme.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
          ),
          titlePadding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
          contentPadding: const EdgeInsets.fromLTRB(24, 16, 24, 8),
          actionsPadding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
          title: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      theme.colorScheme.primary.withOpacity(0.2),
                      theme.colorScheme.secondary.withOpacity(0.1),
                    ],
                  ),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.school_outlined,
                  color: theme.colorScheme.primary,
                ),
              ),
              const SizedBox(width: 14),
              const Expanded(
                child: Text(
                  'Start a New Session',
                  style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'How would you like to study today?',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.textTheme.bodyMedium?.color?.withOpacity(0.7),
                ),
              ),
              const SizedBox(height: 20),
              // Syllabus / Curriculum Study Mode button (NEW)
              Material(
                color: const Color(0xFF059669),
                borderRadius: BorderRadius.circular(14),
                child: InkWell(
                  onTap: () {
                    Navigator.pop(ctx);
                    Navigator.pushNamed(context, AppRoutes.syllabusJourney);
                  },
                  borderRadius: BorderRadius.circular(14),
                  child: const Padding(
                    padding: EdgeInsets.symmetric(
                      vertical: 14,
                      horizontal: 16,
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.explore_outlined,
                          color: Colors.white,
                          size: 22,
                        ),
                        SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Syllabus / Curriculum Mode',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 15,
                                ),
                              ),
                              SizedBox(height: 2),
                              Text(
                                'Follow School Term, Parent, WAEC/JAMB or University Course path',
                                style: TextStyle(
                                  color: Colors.white70,
                                  fontSize: 11,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.arrow_forward_ios,
                          color: Colors.white70,
                          size: 16,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              // By Subject/Topic button
              Material(
                color: theme.colorScheme.primary,
                borderRadius: BorderRadius.circular(14),
                child: InkWell(
                  onTap: () {
                    Navigator.pop(ctx);
                    showDialog(
                      context: context,
                      builder: (_) => const _NewSessionDialog(),
                    );
                  },
                  borderRadius: BorderRadius.circular(14),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      vertical: 14,
                      horizontal: 16,
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.menu_book_outlined,
                          color: Colors.white,
                          size: 22,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: const [
                              Text(
                                'By Subject/Topic',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w600,
                                  fontSize: 15,
                                ),
                              ),
                              SizedBox(height: 2),
                              Text(
                                'Choose a subject and topic to study',
                                style: TextStyle(
                                  color: Colors.white70,
                                  fontSize: 11,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.arrow_forward_ios,
                          color: Colors.white70,
                          size: 16,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              // Upload Notes button
              Material(
                color: isDark
                    ? const Color(0xFF2A2A3A)
                    : const Color(0xFFF0F4FF),
                borderRadius: BorderRadius.circular(14),
                child: InkWell(
                  onTap: () {
                    Navigator.pop(ctx);
                    Navigator.pushNamed(context, AppRoutes.aiTutorNoteIntro);
                  },
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      vertical: 14,
                      horizontal: 16,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: theme.colorScheme.primary.withOpacity(0.3),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          Icons.upload_file_outlined,
                          color: theme.colorScheme.primary,
                          size: 22,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Upload Note, Image, or Paste Text',
                                style: TextStyle(
                                  color: theme.colorScheme.primary,
                                  fontWeight: FontWeight.w600,
                                  fontSize: 14,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'Study from your own materials',
                                style: TextStyle(
                                  color: theme.textTheme.bodySmall?.color
                                      ?.withOpacity(0.6),
                                  fontSize: 11,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.arrow_forward_ios,
                          color: theme.colorScheme.primary.withOpacity(0.5),
                          size: 16,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
          ],
        );
      },
    );
  }

  Widget _buildStudyPathsCarousel(BuildContext context, String uid, bool isDark) {
    return StreamBuilder<List<Syllabus>>(
      stream: _syllabusService.streamUserSyllabuses(uid),
      builder: (context, sylSnap) {
        final syllabuses = sylSnap.data ?? const [];

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  'Your Study Paths',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                const Spacer(),
                StreamBuilder<List<Map<String, dynamic>>>(
                  stream: _syllabusService.streamFlashcards(uid),
                  builder: (ctx, deckSnap) {
                    final decks = deckSnap.data ?? const [];
                    if (decks.isEmpty) return const SizedBox.shrink();
                    return TextButton.icon(
                      onPressed: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => const FlashcardsReviewScreen()),
                        );
                      },
                      icon: const Icon(Icons.style_outlined, size: 15),
                      label: Text('Flashcards (${decks.length})', style: const TextStyle(fontSize: 12)),
                    );
                  },
                ),
                TextButton.icon(
                  onPressed: () => AddSyllabusSheet.show(
                    context,
                    onCreated: () {
                      if (mounted) setState(() {});
                    },
                  ),
                  icon: const Icon(Icons.add, size: 16),
                  label: const Text('Add Path', style: TextStyle(fontSize: 12)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            SizedBox(
              height: 138,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: syllabuses.length + 1,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (ctx, idx) {
                  if (idx == syllabuses.length) {
                    return InkWell(
                      onTap: () => AddSyllabusSheet.show(
                        context,
                        onCreated: () {
                          if (mounted) setState(() {});
                        },
                      ),
                      borderRadius: BorderRadius.circular(16),
                      child: Container(
                        width: 175,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: isDark ? const Color(0xFF1A2234) : const Color(0xFFF1F5F9),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: isDark ? Colors.white12 : const Color(0xFFCBD5E1),
                          ),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.auto_awesome, color: Color(0xFF0A66C2), size: 26),
                            const SizedBox(height: 8),
                            Text(
                              syllabuses.isEmpty ? 'Start a Subject Path' : 'Add Another Subject',
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
                            ),
                            const SizedBox(height: 4),
                            const Text(
                              'Paste scheme or auto-build',
                              textAlign: TextAlign.center,
                              style: TextStyle(fontSize: 11, color: Colors.grey),
                            ),
                          ],
                        ),
                      ),
                    );
                  }

                  final syl = syllabuses[idx];
                  final activeTopic = syl.currentActiveTopic;
                  final activeModule = syl.currentActiveModule;

                  return InkWell(
                    onTap: () {
                      if (activeTopic != null && activeModule != null) {
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => SyllabusTopicTutorScreen(
                              syllabus: syl,
                              module: activeModule,
                              topic: activeTopic,
                            ),
                          ),
                        );
                      } else {
                        Navigator.pushNamed(context, AppRoutes.syllabusJourney, arguments: syl.id);
                      }
                    },
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      width: 215,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: isDark ? const Color(0xFF1E293B) : Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: isDark ? Colors.white12 : const Color(0xFFE2E8F0),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF0A66C2).withAlpha(24),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  syl.sourceLabel,
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: Color(0xFF0A66C2),
                                  ),
                                ),
                              ),
                              Text(
                                '${syl.progressPercentage}%',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                  color: Color(0xFF059669),
                                ),
                              ),
                            ],
                          ),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                syl.courseCode != null && syl.courseCode!.isNotEmpty
                                    ? '${syl.courseCode} · ${syl.subject}'
                                    : syl.subject,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                activeTopic != null ? 'Next: ${activeTopic.title}' : 'View Roadmap',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 11, color: Colors.grey),
                              ),
                            ],
                          ),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(4),
                            child: LinearProgressIndicator(
                              value: syl.overallProgress.clamp(0.04, 1.0),
                              minHeight: 5,
                              backgroundColor: isDark ? Colors.white12 : const Color(0xFFE2E8F0),
                              valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFF059669)),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return GradientScaffold(
      appBar: const AppbarGlobal(),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Hero Header with gradient
          Container(
            margin: const EdgeInsets.only(bottom: 16),
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [Colors.indigo, Colors.blue.shade600],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(20),
              boxShadow: [
                BoxShadow(
                  color: Colors.indigo.withAlpha(60),
                  blurRadius: 16,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(30),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.smart_toy_outlined,
                    color: Colors.white,
                    size: 28,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Meet Your Personal AI Tutor',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Ask any academic question, get step-by-step help and examples.',
                        style: TextStyle(
                          color: Colors.white.withAlpha(200),
                          fontSize: 13,
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          // AI PROGRESS COACH + STREAK/GOALS + 4-MODE STUDY SESSION LAUNCHER
          if (user != null) const TutorCommandHubSection(),
          const SizedBox(height: 16),
          // LIVE YOUR STUDY PATHS CAROUSEL (Matches Web Command Center!)
          if (user != null) _buildStudyPathsCarousel(context, user.uid, isDark),
          const SizedBox(height: 16),
          // What you can do — compact horizontal cards
          Text(
            'What you can do',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 6),
          SizedBox(
            height: 120,
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: const [
                  _TutorFeatureCard(
                    icon: Icons.menu_book_outlined,
                    title: 'Study by topic',
                    subtitle: 'Get guided explanations',
                  ),
                  _TutorFeatureCard(
                    icon: Icons.assignment_turned_in_outlined,
                    title: 'Do assignments',
                    subtitle: 'Step-by-step help',
                  ),
                  _TutorFeatureCard(
                    icon: Icons.upload_file_outlined,
                    title: 'Type or upload',
                    subtitle: 'Image/PDF/DOCX',
                  ),
                  _TutorFeatureCard(
                    icon: Icons.mic_none_outlined,
                    title: 'Use voice',
                    subtitle: 'Speak your question',
                  ),
                  _TutorFeatureCard(
                    icon: Icons.translate_outlined,
                    title: 'Local language',
                    subtitle: 'Get explanations',
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Your Tutor Sessions',
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ],
          ),
          const SizedBox(height: 8),
          TextField(
            onChanged: (q) => setState(() => _searchQuery = q.toLowerCase().trim()),
            decoration: InputDecoration(
              hintText: 'Search sessions by subject or topic...',
              hintStyle: const TextStyle(fontSize: 13),
              prefixIcon: const Icon(Icons.search, size: 20),
              suffixIcon: _searchQuery.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      onPressed: () => setState(() => _searchQuery = ''),
                    )
                  : null,
              contentPadding: const EdgeInsets.symmetric(vertical: 10, horizontal: 16),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: BorderSide(color: Colors.grey.withOpacity(0.3)),
              ),
              filled: true,
              fillColor: Theme.of(context).cardColor,
            ),
          ),
          const SizedBox(height: 12),
          if (user == null)
            const Text('Sign in to view and start tutor sessions')
          else
            StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: _sessionsStream(user.uid),
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                var docs = snap.data?.docs ?? [];
                if (_searchQuery.isNotEmpty) {
                  docs = docs.where((d) {
                    final data = d.data();
                    final subject = (data['session_name'] ?? data['subject'] ?? '').toString().toLowerCase();
                    final topic = (data['topic'] ?? '').toString().toLowerCase();
                    final level = (data['level'] ?? '').toString().toLowerCase();
                    return subject.contains(_searchQuery) || topic.contains(_searchQuery) || level.contains(_searchQuery);
                  }).toList();
                }
                if (docs.isEmpty) {
                  return Text(
                    _searchQuery.isNotEmpty
                        ? 'No sessions found matching "$_searchQuery"'
                        : 'No sessions yet. Start one below.',
                    style: TextStyle(color: Colors.grey[600]),
                  );
                }
                return ListView.separated(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemBuilder: (ctx, i) {
                    final d = docs[i];
                    final data = d.data();
                    final studyMode = data['study_mode'] as String?;
                    final sessionName = data['session_name'] as String?;
                    final subject = sessionName ?? data['subject'] ?? 'Subject';
                    final level = data['level'] ?? 'Level';
                    final ts = (data['last_updated'] as Timestamp?)?.toDate();
                    final subtitle = ts == null
                        ? level
                        : '$level • ${ts.toLocal()}';

                    // Different icon for summary vs chat
                    final icon = studyMode == 'summary'
                        ? Icons.auto_awesome_outlined
                        : Icons.menu_book_outlined;

                    return Card(
                      margin: const EdgeInsets.only(bottom: 4),
                      child: ListTile(
                        leading: CircleAvatar(child: Icon(icon)),
                        title: Text(
                          subject,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        subtitle: Text(
                          subtitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: IconButton(
                          icon: Icon(
                            Icons.delete_outline,
                            color: Colors.red.shade400,
                          ),
                          onPressed: () async {
                            final confirmed = await showDialog<bool>(
                              context: context,
                              builder: (ctx) => AlertDialog(
                                title: const Text('Delete Session?'),
                                content: const Text(
                                  'This will permanently remove this session and all its messages. This action cannot be undone.',
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () => Navigator.pop(ctx, false),
                                    child: const Text('Cancel'),
                                  ),
                                  FilledButton(
                                    onPressed: () => Navigator.pop(ctx, true),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: Colors.red,
                                    ),
                                    child: const Text('Delete'),
                                  ),
                                ],
                              ),
                            );

                            if (confirmed == true) {
                              await _deleteSessionWithMessages(
                                uid: user.uid,
                                sessionId: d.id,
                              );
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Session deleted'),
                                  ),
                                );
                              }
                            }
                          },
                        ),
                        onTap: () {
                          final sessionMode = (data['mode'] ?? '').toString();
                          final hasOutline = data['outline'] is List && (data['outline'] as List).isNotEmpty;
                          if (sessionMode == 'free_topic' ||
                              sessionMode == 'upload_note' ||
                              sessionMode == 'voice' ||
                              hasOutline) {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => GuidedTutorSessionScreen(
                                  sessionId: d.id,
                                  subject: subject,
                                  topic: (data['topic'] ?? sessionName ?? subject).toString(),
                                  level: level,
                                  mode: sessionMode.isNotEmpty ? sessionMode : 'free_topic',
                                  language: (data['language'] ?? 'en').toString(),
                                ),
                              ),
                            );
                          } else if (studyMode == 'summary') {
                            // Navigate to summary page
                            Navigator.pushNamed(
                              context,
                              AppRoutes.aiTutorSummary,
                              arguments: {
                                'sessionId': d.id,
                                'fileName': sessionName ?? 'Summary',
                                'fileUrl': data['file_url'],
                              },
                            );
                          } else {
                            // Navigate to chat page
                            Navigator.pushNamed(
                              context,
                              AppRoutes.aiTutorChat,
                              arguments: {
                                'sessionId': d.id,
                                'subject': subject,
                                'level': level,
                              },
                            );
                          }
                        },
                      ),
                    );
                  },
                  separatorBuilder: (ctx, i) => const SizedBox(height: 8),
                  itemCount: docs.length,
                );
              },
            ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _startNewSession,
        icon: const Icon(Icons.add),
        label: const Text('Start a Session'),
      ),
      bottomNavigationBar: const BottomNavGlobal(currentIndex: 2),
    );
  }
}

class _NewSessionDialog extends StatefulWidget {
  const _NewSessionDialog();

  @override
  State<_NewSessionDialog> createState() => _NewSessionDialogState();
}

class _NewSessionDialogState extends State<_NewSessionDialog> {
  static const List<String> _fallbackSubjects = [
    'English Language',
    'Mathematics',
    'Further Mathematics',
    'Biology',
    'Chemistry',
    'Physics',
    'Agricultural Science',
    'Economics',
    'Government',
    'Literature in English',
    'Civic Education',
    'Commerce',
    'Financial Accounting',
    'Geography',
    'Computer Studies',
    'History',
    'CRS',
    'IRS',
  ];
  List<String> _subjects = _fallbackSubjects;

  final _levels = const [
    'Primary',
    'Junior Secondary',
    'Senior Secondary',
    'Undergraduate',
    'Postgraduate',
    'Other',
  ];
  String? _subject;
  String? _level;
  final _subjectController = TextEditingController();
  final _topicController = TextEditingController();
  final _otherLevelController = TextEditingController();
  bool _starting = false;

  @override
  void initState() {
    super.initState();
    _loadSubjects();
  }

  Future<void> _loadSubjects() async {
    try {
      final doc = await FirebaseFirestore.instance.collection('app_config').doc('tutor_subjects').get();
      if (doc.exists && doc.data()?['subjects'] is List) {
        final list = List<String>.from(doc.data()!['subjects']);
        if (list.isNotEmpty && mounted) {
          setState(() => _subjects = list);
        }
      }
    } catch (_) {}
  }

  Future<void> _createSession() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null || _level == null) return;
    final subjectText = _subjectController.text.trim();
    final topic = _topicController.text.trim();
    if (topic.isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Please enter a topic')));
      return;
    }
    if (subjectText.isEmpty && _subject == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please enter a subject or select from list'),
        ),
      );
      return;
    }
    if (_starting) return;
    setState(() => _starting = true);
    final subjectFinal = subjectText.isNotEmpty
        ? subjectText
        : (_subject ?? '');
    final levelFinal =
        _level == 'Other' && _otherLevelController.text.trim().isNotEmpty
        ? _otherLevelController.text.trim()
        : _level!;
    final doc = FirebaseFirestore.instance
        .collection('users')
        .doc(user.uid)
        .collection('tutor_sessions')
        .doc();
    try {
      await doc.set({
        'subject': subjectFinal,
        'level': levelFinal,
        'topic': topic,
        'mode': 'area_selection',
        'created_at': FieldValue.serverTimestamp(),
        'last_updated': FieldValue.serverTimestamp(),
        'messages': [],
      });
    } catch (e) {
      setState(() => _starting = false);
      final msg = e is FirebaseException
          ? (e.message ?? 'Permission denied or network error')
          : 'Could not start session';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Could not start session: $msg')));
      return;
    }
    if (!mounted) return;
    Navigator.pop(context);
    Navigator.pushNamed(
      context,
      AppRoutes.aiTutorChat,
      arguments: {
        'sessionId': doc.id,
        'subject': subjectFinal,
        'level': levelFinal,
        'topic': topic,
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final surface = theme.colorScheme.surface;
    final borderColor = isDark
        ? const Color(0xFF3A3A3A)
        : const Color(0xFFE0E0E0);

    return AlertDialog(
      backgroundColor: surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
      contentPadding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
      actionsPadding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
      title: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF2A2A2A) : const Color(0xFFF1F5FF),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(Icons.school_outlined),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Text(
              'New Tutorial Session',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Autocomplete<String>(
              optionsBuilder: (TextEditingValue textEditingValue) {
                if (textEditingValue.text == '') {
                  return _subjects;
                }
                return _subjects.where((String option) {
                  return option.toLowerCase().contains(
                    textEditingValue.text.toLowerCase(),
                  );
                });
              },
              onSelected: (String selection) {
                setState(() {
                  _subject = selection;
                  _subjectController.text = selection;
                });
              },
              optionsViewBuilder: (context, onSelected, options) {
                return Align(
                  alignment: Alignment.topLeft,
                  child: Material(
                    elevation: 4.0,
                    shape: const RoundedRectangleBorder(
                      borderRadius: BorderRadius.vertical(
                        bottom: Radius.circular(12),
                      ),
                    ),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(
                        maxWidth: 280,
                        maxHeight: 250,
                      ),
                      child: ListView.builder(
                        padding: EdgeInsets.zero,
                        shrinkWrap: true,
                        itemCount: options.length,
                        itemBuilder: (BuildContext context, int index) {
                          final String option = options.elementAt(index);
                          return ListTile(
                            title: Text(option),
                            onTap: () {
                              onSelected(option);
                            },
                          );
                        },
                      ),
                    ),
                  ),
                );
              },
              fieldViewBuilder:
                  (
                    context,
                    textEditingController,
                    focusNode,
                    onFieldSubmitted,
                  ) {
                    return TextField(
                      controller: textEditingController,
                      focusNode: focusNode,
                      onChanged: (val) => _subjectController.text = val,
                      decoration: InputDecoration(
                        labelText: 'Subject',
                        hintText: 'Type/Select subject',
                        prefixIcon: const Icon(Icons.menu_book_outlined),
                        suffixIcon: const Icon(Icons.arrow_drop_down),
                        filled: true,
                        fillColor: isDark
                            ? const Color(0xFF1F1F1F)
                            : const Color(0xFFF7F7F7),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: borderColor),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: borderColor),
                        ),
                      ),
                    );
                  },
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _topicController,
              decoration: InputDecoration(
                labelText: 'Topic',
                hintText: 'e.g., Cost-Benefit Analysis',
                prefixIcon: const Icon(Icons.topic_outlined),
                filled: true,
                fillColor: isDark
                    ? const Color(0xFF1F1F1F)
                    : const Color(0xFFF7F7F7),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: borderColor),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: borderColor),
                ),
              ),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _level,
              items: _levels
                  .map((l) => DropdownMenuItem(value: l, child: Text(l)))
                  .toList(),
              onChanged: (v) => setState(() => _level = v),
              decoration: InputDecoration(
                labelText: 'Select Level',
                prefixIcon: const Icon(Icons.stairs_outlined),
                filled: true,
                fillColor: isDark
                    ? const Color(0xFF1F1F1F)
                    : const Color(0xFFF7F7F7),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: borderColor),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: borderColor),
                ),
              ),
              isExpanded: true,
              menuMaxHeight: 320,
            ),
            if (_level == 'Other')
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: TextField(
                  controller: _otherLevelController,
                  decoration: InputDecoration(
                    labelText: 'Enter Level',
                    prefixIcon: const Icon(Icons.edit_outlined),
                    filled: true,
                    fillColor: isDark
                        ? const Color(0xFF1F1F1F)
                        : const Color(0xFFF7F7F7),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide(color: borderColor),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide(color: borderColor),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _starting ? null : () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        ElevatedButton.icon(
          onPressed:
              (((_subjectController.text.trim().isNotEmpty) ||
                      (_subject != null)) &&
                  _level != null &&
                  !_starting)
              ? _createSession
              : null,
          icon: _starting
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.play_arrow),
          label: Text(_starting ? 'Starting…' : 'Start'),
          style: ElevatedButton.styleFrom(
            minimumSize: const Size(100, 40),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
          ),
        ),
      ],
    );
  }
}

class _TutorFeatureCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  const _TutorFeatureCard({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    return Container(
      width: 220,
      margin: const EdgeInsets.only(right: 12),
      decoration: BoxDecoration(
        color: theme.cardColor,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.12 : 0.06),
            blurRadius: 8,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: theme.colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, size: 26),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    style: theme.textTheme.titleSmall,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    subtitle,
                    style: theme.textTheme.bodySmall,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Future<void> _deleteSessionWithMessages({
  required String uid,
  required String sessionId,
}) async {
  await TutorService().deleteSession(uid, sessionId);
}
