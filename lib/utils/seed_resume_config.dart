import 'package:cloud_firestore/cloud_firestore.dart';

Future<void> seedResumeProviders() async {
  final db = FirebaseFirestore.instance;

  // 1. Set Global Config (Active Provider)
  await db.doc('resume_ai/model_config/items/active_provider').set({
    'provider': 'openai',
    'fallback_provider': 'gemini',
    'updatedAt': FieldValue.serverTimestamp(),
  });

  // 2. Configure Providers
  final providers = [
    {
      'id': 'openai',
      'data': {
        'provider': 'openai',
        'model': 'gpt-4o',
        'apiKey': 'ENV',
        'temperature': 0.7,
        'maxTokens': 4096,
      }
    },
    {
      'id': 'gemini',
      'data': {
        'provider': 'gemini',
        'model': 'gemini-1.5-pro',
        'apiKey': 'ENV',
        'temperature': 0.7,
        'maxTokens': 8192,
      }
    },
    {
      'id': 'deepseek',
      'data': {
        'provider': 'deepseek',
        'model': 'deepseek-chat',
        'apiKey': 'ENV',
        'apiBase': 'https://api.deepseek.com/v1',
        'temperature': 0.7,
        'maxTokens': 4096,
      }
    }
  ];

  // Ensure parent document exists so it shows in console
  await db.doc('resume_ai/ai_providers').set({
    'created_at': FieldValue.serverTimestamp(),
    'note': 'Container for AI provider configurations',
  }, SetOptions(merge: true));

  for (final p in providers) {
    await db.doc('resume_ai/ai_providers/items/${p['id']}').set({
      ...(p['data'] as Map<String, dynamic>),
      'updatedAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  print('Resume providers seeded successfully via Flutter!');
}
