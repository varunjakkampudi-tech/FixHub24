#!/usr/bin/env node
// Lightweight secret scan over tracked files. Complements (not replaces)
// GitHub secret scanning / gitleaks in CI. Exits 1 on a likely real secret.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const patterns = [
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "Private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "Stripe live key", re: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
  { name: "Resend API key", re: /\bre_[A-Za-z0-9]{20,}\b/ },
  {
    name: "Assigned secret literal",
    re: /(?:SECRET|PASSWORD|API_KEY|TOKEN)\s*[:=]\s*["'][^"'\s]{16,}["']/i,
  },
];

// Files that legitimately contain pattern-shaped placeholders/fixtures.
const allowlist = new Set([".env.example", "scripts/secret-scan.mjs"]);
const placeholder =
  /example|placeholder|changeme|replace|test|fixture|dummy|xxxx|\$\{|process\.env/i;

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .filter((f) => !allowlist.has(f))
  .filter((f) => !/\.(png|jpg|jpeg|gif|ico|woff2?|pdf|zip)$/i.test(f));

let findings = 0;
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  text.split("\n").forEach((line, index) => {
    for (const { name, re } of patterns) {
      // Assigned-literal heuristic skips tests/proof scripts, which use
      // synthetic secrets by design; high-confidence patterns still apply.
      const isTestFile =
        /(^|\/)(test|e2e)\//.test(file) || /\.test\./.test(file) || /proof|cases/.test(file);
      if (name === "Assigned secret literal" && isTestFile) continue;
      if (re.test(line) && !placeholder.test(line)) {
        console.error(`${file}:${index + 1} possible ${name}`);
        findings += 1;
      }
    }
  });
}

if (findings > 0) {
  console.error(`Secret scan FAILED: ${findings} finding(s). Rotate and remove before pushing.`);
  process.exit(1);
}
console.log(`Secret scan PASS: ${files.length} tracked files, no likely secrets.`);
