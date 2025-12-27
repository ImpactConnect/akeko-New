// Top-level imports
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../routes/app_routes.dart';
import '../../widgets/common/bottom_nav_global.dart';
import '../../utils/constants.dart';
import '../../widgets/appbar_global.dart';

class AITutorHomePage extends StatefulWidget {
  const AITutorHomePage({super.key});

  @override
  State<AITutorHomePage> createState() => _AITutorHomePageState();
}

class _AITutorHomePageState extends State<AITutorHomePage> {
  final _db = FirebaseFirestore.instance;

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
            borderRadius: BorderRadius.circular(18),
          ),
          titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
          contentPadding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
          actionsPadding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          title: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: isDark
                      ? const Color(0xFF2A2A2A)
                      : const Color(0xFFF1F5FF),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.play_circle_outline),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'Start a new session',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Choose how you want to start: study by subject/topic or study from your note.',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: () {
                  Navigator.pop(ctx);
                  showDialog(
                    context: context,
                    builder: (_) => const _NewSessionDialog(),
                  );
                },
                icon: const Icon(Icons.school_outlined),
                label: const Text('By subject/topic'),
                style: ElevatedButton.styleFrom(
                  minimumSize: const Size(100, 44),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.pop(ctx);
                  Navigator.pushNamed(context, AppRoutes.aiTutorNoteIntro);
                },
                icon: const Icon(Icons.upload_file_outlined),
                label: const Text('Study from your note'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(100, 44),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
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

  @override
  Widget build(BuildContext context) {
    final user = FirebaseAuth.instance.currentUser;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: const AppbarGlobal(),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            color: isDark ? Colors.blueGrey.shade800 : Colors.blue.shade50,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  const Icon(Icons.smart_toy_outlined, size: 48),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: const [
                        Text(
                          'Meet Your Personal AI Tutor',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        SizedBox(height: 4),
                        Text(
                          'Ask any academic question, get step-by-step help and examples.',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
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
          Text(
            'Your Tutor Sessions',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          if (user == null)
            const Text('Sign in to view and start tutor sessions')
          else
            StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: _sessionsStream(user.uid),
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                final docs = snap.data?.docs ?? [];
                if (docs.isEmpty) {
                  return const Text('No sessions yet. Start one below.');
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
                    
                    // DEBUG: Log session data
                    debugPrint('[AITutorHome] Session ${d.id}: study_mode=$studyMode, session_name=$sessionName');
                    
                    // Different icon for summary vs chat
                    final icon = studyMode == 'summary' 
                        ? Icons.auto_awesome_outlined 
                        : Icons.menu_book_outlined;
                    
                    return Dismissible(
                      key: ValueKey(d.id),
                      direction: DismissDirection.endToStart,
                      background: Container(
                        alignment: Alignment.centerRight,
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        color: Colors.redAccent,
                        child: const Icon(
                          Icons.delete_outline,
                          color: Colors.white,
                        ),
                      ),
                      confirmDismiss: (_) async {
                        return await showDialog<bool>(
                              context: context,
                              builder: (ctx) => AlertDialog(
                                title: const Text('Delete session?'),
                                content: const Text(
                                  'This will remove the session and its messages.',
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () => Navigator.pop(ctx, false),
                                    child: const Text('Cancel'),
                                  ),
                                  TextButton(
                                    onPressed: () => Navigator.pop(ctx, true),
                                    child: const Text('Delete'),
                                  ),
                                ],
                              ),
                            ) ??
                            false;
                      },
                      onDismissed: (_) async {
                        final uid = user.uid;
                        await _deleteSessionWithMessages(
                          uid: uid,
                          sessionId: d.id,
                        );
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Session deleted')),
                        );
                      },
                      child: ListTile(
                        leading: CircleAvatar(
                          child: Icon(icon),
                        ),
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
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () {
                          // Navigate based on study_mode
                          debugPrint('[AITutorHome] Tapped session ${d.id}: study_mode=$studyMode');
                          if (studyMode == 'summary') {
                            // Navigate to summary page
                            debugPrint('[AITutorHome] Navigating to SUMMARY page');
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
                            debugPrint('[AITutorHome] Navigating to CHAT page (study_mode=$studyMode)');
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
  final _subjects = const [
    'English',
    'Math',
    'Biology',
    'Chemistry',
    'Physics',
    'Government',
    'Economics',
    'Agriculture',
    'Literature',
  ];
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
            LayoutBuilder(
              builder: (context, constraints) {
                return Autocomplete<String>(
                  optionsBuilder: (TextEditingValue textEditingValue) {
                    if (textEditingValue.text == '') {
                      return _subjects;
                    }
                    return _subjects.where((String option) {
                      return option.toLowerCase().contains(textEditingValue.text.toLowerCase());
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
                          borderRadius: BorderRadius.vertical(bottom: Radius.circular(12)),
                        ),
                        child: SizedBox(
                          width: constraints.maxWidth,
                          height: 250, // Limit height
                          child: ListView.builder(
                            padding: EdgeInsets.zero,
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
                  fieldViewBuilder: (context, textEditingController, focusNode, onFieldSubmitted) {
                    // Sync our controller with the autocomplete one if needed, 
                    // but better to just use the one provided by Autocomplete for the field.
                    // However, we need to extract the value for creation.
                    // We can listen to it.
                    if (textEditingController.text != _subjectController.text) {
                       // Keep them in sync? 
                       // Actually, let's just use textEditingController for the UI
                       // and update _subjectController when it changes.
                    }
                    
                    return TextField(
                      controller: textEditingController,
                      focusNode: focusNode,
                      onChanged: (val) => _subjectController.text = val, // Sync for validation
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
  // Delete messages in batches to avoid orphaned docs
  final db = FirebaseFirestore.instance;
  final msgsCol = db
      .collection('users')
      .doc(uid)
      .collection('tutor_sessions')
      .doc(sessionId)
      .collection('messages');
  try {
    QuerySnapshot<Map<String, dynamic>> snap;
    do {
      snap = await msgsCol.limit(500).get();
      if (snap.docs.isNotEmpty) {
        final batch = db.batch();
        for (final d in snap.docs) {
          batch.delete(d.reference);
        }
        await batch.commit();
      }
    } while (snap.docs.isNotEmpty);
  } catch (_) {}
  // Delete the session document
  await db
      .collection('users')
      .doc(uid)
      .collection('tutor_sessions')
      .doc(sessionId)
      .delete();
}
