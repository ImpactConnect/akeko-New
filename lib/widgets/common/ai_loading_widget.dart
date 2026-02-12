import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';

class AILoadingWidget extends StatefulWidget {
  final String? message;
  final VoidCallback? onCancel;

  const AILoadingWidget({super.key, this.message, this.onCancel});

  @override
  State<AILoadingWidget> createState() => _AILoadingWidgetState();
}

class _AILoadingWidgetState extends State<AILoadingWidget>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _scaleAnimation;
  late Timer _tipTimer;
  int _currentTipIndex = 0;

  final List<String> _tips = [
    "Analyzing your question...",
    "Reviewing key concepts...",
    "Consulting the knowledge base...",
    "Formulating a clear explanation...",
    "Checking similar examples...",
    "Almost there...",
  ];

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 1),
    )..repeat(reverse: true);

    _scaleAnimation = Tween<double>(
      begin: 0.95,
      end: 1.05,
    ).animate(CurvedAnimation(parent: _controller, curve: Curves.easeInOut));

    // Pick a random start tip
    _currentTipIndex = Random().nextInt(_tips.length);

    // Cycle tips every 2.5 seconds
    _tipTimer = Timer.periodic(const Duration(milliseconds: 2500), (timer) {
      if (mounted) {
        setState(() {
          _currentTipIndex = (_currentTipIndex + 1) % _tips.length;
        });
      }
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    _tipTimer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Stack(
      children: [
        // Semi-transparent background
        ModalBarrier(
          color: (isDark ? Colors.black : Colors.white).withValues(alpha: 0.85),
          dismissible: false,
        ),
        Center(
          child: ScaleTransition(
            scale: _scaleAnimation,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 24),
              margin: const EdgeInsets.symmetric(horizontal: 24),
              decoration: BoxDecoration(
                color: theme.cardColor,
                borderRadius: BorderRadius.circular(20),
                boxShadow: [
                  BoxShadow(
                    color: theme.primaryColor.withValues(alpha: 0.15),
                    blurRadius: 20,
                    offset: const Offset(0, 8),
                    spreadRadius: 2,
                  ),
                ],
                border: Border.all(
                  color: theme.primaryColor.withValues(alpha: 0.1),
                  width: 1.5,
                ),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Animated AI Icon (Pulse effect built-in to ScaleTransition)
                  Container(
                    width: 64,
                    height: 64,
                    decoration: BoxDecoration(
                      color: theme.primaryColor.withValues(alpha: 0.1),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      Icons.auto_awesome,
                      color: theme.primaryColor,
                      size: 32,
                    ),
                  ),
                  const SizedBox(height: 24),

                  // Main Loading Text
                  Text(
                    widget.message ?? "Thinking...",
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: theme.colorScheme.onSurface,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 12),

                  // Changing Tip
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 400),
                    child: Text(
                      _tips[_currentTipIndex],
                      key: ValueKey<int>(_currentTipIndex),
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                      textAlign: TextAlign.center,
                    ),
                  ),

                  // Cancel button (optional)
                  if (widget.onCancel != null) ...[
                    const SizedBox(height: 24),
                    TextButton(
                      onPressed: widget.onCancel,
                      child: const Text("Cancel"),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
