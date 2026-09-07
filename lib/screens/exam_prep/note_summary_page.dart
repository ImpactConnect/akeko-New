import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/services.dart';
import '../../routes/app_routes.dart';
import '../../services/exam_prep_service.dart';
import '../../widgets/common/gradient_scaffold.dart';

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

    return GradientScaffold(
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
            
            // Scrollable Summary Section
            Container(
              height: 250,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceVariant.withOpacity(0.3),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
              ),
              child: Column(
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      child: Text(
                        summary.isNotEmpty ? summary : 'No summary available.',
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Icon(
                    Icons.keyboard_arrow_down,
                    size: 20,
                    color: Theme.of(context).colorScheme.primary.withOpacity(0.5),
                  ),
                ],
              ),
            ),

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
                        String qType = 'MCQ';
                        int getMaxForType(String type) => type == 'MCQ' ? 20 : 10;
                        
                        double sliderVal = 1;
                        double effectiveMax = getMaxForType(qType).toDouble();
                        final textController = TextEditingController(text: '1');

                        showModalBottomSheet(
                          context: context,
                          isScrollControlled: true,
                          backgroundColor: Theme.of(context).colorScheme.surface,
                          shape: const RoundedRectangleBorder(
                            borderRadius: BorderRadius.vertical(
                              top: Radius.circular(16),
                            ),
                          ),
                          builder: (ctx) {
                            return StatefulBuilder(
                              builder: (ctx, setSheet) {
                                void updateType(String newType) {
                                  setSheet(() {
                                    qType = newType;
                                    effectiveMax = getMaxForType(qType).toDouble();
                                    if (sliderVal > effectiveMax) {
                                      sliderVal = effectiveMax;
                                      textController.text = effectiveMax.toInt().toString();
                                    }
                                  });
                                }

                                return SafeArea(
                                  child: Padding(
                                    padding: EdgeInsets.fromLTRB(
                                      16,
                                      12,
                                      16,
                                      MediaQuery.of(ctx).viewInsets.bottom + 16,
                                    ),
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          'Question type',
                                          style: Theme.of(context).textTheme.titleMedium,
                                        ),
                                        const SizedBox(height: 6),
                                        RadioListTile<String>(
                                          title: const Text('Multiple Choice (MCQ)'),
                                          value: 'MCQ',
                                          groupValue: qType,
                                          onChanged: (v) => updateType(v ?? 'MCQ'),
                                        ),
                                        RadioListTile<String>(
                                          title: const Text('Theory / Open Answer'),
                                          value: 'Theory',
                                          groupValue: qType,
                                          onChanged: (v) => updateType(v ?? 'Theory'),
                                        ),
                                        const SizedBox(height: 12),
                                        Text(
                                          'Number of questions (Max: ${effectiveMax.toInt()})',
                                          style: Theme.of(context).textTheme.titleMedium,
                                        ),
                                        const SizedBox(height: 8),
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Slider(
                                                value: sliderVal.clamp(1.0, effectiveMax),
                                                min: 1,
                                                max: effectiveMax,
                                                divisions: (effectiveMax > 1 ? effectiveMax.toInt() - 1 : 1),
                                                label: sliderVal.round().toString(),
                                                onChanged: (v) {
                                                  setSheet(() {
                                                    sliderVal = v;
                                                    textController.text = v.round().toString();
                                                  });
                                                },
                                              ),
                                            ),
                                            SizedBox(
                                              width: 60,
                                              child: TextField(
                                                controller: textController,
                                                keyboardType: TextInputType.number,
                                                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                                                textAlign: TextAlign.center,
                                                decoration: const InputDecoration(
                                                  border: OutlineInputBorder(),
                                                  contentPadding: EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                                                ),
                                                onChanged: (val) {
                                                  final n = int.tryParse(val);
                                                  if (n != null) {
                                                    if (n >= 1 && n <= effectiveMax) {
                                                      setSheet(() => sliderVal = n.toDouble());
                                                    }
                                                  }
                                                },
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 16),
                                        SizedBox(
                                          width: double.infinity,
                                          child: ElevatedButton(
                                            onPressed: () async {
                                              // Prepare questions based on preferences
                                              List<Map<String, dynamic>> sourceQs = List<Map<String, dynamic>>.from(questions);
                                              List<Map<String, dynamic>> filtered;
                                              
                                              if (qType == 'MCQ') {
                                                filtered = sourceQs.where((q) => ((q['options'] as List?)?.isNotEmpty ?? false)).toList();
                                                if (filtered.isEmpty) filtered = sourceQs; // fallback
                                              } else {
                                                filtered = sourceQs.map((q) {
                                                  final m = Map<String, dynamic>.from(q);
                                                  m['options'] = const [];
                                                  return m;
                                                }).toList();
                                              }
                                              
                                              final targetCount = sliderVal.round().clamp(1, effectiveMax.toInt());
                                              List<Map<String, dynamic>> trimmed = [];
                                              if (filtered.isNotEmpty) {
                                                for (int i = 0; i < targetCount; i++) {
                                                  trimmed.add(Map<String, dynamic>.from(filtered[i % filtered.length]));
                                                }
                                              }
                                              
                                              Navigator.pop(ctx);
                                              
                                              // Start a session
                                              final uid = FirebaseAuth.instance.currentUser?.uid;
                                              final subjectFinal = 'Notes';
                                              final service = ExamPrepService();
                                              String? newSessionId;
                                              
                                              if (uid != null) {
                                                try {
                                                  newSessionId = await service.startSession(
                                                    uid: uid,
                                                    exam: 'Notes Practice',
                                                    subject: subjectFinal,
                                                    questionCount: trimmed.length,
                                                  );
                                                  if (newSessionId != null) {
                                                    await service.saveSessionData(
                                                      sessionId: newSessionId,
                                                      uid: uid,
                                                      questions: trimmed,
                                                      focusAreas: focusAreas,
                                                      extra: {
                                                        'question_type': qType,
                                                        'source_type': source.isNotEmpty ? source : 'typed',
                                                        'summary': summary,
                                                      },
                                                    );
                                                  }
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
