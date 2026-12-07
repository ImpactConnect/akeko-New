import 'dart:convert';
import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../utils/constants.dart';

class ExamAIService {
  final String _base = Constants.functionsBaseUrl;
  final http.Client _httpClient = http.Client();

  /// Get tutor response (non-streaming) from the cloud function
  Future<String> generateTutorResponse({
    required String uid,
    required String sessionId,
    required String subject,
    required String level,
    required String topic,
    required String text,
    String? stage,
    String? selectedArea,
    List<Map<String, String>>? conversationHistory,
  }) async {
    try {
      final url = Uri.parse(
        _base + Constants.generateTutorResponseEndpoint,
      );

      final payload = {
        'uid': uid,
        'sessionId': sessionId,
        'subject': subject,
        'level': level,
        'topic': topic,
        'text': text,
        'stage': stage ?? 'qa',
        if (selectedArea != null) 'selected_area': selectedArea,
        if (conversationHistory != null) 'conversation_history': conversationHistory,
      };

      debugPrint('[TutorResponse] Calling generateTutorResponse endpoint');
      debugPrint('[TutorResponse] Payload keys: ${payload.keys}');

      final response = await _httpClient.post(
        url,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(payload),
      );

      if (response.statusCode != 200) {
        debugPrint('[TutorResponse] Error: ${response.statusCode}');
        debugPrint('[TutorResponse] Response: ${response.body}');
        return 'Error: Server returned ${response.statusCode}';
      }

      try {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final responseText = data['text']?.toString() ?? data['response']?.toString() ?? '';
        
        if (responseText.isEmpty) {
          debugPrint('[TutorResponse] Empty response from server');
          return 'No response received from AI tutor.';
        }

        debugPrint('[TutorResponse] Success: ${responseText.length} chars');
        return responseText;
      } catch (e) {
        debugPrint('[TutorResponse] JSON parse error: $e');
        return response.body;
      }
    } catch (e, stack) {
      debugPrint('[TutorResponse] Fatal error: $e');
      debugPrint('[TutorResponse] Stack: $stack');
      return 'Error: ${e.toString()}';
    }
  }

  Future<Map<String, dynamic>> evaluateAnswer({
    required String uid,
    required String sessionId,
    required String question,
    required List<String> options,
    String? correctOption,
    required String studentAnswer,
    String? subject,
    String? examType,
    String? passage,
    String? explanation,
    String? imageUrl,
  }) async {
    // Debug: Log input parameters
    debugPrint('[ExamAI] ===== evaluateAnswer START =====');
    debugPrint('[ExamAI] Question: $question');
    debugPrint('[ExamAI] Options: $options');
    debugPrint('[ExamAI] correctOption: $correctOption');
    debugPrint('[ExamAI] studentAnswer: $studentAnswer');
    debugPrint('[ExamAI] subject: $subject');
    debugPrint('[ExamAI] explanation: ${explanation?.substring(0, explanation.length > 50 ? 50 : explanation.length) ?? "null"}...');
    
    // Try the new callable function first
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('examEvaluate');
      final payload = {
        'question': question,
        'options': options,
        'correctAnswer': correctOption,
        'studentAnswer': studentAnswer,
        'subject': subject,
        'passage': passage,
        'explanation': explanation,
        if (imageUrl != null && imageUrl.isNotEmpty) 'imageUrl': imageUrl,
      };
      debugPrint('[ExamAI] Calling examEvaluate with payload: ${payload.keys}');
      
      final result = await callable.call(payload);
      final data = result.data as Map<String, dynamic>?;
      
      debugPrint('[ExamAI] Response data: $data');
      
      if (data != null) {
        final isCorrect = data['isCorrect'];
        final feedback = data['feedback'] ?? data['explanation'];
        debugPrint('[ExamAI] isCorrect from server: $isCorrect (type: ${isCorrect.runtimeType})');
        debugPrint('[ExamAI] feedback: ${feedback?.toString().substring(0, feedback.toString().length > 100 ? 100 : feedback.toString().length)}...');
        debugPrint('[ExamAI] ===== evaluateAnswer END (SUCCESS) =====');
        
        return {
          'is_correct': isCorrect,
          'explanation': _cleanResponse(feedback),
          'improvement': 'Review the explanation above.',
        };
      }
    } catch (e, stack) {
      debugPrint('[ExamAI] examEvaluate callable failed: $e');
      debugPrint('[ExamAI] Stack: $stack');
    }

    // Fallback: Local check
    debugPrint('[ExamAI] Using LOCAL fallback check');
    final isCorrect = correctOption != null && studentAnswer == correctOption;
    debugPrint('[ExamAI] Local isCorrect: $isCorrect (correctOption=$correctOption, studentAnswer=$studentAnswer)');
    debugPrint('[ExamAI] ===== evaluateAnswer END (FALLBACK) =====');
    
    return {
      'is_correct': isCorrect,
      'explanation': explanation ?? (isCorrect ? 'Correct!' : 'Incorrect.'),
      'improvement': 'Try reviewing the concept and attempt again.',
    };
  }

  /// Detect the topic of a question using AI
  Future<String> detectTopic({
    required String question,
    String? subject,
    List<String>? options,
    String? imageUrl,
  }) async {
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('detectQuestionTopic');
      final result = await callable.call({
        'question': question,
        'subject': subject,
        'options': options,
        if (imageUrl != null && imageUrl.isNotEmpty) 'imageUrl': imageUrl,
      });
      final data = result.data as Map<String, dynamic>?;
      return data?['topic']?.toString() ?? subject ?? 'General Concepts';
    } catch (e) {
      debugPrint('[ExamAI] detectTopic failed: $e');
      // Fallback: return subject-based topic
      return subject != null ? '$subject Concepts' : 'General Concepts';
    }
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

  /// Evaluate all theory answers in batch (Standard Exam)
  Future<Map<String, dynamic>> evaluateTheoryExam({
    required String sessionId,
    required String uid,
    required List<Map<String, dynamic>> answers,
    String? subject,
    String? examType,
  }) async {
    // First try Cloud Function
    try {
      debugPrint('[ExamAI] Calling evaluateTheoryExam Cloud Function for session $sessionId...');
      final callable = FirebaseFunctions.instance.httpsCallable('evaluateTheoryExam');
      final result = await callable.call({
        'sessionId': sessionId,
        'uid': uid,
        'answers': answers,
        'subject': subject,
        'examType': examType,
      });
      final data = result.data;
      if (data is Map) {
        debugPrint('[ExamAI] Theory evaluation complete via CF: ${data.keys}');
        return Map<String, dynamic>.from(data);
      }
    } catch (cfError) {
      debugPrint('[ExamAI] Cloud Function failed: $cfError');
      debugPrint('[ExamAI] Falling back to HTTP endpoint...');
      
      // Fallback to HTTP endpoint (Cloud Run URL)
      try {
        final idToken = await FirebaseAuth.instance.currentUser?.getIdToken();
        final url = Uri.parse(Constants.examEvaluateTheoryUrl);
        final payload = {
          'sessionId': sessionId,
          'uid': uid,
          'answers': answers,
          'subject': subject,
          'examType': examType,
        };
        
        final res = await http.post(
          url,
          headers: {
            'Content-Type': 'application/json',
            if (idToken != null) 'Authorization': 'Bearer $idToken',
          },
          body: jsonEncode(payload),
        );
        
        if (res.statusCode == 200) {
          final data = jsonDecode(res.body);
          if (data is Map) {
            debugPrint('[ExamAI] Theory evaluation complete via HTTP: ${data.keys}');
            return Map<String, dynamic>.from(data);
          }
        } else {
          debugPrint('[ExamAI] HTTP fallback failed with status: ${res.statusCode}');
          debugPrint('[ExamAI] Response body: ${res.body}');
        }
      } catch (httpError) {
        debugPrint('[ExamAI] HTTP fallback also failed: $httpError');
      }
    }
    
    // Return error result if both methods fail
    return {
      'questions': const [],
      'total_score': 0,
      'max_total': 100,
      'percentage': 0,
      'overall_feedback': 'Evaluation failed. Please check your internet connection and try again.',
      'weaknesses': const [],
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
    List<String>? options,
    String? passage,
    String? imageUrl,
  }) async {
    // Try the new callable function first
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('examHint');
      final result = await callable.call({
        'question': question,
        'subject': subject,
        'options': options,
        'passage': passage,
        if (imageUrl != null && imageUrl.isNotEmpty) 'imageUrl': imageUrl,
      });
      final data = result.data as Map<String, dynamic>?;
      final text = data?['text']?.toString() ?? '';
      if (text.isNotEmpty) return _cleanResponse(text);
    } catch (e) {
      debugPrint('[ExamAI] examHint callable failed: $e');
    }

    // Fallback to HTTP endpoint
    final url = Uri.parse(_base + Constants.examExplainQuestionEndpoint);
    final payload = {
      'question': question,
      'subject': subject,
      'topic': topic,
      if (imageUrl != null && imageUrl.isNotEmpty) 'imageUrl': imageUrl,
    };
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
    return 'Think about the key concepts related to this question. Consider what makes each option distinct.';
  }

  Future<Map<String, dynamic>> generateFocusQuestions({
    required String course,
    required String topics,
    required int questionCount,
    required String questionType,
  }) async {
    // Migrated to Callable V2 to fix Authentication/V2 issues
    try {
      debugPrint('[ExamAI] Generating questions via Callable for $course ($topics)...');
      final callable = FirebaseFunctions.instance.httpsCallable('examGenerateQuestions');
      final result = await callable.call({
        'course': course,
        'topics': topics,
        'question_count': questionCount,
        'question_type': questionType,
      });
      final data = result.data;
      if (data is Map) {
        debugPrint('[ExamAI] Questions generated successfully.');
        return Map<String, dynamic>.from(data);
      } else {
         debugPrint('[ExamAI] Unexpected response format: $data');
      }
    } catch (e, stack) {
      debugPrint('[ExamAI] examGenerateQuestions failed: $e');
      debugPrint('[ExamAI] Stack trace: $stack');
    }
    return {'focus_areas': const [], 'questions': const []};
  }

  Future<List<String>> generateFocusAreas({
    required String course,
    required String topics,
  }) async {
    // Migrated to Callable V2 to fix V1 quota/secret issues
    try {
      final callable = FirebaseFunctions.instance.httpsCallable('examGenerateFocusAreas');
      final result = await callable.call({
        'course': course,
        'topics': topics,
      });
      final data = result.data;
      if (data is Map) {
        final map = Map<String, dynamic>.from(data);
        final areas = (map['focus_areas'] as List?)?.map((e) => e.toString()).toList();
        return areas ?? [];
      }
    } catch (e) {
      debugPrint('[ExamAI] examGenerateFocusAreas failed: $e');
    }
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

  /// Calls the unified 2nd Gen `examPrepAssistant` Cloud Function.
  /// Supported actions: `hint`, `eli10`, `analyze_results`, `generate_custom_exam`.
  Future<Map<String, dynamic>> callExamPrepAssistant({
    required String action,
    Map<String, dynamic>? payload,
  }) async {
    final callable = FirebaseFunctions.instance.httpsCallable(
      'examPrepAssistant',
      options: HttpsCallableOptions(timeout: const Duration(seconds: 90)),
    );
    final res = await callable.call(<String, dynamic>{
      'action': action,
      ...?payload,
    });
    if (res.data is Map) {
      return Map<String, dynamic>.from(res.data as Map);
    }
    return <String, dynamic>{};
  }

  /// Saves missed exam questions to `users/{uid}/flashcards` using the unified
  /// spaced-repetition deck schema shared between Web and Mobile.
  Future<String> saveMissedQuestionsToFlashcards({
    required String uid,
    required String subject,
    required String examLabel,
    required List<Map<String, dynamic>> missedItems,
  }) async {
    final cleanCards = missedItems
        .where((m) => (m['question'] ?? '').toString().trim().isNotEmpty)
        .take(30)
        .map((m) {
          final q = (m['question'] ?? '').toString().trim();
          final ans = (m['correctAnswer'] ?? '').toString().trim();
          final exp = (m['explanation'] ?? '').toString().trim();
          final topic = (m['topic'] ?? subject).toString().trim();
          return <String, dynamic>{
            'front': q,
            'back': [
              if (ans.isNotEmpty) 'Correct Answer: $ans',
              if (exp.isNotEmpty) exp,
            ].join('\n\n'),
            'conceptTag': topic.isNotEmpty ? topic : subject,
            'intervalDays': 1,
          };
        })
        .toList();

    if (cleanCards.isEmpty) {
      throw Exception('No missed questions to save.');
    }

    final deckId =
        'exam_missed_${DateTime.now().millisecondsSinceEpoch}_${subject.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '_')}';
    final nextReview = DateTime.now().add(const Duration(days: 1));

    await FirebaseFirestore.instance
        .collection('users')
        .doc(uid)
        .collection('flashcards')
        .doc(deckId)
        .set({
          'syllabusId': 'exam_prep',
          'subject': subject,
          'topicId': deckId,
          'topicTitle': 'Missed Questions: $examLabel',
          'cards': cleanCards,
          'nextReviewAt': Timestamp.fromDate(nextReview),
          'source': 'exam_prep_review',
          'createdAt': FieldValue.serverTimestamp(),
          'updatedAt': FieldValue.serverTimestamp(),
        });

    return deckId;
  }

  /// Helper to clean AI response: parses JSON/markdown if present and extracts feedback text.
  String _cleanResponse(dynamic input) {
    if (input == null) return '';
    String text = input.toString();

    // Direct Map check
    if (input is Map) {
      return input['feedback'] ?? input['explanation'] ?? input['text'] ?? text;
    }

    try {
      // Check for markdown code blocks wrapping JSON
      final jsonBlockRegex = RegExp(r'```(?:json)?\s*(\{[\s\S]*?\})\s*```');
      final match = jsonBlockRegex.firstMatch(text);
      if (match != null) {
        text = match.group(1)!;
      }

      // Check if it looks like JSON
      final trimmed = text.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          // Attempt to parse
          final Map<String, dynamic> data = jsonDecode(trimmed);
          // If parsed successfully, return the relevant text field
          return data['feedback'] ?? data['explanation'] ?? data['text'] ?? text;
        } catch (_) {
          // JSON decode failed (likely backslashes in LaTeX e.g. \frac).
          // Fallback: Use Regex to find "explanation": "..." or "feedback": "..."
          final feedbackRegex = RegExp(r'"(?:explanation|feedback|text)"\s*:\s*"((?:[^"\\]|\\.)*)"');
          final match = feedbackRegex.firstMatch(trimmed);
          if (match != null) {
            // Unescape the string (simple version)
            String val = match.group(1)!;
             // JSON strings use \\ for \, so we might need to unescape slightly, but 
             // for display we can often keep it. Let's return the captured group.
             // Ideally we'd use a json string decoder, but this is a fallback.
             // We can replace \\" with " and \\n with \n
             val = val.replaceAll(r'\"', '"').replaceAll(r'\n', '\n');
             // Be careful with \\ (backslash). In JSON \\ becomes \. 
             // If we have LaTeX \\frac, in JSON it is \\\\frac.
             val = val.replaceAll(r'\\', r'\'); 
             return val;
          }
        }
      }
    } catch (_) {
      // If parsing fails (e.g. malformed JSON or plain text with curly braces), return original text
    }
    return text;
  }
}
