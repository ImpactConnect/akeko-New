import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:flutter_math_fork/flutter_math.dart';

/// A widget that renders markdown content with LaTeX math equation support.
/// 
/// Detects math expressions in explicit delimiters:
/// - Inline: $...$ or \(...\)
/// - Block: $$...$$ or \[...\]
/// 
/// For inline math, uses Wrap to maintain text flow.
/// For block math, renders centered on its own line.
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
    // Check if content has any math at all
    if (!_containsMath(data)) {
      // No math detected, use regular markdown (fast path)
      return MarkdownBody(
        data: data,
        styleSheet: styleSheet,
        selectable: selectable,
      );
    }
    
    final theme = Theme.of(context);
    
    // Split by BLOCK math first ($$...$$ or \[...\])
    // Block math gets its own line, inline math flows with text
    final blockPattern = RegExp(
      r'(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])',
      multiLine: true,
    );
    
    final blockParts = data.split(blockPattern);
    final blockMatches = blockPattern.allMatches(data).toList();
    
    final widgets = <Widget>[];
    
    for (int i = 0; i < blockParts.length; i++) {
      // Add the text/inline-math part
      if (blockParts[i].trim().isNotEmpty) {
        widgets.add(_buildInlineContent(blockParts[i], theme));
      }
      
      // Add block math if there's a match at this position
      if (i < blockMatches.length) {
        widgets.add(_buildBlockMath(blockMatches[i].group(0)!, theme));
      }
    }
    
    if (widgets.isEmpty) {
      return MarkdownBody(
        data: data,
        styleSheet: styleSheet,
        selectable: selectable,
      );
    }
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: widgets,
    );
  }
  
  /// Check if content contains any math delimiters
  bool _containsMath(String content) {
    return content.contains(r'$$') || 
           content.contains(r'\[') || 
           content.contains(r'\(') ||
           (content.contains(r'$') && RegExp(r'\$[^\$\n]+\$').hasMatch(content)) ||
           content.contains(r'\frac{') ||
           content.contains(r'\sqrt{');
  }
  
  /// Build content that may contain inline math - renders as markdown
  /// For inline math like $x^2$, we let markdown handle it OR render as-is
  Widget _buildInlineContent(String content, ThemeData theme) {
    // Check for inline math patterns - ONLY match actual math expressions
    // Must contain operators like ^, _, +, -, *, /, =, or TeX commands
    // This avoids matching simple $X$ or $8$ which break layout
    final inlinePattern = RegExp(
      r'(\$[^\$\n]*[\^_\\+\-*/=<>][^\$\n]*\$|'  // $...$ with math operators
      r'\\\([^\)]*[\^_\\+\-*/=<>][^\)]*\\\)|'   // \(...\) with math operators
      r'\\frac\s*\{[^}]+\}\s*\{[^}]+\}|'        // \frac{}{}
      r'\\sqrt\s*(?:\[[^\]]*\])?\s*\{[^}]+\})', // \sqrt{} or \sqrt[]{}
    );
    
    if (!inlinePattern.hasMatch(content)) {
      // No inline math, just render as markdown
      return MarkdownBody(
        data: content,
        styleSheet: styleSheet,
        selectable: selectable,
      );
    }
    
    // Has inline math - split and render with Wrap for flow
    final parts = <_InlinePart>[];
    int lastEnd = 0;
    
    for (final match in inlinePattern.allMatches(content)) {
      if (match.start > lastEnd) {
        parts.add(_InlinePart(content.substring(lastEnd, match.start), isMath: false));
      }
      
      String mathContent = match.group(0)!;
      // Remove delimiters
      if (mathContent.startsWith(r'$') && mathContent.endsWith(r'$') && !mathContent.startsWith(r'$$')) {
        mathContent = mathContent.substring(1, mathContent.length - 1);
      } else if (mathContent.startsWith(r'\(') && mathContent.endsWith(r'\)')) {
        mathContent = mathContent.substring(2, mathContent.length - 2);
      }
      parts.add(_InlinePart(mathContent, isMath: true));
      lastEnd = match.end;
    }
    
    if (lastEnd < content.length) {
      parts.add(_InlinePart(content.substring(lastEnd), isMath: false));
    }
    
    // Build inline widgets
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      children: parts.map((part) {
        if (part.isMath) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 2),
            child: Math.tex(
              part.content,
              textStyle: theme.textTheme.bodyMedium?.copyWith(
                fontSize: (theme.textTheme.bodyMedium?.fontSize ?? 14) * 1.1,
              ),
              onErrorFallback: (error) => Text(
                '\$${part.content}\$',
                style: const TextStyle(fontFamily: 'monospace'),
              ),
            ),
          );
        } else {
          // Render text part as markdown
          return MarkdownBody(
            data: part.content,
            styleSheet: styleSheet,
            selectable: selectable,
            shrinkWrap: true,
          );
        }
      }).toList(),
    );
  }
  
  /// Build block math (centered, on its own line)
  Widget _buildBlockMath(String mathContent, ThemeData theme) {
    // Remove delimiters
    if (mathContent.startsWith(r'$$') && mathContent.endsWith(r'$$')) {
      mathContent = mathContent.substring(2, mathContent.length - 2).trim();
    } else if (mathContent.startsWith(r'\[') && mathContent.endsWith(r'\]')) {
      mathContent = mathContent.substring(2, mathContent.length - 2).trim();
    }
    
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Center(
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Math.tex(
            mathContent,
            textStyle: theme.textTheme.bodyLarge?.copyWith(
              fontSize: 18,
            ),
            onErrorFallback: (error) => Text(
              mathContent,
              style: TextStyle(
                fontFamily: 'monospace',
                color: theme.colorScheme.error,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _InlinePart {
  final String content;
  final bool isMath;
  
  _InlinePart(this.content, {this.isMath = false});
}
