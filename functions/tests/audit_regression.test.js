const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");

test("Regression: Root firestore.rules and firebase/firestore.rules remain identical and enforce critical locks", () => {
  const rootRules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
  const fbRules = fs.readFileSync(path.join(ROOT, "firebase/firestore.rules"), "utf8");
  assert.equal(rootRules, fbRules, "Root and firebase/ firestore.rules must never drift");

  // /resume_ai must be locked to admin writes only
  const resumeBlock = fbRules.match(/match \/resume_ai\/\{document=\*\*\} \{[\s\S]*?\}/);
  assert.ok(resumeBlock, "resume_ai rule block must exist");
  assert.match(resumeBlock[0], /allow write:\s*if isAdmin\(\)/, "resume_ai write must require isAdmin()");
  assert.doesNotMatch(resumeBlock[0], /allow write:\s*if isSignedIn\(\)/);

  // /users/{uid} must block self-promotion and self-credit tampering
  const usersBlock = fbRules.match(/match \/users\/\{uid\} \{[\s\S]*?allow delete: if isAdmin\(\);/);
  assert.ok(usersBlock, "users/{uid} rule block must exist");
  assert.match(usersBlock[0], /'ai_credits', 'is_unlimited', 'ai_unlimited', 'verified', 'isAdmin'/);
  assert.match(usersBlock[0], /!isPrivilegedRole/);

  // Learning Paths & Student Progress must check creator/student ownership
  assert.match(fbRules, /isLearningPathCreatorOrAdmin\(pathId\)/);
  assert.match(fbRules, /resource\.data\.studentId == request\.auth\.uid \|\| isAdmin\(\)/);

  // Storage rules must enforce immutable creates & image contentType on avatars/uploads
  const storageRules = fs.readFileSync(path.join(ROOT, "firebase/storage.rules"), "utf8");
  assert.match(storageRules, /match \/profile_pictures\/\{fileName\}[\s\S]*?allow update, delete: if false;/);
  assert.match(storageRules, /request\.resource\.contentType\.matches\('image\/\.\*'\)/);
});

test("Regression: Fixed sidebar CSS invariants and hidden nav routes in workspace-shell.tsx", () => {
  const shell = fs.readFileSync(
    path.join(ROOT, "web-app/src/components/layout/workspace-shell.tsx"),
    "utf8"
  );
  assert.match(shell, /overflow-x-clip/, "Outer flex wrapper must use overflow-x-clip so fixed positioning is unbroken");
  assert.match(shell, /lg:fixed lg:inset-y-0 lg:left-0/, "Desktop aside must be viewport-fixed");
  assert.match(shell, /lg:pl-\[(?:260|264)px\]/, "Main content must offset expanded fixed sidebar width");
  assert.match(shell, /lg:pl-\[(?:74|76)px\]/, "Main content must offset collapsed fixed sidebar width");
  assert.doesNotMatch(shell, /SECONDARY WORKSPACE/);
  assert.doesNotMatch(shell, /Top up or redeem code/);
});

test("Regression: Zero UI emojis and zero generic 'Secondary / University' fallback strings across web-app/src", () => {
  const srcRoot = path.join(ROOT, "web-app/src");
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const emojiViolations = [];
  const secondaryFallbackViolations = [];

  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.name.endsWith(".ts") || ent.name.endsWith(".tsx")) {
        const rel = path.relative(srcRoot, full);
        const lines = fs.readFileSync(full, "utf8").split("\n");
        lines.forEach((line, idx) => {
          if (emojiRegex.test(line)) {
            if (!rel.endsWith("guided-tutor-session.tsx")) {
              emojiViolations.push(`${rel}:${idx + 1}: ${line.trim()}`);
            }
          }
          if (line.includes('"Secondary / University"') || line.includes("'Secondary / University'")) {
            secondaryFallbackViolations.push(`${rel}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
    }
  }
  walk(srcRoot);

  assert.deepEqual(emojiViolations, [], `Unexpected UI emojis found:\n${emojiViolations.join("\n")}`);
  assert.deepEqual(
    secondaryFallbackViolations,
    [],
    `Unexpected generic 'Secondary / University' descriptors found:\n${secondaryFallbackViolations.join("\n")}`
  );
});

test("Regression: creditHandler, redemption, and resumeStudioV2 security invariants stay intact in source", () => {
  const creditHandler = fs.readFileSync(path.join(ROOT, "functions/utils/creditHandler.js"), "utf8");
  assert.match(creditHandler, /data\.ai_unlimited === true \|\| data\.is_unlimited === true/);
  assert.match(creditHandler, /refundCredits/);

  const redemption = fs.readFileSync(path.join(ROOT, "functions/credits/redemption.js"), "utf8");
  assert.doesNotMatch(redemption, /if \(!userId && dataUserId\)/, "Unauthenticated data.userId bypass must stay removed");

  const resumeV2 = fs.readFileSync(path.join(ROOT, "functions/resumeStudioV2.js"), "utf8");
  assert.match(resumeV2, /redirect:\s*"manual"/, "SSRF-safe redirect handling must use manual redirects");
  assert.match(resumeV2, /fetchPublicHtmlWithSafeRedirects/);
  assert.match(resumeV2, /runWithCreditReservation/);
});

test("Regression: Workspace auth gate, redesigned scroll homepage, NDPR pages, and Sign-Up policy popup", () => {
  const shell = fs.readFileSync(
    path.join(ROOT, "web-app/src/components/layout/workspace-shell.tsx"),
    "utf8"
  );
  assert.match(shell, /if \(loading \|\| !firebaseUser\)/, "Workspace must block rendering before auth");
  assert.match(shell, /router\.replace\(`\/sign-in/, "Unauthenticated users must be redirected to sign-in");

  const landing = fs.readFileSync(
    path.join(ROOT, "web-app/src/components/marketing/landing-showcase.tsx"),
    "utf8"
  );
  assert.doesNotMatch(landing, /Explore module/i, "Homepage features must not include Explore links");
  const marketingDir = path.join(ROOT, "web-app/src/components/marketing");
  const marketingBundle = fs
    .readdirSync(marketingDir)
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => fs.readFileSync(path.join(marketingDir, f), "utf8"))
    .join("\n");
  assert.match(marketingBundle, /What Students Are Saying|What students are saying/i);
  assert.match(marketingBundle, /StickyToolsStack|ScrollFeatureCard|HeroScrollDeck/);

  const signUp = fs.readFileSync(
    path.join(ROOT, "web-app/src/app/(auth)/sign-up/page.tsx"),
    "utf8"
  );
  assert.match(signUp, /policyReadAndAgreed/);
  assert.match(signUp, /I Have Read &amp; Agree/);
  assert.match(signUp, /NDPR/);

  for (const relPage of [
    "web-app/src/app/(public)/about/page.tsx",
    "web-app/src/app/(public)/contact/page.tsx",
    "web-app/src/app/(public)/privacy/page.tsx",
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, relPage)), `Missing public page: ${relPage}`);
  }
});
