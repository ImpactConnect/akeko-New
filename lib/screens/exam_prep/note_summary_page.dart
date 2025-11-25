import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_prep_service.dart';

class ExamPrepNoteSummaryPage extends StatelessWidget {
  const ExamPrepNoteSummaryPage({super.key});

  @override
  Widget build(BuildContext context) {
    final args =
        ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    final summary = (args?['summary']?.toString() ?? '').trim();
    final insights = List<String>.from(args?['insights'] ?? const []);
    final focusAreas = List<String>.from(args?['focus_areas'] ?? const []);
    final source = args?['source']?.toString() ?? '';
    final questions = List<Map<String, dynamic>>.from(
      (args?['questions'] ?? const <Map<String, dynamic>>[]),
    );

    return Scaffold(
      appBar: AppBar(title: const Text('Note Summary')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: ListView(
          children: [
            if (source.isNotEmpty)
              Text(
                'Source: $source',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
            const SizedBox(height: 12),
            const Text(
              'Summary',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            Text(summary.isNotEmpty ? summary : 'No summary available.'),
            const SizedBox(height: 16),
            const Text(
              'Insights',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            if (insights.isEmpty)
              const Text('No insights found.')
            else
              ...insights.map(
                (e) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('• '),
                      Expanded(child: Text(e)),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 16),
            const Text(
              'Focus Areas',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            if (focusAreas.isEmpty)
              const Text('No focus areas detected.')
            else
              ...focusAreas.map(
                (e) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('• '),
                      Expanded(child: Text(e)),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: questions.isEmpty
                    ? null
                    : () {
                        final maxCount = questions.length;
                        String qType = 'MCQ';
                        // Allow selecting up to 20 questions; cap by available count
                        double sliderVal = 1;
                        showModalBottomSheet(
                          context: context,
                          isScrollControlled: true,
                          backgroundColor: Theme.of(
                            context,
                          ).colorScheme.surface,
                          shape: const RoundedRectangleBorder(
                            borderRadius: BorderRadius.vertical(
                              top: Radius.circular(16),
                            ),
                          ),
                          builder: (ctx) {
                            return StatefulBuilder(
                              builder: (ctx, setSheet) {
                                return SafeArea(
                                  child: Padding(
                                    padding: const EdgeInsets.fromLTRB(
                                      16,
                                      12,
                                      16,
                                      16,
                                    ),
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          'Question type',
                                          style: Theme.of(
                                            context,
                                          ).textTheme.titleMedium,
                                        ),
                                        const SizedBox(height: 6),
                                        RadioListTile<String>(
                                          title: const Text(
                                            'Multiple Choice (MCQ)',
                                          ),
                                          value: 'MCQ',
                                          groupValue: qType,
                                          onChanged: (v) => setSheet(
                                            () => qType = v ?? 'MCQ',
                                          ),
                                        ),
                                        RadioListTile<String>(
                                          title: const Text(
                                            'Theory / Open Answer',
                                          ),
                                          value: 'Theory',
                                          groupValue: qType,
                                          onChanged: (v) => setSheet(
                                            () => qType = v ?? 'Theory',
                                          ),
                                        ),
                                        const SizedBox(height: 12),
                                        Text(
                                          'Number of questions',
                                          style: Theme.of(
                                            context,
                                          ).textTheme.titleMedium,
                                        ),
                                        Slider(
                                          value: sliderVal,
                                          min: 1,
                                          max: (maxCount >= 20 ? 20 : maxCount)
                                              .toDouble(),
                                          divisions: (maxCount >= 20
                                              ? 19
                                              : (maxCount - 1).clamp(0, 19)),
                                          label: sliderVal.round().toString(),
                                          onChanged: (v) =>
                                              setSheet(() => sliderVal = v),
                                        ),
                                        const SizedBox(height: 8),
                                        SizedBox(
                                          width: double.infinity,
                                          child: ElevatedButton(
                                            onPressed: () async {
                                              // Prepare questions based on preferences
                                              List<Map<String, dynamic>>
                                              sourceQs =
                                                  List<
                                                    Map<String, dynamic>
                                                  >.from(questions);
                                              List<Map<String, dynamic>>
                                              filtered;
                                              if (qType == 'MCQ') {
                                                filtered = sourceQs
                                                    .where(
                                                      (q) =>
                                                          ((q['options']
                                                                  as List?)
                                                              ?.isNotEmpty ??
                                                          false),
                                                    )
                                                    .toList();
                                                if (filtered.isEmpty)
                                                  filtered =
                                                      sourceQs; // fallback
                                              } else {
                                                filtered = sourceQs.map((q) {
                                                  final m =
                                                      Map<String, dynamic>.from(
                                                        q,
                                                      );
                                                  m['options'] = const [];
                                                  return m;
                                                }).toList();
                                              }
                                              final count = sliderVal
                                                  .round()
                                                  .clamp(1, filtered.length);
                                              final trimmed = filtered
                                                  .take(count)
                                                  .toList();
                                              Navigator.pop(ctx);
                                              // Start a session for Notes Practice so summary and history work
                                              final uid = FirebaseAuth
                                                  .instance
                                                  .currentUser
                                                  ?.uid;
                                              // Subject should be a clean label, not the source type
                                              final subjectFinal = 'Notes';
                                              final service = ExamPrepService();
                                              String? newSessionId;
                                              if (uid != null) {
                                                try {
                                                  newSessionId = await service
                                                      .startSession(
                                                        uid: uid,
                                                        exam: 'Notes Practice',
                                                        subject: subjectFinal,
                                                        questionCount:
                                                            trimmed.length,
                                                      );
                                                  await service.saveSessionData(
                                                    sessionId: newSessionId!,
                                                    uid: uid,
                                                    questions: trimmed,
                                                    extra: {
                                                      'question_type': qType,
                                                      'source_type':
                                                          source.isNotEmpty
                                                          ? source
                                                          : 'typed',
                                                    },
                                                  );
                                                } catch (_) {}
                                              }
                                              Navigator.pushNamed(
                                                context,
                                                AppRoutes.examPrepNoteQuestions,
                                                arguments: {
                                                  'questions': trimmed,
                                                  'subject': subjectFinal,
                                                  'sessionId': newSessionId,
                                                },
                                              );
                                            },
                                            child: const Text('Practice Now'),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            );
                          },
                        );
                      },
                child: const Text('Start Questions from Notes'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
