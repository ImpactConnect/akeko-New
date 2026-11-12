class SyllabusConfig {
  final String activeProvider;
  final String model;
  final double temperature;
  final int maxTokens;
  final List<String> supportedExams;
  final int defaultMockQuestionsCount;
  final int passMarkPercentage;
  final bool enableDocumentOcr;
  final bool enableVoiceTutorShortcut;

  const SyllabusConfig({
    this.activeProvider = 'google',
    this.model = 'gemini-2.5-flash',
    this.temperature = 0.5,
    this.maxTokens = 3500,
    this.supportedExams = const [
      'JAMB',
      'WAEC',
      'NECO',
      'POST-UTME',
      'GCE',
      'IGCSE',
      'SAT',
      'University / Custom'
    ],
    this.defaultMockQuestionsCount = 10,
    this.passMarkPercentage = 70,
    this.enableDocumentOcr = true,
    this.enableVoiceTutorShortcut = true,
  });

  factory SyllabusConfig.defaultConfig() => const SyllabusConfig();

  factory SyllabusConfig.fromMap(Map<String, dynamic> map) {
    final rawExams = map['supported_exams'];
    List<String> exams = [
      'JAMB',
      'WAEC',
      'NECO',
      'POST-UTME',
      'GCE',
      'IGCSE',
      'SAT',
      'University / Custom'
    ];
    if (rawExams is List && rawExams.isNotEmpty) {
      exams = rawExams.map((e) => e.toString()).toList();
    }

    return SyllabusConfig(
      activeProvider: map['active_provider']?.toString() ?? 'google',
      model: map['model']?.toString() ?? 'gemini-2.5-flash',
      temperature: (map['temperature'] as num?)?.toDouble() ?? 0.5,
      maxTokens: (map['max_tokens'] as num?)?.toInt() ?? 3500,
      supportedExams: exams,
      defaultMockQuestionsCount:
          (map['default_mock_questions_count'] as num?)?.toInt() ?? 10,
      passMarkPercentage: (map['pass_mark_percentage'] as num?)?.toInt() ?? 70,
      enableDocumentOcr: map['enable_document_ocr'] as bool? ?? true,
      enableVoiceTutorShortcut:
          map['enable_voice_tutor_shortcut'] as bool? ?? true,
    );
  }
}
