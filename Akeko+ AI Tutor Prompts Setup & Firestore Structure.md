# Akeko+ AI Tutor: System Prompts and Firestore Structure

This document defines the full Firestore structure, system prompts, JSON templates, and message history model for the AI Tutor features in Akeko+. All tutor-related AI configuration is grouped under a top-level parent collection called **tutor_ai**, which houses prompts, model providers, OCR/STT/TTS settings, and all system configuration.

---

# 1. Top-Level Firestore Structure

```
tutor_ai/
   ai_providers/
      gemini
      openai
      deepseek
      openrouter
   ai_prompts/
      tutor_system_prompt
      ocr_cleaner_prompt
      stt_cleaner_prompt
      tutor_response_prompt
      error_prompt
   model_config/
      active_provider
      settings
   tts_settings/
      voices
      languages
```

This structure keeps all AI tutor processing elements under a single, organized namespace.

---

# 2. ai_providers Collection

Each provider document describes how Cloud Functions will call the specific LLM backend.

## 2.1 tutor_ai/ai_providers/gemini

```
{
  provider: "gemini",
  model: "gemini-1.5-pro",
  api_key: "",
  temperature: 0.7,
  max_tokens: 4096,
  base_url: "https://generativelanguage.googleapis.com/v1beta/models"
}
```

## 2.2 tutor_ai/ai_providers/openai

```
{
  provider: "openai",
  model: "gpt-4.1",
  api_key: "",
  temperature: 0.75,
  max_tokens: 4096,
  base_url: "https://api.openai.com/v1/chat/completions"
}
```

## 2.3 tutor_ai/ai_providers/deepseek

```
{
  provider: "deepseek",
  model: "deepseek-chat",
  api_key: "",
  temperature: 0.65,
  max_tokens: 4096,
  base_url: "https://api.deepseek.com/v1/chat/completions"
}
```

## 2.4 tutor_ai/ai_providers/openrouter

```
{
  provider: "openrouter",
  model: "meta-llama-3-70b-instruct",
  api_key: "",
  temperature: 0.7,
  max_tokens: 4096,
  base_url: "https://openrouter.ai/api/v1/chat/completions",
  extra_headers: {
    "HTTP-Referer": "akeko.app",
    "X-Title": "Akeko+ AI Tutor"
  }
}
```

---

# 3. model_config Collection

## 3.1 tutor_ai/model_config/active_provider

```
{
  provider: "gemini"
}
```

## 3.2 tutor_ai/model_config/settings

```
{
  enable_ocr: true,
  enable_stt: true,
  enable_tts: true,
  default_voice_language: "en",
  default_voice_name: "en-US-Wavenet-F",
  max_history_length: 20,
  preserve_transcripts: true,
  preserve_ocr_text: true
}
```

---

# 4. ai_prompts Collection

All AI prompts used during message processing.

## 4.1 tutor_system_prompt

```
You are the Akeko+ AI Tutor.
Your purpose is to help students understand topics across any academic subject.
Always break down explanations into simple, clear language.
Never answer non-academic, political, or personal questions.
Use analogies when helpful.
Explain step-by-step when solving math or science problems.
Stay within the selected subject: {{subject}} and academic level: {{level}}.
```

## 4.2 ocr_cleaner_prompt

```
Your task is to clean and refine text extracted from an image.
Remove distortions, symbols, noise, partial text, and page artifacts.
Return only the clean question or topic.
```

## 4.3 stt_cleaner_prompt

```
Take the raw audio transcription and convert it into a coherent question.
Fix grammar, spacing, and incomplete phrases.
Return only the clean question.
```

## 4.4 tutor_response_prompt

```
Using the cleaned question and stored session context, provide:
1. A beginner-friendly explanation.
2. Steps for calculations (if applicable).
3. Simple examples.
4. A short summary.
Stay within the subject: {{subject}} and level: {{level}}.
```

## 4.5 error_prompt

```
Your previous output could not be processed.
Apologize briefly and provide a corrected explanation.
If unclear, ask the user to rephrase.
```

---

# 5. tts_settings Collection

## tutor_ai/tts_settings/voices

```
{
  languages: ["en", "yo", "ig", "ha", "pcm"],
  voices: {
    en: ["en-US-Wavenet-F", "en-US-Wavenet-D"],
    yo: ["yoruba-female-1"],
    ha: ["hausa-male-1"],
    ig: ["igbo-female-1"],
    pcm: ["naija-male-1"]
  }
}
```

---

# 6. User Tutor Session Storage Structure

Each student can have multiple chat sessions.

## 6.1 Session Root

```
users/{uid}/tutor_sessions/{sessionId}
```

Fields:

```
{
  subject: "Biology",
  level: "Senior Secondary",
  language: "en",
  tts_enabled: true,
  created_at: Timestamp,
  last_updated: Timestamp
}
```

---

# 7. Messages Storage Structure

Messages are stored inside each session.

## Path

```
users/{uid}/tutor_sessions/{sessionId}/messages/{messageId}
```

## Message Document

```
{
  sender: "user" | "tutor" | "system",
  type: "text" | "image" | "audio" | "file" | "ocr_text" | "stt_text",
  message: "Question or explanation text",
  url: "file_or_audio_url_if_any",
  transcript: "transcribed audio text (optional)",
  extracted_text: "ocr clean text (optional)",
  voice_url: "tts audio output",
  time: Timestamp
}
```

---

# 8. Chat History Retrieval

To allow users to continue sessions:

Query:

```
users/{uid}/tutor_sessions/{sessionId}/messages
   .orderBy("time", "asc")
```

The full conversation history (text + OCR + STT + AI responses) is loaded and displayed in the chat UI.

---

# 9. Summary

* All tutor AI configuration is stored under **tutor_ai**.
* Providers, prompts, model settings, and TTS language/voice options are admin-managed.
* User chat history is fully persistent.
* OCR/STT processing results are stored alongside original messages.
* TTS output URLs are included in Tutor messages for playback.

This structure fully supports every discussed tutor feature and future expansion.
