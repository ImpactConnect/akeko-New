# Teach Me This - Image Support Fix

## Problem
The "Teach Me This" feature was not showing images to the AI tutor, even though questions had attached images. The AI would respond with "I don't have visual of the image" because the image URL was not being passed through the complete flow.

## Root Cause Analysis

### What Was Working ✅
1. **Topic Detection**: The `detectTopic()` function correctly received and used the image URL to identify the topic using GPT-4o vision
2. **Answer Evaluation**: The `evaluateAnswer()` function correctly passed image URLs to the AI for evaluation

### What Was Broken ❌
The "Teach Me This" flow had a missing link:

1. ✅ **Step 1**: User clicks "Teach Me This" → `detectTopic()` receives imageUrl and detects topic
2. ❌ **Step 2**: `_navigateToTutor()` creates Firestore tutor session but **did not store the image URL**
3. ❌ **Step 3**: `generateTutorResponse.js` reads session data but has no image URL to pass to AI model

**The Missing Data Flow:**
```
Question with Image
    ↓
detectTopic() ✅ (has imageUrl)
    ↓
_navigateToTutor() ❌ (imageUrl not passed)
    ↓
Firestore tutor_session ❌ (no source_image_url field)
    ↓
generateTutorResponse.js ❌ (no image to send to AI)
    ↓
AI Response: "I don't have visual of the image"
```

## Solution Implemented

### 1. Frontend Changes (lib/screens/exam_prep/exam_question_page.dart)

**Change 1: Pass imageUrl to _navigateToTutor()**
```dart
// Before
await _navigateToTutor(
  questionText,
  detectedTopic ?? widget.subject,
  opts,
);

// After
await _navigateToTutor(
  questionText,
  detectedTopic ?? widget.subject,
  opts,
  imageUrl: (current['imageUrl'] as String?) ??
      (current['image_url'] as String?) ??
      (current['mediaUrl'] as String?) ??
      (current['media_url'] as String?),
);
```

**Change 2: Store imageUrl in Firestore tutor session**
```dart
Future<void> _navigateToTutor(
  String questionText,
  String topic,
  List<String> opts, {
  String? imageUrl,  // ← Added parameter
}) async {
  // ...
  await sessionDoc.set({
    'subject': widget.subject,
    'topic': topic,
    'level': 'Exam Prep',
    'mode': 'area_selection',
    'source': 'exam_practice',
    'source_question': questionText,
    'source_options': opts,
    if (imageUrl != null && imageUrl.isNotEmpty) 'source_image_url': imageUrl,  // ← Added field
    'source_session_id': widget.sessionId,
    'source_question_index': index,
    'created_at': FieldValue.serverTimestamp(),
    'last_updated': FieldValue.serverTimestamp(),
    'messages': [],
  });
}
```

### 2. Backend Changes (functions/generateTutorResponse.js)

**Change 1: Read source_image_url from session**
```javascript
// Before
const sessionSource = (session.source || '').toString();
const sourceQuestion = (session.source_question || '').toString();
const sourceOptions = session.source_options || [];

// After
const sessionSource = (session.source || '').toString();
const sourceQuestion = (session.source_question || '').toString();
const sourceOptions = session.source_options || [];
const sourceImageUrl = (session.source_image_url || '').toString();  // ← Added
```

**Change 2: Use GPT-4o vision model when image is present**
```javascript
// VISION SUPPORT: If teaching exam practice question with image, use vision-capable format
if (promptId === 'tutor_question_teach_prompt' && sourceImageUrl) {
  console.log(`[TutorFn] Using vision model for exam practice question with image`);
  
  // Use OpenAI for vision
  const { OpenAI } = require('openai');
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  
  const visionMessages = [
    { role: 'system', content: 'You are a friendly and expert tutor helping students understand exam questions.' },
    {
      role: 'user',
      content: [
        { type: 'text', text: finalPrompt },
        { type: 'image_url', image_url: { url: sourceImageUrl, detail: 'high' } }
      ]
    }
  ];
  
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: visionMessages,
    max_tokens: 1000,
    temperature: 0.7,
  });
  
  llmText = completion.choices[0]?.message?.content || '';
}
```

## Complete Data Flow (After Fix)

```
Question with Image
    ↓
detectTopic() ✅ (receives imageUrl, uses GPT-4o vision)
    ↓
_navigateToTutor() ✅ (receives imageUrl parameter)
    ↓
Firestore tutor_session ✅ (stores source_image_url field)
    ↓
generateTutorResponse.js ✅ (reads source_image_url)
    ↓
GPT-4o Vision Model ✅ (receives image + prompt)
    ↓
AI Response: "Looking at the diagram in the image, I can see..."
```

## Testing Checklist

- [ ] Test "Teach Me This" on a question with an image
- [ ] Verify AI response references the image content
- [ ] Test "Teach Me This" on a question without an image (should work normally)
- [ ] Check Firestore tutor_sessions collection for `source_image_url` field
- [ ] Check Cloud Functions logs for "vision_model_used" log entry
- [ ] Verify no errors in Flutter console when navigating to tutor

## Deployment Steps

1. **Deploy Cloud Function:**
   ```bash
   firebase deploy --only functions:generateTutorResponse
   ```

2. **Rebuild Flutter App:**
   ```bash
   flutter clean
   flutter pub get
   flutter run
   ```

## Related Files Modified

- `lib/screens/exam_prep/exam_question_page.dart` - Frontend image URL passing
- `functions/generateTutorResponse.js` - Backend vision model integration

## Impact

- **Before**: AI tutor could not see images from exam questions, leading to incomplete explanations
- **After**: AI tutor receives and analyzes images using GPT-4o vision, providing complete visual explanations

## Notes

- Uses GPT-4o model for vision (higher cost but necessary for image analysis)
- Image detail set to 'high' for better diagram/chart analysis
- Fallback to normal text-only flow when no image is present
- Multiple field name support for image URLs (imageUrl, image_url, mediaUrl, media_url)
