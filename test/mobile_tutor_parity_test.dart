import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:akeko_app/widgets/tutoring/inline_mastery_check_card.dart';
import 'package:akeko_app/widgets/tutoring/tutor_inline_diagram_card.dart';
import 'package:akeko_app/widgets/tutoring/tutor_response_parser.dart';

void main() {
  group('TutorResponseParser', () {
    test('segments Common Exam Traps and Next Step callouts cleanly', () {
      const sample = '''
Photosynthesis converts light energy into chemical energy.

### Common Exam Traps
- Confusing light-dependent and light-independent stages.
- Forgetting that chlorophyll absorbs red and blue light.

### Next Step
Ready to try a quick worked example?
''';
      final parsed = TutorResponseParser.segmentStudyResponse(sample);
      expect(parsed.mainBody, contains('Photosynthesis converts light energy'));
      expect(parsed.examTraps, isNotNull);
      expect(parsed.examTraps, contains('Confusing light-dependent'));
      expect(parsed.closingNote, isNotNull);
      expect(parsed.closingNote, contains('quick worked example'));
    });

    test('splits markdown cleanly at visualPlacement afterBlockIndex', () {
      const md = 'Block 0 intro.\n\nBlock 1 details.\n\nBlock 2 summary.';
      final split = TutorResponseParser.splitAtVisualAnchor(
        md,
        afterBlockIndex: 0,
      );
      expect(split.beforeVisuals, equals('Block 0 intro.'));
      expect(split.afterVisuals, equals('Block 1 details.\n\nBlock 2 summary.'));
    });

    test('strips backend error prefixes cleanly', () {
      expect(
        TutorResponseParser.cleanErrorMessage(
          'Exception: QUOTA_EXCEEDED: Daily limit reached.',
        ),
        equals('Daily limit reached.'),
      );
    });
  });

  group('InlineMasteryCheckCard', () {
    testWidgets('grades wrong selection and exposes Clarify This button', (
      tester,
    ) async {
      bool? answeredCorrect;
      String? clarifyPrompt;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: InlineMasteryCheckCard(
              masteryCheck: const {
                'question': 'Which organ produces eggs?',
                'options': ['Uterus', 'Ovary', 'Cervix', 'Vagina'],
                'correctIndex': 1,
                'explanation': 'Ovaries produce eggs and female hormones.',
                'conceptTag': 'Female Reproductive System',
              },
              onAnswered: (ok, _) => answeredCorrect = ok,
              onClarify: (prompt) => clarifyPrompt = prompt,
            ),
          ),
        ),
      );

      expect(find.text('Check Your Understanding'), findsOneWidget);
      await tester.tap(find.text('Uterus'));
      await tester.pumpAndSettle();

      expect(answeredCorrect, isFalse);
      expect(find.text('Ovaries produce eggs and female hormones.'), findsOneWidget);
      expect(find.text('Clarify This'), findsOneWidget);

      await tester.tap(find.text('Clarify This'));
      await tester.pump();
      expect(clarifyPrompt, isNotNull);
      expect(clarifyPrompt, contains('Female Reproductive System'));
    });

    testWidgets('grades correct selection with +10 Mastery XP feedback', (
      tester,
    ) async {
      bool? answeredCorrect;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: InlineMasteryCheckCard(
              masteryCheck: const {
                'question': 'What is 2 + 2?',
                'options': ['3', '4'],
                'correctIndex': 1,
                'explanation': '2 + 2 equals 4.',
                'conceptTag': 'Arithmetic',
              },
              onAnswered: (ok, _) => answeredCorrect = ok,
            ),
          ),
        ),
      );

      await tester.tap(find.text('4'));
      await tester.pumpAndSettle();

      expect(answeredCorrect, isTrue);
      expect(find.text('Spot on! +10 Mastery XP'), findsOneWidget);
    });
  });

  group('TutorInlineDiagramCard', () {
    testWidgets('shows Pro remaining quota and invokes generate callback', (
      tester,
    ) async {
      var tapped = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: TutorInlineDiagramCard(
              title: 'Plant Cell Structure',
              isProUnlimited: true,
              proDailyLimit: 8,
              proUsedToday: 2,
              onGenerateOrRetry: () => tapped = true,
            ),
          ),
        ),
      );

      expect(find.text('Plant Cell Structure'), findsOneWidget);
      expect(find.text('Pro · 6/8 left'), findsOneWidget);
      await tester.tap(find.text('View Diagram (Included in Pro)'));
      await tester.pump();
      expect(tapped, isTrue);
    });

    testWidgets('shows Upgrade / Top Up CTA on quota error', (tester) async {
      var upgraded = false;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: TutorInlineDiagramCard(
              title: 'Nephron',
              errorMessage: 'Daily diagram limit reached. Upgrade your plan.',
              onGenerateOrRetry: () {},
              onUpgradeOrTopUp: () => upgraded = true,
            ),
          ),
        ),
      );

      expect(find.text('Upgrade / Top Up'), findsOneWidget);
      await tester.tap(find.text('Upgrade / Top Up'));
      await tester.pump();
      expect(upgraded, isTrue);
    });
  });
}
