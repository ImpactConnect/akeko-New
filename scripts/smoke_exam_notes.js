/**
 * Smoke test for Exam Notes summarization & question generation.
 * - Posts typed note to Cloud Function `examSummarizeNotes`
 * - Prints summary length, insights count, focus areas count, and questions count
 * - Exits with non-zero code if endpoint unreachable or response invalid
 *
 * Usage:
 *   node scripts/smoke_exam_notes.js
 *   FUNCTIONS_BASE_URL=https://us-central1-<project>.cloudfunctions.net node scripts/smoke_exam_notes.js
 */

const https = require('https');

const BASE = process.env.FUNCTIONS_BASE_URL || 'https://us-central1-akeko-b7b96.cloudfunctions.net';
const PATH = '/examSummarizeNotes';

const NOTE_TEXT = `Real time OS is used in embedded systems (ES) for task management. Realtime enables preemptive operation and scheduling by priority. It supports priority operations.
Characteristics of Realtime OS:
1. Lightweight
2. Event-driven
3. Operates on shared resources
4. Preemptive scheduling
5. Purpose-specific with predictable behavior

Advantages:
- Reliable
- Multitasking
- Predictable
- Timely

Evaluating ES: Assess usability with metrics such as realtime performance, hardware compatibility, resource constraints & management, reliability, robustness (tolerance, error handling), security (vulnerabilities), cost effectiveness, and support.

Optimization of ES: Improve performance and efficiency at OS, software, or hardware levels.
OS optimization: configuration, power management, memory management, interrupt management, scheduling optimization.
Software optimization: code optimization, buffered I/O, profiling.
Hardware: offload/remove bottlenecks.`;

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}: ${body}`));
        }
        try {
          const json = JSON.parse(body);
          resolve(json);
        } catch (e) {
          reject(new Error(`Invalid JSON response: ${e.message}\nBody: ${body}`));
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

(async () => {
  const url = `${BASE}${PATH}`;
  console.log(`[Smoke] POST ${url}`);
  try {
    const result = await postJson(url, { note_text: NOTE_TEXT });
    const summary = (result.summary || '').toString();
    const insights = Array.isArray(result.insights) ? result.insights : [];
    const focus = Array.isArray(result.focus_areas) ? result.focus_areas : [];
    const questions = Array.isArray(result.questions) ? result.questions : [];

    console.log('[Smoke] Response metrics:');
    console.log(` - summary length: ${summary.length}`);
    console.log(` - insights count: ${insights.length}`);
    console.log(` - focus areas count: ${focus.length}`);
    console.log(` - questions count: ${questions.length}`);

    if (!summary || questions.length === 0) {
      console.error('[Smoke] FAIL: Expected non-empty summary and >=1 question.');
      process.exit(2);
    }
    console.log('[Smoke] PASS');
  } catch (err) {
    console.error('[Smoke] ERROR:', err.message);
    if (/404/i.test(err.message)) {
      console.error('[Smoke] The endpoint appears not deployed. Ensure `examSummarizeNotes` is exported and deployed.');
    }
    process.exit(1);
  }
})();