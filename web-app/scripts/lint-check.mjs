#!/usr/bin/env node
/**
 * Non-interactive static lint & security check for Akeko+ Web App.
 * Runs cleanly in CI and local workspaces without interactive ESLint setup prompts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, "../src");

const CHECKS = [
  {
    name: "no-eval-or-new-function",
    regex: /\b(?:eval\s*\(|new\s+Function\s*\()/,
    message: "Disallowed dynamic code evaluation (breaks strict CSP).",
  },
  {
    name: "no-dangerously-set-inner-html",
    regex: /\bdangerouslySetInnerHTML\b/,
    message: "Avoid dangerouslySetInnerHTML; use sanitized React elements or data URLs.",
  },
  {
    name: "no-invalid-p-4-xs",
    regex: /\bp-4-xs\b/,
    message: "Invalid Tailwind utility class 'p-4-xs' (use 'p-4').",
  },
  {
    name: "no-secondary-university-fallback",
    regex: /['"]Secondary \/ University['"]/,
    message: "Disallowed generic 'Secondary / University' fallback string.",
  },
];

const violations = [];
let filesScanned = 0;

function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(full);
    } else if (ent.name.endsWith(".ts") || ent.name.endsWith(".tsx")) {
      filesScanned += 1;
      const rel = path.relative(SRC_ROOT, full);
      const lines = fs.readFileSync(full, "utf8").split("\n");
      lines.forEach((line, idx) => {
        for (const check of CHECKS) {
          if (check.regex.test(line)) {
            violations.push(`${rel}:${idx + 1} [${check.name}] ${check.message}`);
          }
        }
      });
    }
  }
}

walk(SRC_ROOT);

if (violations.length > 0) {
  console.error(`Lint failed with ${violations.length} violation(s) across ${filesScanned} files:`);
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log(`Lint passed: 0 violations across ${filesScanned} source files.`);
