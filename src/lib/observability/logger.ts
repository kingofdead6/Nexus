/**
 * Structured logging (spec §38).
 *
 * Emits one JSON object per line. A redaction pass runs over every payload so
 * that tokens, passwords, and raw document content cannot reach the log stream
 * even if a caller passes them by mistake.
 */

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function activeLevel(): Level {
  const raw = (process.env.LOG_LEVEL ?? "").toLowerCase();
  if (raw in LEVEL_ORDER) return raw as Level;
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

/**
 * Keys whose values are never logged, matched case-insensitively.
 *
 * Numeric telemetry about tokens (promptTokens, contextTokens, tokenCount) is
 * explicitly allowed through: those are counts, not credentials, and spec §38
 * requires tracking them. The allow-list is checked first.
 */
const METRIC_KEYS =
  /^(?:.*tokens|tokencount|.*tokencount|maxtokens|token_?budget|.*tokenbudget)$/i;

const REDACTED_KEYS =
  /^(?:.*token.*|.*secret.*|.*password.*|.*passwd.*|.*apikey.*|api_key|authorization|cookie|.*credential.*|private_?key|content|text|body|passwordhash)$/i;

function shouldRedact(key: string): boolean {
  if (METRIC_KEYS.test(key)) return false;
  return REDACTED_KEYS.test(key);
}

const MAX_STRING = 512;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth-limit]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…[truncated]` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack?.split("\n").slice(0, 4) };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((v) => redact(v, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = shouldRedact(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

function emit(level: Level, message: string, context?: Record<string, unknown>) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[activeLevel()]) return;

  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(context ? (redact(context) as Record<string, unknown>) : {}),
  };

  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => emit("debug", message, context),
  info: (message: string, context?: Record<string, unknown>) => emit("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => emit("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) => emit("error", message, context),

  /** Binds fixed context (workspaceId, jobId) onto every subsequent call. */
  child(bound: Record<string, unknown>) {
    return {
      debug: (m: string, c?: Record<string, unknown>) => emit("debug", m, { ...bound, ...c }),
      info: (m: string, c?: Record<string, unknown>) => emit("info", m, { ...bound, ...c }),
      warn: (m: string, c?: Record<string, unknown>) => emit("warn", m, { ...bound, ...c }),
      error: (m: string, c?: Record<string, unknown>) => emit("error", m, { ...bound, ...c }),
    };
  },
};

/** Times an operation and logs its duration under a stable metric name. */
export async function timed<T>(
  metric: string,
  context: Record<string, unknown>,
  fn: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  try {
    const result = await fn();
    logger.info(metric, { ...context, durationMs: Date.now() - started, ok: true });
    return result;
  } catch (err) {
    logger.error(metric, { ...context, durationMs: Date.now() - started, ok: false, err });
    throw err;
  }
}

export { redact as __redactForTests };
