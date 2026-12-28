import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:akeko_app/models/syllabus/syllabus_topic.dart';
import 'package:akeko_app/widgets/exam/exam_exhibit_banner.dart';
import 'package:akeko_app/widgets/exam/exam_submit_confirm_sheet.dart';
import 'package:akeko_app/widgets/exam/scientific_calculator_sheet.dart';

void main() {
  group('ScientificCalculatorEngine', () {
    test('evaluates arithmetic, powers, sqrt, log, and DEG trigonometry', () {
      expect(
        ScientificCalculatorEngine.evaluate('2^3 + 4 * 5'),
        closeTo(28.0, 1e-9),
      );
      expect(
        ScientificCalculatorEngine.evaluate('√(144) + log(100)'),
        closeTo(14.0, 1e-9),
      );
      expect(
        ScientificCalculatorEngine.evaluate('sin(30) + cos(60)'),
        closeTo(1.0, 1e-9),
      );
      expect(
        ScientificCalculatorEngine.formatResult(28.0),
        equals('28'),
      );
    });

    test('throws FormatException on division by zero or invalid syntax', () {
      expect(
        () => ScientificCalculatorEngine.evaluate('10 / 0'),
        throwsFormatException,
      );
      expect(
        () => ScientificCalculatorEngine.evaluate('sqrt(-4)'),
        throwsFormatException,
      );
    });
  });

  group('SyllabusTopic full schema & Quest stars', () {
    test('parses subtopics, learningSteps, examFocusNotes, and questStars', () {
      final topic = SyllabusTopic.fromMap({
        'id': 'top_1',
        'title': 'Electrolysis',
        'order': 1,
        'completed': true,
        'masteryScore': 96,
        'subtopics': ['Faraday First Law', 'Selective Discharge'],
        'learningSteps': [
          {'index': 0, 'title': 'Define electrolysis'},
        ],
        'examFocusNotes': ['Always state units in Coulombs.'],
      });

      expect(topic.subtopics, hasLength(2));
      expect(topic.learningSteps, hasLength(1));
      expect(topic.examFocusNotes.first, contains('Coulombs'));
      expect(topic.questStars, equals(3));

      final twoStar = topic.copyWith(mockScore: 87);
      expect(twoStar.questStars, equals(2));

      final oneStar = topic.copyWith(mockScore: 72);
      expect(oneStar.questStars, equals(1));

      final unmastered = topic.copyWith(status: TopicStatus.inProgress);
      expect(unmastered.questStars, equals(0));
    });
  });

  group('ExamSubmitConfirmSheet', () {
    testWidgets('shows Answered/Unanswered/Flagged stats and invokes jump',
        (tester) async {
      int? jumpedIndex;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ExamSubmitConfirmSheet(
              totalQuestions: 20,
              answeredCount: 15,
              flaggedCount: 2,
              firstUnansweredIndex: 4,
              firstFlaggedIndex: 7,
              onJumpToQuestion: (i) => jumpedIndex = i,
              onConfirmSubmit: () {},
            ),
          ),
        ),
      );

      expect(find.text('15'), findsOneWidget);
      expect(find.text('5'), findsOneWidget);
      expect(find.text('2'), findsOneWidget);
      expect(find.text('Jump to First Unanswered (Q5)'), findsOneWidget);

      await tester.tap(find.text('Jump to First Unanswered (Q5)'));
      await tester.pump();
      expect(jumpedIndex, equals(4));
    });

    testWidgets('invokes onConfirmSubmit when Submit Exam is tapped', (
      tester,
    ) async {
      var submitted = false;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ExamSubmitConfirmSheet(
              totalQuestions: 10,
              answeredCount: 10,
              flaggedCount: 0,
              onConfirmSubmit: () => submitted = true,
            ),
          ),
        ),
      );

      await tester.tap(find.text('Submit Exam'));
      await tester.pump();
      expect(submitted, isTrue);
    });
  });

  group('ExamExhibitBanner', () {
    testWidgets('renders stimulus title, chain badge, and passage markdown', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ExamExhibitBanner(
              stimulusTitle: 'Velocity-Time Graph',
              passage: 'Use the graph to answer questions 1 to 3.',
              groupIndex: 2,
              groupSize: 3,
            ),
          ),
        ),
      );

      expect(find.text('Velocity-Time Graph'), findsOneWidget);
      expect(find.text('Chained Exhibit · Q2 of 3'), findsOneWidget);
      expect(
        find.text('Use the graph to answer questions 1 to 3.'),
        findsOneWidget,
      );
    });
  });
}
