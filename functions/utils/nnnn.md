Here’s a clear map of where API keys and env vars are used in your Cloud Functions, how to obtain them, and how to set them safely so deployment and runtime work reliably.

Where Keys And Env Vars Are Used

- GEMINI_API_KEY or GOOGLE_GENAI_API_KEY
  - Used in functions/embedDocument.js , functions/retrieveQuestions.js , functions/evaluateAnswerRag.js
  - Purpose: embeddings and LLM generation.
- OPENAI_API_KEY , OPENROUTER_API_KEY , DEEPSEEK_API_KEY , GOOGLE_GENAI_API_KEY / GOOGLE_API_KEY
  - Used in functions/utils/aiHandler.js to select provider for tutor/exam prompts.
  - Purpose: LLM provider selection; only needed for the providers you intend to use.
- GOOGLE_VISION_API_KEY
  - Used in functions/processImageForOCR.js ( OCR_KEY ).
  - Purpose: OCR if you are using the REST API key path (alternatively you can use service account ADC).
- GOOGLE_TTS_API_KEY
  - Used in functions/generateTTS.js ( TTS_KEY ).
  - Purpose: Text-to-Speech if using API keys (ADC recommended otherwise).
- GOOGLE_SPEECH_API_KEY
  - Used in functions/processAudioForSTT.js ( SPEECH_KEY ).
  - Purpose: Speech-to-Text if using API keys (ADC recommended otherwise).
- Firestore Native Vector Search configuration (`app_config/vector_settings`):
  - Vectors (768 dimensions via `text-embedding-004`) are stored natively in `question_vectors` using `FieldValue.vector()` and queried via `findNearest()`.
  - `ALLOW_PUBLIC_RAG` (`true` to allow unauthenticated retrieval calls in dev; otherwise auth is required).
  - Runtime cutover mode in Firestore `app_config/vector_settings`: `mode: "legacy" | "shadow" | "firestore_native"` (instant 60s rollback without redeploy).
  - Used in `functions/utils/vectorStore.js`, `functions/syncQuestionVectors.js`, `functions/retrieveQuestions.js`, and `functions/evaluateAnswerRag.js`.
How To Get Each Key

- GEMINI_API_KEY / GOOGLE_GENAI_API_KEY
  - Create an API key in Google’s AI Studio.
  - Enable billing and the Generative AI API for your project.
- OPENAI_API_KEY
  - Get it from the OpenAI dashboard under API keys.
- OPENROUTER_API_KEY
  - Get it from openrouter.ai after creating an account.
- DEEPSEEK_API_KEY
  - Obtain from the DeepSeek provider dashboard.
- GOOGLE_VISION_API_KEY , GOOGLE_TTS_API_KEY , GOOGLE_SPEECH_API_KEY
  - In Google Cloud Console, go to APIs & Services → Credentials → Create credentials → API key .
  - Enable the respective APIs: Vision API, Text-to-Speech API, Speech-to-Text API.
  - Note: for Cloud Functions, using service account ADC is generally preferred; only set these keys if your implementation specifically calls the REST endpoints that require an API key.
Set Secrets Securely (Recommended) Use Firebase Secrets so keys are stored in Secret Manager and injected at runtime. Run these in the functions directory:

- firebase functions:secrets:set GEMINI_API_KEY
- Optional fallback: firebase functions:secrets:set GOOGLE_GENAI_API_KEY
- firebase functions:secrets:set OPENAI_API_KEY
- firebase functions:secrets:set OPENROUTER_API_KEY
- firebase functions:secrets:set DEEPSEEK_API_KEY
- firebase functions:secrets:set GOOGLE_VISION_API_KEY
- firebase functions:secrets:set GOOGLE_TTS_API_KEY
- firebase functions:secrets:set GOOGLE_SPEECH_API_KEY
Then redeploy:

- firebase deploy --only functions
Notes:

- Your functions read keys via process.env.<KEY_NAME> , which Secrets will provide at runtime.
- Only set the keys you actually use. If you only use Gemini, you can skip the others.
Set RAG Env Vars (Non-Secret) These are not sensitive but required. You can set them via a .env file or the Firebase CLI config. The simplest approach is a .env file in functions/ :

- Create functions/.env with:
  - VECTOR_INDEX_ID="your-index-id"
  - VECTOR_INDEX_LOCATION="us-central1"
  - VECTOR_INDEX_ENDPOINT_ID="your-endpoint-id" (optional)
  - VECTOR_DEPLOYED_INDEX_ID="your-deployed-index-id" (optional)
  - ALLOW_PUBLIC_RAG="false" (set "true" only for dev)
Enable dotenv in firebase.json :

- Under the functions block, add:
  - "runtime": { "dotenv": ".env" }
Then redeploy:

- firebase deploy --only functions
Alternatively, you can set non-secret config with Firebase CLI’s config system, but dotenv is clearer and aligns with Node 20.

IAM For Vertex AI (No API Key)

- The Vertex client ( @google-cloud/aiplatform ) uses the Cloud Functions service account via ADC.
- Ensure the default service account has:
  - roles/aiplatform.user (query and upsert datapoints)
  - If you manage indexes or endpoints from code, add roles/aiplatform.admin .
- Grant these roles in Google Cloud Console under IAM for the service account PROJECT_ID@appspot.gserviceaccount.com .
Verify After Setting

- Check secrets:
  - In Firebase Console → Build → Functions → Secrets, confirm your secrets exist.
- Confirm functions can read env:
  - Trigger embedDocument and indexVectors by placing test docs in exam_prep/docs_to_embed/items and watch Firestore updates.
- Test callable endpoints:
  - retrieveQuestions : call with { question, examType, subject } .
  - evaluateAnswerRag : call with { question, userAnswer, subject } .
- Review logs:
  - Cloud Logging for ai_logs entries and function logs to confirm keys/config are recognized.
Common Fixes

- Missing key error (Gemini): set GEMINI_API_KEY (or GOOGLE_GENAI_API_KEY ) and redeploy.
- Vertex indexing errors:
  - Ensure VECTOR_INDEX_ID is set and matches your index location.
  - For endpoint search, set both VECTOR_INDEX_ENDPOINT_ID and VECTOR_DEPLOYED_INDEX_ID .
  - Grant roles/aiplatform.user to the Cloud Functions service account.
- OCR/TTS/STT failing:
  - Enable their APIs in the GCP project.
  - Set GOOGLE_VISION_API_KEY , GOOGLE_TTS_API_KEY , GOOGLE_SPEECH_API_KEY if your code uses REST keys, or switch to client libraries + ADC.