# Akeko+ Android Mobile Setup Checklist

This checklist ensures the Flutter Android app is correctly configured to use Firebase and the Akeko+ Cloud Functions from a mobile device (emulator or real phone).

## 1. Firebase Android App Configuration

- Download `google-services.json` from the Firebase Console for your Android app (`package name: com.akeko.app`).
- Place the file at `android/app/google-services.json`.
- In Firebase Console, under Project Settings → Your apps → Android:
  - Verify the package name matches `com.akeko.app`.
  - Add SHA-1 and SHA-256 fingerprints for your debug and release keystores if you plan to use Phone Auth or Play-integrated features. Otherwise optional.
- Confirm Cloud Firestore, Authentication, Storage, and Cloud Functions are enabled in your Firebase project.

## 2. Android Permissions

- Confirm required permissions are present in `android/app/src/main/AndroidManifest.xml`:
  - `android.permission.INTERNET`
  - `android.permission.ACCESS_NETWORK_STATE`
  - `android.permission.RECORD_AUDIO` (for voice input via `record` plugin)
  - `android.permission.CAMERA` (for capturing images via `image_picker`)

## 3. Build Settings

- `minSdk` is set to `23` to satisfy `record` plugin requirements.
- Kotlin/Java targets are set to Java 17 per AGP 8.x.
- The Google Services plugin is applied:
  - In `android/build.gradle.kts`: `classpath("com.google.gms:google-services:4.4.2")`.
  - In `android/app/build.gradle.kts`: `id("com.google.gms.google-services")`.

## 4. Cloud Functions Deployment

- Ensure all HTTP Functions are deployed and live in your Firebase project:
  - `generateTutorResponse`, `processImageForOCR`, `processAudioForSTT`, `generateTTS`.
  - Exam Prep AI: `examAnswerEvaluate`, `examExplainLike10`, `examTeachTopic`, `examAnalyzeResults`, `examPredictCorrectAnswer`, `examExplainQuestion`.
- Deploy from the `functions` directory:
  - `firebase deploy --only functions`
  - Or to a specific function: `firebase deploy --only functions:examTeachTopic`
- Verify live endpoints using the Firebase console or curl:
  - `curl https://us-central1-<your-project-id>.cloudfunctions.net/examTeachTopic -X POST -H "Content-Type: application/json" -d '{"subject":"Math","topic":"Algebra"}'`

## 5. Server API Keys (LLM Providers)

- Set environment variables or config for provider API keys used by Cloud Functions:
  - `OPENAI_API_KEY`
  - `GOOGLE_GENAI_API_KEY`
  - `DEEPSEEK_API_KEY`
  - `OPENROUTER_API_KEY`
- Recommended: use Firebase Functions runtime config or `.env` in the `functions` folder.
  - Example with runtime config: `firebase functions:config:set openai.key="<key>"`
  - Ensure `functions/utils/aiHandler.js` is able to resolve keys from env.

## 6. Frontend Function Calls (Mobile-safe)

- The app uses HTTPS endpoints defined in `lib/utils/constants.dart`:
  - `functionsBaseUrl = https://us-central1-<your-project-id>.cloudfunctions.net`
  - Endpoints for Tutor and Exam Prep are appended (e.g., `/examTeachTopic`).
- For local emulator testing on Android emulator, use `10.0.2.2` to reach your host machine:
  - `http://10.0.2.2:5001/<your-project-id>/us-central1/<functionName>`
  - Consider adding an environment toggle to switch base URLs in debug mode.

## 7. Testing on Device

- Build and run on emulator or device: `flutter run`.
- Validate Firebase initialization succeeds (no errors in logs).
- Test Tutor and Exam Prep flows:
  - Tutor chat sends a question and receives a response.
  - Voice input records audio and sends to `processAudioForSTT`.
  - Image capture uses camera and sends to `processImageForOCR`.
  - Exam Prep screens call their respective endpoints and render AI outputs.

## 8. Troubleshooting

- 404 from function URL:
  - Functions are not deployed or project ID mismatch → redeploy and verify base URL.
- Firebase initialize errors:
  - Missing `google-services.json` or incorrect package name → download correct file and place in `android/app`.
- Permission errors (camera/audio):
  - Confirm runtime permission prompts and ensure manifest includes required permissions listed above.

This checklist aligns the app for Android mobile usage and ensures APIs, permissions, and Firebase services are correctly wired for device execution.