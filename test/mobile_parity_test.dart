import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:akeko_app/config/hms_config.dart';
import 'package:akeko_app/widgets/common/bottom_nav_global.dart';
import 'package:akeko_app/widgets/math_markdown_body.dart';

void main() {
  group('Akeko+ Mobile Parity & Hardening Tests', () {
    test('HmsConfig exposes only server callable name (no client secrets)', () {
      expect(HmsConfig.tokenCallableName, equals('generate100msToken'));
    });

    test('escapeCurrencyDollars protects currency prose while preserving LaTeX math', () {
      const currencyQuestion =
          r'If you spend $200 on groceries, $150 on utilities, and $100 on entertainment, what are your total expenses?';
      final escaped = escapeCurrencyDollars(currencyQuestion);
      expect(escaped.contains(r'$200'), isFalse);
      expect(escaped.contains('USD_CURRENCY_TOKEN200'), isTrue);
      expect(escaped.contains('USD_CURRENCY_TOKEN150'), isTrue);
      expect(escaped.contains('USD_CURRENCY_TOKEN100'), isTrue);

      const realMath = r'Solve $x^2 + 3x - 4 = 0$ and $$E = mc^2$$.';
      final mathEscaped = escapeCurrencyDollars(realMath);
      expect(mathEscaped, equals(realMath));
    });

    testWidgets('MathMarkdownBody renders currency prose cleanly without LaTeX crash',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: MathMarkdownBody(
              data: r'Total cost is $200 on groceries, $150 on utilities, and $100 on rent.',
            ),
          ),
        ),
      );
      expect(find.byType(MathMarkdownBody), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('BottomNavGlobal invokes onTabSelected callback cleanly across all 5 core tabs',
        (tester) async {
      int selected = 0;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            bottomNavigationBar: BottomNavGlobal(
              currentIndex: selected,
              onTabSelected: (idx) => selected = idx,
            ),
          ),
        ),
      );

      expect(find.text('Home'), findsOneWidget);
      expect(find.text('AI Tutor'), findsOneWidget);
      expect(find.text('Planner'), findsOneWidget);
      expect(find.text('Exams'), findsOneWidget);
      expect(find.text('More'), findsOneWidget);

      await tester.tap(find.text('AI Tutor'));
      expect(selected, equals(1));
      await tester.tap(find.text('Planner'));
      expect(selected, equals(2));
      await tester.tap(find.text('Exams'));
      expect(selected, equals(3));
      await tester.tap(find.text('More'));
      expect(selected, equals(4));
    });
  });
}
