/**
 * Application errors (spec §37).
 *
 * Every error carries a message written for the person reading it, plus an
 * optional `action` telling them what to do next. Route handlers surface
 * `userMessage`; `cause` stays server-side for logs.
 */

export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "RATE_LIMITED"
  | "PROVIDER_UNAVAILABLE"
  | "INTEGRATION_NOT_CONFIGURED"
  | "EXTRACTION_FAILED"
  | "SECRET_DETECTED"
  | "CONFLICT"
  | "INTERNAL";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  RATE_LIMITED: 429,
  PROVIDER_UNAVAILABLE: 503,
  INTEGRATION_NOT_CONFIGURED: 501,
  EXTRACTION_FAILED: 422,
  SECRET_DETECTED: 422,
  CONFLICT: 409,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly action?: string;
  readonly details?: unknown;

  constructor(
    code: ErrorCode,
    message: string,
    options: { action?: string; details?: unknown; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.action = options.action;
    this.details = options.details;
  }

  toResponseBody() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.action ? { action: this.action } : {}),
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export const errors = {
  unauthorized: () =>
    new AppError("UNAUTHORIZED", "You need to sign in to continue.", {
      action: "Sign in and try again.",
    }),

  forbidden: (what = "this resource") =>
    new AppError("FORBIDDEN", `You do not have access to ${what}.`),

  notFound: (what = "Resource") =>
    new AppError("NOT_FOUND", `${what} could not be found.`),

  validation: (message: string, details?: unknown) =>
    new AppError("VALIDATION", message, { details }),

  rateLimited: (retryAfterSeconds: number) =>
    new AppError(
      "RATE_LIMITED",
      "You are sending requests faster than Nexus can process them.",
      { action: `Wait ${retryAfterSeconds} seconds and try again.` },
    ),

  providerUnavailable: (cause?: unknown) =>
    new AppError(
      "PROVIDER_UNAVAILABLE",
      "Nexus couldn't complete the response. The AI provider is temporarily unavailable.",
      { action: "Retry in a moment.", cause },
    ),

  integrationNotConfigured: (name: string, envVars: string[]) =>
    new AppError(
      "INTEGRATION_NOT_CONFIGURED",
      `${name} is not configured on this Nexus instance.`,
      {
        action: `Set ${envVars.join(", ")} in your environment and restart the server.`,
      },
    ),

  extractionFailed: (filename: string, reason: string, action?: string) =>
    new AppError("EXTRACTION_FAILED", `Unable to extract text from ${filename}. ${reason}`, {
      action,
    }),

  secretDetected: (filename: string, reason: string) =>
    new AppError("SECRET_DETECTED", `${filename} was skipped. ${reason}`, {
      action: "Remove the credential or exclude the file from indexing.",
    }),

  internal: (cause?: unknown) =>
    new AppError("INTERNAL", "Something went wrong on our side.", {
      action: "Try again. If it keeps happening, check the server logs.",
      cause,
    }),
};

/** Narrows unknown catch values to an AppError, wrapping anything else. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  return errors.internal(err);
}
