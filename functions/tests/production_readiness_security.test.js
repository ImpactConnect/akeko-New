const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");

test("Security: firestore.rules locks down PII, secrets, payment config, promo codes, and mentorship/hubs", () => {
  const rules = fs.readFileSync(path.join(ROOT, "firebase/firestore.rules"), "utf8");
  const rootRules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
  assert.equal(rules, rootRules, "Root and firebase/ firestore.rules must remain identical");

  // /users/{uid} must not allow arbitrary signed-in reads or listing
  const usersBlock = rules.match(/match \/users\/\{uid\} \{[\s\S]*?allow delete: if isAdmin\(\);/);
  assert.ok(usersBlock);
  assert.match(usersBlock[0], /allow list: if isAdmin\(\);/);
  assert.doesNotMatch(usersBlock[0], /allow read:\s*if isSignedIn\(\);/);
  assert.match(usersBlock[0], /'role'/);

  // /resume_ai must be admin-only for reads AND writes
  const resumeAiBlock = rules.match(/match \/resume_ai\/\{document=\*\*\} \{[\s\S]*?\}/);
  assert.ok(resumeAiBlock);
  assert.match(resumeAiBlock[0], /allow read:\s*if isAdmin\(\);/);
  assert.match(resumeAiBlock[0], /allow write:\s*if isAdmin\(\);/);

  // /config/{docId} admin-only, /config/payment_public readable by signed-in
  assert.match(rules, /match \/config\/payment_public \{[\s\S]*?allow read: if isSignedIn\(\);/);
  assert.match(rules, /match \/config\/\{docId\} \{[\s\S]*?allow read, write: if isAdmin\(\);/);

  // /sponsor_codes not globally readable by any signed-in user
  const sponsorBlock = rules.match(/match \/sponsor_codes\/\{codeId\} \{[\s\S]*?\}/);
  assert.ok(sponsorBlock);
  assert.doesNotMatch(sponsorBlock[0], /allow read:\s*if isSignedIn\(\);/);
  assert.match(sponsorBlock[0], /resource\.data\.get\('sponsorId', ''\) == request\.auth\.uid/);

  // /resumes allows public get for isPublic == true so /p/[id] works, without list
  assert.match(rules, /match \/resumes\/\{resumeId\} \{[\s\S]*?resource\.data\.get\('isPublic', false\) == true/);

  // /contact_inquiries enforces strict schema-validated create and admin-only read
  assert.match(rules, /match \/contact_inquiries\/\{inquiryId\} \{[\s\S]*?allow read, update, delete: if isAdmin\(\);/);
});

test("Security: storage.rules blocks SVG uploads and restricts admin paths", () => {
  const storageRules = fs.readFileSync(path.join(ROOT, "firebase/storage.rules"), "utf8");
  assert.match(storageRules, /function isSafeRasterImage\(\)/);
  assert.match(storageRules, /image\/svg\+xml/);
  assert.match(storageRules, /match \/exam_uploads\/\{fileName\}[\s\S]*?allow create: if isAdmin\(\)/);
  assert.match(storageRules, /match \/carousel\/\{fileName\}[\s\S]*?allow create: if isAdmin\(\)/);
});

test("Security: /api/functions/[name] proxy requires Bearer auth, enforces payload limits and timeouts", () => {
  const proxy = fs.readFileSync(
    path.join(ROOT, "web-app/src/app/api/functions/[name]/route.ts"),
    "utf8"
  );
  assert.match(proxy, /!authHeader\.startsWith\("Bearer "\)/);
  assert.match(proxy, /status:\s*401/);
  assert.match(proxy, /status:\s*413/);
  assert.match(proxy, /AbortSignal\.timeout/);
  assert.match(proxy, /x-firebase-appcheck/);
});

test("Security: upstream HTTP functions enforce Firebase ID token verification", () => {
  for (const rel of [
    "functions/exportResume.js",
    "functions/generateResume.js",
    "functions/generateTutorResponse.js",
    "functions/generateSyllabus.js",
    "functions/translateText.js",
    "functions/resumeChat.js",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(src, /verifyBearerToken/, `${rel} must verify Firebase ID token`);
  }
});

test("Security: Paystack webhook validates timing-safe signature and recomputes expected amount/currency", () => {
  const payment = fs.readFileSync(path.join(ROOT, "functions/credits/payment.js"), "utf8");
  assert.match(payment, /crypto\.timingSafeEqual/);
  assert.match(payment, /exports\.initializePaystackCheckout/);
  assert.match(payment, /computeExpectedPlanPrice/);
  assert.match(payment, /payment_anomalies/);
});

test("Security & CSP: no new Function in calculator, no dangerouslySetInnerHTML SVG in MathMarkdown, escaped certificates", () => {
  const calc = fs.readFileSync(
    path.join(ROOT, "web-app/src/components/exam/cbt-calculator.tsx"),
    "utf8"
  );
  assert.doesNotMatch(calc, /new Function/);

  const md = fs.readFileSync(
    path.join(ROOT, "web-app/src/components/ui/math-markdown.tsx"),
    "utf8"
  );
  assert.doesNotMatch(md, /dangerouslySetInnerHTML/);
  assert.match(md, /data:image\/svg\+xml/);

  for (const rel of [
    "web-app/src/components/arcade/leagues-and-rewards-panel.tsx",
    "web-app/src/components/institution/school-honor-roll-panel.tsx",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(src, /escapeHtml\(/, `${rel} must HTML-escape certificate fields`);
    assert.doesNotMatch(src, /<script>window\.print\(\);<\/script>/);
  }
});

test("Production Readiness: security headers, SEO routes, healthcheck, error boundaries, and zero p-4-xs classes", () => {
  const nextCfg = fs.readFileSync(path.join(ROOT, "web-app/next.config.ts"), "utf8");
  assert.match(nextCfg, /poweredByHeader:\s*false/);
  assert.match(nextCfg, /Content-Security-Policy/);
  assert.match(nextCfg, /Strict-Transport-Security/);
  assert.match(nextCfg, /X-Frame-Options/);

  for (const rel of [
    "web-app/src/app/global-error.tsx",
    "web-app/src/app/error.tsx",
    "web-app/src/app/(workspace)/error.tsx",
    "web-app/src/app/(workspace)/loading.tsx",
    "web-app/src/app/api/health/route.ts",
    "web-app/src/app/robots.ts",
    "web-app/src/app/sitemap.ts",
    "web-app/src/app/manifest.ts",
    "web-app/src/app/(auth)/layout.tsx",
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required production file: ${rel}`);
  }

  // Zero invalid p-4-xs classes anywhere in web-app/src
  const srcRoot = path.join(ROOT, "web-app/src");
  const badClasses = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name.endsWith(".tsx") || ent.name.endsWith(".ts")) {
        if (fs.readFileSync(full, "utf8").includes("p-4-xs")) {
          badClasses.push(path.relative(srcRoot, full));
        }
      }
    }
  }
  walk(srcRoot);
  assert.deepEqual(badClasses, [], `Invalid Tailwind class p-4-xs found in: ${badClasses.join(", ")}`);
});
