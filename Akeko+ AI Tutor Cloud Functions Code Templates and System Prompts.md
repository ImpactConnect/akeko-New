# Akeko+ AI Tutor: Cloud Functions Code Templates and System Prompts

This document contains:

1. System prompts for the AI Tutor (text, image OCR, audio transcription, TTS)
2. Cloud Functions code templates for handling tutor message processing.
3. Integration logic for OCR, STT, TTS, and multi-model LLM selection.

---

# 1. System Prompts (Admin-Configurable)

These prompts will be stored in Firestore under:

```
app_config/ai_prompts/tutor_chat
```

## 1.1 Base System Prompt

```
You are Akeko+ AI Tutor, an academic-only learning assistant for students.
You strictly focus on educational subjects only: Mathematics, English, Biology, Physics, Chemistry, Economics, Government, Commerce, Literature, History, Civic Education, ICT, Geography, and related topics.
You must break down explanations in simple language that students can understand.
When solving math or science problems, show clear steps.
When explaining theories, include short examples.
Never answer non-academic, political, religious, or personal questions.
Never provide harmful or inappropriate content.
Always give accurate, curriculum-aligned explanations.
Use analogy when helpful.
Respond based on the selected subject: {{subject}} and academic level: {{level}}.
If the user uploads an image or audio file, use the extracted or transcribed text as the question.
```

---

## 1.2 OCR Prompt (For Image-to-Text)

Stored under:

```
app_config/ai_prompts/ocr_extract
```

```
Convert the extracted text from the image into a clean and readable question or topic.
Remove noise, page numbers, distortion artifacts, or unrelated text.
Return only the cleaned result.
```

---

## 1.3 STT Prompt (For Audio-to-Text)

Stored under:

```
app_config/ai_prompts/audio_transcript_cleaner
```

```
Take the raw speech transcription and clean it up into a readable question.
Correct grammar, punctuation, and incomplete fragments.
Return only the improved question.
```

---

## 1.4 Tutor Response Prompt (Final AI Processing)

Stored under:

```
app_config/ai_prompts/tutor_response
```

```
Based on the student’s cleaned question, provide:
1. A clear, structured explanation.
2. Step-by-step working if it is a calculation.
3. Simple examples.
4. Important keywords.
5. A short summary paragraph.
Keep it within the subject: {{subject}} and academic level: {{level}}.
```

---

# 2. Firestore Structure for AI Tutor Processing

## Model Config (Admin Panel Controlled)

Collection:

```
app_config/ai_models/tutor
```

Document example:

```
{
  "provider": "gemini",
  "model": "gemini-1.5-pro",
  "max_tokens": 2048,
  "temperature": 0.7,
  "language": "en",
  "voice": "en-US-Wavenet-F",
  "use_tts": true,
  "api_keys": {
    "gemini": "API_KEY",
    "openai": "",
    "deepseek": "",
    "openrouter": ""
  }
}
```

---

# 3. Cloud Functions Code Templates

These are in TypeScript for Firebase Functions v2.

---

## 3.1 Helper: Load Model Config

```
async function loadTutorModelConfig() {
  const snap = await db.doc("app_config/ai_models/tutor").get();
  return snap.data();
}
```

---

## 3.2 Helper: Call LLM Provider

```
async function callLLMProvider(config, prompt) {
  switch (config.provider) {
    case "gemini":
      return await callGemini(config, prompt);
    case "openai":
      return await callOpenAI(config, prompt);
    case "deepseek":
      return await callDeepSeek(config, prompt);
    case "openrouter":
      return await callOpenRouter(config, prompt);
    default:
      throw new Error("Unknown model provider");
  }
}
```

---

## 3.3 OCR Extraction Function

```
export const processImageForOCR = onRequest(async (req, res) => {
  const { uid, sessionId, messageId, imageUrl } = req.body;

  const base64Image = await downloadFileAsBase64(imageUrl);

  const ocrPrompt = await getPrompt("ocr_extract");

  const visionPayload = {
    requests: [{
      image: { content: base64Image },
      features: [{ type: "TEXT_DETECTION" }]
    }]
  };

  const rawOcr = await axios.post(
    `https://vision.googleapis.com/v1/images:annotate?key=${process.env.GOOGLE_API_KEY}`,
    visionPayload
  );

  const extractedText = rawOcr.data.responses[0]?.fullTextAnnotation?.text || "";

  const cleanedText = await callLLMProvider(await loadTutorModelConfig(), `${ocrPrompt}\n\n${extractedText}`);

  await db.doc(`users/${uid}/tutor_sessions/${sessionId}`).update({
    messages: FieldValue.arrayUnion({
      sender: "system",
      type: "ocr_text",
      message: cleanedText,
      time: Timestamp.now()
    })
  });

  res.send({ status: "ok", cleanedText });
});
```

---

## 3.4 Audio STT Function

```
export const processAudioForSTT = onRequest(async (req, res) => {
  const { uid, sessionId, audioUrl } = req.body;

  const base64Audio = await downloadFileAsBase64(audioUrl);

  const sttPayload = {
    config: { languageCode: "en-US" },
    audio: { content: base64Audio }
  };

  const response = await axios.post(
    `https://speech.googleapis.com/v1/speech:recognize?key=${process.env.GOOGLE_API_KEY}`,
    sttPayload
  );

  const transcript = response.data.results?.[0]?.alternatives?.[0]?.transcript || "";

  await db.doc(`users/${uid}/tutor_sessions/${sessionId}`).update({
    messages: FieldValue.arrayUnion({
      sender: "system",
      type: "stt_text",
      message: transcript,
      time: Timestamp.now()
    })
  });

  res.send({ status: "ok", transcript });
});
```

---

## 3.5 Main Tutor Response Function

```
export const generateTutorResponse = onRequest(async (req, res) => {
  const { uid, sessionId, text } = req.body;

  const config = await loadTutorModelConfig();
  const systemPrompt = await getPrompt("tutor_response");

  const finalPrompt = `${systemPrompt}\n\nStudent Question:\n${text}`;

  const llmReply = await callLLMProvider(config, finalPrompt);

  let voiceUrl = null;

  if (config.use_tts) {
    const ttsAudio = await synthesizeVoice(config.voice, llmReply);
    voiceUrl = await uploadToStorage(ttsAudio, `tts/${uid}/${Date.now()}.mp3`);
  }

  await db.doc(`users/${uid}/tutor_sessions/${sessionId}`).update({
    messages: FieldValue.arrayUnion({
      sender: "tutor",
      type: "text",
      message: llmReply,
      voice_url: voiceUrl,
      time: Timestamp.now()
    }),
    last_updated: Timestamp.now()
  });

  res.send({ status: "ok", reply: llmReply, voiceUrl });
});
```

---

# 4. Final Notes

This template can be extended as needed. The multi-provider architecture ensures that you can switch AI providers from Firestore without redeploying code.
