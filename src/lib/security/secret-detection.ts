/**
 * Secret detection (spec §7, §23).
 *
 * Runs BEFORE content is stored, chunked, embedded, or sent to the AI provider.
 * A file that trips this is recorded as skipped with a reason; its content is
 * never persisted.
 *
 * Two layers:
 *   1. Path rules   — the file is secret by virtue of what it is (.env, *.pem).
 *   2. Content rules — high-confidence credential patterns in the text.
 *
 * Bias: false positives cost one un-indexed file; false negatives leak a
 * credential into an embedding and an LLM prompt. We prefer to over-skip.
 */

export interface SecretFinding {
  rule: string;
  description: string;
  /** 1-based line number, for operator diagnostics. Never includes the match. */
  line: number;
}

export interface SecretScanResult {
  safe: boolean;
  findings: SecretFinding[];
  /** Human-readable reason, safe to display and store. Contains no secret material. */
  reason?: string;
}

/** Filenames and globs that are never indexed regardless of content. */
const DENIED_PATH_PATTERNS: Array<{ pattern: RegExp; description: string }> = [
  { pattern: /(^|\/)\.env$/i, description: "Environment file" },
  { pattern: /(^|\/)\.env\.[^/]*$/i, description: "Environment file" },
  { pattern: /(^|\/)\.npmrc$/i, description: "Package registry credentials" },
  { pattern: /(^|\/)\.pypirc$/i, description: "Package registry credentials" },
  { pattern: /(^|\/)\.netrc$/i, description: "Network credentials" },
  { pattern: /(^|\/)\.htpasswd$/i, description: "Password file" },
  { pattern: /\.pem$/i, description: "PEM certificate or private key" },
  { pattern: /\.key$/i, description: "Private key" },
  { pattern: /\.pfx$/i, description: "PKCS#12 keystore" },
  { pattern: /\.p12$/i, description: "PKCS#12 keystore" },
  { pattern: /\.keystore$/i, description: "Keystore" },
  { pattern: /\.jks$/i, description: "Java keystore" },
  { pattern: /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i, description: "SSH private key" },
  { pattern: /(^|\/)\.ssh\//i, description: "SSH directory" },
  { pattern: /(^|\/)credentials(\.json)?$/i, description: "Credentials file" },
  { pattern: /(^|\/)service-account.*\.json$/i, description: "Service account key" },
  { pattern: /(^|\/)\.aws\/credentials$/i, description: "AWS credentials" },
  { pattern: /secrets?\.(ya?ml|json|toml)$/i, description: "Secrets file" },
];

/**
 * Content rules. Each is deliberately anchored to a recognisable credential
 * shape rather than a generic "looks random" heuristic, which would flag
 * hashes, lockfile integrity fields, and minified code.
 */
const CONTENT_RULES: Array<{ name: string; description: string; pattern: RegExp }> = [
  {
    name: "private-key-block",
    description: "PEM private key block",
    pattern: /-----BEGIN (?:RSA |DSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    name: "aws-access-key-id",
    description: "AWS access key ID",
    pattern: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/,
  },
  {
    name: "aws-secret-access-key",
    description: "AWS secret access key",
    pattern:
      /aws_secret_access_key\s*[=:]\s*['"]?[A-Za-z0-9/+=]{40}['"]?/i,
  },
  {
    name: "github-token",
    description: "GitHub token",
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}\b/,
  },
  {
    name: "slack-token",
    description: "Slack token",
    pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    name: "google-api-key",
    description: "Google API key",
    pattern: /\bAIza[0-9A-Za-z\-_]{35}\b/,
  },
  {
    name: "google-oauth-secret",
    description: "Google OAuth client secret",
    pattern: /\bGOCSPX-[A-Za-z0-9_-]{20,}\b/,
  },
  {
    name: "stripe-key",
    description: "Stripe secret key",
    pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b/,
  },
  {
    name: "openai-key",
    description: "OpenAI API key",
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/,
  },
  {
    name: "huggingface-token",
    description: "Hugging Face token",
    pattern: /\bhf_[A-Za-z0-9]{30,}\b/,
  },
  {
    name: "npm-token",
    description: "npm access token",
    pattern: /\bnpm_[A-Za-z0-9]{36}\b/,
  },
  {
    name: "jwt",
    description: "JSON Web Token",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  },
  {
    name: "connection-string-password",
    description: "Connection string with inline password",
    pattern:
      /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@/]+:[^\s:@/]+@/i,
  },
  {
    name: "private-key-assignment",
    description: "Assigned private key value",
    pattern: /private_?key\s*[=:]\s*['"][^'"]{40,}['"]/i,
  },
  {
    name: "generic-secret-assignment",
    description: "Assigned credential value",
    // Requires a quoted, high-entropy-ish value of real length to avoid
    // matching `password: ""`, `apiKey: process.env.X`, or doc placeholders.
    pattern:
      /\b(?:api[_-]?key|secret[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|password|passwd)\s*[=:]\s*['"][A-Za-z0-9!@#$%^&*_+=\-/.]{16,}['"]/i,
  },
];

/**
 * Placeholder values that commonly appear in documentation and .env.example
 * files. Matching one downgrades a generic finding — real credentials do not
 * look like this.
 */
const PLACEHOLDER = /(?:your[_-]?|example|placeholder|changeme|xxx+|<[^>]+>|\.\.\.|redacted|dummy|sample|test[_-]?key|foo|bar|\$\{|process\.env\.)/i;

export function isDeniedPath(path: string): { denied: boolean; description?: string } {
  const normalized = path.replace(/\\/g, "/");
  for (const { pattern, description } of DENIED_PATH_PATTERNS) {
    if (pattern.test(normalized)) return { denied: true, description };
  }
  return { denied: false };
}

/**
 * Scans content for credential material.
 *
 * @param content Raw text to scan.
 * @param path    Optional path, enabling the path-based rules.
 */
export function scanForSecrets(content: string, path?: string): SecretScanResult {
  const findings: SecretFinding[] = [];

  if (path) {
    const { denied, description } = isDeniedPath(path);
    if (denied) {
      return {
        safe: false,
        findings: [{ rule: "denied-path", description: description!, line: 0 }],
        reason: `Skipped for security: ${description}`,
      };
    }
  }

  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip pathological lines (minified bundles) — they produce noise and the
    // regexes are not worth running across a 2MB single line.
    if (line.length > 4000) continue;

    for (const rule of CONTENT_RULES) {
      if (!rule.pattern.test(line)) continue;

      // The generic assignment rule is the only one prone to documentation
      // false positives, so placeholders exempt it. Specific, structured
      // credentials (AKIA…, ghp_…) are never exempted.
      if (rule.name === "generic-secret-assignment" && PLACEHOLDER.test(line)) {
        continue;
      }

      findings.push({
        rule: rule.name,
        description: rule.description,
        line: i + 1,
      });
      break; // One finding per line is enough to condemn the file.
    }
  }

  if (findings.length === 0) return { safe: true, findings: [] };

  const unique = [...new Set(findings.map((f) => f.description))];
  return {
    safe: false,
    findings,
    reason: `Skipped for security: detected ${unique.join(", ")}`,
  };
}

/**
 * Redacts credential-looking material from a string. Used as defence in depth
 * on content that is about to reach the AI provider, in case a document body
 * contains a credential that the file-level scan let through (for example a
 * PDF that quotes an API key).
 */
export function redactSecrets(text: string): string {
  let out = text;
  for (const rule of CONTENT_RULES) {
    if (rule.name === "generic-secret-assignment") continue;
    out = out.replace(
      new RegExp(rule.pattern.source, rule.pattern.flags.includes("g") ? rule.pattern.flags : rule.pattern.flags + "g"),
      "[REDACTED]",
    );
  }
  return out;
}
