import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_text_styles.dart';

/// Safe recursive-descent DEG scientific expression evaluator.
/// Supports +, -, *, /, ^, (), sin, cos, tan, log (base-10), ln, sqrt, pi, unary -.
class ScientificCalculatorEngine {
  static double evaluate(String rawExpression) {
    final normalized = rawExpression
        .replaceAll('×', '*')
        .replaceAll('÷', '/')
        .replaceAll('−', '-')
        .replaceAll('π', 'pi')
        .replaceAll('√', 'sqrt')
        .replaceAll(' ', '')
        .toLowerCase();

    if (normalized.isEmpty) {
      throw const FormatException('Empty expression');
    }

    final parser = _ExprParser(normalized);
    final result = parser.parseExpression();
    if (!parser.isAtEnd) {
      throw const FormatException('Unexpected token');
    }
    if (result.isNaN || result.isInfinite) {
      throw const FormatException('Math error');
    }
    return result;
  }

  static String formatResult(double value) {
    if (value.abs() < 1e-12) return '0';
    if (value == value.roundToDouble() && value.abs() < 1e12) {
      return value.round().toString();
    }
    final fixed = value.toStringAsPrecision(10);
    return fixed
        .replaceFirst(RegExp(r'(\.\d*?[1-9])0+$'), r'$1')
        .replaceFirst(RegExp(r'\.0+$'), '');
  }
}

class _ExprParser {
  final String input;
  int pos = 0;

  _ExprParser(this.input);

  bool get isAtEnd => pos >= input.length;
  String get _peek => isAtEnd ? '' : input[pos];

  double parseExpression() {
    var value = _parseTerm();
    while (!isAtEnd && (_peek == '+' || _peek == '-')) {
      final op = input[pos++];
      final rhs = _parseTerm();
      value = op == '+' ? value + rhs : value - rhs;
    }
    return value;
  }

  double _parseTerm() {
    var value = _parsePower();
    while (!isAtEnd && (_peek == '*' || _peek == '/')) {
      final op = input[pos++];
      final rhs = _parsePower();
      if (op == '*') {
        value *= rhs;
      } else {
        if (rhs == 0) throw const FormatException('Division by zero');
        value /= rhs;
      }
    }
    return value;
  }

  double _parsePower() {
    var base = _parseUnary();
    if (!isAtEnd && _peek == '^') {
      pos++;
      final exp = _parsePower();
      base = math.pow(base, exp).toDouble();
    }
    return base;
  }

  double _parseUnary() {
    if (!isAtEnd && _peek == '+') {
      pos++;
      return _parseUnary();
    }
    if (!isAtEnd && _peek == '-') {
      pos++;
      return -_parseUnary();
    }
    return _parsePrimary();
  }

  double _parsePrimary() {
    if (isAtEnd) throw const FormatException('Unexpected end');

    if (_peek == '(') {
      pos++;
      final val = parseExpression();
      if (isAtEnd || _peek != ')') {
        throw const FormatException('Missing closing parenthesis');
      }
      pos++;
      return val;
    }

    // Constants & functions
    if (input.startsWith('pi', pos)) {
      pos += 2;
      return math.pi;
    }
    for (final fn in const ['sin', 'cos', 'tan', 'sqrt', 'log', 'ln']) {
      if (input.startsWith(fn, pos)) {
        pos += fn.length;
        final arg = _peek == '(' ? _parsePrimary() : _parseUnary();
        switch (fn) {
          case 'sin':
            return math.sin(arg * math.pi / 180.0);
          case 'cos':
            return math.cos(arg * math.pi / 180.0);
          case 'tan':
            return math.tan(arg * math.pi / 180.0);
          case 'sqrt':
            if (arg < 0) throw const FormatException('Negative sqrt');
            return math.sqrt(arg);
          case 'log':
            if (arg <= 0) throw const FormatException('Domain error');
            return math.log(arg) / math.ln10;
          case 'ln':
            if (arg <= 0) throw const FormatException('Domain error');
            return math.log(arg);
        }
      }
    }

    // Number
    final start = pos;
    var hasDot = false;
    while (!isAtEnd &&
        ((input.codeUnitAt(pos) >= 48 && input.codeUnitAt(pos) <= 57) ||
            (_peek == '.' && !hasDot))) {
      if (_peek == '.') hasDot = true;
      pos++;
    }
    if (start == pos) {
      throw FormatException('Unexpected character: $_peek');
    }
    return double.parse(input.substring(start, pos));
  }
}

/// Mobile-friendly DEG Scientific Calculator modal bottom sheet for CBT exams.
class ScientificCalculatorSheet extends StatefulWidget {
  const ScientificCalculatorSheet({super.key});

  static Future<void> show(BuildContext context) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Theme.of(context).brightness == Brightness.dark
          ? AppColors.darkDialogBg
          : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (_) => const ScientificCalculatorSheet(),
    );
  }

  @override
  State<ScientificCalculatorSheet> createState() =>
      _ScientificCalculatorSheetState();
}

class _ScientificCalculatorSheetState extends State<ScientificCalculatorSheet> {
  String _expression = '';
  String _result = '0';
  String? _error;

  void _append(String token) {
    setState(() {
      _error = null;
      _expression += token;
    });
  }

  void _backspace() {
    if (_expression.isEmpty) return;
    setState(() {
      _error = null;
      _expression = _expression.substring(0, _expression.length - 1);
    });
  }

  void _clear() {
    setState(() {
      _expression = '';
      _result = '0';
      _error = null;
    });
  }

  void _evaluate() {
    if (_expression.trim().isEmpty) return;
    try {
      final val = ScientificCalculatorEngine.evaluate(_expression);
      final formatted = ScientificCalculatorEngine.formatResult(val);
      setState(() {
        _result = formatted;
        _expression = formatted;
        _error = null;
      });
    } catch (_) {
      setState(() => _error = 'Math Error');
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = isDark ? AppColors.accentBlue : AppColors.primaryBlue;
    final surfaceAlt = isDark ? AppColors.darkSurface : AppColors.lightCanvas;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.borderLight;

    final rows = <List<({String label, String? token, bool isOp, bool isAction})>>[
      [
        (label: 'sin', token: 'sin(', isOp: true, isAction: false),
        (label: 'cos', token: 'cos(', isOp: true, isAction: false),
        (label: 'tan', token: 'tan(', isOp: true, isAction: false),
        (label: 'log', token: 'log(', isOp: true, isAction: false),
        (label: '√', token: '√(', isOp: true, isAction: false),
      ],
      [
        (label: '(', token: '(', isOp: true, isAction: false),
        (label: ')', token: ')', isOp: true, isAction: false),
        (label: '^', token: '^', isOp: true, isAction: false),
        (label: 'π', token: 'π', isOp: true, isAction: false),
        (label: 'AC', token: null, isOp: false, isAction: true),
      ],
      [
        (label: '7', token: '7', isOp: false, isAction: false),
        (label: '8', token: '8', isOp: false, isAction: false),
        (label: '9', token: '9', isOp: false, isAction: false),
        (label: '÷', token: '÷', isOp: true, isAction: false),
        (label: '⌫', token: null, isOp: false, isAction: true),
      ],
      [
        (label: '4', token: '4', isOp: false, isAction: false),
        (label: '5', token: '5', isOp: false, isAction: false),
        (label: '6', token: '6', isOp: false, isAction: false),
        (label: '×', token: '×', isOp: true, isAction: false),
        (label: '-', token: '-', isOp: true, isAction: false),
      ],
      [
        (label: '1', token: '1', isOp: false, isAction: false),
        (label: '2', token: '2', isOp: false, isAction: false),
        (label: '3', token: '3', isOp: false, isAction: false),
        (label: '+', token: '+', isOp: true, isAction: false),
        (label: '=', token: null, isOp: false, isAction: true),
      ],
      [
        (label: '0', token: '0', isOp: false, isAction: false),
        (label: '.', token: '.', isOp: false, isAction: false),
        (label: '00', token: '00', isOp: false, isAction: false),
        (label: 'ln', token: 'ln(', isOp: true, isAction: false),
        (label: 'Ans', token: _result, isOp: true, isAction: false),
      ],
    ];

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Icon(Icons.calculate_outlined, size: 18, color: accent),
                const SizedBox(width: 8),
                Text(
                  'Scientific Calculator (DEG)',
                  style: AppTextStyles.body(context).copyWith(
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
                const Spacer(),
                IconButton(
                  icon: const Icon(Icons.close, size: 20),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: surfaceAlt,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: borderColor),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    _expression.isEmpty ? '0' : _expression,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: AppTextStyles.monoMetric(context, fontSize: 15)
                        .copyWith(
                      color: isDark ? AppColors.darkTextMuted : AppColors.gray,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _error ?? _result,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTextStyles.monoMetric(context, fontSize: 26)
                        .copyWith(
                      color: _error != null
                          ? (isDark ? AppColors.errorRedDark : AppColors.errorRed)
                          : null,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            for (final row in rows)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  children: row.map((btn) {
                    final isEq = btn.label == '=';
                    final isClear = btn.label == 'AC';
                    final bg = isEq
                        ? accent
                        : isClear
                            ? (isDark
                                ? AppColors.errorRedDark.withValues(alpha: 0.2)
                                : AppColors.errorRed.withValues(alpha: 0.12))
                            : btn.isOp
                                ? accent.withValues(alpha: 0.12)
                                : surfaceAlt;
                    final fg = isEq
                        ? (isDark ? AppColors.darkAccentOnFill : Colors.white)
                        : isClear
                            ? (isDark ? AppColors.errorRedDark : AppColors.errorRed)
                            : btn.isOp
                                ? accent
                                : (isDark ? AppColors.darkText : AppColors.darkGray);

                    return Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: InkWell(
                          onTap: () {
                            if (btn.label == 'AC') {
                              _clear();
                            } else if (btn.label == '⌫') {
                              _backspace();
                            } else if (btn.label == '=') {
                              _evaluate();
                            } else if (btn.token != null) {
                              _append(btn.token!);
                            }
                          },
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            height: 44,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: bg,
                              borderRadius: BorderRadius.circular(10),
                              border: isEq ? null : Border.all(color: borderColor),
                            ),
                            child: Text(
                              btn.label,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: fg,
                              ),
                            ),
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
