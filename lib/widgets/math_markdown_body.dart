import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:flutter_math_fork/flutter_math.dart';

/// Protects prose currency amounts like `$200 on groceries, $150 on utilities, and $100`
/// from being misinterpreted as inline `$...$` LaTeX math while preserving genuine
/// mathematical expressions like `$x^2 + 3x = 0$` or `$\frac{1}{2}$`.
String escapeCurrencyDollars(String raw) {
  if (!raw.contains(r'$')) return raw;

  // Preserve block math ($$...$$) untouched by temporarily masking it
  final blockTokens = <String>[];
  String working = raw.replaceAllMapped(
    RegExp(r'\$\$[\s\S]+?\$\$'),
    (m) {
      final idx = blockTokens.length;
      blockTokens.add(m.group(0)!);
      return '@@AKEKO_BLOCK_MATH_$idx@@';
    },
  );

  // Replace currency amounts like `$200`, `$1,500.50`, `$200 on groceries` where
  // `$` precedes digits that are followed by prose/comma/whitespace/end (not math operators)
  working = working.replaceAllMapped(
    RegExp(r'\$(\d[\d,]*(?:\.\d+)?)(?=\s*(?:[,.;:!?)\]]|\s+[A-Za-z]|$))'),
    (m) => 'USD_CURRENCY_TOKEN${m.group(1)}',
  );

  // Restore block math tokens
  for (int i = 0; i < blockTokens.length; i++) {
    working = working.replaceAll('@@AKEKO_BLOCK_MATH_$i@@', blockTokens[i]);
  }
  return working;
}

String _restoreCurrencyTokens(String text) {
  return text.replaceAll('USD_CURRENCY_TOKEN', r'$');
}

/// A widget that renders markdown content with LaTeX math equation support
/// and currency `$` protection.
class MathMarkdownBody extends StatelessWidget {
  final String data;
  final MarkdownStyleSheet? styleSheet;
  final bool selectable;

  const MathMarkdownBody({
    super.key,
    required this.data,
    this.styleSheet,
    this.selectable = false,
  });

  @override
  Widget build(BuildContext context) {
    final safeData = escapeCurrencyDollars(data);

    if (!_containsMath(safeData)) {
      return MarkdownBody(
        data: _restoreCurrencyTokens(safeData),
        styleSheet: styleSheet,
        selectable: selectable,
      );
    }

    final theme = Theme.of(context);
    final blockPattern = RegExp(
      r'(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])',
      multiLine: true,
    );

    final blockParts = safeData.split(blockPattern);
    final blockMatches = blockPattern.allMatches(safeData).toList();
    final widgets = <Widget>[];

    for (int i = 0; i < blockParts.length; i++) {
      if (blockParts[i].trim().isNotEmpty) {
        widgets.add(_buildInlineContent(blockParts[i], theme));
      }
      if (i < blockMatches.length) {
        widgets.add(_buildBlockMath(blockMatches[i].group(0)!, theme));
      }
    }

    if (widgets.isEmpty) {
      return MarkdownBody(
        data: _restoreCurrencyTokens(safeData),
        styleSheet: styleSheet,
        selectable: selectable,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: widgets,
    );
  }

  bool _containsMath(String content) {
    return content.contains(r'$$') ||
        content.contains(r'\[') ||
        content.contains(r'\(') ||
        (content.contains(r'$') && RegExp(r'\$[^\$\n]+\$').hasMatch(content)) ||
        content.contains(r'\frac{') ||
        content.contains(r'\sqrt{');
  }

  Widget _buildInlineContent(String content, ThemeData theme) {
    final inlinePattern = RegExp(
      r'(\$[^\$\n]*[\^_\\+\-*/=<>][^\$\n]*\$|'
      r'\\\([^\)]*[\^_\\+\-*/=<>][^\)]*\\\)|'
      r'\\frac\s*\{[^}]+\}\s*\{[^}]+\}|'
      r'\\sqrt\s*(?:\[[^\]]*\])?\s*\{[^}]+\})',
    );

    if (!inlinePattern.hasMatch(content)) {
      return MarkdownBody(
        data: _restoreCurrencyTokens(content),
        styleSheet: styleSheet,
        selectable: selectable,
      );
    }

    final lines = content.split('\n');
    final lineWidgets = <Widget>[];
    final baseStyle = styleSheet?.p ??
        theme.textTheme.bodyMedium ??
        const TextStyle(fontSize: 15);

    for (final line in lines) {
      if (line.trim().isEmpty) continue;
      if (!inlinePattern.hasMatch(line)) {
        lineWidgets.add(
          MarkdownBody(
            data: _restoreCurrencyTokens(line),
            styleSheet: styleSheet,
            selectable: selectable,
            shrinkWrap: true,
          ),
        );
        continue;
      }

      final spans = <InlineSpan>[];
      int lastEnd = 0;

      for (final match in inlinePattern.allMatches(line)) {
        if (match.start > lastEnd) {
          spans.add(
            TextSpan(
              text: _restoreCurrencyTokens(
                line.substring(lastEnd, match.start),
              ),
              style: baseStyle,
            ),
          );
        }

        String mathContent = match.group(0)!;
        if (mathContent.startsWith(r'$') &&
            mathContent.endsWith(r'$') &&
            !mathContent.startsWith(r'$$')) {
          mathContent = mathContent.substring(1, mathContent.length - 1);
        } else if (mathContent.startsWith(r'\(') &&
            mathContent.endsWith(r'\)')) {
          mathContent = mathContent.substring(2, mathContent.length - 2);
        }

        spans.add(
          WidgetSpan(
            alignment: PlaceholderAlignment.middle,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: Math.tex(
                mathContent,
                textStyle: baseStyle.copyWith(
                  fontSize: (baseStyle.fontSize ?? 15) * 1.05,
                ),
                onErrorFallback: (_) => Text(
                  mathContent,
                  style: baseStyle.copyWith(fontFamily: 'IBMPlexMono'),
                ),
              ),
            ),
          ),
        );
        lastEnd = match.end;
      }

      if (lastEnd < line.length) {
        spans.add(
          TextSpan(
            text: _restoreCurrencyTokens(line.substring(lastEnd)),
            style: baseStyle,
          ),
        );
      }

      lineWidgets.add(
        Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Text.rich(TextSpan(children: spans)),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: lineWidgets,
    );
  }

  Widget _buildBlockMath(String mathContent, ThemeData theme) {
    if (mathContent.startsWith(r'$$') && mathContent.endsWith(r'$$')) {
      mathContent = mathContent.substring(2, mathContent.length - 2).trim();
    } else if (mathContent.startsWith(r'\[') && mathContent.endsWith(r'\]')) {
      mathContent = mathContent.substring(2, mathContent.length - 2).trim();
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Center(
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Math.tex(
            mathContent,
            textStyle: theme.textTheme.bodyLarge?.copyWith(fontSize: 18),
            onErrorFallback: (_) => Text(
              mathContent,
              style: TextStyle(
                fontFamily: 'IBMPlexMono',
                color: theme.colorScheme.error,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
