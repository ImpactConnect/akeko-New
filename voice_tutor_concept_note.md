# Concept Note: Voice Tutor Mode for AI Student Tutor App

## 1. Project Overview

The existing product is a chat-based AI student tutor that allows students to select a subject and topic, ask questions, and receive educational responses powered by OpenAI.

The proposed enhancement is a **Voice Tutor Mode** that turns the existing text tutor into an interactive spoken tutor.

Students will be able to:

- Ask questions using their voice
- Receive AI answers as spoken audio
- Continue a natural back-and-forth conversation
- Select a preferred language
- Use Nigerian English and supported Nigerian local languages
- View the text transcript alongside the voice conversation
- Replay responses where necessary

The voice feature should be designed as an extension of the existing tutor rather than a separate application.

---

## 2. Main Objective

The objective is to provide students with a low-friction, conversational learning experience where they can speak naturally to the AI tutor and hear the tutor respond naturally.

The initial architecture will use:

**OpenAI Whisper → Existing OpenAI Tutor → 9jaLingo TTS → Flutter Audio Playback**

The system should stream generated speech where possible so that students do not have to wait for a complete audio file to be generated before hearing the response.

---

## 3. Proposed User Experience

### Text Tutor

The current experience remains unchanged:

```text
Student
   ↓
Types Question
   ↓
AI Tutor
   ↓
Text Answer
```

### Voice Tutor

The new experience becomes:

```text
Student speaks
      ↓
Speech-to-Text
      ↓
Existing AI Tutor
      ↓
Tutor Response
      ↓
9jaLingo Nigerian TTS
      ↓
Streaming Audio
      ↓
Student hears response
```

The student should be able to switch between Text Mode and Voice Mode without losing the current conversation.

---

## 4. Core Voice Tutor Features

### 4.1 Voice Input

Students can tap a microphone button and speak their question.

The application records the student's voice and sends the audio to the existing Whisper-based STT implementation.

Requirements:

- Microphone permission handling
- Start/stop recording
- Voice activity detection where appropriate
- Recording state indicator
- Error handling
- Network interruption handling
- Audio format supported by the STT service

---

### 4.2 Speech-to-Text

The existing OpenAI Whisper implementation will remain the primary speech recognition layer.

```text
Student Voice
     ↓
OpenAI Whisper
     ↓
Transcribed Text
```

The transcription should be inserted into the existing tutor conversation exactly like a manually typed question.

This avoids creating a second tutoring pipeline.

---

### 4.3 Existing OpenAI Tutor

The current OpenAI tutor remains the intelligence layer.

The voice system should not create a separate AI tutor.

The existing tutor should continue receiving:

- Student question
- Subject
- Topic
- Student level/class
- Conversation history
- Learning context
- Preferred language
- Relevant learning materials/RAG context where applicable

Example:

```json
{
  "subject": "Biology",
  "topic": "Photosynthesis",
  "student_level": "SS2",
  "language": "yo-NG",
  "mode": "voice",
  "question": "..."
}
```

The AI response should remain educational and appropriate to the student's level.

---

## 5. Nigerian Voice Output

### Recommended Provider: 9jaLingo

9jaLingo will be used as the initial Nigerian-focused Text-to-Speech provider.

The purpose is to avoid relying on generic global voices that may sound primarily British or American.

The voice layer should support the Nigerian languages and voices available through the provider.

Potential supported language options include:

- Nigerian English
- Yoruba
- Hausa
- Igbo
- Nigerian Pidgin

The exact language and voice availability should be confirmed against the current 9jaLingo API before production release.

---

## 6. Streaming TTS

The application should use 9jaLingo's streaming TTS capability rather than generating and storing complete audio files before playback.

### Target Architecture

```text
OpenAI Tutor
     ↓
Generated Response
     ↓
9jaLingo Streaming TTS
     ↓
Audio Chunks
     ↓
Flutter Audio Stream
     ↓
Student
```

The application should begin playing audio as soon as sufficient audio data is available.

This reduces perceived response latency.

### Important

The application should not:

```text
Generate full audio
      ↓
Save MP3
      ↓
Download MP3
      ↓
Start playback
```

Instead:

```text
Generate
   ↓
Stream
   ↓
Play immediately
```

---

## 7. WebRTC Consideration

The first implementation does not require WebRTC.

The recommended MVP architecture is based on:

- HTTPS
- Streaming HTTP or the streaming mechanism supported by 9jaLingo
- Server-side API calls
- Flutter audio streaming/playback

WebRTC should only be introduced if the product later requires a true real-time conversational experience with:

- Very low latency
- Voice interruption
- Barge-in
- Continuous microphone streaming
- Real-time two-way audio
- Full duplex conversation

The currently documented 9jaLingo integration should be treated as streaming TTS rather than assuming native WebRTC support.

---

## 8. Recommended Production Architecture

```text
┌──────────────────────────────────────────┐
│                FLUTTER APP                │
│                                          │
│  Voice Tutor UI                          │
│  Microphone                              │
│  Transcript                              │
│  Audio Player                            │
│  Language Selector                       │
│  Voice Selector                          │
└──────────────────┬───────────────────────┘
                   │
                   │ HTTPS
                   ▼
┌──────────────────────────────────────────┐
│           VOICE TUTOR BACKEND            │
│                                          │
│  Authentication                          │
│  Conversation Management                 │
│  Language Routing                        │
│  OpenAI Integration                      │
│  9jaLingo Integration                    │
│  Streaming Management                    │
│  Usage / Cost Tracking                   │
└───────────────┬───────────────┬──────────┘
                │               │
                ▼               ▼
       ┌──────────────┐  ┌───────────────┐
       │ OpenAI       │  │ 9jaLingo      │
       │              │  │               │
       │ Whisper STT  │  │ Nigerian TTS  │
       │ Tutor LLM    │  │ Streaming     │
       └──────────────┘  └───────────────┘
```

---

# 9. Technology Requirements

## 9.1 Mobile Application

### Flutter

The existing Flutter application will be extended rather than rebuilt.

Required Flutter capabilities:

- Microphone access
- Audio recording
- Audio playback
- Streaming audio playback
- WebSocket/HTTP streaming where required
- Permission management
- Conversation state management
- Network state management

Potential Flutter packages should be selected based on current package maintenance and compatibility.

Possible categories include:

- Audio recorder
- Audio player
- Permission handler
- HTTP client
- WebSocket client
- State management already used by the application

The project should avoid introducing unnecessary packages if equivalent functionality already exists in the codebase.

---

# 10. Backend Requirements

A backend service is strongly recommended.

The Flutter application should not directly expose:

- OpenAI API keys
- 9jaLingo API keys
- Internal prompts
- AI routing logic
- Usage controls

The backend should act as the secure orchestration layer.

### Backend responsibilities

1. Authenticate the student
2. Validate voice tutor requests
3. Receive/transmit audio for STT
4. Communicate with Whisper
5. Send the transcription to the existing tutor
6. Pass the tutor response to 9jaLingo
7. Stream TTS audio back to the client
8. Track usage
9. Handle failures
10. Apply limits and abuse protection

---

# 11. API Flow

## Step 1: Student Starts Voice Session

Flutter creates a voice tutor session.

```http
POST /voice-tutor/session
```

Example request:

```json
{
  "subject": "Mathematics",
  "topic": "Quadratic Equations",
  "language": "en-NG",
  "voice": "selected_voice"
}
```

---

## Step 2: Student Records Question

Flutter captures the student's voice.

The recording is sent to the backend.

```http
POST /voice-tutor/transcribe
```

The backend sends the audio to Whisper.

---

## Step 3: Transcription

Whisper returns:

```text
"Please explain quadratic equations to me."
```

The transcript is displayed in the conversation.

---

## Step 4: Tutor Processing

The existing OpenAI tutor receives the question with the existing educational context.

```text
Subject: Mathematics
Topic: Quadratic Equations
Level: SS2
Language: Nigerian English
Mode: Voice Tutor
Question: Please explain quadratic equations to me.
```

---

## Step 5: TTS

The generated tutor response is sent to 9jaLingo.

```text
OpenAI Response
       ↓
9jaLingo TTS
       ↓
Streaming Audio
```

---

## Step 6: Flutter Playback

Flutter receives audio chunks and begins playback without waiting for a complete audio file.

---

# 12. Language Preference

The user profile should contain a preferred voice language.

Example:

```json
{
  "preferred_voice_language": "yo-NG",
  "preferred_voice": "female_01"
}
```

Possible language values:

```text
en-NG
yo-NG
ha-NG
ig-NG
pcm-NG
```

The actual supported values should be mapped to the language identifiers provided by the selected TTS provider.

---

# 13. Language Switching

The student should be able to change language from the Voice Tutor interface.

Example:

```text
Language
──────────────
● Nigerian English
○ Yoruba
○ Hausa
○ Igbo
○ Nigerian Pidgin
```

The selected language should affect:

- Tutor response language
- TTS voice
- TTS pronunciation
- Voice configuration

The student should also be able to request a language change conversationally where supported.

Example:

> "Explain that again in Yoruba."

The tutor can then respond in Yoruba.

---

# 14. Voice Tutor UI

The existing chat interface can be extended with a Voice Tutor mode.

Recommended interface:

```text
┌──────────────────────────────┐
│ Biology                      │
│ Photosynthesis               │
├──────────────────────────────┤
│                              │
│ AI Tutor                     │
│                              │
│ "Photosynthesis is..."       │
│                              │
│ ─────────────────────────    │
│                              │
│ 🎙 Listening...              │
│                              │
│       ◉                      │
│   Hold / Tap to Speak        │
│                              │
├──────────────────────────────┤
│ Language: Yoruba             │
│ Voice: Female Teacher        │
└──────────────────────────────┘
```

During response:

```text
🔊 Tutor is speaking...
```

The student should have:

- Pause
- Resume
- Stop
- Replay
- Switch to text
- Ask another question

---

# 15. Conversation State

Voice and text conversations should share the same conversation state.

Example:

```text
Student:
"What is photosynthesis?"

Tutor:
"Photosynthesis is..."

Student:
"Why does it need sunlight?"

Tutor:
"Sunlight provides..."

Student:
"Can you explain that in Yoruba?"
```

The tutor should understand that the final question refers to the previous explanation.

Voice mode should therefore use the existing conversation ID.

```json
{
  "conversation_id": "conversation_123",
  "mode": "voice"
}
```

---

# 16. Educational Voice Tutor Behaviour

The voice tutor should behave differently from a normal voice assistant.

It should act as a teacher.

Recommended behaviour:

### Explain

Explain concepts at the student's level.

### Socratic Questioning

Instead of always giving the answer, ask guiding questions.

### Simplification

Allow:

> "Explain it in simple terms."

### Examples

Allow:

> "Give me an example."

### Repetition

Allow:

> "Explain that again."

### Language Adaptation

Allow:

> "Explain this in Yoruba."

### Quiz Mode

The tutor can ask the student questions verbally.

Example:

```text
Tutor:
"What is the powerhouse of the cell?"

Student:
"The mitochondria."

Tutor:
"Correct. Now let's go one step further..."
```

---

# 17. Latency Targets

The voice experience should be optimized around perceived latency.

Target:

```text
Voice recording
      ↓
STT
      ↓
Tutor response
      ↓
TTS
      ↓
First audio
```

The system should aim for:

- Fast transcription
- Streaming LLM response where practical
- Streaming TTS
- Immediate playback
- No unnecessary file storage
- No unnecessary API calls

The exact end-to-end latency should be measured in real Nigerian network conditions before launch.

---

# 18. Streaming Optimization

The system should avoid waiting for the entire LLM response before starting TTS where the selected TTS API supports safe incremental synthesis.

Potential flow:

```text
OpenAI
"Photosynthesis is the process..."
             ↓
        TTS chunk
             ↓
        Audio chunk
             ↓
          Flutter

OpenAI
"by which green plants..."
             ↓
        TTS chunk
             ↓
        Audio chunk
             ↓
          Flutter
```

The implementation should use sensible sentence or phrase boundaries to avoid sending incomplete fragments to TTS.

---

# 19. Security

API credentials must remain server-side.

Never place the following directly in Flutter production builds:

```text
OPENAI_API_KEY
9JALINGO_API_KEY
```

Use:

```text
Flutter
   ↓
Authenticated Backend
   ↓
External AI Providers
```

Additional protections:

- JWT/session authentication
- Rate limiting
- Per-user usage limits
- Request validation
- Abuse detection
- API timeout
- Retry policy
- Logging without storing unnecessary voice recordings
- Secure transport using HTTPS

---

# 20. Audio Storage Policy

The default voice tutor flow should not permanently store student voice recordings.

The preferred approach is:

```text
Record
  ↓
Transmit
  ↓
Transcribe
  ↓
Discard temporary audio
```

Audio should only be persisted when there is a specific product requirement and appropriate privacy controls.

The text transcript can be stored as part of the normal AI conversation history.

---

# 21. Error Handling

The app should handle:

### No microphone permission

Display a clear permission message.

### Poor network

Show:

> "Connection is unstable. Please try again."

### STT failure

Allow the student to retry.

### AI failure

Fall back to text mode where appropriate.

### TTS failure

Display the generated answer as text and provide a replay/retry option.

### Unsupported language

Automatically fall back to the selected supported language or text mode.

---

# 22. Technology Stack Summary

| Layer | Technology |
|---|---|
| Mobile | Flutter / Dart |
| Existing AI Tutor | OpenAI |
| Speech-to-Text | OpenAI Whisper |
| Nigerian TTS | 9jaLingo |
| Backend | Existing backend |
| API communication | HTTPS |
| Streaming | Streaming HTTP / provider-supported streaming |
| Audio playback | Flutter audio streaming/player |
| Authentication | Existing application authentication |
| Database | Existing application database |
| Conversation storage | Existing conversation system |
| Analytics | Existing analytics infrastructure |
| Monitoring | Backend logs + application monitoring |

---

# 23. Recommended Architecture Decision

The first production version should use:

```text
Flutter
   ↓
Existing Backend
   ↓
OpenAI Whisper
   ↓
Existing OpenAI Tutor
   ↓
9jaLingo Streaming TTS
   ↓
Flutter Audio Player
```

This is preferable to introducing WebRTC at the beginning because it keeps the architecture simple and integrates directly with the existing chat tutor.

WebRTC can be introduced later if the product needs full duplex, interruption and real-time conversational behaviour.

---

# 24. Implementation Phases

## Phase 1: Voice Input

- Microphone permissions
- Audio recording
- Recording UI
- Whisper integration
- Transcript display
- Error handling

## Phase 2: Voice Output

- 9jaLingo API integration
- Voice selection
- Nigerian English voice
- Audio playback
- Streaming TTS

## Phase 3: Voice Conversation

- Shared conversation state
- Voice/text mode switching
- Language selection
- Voice selection
- Conversation continuity

## Phase 4: Nigerian Language Support

- Yoruba
- Hausa
- Igbo
- Nigerian Pidgin
- Language-specific voice testing
- Language-specific educational prompting

## Phase 5: Advanced Voice Tutor

- Interrupt tutor
- Voice activity detection
- Barge-in
- Continuous listening
- Spoken quizzes
- Pronunciation-aware learning
- Adaptive tutoring
- Voice-based assessment

---

# 25. MVP Scope

The first release should focus on:

1. Voice question input
2. Whisper transcription
3. Existing OpenAI tutoring
4. Nigerian English TTS
5. 9jaLingo streaming audio
6. Voice/text conversation continuity
7. Language selection
8. Basic Yoruba/Hausa/Igbo support based on provider availability
9. Audio playback controls
10. Error and network handling

This keeps the first implementation focused without turning the existing student tutor into a completely new application.

---

# 26. Final Product Flow

The completed MVP should feel like this:

```text
Student opens a subject
        ↓
Selects a topic
        ↓
Enters Voice Tutor
        ↓
Chooses language
        ↓
Presses microphone
        ↓
Asks question
        ↓
Whisper transcribes speech
        ↓
Existing OpenAI tutor understands context
        ↓
OpenAI generates educational response
        ↓
9jaLingo converts response to Nigerian voice
        ↓
Audio streams back to Flutter
        ↓
Student immediately hears the tutor
        ↓
Student continues the conversation
```

The most important architectural principle is:

> **Voice should be an additional interface to the existing AI tutor, not a separate tutoring system.**

This allows the existing subject, topic, student profile, learning history, conversation memory and educational logic to continue working while voice becomes another way for students to interact with the tutor.
