#!/usr/bin/env node
/**
 * Pre-commit guard against committing credentials.
 *
 * Defence in depth: .gitignore already excludes .env, but a stray `git add -f`,
 * an edited .gitignore, or a credential pasted into a source file would slip
 * past it. This inspects the actual staged content.
 *
 * Bypass (only when you are certain): git commit --no-verify
 */

import { execFileSync } from "node:child_process";

const BLOCKED_PATHS = [
  /(^|\/)\.env$/,
  /(^|\/)\.env\.(?!example$)[^/]*$/,
  /\.pem$/,
  /\.p12$/,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/,
  /(^|\/)service-account.*\.json$/,
];

const CREDENTIAL_PATTERNS = [
  { name: "Hugging Face token", re: /\bhf_[A-Za-z0-9]{30,}\b/ },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}\b/ },
  { name: "AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  { name: "Google OAuth secret", re: /\bGOCSPX-[A-Za-z0-9_-]{20,}\b/ },
  { name: "Stripe key", re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b/ },
  { name: "OpenAI key", re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/ },
  { name: "npm token", re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: "private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  {
    name: "database URL with password",
    re: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@/]+:[^\s:@/]+@/,
  },
];

/** Placeholders in docs and examples are legitimate and must not block. */
const PLACEHOLDER = /(?:your[_-]|example|placeholder|changeme|xxx+|<[^>]+>|\$\{|process\.env\.|REPLACE|\.\.\.)/i;

/**
 * Local-development connection strings that appear in documentation and
 * compose files. These point at a throwaway container on localhost with a
 * credential that is identical to the username — they are instructions, not
 * secrets, and blocking them would make the guard something people bypass.
 *
 * Anything pointing at a real host still trips the rule.
 */
const LOCAL_DEV_DSN =
  /:\/\/(\w+):\1@(?:localhost|127\.0\.0\.1|0\.0\.0\.0|postgres|db|host\.docker\.internal)(?::\d+)?\//i;

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

const staged = git(["diff", "--cached", "--name-only", "--diff-filter=ACM"])
  .split("\n")
  .map((s) => s.trim())
  .filter(Boolean);

if (staged.length === 0) process.exit(0);

const problems = [];

for (const file of staged) {
  const normalized = file.replace(/\\/g, "/");

  if (BLOCKED_PATHS.some((re) => re.test(normalized))) {
    problems.push(`  ${file}\n      This file type must never be committed.`);
    continue;
  }

  // .env.example is expected to contain empty keys; skip content scanning.
  if (normalized.endsWith(".env.example")) continue;
  // This script necessarily contains the patterns it searches for.
  if (normalized.endsWith("scripts/check-secrets.mjs")) continue;

  let content;
  try {
    content = git(["show", `:${file}`]);
  } catch {
    continue; // Binary or unreadable; nothing to scan.
  }

  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 4000) continue;

    for (const { name, re } of CREDENTIAL_PATTERNS) {
      if (!re.test(line) || PLACEHOLDER.test(line)) continue;

      // A localhost DSN whose password equals its username is a documented
      // dev default, not a credential.
      if (name === "database URL with password" && LOCAL_DEV_DSN.test(line)) {
        continue;
      }

      // Report the location only — never echo the credential itself.
      problems.push(`  ${file}:${i + 1}\n      Looks like a ${name}.`);
      break;
    }
  }
}

if (problems.length > 0) {
  console.error("\nCommit blocked: possible credentials in staged changes.\n");
  console.error(problems.join("\n"));
  console.error(
    "\nMove the value into .env (git-ignored) and reference it via process.env.\n" +
      "If this is a false positive: git commit --no-verify\n",
  );
  process.exit(1);
}
