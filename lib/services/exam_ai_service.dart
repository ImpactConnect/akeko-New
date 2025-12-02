import 'dart:convert';
import 'package:http/http.dart' as http;
import '../utils/constants.dart';

class ExamAIService {
  final String _base = Constants.functionsBaseUrl;

  Future<Map<String, dynamic>> evaluateAnswer({
    required String uid,
    required String sessionId,
    required String question,
    required List<String> options,
    String? correctOption,
    required String studentAnswer,
    String? subject,
    String? examType,
  }) async {
    final url = Uri.parse(_base + Constants.examAnswerEvaluateEndpoint);
    final payload = {
      'uid': uid,
      'sessionId': sessionId,
      'question': question,
      'options': options,
      'correct_option': correctOption,
      'student_answer': studentAnswer,
      'subject': subject,
      'exam_type': examType,
    };
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    return {
      'is_correct': correctOption == null
          ? null
          : (studentAnswer == correctOption),
      'explanation': 'No AI feedback available right now.',
      'improvement': 'Try reviewing the concept and attempt again.',
    };
  }

  Future<String> explainLike10({
    required String topic,
    required String question,
  }) async {
    final url = Uri.parse(_base + Constants.examExplainLike10Endpoint);
    final payload = {'topic': topic, 'question': question};
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final text = data is Map<String, dynamic>
            ? (data['text']?.toString() ?? '')
            : '';
        if (text.isNotEmpty) return text;
      }
    } catch (_) {}
    return 'I will explain simply once the AI service is available.';
  }

  Future<String> teachTopic({
    required String subject,
    required String topic,
    String? level,
  }) async {
    final url = Uri.parse(_base + Constants.examTeachTopicEndpoint);
    final payload = {'subject': subject, 'topic': topic, 'level': level};
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final text = data is Map<String, dynamic>
            ? (data['text']?.toString() ?? '')
            : '';
        if (text.isNotEmpty) return text;
      }
    } catch (_) {}
    return 'Teaching content will appear here once connected.';
  }

  Future<Map<String, dynamic>> analyzeResults({
    required String uid,
    required String sessionId,
    required List<Map<String, dynamic>> questionsJson,
  }) async {
    final url = Uri.parse(_base + Constants.examAnalyzeResultsEndpoint);
    final payload = {
      'uid': uid,
      'sessionId': sessionId,
      'questions_json': questionsJson,
    };
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    return {
      'score': 0,
      'total': questionsJson.length,
      'details': const [],
      'strengths': const [],
      'weaknesses': const [],
      'recommendations': const [],
    };
  }

  Future<Map<String, dynamic>> predictCorrectAnswer({
    required String question,
    required List<String> options,
  }) async {
    final url = Uri.parse(_base + Constants.examPredictCorrectAnswerEndpoint);
    final payload = {'question': question, 'options': options};
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    return {'correct_option': null, 'reason': ''};
  }

  Future<String> explainQuestion({
    required String question,
    required String subject,
    String? topic,
  }) async {
    final url = Uri.parse(_base + Constants.examExplainQuestionEndpoint);
    final payload = {'question': question, 'subject': subject, 'topic': topic};
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final text = data is Map<String, dynamic>
            ? (data['text']?.toString() ?? '')
            : '';
        if (text.isNotEmpty) return text;
      }
    } catch (_) {}
    return 'This question explanation will be available once AI services are connected.';
  }

  Future<Map<String, dynamic>> generateFocusQuestions({
    required String course,
    required String topics,
    required int questionCount,
    required String questionType,
  }) async {
    final url = Uri.parse(_base + Constants.examGenerateQuestionsEndpoint);
    final payload = {
      'course': course,
      'topics': topics,
      'question_count': questionCount,
      'question_type': questionType,
    };
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    return {'focus_areas': const [], 'questions': const []};
  }

  Future<List<String>> generateFocusAreas({
    required String course,
    required String topics,
  }) async {
    final url = Uri.parse(_base + Constants.examGenerateFocusAreasEndpoint);
    final payload = {'course': course, 'topics': topics};
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final areas = (data is Map<String, dynamic>)
            ? (data['focus_areas'] as List?)?.map((e) => e.toString()).toList()
            : null;
        return List<String>.from(areas ?? const []);
      }
    } catch (_) {}
    return const [];
  }

  Future<Map<String, dynamic>> summarizeNotesText({
    required String text,
  }) async {
    final url = Uri.parse(_base + Constants.examSummarizeNotesEndpoint);
    final payload = {'note_text': text};
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    // Fallback: lightweight heuristic if server unreachable
    final cleaned = text.replaceAll(RegExp(r'\s+'), ' ').trim();
    final sentences = cleaned.split(RegExp(r'(?<=[.!?])\s+'));
    final summarySentences = sentences.take(5).toList();
    final summary = summarySentences.join(' ');
    // Heuristic question generation when server unreachable
    List<Map<String, dynamic>> hQuestions = _deriveQuestionsHeuristic(text, 5);
    return {
      'summary': summary.isNotEmpty
          ? summary
          : cleaned.substring(0, cleaned.length.clamp(0, 280)),
      'insights': const [
        'AI summarization unavailable. This is a quick fallback.',
      ],
      'focus_areas': const [],
      'questions': hQuestions,
    };
  }

  List<Map<String, dynamic>> _deriveQuestionsHeuristic(String text, int count) {
    final cleaned = text.replaceAll(RegExp(r'\s+'), ' ').trim();
    final sentences = cleaned
        .split(RegExp(r'(?<=[.!?])\s+'))
        .where((s) => s.trim().isNotEmpty)
        .toList();
    final out = <Map<String, dynamic>>[];
    for (
      var i = 0;
      i < (count < sentences.length ? count : sentences.length);
      i++
    ) {
      final s = sentences[i].trim();
      final q = s.length > 60 ? 'Explain: $s' : 'Define: $s';
      out.add({
        'question': q,
        'options': const <String>[],
        'answer': '',
        'explanation': '',
      });
    }
    if (out.isEmpty) {
      out.add({
        'question': 'Summarize the main idea from the notes.',
        'options': const <String>[],
        'answer': '',
        'explanation': '',
      });
    }
    return out;
  }

  Future<Map<String, dynamic>> summarizeNotesFile({
    required String fileName,
    List<int>? bytes,
    String? fileUrl,
  }) async {
    final url = Uri.parse(_base + Constants.examSummarizeNotesEndpoint);
    final payload = {
      'file_name': fileName,
      if (fileUrl != null) 'file_url': fileUrl,
      if (bytes != null) 'file_base64': base64Encode(bytes),
    };
    try {
      final res = await http.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data is Map<String, dynamic>) return data;
      }
    } catch (_) {}
    return {
      'summary':
          'Could not summarize the uploaded note right now. Paste notes text instead to proceed.',
      'insights': const [
        'Try providing text directly if file processing is unavailable.',
      ],
      'focus_areas': const [],
    };
  }

  static const Set<String> _stopwords = {
    'the',
    'and',
    'a',
    'an',
    'of',
    'to',
    'in',
    'is',
    'it',
    'for',
    'on',
    'as',
    'by',
    'with',
    'that',
    'this',
    'from',
    'at',
    'or',
    'be',
    'are',
    'was',
    'were',
    'but',
    'not',
    'can',
    'could',
    'should',
    'would',
    'will',
    'into',
    'about',
    'over',
    'under',
    'between',
    'within',
    'without',
    'then',
    'than',
  };
}
