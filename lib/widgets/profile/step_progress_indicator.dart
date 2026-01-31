import 'package:flutter/material.dart';

/// Progress indicator for multi-step wizards
class StepProgressIndicator extends StatelessWidget {
  final int currentStep;
  final int totalSteps;
  final List<String> stepLabels;

  const StepProgressIndicator({
    super.key,
    required this.currentStep,
    required this.totalSteps,
    required this.stepLabels,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
      child: Row(
        children: [
          for (int i = 0; i < totalSteps; i++) ...[
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Step circle
                  Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: i < currentStep
                          ? Colors.green
                          : i == currentStep
                              ? (isDark ? Colors.blue.shade300 : Colors.blue)
                              : Colors.grey.shade300,
                      border: Border.all(
                        color: i == currentStep
                            ? (isDark ? Colors.blue.shade100 : Colors.blue.shade700)
                            : Colors.transparent,
                        width: 2,
                      ),
                    ),
                    child: Center(
                      child: i < currentStep
                          ? const Icon(Icons.check, color: Colors.white, size: 18)
                          : Text(
                              '${i + 1}',
                              style: TextStyle(
                                color: i == currentStep ? Colors.white : Colors.grey.shade600,
                                fontWeight: FontWeight.bold,
                                fontSize: 14,
                              ),
                            ),
                    ),
                  ),
                  const SizedBox(height: 6),
                  // Step label
                  Text(
                    stepLabels[i],
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: i == currentStep ? FontWeight.bold : FontWeight.normal,
                      color: i <= currentStep
                          ? (isDark ? Colors.white : Colors.black87)
                          : Colors.grey.shade600,
                    ),
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            // Connection line between steps
            if (i < totalSteps - 1)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 32),
                  child: Container(
                    height: 2,
                    color: i < currentStep ? Colors.green : Colors.grey.shade300,
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}
