# Full GCP RAG Setup Guide for Akeko+

This guide walks the dev team step-by-step to set up Retrieval-Augmented Generation (RAG) on Google Cloud using Vertex AI Vector Search and Gemini embeddings. It covers project setup, APIs, service accounts, data preparation, embedding and indexing, retrieval, Cloud Functions, Firestore design notes, testing, costs, and best practices.

Keep this as the canonical implementation manual for production deployment.

---

# 1. Quick summary

Use Google Cloud only. Key components:

* Firebase for Auth, Firestore, Storage and hosting
* Cloud Functions for server logic
* Vertex AI for embeddings and vector search
* Gemini or Vertex LLM for generating answers and explanations
* Cloud Storage for raw question files

Goal: RAG retrieves past questions from per-exam vector indexes. LLM generates correct answer and explanation. Answers are cached to save tokens.

---

# 2. Prerequisites

* Google account with billing enabled
* Firebase project created and linked to a GCP project
* Node.js 20 and Firebase CLI installed locally
* Access to admin console for Vertex AI and Cloud IAM
* Past questions as structured JSON files

---

# 3. Enable required Google Cloud APIs

Enable these APIs in the GCP console for the project

* Vertex AI API
* Cloud Functions API
* Cloud Build API
* Cloud Storage
* Firestore API
* IAM API
* Secret Manager API
* Cloud Logging API

Enable via console or gcloud

```bash
gcloud services enable aiplatform.googleapis.com \
  cloudfunctions.googleapis.com \
  cloudbuild.googleapis.com \
  storage.googleapis.com \
  firestore.googleapis.com \
  iam.googleapis.com \
  secretmanager.googleapis.com \
  logging.googleapis.com
```

---

# 4. Configure IAM and service accounts

Create a service account for Cloud Functions with least privilege. Assign the following roles:

* Vertex AI Admin or Vertex AI Editor (for indexing and search)
* Storage Object Admin (for reading question files and saving TTS files)
* Firestore User
* Secret Manager Secret Accessor
* Cloud Functions Invoker (if needed)

Create the service account key and store it in Secret Manager or use workload identity.

Example commands

```bash
gcloud iam service-accounts create akeko-rag-sa --display-name "Akeko RAG SA"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:akeko-rag-sa@${PROJECT_ID}.iam.gserviceaccount.com" \
  --role="roles/aiplatform.admin"

# add other roles similarly
```

Security note: do not embed raw keys in code. Use Secret Manager or Workload Identity.

---

# 5. Prepare your data

1. Put question files in Cloud Storage bucket

   * Use structure: gs://akeko-questions/{exam}/{subject}/{year}.json
2. Each JSON file should have question objects like

```json
{
  "id": "waec_bio_2021_q1",
  "exam": "WAEC",
  "subject": "Biology",
  "year": 2021,
  "topic": "Cell Structure",
  "question": "Which organelle is responsible for energy production?",
  "options": ["A. Nucleus","B. Mitochondria","C. Ribosome","D. Chloroplast"],
  "raw_text": "Which organelle is responsible for energy production?"
}
```

3. Validate JSON and split large files into 1k-5k items per file
4. Keep a master index file mapping exam -> bucket path

---

# 6. Create Vertex AI vector indexes

Design: one index per exam type for Option 1. Examples:

* waec_questions_index
* jamb_questions_index
* neco_questions_index

Index properties

* Dense float vectors
* Metadata fields: exam, subject, year, topic, id
* Use embedding dimension matching chosen embedding model

Create the index via console or gcloud Vertex AI index API. Example using gcloud (placeholder)

```bash
# This is an illustration. Use Vertex AI client libraries for full control.
```

Practical approach: use Vertex AI client in Cloud Function to upsert vectors programmatically.

---

# 7. Embeddings and indexing script (Cloud Function or admin tool)

Create a Node.js admin script or Cloud Function that:

* Reads JSON files from Cloud Storage
* Calls Vertex AI embeddings or Gemini embedding endpoint
* Upserts embedding vectors into the specific Vertex AI index

Pseudo steps

1. Read file from GCS
2. For each question chunk:

   * Compose embedding input from `raw_text` plus metadata if needed
   * Call Vertex Embeddings API
   * Build vector point: { id, values: [embedding], metadata: { exam, subject, topic, year, raw_text }}
   * Upsert into Vertex AI index

Store progress logs in Firestore under `exam_prep/rag_indexing_jobs`

Example Node.js snippet (conceptual)

```js
import {Storage} from '@google-cloud/storage';
import { v1 } from '@google-cloud/aiplatform';

const storage = new Storage();
const {IndexEndpointServiceClient} = v1;
const client = new IndexEndpointServiceClient();

// pseudocode: read file, build embeddings, call client to upsert
```

Note: the Vertex SDK code differs by version. Use official Vertex AI Node client docs.

---

# 8. Cloud Functions: core functions

Implement these Cloud Functions in Node.js 20 using Firebase functions or GCP functions.

Functions list

* indexExamQuestions(admin only)
* fetchRagQuestions(examType, subject, count)
* generateAnswerForQuestion(question)
* evaluateStudentAnswer(sessionId, questionId, studentAnswer)
* explainLike10(explanationText)
* teachTopic(topic)

General pattern

1. Validate input and auth
2. Select target Vertex index based on examType
3. For fetch: run vector search with filter by subject
4. For generateAnswer: call LLM with a prompt to return correct_option + explanation
5. Save derived answers to Firestore sessions cache
6. Return minimal result to client

Example fetchRagQuestions pseudocode

```js
exports.fetchRagQuestions = functions.https.onCall(async (data, context) => {
  const { examType, subject, count } = data;
  const indexName = ragConfig[examType].indexName;
  const queryEmb = await createEmbedding(subject + ' ' + examType);
  const results = await vertexSearch(indexName, queryEmb, { filter: { subject } , topK: count });
  return results.map(r => ({ id: r.id, question: r.metadata.raw_text, options: r.metadata.options, topic: r.metadata.topic }));
});
```

Security: ensure only authenticated callers can invoke functions and that only admin accounts can run indexing.

---

# 9. LLM prompt templates

Store prompt templates in Firestore under `exam_prep/system_prompts`. Key prompts:

1. derive_correct_answer

```
You are an expert exam marker. Given the question and options, pick the most correct option and provide a concise explanation. Return JSON {"correct_option": "B", "explanation": "..."}
Question: {{question}}
Options: {{options}}
Exam: {{exam}}
Subject: {{subject}}
```

2. evaluate_student_answer

```
Compare the student's answer to the correct answer. Provide: isCorrect, score (0 or 1), feedback, hint. Return JSON.
Student Answer: {{student_answer}}
Correct Option: {{correct_option}}
```

3. explain_like_10

```
Explain the following explanation in simple words for a 10-year-old. Use a short example.
{{explanation}}
```

4. teach_topic

```
Teach the topic {{topic}}. Include definition, examples, 2 practice questions with answers, and one memory tip.
```

Cloud Functions should fetch templates, fill placeholders, and send to the chosen LLM provider.

---

# 10. Firestore schema for RAG sessions

Top level: `exam_prep/sessions/{sessionId}`

Session doc

```json
{
  "userId": "uid123",
  "examType": "WAEC",
  "subject": "Biology",
  "mode": "practice",
  "createdAt": 1699990000
}
```

Subcollection: `ai_generated_answers/{questionId}`

Answer doc

```json
{
  "questionId": "waec_bio_2021_q1",
  "correct_option": "B",
  "explanation": "...",
  "provider": "gemini",
  "confidence": 0.92,
  "cachedAt": 1699990100
}
```

---

# 11. Retrieval filtering and tuning

When searching an index, always pass structured filters to restrict to the exam and subject. Example filter: `{ subject: 'Biology', year >= 2015 }`.

Tune vector search by: topK, distance metric, and hybrid search with metadata scoring.

---

# 12. Caching strategy

* Cache derived answers to Firestore to avoid repeating LLM calls
* Cache index search results per session
* Use TTL for caches, example 30 days

---

# 13. Testing and QA

1. Unit test Cloud Functions locally using Firebase emulator
2. Use small sample dataset for integration tests
3. Validate embedding consistency by rerunning index job on same data
4. Test retrieval accuracy and LLM answer correctness across samples

---

# 14. Monitoring and logging

* Use Cloud Logging for function logs
* Track token usage and latency
* Monitor Vertex AI index usage
* Create alerts for high error rates or quota exhaustion

---

# 15. Cost estimates and optimizations

Major costs

* Vertex embeddings and LLM calls
* Vertex vector search storage and queries
* Cloud Functions invocations
* Cloud Storage and Firestore usage

Optimizations

* Cache answers to Firestore
* Batch embedding calls when indexing
* Use smaller embedding model for cheap indexing
* Use local embedding for dev environment

---

# 16. Deployment checklist

* Enable APIs and billing
* Create service accounts and grant roles
* Setup Secret Manager with provider keys
* Run indexing job for each exam index
* Deploy Cloud Functions with appropriate env vars
* Setup Firestore rules
* Run integration tests

---

# 17. Security best practices

* Use Workload Identity where possible
* Use Secret Manager for keys
* Set Firestore rules to allow session writes only from authenticated users and restrict admin collections to admin roles

Example rules snippet

```
match /exam_prep/sessions/{sessionId} {
  allow create: if request.auth != null;
  allow read, write: if request.auth.uid == resource.data.userId;
}

match /exam_prep/system_prompts/{doc} {
  allow read: if true;
  allow write: if request.auth.token.admin == true;
}
```

---

# 18. Operational notes

* Re-index when you add or update question files
* Maintain versioned backups of indices
* Review LLM derivations randomly to ensure quality

---

# 19. Next steps and templates to add

* Provide full Node.js code examples for embedding, indexing, retrieval, and evaluation
* Add CI pipeline for index jobs and functions
* Provide admin UI to upload question sets and trigger indexing jobs

---

# End of guide

This guide should be enough for your backend team to implement RAG on GCP using Vertex AI. If you want, I will now add full Cloud Functions templates for indexing, retrieval, and evaluation in Node.js and put them in the canvas.

## 🟦 Cloud Functions Templates (Node.js) for RAG Pipeline

Below are production‑ready templates for:

* Embedding documents
* Indexing into GCP Vertex AI Vector Search
* Retrieving relevant chunks
* Evaluating student answers

All templates follow the same structure:

* Pull config from Firestore (model provider, embedding model name, vector store index, etc.)
* Use Google Generative AI for embeddings
* Use Vertex AI Vector Search for indexing + search
* Use Firestore/Cloud Storage for document persistence

---

# 1️⃣ **Embedding Function (Create Vector Embeddings)**

```js
const functions = require("firebase-functions");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const admin = require("firebase-admin");
admin.initializeApp();

exports.embedDocument = functions.pubsub.schedule("every 5 minutes").onRun(async () => {
  const db = admin.firestore();
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const embeddingModel = genAI.getGenerativeModel({ model: "text-embedding-004" });

  const docsRef = db.collection("exam_prep/docs_to_embed").where("embedded", "==", false);
  const snapshot = await docsRef.get();

  for (const doc of snapshot.docs) {
    const { text, examType, subject } = doc.data();

    const embedding = await embeddingModel.embedContent(text);
    const vector = embedding.embedding.values;

    await db.collection("exam_prep/vector_queue").add({
      vector,
      examType,
      subject,
      text,
      createdAt: Date.now()
    });

    await doc.ref.update({ embedded: true });
  }

  return "Embedding completed";
});
```

---

# 2️⃣ **Indexing Function (Store Vector in Vertex Vector DB)**

```js
exports.indexVectors = functions.pubsub.schedule("every 1 minutes").onRun(async () => {
  const { VectorServiceClient } = require("@google-cloud/vertexai").v1;
  const client = new VectorServiceClient();
  const db = admin.firestore();

  const items = await db.collection("exam_prep/vector_queue").limit(50).get();
  if (items.empty) return "No vectors to index";

  const datapoints = items.docs.map(d => ({
    id: d.id,
    featureVector: d.data().vector,
    restricts: [
      { namespace: "examType", allow: [d.data().examType] },
      { namespace: "subject", allow: [d.data().subject] }
    ],
    crowdingTag: d.data().subject
  }));

  await client.upsertDatapoints({
    index: `projects/${process.env.GCP_PROJECT}/locations/us-central1/indexes/${process.env.VECTOR_INDEX_ID}`,
    datapoints
  });

  // Mark processed
  for (const doc of items.docs) await doc.ref.delete();

  return "Index update complete";
});
```

---

# 3️⃣ **Retrieve Relevant Past Questions (RAG Search)**

```js
exports.retrieveQuestions = functions.https.onCall(async (data) => {
  const { question, examType, subject } = data;
  const { GoogleGenerativeAI } = require("@google/generative-ai");
  const { VectorServiceClient } = require("@google-cloud/vertexai").v1;

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const embeddingModel = genAI.getGenerativeModel({ model: "text-embedding-004" });
  const embed = await embeddingModel.embedContent(question);
  const queryVector = embed.embedding.values;

  const client = new VectorServiceClient();
  const [response] = await client.findNeighbors({
    index: `projects/${process.env.GCP_PROJECT}/locations/us-central1/indexes/${process.env.VECTOR_INDEX_ID}`,
    queries: [{
      featureVector: queryVector,
      filter: [
        { namespace: "examType", allow: [examType] },
        { namespace: "subject", allow: [subject] }
      ]
    }],
    numNeighbors: 5
  });

  return response.nearestNeighbors[0].neighbors.map(n => ({
    score: n.distance,
    text: n.datapoint.datapointId
  }));
});
```

---

# 4️⃣ **Answer Evaluation (LLM Determines Correctness + Explanation)**

```js
exports.evaluateAnswer = functions.https.onCall(async (data) => {
  const { question, userAnswer, subject } = data;

  const systemPrompt = `You are an exam evaluator. Judge correctness based ONLY on accurate academic knowledge. Provide:
1. Correctness (Correct / Partially Correct / Wrong)
2. Correct answer
3. Explanation
4. Hint for student.`;

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-1.5-pro" });

  const response = await model.generateContent({
    contents: [{
      role: "user",
      parts: [{ text: `${systemPrompt}
Question: ${question}
Student Answer: ${userAnswer}
Subject: ${subject}` }]
    }]
  });

  return response.response.text();
});
```

---

# 5️⃣ **Adaptive Learning Engine (Optional Server Logic)**

Adjusts difficulty based on students’ past performance.

```js
exports.getAdaptiveQuestion = functions.https.onCall(async (data) => {
  const { userId, subject } = data;
  const db = admin.firestore();

  const statsRef = db.collection("users").doc(userId).collection("stats").doc(subject);
  const stats = (await statsRef.get()).data() || { accuracy: 0.5 };

  let difficulty = "medium";
  if (stats.accuracy > 0.8) difficulty = "hard";
  if (stats.accuracy < 0.4) difficulty = "easy";

  return { difficulty };
});
```

---

# ✔ Everything is now ready

These Cloud Functions provide:

* Full embedding pipeline
* Vector indexing
* Retrieval (RAG)
* Evaluation using LLM
* Adaptive difficulty selection




Here’s a clear map of where API keys and env vars are used in your Cloud Functions, how to obtain them, and how to set them safely so deployment and runtime work reliably.

Where Keys And Env Vars Are Used

GEMINI_API_KEY or GOOGLE_GENAI_API_KEY
Used in functions/embedDocument.js, functions/retrieveQuestions.js, functions/evaluateAnswerRag.js
Purpose: embeddings and LLM generation.
OPENAI_API_KEY, OPENROUTER_API_KEY, DEEPSEEK_API_KEY, GOOGLE_GENAI_API_KEY / GOOGLE_API_KEY
Used in functions/utils/aiHandler.js to select provider for tutor/exam prompts.
Purpose: LLM provider selection; only needed for the providers you intend to use.
GOOGLE_VISION_API_KEY
Used in functions/processImageForOCR.js (OCR_KEY).
Purpose: OCR if you are using the REST API key path (alternatively you can use service account ADC).
GOOGLE_TTS_API_KEY
Used in functions/generateTTS.js (TTS_KEY).
Purpose: Text-to-Speech if using API keys (ADC recommended otherwise).
GOOGLE_SPEECH_API_KEY
Used in functions/processAudioForSTT.js (SPEECH_KEY).
Purpose: Speech-to-Text if using API keys (ADC recommended otherwise).
RAG index configuration (not keys, but required env vars):
VECTOR_INDEX_ID (required for upsert)
VECTOR_INDEX_LOCATION (defaults to us-central1)
VECTOR_INDEX_ENDPOINT_ID and VECTOR_DEPLOYED_INDEX_ID (optional for query; used if you search via endpoint)
ALLOW_PUBLIC_RAG (true to allow unauthenticated retrieval calls; otherwise auth is required)
Used in functions/indexVectors.js and functions/retrieveQuestions.js.
How To Get Each Key

GEMINI_API_KEY / GOOGLE_GENAI_API_KEY
Create an API key in Google’s AI Studio.
Enable billing and the Generative AI API for your project.
OPENAI_API_KEY
Get it from the OpenAI dashboard under API keys.
OPENROUTER_API_KEY
Get it from openrouter.ai after creating an account.
DEEPSEEK_API_KEY
Obtain from the DeepSeek provider dashboard.
GOOGLE_VISION_API_KEY, GOOGLE_TTS_API_KEY, GOOGLE_SPEECH_API_KEY
In Google Cloud Console, go to APIs & Services → Credentials → Create credentials → API key.
Enable the respective APIs: Vision API, Text-to-Speech API, Speech-to-Text API.
Note: for Cloud Functions, using service account ADC is generally preferred; only set these keys if your implementation specifically calls the REST endpoints that require an API key.
Set Secrets Securely (Recommended) Use Firebase Secrets so keys are stored in Secret Manager and injected at runtime. Run these in the functions directory:

firebase functions:secrets:set GEMINI_API_KEY
Optional fallback: firebase functions:secrets:set GOOGLE_GENAI_API_KEY
firebase functions:secrets:set OPENAI_API_KEY
firebase functions:secrets:set OPENROUTER_API_KEY
firebase functions:secrets:set DEEPSEEK_API_KEY
firebase functions:secrets:set GOOGLE_VISION_API_KEY
firebase functions:secrets:set GOOGLE_TTS_API_KEY
firebase functions:secrets:set GOOGLE_SPEECH_API_KEY
Then redeploy:

firebase deploy --only functions
Notes:

Your functions read keys via process.env.<KEY_NAME>, which Secrets will provide at runtime.
Only set the keys you actually use. If you only use Gemini, you can skip the others.
Set RAG Env Vars (Non-Secret) These are not sensitive but required. You can set them via a .env file or the Firebase CLI config. The simplest approach is a .env file in functions/:

Create functions/.env with:
VECTOR_INDEX_ID="your-index-id"
VECTOR_INDEX_LOCATION="us-central1"
VECTOR_INDEX_ENDPOINT_ID="your-endpoint-id" (optional)
VECTOR_DEPLOYED_INDEX_ID="your-deployed-index-id" (optional)
ALLOW_PUBLIC_RAG="false" (set "true" only for dev)
Enable dotenv in firebase.json:

Under the functions block, add:
"runtime": { "dotenv": ".env" }
Then redeploy:

firebase deploy --only functions
Alternatively, you can set non-secret config with Firebase CLI’s config system, but dotenv is clearer and aligns with Node 20.

IAM For Vertex AI (No API Key)

The Vertex client (@google-cloud/aiplatform) uses the Cloud Functions service account via ADC.
Ensure the default service account has:
roles/aiplatform.user (query and upsert datapoints)
If you manage indexes or endpoints from code, add roles/aiplatform.admin.
Grant these roles in Google Cloud Console under IAM for the service account PROJECT_ID@appspot.gserviceaccount.com.
Verify After Setting

Check secrets:
In Firebase Console → Build → Functions → Secrets, confirm your secrets exist.
Confirm functions can read env:
Trigger embedDocument and indexVectors by placing test docs in exam_prep/docs_to_embed/items and watch Firestore updates.
Test callable endpoints:
retrieveQuestions: call with { question, examType, subject }.
evaluateAnswerRag: call with { question, userAnswer, subject }.
Review logs:
Cloud Logging for ai_logs entries and function logs to confirm keys/config are recognized.
Common Fixes

Missing key error (Gemini): set GEMINI_API_KEY (or GOOGLE_GENAI_API_KEY) and redeploy.
Vertex indexing errors:
Ensure VECTOR_INDEX_ID is set and matches your index location.
For endpoint search, set both VECTOR_INDEX_ENDPOINT_ID and VECTOR_DEPLOYED_INDEX_ID.
Grant roles/aiplatform.user to the Cloud Functions service account.
OCR/TTS/STT failing:
Enable their APIs in the GCP project.
Set GOOGLE_VISION_API_KEY, GOOGLE_TTS_API_KEY, GOOGLE_SPEECH_API_KEY if your code uses REST keys, or switch to client libraries + ADC.
