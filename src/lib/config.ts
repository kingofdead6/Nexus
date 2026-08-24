import { z } from "zod";

/**
 * Central environment configuration.
 *
 * Every tunable in the spec that affects cost (chunk size, retrieval count,
 * model ids) is surfaced here rather than hardcoded at the call site, so
 * changing a model or a budget is an env edit, not a code change (spec §39).
 */

const serverSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  AUTH_SECRET: z.string().min(1, "AUTH_SECRET is required"),
  AUTH_URL: z.string().url().optional(),

  // --- AI provider -------------------------------------------------------
  // The application never references Hugging Face outside the provider
  // implementation; these are read only by src/lib/ai/huggingface.ts.
  AI_PROVIDER: z.enum(["huggingface"]).default("huggingface"),
  HF_TOKEN: z.string().optional(),
  HF_BASE_URL: z.string().url().default("https://router.huggingface.co/v1"),
  HF_CHAT_MODEL: z.string().default("meta-llama/Llama-3.3-70B-Instruct"),
  HF_EMBEDDING_MODEL: z.string().default("intfloat/multilingual-e5-large"),
  HF_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1024),

  // --- Ingestion tuning --------------------------------------------------
  CHUNK_SIZE: z.coerce.number().int().positive().default(1200),
  CHUNK_OVERLAP: z.coerce.number().int().min(0).default(200),
  CODE_CHUNK_SIZE: z.coerce.number().int().positive().default(1600),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().positive().default(16),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(25 * 1024 * 1024),

  // --- Retrieval tuning --------------------------------------------------
  RETRIEVAL_LIMIT: z.coerce.number().int().positive().default(12),
  RETRIEVAL_CANDIDATES: z.coerce.number().int().positive().default(60),
  CONTEXT_TOKEN_BUDGET: z.coerce.number().int().positive().default(6000),
  SEMANTIC_WEIGHT: z.coerce.number().min(0).max(1).default(0.7),
  KEYWORD_WEIGHT: z.coerce.number().min(0).max(1).default(0.3),

  // --- Security ----------------------------------------------------------
  // 32-byte key, hex or base64, used for AES-256-GCM token encryption.
  ENCRYPTION_KEY: z.string().optional(),

  RATE_LIMIT_CHAT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_INGEST_PER_MINUTE: z.coerce.number().int().positive().default(60),

  // --- Integrations (optional; features degrade explicitly without them) --
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_CLIENT_ID: z.string().optional(),
  GITHUB_APP_CLIENT_SECRET: z.string().optional(),
  GITHUB_PRIVATE_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),

  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type ServerConfig = z.infer<typeof serverSchema>;

let cached: ServerConfig | null = null;

/**
 * Parses and caches server configuration. Throws a readable aggregate error
 * listing every missing variable rather than failing one at a time.
 */
export function getConfig(): ServerConfig {
  if (cached) return cached;

  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(
      `Invalid environment configuration:\n${issues}\n\n` +
        `Copy .env.example to .env and fill in the required values.`,
    );
  }

  cached = parsed.data;
  return cached;
}

/** Test seam: forces the next getConfig() to re-read process.env. */
export function resetConfigCache(): void {
  cached = null;
}

/**
 * Feature availability. The UI uses these to show a source as genuinely
 * unavailable rather than rendering a button that cannot work (spec §47).
 */
export function getIntegrationAvailability() {
  const env = process.env;
  return {
    github: Boolean(env.GITHUB_APP_CLIENT_ID && env.GITHUB_APP_CLIENT_SECRET),
    googleDrive: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    ai: Boolean(env.HF_TOKEN),
  };
}
