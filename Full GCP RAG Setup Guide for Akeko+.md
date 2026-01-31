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
