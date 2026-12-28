import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../models/syllabus/syllabus.dart';
import '../../routes/app_routes.dart';
import '../../services/syllabus_service.dart';
import '../../theme/app_colors.dart';
import '../../widgets/syllabus/add_syllabus_sheet.dart';
import 'flashcards_review_screen.dart';

class SyllabusLandingPage extends StatefulWidget {
  const SyllabusLandingPage({super.key});

  @override
  State<SyllabusLandingPage> createState() => _SyllabusLandingPageState();
}

class _SyllabusLandingPageState extends State<SyllabusLandingPage> {
  final SyllabusService _syllabusService = SyllabusService();
  final String? _userId = FirebaseAuth.instance.currentUser?.uid;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    if (_userId == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('AI Syllabus Journey')),
        body: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.lock_outline, size: 48, color: Colors.grey),
              const SizedBox(height: 16),
              const Text('Please sign in to access your study syllabuses.'),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () => Navigator.pushNamed(context, AppRoutes.signIn),
                child: const Text('Sign In'),
              ),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: isDark ? AppColors.darkSurface : const Color(0xFFF8FAFC),
      appBar: AppBar(
        elevation: 0,
        backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
        title: const Text(
          'AI Syllabus Journey',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
        ),
        actions: [
          StreamBuilder<List<Map<String, dynamic>>>(
            stream: _syllabusService.streamFlashcards(_userId),
            builder: (ctx, fSnap) {
              final decks = fSnap.data ?? const [];
              final dueCount = decks.where((d) {
                final raw = d['nextReviewAt'];
                if (raw == null) return true;
                final dt = raw is Timestamp
                    ? raw.toDate()
                    : DateTime.tryParse(raw.toString());
                return dt == null || !dt.isAfter(DateTime.now());
              }).length;
              return IconButton(
                icon: Badge(
                  isLabelVisible: dueCount > 0,
                  label: Text('$dueCount'),
                  child: const Icon(Icons.style_outlined),
                ),
                tooltip: 'Flashcards Vault',
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const FlashcardsReviewScreen(),
                  ),
                ),
              );
            },
          ),
          IconButton(
            icon: const Icon(Icons.help_outline_rounded),
            tooltip: 'About Syllabus Journey',
            onPressed: () => _showAboutDialog(context),
          ),
        ],
      ),
      body: StreamBuilder<List<Syllabus>>(
        stream: _syllabusService.streamUserSyllabuses(_userId),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          final syllabuses = snapshot.data ?? [];

          if (syllabuses.isEmpty) {
            return _buildEmptyState(context, isDark);
          }

          return _buildSyllabusList(context, syllabuses, isDark);
        },
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => AddSyllabusSheet.show(
          context,
          onCreated: () {
            if (mounted) setState(() {});
          },
        ),
        backgroundColor: AppColors.primaryBlue,
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text(
          'Add Syllabus',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context, bool isDark) {
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      child: Column(
        children: [
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(28),
            decoration: BoxDecoration(
              color: Color(0xFF0A66C2),
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF0A66C2).withAlpha(80),
                  blurRadius: 16,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Column(
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(40),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.account_tree_rounded,
                    size: 48,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 18),
                const Text(
                  'Transform Your Exam Prep',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.bold,
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 10),
                Text(
                  'Generate a structured, topic-by-topic study roadmap tailored for JAMB, WAEC, NECO, or your University courses.',
                  style: TextStyle(
                    color: Colors.white.withAlpha(220),
                    fontSize: 14,
                    height: 1.4,
                  ),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
          const SizedBox(height: 32),

          _buildFeatureRow(
            icon: Icons.checklist_rtl_rounded,
            title: 'Goal-Oriented Curriculum',
            subtitle: 'AI breaks down massive textbooks into digestible 45-minute topics.',
            isDark: isDark,
          ),
          const SizedBox(height: 16),
          _buildFeatureRow(
            icon: Icons.local_fire_department_rounded,
            title: 'High-Yield Exam Focus',
            subtitle: 'Automatically detects topics with frequent past-question appearances.',
            isDark: isDark,
          ),
          const SizedBox(height: 16),
          _buildFeatureRow(
            icon: Icons.psychology_rounded,
            title: '1-Tap AI Tutor & Mocks',
            subtitle: 'Directly launch voice tutoring or 10-question past-paper checks per topic.',
            isDark: isDark,
          ),
          const SizedBox(height: 36),

          SizedBox(
            width: double.infinity,
            height: 50,
            child: ElevatedButton.icon(
              onPressed: () => AddSyllabusSheet.show(
                context,
                onCreated: () {
                  if (mounted) setState(() {});
                },
              ),
              icon: const Icon(Icons.menu_book_rounded, color: Colors.white),
              label: const Text(
                'Add or Browse Syllabuses',
                style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primaryBlue,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 2,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFeatureRow({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool isDark,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkSurface : Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0),
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppColors.primaryBlue.withAlpha(20),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, color: AppColors.primaryBlue, size: 24),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                    color: isDark ? Colors.white : const Color(0xFF1E293B),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: TextStyle(
                    fontSize: 12,
                    color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSyllabusList(
    BuildContext context,
    List<Syllabus> syllabuses,
    bool isDark,
  ) {
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
      itemCount: syllabuses.length,
      itemBuilder: (context, index) {
        final syllabus = syllabuses[index];
        return _buildSyllabusCard(context, syllabus, isDark);
      },
    );
  }

  Widget _buildSyllabusCard(
    BuildContext context,
    Syllabus syllabus,
    bool isDark,
  ) {
    final activeTopic = syllabus.currentActiveTopic;
    final daysRemaining = syllabus.remainingDaysToExam;

    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkSurface : Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0),
        ),
        boxShadow: const [
          BoxShadow(color: Color(0x06000000), blurRadius: 8, offset: Offset(0, 3)),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: () {
            Navigator.pushNamed(
              context,
              AppRoutes.syllabusJourney,
              arguments: syllabus.id,
            );
          },
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top row: Exam pill + Subject + Menu
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: AppColors.primaryBlue.withAlpha(25),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        syllabus.examType.toUpperCase(),
                        style: const TextStyle(
                          color: AppColors.primaryBlue,
                          fontWeight: FontWeight.bold,
                          fontSize: 12,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    if (daysRemaining != null && daysRemaining > 0)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: Color(0xFF005A9C).withAlpha(25),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          '$daysRemaining days left',
                          style: const TextStyle(
                            color: Colors.deepOrange,
                            fontWeight: FontWeight.w600,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    const Spacer(),
                    PopupMenuButton<String>(
                      icon: const Icon(Icons.more_horiz, size: 20),
                      onSelected: (val) async {
                        if (val == 'archive') {
                          await _syllabusService.archiveSyllabus(syllabus.userId, syllabus.id);
                        } else if (val == 'delete') {
                          final confirm = await showDialog<bool>(
                            context: context,
                            builder: (ctx) => AlertDialog(
                              title: const Text('Delete Syllabus?'),
                              content: Text('Are you sure you want to delete ${syllabus.subject}?'),
                              actions: [
                                TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                                ElevatedButton(
                                  onPressed: () => Navigator.pop(ctx, true),
                                  style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
                                  child: const Text('Delete', style: TextStyle(color: Colors.white)),
                                ),
                              ],
                            ),
                          );
                          if (confirm == true) {
                            await _syllabusService.deleteSyllabus(syllabus.userId, syllabus.id);
                          }
                        }
                      },
                      itemBuilder: (ctx) => [
                        const PopupMenuItem(value: 'archive', child: Text('Archive')),
                        const PopupMenuItem(value: 'delete', child: Text('Delete', style: TextStyle(color: Colors.red))),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 10),

                // Subject Title
                Text(
                  syllabus.subject,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: isDark ? Colors.white : const Color(0xFF1E293B),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${syllabus.level} • ${syllabus.modules.length} Modules • ${syllabus.totalTopics} Topics',
                  style: TextStyle(
                    fontSize: 12,
                    color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                  ),
                ),
                const SizedBox(height: 16),

                // Progress Bar
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${syllabus.masteredTopics} of ${syllabus.totalTopics} Mastered',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: isDark ? Colors.white70 : const Color(0xFF475569),
                          ),
                        ),
                        Text(
                          '${syllabus.progressPercentage}%',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primaryBlue,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        value: syllabus.overallProgress,
                        minHeight: 6,
                        backgroundColor: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0),
                        valueColor: const AlwaysStoppedAnimation<Color>(AppColors.primaryBlue),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                // Active Next Topic Callout
                if (activeTopic != null)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          activeTopic.isHighYield ? Icons.local_fire_department : Icons.play_arrow_rounded,
                          size: 18,
                          color: activeTopic.isHighYield ? Color(0xFF005A9C) : AppColors.primaryBlue,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Current: ${activeTopic.title}',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: isDark ? Colors.white : const Color(0xFF1E293B),
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        const Icon(Icons.arrow_forward_ios_rounded, size: 12, color: Color(0xFF64748B)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showAboutDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('About AI Syllabus Journey'),
        content: const Text(
          'AI Syllabus Journey turns official exam curriculums into step-by-step masteries.\n\n'
          '1. Select your target exam & subject\n'
          '2. Study each topic with Akeko AI Tutor\n'
          '3. Take mock quizzes to test and master each checkpoint\n'
          '4. Track your streak and exam readiness score!',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Got it')),
        ],
      ),
    );
  }
}
