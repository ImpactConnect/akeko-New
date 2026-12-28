// Shared language options, markdown segmentation, and block-level diagram
// interleaving helpers used by both Guided Tutor and Syllabus Tutor screens.

class TutorLanguageOption {
  final String code;
  final String label;
  final String shortLabel;

  const TutorLanguageOption({
    required this.code,
    required this.label,
    required this.shortLabel,
  });
}

const List<TutorLanguageOption> kTutorLanguages = [
  TutorLanguageOption(code: 'en', label: 'English', shortLabel: 'EN'),
  TutorLanguageOption(code: 'yo', label: 'Yoruba', shortLabel: 'YO'),
  TutorLanguageOption(code: 'ig', label: 'Igbo', shortLabel: 'IG'),
  TutorLanguageOption(code: 'ha', label: 'Hausa', shortLabel: 'HA'),
  TutorLanguageOption(code: 'pidgin', label: 'Nigerian Pidgin', shortLabel: 'PID'),
];

TutorLanguageOption tutorLanguageByCode(String code) {
  final normalized = code.trim().toLowerCase();
  for (final lang in kTutorLanguages) {
    if (lang.code == normalized) return lang;
  }
  return kTutorLanguages.first;
}

class TutorSegmentedResponse {
  final String mainBody;
  final String? examTraps;
  final String? closingNote;

  const TutorSegmentedResponse({
    required this.mainBody,
    this.examTraps,
    this.closingNote,
  });
}

class TutorMarkdownSplit {
  final String beforeVisuals;
  final String afterVisuals;

  const TutorMarkdownSplit({
    required this.beforeVisuals,
    required this.afterVisuals,
  });
}

class TutorResponseParser {
  /// Splits an assistant response into main body, optional `Common Exam Traps`
  /// callout, and optional `Next Step / Check-in` closing note.
  static TutorSegmentedResponse segmentStudyResponse(String raw) {
    if (raw.trim().isEmpty) {
      return const TutorSegmentedResponse(mainBody: '');
    }

    final lines = raw.replaceAll('\r\n', '\n').split('\n');
    final mainLines = <String>[];
    final trapLines = <String>[];
    final closingLines = <String>[];
    var bucket = 'main';

    final trapHeading = RegExp(
      r'^\s*(?:#{1,4}\s*|\*{2}\s*)?(?:⚠️\s*)?(?:common\s+exam\s+traps?|exam\s+traps?|examiner\s+traps?|watch\s+out(?:\s+for)?)\s*:?\s*(?:\*{2})?\s*$',
      caseSensitive: false,
    );
    final closingHeading = RegExp(
      r'^\s*(?:#{1,4}\s*|\*{2}\s*)?(?:next\s+step|check[- ]?in|closing\s+note|ready\s+to\s+continue)\b.*$',
      caseSensitive: false,
    );
    final genericHeading = RegExp(r'^\s*#{1,4}\s+\S');

    for (final line in lines) {
      if (trapHeading.hasMatch(line)) {
        bucket = 'traps';
        continue;
      }
      if (closingHeading.hasMatch(line)) {
        bucket = 'closing';
        final cleaned = line
            .replaceFirst(RegExp(r'^\s*#{1,4}\s*'), '')
            .replaceAll('**', '')
            .trim();
        if (cleaned.length > 26 &&
            !RegExp(
              r'^(next\s+step|check[- ]?in|closing\s+note)\s*:?$',
              caseSensitive: false,
            ).hasMatch(cleaned)) {
          closingLines.add(cleaned);
        }
        continue;
      }
      if (bucket == 'traps' && genericHeading.hasMatch(line)) {
        bucket = 'main';
      }

      if (bucket == 'traps') {
        trapLines.add(line);
      } else if (bucket == 'closing') {
        closingLines.add(line);
      } else {
        mainLines.add(line);
      }
    }

    final trapsText = trapLines.join('\n').trim();
    final closingText = closingLines.join('\n').trim();

    return TutorSegmentedResponse(
      mainBody: mainLines.join('\n').trim(),
      examTraps: trapsText.isNotEmpty ? trapsText : null,
      closingNote: closingText.isNotEmpty ? closingText : null,
    );
  }

  /// Splits markdown into two halves at `afterBlockIndex` (0-indexed paragraph
  /// block) so diagrams can be interleaved cleanly inside the lesson instead of
  /// always pushed to the bottom.
  static TutorMarkdownSplit splitAtVisualAnchor(
    String markdown, {
    int? afterBlockIndex,
  }) {
    final trimmed = markdown.trim();
    if (trimmed.isEmpty || afterBlockIndex == null || afterBlockIndex < 0) {
      return TutorMarkdownSplit(beforeVisuals: trimmed, afterVisuals: '');
    }

    final blocks = trimmed
        .split(RegExp(r'\n\s*\n'))
        .where((b) => b.trim().isNotEmpty)
        .toList();

    if (blocks.length <= 1 || afterBlockIndex >= blocks.length - 1) {
      return TutorMarkdownSplit(beforeVisuals: trimmed, afterVisuals: '');
    }

    final splitIdx = (afterBlockIndex + 1).clamp(1, blocks.length - 1);
    return TutorMarkdownSplit(
      beforeVisuals: blocks.sublist(0, splitIdx).join('\n\n'),
      afterVisuals: blocks.sublist(splitIdx).join('\n\n'),
    );
  }

  /// Extracts a normalized list of visual specs from a message map (supporting
  /// both `suggestedVisuals` arrays and legacy single `suggestedVisual`).
  static List<Map<String, dynamic>> extractSuggestedVisuals(
    Map<String, dynamic> message,
  ) {
    final result = <Map<String, dynamic>>[];
    final rawList = message['suggestedVisuals'];
    if (rawList is List) {
      for (final item in rawList) {
        if (item is Map) {
          final map = Map<String, dynamic>.from(item);
          if ((map['title']?.toString().trim().isNotEmpty ?? false) ||
              (map['prompt']?.toString().trim().isNotEmpty ?? false)) {
            result.add(map);
          }
        }
      }
    }
    if (result.isEmpty && message['suggestedVisual'] is Map) {
      final map = Map<String, dynamic>.from(message['suggestedVisual'] as Map);
      if ((map['title']?.toString().trim().isNotEmpty ?? false) ||
          (map['prompt']?.toString().trim().isNotEmpty ?? false)) {
        result.add(map);
      }
    }
    return result;
  }

  /// Strips backend quota/credit prefixes so error banners read cleanly.
  static String cleanErrorMessage(String raw) {
    return raw
        .replaceAll('Exception: ', '')
        .replaceFirst(
          RegExp(r'^(INSUFFICIENT_CREDITS|QUOTA_EXCEEDED|GUARDRAIL_LIMIT):\s*'),
          '',
        )
        .trim();
  }
}
